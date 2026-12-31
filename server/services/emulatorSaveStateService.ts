import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { AppError } from '../core/errors.ts';
import type { AppDatabase } from '../db/database.ts';

export const MAX_TOTAL_SAVE_STATES = 20;
export const MAX_SAVE_STATES_PER_GAME = 2;
export const MAX_SAVE_STATE_RAW_BYTES = 25 * 1024 * 1024; // 25 MiB

const SAFE_GAME_ID_RE = /^[a-zA-Z0-9_-]{1,100}$/;

export interface EmulatorSaveStateMeta {
  id: number;
  gameId: string;
  gameTitle: string;
  platform: string;
  slot: 1 | 2;
  sizeBytes: number;
  updatedAt: string;
}

export interface EmulatorSaveStatesListResponse {
  totalUsed: number;
  maxTotal: number;
  maxPerGame: number;
  states: EmulatorSaveStateMeta[];
}

export interface EmulatorSaveStatePutResponse {
  state: EmulatorSaveStateMeta;
  totalUsed: number;
  maxTotal: number;
  maxPerGame: number;
}

export interface EmulatorSaveStateDeleteResponse {
  ok: true;
  totalUsed: number;
  maxTotal: number;
  maxPerGame: number;
}

interface SaveStateRow {
  id: number;
  user_id: number;
  game_id: string;
  game_title: string;
  platform: string;
  slot: number;
  file_path: string;
  size_bytes: number;
  updated_at: string;
}

export function getDefaultSaveStatesRootDir(): string {
  return path.resolve(process.cwd(), 'data', 'save-states');
}

export function validateSaveStateGameId(rawGameId: unknown): string {
  const value = typeof rawGameId === 'string' ? rawGameId.trim() : '';
  if (!value || !SAFE_GAME_ID_RE.test(value)) {
    throw new AppError(
      400,
      'Некорректный идентификатор игры (разрешены латинские буквы, цифры, «-» и «_», до 100 символов).'
    );
  }
  return value;
}

export function validateSaveStateSlot(rawSlot: unknown): 1 | 2 {
  const str = typeof rawSlot === 'string' ? rawSlot.trim() : String(rawSlot ?? '');
  if (str === '1') return 1;
  if (str === '2') return 2;
  throw new AppError(400, 'Некорректный слот сохранения. Допустимы только слоты 1 и 2.');
}

function sanitizeMetadataText(raw: unknown, fallback: string, maxLen: number): string {
  if (typeof raw !== 'string') return fallback;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  // Strip control characters and collapse whitespace
  const cleaned = decoded
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

function resolveConfinedStatePath(
  rootDir: string,
  userId: number,
  safeGameId: string,
  slot: 1 | 2
): { baseDir: string; userDir: string; absPath: string; relFilePath: string } {
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new AppError(400, 'Некорректный идентификатор пользователя.');
  }
  const baseDir = path.resolve(rootDir);
  const userDir = path.resolve(baseDir, String(userId));
  if (!userDir.startsWith(baseDir + path.sep)) {
    throw new AppError(400, 'Некорректный путь каталога сохранений.');
  }

  const fileName = `${safeGameId}_slot${slot}.state.gz`;
  const absPath = path.resolve(userDir, fileName);
  if (!absPath.startsWith(userDir + path.sep)) {
    throw new AppError(400, 'Некорректный путь файла сохранения.');
  }

  // Relative path stored in SQLite (portable across working dirs)
  const relFilePath = path.posix.join('data', 'save-states', String(userId), fileName);
  return { baseDir, userDir, absPath, relFilePath };
}

function resolveStoredFileSafely(
  rootDir: string,
  userId: number,
  storedFilePath: string,
  safeGameId: string,
  slot: 1 | 2
): string {
  const { userDir, absPath: canonicalAbsPath } = resolveConfinedStatePath(
    rootDir,
    userId,
    safeGameId,
    slot
  );

  // If the stored path matches our canonical filename, resolve strictly inside userDir
  const fileName = path.basename(storedFilePath);
  const candidate = fileName ? path.resolve(userDir, fileName) : canonicalAbsPath;
  if (!candidate.startsWith(userDir + path.sep)) {
    throw new AppError(400, 'Некорректный путь файла сохранения.');
  }
  return candidate;
}

function mapRowToMeta(row: SaveStateRow): EmulatorSaveStateMeta {
  return {
    id: row.id,
    gameId: row.game_id,
    gameTitle: row.game_title,
    platform: row.platform,
    slot: row.slot === 2 ? 2 : 1,
    sizeBytes: row.size_bytes,
    updatedAt: row.updated_at,
  };
}

