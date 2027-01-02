import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Transform, type Readable } from 'stream';
import { pipeline } from 'stream/promises';
import zlib from 'zlib';
import sharp from 'sharp';
import type { AppDatabase } from '../db/database.ts';
import { AppError } from '../core/errors.ts';
import { deleteSaveStatesForGame } from './emulatorSaveStateService.ts';
import {
  PLATFORM_META_BY_NAME,
  deriveDeterministicGameId,
  isDiscCore,
  isNetplayCapableCore,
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

const MAX_ZIP_UNCOMPRESSED_CARTRIDGE_BYTES = 256 * 1024 * 1024; // 256 MB
const MAX_ZIP_UNCOMPRESSED_FBNEO_BYTES = 128 * 1024 * 1024; // 128 MB
const MAX_ZIP_CENTRAL_DIR_BYTES = 16 * 1024 * 1024; // 16 MB
const MAX_ZIP_COMPRESSION_RATIO = 100;
const ZIP_RATIO_CHECK_MIN_UNCOMPRESSED_BYTES = 4 * 1024 * 1024; // 4 MB

const MAX_CONCURRENT_ROM_UPLOADS = 2;
let activeRomUploads = 0;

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
  fbneo: new Set([]), // Neo Geo & Capcom Arcade require exact FBNeo ROM set .zip (never auto-zipped raw files)
};

const VALID_PLATFORMS = new Set<string>(Object.keys(PLATFORM_META_BY_NAME));

const RETRO_GAME_SELECT_COLS = `
  id, title, platform, core, rom_path, cover_url, bios_path,
  size_mb, release_year, description, max_players, netplay_supported,
  cover_name, game_parent_url, controls_json, is_uploaded_rom, created_by_user_id,
  created_at, updated_at
`;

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
  max_players: number | null;
  netplay_supported: number | null;
  cover_name: string | null;
  game_parent_url: string | null;
  controls_json: string | null;
  is_uploaded_rom: number;
  created_by_user_id: number | null;
  created_at: string;
  updated_at: string;
}

const VALID_CONTROL_KEYS = new Set([
  'UP',
  'DOWN',
  'LEFT',
  'RIGHT',
  'A',
  'B',
  'X',
  'Y',
  'L',
  'R',
  'L2',
  'R2',
  'START',
  'SELECT',
]);

function parseStoredControlsJson(raw: string | null | undefined): Record<string, string> | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
    const out: Record<string, string> = {};
    let count = 0;
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const upper = k.trim().toUpperCase();
      if (!VALID_CONTROL_KEYS.has(upper) || typeof v !== 'string') continue;
      const text = v.trim();
      if (!text) continue;
      out[upper] = text.slice(0, 80);
      count += 1;
    }
    return count > 0 ? out : undefined;
  } catch {
    return undefined;
  }
}

