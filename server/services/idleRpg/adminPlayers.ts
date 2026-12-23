import type { AppDatabase } from '../../db/database.ts';
import { AppError } from '../../core/errors.ts';
import { getTodayDateKey } from '../coinService.ts';
import { getXpRequiredForNextLevel } from '../../../src/idleRpg/classes.ts';
import { resolveBackstoryForGender } from '../../../src/idleRpg/characterCreation.ts';
import {
  CASTLE_CONSTRUCTION_BLUEPRINTS,
  CASTLE_INITIAL_UNLOCKED_ROOM_IDS,
  isCastleBuildableRoomId,
} from '../../../src/idleRpg/castleConstruction.ts';
import { getEldoriaWorldRegistry } from '../idleRpgRegistryService.ts';
import type {
  AdminRpgPlayerActiveQuestDTO,
  AdminRpgPlayerCompletedQuestDTO,
  AdminRpgPlayerDetailDTO,
  AdminRpgPlayerSummaryDTO,
  CastleActiveBuildDTO,
  CastleConstructionStateDTO,
  CastleMaterialsStockDTO,
  CastleRoomConstructionStatus,
  CastleRoomProgressDTO,
  QuestCheckOutcomeDTO,
  RpgHeroGender,
} from '../../../src/types/idleRpg.ts';
import {
  computeSleepSnapshot,
  getIdleRpgFatigueSettings,
  getIdleRpgSiteCoinsLimitSettings,
  isHeroSleeping,
} from './settings.ts';
import {
  buildCompanionList,
  getSiteCoinsEarnedToday,
  listRawInventory,
  parseLog,
  parseQuestProgress,
  parseTalismanIds,
  resolveHeroFatigueState,
  type HeroRow,
  type QuestRow,
} from './core.ts';

interface UserRow {
  id: number;
  username: string;
  role: 'user' | 'premium' | 'admin';
  is_active: number;
  coins_balance: number;
}

interface CastleMaterialsRow {
  user_id: number;
  wood: number;
  metal: number;
  stone: number;
  luxury: number;
}

interface CastleRoomRow {
  user_id: number;
  room_id: string;
  status: 'building' | 'built';
  started_at_ms: number | null;
  completes_at_ms: number | null;
  built_at: string | null;
}

function buildEmptyHeroRow(userId: number): HeroRow {
  return {
    user_id: userId,
    character_name: '',
    gender: 'male',
    backstory_id: 'warrior_citadel_oath',
    character_created: 0,
    level: 1,
    xp: 0,
    hp: 100,
    gold: 45,
    location_id: 'oakshield_citadel',
    battles_won: 0,
    quests_completed_count: 0,
    last_tick_at_ms: 0,
    log_json: '[]',
    active_combat_json: null,
    in_battle_arena: 0,
    location_arena_id: null,
    held_talismans_json: '[]',
    vaulted_talismans_json: '[]',
    fatigue: 0,
    sleep_started_at_ms: null,
    sleep_ends_at_ms: null,
    sleep_start_fatigue: null,
    sleep_start_hp: null,
    fatigue_buffs_json: '[]',
    castle_visited: 0,
    castle_unlocked: 0,
    created_at: '',
    updated_at: '',
  };
}

