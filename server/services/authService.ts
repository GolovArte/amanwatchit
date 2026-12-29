import crypto from 'crypto';
import type { AppDatabase } from '../db/database.ts';
import type { UserDTO, UserRole } from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';
import {
  SESSION_TTL_MS,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from '../core/security.ts';
import { getDailyCoinsAmount, getTodayDateKey, grantDailyBonusIfEligible } from './coinService.ts';
import { claimInventoryPassiveBonus } from './shopService.ts';

// Precomputed scrypt hash used to equalize login response timing when a username does not exist
const DUMMY_PASSWORD_HASH = hashPassword('dummy-timing-guard-watchlist-wheel');
const NONEXISTENT_USER_AUTH_ERROR = Symbol('NONEXISTENT_USER_AUTH_ERROR');

export function isNonexistentUserAuthError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      (err as Record<symbol, unknown>)[NONEXISTENT_USER_AUTH_ERROR] === true
  );
}

interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  role: UserRole;
  premium_active: number;
  coins_balance: number;
  is_active: number;
  terms_accepted?: number;
  news_post_terms_accepted?: number;
  new_year_theme_enabled?: number;
  last_seen_release_id?: string | null;
  acknowledged_release_ids?: string | null;
  can_post_news?: number;
  passive_bonus_require_prev_day_visit?: number;
  created_at: string;
}

function parseAcknowledgedReleaseIds(
  rawJson: string | null | undefined,
  lastSeenReleaseId: string | null | undefined
): string[] {
  const result: string[] = [];
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === 'string') {
            const clean = item.trim();
            if (clean && !result.includes(clean)) {
              result.push(clean);
            }
          }
        }
      }
    } catch {
      // Ignore malformed JSON
    }
  }
  const cleanLast = typeof lastSeenReleaseId === 'string' ? lastSeenReleaseId.trim() : '';
  if (cleanLast && !result.includes(cleanLast)) {
    result.push(cleanLast);
  }
  return result;
}

function validateCredentials(username: string, password: string): { cleanUsername: string } {
  const cleanUsername = username.trim();
  if (cleanUsername.length < 3 || cleanUsername.length > 32) {
    throw new AppError(400, 'Имя пользователя должно содержать от 3 до 32 символов.');
  }
  if (!/^[a-zA-Z0-9а-яА-ЯёЁ._-]+$/.test(cleanUsername)) {
    throw new AppError(400, 'Имя пользователя может содержать только буквы, цифры, точку, дефис и подчёркивание.');
  }
  if (password.length < 6 || password.length > 128) {
    throw new AppError(400, 'Пароль должен содержать не менее 6 символов.');
  }
  return { cleanUsername };
}

function toUserDTO(
  db: AppDatabase,
  row: UserRow,
  dailyBonusClaimedToday?: boolean
): UserDTO {
  let claimedToday = dailyBonusClaimedToday;
  if (claimedToday === undefined) {
    const today = getTodayDateKey();
    const claimed = db
      .prepare(
        `SELECT 1 FROM coin_transactions
         WHERE user_id = ? AND reason = 'daily_bonus' AND granted_date = ?`
      )
      .get(row.id, today);
    claimedToday = Boolean(claimed);
  }

  return {
    id: row.id,
    username: row.username,
    role: row.role,
    premium_active: Boolean(row.premium_active),
    coins_balance: row.coins_balance,
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
    daily_bonus_claimed_today: claimedToday,
    daily_coins_amount: getDailyCoinsAmount(),
    terms_accepted: row.terms_accepted !== 0,
    news_post_terms_accepted: Boolean(row.news_post_terms_accepted),
    new_year_theme_enabled: row.new_year_theme_enabled !== 0,
    last_seen_release_id: row.last_seen_release_id ?? null,
    acknowledged_release_ids: parseAcknowledgedReleaseIds(
      row.acknowledged_release_ids,
      row.last_seen_release_id
    ),
    can_post_news: row.role === 'admin' || Boolean(row.can_post_news),
    passive_bonus_require_prev_day_visit: row.passive_bonus_require_prev_day_visit !== 0,
  };
}