function parseOptionalControlsInput(rawControls: unknown): string | null {
  if (rawControls === undefined || rawControls === null || rawControls === '') {
    return null;
  }
  if (typeof rawControls !== 'object' || Array.isArray(rawControls)) {
    throw new AppError(400, 'Поле controls должно быть объектом вида { кнопка: "действие" }.');
  }
  const cleaned: Record<string, string> = {};
  let count = 0;
  for (const [rawKey, rawVal] of Object.entries(rawControls as Record<string, unknown>)) {
    const key = rawKey.trim().toUpperCase();
    if (!VALID_CONTROL_KEYS.has(key)) {
      throw new AppError(400, `Неизвестная кнопка управления «${rawKey}».`);
    }
    if (rawVal === null || rawVal === undefined) continue;
    const val = String(rawVal).trim();
    if (!val) continue;
    if (val.length > 80) {
      throw new AppError(
        400,
        `Подпись для кнопки «${key}» не должна превышать 80 символов.`
      );
    }
    cleaned[key] = val;
    count += 1;
  }
  return count > 0 ? JSON.stringify(cleaned) : null;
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
  if (!cleaned || cleaned.includes('..') || cleaned.includes('\\') || cleaned.includes('\0')) {
    return null;
  }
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

function updateCrc32(currentCrc: number, buf: Buffer): number {
  let crc = currentCrc;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return crc >>> 0;
}

function computeCrc32(buf: Buffer): number {
  return (updateCrc32(0xffffffff, buf) ^ 0xffffffff) >>> 0;
}

function buildZipHeaders(
  safeEntryName: string,
  crc: number,
  compressedSize: number,
  uncompressedSize: number
): {
  localHeader: Buffer;
  nameBuf: Buffer;
  centralHeader: Buffer;
  eocd: Buffer;
} {
  const nameBuf = Buffer.from(safeEntryName, 'utf8');

  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(0x04034b50, 0); // local file header signature
  localHeader.writeUInt16LE(20, 4); // version needed to extract (2.0)
  localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
  localHeader.writeUInt16LE(8, 8); // compression method: DEFLATE
  localHeader.writeUInt16LE(0, 10); // mod time
  localHeader.writeUInt16LE(0x5421, 12); // mod date
  localHeader.writeUInt32LE(crc, 14);
  localHeader.writeUInt32LE(compressedSize, 18);
  localHeader.writeUInt32LE(uncompressedSize, 22);
  localHeader.writeUInt16LE(nameBuf.length, 26);
  localHeader.writeUInt16LE(0, 28); // extra field length

  const centralDirOffset = localHeader.length + nameBuf.length + compressedSize;

  const centralHeader = Buffer.alloc(46);
  centralHeader.writeUInt32LE(0x02014b50, 0); // central file header signature
  centralHeader.writeUInt16LE(20, 4); // version made by
  centralHeader.writeUInt16LE(20, 6); // version needed
  centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
  centralHeader.writeUInt16LE(8, 10); // compression method: DEFLATE
  centralHeader.writeUInt16LE(0, 12);
  centralHeader.writeUInt16LE(0x5421, 14);
  centralHeader.writeUInt32LE(crc, 16);
  centralHeader.writeUInt32LE(compressedSize, 20);
  centralHeader.writeUInt32LE(uncompressedSize, 24);
  centralHeader.writeUInt16LE(nameBuf.length, 28);
  centralHeader.writeUInt16LE(0, 30); // extra length
  centralHeader.writeUInt16LE(0, 32); // comment length
  centralHeader.writeUInt16LE(0, 34); // disk number start
  centralHeader.writeUInt16LE(0, 36); // internal attrs
  centralHeader.writeUInt32LE(0, 38); // external attrs
  centralHeader.writeUInt32LE(0, 42); // relative offset of local header

  const centralDirSize = centralHeader.length + nameBuf.length;

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(1, 8); // entries on this disk
  eocd.writeUInt16LE(1, 10); // total entries
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(centralDirOffset, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  return { localHeader, nameBuf, centralHeader, eocd };
}

function sanitizeZipEntryName(entryName: string): string {
  return path.basename(entryName).replace(/[\u0000-\u001F\u007F/\\]/g, '_') || 'game.rom';
}

/**
 * Packs a single raw cartridge ROM buffer into a standard PKZIP (DEFLATE) archive
 * using Node's built-in zlib so EmulatorJS can unpack and run it natively.
 */
export function buildSingleFileZipBuffer(entryName: string, rawData: Buffer): Buffer {
  const safeEntryName = sanitizeZipEntryName(entryName);
  const crc = computeCrc32(rawData);
  const compressed = zlib.deflateRawSync(rawData, { level: 6 });
  const { localHeader, nameBuf, centralHeader, eocd } = buildZipHeaders(
    safeEntryName,
    crc,
    compressed.length,
    rawData.length
  );
  return Buffer.concat([localHeader, nameBuf, compressed, centralHeader, nameBuf, eocd]);
}

async function writeChunkToStream(out: fs.WriteStream, buf: Buffer): Promise<void> {
  if (!out.write(buf)) {
    await new Promise<void>((resolve, reject) => {
      const onDrain = () => {
        cleanup();
        resolve();
      };
      const onError = (err: Error) => {
        cleanup();
        reject(err);
      };
      const cleanup = () => {
        out.off('drain', onDrain);
        out.off('error', onError);
      };
      out.once('drain', onDrain);
      out.once('error', onError);
    });
  }
}

/**
 * Streams a raw ROM file from disk through async DEFLATE + running CRC-32 into a
 * temporary `.deflate` payload and assembles a standard PKZIP archive using O(1) RAM
 * without blocking the Node.js event loop.
 */
export async function buildSingleFileZipFile(
  entryName: string,
  sourceFilePath: string,
  targetZipPath: string
): Promise<number> {
  const safeEntryName = sanitizeZipEntryName(entryName);
  const deflateTmpPath = `${targetZipPath}.${crypto.randomBytes(6).toString('hex')}.deflate`;

  let runningCrc = 0xffffffff;
  let uncompressedSize = 0;
  let compressedSize = 0;

  try {
    const crcAndSizeCounter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        runningCrc = updateCrc32(runningCrc, chunk);
        uncompressedSize += chunk.length;
        callback(null, chunk);
      },
    });

    const compressedCounter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        compressedSize += chunk.length;
        callback(null, chunk);
      },
    });

    // Pass 1: stream source -> running CRC32 -> async deflateRaw -> temp .deflate file
    await pipeline(
      fs.createReadStream(sourceFilePath),
      crcAndSizeCounter,
      zlib.createDeflateRaw({ level: 6 }),
      compressedCounter,
      fs.createWriteStream(deflateTmpPath, { flags: 'wx' })
    );

    const finalCrc = (runningCrc ^ 0xffffffff) >>> 0;
    const { localHeader, nameBuf, centralHeader, eocd } = buildZipHeaders(
      safeEntryName,
      finalCrc,
      compressedSize,
      uncompressedSize
    );

    // Pass 2: stream localHeader + nameBuf + deflated payload + centralHeader + nameBuf + eocd
    const out = fs.createWriteStream(targetZipPath, { flags: 'wx' });
    try {
      await writeChunkToStream(out, localHeader);
      await writeChunkToStream(out, nameBuf);

      await new Promise<void>((resolve, reject) => {
        const readDeflated = fs.createReadStream(deflateTmpPath);
        const onReadErr = (err: Error) => {
          cleanup();
          reject(err);
        };
        const onOutErr = (err: Error) => {
          cleanup();
          reject(err);
        };
        const onEnd = () => {
          cleanup();
          resolve();
        };
        const cleanup = () => {
          readDeflated.off('error', onReadErr);
          readDeflated.off('end', onEnd);
          out.off('error', onOutErr);
        };
        readDeflated.once('error', onReadErr);
        readDeflated.once('end', onEnd);
        out.once('error', onOutErr);
        readDeflated.pipe(out, { end: false });
      });

      await writeChunkToStream(out, centralHeader);
      await writeChunkToStream(out, nameBuf);
      await writeChunkToStream(out, eocd);

      await new Promise<void>((resolve, reject) => {
        out.once('error', reject);
        out.once('finish', resolve);
        out.end();
      });
    } catch (err) {
      out.destroy();
      await fs.promises.unlink(targetZipPath).catch(() => {});
      throw err;
    }

    return (
      localHeader.length +
      nameBuf.length +
      compressedSize +
      centralHeader.length +
      nameBuf.length +
      eocd.length
    );
  } finally {
    await fs.promises.unlink(deflateTmpPath).catch(() => {});
  }
}

/**
 * Validates an uploaded `.zip` file on disk:
 * - Local file header signature (`0x04034b50`)
 * - Valid End of Central Directory record (`0x06054b50`)
 * - Full Central Directory parse with >= 1 non-directory file
 * - Strict path traversal rejection (`..`, absolute paths, drive letters, NUL bytes)
 * - Zip-bomb protection (per-core max uncompressed size and compression ratio ceiling)
 */
