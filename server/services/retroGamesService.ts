import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import sharp from 'sharp';
import type { Readable } from 'stream';
import type { AppDatabase } from '../db/database.ts';
import { AppError } from '../core/errors.ts';
import {
  PLATFORM_META_BY_NAME,
  deriveDeterministicGameId,
  isDiscCore,
  isSafeRelativeAssetPath,
  isValidEmulatorCore,
  validateGameRomPath,
  type EmulatorCore,
  type RetroPlatform,
} from '../../src/features/retro/emulatorConfig.ts';
import { RETRO_GAMES } from '../../src/features/retro/games.ts';
import type {
  RetroCoverUploadResponseDTO,
  RetroGameDTO,
  RetroRomUploadResponseDTO,
} from '../../src/types/index.ts';

const MAX_CARTRIDGE_ROM_BYTES = 128 * 1024 * 1024; // 128 MB (covers large Neo Geo ROM sets too)
const MAX_DISC_CHD_BYTES = 700 * 1024 * 1024; // 700 MB
const MAX_COVER_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const RAW_ROM_EXTENSIONS_BY_CORE: Record<
  Exclude<EmulatorCore, 'psx' | 'segaSaturn'>,
  ReadonlySet<string>
> = {
  nes: new Set(['.nes', '.unf', '.unif', '.fds']),
  snes: new Set(['.sfc', '.smc', '.fig', '.swc']),
  segaMD: new Set(['.md', '.gen', '.smd', '.bin', '.sg']),
  gb: new Set(['.gb', '.gbc']),
  gba: new Set(['.gba']),
  n64: new Set(['.z64', '.n64', '.v64']),
  fbneo: new Set([]), // Neo Geo requires exact FBNeo ROM set .zip (never auto-zipped raw files)
};

const VALID_PLATFORMS = new Set<string>(Object.keys(PLATFORM_META_BY_NAME));

interface RetroGameRow {
  id: string;
  title: string;
  platform: RetroPlatform;
  core: EmulatorCore;
  rom_path: string;
  cover_url: string | null;
  bios_path: string | null;
  size_mb: number | null;
  release_year: number | null;
  description: string | null;
  is_uploaded_rom: number;
  created_by_user_id: number | null;
  created_at: string;
  updated_at: string;
}

export function getPublicRomsRootDir(baseDir?: string): string {
  return path.resolve(baseDir ?? path.resolve(process.cwd(), 'public', 'roms'));
}

export function getUploadedRomsDir(baseDir?: string): string {
  return path.resolve(getPublicRomsRootDir(baseDir), 'uploads');
}

function resolveConfinedFilePath(baseDir: string, relativePath: string): string | null {
  const normalizedBase = path.resolve(baseDir);
  const cleaned = relativePath.replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('..') || cleaned.includes('\\')) return null;
  const resolved = path.resolve(normalizedBase, cleaned);
  if (!resolved.startsWith(normalizedBase + path.sep)) return null;
  return resolved;
}

export function checkRomFileExistsOnDisk(romPath: string, romsRootDir?: string): boolean {
  if (!isSafeRelativeAssetPath(romPath) || !romPath.startsWith('/roms/')) {
    return false;
  }
  const relInsideRoms = romPath.slice('/roms/'.length);
  const resolved = resolveConfinedFilePath(getPublicRomsRootDir(romsRootDir), relInsideRoms);
  if (!resolved) return false;
  try {
    const stat = fs.statSync(resolved);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}

function buildSafeSlug(input: string, fallback: string): string {
  const ascii = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return ascii || fallback;
}

export function suggestTitleFromRomFilename(filename: string): string {
  const base = path.basename(filename).replace(/\.[^.]+$/, '');
  const cleaned = base
    .replace(/\s*\([^)]*\)/g, ' ')
    .replace(/\s*\[[^\]]*\]/g, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 120) || base.slice(0, 120) || 'Новая ретро-игра';
}

// Standard IEEE 802.3 CRC-32 table for pure-Node ZIP creation
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function computeCrc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Packs a single raw cartridge ROM buffer into a standard PKZIP (DEFLATE) archive
 * using Node's built-in zlib so EmulatorJS can unpack and run it natively.
 */
