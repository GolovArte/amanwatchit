import crypto from 'crypto';
import type { AppDatabase } from '../db/database.ts';
import {
  MINI_GAME_CATALOG,
  calculateMiniGameReward,
  getMiniGameMetadata,
  type AdminMiniGameDeleteResultDTO,
  type AdminMiniGameRunDTO,
  type AdminMiniGameRunsResponseDTO,
  type MiniGameCatalogMetadata,
  type MiniGameCheckpointResponseDTO,
  type MiniGameConfigDTO,
  type MiniGameLeaderboardEntryDTO,
  type MiniGameRunResultDTO,
  type MiniGameSecurityEventDTO,
  type MiniGameSessionStartDTO,
  type MiniGameSummaryDTO,
  type MiniGameUserProgressDTO,
} from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';
import { getTodayDateKey } from './coinService.ts';
import {
  DEFAULT_CHECKPOINT_INTERVAL_MS,
  MINIGAME_RATE_LIMITS,
  getMiniGameAntiCheatRule,
  validateCheckpointUpdate,
  validateDurationAndCaps,
  validateGameTelemetry,
  validateRunCheckpointsProgression,
  type SessionCheckpointRecord,
} from './minigameAntiCheat.ts';

interface MiniGameConfigRow {
  game_id: string;
  enabled: number;
  score_per_coin: number;
  coins_per_step: number;
  min_score_for_reward: number;
  max_coins_per_run: number;
  daily_coins_limit: number;
  updated_by_user_id: number | null;
  updated_by_username: string | null;
  updated_at: string | null;
}

interface UserRateState {
  lastSessionStartMs: number;
  sessionStartTimestamps: number[];
  runSubmitTimestamps: number[];
}

const MAX_TRACKED_USERS = 4000;
const rateBucketsByDb = new WeakMap<AppDatabase, Map<number, UserRateState>>();
const strikeDedupByDb = new WeakMap<AppDatabase, Map<string, number>>();

function getStrikeDedupMap(db: AppDatabase): Map<string, number> {
  let map = strikeDedupByDb.get(db);
  if (!map) {
    map = new Map<string, number>();
    strikeDedupByDb.set(db, map);
  }
  return map;
}

function getUserRateState(db: AppDatabase, userId: number): UserRateState {
  let dbMap = rateBucketsByDb.get(db);
  if (!dbMap) {
    dbMap = new Map<number, UserRateState>();
    rateBucketsByDb.set(db, dbMap);
  }
  let state = dbMap.get(userId);
  if (!state) {
    if (dbMap.size >= MAX_TRACKED_USERS) {
      const oldestKey = dbMap.keys().next().value;
      if (oldestKey !== undefined) {
        dbMap.delete(oldestKey);
      }
    }
    state = {
      lastSessionStartMs: 0,
      sessionStartTimestamps: [],
      runSubmitTimestamps: [],
    };
    dbMap.set(userId, state);
  }
  return state;
}

function pruneOldTimestamps(list: number[], cutoffMs: number): number[] {
  let idx = 0;
  while (idx < list.length && list[idx] < cutoffMs) {
    idx++;
  }
  return idx > 0 ? list.slice(idx) : list;
}

function assertSessionStartRateLimit(db: AppDatabase, userId: number, nowMs: number): void {
  const state = getUserRateState(db, userId);
  const gap = nowMs - state.lastSessionStartMs;
  if (state.lastSessionStartMs > 0 && gap >= 0 && gap < MINIGAME_RATE_LIMITS.min_session_start_gap_ms) {
    throw new AppError(
      429,
      'Слишком частый запуск новых сессий. Подождите пару секунд и попробуйте снова.'
    );
  }

  state.sessionStartTimestamps = pruneOldTimestamps(state.sessionStartTimestamps, nowMs - 60_000);
  if (state.sessionStartTimestamps.length >= MINIGAME_RATE_LIMITS.max_session_starts_per_minute) {
    throw new AppError(
      429,
      'Превышен лимит запуска игровых сессий в минуту. Подождите немного.'
    );
  }

  state.lastSessionStartMs = nowMs;
  state.sessionStartTimestamps.push(nowMs);
}

function assertRunSubmitRateLimit(db: AppDatabase, userId: number, nowMs: number): void {
  const state = getUserRateState(db, userId);
  state.runSubmitTimestamps = pruneOldTimestamps(state.runSubmitTimestamps, nowMs - 60_000);
  if (state.runSubmitTimestamps.length >= MINIGAME_RATE_LIMITS.max_run_submits_per_minute) {
    throw new AppError(
      429,
      'Слишком много отправок результатов за минуту. Подождите немного.'
    );
  }
  state.runSubmitTimestamps.push(nowMs);
}

