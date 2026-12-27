import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import sharp, { type Metadata } from 'sharp';
import { AppError } from '../core/errors.ts';
import {
  MAX_ANIMATED_IMAGE_FRAMES,
  MAX_IMAGE_INPUT_PIXELS,
} from './imageOptimizationService.ts';

const execFileAsync = promisify(execFile);

export const NEWS_GIF_MAX_INPUT_BYTES = 15 * 1024 * 1024; // 15 MiB max uploaded GIF / MP4 loop
export const NEWS_MP4_MAX_OUTPUT_BYTES = 5 * 1024 * 1024; // 5 MiB max stored MP4 size
export const NEWS_MP4_MAX_DIMENSION = 1280;
export const NEWS_MP4_MAX_DURATION_SEC = 30;
export const NEWS_MP4_MAX_INPUT_DURATION_SEC = 180; // Reject excessively long clips before decoding
export const NEWS_MP4_MAX_INPUT_STREAMS = 10;
export const NEWS_MP4_MAX_INPUT_FRAMES = 6000;
export const NEWS_MP4_MAX_FPS = 30;
export const NEWS_MP4_FFMPEG_TIMEOUT_MS = 30_000;
export const NEWS_MP4_FFPROBE_TIMEOUT_MS = 5_000;
export const NEWS_MP4_CONTENT_TYPE = 'video/mp4';
export const MAX_VIDEO_QUEUE_DEPTH = 5;

export type NewsAnimatedSourceType = 'image/gif' | 'image/webp' | 'video/mp4';

// Single-lane bounded sequential conversion queue so concurrent GIF/MP4 uploads
// never spawn parallel ffmpeg processes or exhaust server memory.
let videoQueueTail: Promise<void> = Promise.resolve();
let pendingVideoJobs = 0;

