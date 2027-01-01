import crypto from 'crypto';
import type { AppDatabase } from '../db/database.ts';
import { AppError } from '../core/errors.ts';
import { getTodayDateKey } from './coinService.ts';
import { RETRO_GAMES } from '../../src/features/retro/games.ts';
import type {
  RetroConfigDTO,
  RetroPlaySessionEndDTO,
  RetroPlaySessionHeartbeatDTO,
  RetroPlaySessionStartDTO,
  RetroRewardsSettingsDTO,
  UserDTO,
} from '../../src/types/index.ts';

export const RETRO_REWARDS_SETTINGS_KEY = 'retro_rewards_settings';

export const DEFAULT_RETRO_REWARDS_SETTINGS: Readonly<RetroRewardsSettingsDTO> = {
  publicAccessEnabled: false,
  playtimeRewardsEnabled: true,
  playtimeIntervalMinutes: 10,
  playtimeCoinsPerInterval: 10,
  playtimeDailyCapCoins: 50,
};

export const RETRO_HEARTBEAT_MIN_ELAPSED_SEC = 20;
export const RETRO_HEARTBEAT_MAX_STEP_SEC = 90;

const SETTINGS_CACHE_TTL_MS = 2_000;
const settingsCacheByDb = new WeakMap<
  AppDatabase,
  { value: RetroRewardsSettingsDTO; expiresAt: number }
>();

const BUILTIN_RETRO_GAME_IDS = new Set<string>(RETRO_GAMES.map((g) => g.id));

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(num)));
}

function normalizeStoredSettings(raw: unknown): RetroRewardsSettingsDTO {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_RETRO_REWARDS_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    publicAccessEnabled:
      typeof obj.publicAccessEnabled === 'boolean'
        ? obj.publicAccessEnabled
        : DEFAULT_RETRO_REWARDS_SETTINGS.publicAccessEnabled,
    playtimeRewardsEnabled:
      typeof obj.playtimeRewardsEnabled === 'boolean'
        ? obj.playtimeRewardsEnabled
        : DEFAULT_RETRO_REWARDS_SETTINGS.playtimeRewardsEnabled,
    playtimeIntervalMinutes: clampInt(
      obj.playtimeIntervalMinutes,
      DEFAULT_RETRO_REWARDS_SETTINGS.playtimeIntervalMinutes,
      1,
      60
    ),
    playtimeCoinsPerInterval: clampInt(
      obj.playtimeCoinsPerInterval,
      DEFAULT_RETRO_REWARDS_SETTINGS.playtimeCoinsPerInterval,
      1,
      200
    ),
    playtimeDailyCapCoins: clampInt(
      obj.playtimeDailyCapCoins,
      DEFAULT_RETRO_REWARDS_SETTINGS.playtimeDailyCapCoins,
      0,
      1000
    ),
  };
}

export function invalidateRetroRewardsSettingsCache(db: AppDatabase): void {
  settingsCacheByDb.delete(db);
}

export function getRetroRewardsSettings(db: AppDatabase): RetroRewardsSettingsDTO {
  const nowMs = Date.now();
  const cached = settingsCacheByDb.get(db);
  if (cached && cached.expiresAt > nowMs) {
    return { ...cached.value };
  }

  const row = db
    .prepare('SELECT value FROM site_settings WHERE key = ?')
    .get(RETRO_REWARDS_SETTINGS_KEY) as { value: string } | undefined;

  let parsed: unknown = null;
  if (row?.value) {
    try {
      parsed = JSON.parse(row.value);
    } catch {
      parsed = null;
    }
  }

  const normalized = normalizeStoredSettings(parsed);
  settingsCacheByDb.set(db, {
    value: normalized,
    expiresAt: nowMs + SETTINGS_CACHE_TTL_MS,
  });
  return { ...normalized };
}

export function canUserAccessRetro(
  db: AppDatabase,
  user: Pick<UserDTO, 'role' | 'terms_accepted'> | null | undefined
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.terms_accepted === false) return false;
  return getRetroRewardsSettings(db).publicAccessEnabled;
}

