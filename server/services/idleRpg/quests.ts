import crypto from 'node:crypto';
import type { AppDatabase } from '../../db/database.ts';
import { AppError } from '../../core/errors.ts';
import { getTodayDateKey } from '../coinService.ts';
import {
  getEffectiveItemLimit,
  getUserItemLimitUsage,
  recordUserItemAcquisition,
} from '../shopService.ts';
import { computeHeroStats } from '../../../src/idleRpg/classes.ts';
import {
  getTalismanById,
  RPG_TALISMAN_IDS,
} from '../../../src/idleRpg/talismans.ts';
import { getEldoriaWorldRegistry } from '../idleRpgRegistryService.ts';
import { MAX_PARTY_COMPANIONS } from '../../../src/idleRpg/stageSpec.ts';
import { getQuestPrerequisiteIds } from '../../../src/idleRpg/quests.ts';
import type {
  EquipmentTemplate,
  IdleRpgStateDTO,
  QuestCheckOutcomeDTO,
  QuestCompletionRewardDTO,
  QuestDefinition,
  QuestStage,
  RpgTalismanId,
} from '../../../src/types/idleRpg.ts';
import {
  IDLE_RPG_GAME_ID,
  getIdleRpgFatigueSettings,
  getIdleRpgSiteCoinsLimitSettings,
  serializeFatigueBuffs,
  requireCharacterCreated,
  requireNotSleeping,
  requireNotExhausted,
  addFatigue,
} from './settings.ts';
import {
  type QuestRewardOverrideRow,
  type HeroRow,
  parseTalismanIds,
  getEffectiveBackstoryId,
  type CompanionRow,
  type QuestRow,
  type StoredQuestProgress,
  parseQuestProgress,
  isCompanionInParty,
  randomIntInclusive,
  parseLog,
  appendLog,
  getSiteCoinsEarnedToday,
  listRawInventory,
  getEquippedTemplates,
  addRpgItemToInventory,
  resolveHeroFatigueState,
  ensureHeroExists,
  applyLevelUps,
} from './core.ts';
import {
  getUserNpcPlacements,
  buildUserNpcRuntimeMap,
  resolveEffectiveNpcLocation,
  applyQuestNpcMovesInTx,
  syncAutoAcceptedQuestsInTx,
} from './npcMobility.ts';
import { settleIdleTicksInTx } from './combatEngine.ts';
import { buildStateDto } from './stateBuilder.ts';