function enqueueVideoConversion<T>(task: () => Promise<T>): Promise<T> {
  if (pendingVideoJobs >= MAX_VIDEO_QUEUE_DEPTH) {
    return Promise.reject(
      new AppError(
        503,
        'Очередь обработки GIF/видео временно переполнена. Попробуйте повторить загрузку через несколько секунд.'
      )
    );
  }
  pendingVideoJobs += 1;
  const runTask = async (): Promise<T> => {
    try {
      return await task();
    } finally {
      pendingVideoJobs = Math.max(0, pendingVideoJobs - 1);
    }
  };
  const result = videoQueueTail.then(runTask, runTask);
  videoQueueTail = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

const VALID_MP4_BRANDS = new Set([
  'isom',
  'iso2',
  'iso3',
  'iso4',
  'iso5',
  'iso6',
  'mp41',
  'mp42',
  'avc1',
  'M4V ',
  'M4VH',
  'M4VP',
  'dash',
  'mp71',
]);

/**
 * Inspects binary magic bytes to verify a buffer is a valid MP4 container
 * (explicitly excluding AVIF/HEIF `ftyp` brands so they stay on the image pipeline).
 */
export function isMp4VideoBuffer(buffer: Buffer): boolean {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  if (
    buffer[4] !== 0x66 || // 'f'
    buffer[5] !== 0x74 || // 't'
    buffer[6] !== 0x79 || // 'y'
    buffer[7] !== 0x70    // 'p'
  ) {
    return false;
  }

  const majorBrand = buffer.subarray(8, 12).toString('ascii');
  if (majorBrand === 'avif' || majorBrand === 'avis' || majorBrand === 'heic' || majorBrand === 'mif1') {
    return false;
  }
  if (VALID_MP4_BRANDS.has(majorBrand)) {
    return true;
  }

  // Also check compatible brands within the ftyp box header (bytes 16..ftypSize)
  const ftypSize = Math.min(buffer.length, buffer.readUInt32BE(0));
  if (ftypSize >= 20 && ftypSize <= 128) {
    for (let offset = 16; offset + 4 <= ftypSize; offset += 4) {
      const compat = buffer.subarray(offset, offset + 4).toString('ascii');
      if (VALID_MP4_BRANDS.has(compat)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Checks whether a buffer is a GIF87a/GIF89a container.
 */
export function isGifBuffer(buffer: Buffer): boolean {
  if (!Buffer.isBuffer(buffer) || buffer.length < 6) return false;
  return (
    buffer[0] === 0x47 && // 'G'
    buffer[1] === 0x49 && // 'I'
    buffer[2] === 0x46 && // 'F'
    buffer[3] === 0x38 && // '8'
    (buffer[4] === 0x37 || buffer[4] === 0x39) && // '7' or '9'
    buffer[5] === 0x61    // 'a'
  );
}

interface AnimatedImageProbeResult {
  pages: number;
  frameWidth: number;
  frameHeight: number;
  needsFpsCap: boolean;
}

async function probeAnimatedImageMetadata(
  buffer: Buffer,
  label: string
): Promise<AnimatedImageProbeResult> {
  let meta: Metadata;
  try {
    meta = await sharp(buffer, {
      animated: true,
      limitInputPixels: MAX_IMAGE_INPUT_PIXELS,
      failOn: 'none',
    }).metadata();
  } catch {
    throw new AppError(
      400,
      `Не удалось прочитать ${label}. Возможно, файл повреждён или превышает допустимое разрешение.`
    );
  }

  const pages = meta.pages ?? 1;
  if (pages > MAX_ANIMATED_IMAGE_FRAMES) {
    throw new AppError(
      400,
      `Анимация содержит слишком много кадров (максимум ${MAX_ANIMATED_IMAGE_FRAMES}).`
    );
  }

  const frameWidth = meta.width ?? 0;
  const frameHeight =
    pages > 1
      ? (meta.pageHeight ?? (meta.height && pages > 0 ? Math.round(meta.height / pages) : 0))
      : (meta.height ?? 0);

  if (frameWidth <= 0 || frameHeight <= 0 || frameWidth * frameHeight > MAX_IMAGE_INPUT_PIXELS) {
    throw new AppError(
      400,
      `${label} имеет недопустимое разрешение (превышен лимит пикселей).`
    );
  }

  // GIF/WebP delays are in milliseconds. Any frame faster than ~33ms (>30fps) needs FPS capping
  // so Safari/iOS H.264 Level 4.0 never rejects 60–100fps loops.
  const delays = Array.isArray(meta.delay) ? meta.delay : [];
  const validDelays = delays.filter((d) => Number.isFinite(d) && d > 0);
  const minDelayMs = validDelays.length > 0 ? Math.min(...validDelays) : 0;
  const needsFpsCap = minDelayMs > 0 && minDelayMs < Math.floor(1000 / NEWS_MP4_MAX_FPS);

  return { pages, frameWidth, frameHeight, needsFpsCap };
}

/**
 * Checks whether a GIF buffer has more than 1 frame (static 1-frame GIFs stay on the WebP image pipeline).
 */
export async function isAnimatedGifBuffer(buffer: Buffer): Promise<boolean> {
  if (!isGifBuffer(buffer)) return false;
  const probe = await probeAnimatedImageMetadata(buffer, 'GIF');
  return probe.pages > 1;
}

/**
 * Checks whether a WebP buffer is multi-frame animated (so animated WebP GIFs can also be converted to MP4).
 */
export async function isAnimatedWebpBuffer(buffer: Buffer): Promise<boolean> {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length < 12 ||
    buffer.subarray(0, 4).toString('ascii') !== 'RIFF' ||
    buffer.subarray(8, 12).toString('ascii') !== 'WEBP'
  ) {
    return false;
  }
  try {
    const meta = await sharp(buffer, {
      animated: true,
      limitInputPixels: MAX_IMAGE_INPUT_PIXELS,
      failOn: 'none',
    }).metadata();
    return (meta.pages ?? 1) > 1;
  } catch {
    return false;
  }
}

/**
 * Detects whether an uploaded buffer should be routed through the silent looping MP4 pipeline
 * (multi-frame GIF animations, animated WebP, or direct MP4 clips).
 * Single-frame static GIFs return null so they go through WebP optimization preserving transparency.
 */
export async function detectNewsAnimatedSourceType(
  buffer: Buffer
): Promise<NewsAnimatedSourceType | null> {
  if (isMp4VideoBuffer(buffer)) {
    return 'video/mp4';
  }
  if (isGifBuffer(buffer)) {
    return (await isAnimatedGifBuffer(buffer)) ? 'image/gif' : null;
  }
  if (await isAnimatedWebpBuffer(buffer)) {
    return 'image/webp';
  }
  return null;
}

function parseFrameRate(raw: unknown): number | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (trimmed.includes('/')) {
    const [numStr, denStr] = trimmed.split('/');
    const num = Number(numStr);
    const den = Number(denStr);
    if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0 || num <= 0) return null;
    return num / den;
  }
  const val = Number(trimmed);
  return Number.isFinite(val) && val > 0 ? val : null;
}

interface Mp4ProbeResult {
  needsFpsCap: boolean;
}

async function probeMp4InputFile(inputPath: string): Promise<Mp4ProbeResult> {
  let stdout: string;
  try {
    const res = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_format',
        '-show_streams',
        '-of',
        'json',
        inputPath,
      ],
      {
        timeout: NEWS_MP4_FFPROBE_TIMEOUT_MS,
        maxBuffer: 1024 * 1024,
      }
    );
    stdout = res.stdout;
  } catch {
    throw new AppError(400, 'Не удалось проверить метаданные MP4. Файл повреждён или некорректен.');
  }

  let parsed: {
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      nb_frames?: string;
      duration?: string;
      avg_frame_rate?: string;
      r_frame_rate?: string;
    }>;
    format?: {
      duration?: string;
      nb_streams?: number;
    };
  };
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new AppError(400, 'Не удалось разобрать метаданные MP4-файла.');
  }

  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  if (streams.length === 0 || streams.length > NEWS_MP4_MAX_INPUT_STREAMS) {
    throw new AppError(400, 'MP4 содержит недопустимое количество потоков.');
  }

  const videoStream = streams.find((s) => s.codec_type === 'video');
  if (!videoStream) {
    throw new AppError(400, 'MP4 не содержит видеопотока.');
  }

  const width = Number(videoStream.width ?? 0);
  const height = Number(videoStream.height ?? 0);
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    width * height > MAX_IMAGE_INPUT_PIXELS
  ) {
    throw new AppError(400, 'Разрешение MP4 превышает допустимый предел.');
  }

  const durationRaw = videoStream.duration ?? parsed.format?.duration;
  const durationSec = durationRaw !== undefined ? Number(durationRaw) : NaN;
  if (Number.isFinite(durationSec) && durationSec > NEWS_MP4_MAX_INPUT_DURATION_SEC) {
    throw new AppError(
      400,
      `Видео слишком длинное (максимум ${NEWS_MP4_MAX_INPUT_DURATION_SEC} сек. для загрузки).`
    );
  }

  const nbFrames = videoStream.nb_frames !== undefined ? Number(videoStream.nb_frames) : NaN;
  if (Number.isFinite(nbFrames) && nbFrames > NEWS_MP4_MAX_INPUT_FRAMES) {
    throw new AppError(400, 'Видео содержит слишком много кадров.');
  }

  const avgFps = parseFrameRate(videoStream.avg_frame_rate);
  const rFps = parseFrameRate(videoStream.r_frame_rate);
  const detectedFps = avgFps ?? rFps;
  const needsFpsCap = detectedFps === null || detectedFps > NEWS_MP4_MAX_FPS;

  return { needsFpsCap };
}