export function updateRetroRewardsSettings(
  db: AppDatabase,
  adminUser: Pick<UserDTO, 'id' | 'username'>,
  payload: unknown
): RetroRewardsSettingsDTO {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError(400, 'Некорректные параметры настроек ретро-эмулятора.');
  }

  const body = payload as Record<string, unknown>;
  const current = getRetroRewardsSettings(db);
  const next: RetroRewardsSettingsDTO = { ...current };

  if (body.publicAccessEnabled !== undefined) {
    if (typeof body.publicAccessEnabled !== 'boolean') {
      throw new AppError(400, 'Поле publicAccessEnabled должно быть логическим значением.');
    }
    next.publicAccessEnabled = body.publicAccessEnabled;
  }

  if (body.playtimeRewardsEnabled !== undefined) {
    if (typeof body.playtimeRewardsEnabled !== 'boolean') {
      throw new AppError(400, 'Поле playtimeRewardsEnabled должно быть логическим значением.');
    }
    next.playtimeRewardsEnabled = body.playtimeRewardsEnabled;
  }

  if (body.playtimeIntervalMinutes !== undefined) {
    const val = Number(body.playtimeIntervalMinutes);
    if (!Number.isInteger(val) || val < 1 || val > 60) {
      throw new AppError(400, 'Интервал начисления должен быть целым числом от 1 до 60 минут.');
    }
    next.playtimeIntervalMinutes = val;
  }

  if (body.playtimeCoinsPerInterval !== undefined) {
    const val = Number(body.playtimeCoinsPerInterval);
    if (!Number.isInteger(val) || val < 1 || val > 200) {
      throw new AppError(400, 'Награда за интервал должна быть целым числом от 1 до 200 е-баллов.');
    }
    next.playtimeCoinsPerInterval = val;
  }

  if (body.playtimeDailyCapCoins !== undefined) {
    const val = Number(body.playtimeDailyCapCoins);
    if (!Number.isInteger(val) || val < 0 || val > 1000) {
      throw new AppError(400, 'Дневной лимит должен быть целым числом от 0 до 1000 е-баллов.');
    }
    next.playtimeDailyCapCoins = val;
  }

  db.prepare(
    `INSERT INTO site_settings (key, value, updated_by_user_id, updated_by_username, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_by_user_id = excluded.updated_by_user_id,
       updated_by_username = excluded.updated_by_username,
       updated_at = datetime('now')`
  ).run(RETRO_REWARDS_SETTINGS_KEY, JSON.stringify(next), adminUser.id, adminUser.username);

  invalidateRetroRewardsSettingsCache(db);
  return { ...next };
}

export function getTodayRetroPlaytimeEarnedCoins(
  db: AppDatabase,
  userId: number,
  todayKey = getTodayDateKey()
): number {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS total
       FROM coin_transactions
       WHERE user_id = ? AND reason = 'retro_playtime' AND granted_date = ?`
    )
    .get(userId, todayKey) as { total: number } | undefined;
  return Number(row?.total ?? 0);
}

export function getRetroConfigForUser(
  db: AppDatabase,
  user: Pick<UserDTO, 'id' | 'role'>,
  now = new Date()
): RetroConfigDTO {
  const settings = getRetroRewardsSettings(db);
  const canAccessRetro = user.role === 'admin' || settings.publicAccessEnabled;
  const todayEarnedCoins = getTodayRetroPlaytimeEarnedCoins(db, user.id, getTodayDateKey(now));
  return {
    ...settings,
    retroPublicAccessEnabled: settings.publicAccessEnabled,
    canAccessRetro,
    todayEarnedCoins,
  };
}

function toSqliteUtcTimestamp(date: Date): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

function parseServerTimestampMs(raw: string): number {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return 0;
  // Normalize SQLite `YYYY-MM-DD HH:MM:SS` to ISO UTC
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    const parsed = Date.parse(trimmed.replace(' ', 'T') + 'Z');
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : 0;
}

function computeNextRewardInSeconds(
  activeSeconds: number,
  settings: RetroRewardsSettingsDTO,
  todayEarnedCoins: number
): number {
  if (
    !settings.playtimeRewardsEnabled ||
    settings.playtimeDailyCapCoins <= 0 ||
    todayEarnedCoins >= settings.playtimeDailyCapCoins
  ) {
    return 0;
  }
  const intervalSeconds = settings.playtimeIntervalMinutes * 60;
  const remainder = activeSeconds % intervalSeconds;
  return intervalSeconds - remainder;
}

function doesRetroGameExist(db: AppDatabase, gameId: string): boolean {
  const row = db
    .prepare('SELECT 1 AS ok FROM retro_games WHERE id = ? LIMIT 1')
    .get(gameId) as { ok: number } | undefined;
  if (row) return true;
  return BUILTIN_RETRO_GAME_IDS.has(gameId);
}

export function startRetroPlaySession(
  db: AppDatabase,
  userId: number,
  rawGameId: unknown,
  now = new Date()
): RetroPlaySessionStartDTO {
  const gameId = typeof rawGameId === 'string' ? rawGameId.trim() : '';
  if (!gameId || gameId.length > 160) {
    throw new AppError(400, 'Не указан корректный идентификатор игры.');
  }

  if (!doesRetroGameExist(db, gameId)) {
    throw new AppError(404, 'Игра не найдена в каталоге ретро-эмулятора.');
  }

  const settings = getRetroRewardsSettings(db);
  const nowSql = toSqliteUtcTimestamp(now);
  const todayKey = getTodayDateKey(now);
  const sessionId = crypto.randomBytes(24).toString('hex');

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE retro_play_sessions
       SET status = 'ended'
       WHERE user_id = ? AND status = 'active'`
    ).run(userId);

    db.prepare(
      `INSERT INTO retro_play_sessions (
         id, user_id, game_id, started_at, last_heartbeat_at,
         active_seconds, coins_awarded, last_frame_hash, status
       )
       VALUES (?, ?, ?, ?, ?, 0, 0, NULL, 'active')`
    ).run(sessionId, userId, gameId, nowSql, nowSql);

    const todayEarnedCoins = getTodayRetroPlaytimeEarnedCoins(db, userId, todayKey);
    return {
      sessionId,
      settings,
      todayEarnedCoins,
      dailyCapCoins: settings.playtimeDailyCapCoins,
    };
  });

  return tx.immediate();
}