export function createSession(db: AppDatabase, userId: number): string {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES (?, ?, ?)`
  ).run(tokenHash, userId, expiresAt);

  return token;
}

export function deleteSession(db: AppDatabase, token: string): void {
  const tokenHash = hashSessionToken(token);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function purgeExpiredSessions(db: AppDatabase): number {
  const nowIso = new Date().toISOString();
  const res = db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso);
  return Number(res.changes);
}

export function hasAnyAdmin(db: AppDatabase): boolean {
  const row = db
    .prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
    .get() as { id: number } | undefined;
  return Boolean(row);
}

export function isEnvAdminConfigured(): boolean {
  const u = process.env.ADMIN_USERNAME?.trim();
  const p = process.env.ADMIN_PASSWORD;
  return Boolean(u && p && u.length >= 3 && p.length >= 6);
}

/**
 * Synchronizes an admin account from environment variables (ADMIN_USERNAME / ADMIN_PASSWORD)
 * when explicitly configured. Revokes existing admin sessions whenever ADMIN_PASSWORD rotates.
 */
export function syncEnvAdmin(
  db: AppDatabase,
  realtimeHub?: { disconnectUser: (userId: number) => number }
): void {
  if (!isEnvAdminConfigured()) {
    return;
  }
  const username = process.env.ADMIN_USERNAME!.trim();
  const password = process.env.ADMIN_PASSWORD!;

  const tx = db.transaction(() => {
    const existing = db
      .prepare('SELECT id, password_hash FROM users WHERE username = ?')
      .get(username) as { id: number; password_hash: string } | undefined;

    if (existing) {
      const passwordChanged = !verifyPassword(password, existing.password_hash);
      if (passwordChanged) {
        const nextHash = hashPassword(password);
        db.prepare("UPDATE users SET role = 'admin', password_hash = ?, is_active = 1 WHERE id = ?").run(
          nextHash,
          existing.id
        );
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(existing.id);
      } else {
        db.prepare("UPDATE users SET role = 'admin', is_active = 1 WHERE id = ?").run(existing.id);
      }
      return { adminId: existing.id, passwordChanged };
    }

    const passwordHash = hashPassword(password);
    const info = db
      .prepare(
        `INSERT INTO users (username, password_hash, role, coins_balance, is_active)
         VALUES (?, ?, 'admin', 0, 1)`
      )
      .run(username, passwordHash);

    return { adminId: Number(info.lastInsertRowid), passwordChanged: false };
  });

  const { adminId, passwordChanged } = tx.immediate();
  if (passwordChanged) {
    realtimeHub?.disconnectUser(adminId);
  }
  grantDailyBonusIfEligible(db, adminId);
}

/**
 * One-time first-run admin bootstrap when no admin exists and env admin is not configured.
 * Locks itself atomically once any admin exists.
 */
export function bootstrapFirstAdmin(
  db: AppDatabase,
  username: string,
  password: string
): { user: UserDTO; token: string } {
  if (isEnvAdminConfigured()) {
    throw new AppError(403, 'Администратор уже настроен через переменные окружения.');
  }

  const { cleanUsername } = validateCredentials(username, password);
  const passwordHash = hashPassword(password);

  const tx = db.transaction(() => {
    if (hasAnyAdmin(db)) {
      throw new AppError(409, 'Администратор уже создан. Войдите с существующими данными.');
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get(cleanUsername) as { id: number } | undefined;

    if (existing) {
      throw new AppError(409, 'Пользователь с таким именем уже существует.');
    }

    const info = db
      .prepare(
        `INSERT INTO users (username, password_hash, role, coins_balance, is_active)
         VALUES (?, ?, 'admin', 0, 1)`
      )
      .run(cleanUsername, passwordHash);

    return Number(info.lastInsertRowid);
  });

  const userId = tx.immediate();
  const bonus = grantDailyBonusIfEligible(db, userId);

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow;
  const token = createSession(db, userId);
  return { user: toUserDTO(db, row, bonus.claimed_today), token };
}

export function registerUser(
  db: AppDatabase,
  username: string,
  password: string,
  accountRole: 'user' | 'premium' = 'user'
): { user: UserDTO; token: string } {
  const safeRole: 'user' | 'premium' = accountRole === 'premium' ? 'premium' : 'user';
  const { cleanUsername } = validateCredentials(username, password);
  const passwordHash = hashPassword(password);

  const tx = db.transaction(() => {
    const existing = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get(cleanUsername);

    if (existing) {
      throw new AppError(409, 'Пользователь с таким логином уже зарегистрирован.');
    }

    const info = db
      .prepare(
        `INSERT INTO users (username, password_hash, role, premium_active, coins_balance, is_active, terms_accepted, news_post_terms_accepted)
         VALUES (?, ?, ?, 0, 0, 1, 0, 0)`
      )
      .run(cleanUsername, passwordHash, safeRole);

    return Number(info.lastInsertRowid);
  });

  const userId = tx.immediate();
  const bonus = grantDailyBonusIfEligible(db, userId);

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow;
  const token = createSession(db, userId);
  return { user: toUserDTO(db, row, bonus.claimed_today), token };
}

export function loginUser(
  db: AppDatabase,
  username: string,
  password: string
): { user: UserDTO; token: string } {
  const cleanUsername = username.trim();
  if (!cleanUsername || !password) {
    throw new AppError(400, 'Введите логин и пароль.');
  }

  const row = db
    .prepare('SELECT * FROM users WHERE username = ?')
    .get(cleanUsername) as UserRow | undefined;

  if (!row) {
    // Perform dummy scrypt verification so response time matches existing accounts
    verifyPassword(password, DUMMY_PASSWORD_HASH);
    const err = new AppError(401, 'Неверный логин или пароль.');
    (err as unknown as Record<symbol, unknown>)[NONEXISTENT_USER_AUTH_ERROR] = true;
    throw err;
  }

  if (!verifyPassword(password, row.password_hash)) {
    throw new AppError(401, 'Неверный логин или пароль.');
  }

  if (!row.is_active) {
    throw new AppError(403, 'Учётная запись деактивирована.');
  }

  const bonus = grantDailyBonusIfEligible(db, row.id, getTodayDateKey(), row.coins_balance);
  try {
    claimInventoryPassiveBonus(db, row.id);
  } catch {
    // Passive bonus claim failure must not block user login
  }
  const refreshed = db.prepare('SELECT * FROM users WHERE id = ?').get(row.id) as UserRow;
  const token = createSession(db, row.id);

  return { user: toUserDTO(db, refreshed, bonus.claimed_today), token };
}

export interface SessionAuthContext {
  user: UserDTO;
  tokenHash: string;
  expiresAtMs: number;
}

export function getSessionContextByToken(
  db: AppDatabase,
  token: string | undefined
): SessionAuthContext | null {
  if (!token) {
    return null;
  }
  const tokenHash = hashSessionToken(token);
  const nowIso = new Date().toISOString();

  const row = db
    .prepare(
      `SELECT u.*, s.expires_at AS session_expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.is_active = 1`
    )
    .get(tokenHash, nowIso) as (UserRow & { session_expires_at: string }) | undefined;

  if (!row) {
    return null;
  }

  // Ensure active returning users automatically receive their daily coin grant
  const bonus = grantDailyBonusIfEligible(db, row.id, getTodayDateKey(), row.coins_balance);
  let balanceChanged = bonus.granted;
  if (bonus.granted) {
    try {
      const passive = claimInventoryPassiveBonus(db, row.id);
      if (passive.granted) {
        balanceChanged = true;
      }
    } catch {
      // Passive bonus claim failure must not break session validation
    }
  }
  const finalRow = balanceChanged
    ? (db.prepare('SELECT * FROM users WHERE id = ?').get(row.id) as UserRow)
    : row;

  const parsedExpiresAt = Date.parse(row.session_expires_at);
  const expiresAtMs = Number.isFinite(parsedExpiresAt)
    ? parsedExpiresAt
    : Date.now() + SESSION_TTL_MS;

  return {
    user: toUserDTO(db, finalRow, bonus.claimed_today),
    tokenHash,
    expiresAtMs,
  };
}

export function getUserBySessionToken(db: AppDatabase, token: string | undefined): UserDTO | null {
  return getSessionContextByToken(db, token)?.user ?? null;
}

export function acceptUserTerms(db: AppDatabase, userId: number): UserDTO {
  const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(userId) as
    | { id: number }
    | undefined;
  if (!existing) {
    throw new AppError(404, 'Пользователь не найден.');
  }
  db.prepare('UPDATE users SET terms_accepted = 1 WHERE id = ?').run(userId);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow;
  return toUserDTO(db, updated);
}

export function acceptNewsPostTerms(db: AppDatabase, userId: number): UserDTO {
  const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(userId) as
    | { id: number }
    | undefined;
  if (!existing) {
    throw new AppError(404, 'Пользователь не найден.');
  }
  db.prepare('UPDATE users SET news_post_terms_accepted = 1 WHERE id = ?').run(userId);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow;
  return toUserDTO(db, updated);
}

export function updateUserNewYearTheme(
  db: AppDatabase,
  userId: number,
  enabled: unknown
): UserDTO {
  if (typeof enabled !== 'boolean') {
    throw new AppError(400, 'Поле new_year_theme_enabled должно быть логическим значением.');
  }
  const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(userId) as
    | { id: number }
    | undefined;
  if (!existing) {
    throw new AppError(404, 'Пользователь не найден.');
  }
  db.prepare('UPDATE users SET new_year_theme_enabled = ? WHERE id = ?').run(
    enabled ? 1 : 0,
    userId
  );
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow;
  return toUserDTO(db, updated);
}

export function acknowledgeUserRelease(
  db: AppDatabase,
  userId: number,
  releaseId: unknown
): UserDTO {
  if (typeof releaseId !== 'string') {
    throw new AppError(400, 'Некорректный идентификатор релиза.');
  }
  const cleanReleaseId = releaseId.trim();
  if (
    cleanReleaseId.length === 0 ||
    cleanReleaseId.length > 64 ||
    !/^[a-zA-Z0-9._-]+$/.test(cleanReleaseId)
  ) {
    throw new AppError(400, 'Некорректный идентификатор релиза.');
  }
  const existing = db
    .prepare('SELECT id, last_seen_release_id, acknowledged_release_ids FROM users WHERE id = ?')
    .get(userId) as
    | {
        id: number;
        last_seen_release_id: string | null;
        acknowledged_release_ids: string | null;
      }
    | undefined;
  if (!existing) {
    throw new AppError(404, 'Пользователь не найден.');
  }
  const ackList = parseAcknowledgedReleaseIds(
    existing.acknowledged_release_ids,
    existing.last_seen_release_id
  );
  if (!ackList.includes(cleanReleaseId)) {
    ackList.push(cleanReleaseId);
  }
  db.prepare(
    'UPDATE users SET last_seen_release_id = ?, acknowledged_release_ids = ? WHERE id = ?'
  ).run(cleanReleaseId, JSON.stringify(ackList), userId);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow;
  return toUserDTO(db, updated);
}

export function listUsersForAdmin(db: AppDatabase): UserDTO[] {
  const rows = db
    .prepare('SELECT * FROM users ORDER BY id ASC')
    .all() as UserRow[];
  return rows.map((r) => toUserDTO(db, r));
}

export function updateUserStatusForAdmin(
  db: AppDatabase,
  targetUserId: number,
  updates: {
    role?: unknown;
    premium_active?: unknown;
    can_post_news?: unknown;
    passive_bonus_require_prev_day_visit?: unknown;
    is_active?: unknown;
  }
): UserDTO {
  const existing = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(targetUserId) as UserRow | undefined;

  if (!existing) {
    throw new AppError(404, 'Пользователь не найден.');
  }

  let nextRequirePrevDayVisit = existing.passive_bonus_require_prev_day_visit !== 0;
  if (updates.passive_bonus_require_prev_day_visit !== undefined) {
    if (typeof updates.passive_bonus_require_prev_day_visit !== 'boolean') {
      throw new AppError(
        400,
        'Флаг требования захода в предыдущий день должен быть логическим значением.'
      );
    }
    nextRequirePrevDayVisit = updates.passive_bonus_require_prev_day_visit;
  }

  if (existing.role === 'admin') {
    const triesToEditProtectedFields =
      updates.role !== undefined ||
      updates.premium_active !== undefined ||
      updates.can_post_news !== undefined ||
      updates.is_active !== undefined;
    if (triesToEditProtectedFields) {
      throw new AppError(400, 'Нельзя изменить статус учётной записи администратора.');
    }

    db.prepare('UPDATE users SET passive_bonus_require_prev_day_visit = ? WHERE id = ?').run(
      nextRequirePrevDayVisit ? 1 : 0,
      targetUserId
    );

    const updatedAdmin = db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId) as UserRow;
    return toUserDTO(db, updatedAdmin);
  }

  let nextRole: 'user' | 'premium' = existing.role === 'premium' ? 'premium' : 'user';
  if (updates.role !== undefined) {
    if (updates.role !== 'user' && updates.role !== 'premium') {
      throw new AppError(400, 'Допустимы только статусы «Обычный» (user) и «Премиум» (premium).');
    }
    nextRole = updates.role;
  }

  let nextPremiumActive = Boolean(existing.premium_active);
  if (updates.premium_active !== undefined) {
    if (typeof updates.premium_active !== 'boolean') {
      throw new AppError(400, 'Флаг активности премиум-статуса должен быть логическим значением.');
    }
    nextPremiumActive = updates.premium_active;
  } else if (existing.role !== 'premium' && nextRole === 'premium') {
    // Newly promoted premium users start with premium privileges OFF until admin explicitly ticks the checkbox
    nextPremiumActive = false;
  }

  let nextCanPostNews = Boolean(existing.can_post_news);
  if (updates.can_post_news !== undefined) {
    if (typeof updates.can_post_news !== 'boolean') {
      throw new AppError(400, 'Флаг доступа к публикации новостей должен быть логическим значением.');
    }
    nextCanPostNews = updates.can_post_news;
  }

  let nextIsActive = Boolean(existing.is_active);
  if (updates.is_active !== undefined) {
    if (typeof updates.is_active !== 'boolean') {
      throw new AppError(400, 'Флаг активности учётной записи должен быть логическим значением.');
    }
    nextIsActive = updates.is_active;
  }

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE users
       SET role = ?, premium_active = ?, can_post_news = ?, passive_bonus_require_prev_day_visit = ?, is_active = ?
       WHERE id = ?`
    ).run(
      nextRole,
      nextPremiumActive ? 1 : 0,
      nextCanPostNews ? 1 : 0,
      nextRequirePrevDayVisit ? 1 : 0,
      nextIsActive ? 1 : 0,
      targetUserId
    );
    if (!nextIsActive) {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetUserId);
    }
  });
  tx.immediate();

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId) as UserRow;
  return toUserDTO(db, updated);
}

