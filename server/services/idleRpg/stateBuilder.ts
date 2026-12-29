import type { AppDatabase } from '../../db/database.ts';
import { AppError } from '../../core/errors.ts';
import { getTodayDateKey } from '../coinService.ts';
import {
  computeHeroStats,
  getXpRequiredForNextLevel,
} from '../../../src/idleRpg/classes.ts';
import {
  resolveBackstoryForGender,
  RPG_BACKSTORY_MAP,
  RPG_STARTER_CLASS_MAP,
} from '../../../src/idleRpg/characterCreation.ts';
import {
  getEldoriaWorldRegistry,
  type EldoriaWorldRegistry,
} from '../idleRpgRegistryService.ts';
import { MAX_PARTY_COMPANIONS } from '../../../src/idleRpg/stageSpec.ts';
import { computeNpcRuntimeMap } from '../../../src/idleRpg/npcMobility.ts';
import type {
  ActiveQuestProgressDTO,
  IdleRpgStateDTO,
  IdleSummaryReportDTO,
  QuestCheckOutcomeDTO,
  RpgBackstoryId,
  RpgHeroGender,
  RpgStarterClassId,
} from '../../../src/types/idleRpg.ts';
import {
  IDLE_RPG_TICK_INTERVAL_MS,
  getIdleRpgFatigueSettings,
  getIdleRpgSiteCoinsLimitSettings,
  isHeroSleeping,
  computeSleepSnapshot,
} from './settings.ts';
import {
  buildAllQuestEffectiveSiteRewards,
  type HeroRow,
  parseTalismanIds,
  type QuestRow,
  parseQuestProgress,
  syncFatigueZeroQuestProgressInTx,
  parseLog,
  appendLog,
  parseActiveCombat,
  getSiteCoinsEarnedToday,
  getUserCoinsBalance,
  listRawInventory,
  getEquippedTemplates,
  buildCompanionList,
  addRpgItemToInventory,
  addRpgConsumableToInventory,
  resolveHeroFatigueState,
  ensureHeroExists,
} from './core.ts';
import {
  getUserNpcPlacements,
  getUserNpcHomes,
  getUserNpcJourneys,
  syncAutoAcceptedQuestsInTx,
} from './npcMobility.ts';
import { settleIdleTicksInTx } from './combatEngine.ts';
import { syncAndBuildCastleState } from './castleState.ts';