/** Pure read-only castle construction & warehouse state snapshot (never writes to DB). */
function readCastleStateReadOnly(
  db: AppDatabase,
  userId: number,
  nowMs: number
): CastleConstructionStateDTO {
  const matRow = db
    .prepare(
      'SELECT user_id, wood, metal, stone, luxury FROM idle_rpg_castle_materials WHERE user_id = ?'
    )
    .get(userId) as CastleMaterialsRow | undefined;

  const materials: CastleMaterialsStockDTO = {
    wood: Math.max(0, Number(matRow?.wood ?? 0)),
    metal: Math.max(0, Number(matRow?.metal ?? 0)),
    stone: Math.max(0, Number(matRow?.stone ?? 0)),
    luxury: Math.max(0, Number(matRow?.luxury ?? 0)),
  };

  const roomRows = db
    .prepare(
      `SELECT user_id, room_id, status, started_at_ms, completes_at_ms, built_at
       FROM idle_rpg_castle_rooms
       WHERE user_id = ?`
    )
    .all(userId) as CastleRoomRow[];

  const rowMap = new Map<string, CastleRoomRow>();
  for (const r of roomRows) {
    if (isCastleBuildableRoomId(r.room_id)) {
      rowMap.set(r.room_id, r);
    }
  }

  const builtRoomIds: string[] = [];
  let activeBuild: CastleActiveBuildDTO | null = null;

  for (const bp of CASTLE_CONSTRUCTION_BLUEPRINTS) {
    const row = rowMap.get(bp.roomId);
    const isCompletedByTime =
      row?.status === 'building' && row.completes_at_ms != null && row.completes_at_ms <= nowMs;
    if (row?.status === 'built' || isCompletedByTime) {
      builtRoomIds.push(bp.roomId);
    } else if (
      row?.status === 'building' &&
      row.started_at_ms != null &&
      row.completes_at_ms != null
    ) {
      if (!activeBuild) {
        activeBuild = {
          room_id: bp.roomId,
          started_at_ms: row.started_at_ms,
          completes_at_ms: row.completes_at_ms,
          remaining_ms: Math.max(0, row.completes_at_ms - nowMs),
          duration_ms: Math.max(1000, row.completes_at_ms - row.started_at_ms),
        };
      }
    }
  }

  const builtSet = new Set(builtRoomIds);
  const rooms: CastleRoomProgressDTO[] = CASTLE_CONSTRUCTION_BLUEPRINTS.map((bp) => {
    const row = rowMap.get(bp.roomId);
    const isCompletedByTime =
      row?.status === 'building' && row.completes_at_ms != null && row.completes_at_ms <= nowMs;
    let status: CastleRoomConstructionStatus;
    let remainingMs = 0;

    if (row?.status === 'built' || isCompletedByTime) {
      status = 'built';
    } else if (row?.status === 'building' && row.completes_at_ms != null) {
      status = 'building';
      remainingMs = Math.max(0, row.completes_at_ms - nowMs);
    } else if (!bp.prerequisiteRoomId || builtSet.has(bp.prerequisiteRoomId)) {
      status = 'available';
    } else {
      status = 'locked';
    }

    return {
      room_id: bp.roomId,
      status,
      started_at_ms: row?.started_at_ms ?? null,
      completes_at_ms: row?.completes_at_ms ?? null,
      remaining_ms: remainingMs,
      built_at: row?.built_at ?? null,
    };
  });

  return {
    materials,
    unlocked_room_ids: [...CASTLE_INITIAL_UNLOCKED_ROOM_IDS, ...builtRoomIds],
    built_room_ids: builtRoomIds,
    rooms,
    active_build: activeBuild,
  };
}