export function buildSingleFileZipBuffer(entryName: string, rawData: Buffer): Buffer {
  const safeEntryName = path.basename(entryName).replace(/[\u0000-\u001F\u007F/\\]/g, '_') || 'game.rom';
  const nameBuf = Buffer.from(safeEntryName, 'utf8');
  const crc = computeCrc32(rawData);
  const compressed = zlib.deflateRawSync(rawData, { level: 6 });

  // Local file header (30 bytes + filename)
  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(0x04034b50, 0); // local file header signature
  localHeader.writeUInt16LE(20, 4); // version needed to extract (2.0)
  localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
  localHeader.writeUInt16LE(8, 8); // compression method: DEFLATE
  localHeader.writeUInt16LE(0, 10); // mod time
  localHeader.writeUInt16LE(0x5421, 12); // mod date
  localHeader.writeUInt32LE(crc, 14);
  localHeader.writeUInt32LE(compressed.length, 18);
  localHeader.writeUInt32LE(rawData.length, 22);
  localHeader.writeUInt16LE(nameBuf.length, 26);
  localHeader.writeUInt16LE(0, 28); // extra field length

  const centralDirOffset = localHeader.length + nameBuf.length + compressed.length;

  // Central directory file header (46 bytes + filename)
  const centralHeader = Buffer.alloc(46);
  centralHeader.writeUInt32LE(0x02014b50, 0); // central file header signature
  centralHeader.writeUInt16LE(20, 4); // version made by
  centralHeader.writeUInt16LE(20, 6); // version needed
  centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
  centralHeader.writeUInt16LE(8, 10); // compression method: DEFLATE
  centralHeader.writeUInt16LE(0, 12);
  centralHeader.writeUInt16LE(0x5421, 14);
  centralHeader.writeUInt32LE(crc, 16);
  centralHeader.writeUInt32LE(compressed.length, 20);
  centralHeader.writeUInt32LE(rawData.length, 24);
  centralHeader.writeUInt16LE(nameBuf.length, 28);
  centralHeader.writeUInt16LE(0, 30); // extra length
  centralHeader.writeUInt16LE(0, 32); // comment length
  centralHeader.writeUInt16LE(0, 34); // disk number start
  centralHeader.writeUInt16LE(0, 36); // internal attrs
  centralHeader.writeUInt32LE(0, 38); // external attrs
  centralHeader.writeUInt32LE(0, 42); // relative offset of local header

  const centralDirSize = centralHeader.length + nameBuf.length;

  // End of central directory record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(1, 8); // entries on this disk
  eocd.writeUInt16LE(1, 10); // total entries
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(centralDirOffset, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([localHeader, nameBuf, compressed, centralHeader, nameBuf, eocd]);
}

const BUILTIN_BY_ID = new Map(RETRO_GAMES.map((entry) => [entry.id, entry]));

function mapRowToDto(row: RetroGameRow, romsRootDir?: string): RetroGameDTO {
  const builtinMatch = BUILTIN_BY_ID.get(row.id);
  return {
    id: row.id,
    gameId: builtinMatch?.gameId ?? deriveDeterministicGameId(row.id),
    title: row.title,
    platform: row.platform,
    core: row.core,
    romPath: row.rom_path,
    maxPlayers: builtinMatch?.maxPlayers ?? 1,
    netplaySupported: builtinMatch?.netplaySupported ?? false,
    cover: row.cover_url ?? undefined,
    biosPath: row.bios_path ?? undefined,
    sizeMB: typeof row.size_mb === 'number' ? row.size_mb : undefined,
    year: typeof row.release_year === 'number' ? row.release_year : undefined,
    description: row.description ?? undefined,
    source: 'admin',
    file_exists: checkRomFileExistsOnDisk(row.rom_path, romsRootDir),
    created_at: row.created_at,
  };
}

export function listRetroGames(
  db: AppDatabase,
  romsRootDir?: string,
  includeMissingBuiltins: boolean = process.env.NODE_ENV !== 'production'
): RetroGameDTO[] {
  const rows = db
    .prepare(
      `SELECT id, title, platform, core, rom_path, cover_url, bios_path, size_mb, release_year, description, is_uploaded_rom, created_by_user_id, created_at, updated_at
       FROM retro_games
       ORDER BY datetime(created_at) DESC, id DESC`
    )
    .all() as RetroGameRow[];

  const adminGames = rows.map((row) => mapRowToDto(row, romsRootDir));
  const seenIds = new Set(adminGames.map((g) => g.id));

  const builtinGames: RetroGameDTO[] = [];
  for (const entry of RETRO_GAMES) {
    if (seenIds.has(entry.id)) continue;
    const fileExists = checkRomFileExistsOnDisk(entry.romPath, romsRootDir);
    if (!includeMissingBuiltins && !fileExists) {
      continue;
    }
    builtinGames.push({
      id: entry.id,
      gameId: entry.gameId,
      title: entry.title,
      platform: entry.platform,
      core: entry.core,
      romPath: entry.romPath,
      maxPlayers: entry.maxPlayers,
      netplaySupported: entry.netplaySupported,
      romSet: entry.romSet,
      coverName: entry.coverName,
      cover: entry.cover,
      biosPath: entry.biosPath,
      gameParentUrl: entry.gameParentUrl,
      sizeMB: entry.sizeMB,
      year: entry.year,
      description: entry.description,
      source: 'builtin',
      file_exists: fileExists,
    });
  }

  return [...adminGames, ...builtinGames];
}

function assertValidPlatformAndCore(
  rawPlatform: unknown,
  rawCore: unknown
): { platform: RetroPlatform; core: EmulatorCore } {
  const platformStr = String(rawPlatform ?? '').trim();
  if (!VALID_PLATFORMS.has(platformStr)) {
    throw new AppError(400, 'Неизвестная платформа консоли.');
  }
  const platform = platformStr as RetroPlatform;
  const meta = PLATFORM_META_BY_NAME[platform];
  const coreStr = rawCore !== undefined && rawCore !== null && String(rawCore).trim()
    ? String(rawCore).trim()
    : meta.core;
  if (!isValidEmulatorCore(coreStr) || coreStr !== meta.core) {
    throw new AppError(
      400,
      `Для платформы «${platform}» должно использоваться ядро «${meta.core}».`
    );
  }
  return { platform, core: meta.core };
}

function assertValidOptionalCoverUrl(rawCover: unknown): string | null {
  if (rawCover === undefined || rawCover === null || String(rawCover).trim() === '') {
    return null;
  }
  const cover = String(rawCover).trim();
  if (cover.length > 300) {
    throw new AppError(400, 'Слишком длинный путь к обложке.');
  }
  if (!isSafeRelativeAssetPath(cover)) {
    throw new AppError(400, 'Обложка должна быть локальным относительным путём (начинаться с «/»).');
  }
  return cover;
}

function assertValidOptionalBiosPath(rawBios: unknown): string | null {
  if (rawBios === undefined || rawBios === null || String(rawBios).trim() === '') {
    return null;
  }
  const bios = String(rawBios).trim();
  if (bios.length > 260) {
    throw new AppError(400, 'Слишком длинный путь к BIOS.');
  }
  if (!isSafeRelativeAssetPath(bios) || (!bios.startsWith('/bios/') && !bios.startsWith('/roms/'))) {
    throw new AppError(400, 'Путь к BIOS должен указывать на файл внутри /bios/ или /roms/.');
  }
  return bios;
}

function parseOptionalYear(rawYear: unknown): number | null {
  if (rawYear === undefined || rawYear === null || String(rawYear).trim() === '') {
    return null;
  }
  const year = Number(rawYear);
  if (!Number.isInteger(year) || year < 1970 || year > 2100) {
    throw new AppError(400, 'Год релиза должен быть целым числом от 1970 до 2100.');
  }
  return year;
}

function parseOptionalSizeMb(rawSize: unknown): number | null {
  if (rawSize === undefined || rawSize === null || String(rawSize).trim() === '') {
    return null;
  }
  const num = Number(rawSize);
  if (!Number.isFinite(num) || num < 0 || num > 4096) {
    throw new AppError(400, 'Некорректный размер файла в мегабайтах.');
  }
  return Math.round(num * 100) / 100;
}

function resolveDiskFileSizeMb(romPath: string, romsRootDir?: string): number | null {
  if (!isSafeRelativeAssetPath(romPath) || !romPath.startsWith('/roms/')) return null;
  const rel = romPath.slice('/roms/'.length);
  const resolved = resolveConfinedFilePath(getPublicRomsRootDir(romsRootDir), rel);
  if (!resolved) return null;
  try {
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) return null;
    return Math.max(0.01, Math.round((stat.size / (1024 * 1024)) * 100) / 100);
  } catch {
    return null;
  }
}