export function resetMiniGameRateLimitsForDb(db: AppDatabase): void {
  rateBucketsByDb.delete(db);
  strikeDedupByDb.delete(db);
}

export function recordMiniGameSecurityEvent(
  db: AppDatabase,
  params: {
    userId: number;
    username: string;
    gameId: string;
    score: number;
    elapsedMs: number;
    reason: string;
    ip: string;
    nowMs: number;
    sessionToken?: string;
  }
): void {
  const safeUsername = params.username.trim().slice(0, 64) || `user_${params.userId}`;
  const safeReason = params.reason.slice(0, 240);
  const safeIp = params.ip.slice(0, 64);
  const safeScore = Number.isFinite(params.score) ? Math.max(0, Math.floor(params.score)) : 0;
  const safeElapsed = Number.isFinite(params.elapsedMs)
    ? Math.max(0, Math.floor(params.elapsedMs))
    : 0;

  // Deduplicate strikes per (session_token, reason_prefix) so one stale/broken session
  // can contribute at most 1 strike per violation category instead of flooding 5 strikes in 10s.
  if (params.sessionToken) {
    const reasonPrefix = safeReason.split(':')[0] || safeReason;
    const dedupKey = `${params.sessionToken}\u0000${reasonPrefix}`;
    const dedupMap = getStrikeDedupMap(db);
    if (dedupMap.has(dedupKey)) {
      return;
    }
    if (dedupMap.size >= MAX_TRACKED_USERS) {
      const oldestKey = dedupMap.keys().next().value;
      if (oldestKey !== undefined) {
        dedupMap.delete(oldestKey);
      }
    }
    dedupMap.set(dedupKey, params.nowMs);
  }

  db.prepare(
    `INSERT INTO minigame_security_events (
       user_id, username, game_id, score, elapsed_ms, reason, ip, created_at_ms
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.userId,
    safeUsername,
    params.gameId,
    safeScore,
    safeElapsed,
    safeReason,
    safeIp,
    params.nowMs
  );

  console.warn(
    `[minigame-anticheat] user=${safeUsername}(#${params.userId}) game=${params.gameId} score=${safeScore} elapsed_ms=${safeElapsed} ip=${safeIp} reason=${safeReason}`
  );
}

export function assertNotInAntiCheatCooldown(db: AppDatabase, userId: number, nowMs: number): void {
  const lookbackMs =
    MINIGAME_RATE_LIMITS.cooldown_window_ms + MINIGAME_RATE_LIMITS.cooldown_duration_ms;
  const rows = db
    .prepare(
      `SELECT created_at_ms
       FROM minigame_security_events
       WHERE user_id = ? AND created_at_ms >= ?
       ORDER BY created_at_ms DESC`
    )
    .all(userId, nowMs - lookbackMs) as Array<{ created_at_ms: number }>;

  const threshold = MINIGAME_RATE_LIMITS.cooldown_strike_threshold;
  if (rows.length < threshold) {
    return;
  }

  for (let i = 0; i <= rows.length - threshold; i++) {
    const newestInWindow = Number(rows[i].created_at_ms);
    const oldestInWindow = Number(rows[i + threshold - 1].created_at_ms);
    if (newestInWindow - oldestInWindow <= MINIGAME_RATE_LIMITS.cooldown_window_ms) {
      const cooldownUntilMs = newestInWindow + MINIGAME_RATE_LIMITS.cooldown_duration_ms;
      if (nowMs < cooldownUntilMs) {
        const remainingMin = Math.max(1, Math.ceil((cooldownUntilMs - nowMs) / 60_000));
        throw new AppError(
          429,
          `Обнаружены повторные подозрительные попытки отправки результатов. Доступ к мини-играм временно ограничен на ${remainingMin} мин.`
        );
      }
      break;
    }
  }
}

function assertKnownGame(gameId: unknown): MiniGameCatalogMetadata {
  const normalized = typeof gameId === 'string' ? gameId.trim() : '';
  const meta = getMiniGameMetadata(normalized);
  if (!meta) {
    throw new AppError(404, 'Мини-игра не найдена.');
  }
  return meta;
}

function buildConfigDTO(
  meta: MiniGameCatalogMetadata,
  row?: MiniGameConfigRow
): MiniGameConfigDTO {
  return {
    game_id: meta.game_id,
    title: meta.title,
    subtitle: meta.subtitle,
    description: meta.description,
    controls_hint: meta.controls_hint,
    desktop_only: Boolean(meta.desktop_only),
    enabled: meta.archived ? false : row ? Boolean(row.enabled) : true,
    score_per_coin: row ? row.score_per_coin : meta.default_score_per_coin,
    coins_per_step: row ? row.coins_per_step : meta.default_coins_per_step,
    min_score_for_reward: row ? row.min_score_for_reward : meta.default_min_score_for_reward,
    max_coins_per_run: row ? row.max_coins_per_run : meta.default_max_coins_per_run,
    daily_coins_limit: row ? row.daily_coins_limit : meta.default_daily_coins_limit,
    updated_by_username: row?.updated_by_username ?? null,
    updated_at: row?.updated_at ?? null,
  };
}

export function getMiniGameConfig(db: AppDatabase, gameId: string): MiniGameConfigDTO {
  const meta = assertKnownGame(gameId);
  const row = db
    .prepare(
      `SELECT
         game_id, enabled, score_per_coin, coins_per_step, min_score_for_reward,
         max_coins_per_run, daily_coins_limit, updated_by_user_id, updated_by_username, updated_at
       FROM minigame_configs
       WHERE game_id = ?`
    )
    .get(meta.game_id) as MiniGameConfigRow | undefined;

  return buildConfigDTO(meta, row);
}

export function listMiniGameConfigsForAdmin(db: AppDatabase): MiniGameConfigDTO[] {
  return MINI_GAME_CATALOG.filter((meta) => !meta.archived).map((meta) =>
    getMiniGameConfig(db, meta.game_id)
  );
}

function parseBoundedInt(
  value: unknown,
  label: string,
  min: number,
  max: number
): number {
  const num = Number(value);
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new AppError(400, `Поле «${label}» должно быть целым числом от ${min} до ${max}.`);
  }
  return num;
}