function countUserSaveStates(db: AppDatabase, userId: number): number {
  const row = db
    .prepare('SELECT COUNT(*) AS cnt FROM emulator_save_states WHERE user_id = ?')
    .get(userId) as { cnt: number };
  return Number(row?.cnt ?? 0);
}

/**
 * Lists all cloud save state slots for a user (optionally filtered by `gameId`),
 * while always returning `totalUsed` across ALL games for the 20-slot quota.
 */
export function listUserSaveStates(
  db: AppDatabase,
  userId: number,
  gameIdFilter?: string
): EmulatorSaveStatesListResponse {
  const totalUsed = countUserSaveStates(db, userId);

  let rows: SaveStateRow[];
  if (gameIdFilter !== undefined && gameIdFilter.trim().length > 0) {
    const safeGameId = validateSaveStateGameId(gameIdFilter);
    rows = db
      .prepare(
        `SELECT id, user_id, game_id, game_title, platform, slot, file_path, size_bytes, updated_at
         FROM emulator_save_states
         WHERE user_id = ? AND game_id = ?
         ORDER BY slot ASC`
      )
      .all(userId, safeGameId) as SaveStateRow[];
  } else {
    rows = db
      .prepare(
        `SELECT id, user_id, game_id, game_title, platform, slot, file_path, size_bytes, updated_at
         FROM emulator_save_states
         WHERE user_id = ?
         ORDER BY updated_at DESC, game_title ASC, slot ASC`
      )
      .all(userId) as SaveStateRow[];
  }

  return {
    totalUsed,
    maxTotal: MAX_TOTAL_SAVE_STATES,
    maxPerGame: MAX_SAVE_STATES_PER_GAME,
    states: rows.map(mapRowToMeta),
  };
}

/**
 * Saves (or overwrites) a gzip-compressed binary emulator save state on disk and upserts
 * its metadata atomically inside a `better-sqlite3` immediate transaction.
 */