export function createRetroGame(
  db: AppDatabase,
  adminUserId: number,
  input: {
    title?: unknown;
    platform?: unknown;
    core?: unknown;
    romPath?: unknown;
    cover?: unknown;
    biosPath?: unknown;
    sizeMB?: unknown;
    year?: unknown;
    description?: unknown;
  },
  romsRootDir?: string
): RetroGameDTO {
  const title = String(input.title ?? '').trim();
  if (title.length < 1 || title.length > 140) {
    throw new AppError(400, 'Название игры должно содержать от 1 до 140 символов.');
  }

  const { platform, core } = assertValidPlatformAndCore(input.platform, input.core);

  const romPath = String(input.romPath ?? '').trim();
  if (!romPath.startsWith('/roms/')) {
    throw new AppError(400, 'Путь к ROM-файлу должен начинаться с «/roms/».');
  }
  const romValidation = validateGameRomPath(core, romPath);
  if (!romValidation.ok) {
    throw new AppError(400, romValidation.reason);
  }

  const coverUrl = assertValidOptionalCoverUrl(input.cover);
  const biosPath = assertValidOptionalBiosPath(input.biosPath);
  const year = parseOptionalYear(input.year);
  const explicitSizeMb = parseOptionalSizeMb(input.sizeMB);
  const computedSizeMb = explicitSizeMb ?? resolveDiskFileSizeMb(romPath, romsRootDir);

  const descriptionRaw = input.description !== undefined && input.description !== null
    ? String(input.description).trim()
    : '';
  if (descriptionRaw.length > 600) {
    throw new AppError(400, 'Описание не должно превышать 600 символов.');
  }
  const description = descriptionRaw || null;

  const isUploadedRom = romPath.startsWith('/roms/uploads/') ? 1 : 0;
  const slug = buildSafeSlug(title, core.toLowerCase());
  const id = `${core.toLowerCase()}-${slug}-${crypto.randomBytes(4).toString('hex')}`;

  db.prepare(
    `INSERT INTO retro_games (
       id, title, platform, core, rom_path, cover_url, bios_path, size_mb, release_year, description, is_uploaded_rom, created_by_user_id, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
  ).run(
    id,
    title,
    platform,
    core,
    romPath,
    coverUrl,
    biosPath,
    computedSizeMb,
    year,
    description,
    isUploadedRom,
    adminUserId
  );

  const created = db
    .prepare(
      `SELECT id, title, platform, core, rom_path, cover_url, bios_path, size_mb, release_year, description, is_uploaded_rom, created_by_user_id, created_at, updated_at
       FROM retro_games WHERE id = ?`
    )
    .get(id) as RetroGameRow;

  return mapRowToDto(created, romsRootDir);
}

export function updateRetroGame(
  db: AppDatabase,
  gameId: string,
  input: {
    title?: unknown;
    platform?: unknown;
    core?: unknown;
    cover?: unknown;
    biosPath?: unknown;
    year?: unknown;
    description?: unknown;
  },
  romsRootDir?: string
): RetroGameDTO {
  const existing = db
    .prepare(
      `SELECT id, title, platform, core, rom_path, cover_url, bios_path, size_mb, release_year, description, is_uploaded_rom, created_by_user_id, created_at, updated_at
       FROM retro_games WHERE id = ?`
    )
    .get(gameId) as RetroGameRow | undefined;

  if (!existing) {
    throw new AppError(404, 'Игра не найдена в базе админки (встроенные записи из games.ts не редактируются здесь).');
  }

  const nextTitle =
    input.title !== undefined ? String(input.title).trim() : existing.title;
  if (nextTitle.length < 1 || nextTitle.length > 140) {
    throw new AppError(400, 'Название игры должно содержать от 1 до 140 символов.');
  }

  const { platform: nextPlatform, core: nextCore } =
    input.platform !== undefined || input.core !== undefined
      ? assertValidPlatformAndCore(input.platform ?? existing.platform, input.core)
      : { platform: existing.platform, core: existing.core };

  const romValidation = validateGameRomPath(nextCore, existing.rom_path);
  if (!romValidation.ok) {
    throw new AppError(400, romValidation.reason);
  }

  const nextCover =
    input.cover !== undefined ? assertValidOptionalCoverUrl(input.cover) : existing.cover_url;
  const nextBios =
    input.biosPath !== undefined ? assertValidOptionalBiosPath(input.biosPath) : existing.bios_path;
  const nextYear =
    input.year !== undefined ? parseOptionalYear(input.year) : existing.release_year;

  let nextDescription = existing.description;
  if (input.description !== undefined) {
    const trimmed = input.description === null ? '' : String(input.description).trim();
    if (trimmed.length > 600) {
      throw new AppError(400, 'Описание не должно превышать 600 символов.');
    }
    nextDescription = trimmed || null;
  }

  db.prepare(
    `UPDATE retro_games
     SET title = ?, platform = ?, core = ?, cover_url = ?, bios_path = ?, release_year = ?, description = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    nextTitle,
    nextPlatform,
    nextCore,
    nextCover,
    nextBios,
    nextYear,
    nextDescription,
    gameId
  );

  const updated = db
    .prepare(
      `SELECT id, title, platform, core, rom_path, cover_url, bios_path, size_mb, release_year, description, is_uploaded_rom, created_by_user_id, created_at, updated_at
       FROM retro_games WHERE id = ?`
    )
    .get(gameId) as RetroGameRow;

  return mapRowToDto(updated, romsRootDir);
}