export function updateMiniGameConfigForAdmin(
  db: AppDatabase,
  gameId: string,
  actorUserId: number,
  actorUsername: string,
  payload: {
    enabled?: unknown;
    score_per_coin?: unknown;
    coins_per_step?: unknown;
    min_score_for_reward?: unknown;
    max_coins_per_run?: unknown;
    daily_coins_limit?: unknown;
  }
): MiniGameConfigDTO {
  const meta = assertKnownGame(gameId);
  const current = getMiniGameConfig(db, meta.game_id);

  const nextEnabled =
    payload.enabled !== undefined
      ? typeof payload.enabled === 'boolean'
        ? payload.enabled
        : (() => {
            throw new AppError(400, 'Поле enabled должно быть логическим значением.');
          })()
      : current.enabled;

  const nextScorePerCoin =
    payload.score_per_coin !== undefined
      ? parseBoundedInt(payload.score_per_coin, 'Очков за шаг награды', 1, 100000)
      : current.score_per_coin;

  const nextCoinsPerStep =
    payload.coins_per_step !== undefined
      ? parseBoundedInt(payload.coins_per_step, 'Е-баллов за шаг', 0, 1000)
      : current.coins_per_step;

  const nextMinScore =
    payload.min_score_for_reward !== undefined
      ? parseBoundedInt(payload.min_score_for_reward, 'Минимум очков для награды', 0, 100000)
      : current.min_score_for_reward;

  const nextMaxPerRun =
    payload.max_coins_per_run !== undefined
      ? parseBoundedInt(payload.max_coins_per_run, 'Макс. е-баллов за игру', 0, 10000)
      : current.max_coins_per_run;

  const nextDailyLimit =
    payload.daily_coins_limit !== undefined
      ? parseBoundedInt(payload.daily_coins_limit, 'Дневной лимит е-баллов', 0, 100000)
      : current.daily_coins_limit;

  const safeUsername = actorUsername.trim().slice(0, 64) || 'Admin';

  db.prepare(
    `INSERT INTO minigame_configs (
       game_id, enabled, score_per_coin, coins_per_step, min_score_for_reward,
       max_coins_per_run, daily_coins_limit, updated_by_user_id, updated_by_username, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(game_id) DO UPDATE SET
       enabled = excluded.enabled,
       score_per_coin = excluded.score_per_coin,
       coins_per_step = excluded.coins_per_step,
       min_score_for_reward = excluded.min_score_for_reward,
       max_coins_per_run = excluded.max_coins_per_run,
       daily_coins_limit = excluded.daily_coins_limit,
       updated_by_user_id = excluded.updated_by_user_id,
       updated_by_username = excluded.updated_by_username,
       updated_at = datetime('now')`
  ).run(
    meta.game_id,
    nextEnabled ? 1 : 0,
    nextScorePerCoin,
    nextCoinsPerStep,
    nextMinScore,
    nextMaxPerRun,
    nextDailyLimit,
    actorUserId,
    safeUsername
  );

  return getMiniGameConfig(db, meta.game_id);
}

