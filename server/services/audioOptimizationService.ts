import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { AppError } from '../core/errors.ts';

const execFileAsync = promisify(execFile);

/** Target Opus bitrates confirmed by user: 96 kbps for voice/SFX, 128 kbps for music. */
export const AUDIO_VOICE_BITRATE_KBPS = 96;
export const AUDIO_MUSIC_BITRATE_KBPS = 128;
export const AUDIO_TARGET_CONTENT_TYPE = 'audio/ogg';
export const AUDIO_FFMPEG_TIMEOUT_MS = 30_000;
export const AUDIO_MAX_DISK_FILE_BYTES = 64 * 1024 * 1024;

export type AudioEncodingProfile = 'voice' | 'music';

export const CONVERTIBLE_DISK_AUDIO_EXTENSIONS = new Set([
  '.wav',
  '.mp3',
  '.flac',
  '.m4a',
  '.aac',
  '.webm',
]);

export const ALL_DISK_AUDIO_EXTENSIONS = new Set([
  ...CONVERTIBLE_DISK_AUDIO_EXTENSIONS,
  '.ogg',
  '.opus',
]);

const MUSIC_NAME_PATTERN =
  /(music|bgm|theme|track|soundtrack|ambient|loop|skirmish|finale|ambush|showdown|frontier|flight|stakes|golden_bet|jackpot|tavern_luck)/i;

// Single-lane sequential conversion queue so concurrent uploads or migrations
// NEVER spawn parallel ffmpeg processes or overload server CPU.
let conversionQueueTail: Promise<void> = Promise.resolve();

function enqueueAudioConversion<T>(task: () => Promise<T>): Promise<T> {
  const result = conversionQueueTail.then(task, task);
  conversionQueueTail = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

let cachedFfmpegOpusAvailable: boolean | null = null;

/**
 * Checks once whether ffmpeg with libopus support is installed on the host.
 */
export async function checkFfmpegOpusAvailable(): Promise<boolean> {
  if (cachedFfmpegOpusAvailable !== null) {
    return cachedFfmpegOpusAvailable;
  }
  try {
    const { stdout } = await execFileAsync('ffmpeg', ['-hide_banner', '-encoders'], {
      timeout: 5000,
      maxBuffer: 1024 * 1024,
    });
    cachedFfmpegOpusAvailable = /\blibopus\b/i.test(stdout);
  } catch {
    cachedFfmpegOpusAvailable = false;
  }
  return cachedFfmpegOpusAvailable;
}

export function getCachedFfmpegOpusAvailable(): boolean {
  return cachedFfmpegOpusAvailable === true;
}

export function resetFfmpegOpusAvailabilityCacheForTest(): void {
  cachedFfmpegOpusAvailable = null;
}

/**
 * Validates audio magic bytes strictly from binary signatures (never trusting client Content-Type).
 */
export function detectAudioContentType(buf: Buffer, _headerMime?: string): string | null {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  // WAV: "RIFF....WAVE"
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return 'audio/wav';
  }
  // OGG: "OggS"
  if (buf.subarray(0, 4).toString('ascii') === 'OggS') {
    return 'audio/ogg';
  }
  // FLAC: "fLaC"
  if (buf.subarray(0, 4).toString('ascii') === 'fLaC') {
    return 'audio/flac';
  }
  // WebM / Matroska: 0x1A 0x45 0xDF 0xA3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return 'audio/webm';
  }
  // ADTS AAC: 0xFF 0xF0 / 0xFF 0xF1 / 0xFF 0xF8 / 0xFF 0xF9
  if (buf[0] === 0xff && (buf[1] & 0xf6) === 0xf0) {
    return 'audio/aac';
  }
  // MP3: "ID3" or MPEG audio frame sync 0xFF 0xE0
  if (
    buf.subarray(0, 3).toString('ascii') === 'ID3' ||
    (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
  ) {
    return 'audio/mpeg';
  }
  // MP4 / M4A: "ftyp" at byte 4
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii');
    if (
      brand === 'M4A ' ||
      brand === 'M4B ' ||
      brand === 'isom' ||
      brand === 'iso2' ||
      brand === 'mp41' ||
      brand === 'mp42' ||
      brand === 'qt  '
    ) {
      return 'audio/mp4';
    }
  }
  return null;
}