async function runFfmpegCommand(args: string[]): Promise<void> {
  try {
    await execFileAsync('nice', ['-n', '15', 'ffmpeg', ...args], {
      timeout: NEWS_MP4_FFMPEG_TIMEOUT_MS,
      maxBuffer: 2 * 1024 * 1024,
    });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    if (code === 'ENOENT') {
      await execFileAsync('ffmpeg', args, {
        timeout: NEWS_MP4_FFMPEG_TIMEOUT_MS,
        maxBuffer: 2 * 1024 * 1024,
      });
      return;
    }
    throw err;
  }
}

export interface OptimizedNewsVideoResult {
  data: Buffer;
  contentType: 'video/mp4';
  sizeBytes: number;
  originalBytes: number;
}

function buildMp4TranscodeArgs(
  inputPath: string,
  outputPath: string,
  maxDim: number,
  crf: number,
  options?: { capFps?: boolean; compositeDarkBg?: boolean }
): string[] {
  const filters: string[] = [];
  if (options?.capFps) {
    filters.push(`fps=${NEWS_MP4_MAX_FPS}`);
  }
  filters.push(
    `scale='min(${maxDim},iw)':'min(${maxDim},ih)':force_original_aspect_ratio=decrease:flags=lanczos`
  );
  filters.push(`scale='max(2,trunc(iw/2)*2)':'max(2,trunc(ih/2)*2)'`);

  let vf = filters.join(',');
  if (options?.compositeDarkBg) {
    // Composite transparent GIF/WebP frames over the dark card surface (#141418) before yuv420p encoding
    vf = `${vf},format=rgba,split[fg][bg];[bg]drawbox=color=#141418:t=fill,format=rgb24[bg2];[bg2][fg]overlay=shortest=1:format=auto`;
  }

  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    inputPath,
    '-t',
    String(NEWS_MP4_MAX_DURATION_SEC),
    '-an',
    '-sn',
    '-dn',
    '-map_metadata',
    '-1',
    '-vf',
    vf,
    '-c:v',
    'libx264',
    '-profile:v',
    'main',
    '-level',
    '4.0',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    String(crf),
    '-preset',
    'veryfast',
    '-threads',
    '1',
    '-movflags',
    '+faststart',
    '-f',
    'mp4',
    outputPath,
  ];
}