function getUserMiniGameProgress(
  db: AppDatabase,
  userId: number,
  config: MiniGameConfigDTO,
  todayKey: string
): MiniGameUserProgressDTO {
  const todayRow = db
    .prepare(
      `SELECT COALESCE(SUM(coins_awarded), 0) AS earned_today
       FROM minigame_runs
       WHERE user_id = ? AND game_id = ? AND played_date = ?`
    )
    .get(userId, config.game_id, todayKey) as { earned_today: number };

  const totalsRow = db
    .prepare(
      `SELECT
         COALESCE(MAX(score), 0) AS best_score,
         COUNT(*) AS total_runs,
         COALESCE(SUM(coins_awarded), 0) AS total_coins_earned
       FROM minigame_runs
       WHERE user_id = ? AND game_id = ?`
    )
    .get(userId, config.game_id) as {
    best_score: number;
    total_runs: number;
    total_coins_earned: number;
  };

  const earnedToday = Number(todayRow?.earned_today ?? 0);
  const remainingToday =
    config.daily_coins_limit > 0
      ? Math.max(0, config.daily_coins_limit - earnedToday)
      : null;

  return {
    game_id: config.game_id,
    earned_today: earnedToday,
    remaining_today: remainingToday,
    best_score: Number(totalsRow?.best_score ?? 0),
    total_runs: Number(totalsRow?.total_runs ?? 0),
    total_coins_earned: Number(totalsRow?.total_coins_earned ?? 0),
  };
}

export function getMiniGameLeaderboard(
  db: AppDatabase,
  gameId: string,
  limit = 5
): MiniGameLeaderboardEntryDTO[] {
  const rows = db
    .prepare(
      `SELECT
         best.user_id,
         u.username,
         best.best_score,
         MIN(r.created_at) AS achieved_at
       FROM (
         SELECT user_id, MAX(score) AS best_score
         FROM minigame_runs
         WHERE game_id = ? AND score > 0
         GROUP BY user_id
       ) best
       JOIN minigame_runs r
         ON r.user_id = best.user_id
        AND r.game_id = ?
        AND r.score = best.best_score
       JOIN users u ON u.id = best.user_id
       GROUP BY best.user_id, u.username, best.best_score
       ORDER BY best.best_score DESC, achieved_at ASC
       LIMIT ?`
    )
    .all(gameId, gameId, limit) as Array<{
    user_id: number;
    username: string;
    best_score: number;
    achieved_at: string;
  }>;

  return rows.map((row) => ({
    user_id: row.user_id,
    username: row.username,
    best_score: Number(row.best_score),
    achieved_at: row.achieved_at,
  }));
}

export function listMiniGamesForUser(
  db: AppDatabase,
  userId: number,
  todayKey = getTodayDateKey()
): MiniGameSummaryDTO[] {
  return MINI_GAME_CATALOG.filter((meta) => !meta.archived).map((meta) => {
    const config = getMiniGameConfig(db, meta.game_id);
    return {
      config,
      user_progress: getUserMiniGameProgress(db, userId, config, todayKey),
      leaderboard: getMiniGameLeaderboard(db, meta.game_id, 5),
    };
  });
}

export function startMiniGameSession(
  db: AppDatabase,
  userId: number,
  gameId: string
): MiniGameSessionStartDTO {
  const meta = assertKnownGame(gameId);
  if (meta.archived) {
    throw new AppError(409, `Мини-игра «${meta.title}» отключена.`);
  }
  const config = getMiniGameConfig(db, meta.game_id);
  if (!config.enabled) {
    throw new AppError(409, `Мини-игра «${config.title}» временно отключена администратором.`);
  }

  const nowMs = Date.now();
  assertNotInAntiCheatCooldown(db, userId, nowMs);
  assertSessionStartRateLimit(db, userId, nowMs);

  const token = crypto.randomBytes(24).toString('hex');
  const sessionSeed = crypto.randomBytes(16).toString('hex');

  const tx = db.transaction(() => {
    // Keep session table tidy by pruning old uncompleted sessions (>24h) for this user
    const staleThresholdMs = nowMs - 24 * 60 * 60 * 1000;
    db.prepare(
      `DELETE FROM minigame_sessions
       WHERE user_id = ? AND completed_at IS NULL AND started_at_ms < ?`
    ).run(userId, staleThresholdMs);

    // Enforce at most 1 active session per (user_id, game_id) by invalidating previous open sessions
    db.prepare(
      `UPDATE minigame_sessions
       SET invalidated_at = datetime('now')
       WHERE user_id = ? AND game_id = ? AND completed_at IS NULL AND invalidated_at IS NULL`
    ).run(userId, meta.game_id);

    db.prepare(
      `INSERT INTO minigame_sessions (token, user_id, game_id, session_seed, started_at_ms)
       VALUES (?, ?, ?, ?, ?)`
    ).run(token, userId, meta.game_id, sessionSeed, nowMs);

    return db
      .prepare('SELECT started_at FROM minigame_sessions WHERE token = ?')
      .get(token) as { started_at: string };
  });

  const row = tx.immediate();

  return {
    session_token: token,
    session_seed: sessionSeed,
    game_id: meta.game_id,
    started_at: row.started_at,
    checkpoint_interval_ms: DEFAULT_CHECKPOINT_INTERVAL_MS,
  };
}