export async function validateZipArchiveFile(
  filePath: string,
  totalBytes: number,
  core: EmulatorCore
): Promise<void> {
  if (totalBytes < 22) {
    throw new AppError(400, 'Файл с расширением .zip повреждён или слишком мал для ZIP-архива.');
  }

  const fh = await fs.promises.open(filePath, 'r');
  try {
    const head = Buffer.alloc(4);
    const headRead = await fh.read(head, 0, 4, 0);
    if (headRead.bytesRead < 4 || head.readUInt32LE(0) !== 0x04034b50) {
      throw new AppError(
        400,
        'Файл с расширением .zip не является корректным ZIP-архивом (отсутствует локальный заголовок PK).'
      );
    }

    // Read tail to locate End of Central Directory (max 65535-byte comment + 22-byte EOCD)
    const tailLen = Math.min(totalBytes, 65535 + 22);
    const tailOffset = totalBytes - tailLen;
    const tailBuf = Buffer.alloc(tailLen);
    await fh.read(tailBuf, 0, tailLen, tailOffset);

    let eocdPosInTail = -1;
    for (let i = tailLen - 22; i >= 0; i -= 1) {
      if (tailBuf.readUInt32LE(i) === 0x06054b50) {
        const commentLen = tailBuf.readUInt16LE(i + 20);
        if (i + 22 + commentLen === tailLen) {
          eocdPosInTail = i;
          break;
        }
      }
    }

    if (eocdPosInTail === -1) {
      throw new AppError(
        400,
        'ZIP-архив повреждён: не найдена завершающая запись Central Directory (EOCD).'
      );
    }

    const eocdAbsOffset = tailOffset + eocdPosInTail;
    const diskNumber = tailBuf.readUInt16LE(eocdPosInTail + 4);
    const cdDisk = tailBuf.readUInt16LE(eocdPosInTail + 6);
    const totalEntries = tailBuf.readUInt16LE(eocdPosInTail + 10);
    const cdSize = tailBuf.readUInt32LE(eocdPosInTail + 12);
    const cdOffset = tailBuf.readUInt32LE(eocdPosInTail + 16);

    if (diskNumber !== 0 || cdDisk !== 0) {
      throw new AppError(400, 'Многотомные ZIP-архивы не поддерживаются.');
    }
    if (totalEntries < 1 || totalEntries === 0xffff) {
      throw new AppError(400, 'ZIP-архив пуст или имеет неподдерживаемый заголовок Zip64.');
    }
    if (cdSize === 0 || cdSize > MAX_ZIP_CENTRAL_DIR_BYTES || cdOffset + cdSize > eocdAbsOffset) {
      throw new AppError(400, 'Структура Central Directory в ZIP-архиве повреждена.');
    }

    const cdBuf = Buffer.alloc(cdSize);
    const cdRead = await fh.read(cdBuf, 0, cdSize, cdOffset);
    if (cdRead.bytesRead < cdSize) {
      throw new AppError(400, 'Не удалось прочитать Central Directory ZIP-архива.');
    }

    const maxUncompressedBytes =
      core === 'fbneo' ? MAX_ZIP_UNCOMPRESSED_FBNEO_BYTES : MAX_ZIP_UNCOMPRESSED_CARTRIDGE_BYTES;

    let offset = 0;
    let fileEntryCount = 0;
    let totalUncompressed = 0;

    for (let idx = 0; idx < totalEntries; idx += 1) {
      if (offset + 46 > cdBuf.length || cdBuf.readUInt32LE(offset) !== 0x02014b50) {
        throw new AppError(400, 'Повреждена запись файла в Central Directory ZIP-архива.');
      }

      const compressedSize = cdBuf.readUInt32LE(offset + 20);
      const uncompressedSize = cdBuf.readUInt32LE(offset + 24);
      const nameLen = cdBuf.readUInt16LE(offset + 28);
      const extraLen = cdBuf.readUInt16LE(offset + 30);
      const commentLen = cdBuf.readUInt16LE(offset + 32);

      const entryEnd = offset + 46 + nameLen + extraLen + commentLen;
      if (entryEnd > cdBuf.length) {
        throw new AppError(400, 'Некорректная длина записи в ZIP-архиве.');
      }

      if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
        throw new AppError(400, 'ZIP-архив превышает допустимый размер (Zip64 не поддерживается).');
      }

      const entryName = cdBuf.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');
      if (
        !entryName ||
        entryName.includes('\0') ||
        entryName.startsWith('/') ||
        entryName.startsWith('\\') ||
        /^[a-zA-Z]:/.test(entryName) ||
        entryName.split(/[\\/]/).includes('..')
      ) {
        throw new AppError(
          400,
          'ZIP-архив содержит небезопасный путь файла (запрещены абсолютные пути и «..»).'
        );
      }

      const isDir = entryName.endsWith('/') || entryName.endsWith('\\');
      if (!isDir) {
        fileEntryCount += 1;
      }

      totalUncompressed += uncompressedSize;
      if (totalUncompressed > maxUncompressedBytes) {
        throw new AppError(
          400,
          `Распакованный размер ZIP-архива превышает безопасный лимит ${Math.round(maxUncompressedBytes / (1024 * 1024))} МБ (защита от zip-бомбы).`
        );
      }

      offset = entryEnd;
    }

    if (fileEntryCount < 1) {
      throw new AppError(400, 'ZIP-архив не содержит ни одного файла ROM.');
    }

    if (
      totalUncompressed >= ZIP_RATIO_CHECK_MIN_UNCOMPRESSED_BYTES &&
      totalUncompressed / Math.max(1, totalBytes) > MAX_ZIP_COMPRESSION_RATIO
    ) {
      throw new AppError(
        400,
        'ZIP-архив отклонён защитой от zip-бомбы (аномально высокий коэффициент сжатия).'
      );
    }
  } finally {
    await fh.close();
  }
}