export function deleteRetroGame(
  db: AppDatabase,
  gameId: string,
  romsRootDir?: string
): { ok: true; deleted_id: string; deleted_file: boolean } {
  const existing = db
    .prepare(
      `SELECT id, rom_path, cover_url, is_uploaded_rom FROM retro_games WHERE id = ?`
    )
    .get(gameId) as
    | { id: string; rom_path: string; cover_url: string | null; is_uploaded_rom: number }
    | undefined;

  if (!existing) {
    throw new AppError(404, 'Игра не найдена среди загруженных через админку.');
  }

  db.prepare('DELETE FROM retro_games WHERE id = ?').run(gameId);

  // Clean up orphan uploaded cover image if stored in retro_cover_images
  if (existing.cover_url && existing.cover_url.startsWith('/api/v1/retro/covers/')) {
    const coverId = existing.cover_url.slice('/api/v1/retro/covers/'.length);
    const stillUsed = db
      .prepare('SELECT 1 FROM retro_games WHERE cover_url = ? LIMIT 1')
      .get(existing.cover_url);
    if (!stillUsed && /^[a-f0-9-]{8,64}$/i.test(coverId)) {
      db.prepare('DELETE FROM retro_cover_images WHERE id = ?').run(coverId);
    }
  }

  // Safely delete uploaded ROM file ONLY if strictly inside public/roms/uploads/ and unreferenced
  let deletedFile = false;
  if (existing.is_uploaded_rom === 1 && existing.rom_path.startsWith('/roms/uploads/')) {
    const stillReferenced = db
      .prepare('SELECT 1 FROM retro_games WHERE rom_path = ? LIMIT 1')
      .get(existing.rom_path);
    if (!stillReferenced) {
      const uploadsDir = getUploadedRomsDir(romsRootDir);
      const relInsideUploads = existing.rom_path.slice('/roms/uploads/'.length);
      const targetFile = resolveConfinedFilePath(uploadsDir, relInsideUploads);
      if (targetFile) {
        try {
          if (fs.existsSync(targetFile)) {
            fs.unlinkSync(targetFile);
            deletedFile = true;
          }
        } catch {
          // Non-fatal filesystem cleanup failure
        }
      }
    }
  }

  return { ok: true, deleted_id: gameId, deleted_file: deletedFile };
}