export function recordMiniGameCheckpoint(
  db: AppDatabase,
  userId: number,
  username: string,
  gameId: string,
  sessionTokenRaw: string,
  payload: {
    score?: unknown;
    events_count?: unknown;
  },
  clientIp = ''
): MiniGameCheckpointResponseDTO {
  const meta = assertKnownGame(gameId);
  if (meta.archived) {
    throw new AppError(409, `Мини-игра «${meta.title}» отключена.`);
  }

  const nowMs = Date.now();
  assertNotInAntiCheatCooldown(db, userId, nowMs);

  const sessionToken = typeof sessionTokenRaw === 'string' ? sessionTokenRaw.trim() : '';
  if (!sessionToken) {
    throw new AppError(400, 'Отсутствует токен игровой сессии.');
  }

  const rule = getMiniGameAntiCheatRule(meta.game_id);
  const maxAllowedScore = Math.max(1_000_000, rule.max_score_cap);

  if (
    typeof payload.score !== 'number' ||
    !Number.isFinite(payload.score) ||
    !Number.isInteger(payload.score) ||
    payload.score < 0 ||
    payload.score > maxAllowedScore
  ) {
    throw new AppError(400, 'Некорректное значение счёта в контрольной точке.');
  }
  const score = payload.score;

  const eventsCount =
    typeof payload.events_count === 'number' &&
    Number.isInteger(payload.events_count) &&
    payload.events_count >= 0 &&
    payload.events_count <= 100_000
      ? payload.events_count
      : 0;

  const session = db
    .prepare(
      `SELECT token, user_id, game_id, started_at_ms, completed_at, invalidated_at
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
      }
    | undefined;

  if (!session || session.user_id !== userId || session.game_id !== meta.game_id) {
    throw new AppError(400, 'Недействительная игровая сессия.');
  }
  if (session.completed_at !== null || session.invalidated_at !== null) {
    throw new AppError(409, 'Игровая сессия уже завершена или заменена новой.');
  }

  const previousCheckpoints = db
    .prepare(
      `SELECT score, events_count, received_at_ms
       FROM minigame_session_checkpoints
       WHERE session_token = ?
       ORDER BY received_at_ms ASC`
    )
    .all(sessionToken) as SessionCheckpointRecord[];

  const serverElapsedMs = Math.max(0, nowMs - Number(session.started_at_ms));

  const verdict = validateCheckpointUpdate({
    rule,
    score,
    sessionStartedAtMs: Number(session.started_at_ms),
    nowMs,
    previousCheckpoints,
  });

  if (!verdict.ok) {
    if (!verdict.softReject) {
      recordMiniGameSecurityEvent(db, {
        userId,
        username,
        gameId: meta.game_id,
        score,
        elapsedMs: serverElapsedMs,
        reason: verdict.reason,
        ip: clientIp,
        nowMs,
        sessionToken,
      });
    }
    throw new AppError(400, verdict.userMessage);
  }

  // Enforce minimum server interval between inserted checkpoints regardless of score changes
  if (previousCheckpoints.length > 0) {
    const lastCp = previousCheckpoints[previousCheckpoints.length - 1];
    if (nowMs - Number(lastCp.received_at_ms) < MINIGAME_RATE_LIMITS.min_checkpoint_gap_ms) {
      return {
        accepted: true,
        checkpoint_count: previousCheckpoints.length,
        server_elapsed_ms: serverElapsedMs,
      };
    }
  }

  if (previousCheckpoints.length >= MINIGAME_RATE_LIMITS.max_checkpoints_per_session) {
    return {
      accepted: true,
      checkpoint_count: previousCheckpoints.length,
      server_elapsed_ms: serverElapsedMs,
    };
  }

  db.prepare(
    `INSERT INTO minigame_session_checkpoints (
       session_token, user_id, game_id, score, events_count, received_at_ms
     ) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(sessionToken, userId, meta.game_id, score, eventsCount, nowMs);

  return {
    accepted: true,
    checkpoint_count: previousCheckpoints.length + 1,
    server_elapsed_ms: serverElapsedMs,
  };
}

interface RejectedRunOutcome {
  ok: false;
  statusCode: number;
  reason: string;
  userMessage: string;
  elapsedMs: number;
  invalidateToken?: string;
  softReject?: boolean;
}

interface AcceptedRunOutcome {
  ok: true;
  result: MiniGameRunResultDTO;
}

export function submitMiniGameRun(
  db: AppDatabase,
  userId: number,
  username: string,
  gameId: string,
  payload: {
    session_token?: unknown;
    score?: unknown;
    duration_ms?: unknown;
    telemetry?: unknown;
  },
  clientIp = '',
  todayKey = getTodayDateKey()
): MiniGameRunResultDTO {
  const meta = assertKnownGame(gameId);
  if (meta.archived) {
    throw new AppError(409, `Мини-игра «${meta.title}» отключена.`);
  }

  const nowMs = Date.now();
  assertNotInAntiCheatCooldown(db, userId, nowMs);
  assertRunSubmitRateLimit(db, userId, nowMs);

  const sessionToken =
    typeof payload.session_token === 'string' ? payload.session_token.trim() : '';
  if (!sessionToken) {
    throw new AppError(400, 'Отсутствует токен игровой сессии. Начните игру заново.');
  }

  const rule = getMiniGameAntiCheatRule(meta.game_id);
  const maxAllowedScore = Math.max(1_000_000, rule.max_score_cap);

  if (
    typeof payload.score !== 'number' ||
    !Number.isFinite(payload.score) ||
    !Number.isInteger(payload.score) ||
    payload.score < 0 ||
    payload.score > maxAllowedScore
  ) {
    const parsedForLog = typeof payload.score === 'number' && Number.isFinite(payload.score)
      ? Math.max(0, Math.floor(payload.score))
      : 0;
    recordMiniGameSecurityEvent(db, {
      userId,
      username,
      gameId: meta.game_id,
      score: parsedForLog,
      elapsedMs: 0,
      reason: `invalid_score_value:${String(payload.score)}`,
      ip: clientIp,
      nowMs,
      sessionToken,
    });
    throw new AppError(400, 'Некорректное значение счёта игры.');
  }
  const score = payload.score;

  let clientDurationMs: number | null = null;
  if (payload.duration_ms !== undefined && payload.duration_ms !== null) {
    const parsedDuration = typeof payload.duration_ms === 'number' ? payload.duration_ms : Number(payload.duration_ms);
    if (Number.isFinite(parsedDuration) && parsedDuration >= 0) {
      clientDurationMs = Math.min(86_400_000, Math.floor(parsedDuration));
    }
  }

  const tx = db.transaction((): RejectedRunOutcome | AcceptedRunOutcome => {
    const session = db
      .prepare(
        `SELECT token, user_id, game_id, session_seed, started_at_ms, completed_at, invalidated_at, final_score
         FROM minigame_sessions
         WHERE token = ?`
      )
      .get(sessionToken) as
      | {
          token: string;
          user_id: number;
          game_id: string;
          session_seed: string | null;
          started_at_ms: number;
          completed_at: string | null;
          invalidated_at: string | null;
          final_score: number | null;
        }
      | undefined;

    if (!session || session.user_id !== userId || session.game_id !== meta.game_id) {
      return {
        ok: false,
        statusCode: 400,
        reason: 'invalid_session_token',
        userMessage: 'Недействительная игровая сессия. Начните забег заново.',
        elapsedMs: 0,
      };
    }

    const serverElapsedMs = Math.max(0, nowMs - Number(session.started_at_ms));

    if (session.completed_at !== null) {
      return {
        ok: false,
        statusCode: 409,
        reason: 'session_token_replay',
        userMessage: 'Результат этой игровой сессии уже был засчитан.',
        elapsedMs: serverElapsedMs,
      };
    }

    if (session.invalidated_at !== null) {
      return {
        ok: false,
        statusCode: 409,
        reason: 'session_invalidated_by_newer_session',
        userMessage: 'Эта игровая сессия была закрыта новой сессией. Начните забег заново.',
        elapsedMs: serverElapsedMs,
      };
    }

    if (session.final_score !== null && Number(session.final_score) !== score) {
      return {
        ok: false,
        statusCode: 400,
        reason: `session_score_mismatch:${score}!=${session.final_score}`,
        userMessage: 'Счёт забега не совпадает с подтверждённым результатом этой сессии.',
        elapsedMs: serverElapsedMs,
        invalidateToken: sessionToken,
      };
    }

    const checkpoints = db
      .prepare(
        `SELECT score, events_count, received_at_ms
         FROM minigame_session_checkpoints
         WHERE session_token = ?
         ORDER BY received_at_ms ASC`
      )
      .all(sessionToken) as SessionCheckpointRecord[];

    const durationVerdict = validateDurationAndCaps({
      gameId: meta.game_id,
      rule,
      score,
      serverElapsedMs,
      clientDurationMs,
      hasCheckpoints: checkpoints.length > 0,
    });
    if (!durationVerdict.ok) {
      return {
        ok: false,
        statusCode: 400,
        reason: durationVerdict.reason,
        userMessage: durationVerdict.userMessage,
        elapsedMs: serverElapsedMs,
        invalidateToken: sessionToken,
        softReject: durationVerdict.softReject,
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
        reason: checkpointsVerdict.reason,
        userMessage: checkpointsVerdict.userMessage,
        elapsedMs: serverElapsedMs,
        invalidateToken: sessionToken,
      };
    }

    const telemetryVerdict = validateGameTelemetry({
      gameId: meta.game_id,
      rule,
      score,
      serverElapsedMs,
      telemetry: payload.telemetry,
    });
    if (!telemetryVerdict.ok) {
      return {
        ok: false,
        statusCode: 400,
        reason: telemetryVerdict.reason,
        userMessage: telemetryVerdict.userMessage,
        elapsedMs: serverElapsedMs,
        invalidateToken: sessionToken,
      };
    }

    const consumeRes = db
      .prepare(
        `UPDATE minigame_sessions
         SET completed_at = datetime('now'),
             final_score = ?
         WHERE token = ? AND completed_at IS NULL AND invalidated_at IS NULL`
      )
      .run(score, sessionToken);

    if (consumeRes.changes !== 1) {
      return {
        ok: false,
        statusCode: 409,
        reason: 'session_consume_race',
        userMessage: 'Результат этой игровой сессии уже был засчитан.',
        elapsedMs: serverElapsedMs,
      };
    }

    const config = getMiniGameConfig(db, meta.game_id);

    const todayRow = db
      .prepare(
        `SELECT COALESCE(SUM(coins_awarded), 0) AS earned_today
         FROM minigame_runs
         WHERE user_id = ? AND game_id = ? AND played_date = ?`
      )
      .get(userId, meta.game_id, todayKey) as { earned_today: number };

    const earnedTodayBefore = Number(todayRow?.earned_today ?? 0);

    const bestRow = db
      .prepare(
        `SELECT COALESCE(MAX(score), 0) AS best_score
         FROM minigame_runs
         WHERE user_id = ? AND game_id = ?`
      )
      .get(userId, meta.game_id) as { best_score: number };
    const previousBest = Number(bestRow?.best_score ?? 0);

    const reward = calculateMiniGameReward(score, config, earnedTodayBefore);
    // Authoritative server duration persisted in minigame_runs
    const persistedDurationMs = Math.min(86_400_000, Math.round(serverElapsedMs));

    const runInsert = db
      .prepare(
        `INSERT INTO minigame_runs (user_id, game_id, score, duration_ms, coins_awarded, played_date)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(userId, meta.game_id, score, persistedDurationMs, reward.coins_awarded, todayKey);

    if (reward.coins_awarded > 0) {
      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason, related_game_id, granted_date)
         VALUES (?, ?, 'minigame_reward', ?, ?)`
      ).run(userId, reward.coins_awarded, meta.game_id, todayKey);

      db.prepare('UPDATE users SET coins_balance = coins_balance + ? WHERE id = ?').run(
        reward.coins_awarded,
        userId
      );
    }

    const userRow = db
      .prepare('SELECT coins_balance FROM users WHERE id = ?')
      .get(userId) as { coins_balance: number };

    const bestScore = Math.max(previousBest, score);

    return {
      ok: true,
      result: {
        run_id: Number(runInsert.lastInsertRowid),
        game_id: meta.game_id,
        score,
        duration_ms: persistedDurationMs,
        coins_awarded: reward.coins_awarded,
        coins_balance: Number(userRow.coins_balance),
        earned_today: earnedTodayBefore + reward.coins_awarded,
        remaining_today: reward.remaining_today_after,
        is_new_best: score > previousBest && score > 0,
        best_score: bestScore,
        capped_by_daily_limit: reward.capped_by_daily_limit,
        capped_by_run_limit: reward.capped_by_run_limit,
      },
    };
  });

  const outcome = tx.immediate();
  if (!outcome.ok) {
    if (outcome.invalidateToken) {
      db.prepare(
        `UPDATE minigame_sessions
         SET invalidated_at = datetime('now')
         WHERE token = ? AND completed_at IS NULL AND invalidated_at IS NULL`
      ).run(outcome.invalidateToken);
    }
    if (!outcome.softReject) {
      recordMiniGameSecurityEvent(db, {
        userId,
        username,
        gameId: meta.game_id,
        score,
        elapsedMs: outcome.elapsedMs,
        reason: outcome.reason,
        ip: clientIp,
        nowMs,
        sessionToken,
      });
    }
    throw new AppError(
      outcome.statusCode,
      outcome.userMessage,
      outcome.softReject ? { softReject: true } : undefined
    );
  }

  return outcome.result;
}