/**
 * Checks whether a buffer is already an Ogg Opus container ("OggS" + "OpusHead").
 */
export function isOggOpusBuffer(buf: Buffer): boolean {
  if (!Buffer.isBuffer(buf) || buf.length < 36) return false;
  if (buf.subarray(0, 4).toString('ascii') !== 'OggS') return false;
  const headerSlice = buf.subarray(0, Math.min(buf.length, 96));
  return headerSlice.includes(Buffer.from('OpusHead', 'ascii'));
}

/**
 * Checks whether a file on disk is already a valid Ogg Opus file by reading only its first 96 bytes.
 */
export function isOggOpusFileSync(filePath: string): boolean {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const head = Buffer.alloc(96);
    const bytesRead = fs.readSync(fd, head, 0, 96, 0);
    return isOggOpusBuffer(head.subarray(0, bytesRead));
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
  }
}

/**
 * Classifies audio into 'music' (128 kbps) vs 'voice' (96 kbps) using filename hints and size heuristics.
 */
export function classifyAudioProfile(
  nameOrPath = '',
  sizeBytes = 0,
  contentType = ''
): AudioEncodingProfile {
  const normalized = nameOrPath.replace(/\\/g, '/').toLowerCase();
  if (MUSIC_NAME_PATTERN.test(normalized)) {
    return 'music';
  }
  const isUncompressed =
    contentType === 'audio/wav' ||
    contentType === 'audio/wave' ||
    contentType === 'audio/x-wav' ||
    contentType === 'audio/flac' ||
    normalized.endsWith('.wav') ||
    normalized.endsWith('.flac');

  // Compressed tracks >= 1 MB or uncompressed files >= 3 MB are music/long ambient loops
  if ((!isUncompressed && sizeBytes >= 1_000_000) || (isUncompressed && sizeBytes >= 3_000_000)) {
    return 'music';
  }
  return 'voice';
}

export function getBitrateKbpsForProfile(profile: AudioEncodingProfile): number {
  return profile === 'music' ? AUDIO_MUSIC_BITRATE_KBPS : AUDIO_VOICE_BITRATE_KBPS;
}

function extensionForMime(mime: string, originalName = ''): string {
  const extFromName = path.extname(originalName).toLowerCase();
  if (extFromName && /^[.][a-z0-9]{2,5}$/.test(extFromName)) {
    return extFromName;
  }
  switch (mime) {
    case 'audio/wav':
    case 'audio/wave':
    case 'audio/x-wav':
      return '.wav';
    case 'audio/mpeg':
    case 'audio/mp3':
      return '.mp3';
    case 'audio/ogg':
      return '.ogg';
    case 'audio/flac':
      return '.flac';
    case 'audio/webm':
      return '.webm';
    case 'audio/mp4':
    case 'audio/aac':
      return '.m4a';
    default:
      return '.bin';
  }
}

async function runFfmpegOpusEncode(
  inputPath: string,
  outputPath: string,
  bitrateKbps: number
): Promise<void> {
  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    inputPath,
    '-vn',
    '-sn',
    '-dn',
    '-map_metadata',
    '-1',
    '-c:a',
    'libopus',
    '-b:a',
    `${bitrateKbps}k`,
    '-vbr',
    'on',
    '-compression_level',
    '8',
    '-application',
    'audio',
    '-threads',
    '1',
    '-f',
    'ogg',
    outputPath,
  ];

  // Lower CPU priority via nice when available on Linux; fallback directly to ffmpeg if nice is absent
  try {
    await execFileAsync('nice', ['-n', '15', 'ffmpeg', ...args], {
      timeout: AUDIO_FFMPEG_TIMEOUT_MS,
      maxBuffer: 512 * 1024,
    });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code === 'ENOENT') {
      await execFileAsync('ffmpeg', args, {
        timeout: AUDIO_FFMPEG_TIMEOUT_MS,
        maxBuffer: 512 * 1024,
      });
      return;
    }
    throw err;
  }
}

export interface OptimizedAudioResult {
  data: Buffer;
  contentType: string;
  sizeBytes: number;
  originalBytes: number;
  converted: boolean;
  profile: AudioEncodingProfile;
  bitrateKbps: number;
}

