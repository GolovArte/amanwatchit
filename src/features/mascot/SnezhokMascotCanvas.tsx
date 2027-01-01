import React, { useEffect, useRef, useState } from 'react';
import {
  MASCOT_SPRITE_URLS,
  type MascotSpritePose,
} from './mascotTypes';
import type { MascotAnimFrame } from './mascotAnimator';

export interface SnezhokMascotCanvasProps {
  /** Ref holding the latest 24 FPS sampled animation frame (read directly on canvas draw without React re-renders). */
  frameRef: React.RefObject<MascotAnimFrame>;
  /** Horizontal flip (right edge = false, left edge = true). */
  facingLeft: boolean;
  /** Visual CSS pixel size (width & height). */
  sizePx: number;
  /** Optional key to trigger a static redraw under prefers-reduced-motion when frameRef mutates. */
  staticPoseKey?: string | number;
  /** Optional cache key for character sprite sheets (defaults to 'snezhok'). */
  cacheKey?: string;
  /** Optional custom sprite URL map (defaults to Snezhok's MASCOT_SPRITE_URLS). */
  spriteUrls?: Record<MascotSpritePose, string>;
  /** Pause canvas animation loop (e.g. while hidden behind active emulator). */
  paused?: boolean;
  className?: string;
}

/**
 * Full native 320x320 resolution matching every processed mascot PNG 1:1.
 * Supersampled down cleanly to 92px (cards/modal) or 184px (roulette) so every frame
 * is identically razor-sharp with zero low-res blur and zero strip-slicing flashes.
 */
const CANVAS_RES = 320;

interface CachedMascotSprite {
  img: HTMLImageElement;
  bitmap: ImageBitmap | null;
}

const spriteCaches = new Map<string, Map<MascotSpritePose, CachedMascotSprite>>();
const preloadStartedKeys = new Set<string>();

function getOrCreateCache(cacheKey: string): Map<MascotSpritePose, CachedMascotSprite> {
  let cache = spriteCaches.get(cacheKey);
  if (!cache) {
    cache = new Map<MascotSpritePose, CachedMascotSprite>();
    spriteCaches.set(cacheKey, cache);
  }
  return cache;
}

function getReadySpriteSource(
  entry: CachedMascotSprite | undefined
): { source: CanvasImageSource; width: number; height: number; isBitmap: boolean } | null {
  if (!entry) return null;
  if (entry.bitmap && entry.bitmap.width > 0 && entry.bitmap.height > 0) {
    return {
      source: entry.bitmap,
      width: entry.bitmap.width,
      height: entry.bitmap.height,
      isBitmap: true,
    };
  }
  if (entry.img.complete && entry.img.naturalWidth > 0 && entry.img.naturalHeight > 0) {
    return {
      source: entry.img,
      width: entry.img.naturalWidth,
      height: entry.img.naturalHeight,
      isBitmap: false,
    };
  }
  return null;
}

function promoteToImageBitmap(entry: CachedMascotSprite): void {
  if (entry.bitmap || typeof createImageBitmap !== 'function') return;
  if (!entry.img.complete || entry.img.naturalWidth <= 0) return;
  createImageBitmap(entry.img)
    .then((bmp) => {
      if (!entry.bitmap) {
        entry.bitmap = bmp;
      } else {
        bmp.close();
      }
    })
    .catch(() => {
      // Fallback seamlessly to the loaded HTMLImageElement
    });
}

export function preloadMascotSpritesFor(
  cacheKey: string,
  spriteUrls: Record<MascotSpritePose, string>
): void {
  if (preloadStartedKeys.has(cacheKey) || typeof Image === 'undefined') return;
  preloadStartedKeys.add(cacheKey);
  const cache = getOrCreateCache(cacheKey);
  (Object.entries(spriteUrls) as [MascotSpritePose, string][]).forEach(([pose, url]) => {
    const img = new Image();
    img.decoding = 'sync';
    const entry: CachedMascotSprite = { img, bitmap: null };
    img.addEventListener(
      'load',
      () => {
        promoteToImageBitmap(entry);
      },
      { once: true }
    );
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
      promoteToImageBitmap(entry);
    }
    cache.set(pose, entry);
  });
}