export function listMiniGameSecurityEventsForAdmin(
  db: AppDatabase,
  options?: { gameId?: string; limit?: number }
): MiniGameSecurityEventDTO[] {
  const limit = Math.max(1, Math.min(200, Math.floor(options?.limit ?? 100)));
  const gameId = options?.gameId?.trim();

  if (gameId) {
    assertKnownGame(gameId);
    const rows = db
      .prepare(
        `SELECT id, user_id, username, game_id, score, elapsed_ms, reason, ip, created_at
         FROM minigame_security_events
         WHERE game_id = ?
         ORDER BY created_at_ms DESC, id DESC
         LIMIT ?`
      )
      .all(gameId, limit) as MiniGameSecurityEventDTO[];
    return rows.map((row) => ({
      ...row,
      id: Number(row.id),
      user_id: Number(row.user_id),
      score: Number(row.score),
      elapsed_ms: Number(row.elapsed_ms),
    }));
  }

  const rows = db
    .prepare(
      `SELECT id, user_id, username, game_id, score, elapsed_ms, reason, ip, created_at
       FROM minigame_security_events
       ORDER BY created_at_ms DESC, id DESC
       LIMIT ?`
    )
    .all(limit) as MiniGameSecurityEventDTO[];

  return rows.map((row) => ({
    ...row,
    id: Number(row.id),
    user_id: Number(row.user_id),
    score: Number(row.score),
    elapsed_ms: Number(row.elapsed_ms),
  }));
}