export function acceptQuest(
  db: AppDatabase,
  userId: number,
  questId: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof questId !== 'string' || !questId.trim()) {
    throw new AppError(400, 'Укажите задание.');
  }
  const world = getEldoriaWorldRegistry(db);
  const quest = world.getQuestById(questId.trim());
  if (!quest) {
    throw new AppError(404, 'Задание не найдено.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireCharacterCreated(hero);
    requireNotSleeping(hero, nowMs);

    const settings = getIdleRpgFatigueSettings(db);
    const inventory = listRawInventory(db, userId, world);
    const beforeState = resolveHeroFatigueState(hero, inventory, settings, nowMs);
    requireNotExhausted(beforeState.currentFatigue, beforeState.stats.maxFatigue);

    const placements = getUserNpcPlacements(db, userId);
    const npcRuntime = buildUserNpcRuntimeMap(db, userId, world, hero.level, nowMs, placements);
    const giverEffectiveLoc = resolveEffectiveNpcLocation(world, placements, quest.npcId, npcRuntime);
    const allowedLocationIds = new Set<string>([quest.locationId]);
    if (giverEffectiveLoc) {
      allowedLocationIds.add(giverEffectiveLoc.locationId);
    }
    const isGiverCompanion = isCompanionInParty(db, userId, quest.npcId);
    if (!isGiverCompanion && !allowedLocationIds.has(hero.location_id)) {
      throw new AppError(400, 'Чтобы взять это задание, перейдите в локацию NPC.');
    }
    if (hero.level < quest.minLevel) {
      throw new AppError(
        400,
        `Для задания «${quest.title}» требуется ${quest.minLevel}-й уровень.`
      );
    }

    const requiredPrereqIds = getQuestPrerequisiteIds(quest);
    if (requiredPrereqIds.length > 0) {
      const missingTitles: string[] = [];
      for (const prereqId of requiredPrereqIds) {
        const prereqDone = db
          .prepare(
            `SELECT status FROM idle_rpg_quests
             WHERE user_id = ? AND quest_id = ? AND status = 'completed'`
          )
          .get(userId, prereqId) as { status: string } | undefined;
        if (!prereqDone) {
          const prereqQuest = world.getQuestById(prereqId);
          missingTitles.push(prereqQuest ? `«${prereqQuest.title}»` : `«${prereqId}»`);
        }
      }
      if (missingTitles.length > 0) {
        throw new AppError(
          400,
          missingTitles.length === 1
            ? `Сначала завершите обязательное задание: ${missingTitles[0]}.`
            : `Сначала завершите обязательные задания: ${missingTitles.join(' и ')}.`
        );
      }
    }

    const initialProgress: StoredQuestProgress = {
      visited_location_ids:
        quest.requiredVisitLocationId && hero.location_id === quest.requiredVisitLocationId
          ? [hero.location_id]
          : [],
      talked_npc_ids: [],
      skirmish_completed: false,
    };
    const initialProgressJson = JSON.stringify(initialProgress);

    const todayKey = getTodayDateKey();
    const existing = db
      .prepare('SELECT * FROM idle_rpg_quests WHERE user_id = ? AND quest_id = ?')
      .get(userId, quest.id) as QuestRow | undefined;

    if (existing) {
      if (existing.status === 'active') {
        throw new AppError(409, 'Это задание уже активно.');
      }
      if (!quest.repeatableDaily) {
        throw new AppError(409, 'Это сюжетное задание уже выполнено.');
      }
      if (existing.completed_date === todayKey) {
        throw new AppError(409, 'Ежедневный контракт уже выполнен сегодня. Приходите завтра!');
      }

      db.prepare(
        `UPDATE idle_rpg_quests
         SET status = 'active', stage_id = ?, kills_done = 0, progress_json = ?, last_outcome_json = NULL,
             accepted_at = datetime('now'), updated_at = datetime('now')
         WHERE user_id = ? AND quest_id = ?`
      ).run(quest.initialStageId, initialProgressJson, userId, quest.id);
    } else {
      db.prepare(
        `INSERT INTO idle_rpg_quests (user_id, quest_id, status, stage_id, kills_done, progress_json)
         VALUES (?, ?, 'active', ?, 0, ?)`
      ).run(userId, quest.id, quest.initialStageId, initialProgressJson);
    }

    let logs = appendLog(
      parseLog(hero.log_json),
      'quest',
      `Принято задание: «${quest.title}».`
    );

    logs = applyQuestNpcMovesInTx(db, userId, world, quest.npcMovesOnAccept, quest.id, logs, nowMs);
    const initialStage = quest.stages[quest.initialStageId];
    if (initialStage?.npcMovesOnEnter?.length) {
      logs = applyQuestNpcMovesInTx(db, userId, world, initialStage.npcMovesOnEnter, quest.id, logs, nowMs);
    }

    if (quest.equipsAllTalismansOnAccept) {
      const allTalismans = [...RPG_TALISMAN_IDS];
      const boostedState = resolveHeroFatigueState(
        hero,
        inventory,
        settings,
        nowMs,
        hero.level,
        allTalismans
      );
      const nextFatigue = Math.min(beforeState.currentFatigue, boostedState.stats.maxFatigue);
      logs = appendLog(
        logs,
        'buff',
        'Все 12 Печатей Зверей сняты с Хранилища! Вы обрели колоссальную мощь Двенадцати Зверей перед схваткой с Пепельным Императором Шэнем!'
      );
      db.prepare(
        `UPDATE idle_rpg_heroes
         SET held_talismans_json = ?, hp = ?, fatigue = ?, log_json = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(
        JSON.stringify(allTalismans),
        boostedState.stats.maxHp,
        nextFatigue,
        JSON.stringify(logs),
        userId
      );
    } else {
      db.prepare(
        `UPDATE idle_rpg_heroes SET log_json = ?, updated_at = datetime('now') WHERE user_id = ?`
      ).run(JSON.stringify(logs), userId);
    }

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export const MIN_QUEST_SKIRMISH_DURATION_MS = 4000;
const SKIRMISH_MAX_ENEMIES_PER_WAVE = 4;

export interface QuestSkirmishSummaryPayload {
  rounds_cleared?: unknown;
  enemies_defeated?: unknown;
  total_damage_dealt?: unknown;
  turns_played?: unknown;
  typing_attempts?: unknown;
}

export function computeMinQuestSkirmishDurationMs(quest: QuestDefinition): number {
  const waveCount = Math.max(1, quest.skirmishChallenge?.waveEnemyIds.length ?? 1);
  return Math.max(MIN_QUEST_SKIRMISH_DURATION_MS, waveCount * MIN_QUEST_SKIRMISH_DURATION_MS);
}

function validateQuestSkirmishSummary(
  world: ReturnType<typeof getEldoriaWorldRegistry>,
  quest: QuestDefinition,
  summary: unknown
): void {
  const challenge = quest.skirmishChallenge;
  if (!challenge) return;

  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
    throw new AppError(400, 'Отсутствует боевая сводка стычки. Пройдите бой полностью.');
  }

  const record = summary as QuestSkirmishSummaryPayload;
  const waves = challenge.waveEnemyIds;
  const expectedRounds = Math.max(1, waves.length);

  let expectedEnemies = 0;
  let expectedTotalHp = 0;
  for (const wave of waves) {
    const capped = wave.slice(0, SKIRMISH_MAX_ENEMIES_PER_WAVE);
    for (const enemyId of capped) {
      expectedEnemies += 1;
      const enemy = world.enemyMap[enemyId];
      expectedTotalHp += enemy ? Math.max(25, enemy.maxHp) : 25;
    }
  }
  expectedEnemies = Math.max(1, expectedEnemies);
  const minExpectedDamage = Math.max(20, Math.floor(expectedTotalHp * 0.85));

  const roundsCleared = Number(record.rounds_cleared);
  const enemiesDefeated = Number(record.enemies_defeated);
  const totalDamageDealt = Number(record.total_damage_dealt);
  const turnsPlayed = Number(record.turns_played);

  if (!Number.isInteger(roundsCleared) || roundsCleared !== expectedRounds) {
    throw new AppError(
      400,
      'Количество пройденных раундов не соответствует требованиям сюжетной стычки.'
    );
  }
  if (!Number.isInteger(enemiesDefeated) || enemiesDefeated < expectedEnemies) {
    throw new AppError(
      400,
      'Недостаточно побеждённых противников для засчитывания победы в стычке.'
    );
  }
  if (
    !Number.isFinite(totalDamageDealt) ||
    totalDamageDealt < minExpectedDamage ||
    totalDamageDealt > 500_000
  ) {
    throw new AppError(
      400,
      'Боевая сводка урона не соответствует характеристикам противников в стычке.'
    );
  }
  if (!Number.isInteger(turnsPlayed) || turnsPlayed < expectedRounds) {
    throw new AppError(400, 'Некорректное число ходов в боевой сводке стычки.');
  }
}

function isStageEligibleForSkirmish(stage: QuestStage): boolean {
  return Boolean(
    stage.requiredSkirmishComplete || stage.choices.some((c) => c.triggersSkirmishOnSuccess)
  );
}

function assertStagePlacementInTx(
  db: AppDatabase,
  userId: number,
  world: ReturnType<typeof getEldoriaWorldRegistry>,
  hero: HeroRow,
  quest: QuestDefinition,
  stage: QuestStage,
  nowMs: number
): void {
  const placements = getUserNpcPlacements(db, userId);
  const effectiveNpcId =
    stage.requiredNpcId ?? (!stage.requiredLocationId ? quest.npcId : undefined);
  const effectiveLocId =
    stage.requiredLocationId ?? (!effectiveNpcId ? quest.locationId : undefined);

  if (effectiveLocId && hero.location_id !== effectiveLocId) {
    const stageLocName =
      world.getLocationByIdStrict(effectiveLocId)?.name ?? effectiveLocId;
    throw new AppError(
      400,
      `Чтобы продолжить, перейдите в локацию «${stageLocName}».`
    );
  }

  if (effectiveNpcId && !isCompanionInParty(db, userId, effectiveNpcId)) {
    const reqNpc = world.npcMap[effectiveNpcId];
    const npcRuntime = buildUserNpcRuntimeMap(db, userId, world, hero.level, nowMs, placements);
    const reqNpcLoc = resolveEffectiveNpcLocation(world, placements, effectiveNpcId, npcRuntime);
    const expectedLocId = reqNpcLoc?.locationId ?? reqNpc?.locationId ?? quest.locationId;
    if (expectedLocId && hero.location_id !== expectedLocId) {
      const npcLocName =
        world.getLocationByIdStrict(expectedLocId)?.name ?? expectedLocId;
      throw new AppError(
        400,
        reqNpc
          ? `Это действие доступно у «${reqNpc.name}» в локации «${npcLocName}».`
          : `Чтобы продолжить, перейдите в локацию «${npcLocName}».`
      );
    }
  }
}

function timingSafeTokenMatch(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function generateSkirmishSessionToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

export function startQuestSkirmish(
  db: AppDatabase,
  userId: number,
  questId: unknown,
  nowMs = Date.now()
): {
  state: IdleRpgStateDTO;
  skirmish_session_token: string | null;
  started_at_ms: number | null;
  min_duration_ms: number;
} {
  if (typeof questId !== 'string' || !questId.trim()) {
    throw new AppError(400, 'Укажите идентификатор задания.');
  }
  const world = getEldoriaWorldRegistry(db);
  const quest = world.getQuestById(questId.trim());
  if (!quest || !quest.skirmishChallenge) {
    throw new AppError(404, 'Задание со стычкой не найдено.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireCharacterCreated(hero);
    requireNotSleeping(hero, nowMs);

    const minDurationMs = computeMinQuestSkirmishDurationMs(quest);

    const qRow = db
      .prepare(`SELECT * FROM idle_rpg_quests WHERE user_id = ? AND quest_id = ? AND status = 'active'`)
      .get(userId, quest.id) as QuestRow | undefined;

    if (!qRow) {
      throw new AppError(404, 'Задание не активно.');
    }

    const stage = quest.stages[qRow.stage_id];
    if (!stage) {
      throw new AppError(500, 'Этап задания не найден.');
    }
    if (!isStageEligibleForSkirmish(stage)) {
      throw new AppError(400, 'На текущем этапе этого задания стычка ещё недоступна.');
    }

    assertStagePlacementInTx(db, userId, world, hero, quest, stage, nowMs);

    const progress = parseQuestProgress(qRow.progress_json);
    if (progress.skirmish_completed) {
      const updatedHero = db
        .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
        .get(userId) as HeroRow;
      return {
        state: buildStateDto(db, updatedHero, nowMs, null),
        skirmish_session_token: null,
        started_at_ms: null,
        min_duration_ms: minDurationMs,
      };
    }

    const token = generateSkirmishSessionToken();
    const nextProgress: StoredQuestProgress = {
      ...progress,
      skirmish_session_token: token,
      skirmish_started_at_ms: Math.floor(nowMs),
    };
    db.prepare(
      `UPDATE idle_rpg_quests
       SET progress_json = ?, updated_at = datetime('now')
       WHERE user_id = ? AND quest_id = ?`
    ).run(JSON.stringify(nextProgress), userId, quest.id);

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return {
      state: buildStateDto(db, updatedHero, nowMs, null),
      skirmish_session_token: token,
      started_at_ms: Math.floor(nowMs),
      min_duration_ms: minDurationMs,
    };
  });

  return tx.immediate();
}

export function completeQuestSkirmish(
  db: AppDatabase,
  userId: number,
  questId: unknown,
  sessionToken: unknown,
  summary: unknown,
  nowMs = Date.now()
): IdleRpgStateDTO {
  if (typeof questId !== 'string' || !questId.trim()) {
    throw new AppError(400, 'Укажите идентификатор задания.');
  }
  const world = getEldoriaWorldRegistry(db);
  const quest = world.getQuestById(questId.trim());
  if (!quest || !quest.skirmishChallenge) {
    throw new AppError(404, 'Задание со стычкой не найдено.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireCharacterCreated(hero);
    requireNotSleeping(hero, nowMs);

    const qRow = db
      .prepare(`SELECT * FROM idle_rpg_quests WHERE user_id = ? AND quest_id = ? AND status = 'active'`)
      .get(userId, quest.id) as QuestRow | undefined;

    if (!qRow) {
      throw new AppError(404, 'Задание не активно.');
    }

    const progress = parseQuestProgress(qRow.progress_json);
    if (progress.skirmish_completed) {
      const updatedHero = db
        .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
        .get(userId) as HeroRow;
      return buildStateDto(db, updatedHero, nowMs, null);
    }

    const stage = quest.stages[qRow.stage_id];
    if (!stage) {
      throw new AppError(500, 'Этап задания не найден.');
    }
    if (!isStageEligibleForSkirmish(stage)) {
      throw new AppError(400, 'На текущем этапе этого задания стычка ещё недоступна.');
    }

    assertStagePlacementInTx(db, userId, world, hero, quest, stage, nowMs);

    if (!progress.skirmish_session_token || typeof progress.skirmish_started_at_ms !== 'number') {
      throw new AppError(400, 'Стычка не была запущена. Начните бой заново.');
    }
    if (
      typeof sessionToken !== 'string' ||
      !sessionToken.trim() ||
      !timingSafeTokenMatch(progress.skirmish_session_token, sessionToken.trim())
    ) {
      throw new AppError(403, 'Недействительный токен стычки. Начните бой заново.');
    }
    const minDurationMs = computeMinQuestSkirmishDurationMs(quest);
    const elapsedMs = nowMs - progress.skirmish_started_at_ms;
    if (elapsedMs < minDurationMs) {
      throw new AppError(400, 'Стычка завершилась слишком быстро. Повторите попытку.');
    }

    validateQuestSkirmishSummary(world, quest, summary);

    const pendingNextStageId =
      progress.skirmish_pending_next_stage_id && quest.stages[progress.skirmish_pending_next_stage_id]
        ? progress.skirmish_pending_next_stage_id
        : null;
    const pendingOutcomeJson = progress.skirmish_pending_choice_outcome_json ?? null;
    const pendingTeleportLocId =
      progress.skirmish_pending_teleport_location_id &&
      world.getLocationByIdStrict(progress.skirmish_pending_teleport_location_id)
        ? progress.skirmish_pending_teleport_location_id
        : null;

    const nextProgress: StoredQuestProgress = {
      visited_location_ids: progress.visited_location_ids,
      talked_npc_ids: progress.talked_npc_ids,
      skirmish_completed: true,
      rested_to_zero: progress.rested_to_zero,
    };

    if (pendingNextStageId) {
      db.prepare(
        `UPDATE idle_rpg_quests
         SET stage_id = ?, last_outcome_json = COALESCE(?, last_outcome_json), progress_json = ?, updated_at = datetime('now')
         WHERE user_id = ? AND quest_id = ?`
      ).run(pendingNextStageId, pendingOutcomeJson, JSON.stringify(nextProgress), userId, quest.id);
    } else {
      db.prepare(
        `UPDATE idle_rpg_quests
         SET progress_json = ?, updated_at = datetime('now')
         WHERE user_id = ? AND quest_id = ?`
      ).run(JSON.stringify(nextProgress), userId, quest.id);
    }

    let nextLogs = appendLog(
      parseLog(hero.log_json),
      'quest',
      quest.skirmishChallenge!.victoryNotice ??
        `Победа в стычке «${quest.skirmishChallenge!.title}»! Вернитесь к NPC, чтобы завершить задание «${quest.title}».`
    );
    if (progress.skirmish_pending_choice_npc_moves?.length) {
      nextLogs = applyQuestNpcMovesInTx(
        db,
        userId,
        world,
        progress.skirmish_pending_choice_npc_moves,
        quest.id,
        nextLogs,
        nowMs
      );
    }
    if (pendingNextStageId) {
      const nextStageDef = quest.stages[pendingNextStageId];
      if (nextStageDef?.npcMovesOnEnter?.length) {
        nextLogs = applyQuestNpcMovesInTx(
          db,
          userId,
          world,
          nextStageDef.npcMovesOnEnter,
          quest.id,
          nextLogs,
          nowMs
        );
      }
    }
    if (quest.skirmishChallenge!.npcMovesOnSkirmishComplete?.length) {
      nextLogs = applyQuestNpcMovesInTx(
        db,
        userId,
        world,
        quest.skirmishChallenge!.npcMovesOnSkirmishComplete,
        quest.id,
        nextLogs,
        nowMs
      );
    }
    const nextHeroLocationId = pendingTeleportLocId ?? hero.location_id;
    db.prepare(
      `UPDATE idle_rpg_heroes
       SET log_json = ?,
           location_id = ?,
           castle_visited = CASE WHEN ? = 'player_castle' THEN 1 ELSE castle_visited END,
           in_battle_arena = 0,
           updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(JSON.stringify(nextLogs), nextHeroLocationId, nextHeroLocationId, userId);

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;
    return buildStateDto(db, updatedHero, nowMs, null);
  });

  return tx.immediate();
}

export function resolveQuestChoice(
  db: AppDatabase,
  userId: number,
  questId: unknown,
  choiceId: unknown,
  nowMs = Date.now()
): {
  state: IdleRpgStateDTO;
  completion: QuestCompletionRewardDTO | null;
  outcome: QuestCheckOutcomeDTO;
  skirmish_session_token?: string | null;
  skirmish_started_at_ms?: number | null;
} {
  if (typeof questId !== 'string' || typeof choiceId !== 'string') {
    throw new AppError(400, 'Укажите задание и выбранное действие.');
  }
  const world = getEldoriaWorldRegistry(db);
  const quest = world.getQuestById(questId.trim());
  if (!quest) {
    throw new AppError(404, 'Задание не найдено.');
  }

  const tx = db.transaction(() => {
    const initial = ensureHeroExists(db, userId, nowMs);
    const { hero } = settleIdleTicksInTx(db, initial, nowMs);
    requireCharacterCreated(hero);
    requireNotSleeping(hero, nowMs);
    const settings = getIdleRpgFatigueSettings(db);

    const qRow = db
      .prepare(`SELECT * FROM idle_rpg_quests WHERE user_id = ? AND quest_id = ? AND status = 'active'`)
      .get(userId, quest.id) as QuestRow | undefined;

    if (!qRow) {
      throw new AppError(404, 'Задание не активно.');
    }

    const progress = parseQuestProgress(qRow.progress_json);

    if (
      quest.requiredVisitLocationId &&
      hero.location_id !== quest.requiredVisitLocationId &&
      !progress.visited_location_ids.includes(quest.requiredVisitLocationId)
    ) {
      const visitLocName =
        world.getLocationByIdStrict(quest.requiredVisitLocationId)?.name ??
        quest.requiredVisitLocationId;
      throw new AppError(
        400,
        `Сначала отправьтесь в локацию «${visitLocName}», чтобы выполнить цель похода.`
      );
    }

    if (
      quest.requiredTalkNpcId &&
      !progress.talked_npc_ids.includes(quest.requiredTalkNpcId)
    ) {
      const talkNpcName = world.npcMap[quest.requiredTalkNpcId]?.name ?? quest.requiredTalkNpcId;
      throw new AppError(
        400,
        `Сначала поговорите с персонажем «${talkNpcName}», чтобы продолжить задание.`
      );
    }

    if (quest.requiredKills && qRow.kills_done < quest.requiredKills) {
      const reqEnemy = quest.requiredEnemyId ? world.enemyMap[quest.requiredEnemyId]?.name : null;
      const reqLoc = quest.requiredBattleLocationId
        ? world.getLocationByIdStrict(quest.requiredBattleLocationId)?.name ??
          quest.requiredBattleLocationId
        : null;
      const targetText = reqEnemy
        ? `«${reqEnemy}»${reqLoc ? ` в «${reqLoc}»` : ''}`
        : `врагов в «${reqLoc ?? 'враждебной локации'}»`;
      throw new AppError(
        400,
        `Сначала победите ${targetText} (${qRow.kills_done}/${quest.requiredKills}).`
      );
    }

    const stage = quest.stages[qRow.stage_id];
    if (!stage) {
      throw new AppError(500, 'Этап задания не найден.');
    }

    if (stage.requiredSkirmishComplete && !progress.skirmish_completed) {
      throw new AppError(
        400,
        quest.skirmishChallenge
          ? `Сначала одержите победу в стычке «${quest.skirmishChallenge.title}».`
          : 'Сначала одержите победу в сюжетной стычке.'
      );
    }

    assertStagePlacementInTx(db, userId, world, hero, quest, stage, nowMs);

    const choice = stage.choices.find((c) => c.id === choiceId.trim());
    if (!choice) {
      throw new AppError(400, 'Недопустимый вариант выбора для текущего этапа.');
    }

    const inventory = listRawInventory(db, userId);
    const activeBackstoryId = getEffectiveBackstoryId(hero);
    const currentHeldTalismans = parseTalismanIds(hero.held_talismans_json);
    const beforeState = resolveHeroFatigueState(
      hero,
      inventory,
      settings,
      nowMs,
      hero.level,
      currentHeldTalismans
    );
    if (stage.requiredFatigueZero && !progress.rested_to_zero && beforeState.currentFatigue > 0) {
      throw new AppError(
        400,
        `Сначала полностью отдохните до 0 усталости (сейчас ${beforeState.currentFatigue}/${beforeState.stats.maxFatigue}). Поспите в городе или замке либо используйте припасы.`
      );
    }
    requireNotExhausted(beforeState.currentFatigue, beforeState.stats.maxFatigue);
    const { classInfo, stats } = beforeState;
    const spentFatigue = addFatigue(beforeState.currentFatigue, settings.quest_cost, stats.maxFatigue);
    const fatigueCostSuffix = settings.quest_cost > 0 ? ` (+${settings.quest_cost} уст.)` : '';

    let passed = true;
    let roll: number | null = null;
    let statBonus: number | null = null;
    let classBonus: number | null = null;
    let total: number | null = null;
    let dc: number | null = null;
    let hpLost = 0;

    if (choice.check) {
      roll = randomIntInclusive(1, 20);
      const statVal = stats[choice.check.stat];
      statBonus = statVal * 2;
      classBonus = choice.check.favoredClasses?.includes(classInfo.id) ? 4 : 0;
      total = roll + statBonus + classBonus;
      dc = choice.check.dc;
      // Natural 20 always succeeds; natural 1 always fails
      passed = roll === 20 ? true : roll === 1 ? false : total >= dc;
      if (!passed && choice.failureHpDamage && choice.failureHpDamage > 0) {
        hpLost = Math.min(Math.max(1, hero.hp - 1), choice.failureHpDamage);
      }
    }

    const narrative = passed
      ? choice.successNarrative
      : choice.failureNarrative ?? choice.successNarrative;

    const outcome: QuestCheckOutcomeDTO = {
      choice_label: choice.label,
      passed,
      stat: choice.check?.stat ?? null,
      roll,
      stat_bonus: statBonus,
      class_bonus: classBonus,
      total,
      dc,
      narrative,
      hp_lost: hpLost,
    };

    const nextStageId = passed
      ? choice.successNextStageId
      : choice.failureNextStageId !== undefined
        ? choice.failureNextStageId
        : choice.successNextStageId;

    let nextHp = Math.max(1, hero.hp - hpLost);
    let logs = parseLog(hero.log_json);
    let completion: QuestCompletionRewardDTO | null = null;

    const hasNextStage = Boolean(nextStageId && quest.stages[nextStageId]);
    const shouldDeferForSkirmish = Boolean(
      hasNextStage &&
        passed &&
        choice.triggersSkirmishOnSuccess &&
        quest.skirmishChallenge &&
        !progress.skirmish_completed
    );

    const teleportLocationId =
      passed &&
      choice.teleportHeroLocationIdOnSuccess &&
      world.getLocationByIdStrict(choice.teleportHeroLocationIdOnSuccess)
        ? choice.teleportHeroLocationIdOnSuccess
        : hero.location_id;

    const choiceNpcMoves = passed ? choice.npcMovesOnSuccess : choice.npcMovesOnFailure;
    if (choiceNpcMoves?.length && !shouldDeferForSkirmish) {
      logs = applyQuestNpcMovesInTx(db, userId, world, choiceNpcMoves, quest.id, logs, nowMs);
    }

    let issuedSkirmishToken: string | null = null;
    let issuedSkirmishStartedAtMs: number | null = null;

    if (hasNextStage && nextStageId) {
      if (shouldDeferForSkirmish) {
        // Keep stage_id on the pre-battle stage and issue a server-verified skirmish token.
        // The actual transition to nextStageId happens only inside completeQuestSkirmish on verified victory.
        issuedSkirmishToken = generateSkirmishSessionToken();
        issuedSkirmishStartedAtMs = Math.floor(nowMs);
        const alreadyRetryingPending =
          progress.skirmish_pending_next_stage_id === nextStageId;
        const effectiveFatigue = alreadyRetryingPending ? beforeState.currentFatigue : spentFatigue;
        const nextProgress: StoredQuestProgress = {
          ...progress,
          skirmish_session_token: issuedSkirmishToken,
          skirmish_started_at_ms: issuedSkirmishStartedAtMs,
          skirmish_pending_next_stage_id: nextStageId,
          skirmish_pending_choice_outcome_json: JSON.stringify(outcome),
          skirmish_pending_teleport_location_id:
            teleportLocationId !== hero.location_id ? teleportLocationId : null,
          ...(choiceNpcMoves?.length ? { skirmish_pending_choice_npc_moves: choiceNpcMoves } : {}),
        };
        db.prepare(
          `UPDATE idle_rpg_quests
           SET progress_json = ?, updated_at = datetime('now')
           WHERE user_id = ? AND quest_id = ?`
        ).run(JSON.stringify(nextProgress), userId, quest.id);

        if (!alreadyRetryingPending) {
          logs = appendLog(
            logs,
            'quest',
            `Задание «${quest.title}»: начинается сюжетная стычка «${quest.skirmishChallenge!.title}»${fatigueCostSuffix}.`
          );
          if (effectiveFatigue >= stats.maxFatigue) {
            logs = appendLog(
              logs,
              'system',
              'Шкала усталости заполнена! Отправляйтесь в мирный город и ложитесь спать или передохните.'
            );
          }
        }

        db.prepare(
          `UPDATE idle_rpg_heroes
           SET hp = ?, fatigue = ?, fatigue_buffs_json = ?, log_json = ?, in_battle_arena = 0, updated_at = datetime('now')
           WHERE user_id = ?`
        ).run(
          nextHp,
          effectiveFatigue,
          serializeFatigueBuffs(beforeState.activeBuffs),
          JSON.stringify(logs),
          userId
        );
      } else {
        // Advance to next branching stage
        db.prepare(
          `UPDATE idle_rpg_quests
           SET stage_id = ?, last_outcome_json = ?, updated_at = datetime('now')
           WHERE user_id = ? AND quest_id = ?`
        ).run(nextStageId, JSON.stringify(outcome), userId, quest.id);

        const nextStageDef = quest.stages[nextStageId];
        if (nextStageDef?.npcMovesOnEnter?.length) {
          logs = applyQuestNpcMovesInTx(
            db,
            userId,
            world,
            nextStageDef.npcMovesOnEnter,
            quest.id,
            logs,
            nowMs
          );
        }

        logs = appendLog(
          logs,
          'quest',
          `Задание «${quest.title}»: ${passed ? 'проверка пройдена' : 'испытание далось нелегко'}${fatigueCostSuffix}.`
        );
        if (spentFatigue >= stats.maxFatigue) {
          logs = appendLog(
            logs,
            'system',
            'Шкала усталости заполнена! Отправляйтесь в мирный город и ложитесь спать или передохните.'
          );
        }

        db.prepare(
          `UPDATE idle_rpg_heroes
           SET hp = ?,
               fatigue = ?,
               fatigue_buffs_json = ?,
               log_json = ?,
               location_id = ?,
               castle_visited = CASE WHEN ? = 'player_castle' THEN 1 ELSE castle_visited END,
               in_battle_arena = 0,
               updated_at = datetime('now')
           WHERE user_id = ?`
        ).run(
          nextHp,
          spentFatigue,
          serializeFatigueBuffs(beforeState.activeBuffs),
          JSON.stringify(logs),
          teleportLocationId,
          teleportLocationId,
          userId
        );
      }
    } else {
      // Complete quest and award RPG + Site rewards atomically!
      const todayKey = getTodayDateKey();
      const mult = passed
        ? choice.successRewardMultiplier ?? 1
        : choice.failureRewardMultiplier ?? 0.85;

      const xpGained = Math.round(quest.rewards.xp * mult);
      const goldGained = Math.round(quest.rewards.gold * mult);

      const lv = applyLevelUps(hero.level, hero.xp + xpGained);
      const leveledUp = lv.levelsGained > 0;

      // Update held/vaulted talisman state when completing storyline chapters
      let nextHeldTalismans = [...currentHeldTalismans];
      let nextVaultedTalismans = parseTalismanIds(hero.vaulted_talismans_json);
      let talismanGranted: RpgTalismanId | null = null;
      let talismanSubmitted: RpgTalismanId | null = null;

      if (quest.grantsTalismanId) {
        if (!nextHeldTalismans.includes(quest.grantsTalismanId)) {
          nextHeldTalismans.push(quest.grantsTalismanId);
        }
        talismanGranted = quest.grantsTalismanId;
      }
      if (quest.submitsTalismanId) {
        nextHeldTalismans = nextHeldTalismans.filter((id) => id !== quest.submitsTalismanId);
        if (!nextVaultedTalismans.includes(quest.submitsTalismanId)) {
          nextVaultedTalismans.push(quest.submitsTalismanId);
        }
        talismanSubmitted = quest.submitsTalismanId;
      }
      if (quest.sealsAllTalismansOnComplete) {
        nextHeldTalismans = [];
        nextVaultedTalismans = [...RPG_TALISMAN_IDS];
      }

      const nextComputed = computeHeroStats(
        lv.level,
        getEquippedTemplates(inventory),
        activeBackstoryId,
        nextHeldTalismans,
        settings.base_fatigue,
        beforeState.buffBonus
      );
      if (leveledUp) {
        nextHp = nextComputed.stats.maxHp;
      } else if (nextComputed.stats.maxHp > stats.maxHp) {
        nextHp = Math.min(
          nextComputed.stats.maxHp,
          nextHp + (nextComputed.stats.maxHp - stats.maxHp)
        );
      } else {
        nextHp = Math.min(nextHp, nextComputed.stats.maxHp);
      }

      const nextFatigue = Math.min(spentFatigue, nextComputed.stats.maxFatigue);

      // 1. Grant RPG equipment items
      const rpgItemsAwarded: EquipmentTemplate[] = [];
      for (const tplId of quest.rewards.rpgItemIds ?? []) {
        const added = addRpgItemToInventory(db, userId, tplId, null);
        if (added) rpgItemsAwarded.push(added);
      }

      const rewardOverride = db
        .prepare(
          `SELECT quest_id, site_coins, site_inventory_item_id, updated_by_username, updated_at
           FROM idle_rpg_quest_rewards
           WHERE quest_id = ?`
        )
        .get(quest.id) as QuestRewardOverrideRow | undefined;

      const effectiveSiteCoins = rewardOverride
        ? rewardOverride.site_coins
        : quest.rewards.siteCoins;
      const effectiveSiteItemId = rewardOverride
        ? rewardOverride.site_inventory_item_id
        : (quest.rewards.siteInventoryItemId ?? null);

      // 2. Grant real site е-баллы (subject to daily cap)
      const earnedToday = getSiteCoinsEarnedToday(db, userId, todayKey);
      const dailyLimit = getIdleRpgSiteCoinsLimitSettings(db).daily_limit;
      const remainingDaily = Math.max(0, dailyLimit - earnedToday);
      const rawSiteCoins =
        effectiveSiteCoins > 0
          ? Math.max(1, Math.round(effectiveSiteCoins * (passed ? 1 : 0.75)))
          : 0;
      const siteCoinsAwarded = Math.min(rawSiteCoins, remainingDaily);
      const siteCoinsCapped = rawSiteCoins > remainingDaily;

      if (siteCoinsAwarded > 0) {
        db.prepare(
          `INSERT INTO coin_transactions (user_id, amount, reason, related_game_id, granted_date)
           VALUES (?, ?, 'minigame_reward', ?, ?)`
        ).run(userId, siteCoinsAwarded, IDLE_RPG_GAME_ID, todayKey);

        db.prepare('UPDATE users SET coins_balance = coins_balance + ? WHERE id = ?').run(
          siteCoinsAwarded,
          userId
        );
      }

      // 3. Grant real site inventory reward item into `user_inventory` (STRICTLY gated by `eldoria_reward = 1` and unified per-user limit)
      let siteItemAwarded: QuestCompletionRewardDTO['site_item_awarded'] = null;
      let siteItemSkippedDueToLimit: { name: string; limit: number } | null = null;
      if (effectiveSiteItemId) {
        const shopItem = db
          .prepare(
            'SELECT id, name, stackable, max_per_user FROM shop_items WHERE id = ? AND eldoria_reward = 1'
          )
          .get(effectiveSiteItemId) as
          | { id: string; name: string; stackable: number; max_per_user: number | null }
          | undefined;

        if (shopItem) {
          const effectiveLimit = getEffectiveItemLimit(shopItem);
          const { used } = getUserItemLimitUsage(db, userId, shopItem.id);
          const canGrant = effectiveLimit === null || used + 1 <= effectiveLimit;

          if (canGrant) {
            db.prepare(
              `INSERT INTO user_inventory (user_id, item_id, quantity)
               VALUES (?, ?, 1)
               ON CONFLICT(user_id, item_id) DO UPDATE SET
                 quantity = quantity + 1,
                 updated_at = datetime('now')`
            ).run(userId, shopItem.id);

            recordUserItemAcquisition(db, userId, shopItem.id, 1, 'eldoria_quest');

            siteItemAwarded = {
              item_id: shopItem.id,
              name: shopItem.name,
              quantity: 1,
            };
          } else if (effectiveLimit !== null) {
            siteItemSkippedDueToLimit = {
              name: shopItem.name,
              limit: effectiveLimit,
            };
          }
        }
      }

      db.prepare(
        `UPDATE idle_rpg_quests
         SET status = 'completed', last_outcome_json = ?, completed_date = ?, updated_at = datetime('now')
         WHERE user_id = ? AND quest_id = ?`
      ).run(JSON.stringify(outcome), todayKey, userId, quest.id);

      const rewardParts: string[] = [`+${xpGained} XP`, `+${goldGained} з.`];
      if (siteCoinsAwarded > 0) rewardParts.push(`+${siteCoinsAwarded} Е на сайт`);
      if (siteItemAwarded) rewardParts.push(`предмет «${siteItemAwarded.name}» в инвентарь сайта`);

      logs = appendLog(
        logs,
        'quest',
        `Задание «${quest.title}» завершено${fatigueCostSuffix}! Награда: ${rewardParts.join(', ')}.`
      );
      if (siteItemSkippedDueToLimit) {
        logs = appendLog(
          logs,
          'system',
          `Предмет «${siteItemSkippedDueToLimit.name}» не выдан: достигнут лимит получения на игрока (${siteItemSkippedDueToLimit.limit} шт.).`
        );
      }
      if (nextFatigue >= nextComputed.stats.maxFatigue) {
        logs = appendLog(
          logs,
          'system',
          'Шкала усталости заполнена! Отправляйтесь в мирный город и ложитесь спать или передохните.'
        );
      }

      if (talismanGranted) {
        const tDef = getTalismanById(talismanGranted);
        if (tDef) {
          logs = appendLog(
            logs,
            'buff',
            `Получена ${tDef.name} (${tDef.powerName})! Сильный бафф активен: ${tDef.buffSummary}.`
          );
        }
      }
      if (talismanSubmitted) {
        const tDef = getTalismanById(talismanSubmitted);
        if (tDef) {
          logs = appendLog(
            logs,
            'quest',
            `${tDef.name} запечатана в Хранилище (${nextVaultedTalismans.length}/12). Пора искать следующую Печать!`
          );
        }
      }
      if (quest.sealsAllTalismansOnComplete) {
        logs = appendLog(
          logs,
          'quest',
          'Пепельный Император Шэнь вновь обращён в камень! Все 12 Печатей Зверей заперты в Хранилище Элдории.'
        );
      }

      if (quest.npcMovesOnComplete?.length) {
        logs = applyQuestNpcMovesInTx(db, userId, world, quest.npcMovesOnComplete, quest.id, logs, nowMs);
      }

      const autoRecruitedCompanions: { npc_id: string; name: string }[] = [];
      const unlockedRecruitCompanions: { npc_id: string; name: string }[] = [];
      if (quest.autoRecruitNpcIdsOnComplete?.length) {
        const existingCompanions = db
          .prepare(
            `SELECT user_id, npc_id, slot_index, hp, recruited_at, updated_at
             FROM idle_rpg_companions
             WHERE user_id = ?
             ORDER BY slot_index ASC`
          )
          .all(userId) as CompanionRow[];
        const usedSlots = new Set(existingCompanions.map((c) => c.slot_index));

        for (const recruitNpcId of quest.autoRecruitNpcIdsOnComplete) {
          const targetNpc = world.npcMap[recruitNpcId];
          if (!targetNpc) continue;
          if (existingCompanions.some((c) => c.npc_id === targetNpc.id)) continue;

          if (existingCompanions.length < MAX_PARTY_COMPANIONS) {
            let freeSlot = 0;
            while (usedSlots.has(freeSlot) && freeSlot < MAX_PARTY_COMPANIONS) {
              freeSlot += 1;
            }
            const defaultTemplates = targetNpc.equippedIds
              .map((id) => world.getEquipmentById(id))
              .filter((t): t is EquipmentTemplate => Boolean(t));
            const rawCompComputed = computeHeroStats(
              lv.level,
              defaultTemplates,
              null,
              [],
              settings.base_fatigue,
              0
            );
            const initialCompHp = Math.max(40, Math.round(rawCompComputed.stats.maxHp * 0.85));

            db.prepare(
              `INSERT INTO idle_rpg_companions (user_id, npc_id, slot_index, hp)
               VALUES (?, ?, ?, ?)`
            ).run(userId, targetNpc.id, freeSlot, initialCompHp);

            usedSlots.add(freeSlot);
            existingCompanions.push({
              user_id: userId,
              npc_id: targetNpc.id,
              slot_index: freeSlot,
              hp: initialCompHp,
              recruited_at: '',
              updated_at: '',
            });
            autoRecruitedCompanions.push({ npc_id: targetNpc.id, name: targetNpc.name });
            logs = appendLog(
              logs,
              'buff',
              `«${targetNpc.name}» присоединился к вашему отряду! Теперь он путешествует и сражается рядом с вами.`
            );
          } else {
            unlockedRecruitCompanions.push({ npc_id: targetNpc.id, name: targetNpc.name });
            logs = appendLog(
              logs,
              'quest',
              `«${targetNpc.name}» готов присоединиться к отряду! Освободите место и пригласите его через «Взять в отряд».`
            );
          }
        }
      }

      const autoNext = syncAutoAcceptedQuestsInTx(
        db,
        userId,
        world,
        teleportLocationId,
        logs,
        nowMs
      );
      logs = autoNext.logs;

      let finalLevel = lv.level;
      let finalXp = lv.xp;
      let finalGoldValue = hero.gold + goldGained;
      let finalHp = nextHp;
      let finalFatigue = nextFatigue;
      let finalLeveledUp = leveledUp;
      const finalRpgItemsAwarded = quest.postCompleteHeroReset?.clearUnequippedInventory
        ? []
        : rpgItemsAwarded;

      if (autoNext.equippedAllTalismans) {
        nextHeldTalismans = [...RPG_TALISMAN_IDS];
        const boostedComputed = computeHeroStats(
          finalLevel,
          getEquippedTemplates(inventory),
          activeBackstoryId,
          nextHeldTalismans,
          settings.base_fatigue,
          beforeState.buffBonus
        );
        finalHp = boostedComputed.stats.maxHp;
        finalFatigue = Math.min(finalFatigue, boostedComputed.stats.maxFatigue);
      }

      if (quest.postCompleteHeroReset) {
        const resetCfg = quest.postCompleteHeroReset;
        if (resetCfg.clearUnequippedInventory) {
          db.prepare(
            `DELETE FROM idle_rpg_inventory
             WHERE user_id = ? AND equipped_slot IS NULL AND companion_npc_id IS NULL`
          ).run(userId);
        }
        if (typeof resetCfg.setLevel === 'number') {
          finalLevel = Math.max(1, Math.floor(resetCfg.setLevel));
          finalXp = 0;
          finalLeveledUp = finalLevel > hero.level;
          const resetComputed = computeHeroStats(
            finalLevel,
            getEquippedTemplates(inventory),
            activeBackstoryId,
            nextHeldTalismans,
            settings.base_fatigue,
            beforeState.buffBonus
          );
          finalHp = resetComputed.stats.maxHp;
          finalFatigue = Math.min(spentFatigue, resetComputed.stats.maxFatigue);
        }
        if (typeof resetCfg.setGold === 'number') {
          finalGoldValue = Math.max(0, Math.floor(resetCfg.setGold));
        }
        logs = appendLog(
          logs,
          'system',
          `После пробуждения: инвентарь очищен (надетая экипировка сохранена), уровень установлен на ${finalLevel}, золото — ${finalGoldValue} з.`
        );
      }

      db.prepare(
        `UPDATE idle_rpg_heroes
         SET level = ?, xp = ?, hp = ?, fatigue = ?, fatigue_buffs_json = ?, gold = ?,
             quests_completed_count = quests_completed_count + 1,
             held_talismans_json = ?, vaulted_talismans_json = ?,
             location_id = ?,
             castle_visited = CASE WHEN ? = 'player_castle' THEN 1 ELSE castle_visited END,
             log_json = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(
        finalLevel,
        finalXp,
        finalHp,
        finalFatigue,
        serializeFatigueBuffs(beforeState.activeBuffs),
        finalGoldValue,
        JSON.stringify(nextHeldTalismans),
        JSON.stringify(nextVaultedTalismans),
        teleportLocationId,
        teleportLocationId,
        JSON.stringify(logs),
        userId
      );

      completion = {
        quest_id: quest.id,
        quest_title: quest.title,
        xp_gained: xpGained,
        gold_gained: goldGained,
        site_coins_awarded: siteCoinsAwarded,
        site_coins_capped: siteCoinsCapped,
        leveled_up: finalLeveledUp,
        new_level: finalLevel,
        rpg_items_awarded: finalRpgItemsAwarded,
        site_item_awarded: siteItemAwarded,
        outcome,
        talisman_granted: talismanGranted,
        talisman_submitted: talismanSubmitted,
        ...(autoRecruitedCompanions.length > 0
          ? { auto_recruited_companions: autoRecruitedCompanions }
          : {}),
        ...(unlockedRecruitCompanions.length > 0
          ? { unlocked_recruit_companions: unlockedRecruitCompanions }
          : {}),
      };
    }

    const updatedHero = db
      .prepare('SELECT * FROM idle_rpg_heroes WHERE user_id = ?')
      .get(userId) as HeroRow;

    return {
      state: buildStateDto(db, updatedHero, nowMs, null),
      completion,
      outcome,
      ...(issuedSkirmishToken
        ? {
            skirmish_session_token: issuedSkirmishToken,
            skirmish_started_at_ms: issuedSkirmishStartedAtMs,
          }
        : {}),
    };
  });

  return tx.immediate();
}
