import crypto from 'crypto';
import type { AppDatabase } from '../db/database.ts';
import {
  MINI_GAME_CATALOG,
  calculateMiniGameReward,
  getMiniGameMetadata,
  type MiniGameCatalogMetadata,
  type MiniGameConfigDTO,
  type MiniGameLeaderboardEntryDTO,
  type MiniGameRunResultDTO,
  type MiniGameSessionStartDTO,
  type MiniGameSummaryDTO,
  type MiniGameUserProgressDTO,
} from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';
import { getTodayDateKey } from './coinService.ts';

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

function getMiniGameLeaderboard(
  db: AppDatabase,
  gameId: string,
  limit = 5
): MiniGameLeaderboardEntryDTO[] {
  const rows = db
    .prepare(
      `SELECT
         r.user_id,
         u.username,
         MAX(r.score) AS best_score,
         MAX(r.created_at) AS achieved_at
       FROM minigame_runs r
       JOIN users u ON u.id = r.user_id
       WHERE r.game_id = ? AND r.score > 0
       GROUP BY r.user_id
       ORDER BY best_score DESC, achieved_at ASC
       LIMIT ?`
    )
    .all(gameId, limit) as Array<{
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

  const token = crypto.randomBytes(24).toString('hex');
  const nowMs = Date.now();

  // Keep session table tidy by pruning old uncompleted sessions (>24h) for this user
  const staleThresholdMs = nowMs - 24 * 60 * 60 * 1000;
  db.prepare(
    `DELETE FROM minigame_sessions
     WHERE user_id = ? AND completed_at IS NULL AND started_at_ms < ?`
  ).run(userId, staleThresholdMs);

  db.prepare(
    `INSERT INTO minigame_sessions (token, user_id, game_id, started_at_ms)
     VALUES (?, ?, ?, ?)`
  ).run(token, userId, meta.game_id, nowMs);

  const row = db
    .prepare('SELECT started_at FROM minigame_sessions WHERE token = ?')
    .get(token) as { started_at: string };

  return {
    session_token: token,
    game_id: meta.game_id,
    started_at: row.started_at,
  };
}

export function submitMiniGameRun(
  db: AppDatabase,
  userId: number,
  gameId: string,
  payload: {
    session_token?: unknown;
    score?: unknown;
    duration_ms?: unknown;
  },
  todayKey = getTodayDateKey()
): MiniGameRunResultDTO {
  const meta = assertKnownGame(gameId);
  if (meta.archived) {
    throw new AppError(409, `Мини-игра «${meta.title}» отключена.`);
  }
  const sessionToken =
    typeof payload.session_token === 'string' ? payload.session_token.trim() : '';
  if (!sessionToken) {
    throw new AppError(400, 'Отсутствует токен игровой сессии. Начните игру заново.');
  }

  const score = Number(payload.score);
  if (!Number.isInteger(score) || score < 0 || score > 1_000_000) {
    throw new AppError(400, 'Некорректное значение счёта игры.');
  }

  const rawDuration =
    payload.duration_ms === undefined || payload.duration_ms === null
      ? 0
      : Number(payload.duration_ms);
  const durationMs =
    Number.isFinite(rawDuration) && rawDuration >= 0
      ? Math.min(86_400_000, Math.floor(rawDuration))
      : 0;

  const tx = db.transaction(() => {
    const session = db
      .prepare(
        `SELECT token, user_id, game_id, started_at_ms, completed_at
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
        }
      | undefined;

    if (!session || session.user_id !== userId || session.game_id !== meta.game_id) {
      throw new AppError(400, 'Недействительная игровая сессия. Начните забег заново.');
    }
    if (session.completed_at !== null) {
      throw new AppError(409, 'Результат этой игровой сессии уже был засчитан.');
    }

    const elapsedSec = Math.max(0, (Date.now() - session.started_at_ms) / 1000);
    const maxPlausibleScore =
      Math.ceil(elapsedSec * meta.max_plausible_score_per_second) + meta.plausible_score_grace;

    if (score > maxPlausibleScore) {
      throw new AppError(
        400,
        'Счёт не прошёл проверку времени забега. Попробуйте сыграть заново.'
      );
    }

    const consumeRes = db
      .prepare(
        `UPDATE minigame_sessions
         SET completed_at = datetime('now')
         WHERE token = ? AND completed_at IS NULL`
      )
      .run(sessionToken);

    if (consumeRes.changes !== 1) {
      throw new AppError(409, 'Результат этой игровой сессии уже был засчитан.');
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

    const runInsert = db
      .prepare(
        `INSERT INTO minigame_runs (user_id, game_id, score, duration_ms, coins_awarded, played_date)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(userId, meta.game_id, score, durationMs, reward.coins_awarded, todayKey);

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
      run_id: Number(runInsert.lastInsertRowid),
      game_id: meta.game_id,
      score,
      duration_ms: durationMs,
      coins_awarded: reward.coins_awarded,
      coins_balance: Number(userRow.coins_balance),
      earned_today: earnedTodayBefore + reward.coins_awarded,
      remaining_today: reward.remaining_today_after,
      is_new_best: score > previousBest && score > 0,
      best_score: bestScore,
      capped_by_daily_limit: reward.capped_by_daily_limit,
      capped_by_run_limit: reward.capped_by_run_limit,
    };
  });

  return tx.immediate();
}