function validateRawRomHeader(ext: string, headerBuf: Buffer, totalBytes: number): void {
  if (ext === '.nes') {
    // Standard iNES / NES 2.0 header: "NES\x1a"
    if (
      headerBuf[0] !== 0x4e ||
      headerBuf[1] !== 0x45 ||
      headerBuf[2] !== 0x53 ||
      headerBuf[3] !== 0x1a
    ) {
      throw new AppError(
        400,
        'Файл .nes не содержит корректный заголовок iNES (ожидается сигнатура «NES\\x1a»).'
      );
    }
    return;
  }

  if (ext === '.z64' || ext === '.n64' || ext === '.v64') {
    // Known Nintendo 64 4-byte magic signatures:
    // z64 (big-endian): 80 37 12 40
    // v64 (byte-swapped): 37 80 40 12
    // n64 (little-endian): 40 12 37 80
    const b0 = headerBuf[0];
    const b1 = headerBuf[1];
    const b2 = headerBuf[2];
    const b3 = headerBuf[3];
    const isZ64 = b0 === 0x80 && b1 === 0x37 && b2 === 0x12 && b3 === 0x40;
    const isV64 = b0 === 0x37 && b1 === 0x80 && b2 === 0x40 && b3 === 0x12;
    const isN64 = b0 === 0x40 && b1 === 0x12 && b2 === 0x37 && b3 === 0x80;
    if (!isZ64 && !isV64 && !isN64) {
      throw new AppError(
        400,
        'Файл Nintendo 64 не имеет распознаваемой сигнатуры ROM (.z64/.v64/.n64).'
      );
    }
    return;
  }

  if (ext === '.gba' && totalBytes < 192) {
    throw new AppError(
      400,
      'Файл .gba слишком мал: минимальный размер заголовка GBA ROM составляет 192 байта.'
    );
  }

  if ((ext === '.gb' || ext === '.gbc') && totalBytes < 336) {
    throw new AppError(
      400,
      'Файл Game Boy слишком мал: минимальный размер заголовка GB/GBC ROM составляет 336 байт.'
    );
  }
}

const BUILTIN_BY_ID = new Map(RETRO_GAMES.map((entry) => [entry.id, entry]));

function cleanupUnreferencedRetroCover(db: AppDatabase, coverUrl: string | null | undefined): void {
  if (!coverUrl || !coverUrl.startsWith('/api/v1/retro/covers/')) {
    return;
  }
  const coverId = coverUrl.slice('/api/v1/retro/covers/'.length);
  if (!/^[a-f0-9-]{8,64}$/i.test(coverId)) {
    return;
  }
  const stillUsed = db
    .prepare('SELECT 1 FROM retro_games WHERE cover_url = ? LIMIT 1')
    .get(coverUrl);
  if (!stillUsed) {
    db.prepare('DELETE FROM retro_cover_images WHERE id = ?').run(coverId);
  }
}