/**
 * Validates audio bytes and converts WAV, MP3, FLAC, M4A, WebM, or legacy Ogg Vorbis
 * into Ogg Opus (96 kbps voice/SFX, 128 kbps music) via a single-worker throttled queue.
 * Never returns a broken or larger file: falls back safely to the original buffer if ffmpeg
 * is unavailable or if re-encoding does not reduce file size.
 */
export async function optimizeAudioBufferToOpus(
  rawBuffer: Buffer,
  options?: {
    originalName?: string;
    contentTypeHint?: string;
    profile?: AudioEncodingProfile;
  }
): Promise<OptimizedAudioResult> {
  if (!Buffer.isBuffer(rawBuffer) || rawBuffer.length === 0) {
    throw new AppError(400, 'Файл аудио пуст.');
  }

  const detectedMime = detectAudioContentType(rawBuffer, options?.contentTypeHint);
  if (!detectedMime) {
    throw new AppError(
      400,
      'Поддерживаются только аудиофайлы WAV, MP3, OGG/Opus, WEBM, M4A или FLAC.'
    );
  }

  const profile =
    options?.profile ??
    classifyAudioProfile(options?.originalName ?? '', rawBuffer.length, detectedMime);
  const bitrateKbps = getBitrateKbpsForProfile(profile);

  // Skip re-encoding if buffer is already valid Ogg Opus
  if (isOggOpusBuffer(rawBuffer)) {
    return {
      data: rawBuffer,
      contentType: AUDIO_TARGET_CONTENT_TYPE,
      sizeBytes: rawBuffer.length,
      originalBytes: rawBuffer.length,
      converted: false,
      profile,
      bitrateKbps,
    };
  }

  const hasFfmpeg = await checkFfmpegOpusAvailable();
  if (!hasFfmpeg) {
    return {
      data: rawBuffer,
      contentType: detectedMime,
      sizeBytes: rawBuffer.length,
      originalBytes: rawBuffer.length,
      converted: false,
      profile,
      bitrateKbps,
    };
  }

  return enqueueAudioConversion(async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-opus-'));
    const inputExt = extensionForMime(detectedMime, options?.originalName);
    const tmpIn = path.join(tmpDir, `in${inputExt}`);
    const tmpOut = path.join(tmpDir, 'out.ogg');

    try {
      fs.writeFileSync(tmpIn, rawBuffer);
      await runFfmpegOpusEncode(tmpIn, tmpOut, bitrateKbps);
      const outputBuffer = fs.readFileSync(tmpOut);

      if (!isOggOpusBuffer(outputBuffer) || outputBuffer.length === 0) {
        throw new AppError(
          400,
          'Не удалось обработать аудиофайл. Проверьте, что файл не повреждён и является корректным аудио.'
        );
      }

      // Keep original if Opus output didn't actually save space (input was verified valid by ffmpeg)
      if (outputBuffer.length >= rawBuffer.length) {
        return {
          data: rawBuffer,
          contentType: detectedMime,
          sizeBytes: rawBuffer.length,
          originalBytes: rawBuffer.length,
          converted: false,
          profile,
          bitrateKbps,
        };
      }

      return {
        data: outputBuffer,
        contentType: AUDIO_TARGET_CONTENT_TYPE,
        sizeBytes: outputBuffer.length,
        originalBytes: rawBuffer.length,
        converted: true,
        profile,
        bitrateKbps,
      };
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      throw new AppError(
        400,
        'Не удалось обработать аудиофайл. Проверьте, что файл не повреждён и является корректным аудио.'
      );
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  });
}

export type DiskAudioSkipReason =
  | 'already_opus'
  | 'uncompressible'
  | 'target_exists'
  | 'ffmpeg_unavailable'
  | 'invalid_size'
  | 'invalid_output';

export interface DiskAudioConversionResult {
  sourcePath: string;
  targetPath: string;
  converted: boolean;
  skipped: boolean;
  reason?: DiskAudioSkipReason;
  bytesBefore: number;
  bytesAfter: number;
  profile: AudioEncodingProfile;
  bitrateKbps: number;
}

/**
 * Atomically converts a single disk audio file inside `baseDir` to a sibling `.ogg` Opus file.
 * Encodes to a temp file first, verifies `OggS` + `OpusHead` header and smaller size,
 * atomically renames into place, and only then removes the original file.
 */
