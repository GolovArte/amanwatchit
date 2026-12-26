import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import sharp from 'sharp';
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
export const NEWS_MP4_FFMPEG_TIMEOUT_MS = 30_000;
export const NEWS_MP4_CONTENT_TYPE = 'video/mp4';
export const MAX_VIDEO_QUEUE_DEPTH = 10;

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
 * (GIF animations or direct MP4 clips).
 */
export async function detectNewsAnimatedSourceType(
  buffer: Buffer
): Promise<NewsAnimatedSourceType | null> {
  if (isMp4VideoBuffer(buffer)) {
    return 'video/mp4';
  }
  if (isGifBuffer(buffer)) {
    return 'image/gif';
  }
  if (await isAnimatedWebpBuffer(buffer)) {
    return 'image/webp';
  }
  return null;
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
  crf: number
): string[] {
  const vf = `scale='min(${maxDim},iw)':'min(${maxDim},ih)':force_original_aspect_ratio=decrease:flags=lanczos,scale='max(2,trunc(iw/2)*2)':'max(2,trunc(ih/2)*2)'`;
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
      // Animated WebP is converted to a temporary GIF via sharp first because older ffmpeg builds
      // have incomplete animated WebP demuxing support.
      if (sourceType === 'image/webp') {
        const meta = await sharp(rawBuffer, {
          animated: true,
          limitInputPixels: MAX_IMAGE_INPUT_PIXELS,
          failOn: 'none',
        }).metadata();
        const pages = meta.pages ?? 1;
        if (pages > MAX_ANIMATED_IMAGE_FRAMES) {
          throw new AppError(
            400,
            `Анимация содержит слишком много кадров (максимум ${MAX_ANIMATED_IMAGE_FRAMES}).`
          );
        }
        const gifInputPath = path.join(tmpDir, 'in.gif');
        const gifBuf = await sharp(rawBuffer, {
          animated: true,
          limitInputPixels: MAX_IMAGE_INPUT_PIXELS,
          failOn: 'none',
        })
          .gif()
          .toBuffer();
        fs.writeFileSync(gifInputPath, gifBuf);
        await runFfmpegCommand(
          buildMp4TranscodeArgs(gifInputPath, outputPath, NEWS_MP4_MAX_DIMENSION, 24)
        );
      } else {
        fs.writeFileSync(inputPath, rawBuffer);
        await runFfmpegCommand(
          buildMp4TranscodeArgs(inputPath, outputPath, NEWS_MP4_MAX_DIMENSION, 24)
        );
      }

      if (!fs.existsSync(outputPath)) {
        throw new AppError(400, 'Не удалось сконвертировать GIF в MP4.');
      }

      let outBuf = fs.readFileSync(outputPath);

      // If output exceeds 5 MiB, re-encode once with tighter CRF & max 960px to fit storage budget
      if (outBuf.length > NEWS_MP4_MAX_OUTPUT_BYTES) {
        const compactSource = sourceType === 'image/webp' ? path.join(tmpDir, 'in.gif') : inputPath;
        await runFfmpegCommand(buildMp4TranscodeArgs(compactSource, outputPath, 960, 29));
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
