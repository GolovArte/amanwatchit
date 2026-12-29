import type { AppDatabase } from '../db/database.ts';
import {
  SECTOR13_BONUS_IDS,
  SECTOR13_MAX_UPGRADE_LEVEL,
  SECTOR13_TOTEM_IDS,
  getSector13UpgradeCost,
  type Sector13BonusId,
  type Sector13CampaignStateDTO,
  type Sector13GateProgressDTO,
  type Sector13TotemId,
} from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';
import {
  getMiniGameAntiCheatRule,
  validateDurationAndCaps,
  validateRunCheckpointsProgression,
  type SessionCheckpointRecord,
} from './minigameAntiCheat.ts';
import {
  assertNotInAntiCheatCooldown,
  recordMiniGameSecurityEvent,
} from './minigameService.ts';

interface CampaignRow {
  user_id: number;
  unlocked_gate: number;
  gates_json: string;
  totem_levels_json: string;
  equipped_totems_json: string;
  bonus_levels_json: string;
  total_stars_earned: number;
  stars_spent: number;
  endless_best_wave: number;
  endless_best_score: number;
  updated_at: string;
}

const GATE_TO_UNLOCKED_TOTEM: Record<number, Sector13TotemId> = {
  1: 'xiao_fung',
  2: 'tchang_zu',
  3: 'tso_lan',
  4: 'dai_gui',
  5: 'hsi_wu',
  6: 'bai_tza',
  7: 'shendu',
  8: 'shendu',
};

interface Sector13ServerGateSpec {
  crystalTarget: number;
  star2Score: number;
  star3Score: number;
  minVictoryDurationMs: number;
  minVictoryScore: number;
}

const SECTOR13_GATE_SERVER_SPECS: Readonly<Record<number, Sector13ServerGateSpec>> = {
  // Tuned to allow legitimate fast clears with lvl-3 totems & bombs while blocking impossible <5s spoofs
  1: { crystalTarget: 12, star2Score: 7500, star3Score: 13000, minVictoryDurationMs: 5_500, minVictoryScore: 960 },
  2: { crystalTarget: 15, star2Score: 9500, star3Score: 16000, minVictoryDurationMs: 6_500, minVictoryScore: 1200 },
  3: { crystalTarget: 17, star2Score: 11500, star3Score: 19000, minVictoryDurationMs: 7_500, minVictoryScore: 1360 },
  4: { crystalTarget: 19, star2Score: 13500, star3Score: 22000, minVictoryDurationMs: 8_500, minVictoryScore: 1520 },
  5: { crystalTarget: 21, star2Score: 15500, star3Score: 25000, minVictoryDurationMs: 9_500, minVictoryScore: 1680 },
  6: { crystalTarget: 22, star2Score: 17500, star3Score: 28000, minVictoryDurationMs: 10_500, minVictoryScore: 1760 },
  7: { crystalTarget: 25, star2Score: 20000, star3Score: 32000, minVictoryDurationMs: 11_500, minVictoryScore: 2000 },
  8: { crystalTarget: 28, star2Score: 24000, star3Score: 38000, minVictoryDurationMs: 12_500, minVictoryScore: 2240 },
};

interface Sector13RejectedOutcome {
  ok: false;
  statusCode: number;
  reason: string;
  userMessage: string;
  elapsedMs: number;
  logSecurity: boolean;
  sessionToken?: string;
}

interface Sector13VerifiedSessionOutcome {
  ok: true;
  serverElapsedMs: number;
  sessionToken: string;
}

type Sector13SessionCheckOutcome = Sector13VerifiedSessionOutcome | Sector13RejectedOutcome;