export async function optimizeDiskAudioFileToOpus(
  inputPath: string,
  options: {
    baseDir: string;
    removeSourceOnSuccess?: boolean;
    profile?: AudioEncodingProfile;
  }
): Promise<DiskAudioConversionResult> {
  const resolvedBase = path.resolve(options.baseDir);
  const resolvedInput = path.resolve(inputPath);
  if (
    resolvedInput !== resolvedBase &&
    !resolvedInput.startsWith(resolvedBase + path.sep)
  ) {
    throw new AppError(400, 'Путь к аудиофайлу выходит за пределы разрешённой директории.');
  }

  const stat = fs.statSync(resolvedInput);
  if (!stat.isFile() || stat.size === 0 || stat.size > AUDIO_MAX_DISK_FILE_BYTES) {
    return {
      sourcePath: resolvedInput,
      targetPath: resolvedInput,
      converted: false,
      skipped: true,
      reason: 'invalid_size',
      bytesBefore: stat.size,
      bytesAfter: stat.size,
      profile: 'voice',
      bitrateKbps: AUDIO_VOICE_BITRATE_KBPS,
    };
  }

  const ext = path.extname(resolvedInput).toLowerCase();
  const profile = options.profile ?? classifyAudioProfile(resolvedInput, stat.size);
  const bitrateKbps = getBitrateKbpsForProfile(profile);

  // Skip already valid Ogg Opus files
  if (ext === '.ogg' && isOggOpusFileSync(resolvedInput)) {
    return {
      sourcePath: resolvedInput,
      targetPath: resolvedInput,
      converted: false,
      skipped: true,
      reason: 'already_opus',
      bytesBefore: stat.size,
      bytesAfter: stat.size,
      profile,
      bitrateKbps,
    };
  }

  const targetOggPath =
    ext === '.ogg'
      ? resolvedInput
      : `${resolvedInput.slice(0, resolvedInput.length - ext.length)}.ogg`;

  // Never overwrite an existing distinct sibling .ogg file or delete the source on name collision
  if (targetOggPath !== resolvedInput && fs.existsSync(targetOggPath)) {
    return {
      sourcePath: resolvedInput,
      targetPath: resolvedInput,
      converted: false,
      skipped: true,
      reason: 'target_exists',
      bytesBefore: stat.size,
      bytesAfter: stat.size,
      profile,
      bitrateKbps,
    };
  }

  const hasFfmpeg = await checkFfmpegOpusAvailable();
  if (!hasFfmpeg) {
    return {
      sourcePath: resolvedInput,
      targetPath: resolvedInput,
      converted: false,
      skipped: true,
      reason: 'ffmpeg_unavailable',
      bytesBefore: stat.size,
      bytesAfter: stat.size,
      profile,
      bitrateKbps,
    };
  }

  return enqueueAudioConversion(async () => {
    if (targetOggPath !== resolvedInput && fs.existsSync(targetOggPath)) {
      return {
        sourcePath: resolvedInput,
        targetPath: resolvedInput,
        converted: false,
        skipped: true,
        reason: 'target_exists',
        bytesBefore: stat.size,
        bytesAfter: stat.size,
        profile,
        bitrateKbps,
      };
    }

    const tmpOut = `${targetOggPath}.opus.${crypto.randomBytes(6).toString('hex')}.tmp`;
    try {
      await runFfmpegOpusEncode(resolvedInput, tmpOut, bitrateKbps);
      const outStat = fs.statSync(tmpOut);
      if (!outStat.isFile() || outStat.size === 0 || !isOggOpusFileSync(tmpOut)) {
        try {
          fs.unlinkSync(tmpOut);
        } catch {
          // ignore
        }
        return {
          sourcePath: resolvedInput,
          targetPath: resolvedInput,
          converted: false,
          skipped: true,
          reason: 'invalid_output',
          bytesBefore: stat.size,
          bytesAfter: stat.size,
          profile,
          bitrateKbps,
        };
      }

      // Only replace if Opus actually saves space (or source is uncompressed WAV/FLAC)
      if (outStat.size >= stat.size && ext !== '.wav' && ext !== '.flac') {
        try {
          fs.unlinkSync(tmpOut);
        } catch {
          // ignore
        }
        return {
          sourcePath: resolvedInput,
          targetPath: resolvedInput,
          converted: false,
          skipped: true,
          reason: 'uncompressible',
          bytesBefore: stat.size,
          bytesAfter: stat.size,
          profile,
          bitrateKbps,
        };
      }

      // Re-check collision immediately before rename to avoid clobbering a newly created sibling .ogg
      if (targetOggPath !== resolvedInput && fs.existsSync(targetOggPath)) {
        try {
          fs.unlinkSync(tmpOut);
        } catch {
          // ignore
        }
        return {
          sourcePath: resolvedInput,
          targetPath: resolvedInput,
          converted: false,
          skipped: true,
          reason: 'target_exists',
          bytesBefore: stat.size,
          bytesAfter: stat.size,
          profile,
          bitrateKbps,
        };
      }

      fs.renameSync(tmpOut, targetOggPath);

      if (
        options.removeSourceOnSuccess !== false &&
        targetOggPath !== resolvedInput &&
        fs.existsSync(resolvedInput)
      ) {
        fs.unlinkSync(resolvedInput);
      }

      return {
        sourcePath: resolvedInput,
        targetPath: targetOggPath,
        converted: true,
        skipped: false,
        bytesBefore: stat.size,
        bytesAfter: outStat.size,
        profile,
        bitrateKbps,
      };
    } catch (err) {
      try {
        if (fs.existsSync(tmpOut)) {
          fs.unlinkSync(tmpOut);
        }
      } catch {
        // ignore
      }
      throw err;
    }
  });
}