export function listMiniGameRunsForAdmin(
  db: AppDatabase,
  gameId: string,
  limit = 50
): AdminMiniGameRunsResponseDTO {
  const meta = assertKnownGame(gameId);
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));

  const rows = db
    .prepare(
      `SELECT
         r.id,
         r.user_id,
         u.username,
         r.game_id,
         r.score,
         r.duration_ms,
         r.coins_awarded,
         r.played_date,
         r.created_at
       FROM minigame_runs r
       JOIN users u ON u.id = r.user_id
       WHERE r.game_id = ?
       ORDER BY r.score DESC, r.created_at DESC
       LIMIT ?`
    )
    .all(meta.game_id, safeLimit) as AdminMiniGameRunDTO[];

  return {
    game_id: meta.game_id,
    runs: rows.map((row) => ({
      ...row,
      id: Number(row.id),
      user_id: Number(row.user_id),
      score: Number(row.score),
      duration_ms: Number(row.duration_ms),
      coins_awarded: Number(row.coins_awarded),
    })),
    leaderboard: getMiniGameLeaderboard(db, meta.game_id, 10),
  };
}

export function deleteMiniGameRunForAdmin(
  db: AppDatabase,
  gameId: string,
  runId: number
): AdminMiniGameDeleteResultDTO {
  const meta = assertKnownGame(gameId);
  if (!Number.isInteger(runId) || runId <= 0) {
    throw new AppError(400, 'Некорректный идентификатор забега.');
  }

  const res = db
    .prepare('DELETE FROM minigame_runs WHERE id = ? AND game_id = ?')
    .run(runId, meta.game_id);

  if (res.changes === 0) {
    throw new AppError(404, 'Забег не найден.');
  }

  return {
    deleted_count: Number(res.changes),
    leaderboard: getMiniGameLeaderboard(db, meta.game_id, 10),
  };
}

export function deleteUserMiniGameRunsForAdmin(
  db: AppDatabase,
  gameId: string,
  targetUserId: number
): AdminMiniGameDeleteResultDTO {
  const meta = assertKnownGame(gameId);
  if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
    throw new AppError(400, 'Некорректный идентификатор пользователя.');
  }

  const res = db
    .prepare('DELETE FROM minigame_runs WHERE game_id = ? AND user_id = ?')
    .run(meta.game_id, targetUserId);

  return {
    deleted_count: Number(res.changes),
    leaderboard: getMiniGameLeaderboard(db, meta.game_id, 10),
  };
}
