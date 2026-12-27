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
  className?: string;
}

/**
 * Full native 320x320 resolution matching every processed mascot PNG 1:1.
 * Supersampled down cleanly to 92px (cards/modal) or 184px (roulette) so every frame
 * is identically razor-sharp with zero low-res blur and zero strip-slicing flashes.
 */
const CANVAS_RES = 320;

const imageCache = new Map<MascotSpritePose, HTMLImageElement>();
let preloadStarted = false;

export function preloadMascotSprites(): void {
  if (preloadStarted || typeof Image === 'undefined') return;
  preloadStarted = true;
  (Object.entries(MASCOT_SPRITE_URLS) as [MascotSpritePose, string][]).forEach(([pose, url]) => {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    imageCache.set(pose, img);
  });
}

/**
 * Draws the mascot frame at native 320x320 clarity.
 * When sitting on a lot card, pivots the dangling legs gently around the hip joint (y = 64%)
 * while keeping the upper body, face, hair, and resting hands 100% solid and razor-sharp.
 */
function drawCrispMascotFrame(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  frame: MascotAnimFrame
): void {
  if (!img.complete || img.naturalWidth === 0) return;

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
      img,
      0,
      splitY - 2,
      img.naturalWidth,
      img.naturalHeight - (splitY - 2),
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
      img,
      0,
      0,
      img.naturalWidth,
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
  ctx.drawImage(img, 0, 0, CANVAS_RES, CANVAS_RES);
}

/**
 * Crisp 320x320 supersampled 24 FPS canvas renderer for Snezhok the site mascot.
 */
export const SnezhokMascotCanvas: React.FC<SnezhokMascotCanvasProps> = ({
  frameRef,
  facingLeft,
  sizePx,
  staticPoseKey,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const facingLeftRef = useRef<boolean>(facingLeft);
  facingLeftRef.current = facingLeft;

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  useEffect(() => {
    preloadMascotSprites();
  }, []);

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

      const primaryImg = imageCache.get(frame.pose);
      const primaryLoaded =
        primaryImg && primaryImg.complete && primaryImg.naturalWidth > 0 ? 1 : 0;
      const drawKey = `${frame.frameIndex}:${frame.pose}:${facingLeftRef.current ? 1 : 0}:${primaryLoaded}`;

      if (force || drawKey !== lastDrawnKey) {
        lastDrawnKey = drawKey;
        ctx.clearRect(0, 0, CANVAS_RES, CANVAS_RES);

        ctx.save();
        const shouldFlip = frame.flipXOverride ?? facingLeftRef.current;
        if (shouldFlip) {
          ctx.translate(CANVAS_RES, 0);
          ctx.scale(-1, 1);
        }

        if (primaryImg) {
          drawCrispMascotFrame(ctx, primaryImg, frame);
        }
        ctx.restore();
      }

      if (prefersReducedMotion && primaryImg && !primaryLoaded && pendingLoadImg !== primaryImg) {
        detachImageLoad();
        pendingLoadImg = primaryImg;
        pendingLoadHandler = () => {
          detachImageLoad();
          drawCurrentFrame(true);
        };
        primaryImg.addEventListener('load', pendingLoadHandler, { once: true });
      }
    };

    if (prefersReducedMotion) {
      drawCurrentFrame(true);
      return () => {
        disposed = true;
        detachImageLoad();
      };
    }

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
  }, [frameRef, facingLeft, sizePx, staticPoseKey, prefersReducedMotion]);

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