export function buildStateDto(
  db: AppDatabase,
  hero: HeroRow,
  nowMs: number,
  idleReport: IdleSummaryReportDTO | null,
  existingWorld?: EldoriaWorldRegistry
): IdleRpgStateDTO {
  const world = existingWorld ?? getEldoriaWorldRegistry(db);
  const settings = getIdleRpgFatigueSettings(db);
  const inventory = listRawInventory(db, hero.user_id, world);
  const npcPlacements = getUserNpcPlacements(db, hero.user_id);
  const npcHomes = getUserNpcHomes(db, hero.user_id);
  const npcJourneys = getUserNpcJourneys(db, hero.user_id);
  const normalizedGender: RpgHeroGender = hero.gender === 'female' ? 'female' : 'male';
  const backstory = resolveBackstoryForGender(hero.backstory_id, normalizedGender);
  const heldTalismanIds = parseTalismanIds(hero.held_talismans_json);
  const vaultedTalismanIds = parseTalismanIds(hero.vaulted_talismans_json);
  const { classInfo, stats, activeBuffs, currentFatigue } = resolveHeroFatigueState(
    hero,
    inventory,
    settings,
    nowMs
  );
  const sleeping = isHeroSleeping(hero, nowMs);
  const sleepRemainingMs = sleeping ? Math.max(0, (hero.sleep_ends_at_ms ?? nowMs) - nowMs) : 0;
  const sleepSnap = sleeping
    ? computeSleepSnapshot(hero, stats.maxHp, stats.maxFatigue, nowMs)
    : null;
  const displayedHp = sleepSnap ? sleepSnap.liveHp : Math.min(hero.hp, stats.maxHp);
  const displayedFatigue = sleepSnap ? sleepSnap.liveFatigue : currentFatigue;
  const todayKey = getTodayDateKey();

  const questRows = db
    .prepare('SELECT * FROM idle_rpg_quests WHERE user_id = ?')
    .all(hero.user_id) as QuestRow[];

  const activeQuests: ActiveQuestProgressDTO[] = [];
  const completedQuestIds: string[] = [];
  const dailyCompletedQuestIds: string[] = [];

  for (const qRow of questRows) {
    const qDef = world.getQuestById(qRow.quest_id);
    if (!qDef) continue;
    if (qRow.status === 'active') {
      let parsedOutcome: QuestCheckOutcomeDTO | null = null;
      if (qRow.last_outcome_json) {
        try {
          parsedOutcome = JSON.parse(qRow.last_outcome_json) as QuestCheckOutcomeDTO;
        } catch {
          parsedOutcome = null;
        }
      }
      const progress = parseQuestProgress(qRow.progress_json);
      activeQuests.push({
        quest_id: qRow.quest_id,
        stage_id: qRow.stage_id,
        kills_done: qRow.kills_done,
        kills_required: qDef.requiredKills ?? 0,
        visited_location_ids: progress.visited_location_ids,
        talked_npc_ids: progress.talked_npc_ids,
        skirmish_completed: Boolean(progress.skirmish_completed),
        rested_to_zero: Boolean(progress.rested_to_zero) || (!sleeping && displayedFatigue <= 0),
        accepted_at: qRow.accepted_at,
        last_outcome: parsedOutcome,
      });
    } else if (qRow.status === 'completed') {
      if (qDef.repeatableDaily) {
        if (qRow.completed_date === todayKey) {
          dailyCompletedQuestIds.push(qRow.quest_id);
        }
      } else {
        completedQuestIds.push(qRow.quest_id);
      }
    }
  }

  const currentLocDef = world.getLocationById(hero.location_id);
  const raidUnlockedForCurrentLoc =
    !currentLocDef.raidRequiredCompletedQuestId ||
    completedQuestIds.includes(currentLocDef.raidRequiredCompletedQuestId);
  const inBattleArena =
    currentLocDef.type === 'hostile' &&
    raidUnlockedForCurrentLoc &&
    Boolean(hero.in_battle_arena) &&
    !sleeping;

  const companions = buildCompanionList(
    db,
    hero.user_id,
    hero.level,
    inventory,
    world,
    settings.base_fatigue
  );
  const npcRuntime = computeNpcRuntimeMap({
    npcs: world.npcs,
    locations: world.locations,
    locationMap: world.locationMap,
    quests: world.quests,
    heroLevel: hero.level,
    activeQuests,
    completedQuestIds,
    dailyCompletedQuestIds,
    placements: npcPlacements,
    homes: npcHomes,
    journeys: npcJourneys,
    companionIds: companions.map((c) => c.npc_id),
    nowMs,
    userId: hero.user_id,
  });

  return {
    hero: {
      character_created: Boolean(hero.character_created),
      character_name: hero.character_name,
      gender: normalizedGender,
      backstory_id: backstory.id,
      backstory_info: backstory,
      level: hero.level,
      xp: hero.xp,
      xp_to_next: getXpRequiredForNextLevel(hero.level),
      hp: displayedHp,
      max_hp: stats.maxHp,
      fatigue: displayedFatigue,
      max_fatigue: stats.maxFatigue,
      is_exhausted: !sleeping && currentFatigue >= stats.maxFatigue,
      is_sleeping: sleeping,
      sleep_started_at_ms: sleeping ? hero.sleep_started_at_ms : null,
      sleep_ends_at_ms: sleeping ? hero.sleep_ends_at_ms : null,
      sleep_remaining_ms: sleepRemainingMs,
      active_fatigue_buffs: activeBuffs,
      gold: hero.gold,
      location_id: hero.location_id,
      in_battle_arena: inBattleArena,
      location_arena_id: hero.location_arena_id ?? null,
      class_id: classInfo.id,
      class_info: classInfo,
      stats,
      battles_won: hero.battles_won,
      quests_completed_count: hero.quests_completed_count,
      site_coins_earned_today: getSiteCoinsEarnedToday(db, hero.user_id, todayKey),
      site_coins_daily_limit: getIdleRpgSiteCoinsLimitSettings(db).daily_limit,
      coins_balance: getUserCoinsBalance(db, hero.user_id),
      held_talisman_ids: heldTalismanIds,
      vaulted_talisman_ids: vaultedTalismanIds,
      castle_visited: Boolean(hero.castle_visited),
      castle_unlocked: Boolean(hero.castle_unlocked),
    },
    companions,
    max_companions: MAX_PARTY_COMPANIONS,
    fatigue_settings: settings,
    active_combat: inBattleArena ? parseActiveCombat(hero.active_combat_json, world) : null,
    inventory,
    active_quests: activeQuests,
    completed_quest_ids: completedQuestIds,
    daily_completed_quest_ids: dailyCompletedQuestIds,
    quest_rewards: buildAllQuestEffectiveSiteRewards(db, world),
    npc_placements: npcPlacements,
    npc_homes: npcHomes,
    npc_runtime: npcRuntime,
    castle: syncAndBuildCastleState(db, hero.user_id, nowMs),
    recent_log: parseLog(hero.log_json),
    idle_report: idleReport,
    server_time_ms: nowMs,
    tick_interval_ms: IDLE_RPG_TICK_INTERVAL_MS,
  };
}