/**
 * Streams an uploaded ROM file from an Express request safely to disk with strict
 * per-core extension, size, and magic-byte validation. Automatically wraps raw
 * cartridge ROMs (.nes, .sfc, .md, .gb, .gba, etc.) into a valid .zip archive.
 */
export async function saveUploadedRetroRomStream(
  stream: Readable,
  options: {
    core: string;
    originalFilename: string;
    declaredContentLength?: number;
    romsRootDir?: string;
  }
): Promise<RetroRomUploadResponseDTO> {
  const coreRaw = String(options.core ?? '').trim();
  if (!isValidEmulatorCore(coreRaw)) {
    throw new AppError(400, 'Неизвестное ядро консоли. Выберите платформу из списка.');
  }
  const core: EmulatorCore = coreRaw;

  const originalBaseName = path.basename(String(options.originalFilename ?? '').trim() || 'rom');
  const ext = path.extname(originalBaseName).toLowerCase();

  let autoZipNeeded = false;
  if (isDiscCore(core)) {
    if (ext !== '.chd') {
      throw new AppError(
        400,
        core === 'segaSaturn'
          ? 'Для Sega Saturn загружайте CD-образы формата .chd (архивы .zip не допускаются).'
          : 'Для PlayStation 1 (PS1) поддерживаются только CD-образы формата .chd (архивы .zip не допускаются).'
      );
    }
  } else if (ext === '.zip') {
    autoZipNeeded = false;
  } else if (RAW_ROM_EXTENSIONS_BY_CORE[core].has(ext)) {
    autoZipNeeded = true;
  } else if (core === 'fbneo') {
    throw new AppError(
      400,
      'Для Neo Geo (FBNeo) поддерживаются только готовые ROM-наборы .zip с точным именем набора (например, mslug.zip).'
    );
  } else {
    const allowedRaw = Array.from(RAW_ROM_EXTENSIONS_BY_CORE[core]).join(', ');
    throw new AppError(
      400,
      `Неподдерживаемый формат файла «${ext || 'без расширения'}». Для этой консоли загрузите .zip или ROM (${allowedRaw}).`
    );
  }

  const maxBytes = isDiscCore(core) ? MAX_DISC_CHD_BYTES : MAX_CARTRIDGE_ROM_BYTES;
  if (
    typeof options.declaredContentLength === 'number' &&
    Number.isFinite(options.declaredContentLength) &&
    options.declaredContentLength > maxBytes
  ) {
    throw new AppError(
      413,
      `Файл превышает допустимый размер (${Math.round(maxBytes / (1024 * 1024))} МБ).`
    );
  }

  const uploadsDir = getUploadedRomsDir(options.romsRootDir);
  const tmpDir = path.resolve(uploadsDir, '.tmp');
  const coreFolder =
    core === 'segaMD' ? 'sega-md' : core === 'segaSaturn' ? 'saturn' : core === 'fbneo' ? 'neogeo' : core;
  const targetDir = path.resolve(uploadsDir, coreFolder);

  if (!tmpDir.startsWith(uploadsDir + path.sep) || !targetDir.startsWith(uploadsDir + path.sep)) {
    throw new AppError(500, 'Ошибка конфигурации каталога ROM.');
  }

  fs.mkdirSync(tmpDir, { recursive: true });
  fs.mkdirSync(targetDir, { recursive: true });

  const tmpPath = path.resolve(tmpDir, `upload-${crypto.randomBytes(12).toString('hex')}.part`);
  let totalBytes = 0;

  try {
    await new Promise<void>((resolve, reject) => {
      const writeStream = fs.createWriteStream(tmpPath, { flags: 'wx' });
      let failed = false;

      const fail = (err: Error) => {
        if (failed) return;
        failed = true;
        stream.destroy();
        writeStream.destroy();
        reject(err);
      };

      stream.on('data', (chunk: Buffer) => {
        totalBytes += chunk.length;
        if (totalBytes > maxBytes) {
          fail(
            new AppError(
              413,
              `Файл превышает допустимый размер (${Math.round(maxBytes / (1024 * 1024))} МБ).`
            )
          );
        }
      });

      stream.on('error', () => fail(new AppError(400, 'Передача файла была прервана.')));
      writeStream.on('error', () => fail(new AppError(500, 'Не удалось сохранить файл на сервере.')));
      writeStream.on('finish', () => {
        if (!failed) resolve();
      });

      stream.pipe(writeStream);
    });

    if (totalBytes < 16) {
      throw new AppError(400, 'Загруженный файл пуст или слишком мал для ROM-образа.');
    }

    // Read magic header bytes from temp file
    const headerBuf = Buffer.alloc(16);
    const fd = fs.openSync(tmpPath, 'r');
    try {
      fs.readSync(fd, headerBuf, 0, 16, 0);
    } finally {
      fs.closeSync(fd);
    }

    if (isDiscCore(core)) {
      const chdMagic = headerBuf.subarray(0, 8).toString('ascii');
      if (chdMagic !== 'MComprHD') {
        throw new AppError(
          400,
          'Файл не похож на корректный CD-образ CHD (отсутствует заголовок MComprHD).'
        );
      }
    } else if (!autoZipNeeded) {
      // Must be a real ZIP archive ('PK')
      if (headerBuf[0] !== 0x50 || headerBuf[1] !== 0x4b) {
        throw new AppError(
          400,
          'Файл с расширением .zip не является корректным ZIP-архивом.'
        );
      }
    }

    const rawStem = path.basename(originalBaseName, ext);
    const baseSlug = buildSafeSlug(rawStem, coreFolder);
    const finalExt = isDiscCore(core) ? '.chd' : '.zip';
    // FBNeo strictly matches ROM set filename (e.g. mslug.zip), so preserve exact alphanumeric stem without random suffix
    const finalFileName =
      core === 'fbneo'
        ? `${rawStem.toLowerCase().replace(/[^a-z0-9_-]/g, '') || baseSlug}${finalExt}`
        : `${baseSlug}-${crypto.randomBytes(4).toString('hex')}${finalExt}`;
    const finalPath = resolveConfinedFilePath(targetDir, finalFileName);
    if (!finalPath) {
      throw new AppError(500, 'Не удалось сформировать безопасный путь для ROM-файла.');
    }

    let finalSizeBytes = totalBytes;
    if (autoZipNeeded) {
      const rawRomBuffer = fs.readFileSync(tmpPath);
      const zipBuffer = buildSingleFileZipBuffer(originalBaseName, rawRomBuffer);
      fs.writeFileSync(finalPath, zipBuffer);
      finalSizeBytes = zipBuffer.length;
      fs.unlinkSync(tmpPath);
    } else {
      fs.renameSync(tmpPath, finalPath);
    }

    const sizeMb = Math.max(0.01, Math.round((finalSizeBytes / (1024 * 1024)) * 100) / 100);
    return {
      rom_path: `/roms/uploads/${coreFolder}/${finalFileName}`,
      size_mb: sizeMb,
      original_name: originalBaseName,
      auto_zipped: autoZipNeeded,
      suggested_title: suggestTitleFromRomFilename(originalBaseName),
    };
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

export async function saveUploadedRetroCover(
  db: AppDatabase,
  adminUserId: number,
  rawBuffer: Buffer
): Promise<RetroCoverUploadResponseDTO> {
  if (!Buffer.isBuffer(rawBuffer) || rawBuffer.length === 0) {
    throw new AppError(400, 'Файл обложки пуст.');
  }
  if (rawBuffer.length > MAX_COVER_IMAGE_BYTES) {
    throw new AppError(413, 'Размер изображения обложки не должен превышать 5 МБ.');
  }

  let optimized: Buffer;
  try {
    optimized = await sharp(rawBuffer, { failOn: 'error', limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: 800, height: 600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer();
  } catch {
    throw new AppError(400, 'Не удалось обработать изображение. Загрузите PNG, JPEG, WebP или GIF.');
  }

  const id = crypto.randomBytes(12).toString('hex');
  db.prepare(
    `INSERT INTO retro_cover_images (id, uploaded_by_user_id, content_type, data, size_bytes, created_at)
     VALUES (?, ?, 'image/webp', ?, ?, datetime('now'))`
  ).run(id, adminUserId, optimized, optimized.length);

  return {
    id,
    cover_url: `/api/v1/retro/covers/${id}`,
    content_type: 'image/webp',
    size_bytes: optimized.length,
  };
}

export function getRetroCoverById(
  db: AppDatabase,
  coverId: string
): { content_type: string; data: Buffer; size_bytes: number } {
  const cleanId = String(coverId ?? '').trim();
  if (!/^[a-f0-9-]{8,64}$/i.test(cleanId)) {
    throw new AppError(404, 'Обложка не найдена.');
  }
  const row = db
    .prepare('SELECT content_type, data, size_bytes FROM retro_cover_images WHERE id = ?')
    .get(cleanId) as { content_type: string; data: Buffer; size_bytes: number } | undefined;
  if (!row) {
    throw new AppError(404, 'Обложка не найдена.');
  }
  return row;
}