function verifyAndConsumeSector13SessionInTx(
  db: AppDatabase,
  userId: number,
  rawToken: unknown,
  score: number,
  nowMs: number
): Sector13SessionCheckOutcome {
  const sessionToken = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!sessionToken) {
    return {
      ok: false,
      statusCode: 400,
      reason: 'sector13_missing_session_token',
      userMessage: 'Отсутствует токен игровой сессии «Сектора 13». Начните забег заново.',
      elapsedMs: 0,
      logSecurity: true,
    };
  }

  const session = db
    .prepare(
      `SELECT token, user_id, game_id, started_at_ms, completed_at, invalidated_at, final_score, sector13_progress_recorded_at
       FROM minigame_sessions
       WHERE token = ?`
    )
    .get(sessionToken) as
    | {
        token: string;
        user_id: number;
        game_id: string;
        started_at_ms: number;
        completed_at: string | null;
        invalidated_at: string | null;
        final_score: number | null;
        sector13_progress_recorded_at: string | null;
      }
    | undefined;

  if (!session || session.user_id !== userId || session.game_id !== 'sector13_match3') {
    return {
      ok: false,
      statusCode: 400,
      reason: 'sector13_invalid_session_token',
      userMessage: 'Недействительная игровая сессия «Сектора 13». Начните забег заново.',
      elapsedMs: 0,
      logSecurity: true,
      sessionToken,
    };
  }

  const rule = getMiniGameAntiCheatRule('sector13_match3');
  const serverElapsedMs = Math.max(0, nowMs - Number(session.started_at_ms));

  if (session.invalidated_at !== null) {
    return {
      ok: false,
      statusCode: 409,
      reason: 'sector13_session_invalidated',
      userMessage: 'Эта игровая сессия уже закрыта новой сессией. Начните забег заново.',
      elapsedMs: serverElapsedMs,
      logSecurity: false,
      sessionToken,
    };
  }

  if (session.sector13_progress_recorded_at !== null) {
    return {
      ok: false,
      statusCode: 409,
      reason: 'sector13_progress_replay',
      userMessage: 'Прогресс кампании для этой игровой сессии уже был засчитан.',
      elapsedMs: serverElapsedMs,
      logSecurity: true,
      sessionToken,
    };
  }

  if (session.final_score !== null && Number(session.final_score) !== score) {
    return {
      ok: false,
      statusCode: 400,
      reason: `sector13_score_mismatch:${score}!=${session.final_score}`,
      userMessage: 'Счёт кампании не совпадает с подтверждённым результатом забега.',
      elapsedMs: serverElapsedMs,
      logSecurity: true,
      sessionToken,
    };
  }

  if (session.completed_at !== null) {
    if (serverElapsedMs > rule.max_session_age_ms) {
      return {
        ok: false,
        statusCode: 400,
        reason: 'sector13_session_expired_ttl',
        userMessage: 'Игровая сессия устарела. Начните новый забег.',
        elapsedMs: serverElapsedMs,
        logSecurity: false,
        sessionToken,
      };
    }
  } else {
    const checkpoints = db
      .prepare(
        `SELECT score, events_count, received_at_ms
         FROM minigame_session_checkpoints
         WHERE session_token = ?
         ORDER BY received_at_ms ASC`
      )
      .all(sessionToken) as SessionCheckpointRecord[];

    const durationVerdict = validateDurationAndCaps({
      gameId: 'sector13_match3',
      rule,
      score,
      serverElapsedMs,
      clientDurationMs: null,
      hasCheckpoints: checkpoints.length > 0,
    });
    if (!durationVerdict.ok) {
      return {
        ok: false,
        statusCode: 400,
        reason: `sector13_${durationVerdict.reason}`,
        userMessage: durationVerdict.userMessage,
        elapsedMs: serverElapsedMs,
        logSecurity: !durationVerdict.softReject,
        sessionToken,
      };
    }

    const checkpointsVerdict = validateRunCheckpointsProgression({
      rule,
      score,
      sessionStartedAtMs: Number(session.started_at_ms),
      nowMs,
      checkpoints,
    });
    if (!checkpointsVerdict.ok) {
      return {
        ok: false,
        statusCode: 400,
        reason: `sector13_${checkpointsVerdict.reason}`,
        userMessage: checkpointsVerdict.userMessage,
        elapsedMs: serverElapsedMs,
        logSecurity: true,
        sessionToken,
      };
    }
  }

  // Bind final_score atomically on first consume so a later /runs call must match the exact same score
  const consumeRes = db
    .prepare(
      `UPDATE minigame_sessions
       SET sector13_progress_recorded_at = datetime('now'),
           final_score = COALESCE(final_score, ?)
       WHERE token = ? AND sector13_progress_recorded_at IS NULL AND invalidated_at IS NULL`
    )
    .run(score, sessionToken);

  if (consumeRes.changes !== 1) {
    return {
      ok: false,
      statusCode: 409,
      reason: 'sector13_progress_replay',
      userMessage: 'Прогресс кампании для этой игровой сессии уже был засчитан.',
      elapsedMs: serverElapsedMs,
      logSecurity: true,
      sessionToken,
    };
  }

  return { ok: true, serverElapsedMs, sessionToken };
}

