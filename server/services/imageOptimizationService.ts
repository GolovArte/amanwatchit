import sharp, { type Metadata, type OutputInfo } from 'sharp';
import { AppError } from '../core/errors.ts';
import {
  detectRasterImageContentType,
  type AllowedRasterMimeType,
} from './shopImageCacheService.ts';

// Constrain libvips concurrency and cache so image conversion never spikes server RAM/CPU
sharp.concurrency(2);
sharp.cache({ memory: 32, files: 10, items: 50 });

export const OPTIMIZED_IMAGE_MAX_DIMENSION = 1600;
export const OPTIMIZED_WEBP_QUALITY = 80;
export const OPTIMIZED_WEBP_EFFORT = 4;
export const MAX_IMAGE_INPUT_PIXELS = 40_000_000; // 40 MP cap against decompression bombs
export const MAX_ANIMATED_IMAGE_FRAMES = 250; // Caps CPU/RAM for huge multi-frame GIFs

export interface OptimizedImageResult {
  data: Buffer;
  contentType: AllowedRasterMimeType;
  sizeBytes: number;
  originalBytes: number;
  converted: boolean;
  isAnimated: boolean;
  width: number | null;
  height: number | null;
}

/**
 * Validates raster magic bytes and converts PNG, JPEG, WebP, GIF, and AVIF images
 * into balanced WebP (max 1600px on longest side, quality 80, preserving alpha
 * and animation while stripping EXIF/GPS metadata).
 */
export async function optimizeRasterImageToWebp(
  rawBuffer: Buffer,
  options?: {
    maxDimension?: number;
    quality?: number;
  }
): Promise<OptimizedImageResult> {
  if (!Buffer.isBuffer(rawBuffer) || rawBuffer.length === 0) {
    throw new AppError(400, 'Файл изображения пустой.');
  }

  const detectedMime = detectRasterImageContentType(rawBuffer);
  if (!detectedMime) {
    throw new AppError(
      400,
      'Поддерживаются только растровые изображения PNG, JPEG, WebP, GIF или AVIF.'
    );
  }

  const maxDim = options?.maxDimension ?? OPTIMIZED_IMAGE_MAX_DIMENSION;
  const quality = options?.quality ?? OPTIMIZED_WEBP_QUALITY;

  let metadata: Metadata;
  try {
    metadata = await sharp(rawBuffer, {
      animated: true,
      limitInputPixels: MAX_IMAGE_INPUT_PIXELS,
      failOn: 'error',
    }).metadata();
  } catch {
    throw new AppError(
      400,
      'Не удалось обработать изображение. Возможно, файл повреждён или превышает допустимое разрешение.'
    );
  }

  const pages = metadata.pages ?? 1;
  const isAnimated = pages > 1;
  if (isAnimated && pages > MAX_ANIMATED_IMAGE_FRAMES) {
    throw new AppError(
      400,
      `Анимированное изображение содержит слишком много кадров (максимум ${MAX_ANIMATED_IMAGE_FRAMES}).`
    );
  }

  const frameWidth = metadata.width ?? null;
  const frameHeight = isAnimated
    ? (metadata.pageHeight ??
        (metadata.height && pages > 0 ? Math.round(metadata.height / pages) : null))
    : (metadata.height ?? null);

  // Account for EXIF 90/270-degree orientation on static images when checking bounds
  const orientation = !isAnimated ? (metadata.orientation ?? 1) : 1;
  const swappedDims = orientation >= 5 && orientation <= 8;
  const orientedWidth = swappedDims ? frameHeight : frameWidth;
  const orientedHeight = swappedDims ? frameWidth : frameHeight;

  const needsResize =
    (orientedWidth !== null && orientedWidth > maxDim) ||
    (orientedHeight !== null && orientedHeight > maxDim);

  let pipeline = sharp(rawBuffer, {
    animated: isAnimated,
    limitInputPixels: MAX_IMAGE_INPUT_PIXELS,
    failOn: 'error',
  });

  // Auto-orient static photos before EXIF metadata is stripped
  if (!isAnimated) {
    pipeline = pipeline.rotate();
  }

  if (needsResize) {
    if (isAnimated && frameWidth && frameHeight) {
      // Scale width proportionally so libvips preserves per-frame pageHeight accurately
      const scale = Math.min(maxDim / frameWidth, maxDim / frameHeight);
      const targetWidth = Math.max(1, Math.round(frameWidth * scale));
      pipeline = pipeline.resize({
        width: targetWidth,
        withoutEnlargement: true,
      });
    } else {
      pipeline = pipeline.resize({
        width: maxDim,
        height: maxDim,
        fit: 'inside',
        withoutEnlargement: true,
      });
    }
  }

  let outputBuffer: Buffer;
  let outputInfo: OutputInfo;
  try {
    const rendered = await pipeline
      .webp({
        quality,
        effort: OPTIMIZED_WEBP_EFFORT,
        smartSubsample: true,
        ...(isAnimated ? { loop: metadata.loop ?? 0 } : {}),
      })
      .toBuffer({ resolveWithObject: true });
    outputBuffer = rendered.data;
    outputInfo = rendered.info;
  } catch {
    throw new AppError(
      400,
      'Не удалось сконвертировать изображение в WebP. Попробуйте другой файл.'
    );
  }

  // If the uploaded image was already WebP within dimension bounds, has no EXIF/XMP/IPTC metadata
  // or rotation orientation to strip/apply, and re-encoding didn't shrink it, keep the original buffer.
  const hasMetadata = Boolean(
    metadata.exif ||
      metadata.xmp ||
      metadata.iptc ||
      (metadata.orientation && metadata.orientation !== 1)
  );
  if (
    detectedMime === 'image/webp' &&
    !needsResize &&
    !hasMetadata &&
    outputBuffer.length >= rawBuffer.length
  ) {
    return {
      data: rawBuffer,
      contentType: 'image/webp',
      sizeBytes: rawBuffer.length,
      originalBytes: rawBuffer.length,
      converted: false,
      isAnimated,
      width: orientedWidth,
      height: orientedHeight,
    };
  }

  return {
    data: outputBuffer,
    contentType: 'image/webp',
    sizeBytes: outputBuffer.length,
    originalBytes: rawBuffer.length,
    converted: true,
    isAnimated,
    width: outputInfo.width ?? orientedWidth,
    height: isAnimated && outputInfo.pageHeight ? outputInfo.pageHeight : (outputInfo.height ?? orientedHeight),
  };
}