/**
 * Resolves a transparent audio sibling path under `public/assets`:
 * - When a legacy client or custom quest requests `.wav`/`.mp3`/`.flac`/`.m4a`/`.aac`/`.webm`
 *   that was already transcoded to `.ogg`, resolves the sibling `.ogg` file.
 * - When the app requests `.ogg` on a clean deploy where ffmpeg has not yet converted `.mp3`
 *   sources, resolves the sibling `.mp3` file so music tracks never 404.
 * Enforces strict path confinement and symlink checks inside `publicAssetsDir`, and returns
 * `null` if the original file still exists or no valid sibling exists.
 */
export function resolveFallbackOpusPath(
  publicAssetsDir: string,
  requestSubPath: string
): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(requestSubPath);
  } catch {
    return null;
  }

  const normalizedRel = decoded.replace(/^\/+/, '');
  if (!normalizedRel || normalizedRel.includes('\0')) return null;

  const ext = path.extname(normalizedRel).toLowerCase();
  const isConvertibleToOgg = CONVERTIBLE_DISK_AUDIO_EXTENSIONS.has(ext);
  const isOggToMp3 = ext === '.ogg';
  if (!isConvertibleToOgg && !isOggToMp3) return null;

  const resolvedBase = path.resolve(publicAssetsDir);
  const resolvedRequested = path.resolve(resolvedBase, normalizedRel);
  if (!resolvedRequested.startsWith(resolvedBase + path.sep)) {
    return null;
  }

  // If the original file still exists on disk, let normal static middleware serve it
  if (fs.existsSync(resolvedRequested)) {
    return null;
  }

  const baseWithoutExt = resolvedRequested.slice(0, resolvedRequested.length - ext.length);
  const candidateExtensions = isConvertibleToOgg
    ? ['.ogg']
    : ['.mp3', '.wav', '.m4a', '.flac', '.aac', '.webm'];

  try {
    const realBase = fs.realpathSync(resolvedBase);
    for (const targetExt of candidateExtensions) {
      const candidatePath = `${baseWithoutExt}${targetExt}`;
      if (!candidatePath.startsWith(resolvedBase + path.sep)) {
        continue;
      }
      if (!fs.existsSync(candidatePath)) {
        continue;
      }
      const realCandidate = fs.realpathSync(candidatePath);
      if (!realCandidate.startsWith(realBase + path.sep)) {
        continue;
      }
      if (fs.statSync(realCandidate).isFile()) {
        return realCandidate;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function getFallbackAudioContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.mp3':
      return 'audio/mpeg';
    case '.wav':
      return 'audio/wav';
    case '.m4a':
      return 'audio/mp4';
    case '.flac':
      return 'audio/flac';
    case '.aac':
      return 'audio/aac';
    case '.webm':
      return 'audio/webm';
    default:
      return 'audio/ogg';
  }
}