function defaultGates(): Record<number, Sector13GateProgressDTO> {
  const out: Record<number, Sector13GateProgressDTO> = {};
  for (let gateId = 1; gateId <= 8; gateId += 1) {
    out[gateId] = {
      gate_id: gateId,
      completed: false,
      stars: 0,
      best_score: 0,
    };
  }
  return out;
}

function defaultTotemLevels(): Record<Sector13TotemId, number> {
  return {
    po_kong: 1, // Starter totem unlocked at level 1 from the first expedition
    xiao_fung: 0,
    tchang_zu: 0,
    tso_lan: 0,
    dai_gui: 0,
    hsi_wu: 0,
    bai_tza: 0,
    shendu: 0,
  };
}

function defaultBonusLevels(): Record<Sector13BonusId, number> {
  return {
    hourglass: 1,
    bomb_mastery: 1,
    lightning_mastery: 1,
    reshuffle_magnet: 1,
  };
}

function computeEndlessMilestoneStars(bestWave: number): number {
  let bonus = 0;
  if (bestWave >= 3) bonus += 1;
  if (bestWave >= 6) bonus += 1;
  if (bestWave >= 10) bonus += 2;
  return bonus;
}

function parseJsonObject<T extends Record<string, unknown>>(raw: string | undefined): Partial<T> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Partial<T>;
    }
  } catch {
    // ignore malformed json
  }
  return {};
}

function parseTotemArray(raw: string | undefined): Sector13TotemId[] {
  if (!raw) return ['po_kong'];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((id): id is Sector13TotemId =>
        SECTOR13_TOTEM_IDS.includes(id as Sector13TotemId)
      );
    }
  } catch {
    // ignore malformed json
  }
  return ['po_kong'];
}