function mapRowToDto(row: RetroGameRow, romsRootDir?: string): RetroGameDTO {
  const builtinMatch = BUILTIN_BY_ID.get(row.id);
  const derivedRomSet =
    row.core === 'fbneo'
      ? path.basename(row.rom_path.split(/[?#]/)[0], '.zip').trim() || builtinMatch?.romSet
      : builtinMatch?.romSet;
  const maxPlayers =
    typeof row.max_players === 'number' && row.max_players >= 1
      ? row.max_players
      : (builtinMatch?.maxPlayers ?? 1);
  const netplaySupported =
    typeof row.netplay_supported === 'number'
      ? row.netplay_supported === 1 && isNetplayCapableCore(row.core)
      : (builtinMatch?.netplaySupported ?? false);

  return {
    id: row.id,
    gameId: builtinMatch?.gameId ?? deriveDeterministicGameId(row.id),
    title: row.title,
    platform: row.platform,
    core: row.core,
    romPath: row.rom_path,
    maxPlayers,
    netplaySupported,
    romSet: derivedRomSet || undefined,
    coverName: row.cover_name ?? builtinMatch?.coverName ?? undefined,
    gameParentUrl: row.game_parent_url ?? builtinMatch?.gameParentUrl ?? undefined,
    cover: row.cover_url ?? undefined,
    biosPath: row.bios_path ?? undefined,
    sizeMB: typeof row.size_mb === 'number' ? row.size_mb : undefined,
    year: typeof row.release_year === 'number' ? row.release_year : undefined,
    description: row.description ?? undefined,
    controls: parseStoredControlsJson(row.controls_json) ?? builtinMatch?.controls,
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
      `SELECT ${RETRO_GAME_SELECT_COLS}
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
      controls: entry.controls,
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
  const coreStr =
    rawCore !== undefined && rawCore !== null && String(rawCore).trim()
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
    throw new AppError(
      400,
      'Обложка должна быть локальным относительным путём (начинаться с «/»).'
    );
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

function assertValidOptionalGameParentUrl(rawParent: unknown): string | null {
  if (rawParent === undefined || rawParent === null || String(rawParent).trim() === '') {
    return null;
  }
  const parentUrl = String(rawParent).trim();
  if (parentUrl.length > 260) {
    throw new AppError(400, 'Слишком длинный путь к родительскому ROM.');
  }
  if (!isSafeRelativeAssetPath(parentUrl) || !parentUrl.startsWith('/roms/')) {
    throw new AppError(
      400,
      'Путь к родительскому ROM (gameParentUrl) должен указывать на файл внутри /roms/.'
    );
  }
  if (!parentUrl.toLowerCase().endsWith('.zip')) {
    throw new AppError(400, 'Родительский ROM-набор (gameParentUrl) должен иметь расширение .zip.');
  }
  return parentUrl;
}

function assertValidOptionalCoverName(rawCoverName: unknown): string | null {
  if (rawCoverName === undefined || rawCoverName === null) return null;
  const trimmed = String(rawCoverName).trim();
  if (!trimmed) return null;
  if (trimmed.length > 160) {
    throw new AppError(400, 'Поле coverName не должно превышать 160 символов.');
  }
  return trimmed;
}

function parseOptionalMaxPlayers(rawMaxPlayers: unknown, fallback = 1): number {
  if (rawMaxPlayers === undefined || rawMaxPlayers === null || String(rawMaxPlayers).trim() === '') {
    return fallback;
  }
  const num = Number(rawMaxPlayers);
  if (!Number.isInteger(num) || num < 1 || num > 8) {
    throw new AppError(400, 'Количество игроков должно быть целым числом от 1 до 8.');
  }
  return num;
}

function parseOptionalNetplaySupported(
  rawNetplay: unknown,
  core: EmulatorCore,
  fallback = false
): number {
  if (rawNetplay === undefined || rawNetplay === null) {
    return fallback && isNetplayCapableCore(core) ? 1 : 0;
  }
  const enabled =
    rawNetplay === true || rawNetplay === 1 || String(rawNetplay).toLowerCase() === 'true';
  if (enabled && !isNetplayCapableCore(core)) {
    throw new AppError(
      400,
      'Netplay поддерживается только для 2D-консолей (NES, SNES, Sega MD, GB, GBA, Neo Geo, Capcom Arcade).'
    );
  }
  return enabled ? 1 : 0;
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
    maxPlayers?: unknown;
    netplaySupported?: unknown;
    coverName?: unknown;
    gameParentUrl?: unknown;
    controls?: unknown;
  },
  romsRootDir?: string
): RetroGameDTO {
  const title = String(input.title ?? '').trim();
  if (title.length < 1 || title.length > 140) {
    throw new AppError(400, 'Название игры должно содержать от 1 до 140 символов.');
  }

  const { platform, core } = assertValidPlatformAndCore(input.platform, input.core);

  const rawRomPath = String(input.romPath ?? '').trim();
  if (!rawRomPath.startsWith('/roms/')) {
    throw new AppError(400, 'Путь к ROM-файлу должен начинаться с «/roms/».');
  }
  const romPath =
    core === 'fbneo'
      ? normalizeUploadedFbneoRomPath(db, platform, rawRomPath, romsRootDir)
      : rawRomPath;
  const romValidation = validateGameRomPath(core, romPath);
  if (!romValidation.ok) {
    throw new AppError(400, romValidation.reason);
  }

  const coverUrl = assertValidOptionalCoverUrl(input.cover);
  const biosPath = assertValidOptionalBiosPath(input.biosPath);
  const year = parseOptionalYear(input.year);
  const explicitSizeMb = parseOptionalSizeMb(input.sizeMB);
  const computedSizeMb = explicitSizeMb ?? resolveDiskFileSizeMb(romPath, romsRootDir);
  const maxPlayers = parseOptionalMaxPlayers(input.maxPlayers, 1);
  const netplaySupported = parseOptionalNetplaySupported(input.netplaySupported, core, false);
  const coverName = assertValidOptionalCoverName(input.coverName);
  const gameParentUrl = assertValidOptionalGameParentUrl(input.gameParentUrl);
  const controlsJson = parseOptionalControlsInput(input.controls);

  const descriptionRaw =
    input.description !== undefined && input.description !== null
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
       id, title, platform, core, rom_path, cover_url, bios_path, size_mb, release_year,
       description, max_players, netplay_supported, cover_name, game_parent_url, controls_json,
       is_uploaded_rom, created_by_user_id, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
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
    maxPlayers,
    netplaySupported,
    coverName,
    gameParentUrl,
    controlsJson,
    isUploadedRom,
    adminUserId
  );

  const created = db
    .prepare(`SELECT ${RETRO_GAME_SELECT_COLS} FROM retro_games WHERE id = ?`)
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
    maxPlayers?: unknown;
    netplaySupported?: unknown;
    coverName?: unknown;
    gameParentUrl?: unknown;
    controls?: unknown;
  },
  romsRootDir?: string
): RetroGameDTO {
  const existing = db
    .prepare(`SELECT ${RETRO_GAME_SELECT_COLS} FROM retro_games WHERE id = ?`)
    .get(gameId) as RetroGameRow | undefined;

  if (!existing) {
    throw new AppError(
      404,
      'Игра не найдена в базе админки (встроенные записи из games.ts не редактируются здесь).'
    );
  }

  const nextTitle = input.title !== undefined ? String(input.title).trim() : existing.title;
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
  const nextMaxPlayers =
    input.maxPlayers !== undefined
      ? parseOptionalMaxPlayers(input.maxPlayers, existing.max_players ?? 1)
      : (existing.max_players ?? 1);
  const nextNetplaySupported =
    input.netplaySupported !== undefined
      ? parseOptionalNetplaySupported(
          input.netplaySupported,
          nextCore,
          existing.netplay_supported === 1
        )
      : isNetplayCapableCore(nextCore) && existing.netplay_supported === 1
        ? 1
        : 0;
  const nextCoverName =
    input.coverName !== undefined
      ? assertValidOptionalCoverName(input.coverName)
      : existing.cover_name;
  const nextGameParentUrl =
    input.gameParentUrl !== undefined
      ? assertValidOptionalGameParentUrl(input.gameParentUrl)
      : existing.game_parent_url;
  const nextControlsJson =
    input.controls !== undefined
      ? parseOptionalControlsInput(input.controls)
      : existing.controls_json;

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
     SET title = ?, platform = ?, core = ?, cover_url = ?, bios_path = ?, release_year = ?,
         description = ?, max_players = ?, netplay_supported = ?, cover_name = ?,
         game_parent_url = ?, controls_json = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    nextTitle,
    nextPlatform,
    nextCore,
    nextCover,
    nextBios,
    nextYear,
    nextDescription,
    nextMaxPlayers,
    nextNetplaySupported,
    nextCoverName,
    nextGameParentUrl,
    nextControlsJson,
    gameId
  );

  // If cover_url changed or was cleared, delete the old cover blob if no other game references it
  if (existing.cover_url && existing.cover_url !== nextCover) {
    cleanupUnreferencedRetroCover(db, existing.cover_url);
  }

  const updated = db
    .prepare(`SELECT ${RETRO_GAME_SELECT_COLS} FROM retro_games WHERE id = ?`)
    .get(gameId) as RetroGameRow;

  return mapRowToDto(updated, romsRootDir);
}

export function deleteRetroGame(
  db: AppDatabase,
  gameId: string,
  romsRootDir?: string,
  saveStatesRootDir?: string
): { ok: true; deleted_id: string; deleted_file: boolean; deleted_save_states: number } {
  const existing = db
    .prepare(`SELECT id, rom_path, cover_url, is_uploaded_rom FROM retro_games WHERE id = ?`)
    .get(gameId) as
    | { id: string; rom_path: string; cover_url: string | null; is_uploaded_rom: number }
    | undefined;

  if (!existing) {
    throw new AppError(404, 'Игра не найдена среди загруженных через админку.');
  }

  db.prepare('DELETE FROM retro_games WHERE id = ?').run(gameId);

  // Clean up orphan uploaded cover image if stored in retro_cover_images
  cleanupUnreferencedRetroCover(db, existing.cover_url);

  // Clean up associated cloud save states (DB rows + .state.gz files on disk)
  const removedStates = deleteSaveStatesForGame(db, gameId, saveStatesRootDir);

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

  return {
    ok: true,
    deleted_id: gameId,
    deleted_file: deletedFile,
    deleted_save_states: removedStates.deleted_rows,
  };
}

/**
 * Cleans up stale `.part` temporary upload files in `public/roms/uploads/.tmp/`
 * older than `maxAgeMs` (default: 1 hour).
 */
export function cleanupStaleTempRomUploads(
  romsRootDir?: string,
  maxAgeMs = 60 * 60 * 1000
): { deleted: number; freed_bytes: number } {
  const uploadsDir = getUploadedRomsDir(romsRootDir);
  const tmpDir = path.resolve(uploadsDir, '.tmp');
  if (!tmpDir.startsWith(uploadsDir + path.sep) || !fs.existsSync(tmpDir)) {
    return { deleted: 0, freed_bytes: 0 };
  }

  const cutoffMs = Date.now() - Math.max(0, maxAgeMs);
  let deleted = 0;
  let freedBytes = 0;

  try {
    const entries = fs.readdirSync(tmpDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.part')) continue;
      const absPath = path.resolve(tmpDir, entry.name);
      if (!absPath.startsWith(tmpDir + path.sep)) continue;
      try {
        const stat = fs.statSync(absPath);
        if (stat.mtimeMs <= cutoffMs) {
          fs.unlinkSync(absPath);
          deleted += 1;
          freedBytes += stat.size;
        }
      } catch {
        // ignore individual file errors
      }
    }
  } catch {
    // ignore directory scan errors
  }

  return { deleted, freed_bytes: freedBytes };
}

/**
 * Deletes unused uploaded ROM files inside `public/roms/uploads/` older than `gracePeriodHours`
 * (default 24h) that are not referenced by any `retro_games.rom_path` row (nor built-in catalog).
 * Also sweeps stale `.tmp/*.part` files older than 1 hour.
 */
export function cleanupOrphanUploadedRoms(
  db: AppDatabase,
  options?: { romsRootDir?: string; gracePeriodHours?: number }
): { deleted_files: number; deleted_tmp: number; freed_bytes: number } {
  const graceHours = Math.max(0, Math.floor(options?.gracePeriodHours ?? 24));
  const cutoffMs = Date.now() - graceHours * 60 * 60 * 1000;
  const uploadsDir = getUploadedRomsDir(options?.romsRootDir);

  const tmpCleanup = cleanupStaleTempRomUploads(options?.romsRootDir, 60 * 60 * 1000);
  let deletedFiles = 0;
  let freedBytes = tmpCleanup.freed_bytes;

  if (!fs.existsSync(uploadsDir)) {
    return {
      deleted_files: 0,
      deleted_tmp: tmpCleanup.deleted,
      freed_bytes: freedBytes,
    };
  }

  const referencedPaths = new Set<string>();
  const dbRows = db.prepare('SELECT rom_path FROM retro_games').all() as Array<{ rom_path: string }>;
  for (const row of dbRows) {
    if (row.rom_path) referencedPaths.add(row.rom_path);
  }
  for (const builtin of RETRO_GAMES) {
    referencedPaths.add(builtin.romPath);
  }

  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === '.tmp' && dir === uploadsDir) continue;
      const absPath = path.resolve(dir, entry.name);
      if (!absPath.startsWith(uploadsDir + path.sep)) continue;

      if (entry.isDirectory()) {
        walk(absPath);
        continue;
      }
      if (!entry.isFile()) continue;

      const relPosix = path.relative(uploadsDir, absPath).split(path.sep).join('/');
      const romUrlPath = `/roms/uploads/${relPosix}`;
      if (referencedPaths.has(romUrlPath)) continue;

      try {
        const stat = fs.statSync(absPath);
        if (stat.mtimeMs <= cutoffMs) {
          fs.unlinkSync(absPath);
          deletedFiles += 1;
          freedBytes += stat.size;
        }
      } catch {
        // ignore individual file errors
      }
    }
  };

  walk(uploadsDir);

  return {
    deleted_files: deletedFiles,
    deleted_tmp: tmpCleanup.deleted,
    freed_bytes: freedBytes,
  };
}

/**
 * Streams an uploaded ROM file from an Express request safely to disk with strict
 * concurrency cap, per-core extension, size, ZIP central-directory/zip-bomb, and
 * raw ROM header validation. Automatically packs raw cartridge ROMs asynchronously
 * via streaming DEFLATE without blocking the event loop.
 */
export async function saveUploadedRetroRomStream(
  stream: Readable,
  options: {
    core: string;
    platform?: string;
    originalFilename: string;
    declaredContentLength?: number;
    romsRootDir?: string;
    db?: AppDatabase;
  }
): Promise<RetroRomUploadResponseDTO> {
  const coreRaw = String(options.core ?? '').trim();
  if (!isValidEmulatorCore(coreRaw)) {
    throw new AppError(400, 'Неизвестное ядро консоли. Выберите платформу из списка.');
  }
  const core: EmulatorCore = coreRaw;
  const isArcadeExactZip = core === 'fbneo' || isArcadePlatformIdentifier(options.platform);

  const originalBaseName = path.basename(String(options.originalFilename ?? '').trim() || 'rom');
  const rawExt = path.extname(originalBaseName);
  const ext = rawExt.toLowerCase();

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
  } else if (isArcadeExactZip) {
    throw new AppError(
      400,
      'Для Neo Geo / Capcom Arcade (FBNeo) поддерживаются только готовые ROM-наборы .zip с точным именем набора (например, mslug.zip, jojoban.zip или avsp.zip).'
    );
  } else {
    const allowedRaw = Array.from(RAW_ROM_EXTENSIONS_BY_CORE[core]).join(', ');
    throw new AppError(
      400,
      `Неподдерживаемый формат файла «${ext || 'без расширения'}». Для этой консоли загрузите .zip или ROM (${allowedRaw}).`
    );
  }

  const rawStem = path.basename(originalBaseName, rawExt);
  const coreFolder =
    core === 'segaMD'
      ? 'sega-md'
      : core === 'segaSaturn'
        ? 'saturn'
        : isArcadeExactZip
          ? resolveArcadeUploadFolder(options.platform)
          : core;

  // For Neo Geo / Capcom Arcade (FBNeo): preserve exact Latin ROM-set .zip filename without hash suffix and forbid `neogeo.zip` / `qsound.zip` (BIOS collision)
  let fbneoFileName: string | null = null;
  if (isArcadeExactZip) {
    const cleanFbneoStem = rawStem.toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!cleanFbneoStem || cleanFbneoStem === 'neogeo' || cleanFbneoStem === 'qsound') {
      throw new AppError(
        400,
        'Для FBNeo (Neo Geo / Capcom Arcade) назовите файл латиницей по точному имени ROM-сета (например, mslug.zip, jojoban.zip или avsp.zip). Имена neogeo.zip и qsound.zip зарезервированы для системных BIOS.'
      );
    }
    fbneoFileName = `${cleanFbneoStem}.zip`;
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

  if (activeRomUploads >= MAX_CONCURRENT_ROM_UPLOADS) {
    throw new AppError(
      429,
      `Сейчас уже выполняется максимальное количество параллельных загрузок ROM (${MAX_CONCURRENT_ROM_UPLOADS}). Дождитесь завершения и повторите попытку.`
    );
  }

  activeRomUploads += 1;

  const uploadsDir = getUploadedRomsDir(options.romsRootDir);
  const tmpDir = path.resolve(uploadsDir, '.tmp');
  const targetDir = path.resolve(uploadsDir, coreFolder);

  if (!tmpDir.startsWith(uploadsDir + path.sep) || !targetDir.startsWith(uploadsDir + path.sep)) {
    activeRomUploads -= 1;
    throw new AppError(500, 'Ошибка конфигурации каталога ROM.');
  }

  const tmpPath = path.resolve(tmpDir, `upload-${crypto.randomBytes(12).toString('hex')}.part`);
  let totalBytes = 0;

  try {
    await fs.promises.mkdir(tmpDir, { recursive: true });
    await fs.promises.mkdir(targetDir, { recursive: true });

    // For Neo Geo (FBNeo), fail fast with 409 before streaming if target ROM-set filename is already taken
    if (fbneoFileName) {
      const candidatePath = resolveConfinedFilePath(targetDir, fbneoFileName);
      if (!candidatePath) {
        throw new AppError(500, 'Не удалось сформировать безопасный путь для ROM-файла.');
      }
      const romUrl = `/roms/uploads/${coreFolder}/${fbneoFileName}`;
      const usedInDb = options.db
        ? dbHasRomPath(options.db, romUrl)
        : false;
      if (usedInDb || fs.existsSync(candidatePath)) {
        throw new AppError(
          409,
          `ROM-набор FBNeo «${fbneoFileName}» уже занят на сервере. Удалите существующую игру или используйте другое имя набора.`
        );
      }
    }

    await new Promise<void>((resolve, reject) => {
      const writeStream = fs.createWriteStream(tmpPath, { flags: 'wx' });
      let failed = false;
      let streamEnded = false;

      const cleanupListeners = () => {
        stream.off('data', onData);
        stream.off('end', onEnd);
        stream.off('aborted', onAborted);
        stream.off('close', onClose);
        stream.off('error', onStreamError);
        writeStream.off('error', onWriteError);
        writeStream.off('finish', onWriteFinish);
      };

      const fail = (err: Error, destroyInputStream: boolean) => {
        if (failed) return;
        failed = true;
        cleanupListeners();
        stream.unpipe(writeStream);
        if (destroyInputStream) {
          stream.destroy();
        } else {
          // Pause without tearing down the socket immediately so HTTP 413 JSON can be flushed cleanly
          stream.pause();
        }
        writeStream.destroy();
        reject(err);
      };

      const onData = (chunk: Buffer) => {
        totalBytes += chunk.length;
        if (totalBytes > maxBytes) {
          fail(
            new AppError(
              413,
              `Файл превышает допустимый размер (${Math.round(maxBytes / (1024 * 1024))} МБ).`
            ),
            false
          );
        }
      };

      const onEnd = () => {
        streamEnded = true;
      };

      const onAborted = () => {
        fail(new AppError(400, 'Передача файла была прервана клиентом.'), true);
      };

      const onClose = () => {
        if (!streamEnded && !failed) {
          fail(new AppError(400, 'Соединение было закрыто до завершения загрузки файла.'), true);
        }
      };

      const onStreamError = () => {
        fail(new AppError(400, 'Передача файла была прервана.'), true);
      };

      const onWriteError = () => {
        fail(new AppError(500, 'Не удалось сохранить файл на сервере.'), true);
      };

      const onWriteFinish = () => {
        if (!failed) {
          cleanupListeners();
          resolve();
        }
      };

      stream.on('data', onData);
      stream.once('end', onEnd);
      stream.once('aborted', onAborted);
      stream.once('close', onClose);
      stream.once('error', onStreamError);
      writeStream.once('error', onWriteError);
      writeStream.once('finish', onWriteFinish);

      stream.pipe(writeStream);
    });

    if (totalBytes < 16) {
      throw new AppError(400, 'Загруженный файл пуст или слишком мал для ROM-образа.');
    }

    // Read magic header bytes asynchronously from temp file
    const headerBuf = Buffer.alloc(16);
    const fh = await fs.promises.open(tmpPath, 'r');
    try {
      await fh.read(headerBuf, 0, 16, 0);
    } finally {
      await fh.close();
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
      await validateZipArchiveFile(tmpPath, totalBytes, core);
    } else {
      validateRawRomHeader(ext, headerBuf, totalBytes);
    }

    const baseSlug = buildSafeSlug(rawStem, coreFolder);
    const finalExt = isDiscCore(core) ? '.chd' : '.zip';
    const finalFileName =
      fbneoFileName ?? `${baseSlug}-${crypto.randomBytes(4).toString('hex')}${finalExt}`;
    const finalPath = resolveConfinedFilePath(targetDir, finalFileName);
    if (!finalPath) {
      throw new AppError(500, 'Не удалось сформировать безопасный путь для ROM-файла.');
    }

    let finalSizeBytes = totalBytes;
    if (autoZipNeeded) {
      finalSizeBytes = await buildSingleFileZipFile(originalBaseName, tmpPath, finalPath);
      await fs.promises.unlink(tmpPath).catch(() => {});
    } else if (isArcadeExactZip) {
      // Atomic no-overwrite placement for FBNeo ROM sets (link fails with EEXIST if another upload raced)
      try {
        await fs.promises.link(tmpPath, finalPath);
        await fs.promises.unlink(tmpPath).catch(() => {});
      } catch (linkErr) {
        if ((linkErr as NodeJS.ErrnoException)?.code === 'EEXIST') {
          throw new AppError(
            409,
            `ROM-набор FBNeo «${finalFileName}» уже существует на сервере. Удалите старую игру или используйте другое имя набора.`
          );
        }
        if (fs.existsSync(finalPath)) {
          throw new AppError(
            409,
            `ROM-набор FBNeo «${finalFileName}» уже существует на сервере. Удалите старую игру или используйте другое имя набора.`
          );
        }
        await fs.promises.rename(tmpPath, finalPath);
      }
    } else {
      await fs.promises.rename(tmpPath, finalPath);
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
    await fs.promises.unlink(tmpPath).catch(() => {});
    throw err;
  } finally {
    activeRomUploads = Math.max(0, activeRomUploads - 1);
  }
}

function isArcadePlatformIdentifier(platform?: string): boolean {
  const normalized = String(platform ?? '').trim().toLowerCase();
  return (
    normalized === 'cps' ||
    normalized === 'capcom arcade' ||
    normalized === 'cps1' ||
    normalized === 'cps2' ||
    normalized === 'cps3' ||
    normalized === 'neogeo' ||
    normalized === 'neo geo'
  );
}

function resolveArcadeUploadFolder(platform?: string): 'cps' | 'neogeo' {
  const normalized = String(platform ?? '').trim().toLowerCase();
  if (
    normalized === 'cps' ||
    normalized === 'capcom arcade' ||
    normalized === 'cps1' ||
    normalized === 'cps2' ||
    normalized === 'cps3'
  ) {
    return 'cps';
  }
  return 'neogeo';
}

function normalizeUploadedFbneoRomPath(
  db: AppDatabase,
  platform: RetroPlatform,
  rawRomPath: string,
  romsRootDir?: string
): string {
  if (!rawRomPath.startsWith('/roms/uploads/')) {
    return rawRomPath;
  }
  const cleanRel = rawRomPath.split(/[?#]/)[0];
  if (!cleanRel.toLowerCase().endsWith('.zip')) {
    return rawRomPath;
  }

  const targetFolder = resolveArcadeUploadFolder(platform);
  const rawBaseName = path.basename(cleanRel, path.extname(cleanRel));
  const hashMatch = rawBaseName.match(/^([a-z0-9_-]+)-[a-f0-9]{8}$/i);
  const strippedStem = (hashMatch ? hashMatch[1] : rawBaseName)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');

  if (!strippedStem || strippedStem === 'neogeo' || strippedStem === 'qsound') {
    return rawRomPath;
  }

  const desiredRomPath = `/roms/uploads/${targetFolder}/${strippedStem}.zip`;
  if (desiredRomPath === cleanRel) {
    return rawRomPath;
  }

  const romsRoot = getPublicRomsRootDir(romsRootDir);
  const uploadsDir = getUploadedRomsDir(romsRootDir);
  const sourceAbsPath = resolveConfinedFilePath(romsRoot, cleanRel.slice('/roms/'.length));
  if (!sourceAbsPath || !fs.existsSync(sourceAbsPath)) {
    return rawRomPath;
  }

  const targetDir = path.resolve(uploadsDir, targetFolder);
  const targetAbsPath = resolveConfinedFilePath(targetDir, `${strippedStem}.zip`);
  if (!targetDir.startsWith(uploadsDir + path.sep) || !targetAbsPath) {
    return rawRomPath;
  }

  if (dbHasRomPath(db, desiredRomPath) || fs.existsSync(targetAbsPath)) {
    throw new AppError(
      409,
      `ROM-набор FBNeo «${strippedStem}.zip» уже существует на сервере. Удалите старую игру или используйте другое имя набора.`
    );
  }

  fs.mkdirSync(targetDir, { recursive: true });
  try {
    fs.linkSync(sourceAbsPath, targetAbsPath);
    fs.unlinkSync(sourceAbsPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'EEXIST') {
      throw new AppError(
        409,
        `ROM-набор FBNeo «${strippedStem}.zip» уже существует на сервере. Удалите старую игру или используйте другое имя набора.`
      );
    }
    fs.renameSync(sourceAbsPath, targetAbsPath);
  }

  return desiredRomPath;
}

function dbHasRomPath(db: AppDatabase, romPath: string): boolean {
  const row = db
    .prepare('SELECT 1 FROM retro_games WHERE rom_path = ? LIMIT 1')
    .get(romPath);
  return Boolean(row);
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
    throw new AppError(
      400,
      'Не удалось обработать изображение. Загрузите PNG, JPEG, WebP или GIF.'
    );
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