export function preloadMascotSprites(): void {
  preloadMascotSpritesFor('snezhok', MASCOT_SPRITE_URLS);
}

/**
 * Draws the mascot frame at native 320x320 clarity.
 * When sitting on a lot card, pivots the dangling legs gently around the hip joint (y = 64%)
 * while keeping the upper body, face, hair, and resting hands 100% solid and razor-sharp.
 */
function drawCrispMascotFrame(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  frame: MascotAnimFrame
): void {
  if (srcWidth <= 0 || srcHeight <= 0) return;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const isSitting = frame.seatAnchorRatio < 0.8;

  if (isSitting && (Math.abs(frame.sitLegSwingDeg) > 0.05 || Math.abs(frame.sitUpperTiltDeg) > 0.05)) {
    const splitY = Math.round(CANVAS_RES * frame.seatAnchorRatio); // ~205px (hips & resting palms line)
    const pivotX = CANVAS_RES * 0.52;

    // 1. Lower dangling striped legs (y = splitY .. 320) pivoted smoothly from the hips!
    ctx.save();
    ctx.translate(pivotX, splitY);
    ctx.rotate((frame.sitLegSwingDeg * Math.PI) / 180);
    ctx.translate(-pivotX, -splitY);
    ctx.drawImage(
      source,
      0,
      splitY - 2,
      srcWidth,
      srcHeight - (splitY - 2),
      0,
      splitY - 2,
      CANVAS_RES,
      CANVAS_RES - (splitY - 2)
    );
    ctx.restore();

    // 2. Solid un-sliced upper body + skirt + resting palms (y = 0 .. splitY + 4) — zero sharpness flashes!
    ctx.save();
    ctx.translate(pivotX, splitY);
    ctx.rotate((frame.sitUpperTiltDeg * Math.PI) / 180);
    ctx.translate(-pivotX, -splitY);
    ctx.drawImage(
      source,
      0,
      0,
      srcWidth,
      splitY + 4,
      0,
      0,
      CANVAS_RES,
      splitY + 4
    );
    ctx.restore();
    return;
  }

  // All standing, leaning, jumping, hand-pressing, running, and roulette reaction poses:
  // 100% solid single draw at full 320x320 native resolution!
  ctx.drawImage(source, 0, 0, CANVAS_RES, CANVAS_RES);
}

/**
 * Crisp 320x320 supersampled 24 FPS canvas renderer for Snezhok the site mascot.
 */