function hydrateState(row: CampaignRow | undefined): Sector13CampaignStateDTO {
  const gates = defaultGates();
  const rawGates = parseJsonObject<Record<string, Partial<Sector13GateProgressDTO>>>(
    row?.gates_json
  );
  for (let gateId = 1; gateId <= 8; gateId += 1) {
    const item = rawGates[String(gateId)];
    if (item && typeof item === 'object') {
      const stars = Number.isInteger(item.stars)
        ? Math.min(3, Math.max(0, Number(item.stars)))
        : 0;
      const bestScore = Number.isInteger(item.best_score)
        ? Math.max(0, Number(item.best_score))
        : 0;
      gates[gateId] = {
        gate_id: gateId,
        completed: Boolean(item.completed) || stars > 0,
        stars,
        best_score: bestScore,
      };
    }
  }

  const totemLevels = defaultTotemLevels();
  const rawTotems = parseJsonObject<Record<string, unknown>>(row?.totem_levels_json);
  for (const totemId of SECTOR13_TOTEM_IDS) {
    const val = Number(rawTotems[totemId]);
    if (Number.isInteger(val)) {
      totemLevels[totemId] = Math.min(SECTOR13_MAX_UPGRADE_LEVEL, Math.max(0, val));
    }
  }
  if (totemLevels.po_kong < 1) {
    totemLevels.po_kong = 1;
  }

  const bonusLevels = defaultBonusLevels();
  const rawBonuses = parseJsonObject<Record<string, unknown>>(row?.bonus_levels_json);
  for (const bonusId of SECTOR13_BONUS_IDS) {
    const val = Number(rawBonuses[bonusId]);
    if (Number.isInteger(val)) {
      bonusLevels[bonusId] = Math.min(SECTOR13_MAX_UPGRADE_LEVEL, Math.max(1, val));
    }
  }

  const rawEquipped = parseTotemArray(row?.equipped_totems_json);
  const equippedUnique: Sector13TotemId[] = [];
  for (const id of rawEquipped) {
    if (totemLevels[id] >= 1 && !equippedUnique.includes(id) && equippedUnique.length < 2) {
      equippedUnique.push(id);
    }
  }
  if (equippedUnique.length === 0) {
    equippedUnique.push('po_kong');
  }

  const endlessBestWave = Math.max(0, Number(row?.endless_best_wave ?? 0));
  const endlessBestScore = Math.max(0, Number(row?.endless_best_score ?? 0));

  let gateStarsTotal = 0;
  let unlockedGate = Math.min(8, Math.max(1, Number(row?.unlocked_gate ?? 1)));
  for (let gateId = 1; gateId <= 8; gateId += 1) {
    gateStarsTotal += gates[gateId].stars;
    if (gates[gateId].completed && gateId < 8 && unlockedGate < gateId + 1) {
      unlockedGate = gateId + 1;
    }
  }
  const totalStarsEarned = gateStarsTotal + computeEndlessMilestoneStars(endlessBestWave);
  const starsSpent = Math.min(totalStarsEarned, Math.max(0, Number(row?.stars_spent ?? 0)));

  return {
    unlocked_gate: unlockedGate,
    gates,
    totem_levels: totemLevels,
    equipped_totems: equippedUnique,
    bonus_levels: bonusLevels,
    total_stars_earned: totalStarsEarned,
    stars_spent: starsSpent,
    available_stars: Math.max(0, totalStarsEarned - starsSpent),
    endless_best_wave: endlessBestWave,
    endless_best_score: endlessBestScore,
    updated_at: row?.updated_at ?? new Date().toISOString(),
  };
}