/**
 * Converts an uploaded GIF, animated WebP, or MP4 clip into a compact, silent (`-an`),
 * H.264 `yuv420p` `+faststart` MP4 suitable for seamless muted looping in all browsers.
 */
export async function optimizeNewsAnimationToMp4(
  rawBuffer: Buffer,
  sourceType: NewsAnimatedSourceType
): Promise<OptimizedNewsVideoResult> {
  if (!Buffer.isBuffer(rawBuffer) || rawBuffer.length === 0) {
    throw new AppError(400, 'Файл анимации пустой.');
  }
  if (rawBuffer.length > NEWS_GIF_MAX_INPUT_BYTES) {
    throw new AppError(400, 'Файл GIF/MP4 слишком большой (максимум 15 МБ).');
  }

  return enqueueVideoConversion(async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'news-gif-mp4-'));
    const inputExt = sourceType === 'video/mp4' ? '.mp4' : sourceType === 'image/webp' ? '.webp' : '.gif';
    const inputPath = path.join(tmpDir, `in${inputExt}`);
    const outputPath = path.join(tmpDir, 'out.mp4');

    try {
      let transcodeSourcePath = inputPath;
      let capFps = false;
      const compositeDarkBg = sourceType === 'image/gif' || sourceType === 'image/webp';

      // Validate dimensions, frames, duration & FPS BEFORE invoking ffmpeg decoding
      if (sourceType === 'image/webp') {
        const probe = await probeAnimatedImageMetadata(rawBuffer, 'анимированный WebP');
        capFps = probe.needsFpsCap;
        const gifInputPath = path.join(tmpDir, 'in.gif');
        const gifBuf = await sharp(rawBuffer, {
          animated: true,
          limitInputPixels: MAX_IMAGE_INPUT_PIXELS,
          failOn: 'none',
        })
          .gif()
          .toBuffer();
        fs.writeFileSync(gifInputPath, gifBuf);
        transcodeSourcePath = gifInputPath;
      } else if (sourceType === 'image/gif') {
        const probe = await probeAnimatedImageMetadata(rawBuffer, 'GIF');
        capFps = probe.needsFpsCap;
        fs.writeFileSync(inputPath, rawBuffer);
      } else {
        fs.writeFileSync(inputPath, rawBuffer);
        const mp4Probe = await probeMp4InputFile(inputPath);
        capFps = mp4Probe.needsFpsCap;
      }

      await runFfmpegCommand(
        buildMp4TranscodeArgs(transcodeSourcePath, outputPath, NEWS_MP4_MAX_DIMENSION, 24, {
          capFps,
          compositeDarkBg,
        })
      );

      if (!fs.existsSync(outputPath)) {
        throw new AppError(400, 'Не удалось сконвертировать GIF в MP4.');
      }

      let outBuf = fs.readFileSync(outputPath);

      // If output exceeds 5 MiB, re-encode once with tighter CRF & max 960px to fit storage budget
      if (outBuf.length > NEWS_MP4_MAX_OUTPUT_BYTES) {
        await runFfmpegCommand(
          buildMp4TranscodeArgs(transcodeSourcePath, outputPath, 960, 29, {
            capFps,
            compositeDarkBg,
          })
        );
        outBuf = fs.readFileSync(outputPath);
      }

      if (outBuf.length === 0 || !isMp4VideoBuffer(outBuf)) {
        throw new AppError(400, 'Не удалось сконвертировать GIF в корректный MP4.');
      }

      if (outBuf.length > NEWS_MP4_MAX_OUTPUT_BYTES) {
        throw new AppError(
          400,
          'Сжатое MP4-видео превышает допустимый размер 5 МБ. Попробуйте более короткую гифку.'
        );
      }

      return {
        data: outBuf,
        contentType: NEWS_MP4_CONTENT_TYPE,
        sizeBytes: outBuf.length,
        originalBytes: rawBuffer.length,
      };
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      throw new AppError(
        400,
        'Не удалось обработать GIF/MP4. Проверьте, что файл не повреждён.'
      );
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // Ignore temp cleanup errors
      }
    }
  });
}