export const SnezhokMascotCanvas: React.FC<SnezhokMascotCanvasProps> = ({
  frameRef,
  facingLeft,
  sizePx,
  staticPoseKey,
  cacheKey = 'snezhok',
  spriteUrls = MASCOT_SPRITE_URLS,
  paused = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const facingLeftRef = useRef<boolean>(facingLeft);
  facingLeftRef.current = facingLeft;
  const reducedRedrawRef = useRef<(() => void) | null>(null);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  useEffect(() => {
    preloadMascotSpritesFor(cacheKey, spriteUrls);
  }, [cacheKey, spriteUrls]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };
    setPrefersReducedMotion(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastDrawnKey = '';
    let hasDrawnOnce = false;
    let disposed = false;
    let pendingLoadImg: HTMLImageElement | null = null;
    let pendingLoadHandler: (() => void) | null = null;

    const detachImageLoad = () => {
      if (pendingLoadImg && pendingLoadHandler) {
        pendingLoadImg.removeEventListener('load', pendingLoadHandler);
      }
      pendingLoadImg = null;
      pendingLoadHandler = null;
    };

    const drawCurrentFrame = (force = false) => {
      if (disposed) return;
      const frame = frameRef.current;
      if (!frame) return;

      const cache = getOrCreateCache(cacheKey);
      const entry = cache.get(frame.pose);
      let ready = getReadySpriteSource(entry);

      // Never wipe the canvas blank while waiting for a newly switched sprite pose to finish loading/decoding.
      if (!ready) {
        if (entry && entry.img && pendingLoadImg !== entry.img) {
          detachImageLoad();
          pendingLoadImg = entry.img;
          pendingLoadHandler = () => {
            detachImageLoad();
            promoteToImageBitmap(entry);
            drawCurrentFrame(true);
          };
          entry.img.addEventListener('load', pendingLoadHandler, { once: true });
        }
        if (!hasDrawnOnce) {
          ctx.clearRect(0, 0, CANVAS_RES, CANVAS_RES);
        }
        return;
      }

      const drawKey = `${cacheKey}:${frame.frameIndex}:${frame.pose}:${facingLeftRef.current ? 1 : 0}:${ready.isBitmap ? 'b' : 'i'}`;

      if (!force && drawKey === lastDrawnKey) return;

      const renderWith = (
        src: { source: CanvasImageSource; width: number; height: number }
      ) => {
        ctx.clearRect(0, 0, CANVAS_RES, CANVAS_RES);
        ctx.save();
        const shouldFlip = frame.flipXOverride ?? facingLeftRef.current;
        if (shouldFlip) {
          ctx.translate(CANVAS_RES, 0);
          ctx.scale(-1, 1);
        }
        drawCrispMascotFrame(ctx, src.source, src.width, src.height, frame);
        ctx.restore();
      };

      try {
        renderWith(ready);
        lastDrawnKey = drawKey;
        hasDrawnOnce = true;
      } catch {
        // Recover immediately if an ImageBitmap was evicted or closed by the browser.
        if (entry && ready.isBitmap) {
          entry.bitmap = null;
          ready = getReadySpriteSource(entry);
          if (ready) {
            try {
              renderWith(ready);
              lastDrawnKey = `${cacheKey}:${frame.frameIndex}:${frame.pose}:${facingLeftRef.current ? 1 : 0}:i`;
              hasDrawnOnce = true;
            } catch {
              // Retry on next frame
            }
          }
        }
      }
    };

    if (prefersReducedMotion || paused) {
      reducedRedrawRef.current = () => drawCurrentFrame(true);
      if (!paused) {
        drawCurrentFrame(true);
      }
      return () => {
        disposed = true;
        reducedRedrawRef.current = null;
        detachImageLoad();
      };
    }

    reducedRedrawRef.current = null;
    drawCurrentFrame(true);

    const drawLoop = () => {
      if (disposed || (typeof document !== 'undefined' && document.hidden)) {
        rafId = 0;
        return;
      }
      drawCurrentFrame(false);
      rafId = window.requestAnimationFrame(drawLoop);
    };

    const startLoop = () => {
      if (disposed || rafId !== 0) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      rafId = window.requestAnimationFrame(drawLoop);
    };

    const stopLoop = () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        stopLoop();
      } else {
        lastDrawnKey = '';
        drawCurrentFrame(true);
        startLoop();
      }
    };

    startLoop();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      disposed = true;
      stopLoop();
      detachImageLoad();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [frameRef, cacheKey, spriteUrls, prefersReducedMotion, paused]);

  useEffect(() => {
    if (prefersReducedMotion) {
      reducedRedrawRef.current?.();
    }
  }, [facingLeft, staticPoseKey, prefersReducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      width={CANVAS_RES}
      height={CANVAS_RES}
      style={{
        width: `${sizePx}px`,
        height: `${sizePx}px`,
        imageRendering: 'auto',
      }}
      className={`block drop-shadow-[0_6px_12px_rgba(0,0,0,0.78)] ${className}`}
    />
  );
};