function saveState(db: AppDatabase, userId: number, state: Sector13CampaignStateDTO): Sector13CampaignStateDTO {
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT INTO sector13_match3_progress (
       user_id, unlocked_gate, gates_json, totem_levels_json, equipped_totems_json,
       bonus_levels_json, total_stars_earned, stars_spent, endless_best_wave,
       endless_best_score, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       unlocked_gate = excluded.unlocked_gate,
       gates_json = excluded.gates_json,
       totem_levels_json = excluded.totem_levels_json,
       equipped_totems_json = excluded.equipped_totems_json,
       bonus_levels_json = excluded.bonus_levels_json,
       total_stars_earned = excluded.total_stars_earned,
       stars_spent = excluded.stars_spent,
       endless_best_wave = excluded.endless_best_wave,
       endless_best_score = excluded.endless_best_score,
       updated_at = excluded.updated_at`
  ).run(
    userId,
    state.unlocked_gate,
    JSON.stringify(state.gates),
    JSON.stringify(state.totem_levels),
    JSON.stringify(state.equipped_totems),
    JSON.stringify(state.bonus_levels),
    state.total_stars_earned,
    state.stars_spent,
    state.endless_best_wave,
    state.endless_best_score,
    nowIso
  );

  return {
    ...state,
    updated_at: nowIso,
  };
}

export function getSector13CampaignState(db: AppDatabase, userId: number): Sector13CampaignStateDTO {
  const row = db
    .prepare(
      `SELECT
         user_id, unlocked_gate, gates_json, totem_levels_json, equipped_totems_json,
         bonus_levels_json, total_stars_earned, stars_spent, endless_best_wave,
         endless_best_score, updated_at
       FROM sector13_match3_progress
       WHERE user_id = ?`
    )
    .get(userId) as CampaignRow | undefined;

  return hydrateState(row);
}

export interface Sector13ActorContext {
  username?: string;
  clientIp?: string;
}

export function recordSector13GateResult(
  db: AppDatabase,
  userId: number,
  payload: {
    session_token?: unknown;
    gate_id?: unknown;
    victory?: unknown;
    stars?: unknown;
    score?: unknown;
  },
  actor?: Sector13ActorContext
): Sector13CampaignStateDTO {
  const nowMs = Date.now();
  assertNotInAntiCheatCooldown(db, userId, nowMs);

  const gateId = Number(payload.gate_id);
  const gateSpec = SECTOR13_GATE_SERVER_SPECS[gateId];
  if (!Number.isInteger(gateId) || !gateSpec) {
    throw new AppError(400, 'Некорректный номер Врат Демона (допустимо 1–8).');
  }
  const victory = Boolean(payload.victory);
  const rule = getMiniGameAntiCheatRule('sector13_match3');
  if (
    typeof payload.score !== 'number' ||
    !Number.isFinite(payload.score) ||
    !Number.isInteger(payload.score) ||
    payload.score < 0 ||
    payload.score > rule.max_score_cap
  ) {
    throw new AppError(400, 'Некорректное значение счёта.');
  }
  const score = payload.score;

  const tx = db.transaction((): { ok: true; state: Sector13CampaignStateDTO } | Sector13RejectedOutcome => {
    const state = getSector13CampaignState(db, userId);
    if (gateId > state.unlocked_gate) {
      return {
        ok: false,
        statusCode: 403,
        reason: `sector13_locked_gate:${gateId}>${state.unlocked_gate}`,
        userMessage: 'Эти Врата Демона ещё запечатаны. Пройдите предыдущие врата.',
        elapsedMs: 0,
        logSecurity: true,
        sessionToken: typeof payload.session_token === 'string' ? payload.session_token.trim() : undefined,
      };
    }

    const sessionCheck = verifyAndConsumeSector13SessionInTx(
      db,
      userId,
      payload.session_token,
      score,
      nowMs
    );
    if (!sessionCheck.ok) {
      return sessionCheck;
    }

    const { serverElapsedMs, sessionToken } = sessionCheck;

    if (victory) {
      if (serverElapsedMs < gateSpec.minVictoryDurationMs) {
        return {
          ok: false,
          statusCode: 400,
          reason: `sector13_gate_victory_too_fast:gate=${gateId},elapsed=${serverElapsedMs}ms<${gateSpec.minVictoryDurationMs}ms`,
          userMessage: 'Прохождение врат завершилось слишком быстро. Сыграйте полноценную партию.',
          elapsedMs: serverElapsedMs,
          logSecurity: true,
          sessionToken,
        };
      }
      if (score < gateSpec.minVictoryScore) {
        return {
          ok: false,
          statusCode: 400,
          reason: `sector13_gate_victory_low_score:gate=${gateId},score=${score}<${gateSpec.minVictoryScore}`,
          userMessage: 'Недостаточный счёт для подтверждения победы на этих Вратах.',
          elapsedMs: serverElapsedMs,
          logSecurity: true,
          sessionToken,
        };
      }
    }

    // Stars are strictly derived server-side from verified score thresholds (never trusting client payload.stars)
    const effectiveStars = victory
      ? score >= gateSpec.star3Score
        ? 3
        : score >= gateSpec.star2Score
          ? 2
          : 1
      : 0;

    const prevGate = state.gates[gateId];
    state.gates[gateId] = {
      gate_id: gateId,
      completed: prevGate.completed || victory,
      stars: Math.max(prevGate.stars, effectiveStars),
      best_score: Math.max(prevGate.best_score, score),
    };

    if (victory) {
      if (gateId < 8) {
        state.unlocked_gate = Math.max(state.unlocked_gate, gateId + 1);
      }
      const newlyUnlockedTotem = GATE_TO_UNLOCKED_TOTEM[gateId];
      if (newlyUnlockedTotem && state.totem_levels[newlyUnlockedTotem] === 0) {
        state.totem_levels[newlyUnlockedTotem] = 1;
        // Auto-equip into the 2nd pedestal if the player only had 1 totem equipped
        if (
          state.equipped_totems.length < 2 &&
          !state.equipped_totems.includes(newlyUnlockedTotem)
        ) {
          state.equipped_totems = [...state.equipped_totems, newlyUnlockedTotem];
        }
      }
    }

    let gateStarsTotal = 0;
    for (let id = 1; id <= 8; id += 1) {
      gateStarsTotal += state.gates[id].stars;
    }
    state.total_stars_earned =
      gateStarsTotal + computeEndlessMilestoneStars(state.endless_best_wave);
    state.available_stars = Math.max(0, state.total_stars_earned - state.stars_spent);

    return { ok: true, state: saveState(db, userId, state) };
  });

  const outcome = tx.immediate();
  if (!outcome.ok) {
    if (outcome.logSecurity) {
      recordMiniGameSecurityEvent(db, {
        userId,
        username: actor?.username ?? `user_${userId}`,
        gameId: 'sector13_match3',
        score,
        elapsedMs: outcome.elapsedMs,
        reason: outcome.reason,
        ip: actor?.clientIp ?? '',
        nowMs,
        sessionToken: outcome.sessionToken,
      });
    }
    throw new AppError(outcome.statusCode, outcome.userMessage);
  }

  return outcome.state;
}

export function recordSector13EndlessResult(
  db: AppDatabase,
  userId: number,
  payload: {
    session_token?: unknown;
    wave?: unknown;
    score?: unknown;
  },
  actor?: Sector13ActorContext
): Sector13CampaignStateDTO {
  const nowMs = Date.now();
  assertNotInAntiCheatCooldown(db, userId, nowMs);

  const wave = Math.floor(Number(payload.wave ?? 0));
  const rule = getMiniGameAntiCheatRule('sector13_match3');
  if (!Number.isFinite(wave) || wave < 1 || wave > 200) {
    throw new AppError(400, 'Некорректный номер волны.');
  }
  if (
    typeof payload.score !== 'number' ||
    !Number.isFinite(payload.score) ||
    !Number.isInteger(payload.score) ||
    payload.score < 0 ||
    payload.score > rule.max_score_cap
  ) {
    throw new AppError(400, 'Некорректное значение счёта.');
  }
  const score = payload.score;

  const tx = db.transaction((): { ok: true; state: Sector13CampaignStateDTO } | Sector13RejectedOutcome => {
    const sessionCheck = verifyAndConsumeSector13SessionInTx(
      db,
      userId,
      payload.session_token,
      score,
      nowMs
    );
    if (!sessionCheck.ok) {
      return sessionCheck;
    }

    const { serverElapsedMs, sessionToken } = sessionCheck;

    if (wave > 1) {
      const clearedWaves = wave - 1;
      const minElapsedMs = clearedWaves * 5_000;
      const minScore = clearedWaves * 1_000;
      if (serverElapsedMs < minElapsedMs) {
        return {
          ok: false,
          statusCode: 400,
          reason: `sector13_endless_too_fast:wave=${wave},elapsed=${serverElapsedMs}ms<${minElapsedMs}ms`,
          userMessage: 'Слишком быстрое прохождение волн Бесконечного разлома.',
          elapsedMs: serverElapsedMs,
          logSecurity: true,
          sessionToken,
        };
      }
      if (score < minScore) {
        return {
          ok: false,
          statusCode: 400,
          reason: `sector13_endless_low_score:wave=${wave},score=${score}<${minScore}`,
          userMessage: 'Счёт не соответствует количеству пройденных волн.',
          elapsedMs: serverElapsedMs,
          logSecurity: true,
          sessionToken,
        };
      }
    }

    const state = getSector13CampaignState(db, userId);
    state.endless_best_wave = Math.max(state.endless_best_wave, wave);
    state.endless_best_score = Math.max(state.endless_best_score, score);

    let gateStarsTotal = 0;
    for (let id = 1; id <= 8; id += 1) {
      gateStarsTotal += state.gates[id].stars;
    }
    state.total_stars_earned =
      gateStarsTotal + computeEndlessMilestoneStars(state.endless_best_wave);
    state.available_stars = Math.max(0, state.total_stars_earned - state.stars_spent);

    return { ok: true, state: saveState(db, userId, state) };
  });

  const outcome = tx.immediate();
  if (!outcome.ok) {
    if (outcome.logSecurity) {
      recordMiniGameSecurityEvent(db, {
        userId,
        username: actor?.username ?? `user_${userId}`,
        gameId: 'sector13_match3',
        score,
        elapsedMs: outcome.elapsedMs,
        reason: outcome.reason,
        ip: actor?.clientIp ?? '',
        nowMs,
        sessionToken: outcome.sessionToken,
      });
    }
    throw new AppError(outcome.statusCode, outcome.userMessage);
  }

  return outcome.state;
}

export function upgradeSector13Item(
  db: AppDatabase,
  userId: number,
  payload: {
    kind?: unknown;
    id?: unknown;
  }
): Sector13CampaignStateDTO {
  const kind = payload.kind;
  const itemId = typeof payload.id === 'string' ? payload.id.trim() : '';
  if (kind !== 'totem' && kind !== 'bonus') {
    throw new AppError(400, 'Укажите тип улучшения: totem или bonus.');
  }

  return db.transaction(() => {
    const state = getSector13CampaignState(db, userId);

    if (kind === 'totem') {
      if (!SECTOR13_TOTEM_IDS.includes(itemId as Sector13TotemId)) {
        throw new AppError(400, 'Неизвестный тотем.');
      }
      const totemId = itemId as Sector13TotemId;
      const currentLevel = state.totem_levels[totemId];
      if (currentLevel < 1) {
        throw new AppError(400, 'Сначала запечатайте соответствующие Врата, чтобы открыть этот тотем.');
      }
      if (currentLevel >= SECTOR13_MAX_UPGRADE_LEVEL) {
        throw new AppError(400, 'Тотем уже улучшен до максимального уровня.');
      }
      const cost = getSector13UpgradeCost(currentLevel);
      if (state.available_stars < cost) {
        throw new AppError(400, `Недостаточно Звёзд Духов (нужно ${cost}).`);
      }
      state.totem_levels[totemId] = currentLevel + 1;
      state.stars_spent += cost;
      state.available_stars = Math.max(0, state.total_stars_earned - state.stars_spent);
      return saveState(db, userId, state);
    }

    if (!SECTOR13_BONUS_IDS.includes(itemId as Sector13BonusId)) {
      throw new AppError(400, 'Неизвестный бонус.');
    }
    const bonusId = itemId as Sector13BonusId;
    const currentLevel = state.bonus_levels[bonusId];
    if (currentLevel >= SECTOR13_MAX_UPGRADE_LEVEL) {
      throw new AppError(400, 'Бонус уже улучшен до максимального уровня.');
    }
    const cost = getSector13UpgradeCost(currentLevel);
    if (state.available_stars < cost) {
      throw new AppError(400, `Недостаточно Звёзд Духов (нужно ${cost}).`);
    }
    state.bonus_levels[bonusId] = currentLevel + 1;
    state.stars_spent += cost;
    state.available_stars = Math.max(0, state.total_stars_earned - state.stars_spent);
    return saveState(db, userId, state);
  })();
}

export function equipSector13Totems(
  db: AppDatabase,
  userId: number,
  totemIds: unknown
): Sector13CampaignStateDTO {
  if (!Array.isArray(totemIds) || totemIds.length > 2) {
    throw new AppError(400, 'Можно выбрать до 2 активных тотемов.');
  }

  return db.transaction(() => {
    const state = getSector13CampaignState(db, userId);
    const cleaned: Sector13TotemId[] = [];
    for (const rawId of totemIds) {
      if (typeof rawId !== 'string' || !SECTOR13_TOTEM_IDS.includes(rawId as Sector13TotemId)) {
        throw new AppError(400, 'Передан неизвестный тотем.');
      }
      const id = rawId as Sector13TotemId;
      if (state.totem_levels[id] < 1) {
        throw new AppError(400, 'Нельзя экипировать неоткрытый тотем.');
      }
      if (!cleaned.includes(id)) {
        cleaned.push(id);
      }
    }
    state.equipped_totems = cleaned.length > 0 ? cleaned : ['po_kong'];
    return saveState(db, userId, state);
  })();
}