export function saveUserSaveState(
  db: AppDatabase,
  params: {
    userId: number;
    gameId: string;
    slot: unknown;
    gameTitle?: string;
    platform?: string;
    rawBuffer: Buffer;
    saveStatesRootDir?: string;
  }
): EmulatorSaveStatePutResponse {
  const safeGameId = validateSaveStateGameId(params.gameId);
  const slot = validateSaveStateSlot(params.slot);

  if (!Buffer.isBuffer(params.rawBuffer) || params.rawBuffer.byteLength === 0) {
    throw new AppError(400, 'Файл состояния эмулятора пуст.');
  }
  if (params.rawBuffer.byteLength > MAX_SAVE_STATE_RAW_BYTES) {
    throw new AppError(413, 'Размер сохранения превышает допустимый лимит 25 МБ.');
  }

  const safeTitle = sanitizeMetadataText(params.gameTitle, safeGameId, 160);
  const safePlatform = sanitizeMetadataText(params.platform, 'Retro', 64);
  const rootDir = params.saveStatesRootDir ?? getDefaultSaveStatesRootDir();
  const { userDir, absPath, relFilePath } = resolveConfinedStatePath(
    rootDir,
    params.userId,
    safeGameId,
    slot
  );

  // Compress outside the SQLite write lock to minimize lock duration
  const gzipped = zlib.gzipSync(params.rawBuffer, { level: zlib.constants.Z_DEFAULT_COMPRESSION });
  const compressedSize = gzipped.byteLength;
  const nowIso = new Date().toISOString();

  const runSaveTx = db.transaction(() => {
    const existing = db
      .prepare(
        `SELECT id FROM emulator_save_states
         WHERE user_id = ? AND game_id = ? AND slot = ?`
      )
      .get(params.userId, safeGameId, slot) as { id: number } | undefined;

    if (!existing) {
      const currentTotal = countUserSaveStates(db, params.userId);
      if (currentTotal >= MAX_TOTAL_SAVE_STATES) {
        throw new AppError(
          409,
          'Достигнут лимит 20 облачных сохранений. Удалите один из старых слотов.'
        );
      }
    }

    // Atomic file write via temp file in same directory + rename
    fs.mkdirSync(userDir, { recursive: true });
    const tmpName = `.${path.basename(absPath)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    const tmpPath = path.resolve(userDir, tmpName);
    if (!tmpPath.startsWith(userDir + path.sep)) {
      throw new AppError(400, 'Некорректный временный путь сохранения.');
    }

    try {
      fs.writeFileSync(tmpPath, gzipped, { mode: 0o600 });
      fs.renameSync(tmpPath, absPath);
    } catch (ioErr) {
      try {
        if (fs.existsSync(tmpPath)) {
          fs.unlinkSync(tmpPath);
        }
      } catch {
        // Ignore cleanup failure
      }
      throw ioErr;
    }

    db.prepare(
      `INSERT INTO emulator_save_states (
         user_id, game_id, game_title, platform, slot, file_path, size_bytes, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, game_id, slot) DO UPDATE SET
         game_title = excluded.game_title,
         platform = excluded.platform,
         file_path = excluded.file_path,
         size_bytes = excluded.size_bytes,
         updated_at = excluded.updated_at`
    ).run(
      params.userId,
      safeGameId,
      safeTitle,
      safePlatform,
      slot,
      relFilePath,
      compressedSize,
      nowIso
    );

    const savedRow = db
      .prepare(
        `SELECT id, user_id, game_id, game_title, platform, slot, file_path, size_bytes, updated_at
         FROM emulator_save_states
         WHERE user_id = ? AND game_id = ? AND slot = ?`
      )
      .get(params.userId, safeGameId, slot) as SaveStateRow;

    const totalUsed = countUserSaveStates(db, params.userId);
    return {
      state: mapRowToMeta(savedRow),
      totalUsed,
      maxTotal: MAX_TOTAL_SAVE_STATES,
      maxPerGame: MAX_SAVE_STATES_PER_GAME,
    };
  });

  return runSaveTx.immediate();
}

/**
 * Loads and decompresses a user's cloud save state from disk (strictly scoped by `userId`).
 */
export function loadUserSaveState(
  db: AppDatabase,
  params: {
    userId: number;
    gameId: string;
    slot: unknown;
    saveStatesRootDir?: string;
  }
): { buffer: Buffer; meta: EmulatorSaveStateMeta } {
  const safeGameId = validateSaveStateGameId(params.gameId);
  const slot = validateSaveStateSlot(params.slot);
  const rootDir = params.saveStatesRootDir ?? getDefaultSaveStatesRootDir();

  const row = db
    .prepare(
      `SELECT id, user_id, game_id, game_title, platform, slot, file_path, size_bytes, updated_at
       FROM emulator_save_states
       WHERE user_id = ? AND game_id = ? AND slot = ?`
    )
    .get(params.userId, safeGameId, slot) as SaveStateRow | undefined;

  if (!row || row.user_id !== params.userId) {
    throw new AppError(404, 'Облачное сохранение в этом слоте не найдено.');
  }

  const absPath = resolveStoredFileSafely(rootDir, params.userId, row.file_path, safeGameId, slot);
  if (!fs.existsSync(absPath)) {
    throw new AppError(404, 'Файл облачного сохранения не найден на сервере.');
  }

  const compressed = fs.readFileSync(absPath);
  let decompressed: Buffer;
  try {
    decompressed = zlib.gunzipSync(compressed, { maxOutputLength: MAX_SAVE_STATE_RAW_BYTES });
  } catch {
    throw new AppError(500, 'Не удалось распаковать файл облачного сохранения.');
  }

  return {
    buffer: decompressed,
    meta: mapRowToMeta(row),
  };
}

/**
 * Deletes a user's cloud save state from SQLite and removes its `.state.gz` file from disk.
 */
export function deleteUserSaveState(
  db: AppDatabase,
  params: {
    userId: number;
    gameId: string;
    slot: unknown;
    saveStatesRootDir?: string;
  }
): EmulatorSaveStateDeleteResponse {
  const safeGameId = validateSaveStateGameId(params.gameId);
  const slot = validateSaveStateSlot(params.slot);
  const rootDir = params.saveStatesRootDir ?? getDefaultSaveStatesRootDir();

  const deleteTx = db.transaction(() => {
    const row = db
      .prepare(
        `SELECT id, user_id, game_id, game_title, platform, slot, file_path, size_bytes, updated_at
         FROM emulator_save_states
         WHERE user_id = ? AND game_id = ? AND slot = ?`
      )
      .get(params.userId, safeGameId, slot) as SaveStateRow | undefined;

    if (!row || row.user_id !== params.userId) {
      throw new AppError(404, 'Облачное сохранение в этом слоте не найдено.');
    }

    db.prepare(
      `DELETE FROM emulator_save_states
       WHERE user_id = ? AND game_id = ? AND slot = ?`
    ).run(params.userId, safeGameId, slot);

    const absPath = resolveStoredFileSafely(rootDir, params.userId, row.file_path, safeGameId, slot);
    try {
      if (fs.existsSync(absPath)) {
        fs.unlinkSync(absPath);
      }
    } catch {
      // Do not fail SQL deletion if the file was already removed externally
    }

    const totalUsed = countUserSaveStates(db, params.userId);
    return {
      ok: true as const,
      totalUsed,
      maxTotal: MAX_TOTAL_SAVE_STATES,
      maxPerGame: MAX_SAVE_STATES_PER_GAME,
    };
  });

  return deleteTx.immediate();
}