interface RetroPlaySessionRow {
  id: string;
  user_id: number;
  game_id: string;
  started_at: string;
  last_heartbeat_at: string;
  active_seconds: number;
  coins_awarded: number;
  last_frame_hash: string | null;
  status: 'active' | 'ended';
}

export interface RetroHeartbeatInput {
  hasInputActivity?: unknown;
  frameHash?: unknown;
  isFocused?: unknown;
}

export function heartbeatRetroPlaySession(
  db: AppDatabase,
  userId: number,
  rawSessionId: string,
  payload: RetroHeartbeatInput,
  now = new Date()
): RetroPlaySessionHeartbeatDTO {
  const sessionId = typeof rawSessionId === 'string' ? rawSessionId.trim() : '';
  if (!sessionId || sessionId.length > 128) {
    throw new AppError(400, 'Некорректный идентификатор сессии.');
  }

  const settings = getRetroRewardsSettings(db);
  const nowMs = now.getTime();
  const nowSql = toSqliteUtcTimestamp(now);
  const todayKey = getTodayDateKey(now);

  const tx = db.transaction(() => {
    const session = db
      .prepare(
        `SELECT id, user_id, game_id, started_at, last_heartbeat_at,
                active_seconds, coins_awarded, last_frame_hash, status
         FROM retro_play_sessions
         WHERE id = ?`
      )
      .get(sessionId) as RetroPlaySessionRow | undefined;

    if (!session) {
      throw new AppError(404, 'Игровая сессия не найдена.');
    }
    if (session.user_id !== userId) {
      throw new AppError(403, 'Нет доступа к чужой игровой сессии.');
    }
    if (session.status !== 'active') {
      throw new AppError(409, 'Игровая сессия уже завершена.');
    }

    const todayEarnedCoins = getTodayRetroPlaytimeEarnedCoins(db, userId, todayKey);
    const lastHeartbeatMs = parseServerTimestampMs(session.last_heartbeat_at);
    const rawElapsedSec = Math.floor((nowMs - lastHeartbeatMs) / 1000);

    // Ignore overly frequent pings (< 20s) without crediting time or advancing last_heartbeat_at
    if (rawElapsedSec < RETRO_HEARTBEAT_MIN_ELAPSED_SEC) {
      return {
        activeSeconds: session.active_seconds,
        coinsAwardedNow: 0,
        sessionCoinsAwarded: session.coins_awarded,
        todayEarnedCoins,
        dailyCapCoins: settings.playtimeDailyCapCoins,
        nextRewardInSeconds: computeNextRewardInSeconds(
          session.active_seconds,
          settings,
          todayEarnedCoins
        ),
        credited: false,
      };
    }

    const stepSeconds = Math.min(rawElapsedSec, RETRO_HEARTBEAT_MAX_STEP_SEC);
    const isFocused = payload.isFocused === true;
    const hasInputActivity = payload.hasInputActivity === true;
    const normalizedFrameHash =
      typeof payload.frameHash === 'string' ? payload.frameHash.trim().slice(0, 128) : '';
    const hasChangedFrame =
      normalizedFrameHash.length > 0 && normalizedFrameHash !== (session.last_frame_hash ?? '');

    const isActiveStep = isFocused && hasInputActivity && hasChangedFrame;
    const nextActiveSeconds = isActiveStep
      ? session.active_seconds + stepSeconds
      : session.active_seconds;
    const nextFrameHash =
      normalizedFrameHash.length > 0 ? normalizedFrameHash : session.last_frame_hash;

    let coinsAwardedNow = 0;
    let nextSessionCoinsAwarded = session.coins_awarded;
    let nextTodayEarned = todayEarnedCoins;
    let coinsBalance: number | undefined;

    if (settings.playtimeRewardsEnabled && settings.playtimeDailyCapCoins > 0) {
      const intervalSeconds = settings.playtimeIntervalMinutes * 60;
      const targetSessionCoins =
        Math.floor(nextActiveSeconds / intervalSeconds) * settings.playtimeCoinsPerInterval;
      const pendingDelta = targetSessionCoins - session.coins_awarded;

      if (pendingDelta > 0) {
        const remainingDailyCap = Math.max(0, settings.playtimeDailyCapCoins - todayEarnedCoins);
        coinsAwardedNow = Math.min(pendingDelta, remainingDailyCap);

        if (coinsAwardedNow > 0) {
          db.prepare(
            `INSERT INTO coin_transactions (user_id, amount, reason, related_game_id, granted_date)
             VALUES (?, ?, 'retro_playtime', ?, ?)`
          ).run(userId, coinsAwardedNow, session.game_id, todayKey);

          db.prepare('UPDATE users SET coins_balance = coins_balance + ? WHERE id = ?').run(
            coinsAwardedNow,
            userId
          );

          const updatedUser = db
            .prepare('SELECT coins_balance FROM users WHERE id = ?')
            .get(userId) as { coins_balance: number } | undefined;
          coinsBalance = updatedUser?.coins_balance;

          nextSessionCoinsAwarded += coinsAwardedNow;
          nextTodayEarned += coinsAwardedNow;
        }
      }
    }

    db.prepare(
      `UPDATE retro_play_sessions
       SET last_heartbeat_at = ?,
           active_seconds = ?,
           coins_awarded = ?,
           last_frame_hash = ?
       WHERE id = ?`
    ).run(nowSql, nextActiveSeconds, nextSessionCoinsAwarded, nextFrameHash, sessionId);

    return {
      activeSeconds: nextActiveSeconds,
      coinsAwardedNow,
      sessionCoinsAwarded: nextSessionCoinsAwarded,
      todayEarnedCoins: nextTodayEarned,
      dailyCapCoins: settings.playtimeDailyCapCoins,
      nextRewardInSeconds: computeNextRewardInSeconds(
        nextActiveSeconds,
        settings,
        nextTodayEarned
      ),
      credited: isActiveStep,
      ...(coinsBalance !== undefined ? { coinsBalance } : {}),
    };
  });

  return tx.immediate();
}

export function endRetroPlaySession(
  db: AppDatabase,
  userId: number,
  rawSessionId: string
): RetroPlaySessionEndDTO {
  const sessionId = typeof rawSessionId === 'string' ? rawSessionId.trim() : '';
  if (!sessionId || sessionId.length > 128) {
    throw new AppError(400, 'Некорректный идентификатор сессии.');
  }

  const session = db
    .prepare('SELECT id, user_id, status FROM retro_play_sessions WHERE id = ?')
    .get(sessionId) as { id: string; user_id: number; status: 'active' | 'ended' } | undefined;

  if (!session) {
    throw new AppError(404, 'Игровая сессия не найдена.');
  }
  if (session.user_id !== userId) {
    throw new AppError(403, 'Нет доступа к чужой игровой сессии.');
  }

  if (session.status !== 'ended') {
    db.prepare("UPDATE retro_play_sessions SET status = 'ended' WHERE id = ?").run(sessionId);
  }

  return {
    ok: true,
    sessionId,
    status: 'ended',
  };
}