export function getIdleRpgState(db: AppDatabase, userId: number, nowMs = Date.now()): IdleRpgStateDTO {
  const tx = db.transaction(() => {
    const hero = ensureHeroExists(db, userId, nowMs);
    const world = getEldoriaWorldRegistry(db);
    if (!hero.character_created) {
      return buildStateDto(db, hero, nowMs, null, world);
    }
    const { hero: updated, report } = settleIdleTicksInTx(db, hero, nowMs, world);
    const syncedAuto = syncAutoAcceptedQuestsInTx(
      db,
      userId,
      world,
      updated.location_id,
      parseLog(updated.log_json),
      nowMs
    );
    let finalHero = updated;
    if (syncedAuto.activatedCount > 0) {
      db.prepare(`UPDATE idle_rpg_heroes SET log_json = ?, updated_at = datetime('now') WHERE user_id = ?`).run(
        JSON.stringify(syncedAuto.logs),
        userId
      );
      finalHero =
        (db.prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?').get(userId) as HeroRow | undefined) ?? {
          ...updated,
          log_json: JSON.stringify(syncedAuto.logs),
        };
    }
    if (!isHeroSleeping(finalHero, nowMs)) {
      const settings = getIdleRpgFatigueSettings(db);
      const inventory = listRawInventory(db, userId, world);
      const fatState = resolveHeroFatigueState(finalHero, inventory, settings, nowMs);
      syncFatigueZeroQuestProgressInTx(db, userId, world, fatState.currentFatigue);
    }
    return buildStateDto(
      db,
      finalHero,
      nowMs,
      report && report.ticks_processed >= 2 ? report : null,
      world
    );
  });
  return tx.immediate();
}