const TEMP_PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function generateTemporaryPassword(length = 12): string {
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += TEMP_PASSWORD_ALPHABET[crypto.randomInt(0, TEMP_PASSWORD_ALPHABET.length)];
  }
  return result;
}

export function resetUserPasswordForAdmin(
  db: AppDatabase,
  targetUserId: number,
  rawNewPassword?: unknown
): { user: UserDTO; temporary_password: string; revoked_sessions: number } {
  const existing = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(targetUserId) as UserRow | undefined;

  if (!existing) {
    throw new AppError(404, 'Пользователь не найден.');
  }

  if (existing.role === 'admin') {
    throw new AppError(400, 'Нельзя сбросить пароль учётной записи администратора.');
  }

  let nextPassword: string;
  if (rawNewPassword === undefined || rawNewPassword === null || rawNewPassword === '') {
    nextPassword = generateTemporaryPassword(12);
  } else {
    if (typeof rawNewPassword !== 'string') {
      throw new AppError(400, 'Новый пароль должен быть строкой.');
    }
    if (rawNewPassword.length < 6 || rawNewPassword.length > 128) {
      throw new AppError(400, 'Пароль должен содержать от 6 до 128 символов.');
    }
    nextPassword = rawNewPassword;
  }

  const passwordHash = hashPassword(nextPassword);

  const tx = db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, targetUserId);
    const deleteResult = db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetUserId);
    return Number(deleteResult.changes);
  });

  const revokedSessions = tx.immediate();
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId) as UserRow;

  return {
    user: toUserDTO(db, updated),
    temporary_password: nextPassword,
    revoked_sessions: revokedSessions,
  };
}