export function listIdleRpgPlayersForAdmin(
  db: AppDatabase,
  nowMs = Date.now()
): AdminRpgPlayerSummaryDTO[] {
  const world = getEldoriaWorldRegistry(db);
  const settings = getIdleRpgFatigueSettings(db);
  const todayKey = getTodayDateKey();

  const users = db
    .prepare(
      `SELECT id, username, role, is_active, coins_balance
       FROM users
       ORDER BY LOWER(username) ASC, id ASC`
    )
    .all() as UserRow[];

  const heroRows = db.prepare('SELECT * FROM idle_rpg_heroes').all() as HeroRow[];
  const heroByUserId = new Map(heroRows.map((h) => [h.user_id, h]));

  const matRows = db
    .prepare('SELECT user_id, wood, metal, stone, luxury FROM idle_rpg_castle_materials')
    .all() as CastleMaterialsRow[];
  const matByUserId = new Map(matRows.map((m) => [m.user_id, m]));

  const invCounts = new Map<number, number>();
  for (const row of db
    .prepare('SELECT user_id, COUNT(*) AS cnt FROM idle_rpg_inventory GROUP BY user_id')
    .all() as Array<{ user_id: number; cnt: number }>) {
    invCounts.set(row.user_id, Number(row.cnt));
  }

  const companionCounts = new Map<number, number>();
  for (const row of db
    .prepare('SELECT user_id, COUNT(*) AS cnt FROM idle_rpg_companions GROUP BY user_id')
    .all() as Array<{ user_id: number; cnt: number }>) {
    companionCounts.set(row.user_id, Number(row.cnt));
  }

  const activeQuestCounts = new Map<number, number>();
  for (const row of db
    .prepare(
      "SELECT user_id, COUNT(*) AS cnt FROM idle_rpg_quests WHERE status = 'active' GROUP BY user_id"
    )
    .all() as Array<{ user_id: number; cnt: number }>) {
    activeQuestCounts.set(row.user_id, Number(row.cnt));
  }

  const builtRoomCounts = new Map<number, number>();
  for (const row of db
    .prepare(
      `SELECT user_id, room_id, status, completes_at_ms
       FROM idle_rpg_castle_rooms`
    )
    .all() as Array<{
    user_id: number;
    room_id: string;
    status: string;
    completes_at_ms: number | null;
  }>) {
    if (!isCastleBuildableRoomId(row.room_id)) continue;
    const isBuilt =
      row.status === 'built' ||
      (row.status === 'building' && row.completes_at_ms != null && row.completes_at_ms <= nowMs);
    if (isBuilt) {
      builtRoomCounts.set(row.user_id, (builtRoomCounts.get(row.user_id) ?? 0) + 1);
    }
  }

  const summaries: AdminRpgPlayerSummaryDTO[] = users.map((u) => {
    const rawHero = heroByUserId.get(u.id);
    const hero = rawHero ?? buildEmptyHeroRow(u.id);
    const hasHero = Boolean(rawHero && rawHero.character_created);
    const inventory = hasHero ? listRawInventory(db, u.id, world) : [];
    const { classInfo, stats, currentFatigue } = resolveHeroFatigueState(
      hero,
      inventory,
      settings,
      nowMs
    );
    const sleeping = hasHero && isHeroSleeping(hero, nowMs);
    const sleepSnap = sleeping
      ? computeSleepSnapshot(hero, stats.maxHp, stats.maxFatigue, nowMs)
      : null;
    const displayedHp = sleepSnap ? sleepSnap.liveHp : Math.min(hero.hp, stats.maxHp);
    const displayedFatigue = sleepSnap ? sleepSnap.liveFatigue : currentFatigue;
    const loc = world.getLocationById(hero.location_id);
    const mat = matByUserId.get(u.id);
    const normalizedGender: RpgHeroGender = hero.gender === 'female' ? 'female' : 'male';

    return {
      user_id: u.id,
      username: u.username,
      role: u.role,
      is_active: Boolean(u.is_active),
      character_created: hasHero,
      character_name: hasHero ? hero.character_name : '',
      gender: normalizedGender,
      class_id: classInfo.id,
      class_name: classInfo.name,
      class_accent_hex: classInfo.accentHex,
      level: hero.level,
      hp: displayedHp,
      max_hp: stats.maxHp,
      fatigue: displayedFatigue,
      max_fatigue: stats.maxFatigue,
      is_sleeping: sleeping,
      in_battle_arena: hasHero && loc.type === 'hostile' && Boolean(hero.in_battle_arena) && !sleeping,
      gold: hasHero ? hero.gold : 0,
      location_id: hero.location_id,
      location_name: loc.name,
      battles_won: hero.battles_won,
      quests_completed_count: hero.quests_completed_count,
      active_quests_count: activeQuestCounts.get(u.id) ?? 0,
      companions_count: companionCounts.get(u.id) ?? 0,
      inventory_count: invCounts.get(u.id) ?? 0,
      materials: {
        wood: Math.max(0, Number(mat?.wood ?? 0)),
        metal: Math.max(0, Number(mat?.metal ?? 0)),
        stone: Math.max(0, Number(mat?.stone ?? 0)),
        luxury: Math.max(0, Number(mat?.luxury ?? 0)),
      },
      built_rooms_count: builtRoomCounts.get(u.id) ?? 0,
      site_coins_earned_today: getSiteCoinsEarnedToday(db, u.id, todayKey),
      coins_balance: u.coins_balance ?? 0,
      updated_at: rawHero?.updated_at || null,
    };
  });

  summaries.sort((a, b) => {
    if (a.character_created !== b.character_created) {
      return a.character_created ? -1 : 1;
    }
    if (b.level !== a.level) return b.level - a.level;
    if (b.battles_won !== a.battles_won) return b.battles_won - a.battles_won;
    return a.username.localeCompare(b.username, 'ru', { sensitivity: 'base' });
  });

  return summaries;
}