export function createIdleRpgCharacter(
  db: AppDatabase,
  userId: number,
  payload: {
    character_name?: unknown;
    gender?: unknown;
    starting_class?: unknown;
    backstory_id?: unknown;
  },
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof payload.character_name !== 'string') {
    throw new AppError(400, 'Укажите имя персонажа.');
  }
  const cleanName = payload.character_name
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleanName.length < 2 || cleanName.length > 24) {
    throw new AppError(400, 'Имя персонажа должно содержать от 2 до 24 символов.');
  }
  if (!/^[\p{L}\p{N}\s'-]+$/u.test(cleanName)) {
    throw new AppError(400, 'Имя может содержать только буквы, цифры, пробел, дефис или апостроф.');
  }

  if (payload.gender !== 'male' && payload.gender !== 'female') {
    throw new AppError(400, 'Выберите корректный пол персонажа.');
  }
  const gender: RpgHeroGender = payload.gender;

  if (
    typeof payload.starting_class !== 'string' ||
    !Object.hasOwn(RPG_STARTER_CLASS_MAP, payload.starting_class)
  ) {
    throw new AppError(400, 'Выберите корректный стартовый класс.');
  }
  const starterPreset = RPG_STARTER_CLASS_MAP[payload.starting_class as RpgStarterClassId];

  if (
    typeof payload.backstory_id !== 'string' ||
    !Object.hasOwn(RPG_BACKSTORY_MAP, payload.backstory_id)
  ) {
    throw new AppError(400, 'Выберите корректную предысторию персонажа.');
  }
  const backstory = RPG_BACKSTORY_MAP[payload.backstory_id as RpgBackstoryId];
  if (backstory.classId !== starterPreset.classId) {
    throw new AppError(400, 'Выбранная предыстория не подходит для этого стартового класса.');
  }
  const localizedBackstory = resolveBackstoryForGender(backstory, gender);

  const tx = db.transaction(() => {
    const hero = ensureHeroExists(db, userId, nowMs);
    if (hero.character_created) {
      throw new AppError(409, 'Персонаж уже создан.');
    }

    const isFreshHero =
      hero.level === 1 && hero.battles_won === 0 && hero.quests_completed_count === 0;

    const world = getEldoriaWorldRegistry(db);
    let nextGold = hero.gold;
    if (isFreshHero) {
      db.prepare('DELETE FROM idle_rpg_inventory WHERE user_id = ?').run(userId);
      for (const eqId of starterPreset.equippedIds) {
        const tpl = world.getEquipmentById(eqId);
        if (tpl) {
          addRpgItemToInventory(db, userId, tpl.id, tpl.slot, world);
        }
      }
      for (const bagId of starterPreset.bagIds) {
        addRpgItemToInventory(db, userId, bagId, null, world);
      }
      addRpgConsumableToInventory(db, userId, 'travellers_bread', world);
      nextGold = 45 + backstory.bonusGold;
    } else {
      nextGold = hero.gold + backstory.bonusGold;
    }

    const settings = getIdleRpgFatigueSettings(db);
    const inventory = listRawInventory(db, userId, world);
    const { classInfo, stats } = computeHeroStats(
      hero.level,
      getEquippedTemplates(inventory),
      backstory.id,
      parseTalismanIds(hero.held_talismans_json),
      settings.base_fatigue,
      0
    );

    const welcomeLogs = appendLog(
      isFreshHero ? [] : parseLog(hero.log_json),
      'system',
      `${cleanName} (${localizedBackstory.name}, класс ${classInfo.name}) прибывает в Крепость Дубовый Щит! Поговорите с наставниками или откройте карту мира.`
    );

    db.prepare(
      `UPDATE idle_rpg_heroes
       SET character_name = ?,
           gender = ?,
           backstory_id = ?,
           character_created = 1,
           hp = ?,
           fatigue = 0,
           gold = ?,
           last_tick_at_ms = ?,
           log_json = ?,
           updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(
      cleanName,
      gender,
      backstory.id,
      stats.maxHp,
      nextGold,
      nowMs,
      JSON.stringify(welcomeLogs),
      userId
    );

    const updated = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updated, nowMs, null, world);
  });

  return tx.immediate();
}

export function tickIdleRpg(db: AppDatabase, userId: number, nowMs = Date.now()): IdleRpgStateDTO {
  const tx = db.transaction(() => {
    const hero = ensureHeroExists(db, userId, nowMs);
    const world = getEldoriaWorldRegistry(db);
    if (!hero.character_created) {
      return buildStateDto(db, hero, nowMs, null, world);
    }
    const { hero: updated, report } = settleIdleTicksInTx(db, hero, nowMs, world);
    return buildStateDto(db, updated, nowMs, report, world);
  });
  return tx.immediate();
}