export function getIdleRpgPlayerDetailForAdmin(
  db: AppDatabase,
  rawUserId: unknown,
  nowMs = Date.now()
): AdminRpgPlayerDetailDTO {
  const userId = Number(rawUserId);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new AppError(400, 'Некорректный идентификатор игрока.');
  }

  const user = db
    .prepare('SELECT id, username, role, is_active, coins_balance FROM users WHERE id = ?')
    .get(userId) as UserRow | undefined;

  if (!user) {
    throw new AppError(404, 'Пользователь не найден.');
  }

  const world = getEldoriaWorldRegistry(db);
  const settings = getIdleRpgFatigueSettings(db);
  const siteCoinsLimit = getIdleRpgSiteCoinsLimitSettings(db).daily_limit;
  const todayKey = getTodayDateKey();

  const rawHero = db
    .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
    .get(userId) as HeroRow | undefined;
  const hero = rawHero ?? buildEmptyHeroRow(userId);
  const hasHero = Boolean(rawHero && rawHero.character_created);

  const inventory = listRawInventory(db, userId, world);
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
  const sleeping = hasHero && isHeroSleeping(hero, nowMs);
  const sleepRemainingMs = sleeping ? Math.max(0, (hero.sleep_ends_at_ms ?? nowMs) - nowMs) : 0;
  const sleepSnap = sleeping
    ? computeSleepSnapshot(hero, stats.maxHp, stats.maxFatigue, nowMs)
    : null;
  const displayedHp = sleepSnap ? sleepSnap.liveHp : Math.min(hero.hp, stats.maxHp);
  const displayedFatigue = sleepSnap ? sleepSnap.liveFatigue : currentFatigue;

  const currentLoc = world.getLocationById(hero.location_id);
  const inBattleArena =
    hasHero && currentLoc.type === 'hostile' && Boolean(hero.in_battle_arena) && !sleeping;

  const companions = buildCompanionList(
    db,
    userId,
    hero.level,
    inventory,
    world,
    settings.base_fatigue
  );

  const castle = readCastleStateReadOnly(db, userId, nowMs);

  const questRows = db
    .prepare('SELECT * FROM idle_rpg_quests WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId) as QuestRow[];

  const activeQuests: AdminRpgPlayerActiveQuestDTO[] = [];
  const completedQuests: AdminRpgPlayerCompletedQuestDTO[] = [];
  let dailyQuestsCompletedToday = 0;

  for (const qRow of questRows) {
    const qDef = world.getQuestById(qRow.quest_id);
    const title = qDef?.title ?? qRow.quest_id;
    const npcName = qDef ? (world.npcMap[qDef.npcId]?.name ?? qDef.npcId) : '';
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
        kills_required: qDef?.requiredKills ?? 0,
        visited_location_ids: progress.visited_location_ids,
        talked_npc_ids: progress.talked_npc_ids,
        skirmish_completed: Boolean(progress.skirmish_completed),
        rested_to_zero: Boolean(progress.rested_to_zero) || (!sleeping && displayedFatigue <= 0),
        accepted_at: qRow.accepted_at,
        last_outcome: parsedOutcome,
        title,
        npc_name: npcName,
      });
    } else if (qRow.status === 'completed') {
      const repeatableDaily = Boolean(qDef?.repeatableDaily);
      if (repeatableDaily && qRow.completed_date === todayKey) {
        dailyQuestsCompletedToday += 1;
      }
      completedQuests.push({
        quest_id: qRow.quest_id,
        title,
        completed_date: qRow.completed_date,
        repeatable_daily: repeatableDaily,
      });
    }
  }

  const totalEquipmentCount = inventory.filter((item) => item.item_kind === 'equipment').length;
  const totalConsumablesCount = inventory.filter((item) => item.item_kind === 'consumable').length;
  const equippedItemsCount = inventory.filter(
    (item) => item.item_kind === 'equipment' && Boolean(item.equipped_slot)
  ).length;
  const siteCoinsEarnedToday = getSiteCoinsEarnedToday(db, userId, todayKey);
  const totalCastleMaterials =
    castle.materials.wood +
    castle.materials.metal +
    castle.materials.stone +
    castle.materials.luxury;

  return {
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      is_active: Boolean(user.is_active),
    },
    hero: {
      character_created: hasHero,
      character_name: hasHero ? hero.character_name : '',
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
      is_exhausted: hasHero && !sleeping && currentFatigue >= stats.maxFatigue,
      is_sleeping: sleeping,
      sleep_started_at_ms: sleeping ? hero.sleep_started_at_ms : null,
      sleep_ends_at_ms: sleeping ? hero.sleep_ends_at_ms : null,
      sleep_remaining_ms: sleepRemainingMs,
      active_fatigue_buffs: activeBuffs,
      gold: hasHero ? hero.gold : 0,
      location_id: hero.location_id,
      in_battle_arena: inBattleArena,
      location_arena_id: hero.location_arena_id ?? null,
      class_id: classInfo.id,
      class_info: classInfo,
      stats,
      battles_won: hero.battles_won,
      quests_completed_count: hero.quests_completed_count,
      site_coins_earned_today: siteCoinsEarnedToday,
      site_coins_daily_limit: siteCoinsLimit,
      coins_balance: user.coins_balance ?? 0,
      held_talisman_ids: heldTalismanIds,
      vaulted_talisman_ids: vaultedTalismanIds,
      castle_visited: Boolean(hero.castle_visited),
      castle_unlocked: Boolean(hero.castle_unlocked),
    },
    location_name: currentLoc.name,
    inventory,
    companions,
    castle,
    active_quests: activeQuests,
    completed_quests: completedQuests,
    statistics: {
      battles_won: hero.battles_won,
      quests_completed_count: hero.quests_completed_count,
      unique_quests_completed: completedQuests.length,
      active_quests_count: activeQuests.length,
      daily_quests_completed_today: dailyQuestsCompletedToday,
      site_coins_earned_today: siteCoinsEarnedToday,
      site_coins_daily_limit: siteCoinsLimit,
      coins_balance: user.coins_balance ?? 0,
      total_equipment_count: totalEquipmentCount,
      total_consumables_count: totalConsumablesCount,
      equipped_items_count: equippedItemsCount,
      companions_count: companions.length,
      held_talismans_count: heldTalismanIds.length,
      vaulted_talismans_count: vaultedTalismanIds.length,
      built_castle_rooms_count: castle.built_room_ids.length,
      total_castle_materials: totalCastleMaterials,
    },
    recent_log: parseLog(hero.log_json),
    created_at: rawHero?.created_at || null,
    updated_at: rawHero?.updated_at || null,
    last_tick_at_ms: hero.last_tick_at_ms,
    server_time_ms: nowMs,
  };
}
