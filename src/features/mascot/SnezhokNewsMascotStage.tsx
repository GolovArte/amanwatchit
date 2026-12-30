import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  MASCOT_FRAME_MS,
  MASCOT_SPRITE_URLS,
  computeNewsLeftMascotGutterX,
  computeNewsMascotGutterX,
  getNewsMascotDisplaySizePx,
  type MascotSpritePose,
} from './mascotTypes';
import {
  sampleNewsMascotFrame,
  type MascotAnimFrame,
} from './mascotAnimator';
import { SnezhokMascotCanvas, preloadMascotSpritesFor } from './SnezhokMascotCanvas';
import { useMascotEnabled } from './useMascotEnabled';
import { UgolyokCryingOverlay } from './UgolyokCryingOverlay';

export interface SnezhokNewsMascotStageProps {
  /** Whether the News posts feed is active and not occluded by a modal/lightbox */
  active: boolean;
  /** Changes when the user switches feed scale (large / medium / compact) to recompute gutter midpoint */
  layoutVersion: string;
  /** Screen edge from which the mascot enters ('right' for Snezhok, 'left' for Ugolyok) */
  edge?: 'right' | 'left';
  /** Cache key for the mascot sprite set */
  cacheKey?: string;
  /** Sprite URL dictionary for the mascot character */
  spriteUrls?: Record<MascotSpritePose, string>;
  /** When true, displays crying tears and sad New Year quest speech bubbles (used for Ugolyok) */
  cryingMode?: boolean;
  /** Quest progress shown in crying speech bubbles */
  questProgress?: { collected: number; required: number };
}

interface BroomDustParticle {
  id: number;
  kind: 'puff' | 'mote';
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
  delayMs: number;
}

/**
 * Interactive Snezhok mascot stage for the News Feed ("Лента новостей"):
 * - Enters from the right edge of the screen near the vertical center of the page.
 * - Walks right-to-left (at Lucky Roulette hero size: 184px desktop / 138px mobile)
 *   until covering half of the free space between the right edge of the screen and the posts frame.
 * - Sweeps dust with a dedicated 24 FPS broom animation and flying dust clouds/motes.
 * - Stops sweeping, lifts her head toward the news post, widens her eyes in comical amazement,
 *   and remains standing there staring at the post.
 */
export const SnezhokNewsMascotStage: React.FC<SnezhokNewsMascotStageProps> = ({
  active,
  layoutVersion,
  edge = 'right',
  cacheKey = 'snezhok',
  spriteUrls = MASCOT_SPRITE_URLS,
  cryingMode = false,
  questProgress,
}) => {
  const isLeftEdge = edge === 'left';
  const {
    enabled: anyMascotEnabled,
    snezhokEnabled,
    ugolyokEnabled,
    isDesktop,
    prefersReducedMotion,
  } = useMascotEnabled();
  const isUgolyokInstance = cacheKey.startsWith('ugolyok') || isLeftEdge;
  const enabled = isUgolyokInstance
    ? cryingMode
      ? anyMascotEnabled
      : ugolyokEnabled
    : snezhokEnabled;
  const spriteSizePx = getNewsMascotDisplaySizePx(isDesktop);

  const actorRef = useRef<HTMLDivElement | null>(null);
  const dustSeqRef = useRef(0);
  const lastStrokeSpawnedRef = useRef(-1);
  const shockShownRef = useRef(false);
  const timeoutIdsRef = useRef<Set<number>>(new Set());

  const [dustParticles, setDustParticles] = useState<BroomDustParticle[]>([]);
  const [shockGlintVisible, setShockGlintVisible] = useState(false);
  const [staticPoseKey, setStaticPoseKey] = useState(0);

  const clearTrackedTimeouts = useCallback(() => {
    for (const timerId of timeoutIdsRef.current) {
      window.clearTimeout(timerId);
    }
    timeoutIdsRef.current.clear();
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, delayMs: number) => {
    const timerId = window.setTimeout(() => {
      timeoutIdsRef.current.delete(timerId);
      fn();
    }, delayMs);
    timeoutIdsRef.current.add(timerId);
    return timerId;
  }, []);

  useEffect(() => {
    if (!enabled || !active) {
      clearTrackedTimeouts();
      setDustParticles([]);
      setShockGlintVisible(false);
    }
  }, [enabled, active, clearTrackedTimeouts]);

  useEffect(() => {
    return () => {
      clearTrackedTimeouts();
    };
  }, [clearTrackedTimeouts]);

  const animFrameRef = useRef<MascotAnimFrame>({
    pose: prefersReducedMotion ? 'gaze_shock' : 'broom_walk_1',
    frameIndex: 0,
    sitLegSwingDeg: 0,
    sitUpperTiltDeg: 0,
    seatAnchorRatio: 0.96,
    bodyOffsetX: 0,
    bodyOffsetY: 0,
    bodyRotateDeg: 0,
    bodyScaleX: 1,
    bodyScaleY: 1,
  });

  // Live layout metrics (off-screen startX -> midpoint stopX of respective free gutter -> mid-page centerY)
  const layoutRef = useRef<{ startX: number; stopX: number; centerY: number }>({
    startX:
      typeof window !== 'undefined'
        ? isLeftEdge
          ? -spriteSizePx * 0.62
          : window.innerWidth + spriteSizePx * 0.62
        : isLeftEdge
          ? -120
          : 1400,
    stopX:
      typeof window !== 'undefined'
        ? isLeftEdge
          ? spriteSizePx * 0.65
          : window.innerWidth - spriteSizePx * 0.65
        : isLeftEdge
          ? 120
          : 1180,
    centerY:
      typeof window !== 'undefined'
        ? Math.round(window.innerHeight * 0.5 + spriteSizePx * 0.44)
        : 440,
  });

  const measureLayout = useCallback(() => {
    if (typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const postsEl = document.querySelector<HTMLElement>('[data-mascot-news-posts-container="true"]');
    const fallbackWidth = Math.min(vw - 32, 768);

    if (isLeftEdge) {
      const postsLeft = postsEl
        ? postsEl.getBoundingClientRect().left
        : (vw - fallbackWidth) * 0.5;
      layoutRef.current = {
        startX: Math.round(-spriteSizePx * 0.62),
        stopX: computeNewsLeftMascotGutterX(postsLeft, vw, spriteSizePx),
        centerY: Math.round(vh * 0.5 + spriteSizePx * 0.44),
      };
      return;
    }

    const postsRight = postsEl
      ? postsEl.getBoundingClientRect().right
      : (vw + fallbackWidth) * 0.5;

    layoutRef.current = {
      startX: Math.round(vw + spriteSizePx * 0.62),
      stopX: computeNewsMascotGutterX(postsRight, vw, spriteSizePx),
      centerY: Math.round(vh * 0.5 + spriteSizePx * 0.44),
    };
  }, [isLeftEdge, spriteSizePx]);

  useEffect(() => {
    if (!enabled || !active) return;
    preloadMascotSpritesFor(cacheKey, spriteUrls);
  }, [enabled, active, cacheKey, spriteUrls]);

  useEffect(() => {
    if (!enabled || !active) return;
    measureLayout();
    const onResize = () => measureLayout();
    window.addEventListener('resize', onResize, { passive: true });
    // Re-measure one frame later in case CSS layout scale settled asynchronously
    const rafId = window.requestAnimationFrame(measureLayout);
    return () => {
      window.removeEventListener('resize', onResize);
      window.cancelAnimationFrame(rafId);
    };
  }, [enabled, active, layoutVersion, measureLayout]);

  const spawnSweepDustBurst = useCallback((actorX: number, actorY: number, sizePx: number) => {
    // Broom bristles sweep ahead of the mascot toward the posts column
    const dir = isLeftEdge ? 1 : -1;
    const originX = actorX + dir * sizePx * 0.28;
    const originY = actorY - sizePx * 0.08;

    const batch: BroomDustParticle[] = [
      // 3 billowing soft dust puffs sweeping forward and gently rising
      {
        id: ++dustSeqRef.current,
        kind: 'puff',
        x: originX,
        y: originY,
        dx: dir * (42 + Math.random() * 26),
        dy: -(12 + Math.random() * 18),
        size: Math.round(sizePx * 0.145),
        delayMs: 0,
      },
      {
        id: ++dustSeqRef.current,
        kind: 'puff',
        x: originX - dir * 6,
        y: originY - 4,
        dx: dir * (56 + Math.random() * 34),
        dy: -(20 + Math.random() * 24),
        size: Math.round(sizePx * 0.115),
        delayMs: 45,
      },
      {
        id: ++dustSeqRef.current,
        kind: 'puff',
        x: originX + dir * 6,
        y: originY + 2,
        dx: dir * (34 + Math.random() * 22),
        dy: -(8 + Math.random() * 14),
        size: Math.round(sizePx * 0.095),
        delayMs: 90,
      },
      // 5 crisp pixel dust motes & tiny swept specks flying out in a fan arc
      ...Array.from({ length: 5 }, (_, idx) => ({
        id: ++dustSeqRef.current,
        kind: 'mote' as const,
        x: originX + (idx - 2) * 5,
        y: originY - idx * 2,
        dx: dir * (52 + idx * 14 + Math.random() * 26),
        dy: -(18 + (idx % 3) * 14 + Math.random() * 18),
        size: 4 + (idx % 3) * 2,
        delayMs: idx * 28,
      })),
    ];

    setDustParticles((prev) => [...prev.slice(-24), ...batch]);
    const batchIds = new Set(batch.map((p) => p.id));
    scheduleTimeout(() => {
      setDustParticles((prev) => prev.filter((p) => !batchIds.has(p.id)));
    }, 950);
  }, [isLeftEdge, scheduleTimeout]);

  // Main strict 24 FPS choreography loop
  useEffect(() => {
    if (!enabled || !active) return;

    measureLayout();
    clearTrackedTimeouts();
    lastStrokeSpawnedRef.current = -1;
    shockShownRef.current = false;
    setShockGlintVisible(false);
    setDustParticles([]);

    let rafId = 0;
    let disposed = false;
    let startTimeMs: number | null = null;
    let hiddenAtMs: number | null = null;
    let lastDrawnFrameIndex = -1;

    const edgeSign = isLeftEdge ? -1 : 1;
    const applyTransform = (x: number, y: number, frame: MascotAnimFrame) => {
      const node = actorRef.current;
      if (!node) return;
      node.style.transform = `translate3d(${(x + frame.bodyOffsetX * edgeSign).toFixed(1)}px, ${(y + frame.bodyOffsetY).toFixed(1)}px, 0) translate3d(-50%, -100%, 0) rotate(${(frame.bodyRotateDeg * edgeSign).toFixed(2)}deg) scale(${frame.bodyScaleX.toFixed(3)}, ${frame.bodyScaleY.toFixed(3)})`;
    };

    // Place initial frame immediately before first paint so she enters smoothly from off-screen right
    const initial = sampleNewsMascotFrame(0, prefersReducedMotion);
    animFrameRef.current = initial.frame;
    const { startX: initStartX, stopX: initStopX, centerY: initCenterY } = layoutRef.current;
    applyTransform(
      initStartX + (initStopX - initStartX) * initial.walkProgress,
      initCenterY,
      initial.frame
    );

    if (prefersReducedMotion) {
      setStaticPoseKey((k) => k + 1);
      return () => {
        clearTrackedTimeouts();
      };
    }

    const tick = (nowMs: number) => {
      if (disposed || (typeof document !== 'undefined' && document.hidden)) {
        rafId = 0;
        return;
      }

      if (startTimeMs === null) {
        startTimeMs = nowMs;
      }

      const elapsedMs = nowMs - startTimeMs;
      const sample = sampleNewsMascotFrame(elapsedMs, false);

      if (sample.frame.frameIndex !== lastDrawnFrameIndex) {
        lastDrawnFrameIndex = sample.frame.frameIndex;
        animFrameRef.current = sample.frame;

        const { startX, stopX, centerY } = layoutRef.current;
        const currentX = startX + (stopX - startX) * sample.walkProgress;
        applyTransform(currentX, centerY, sample.frame);

        // Emit broom sweeping dust clouds right on each forward push stroke
        if (
          sample.sweepStrokeIndex >= 0 &&
          sample.sweepStrokeIndex !== lastStrokeSpawnedRef.current
        ) {
          lastStrokeSpawnedRef.current = sample.sweepStrokeIndex;
          spawnSweepDustBurst(currentX, centerY, spriteSizePx);
        }

        // Trigger crisp non-text wide-eyed surprise glint once as eyes widen
        if (sample.shockPopActive && !shockShownRef.current) {
          shockShownRef.current = true;
          setShockGlintVisible(true);
          scheduleTimeout(() => {
            setShockGlintVisible(false);
          }, 680);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (disposed || rafId !== 0) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      rafId = window.requestAnimationFrame(tick);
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
        if (hiddenAtMs === null) {
          hiddenAtMs = performance.now();
        }
        stopLoop();
      } else {
        if (hiddenAtMs !== null && startTimeMs !== null) {
          startTimeMs += Math.max(0, performance.now() - hiddenAtMs);
        }
        hiddenAtMs = null;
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
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      clearTrackedTimeouts();
    };
  }, [
    enabled,
    active,
    isLeftEdge,
    prefersReducedMotion,
    spriteSizePx,
    measureLayout,
    spawnSweepDustBurst,
    scheduleTimeout,
    clearTrackedTimeouts,
  ]);

  // Keep position snapped cleanly when window resizes or feed scale switches after she's already stopped
  useEffect(() => {
    if (!enabled || !active) return;
    const edgeSign = isLeftEdge ? -1 : 1;
    const syncStaticPos = () => {
      measureLayout();
      const node = actorRef.current;
      if (!node) return;
      const frame = animFrameRef.current;
      if (frame.pose === 'gaze_shock' || frame.pose === 'gaze_normal' || frame.pose === 'sweep_1' || frame.pose === 'sweep_2') {
        const { stopX, centerY } = layoutRef.current;
        node.style.transform = `translate3d(${(stopX + frame.bodyOffsetX * edgeSign).toFixed(1)}px, ${(centerY + frame.bodyOffsetY).toFixed(1)}px, 0) translate3d(-50%, -100%, 0) rotate(${(frame.bodyRotateDeg * edgeSign).toFixed(2)}deg) scale(${frame.bodyScaleX.toFixed(3)}, ${frame.bodyScaleY.toFixed(3)})`;
      }
    };
    const timer = window.setTimeout(syncStaticPos, Math.round(MASCOT_FRAME_MS * 2));
    return () => window.clearTimeout(timer);
  }, [enabled, active, isLeftEdge, layoutVersion, measureLayout]);

  if (!enabled || !active) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[36] pointer-events-none select-none overflow-hidden"
    >
      {/* Flying broom dust puffs & crisp pixel dust motes emitted from under the broom bristles */}
      {dustParticles.map((p) => (
        <div
          key={p.id}
          className={
            p.kind === 'puff'
              ? 'mascot-broom-dust-puff fixed rounded-full pointer-events-none'
              : 'mascot-broom-dust-mote fixed rounded-[2px] pointer-events-none'
          }
          style={
            {
              left: `${p.x}px`,
              top: `${p.y}px`,
              width: `${p.size}px`,
              height: `${p.size}px`,
              animationDelay: `${p.delayMs}ms`,
              background:
                p.kind === 'puff'
                  ? 'radial-gradient(circle at 40% 40%, rgba(240, 232, 214, 0.88) 0%, rgba(196, 184, 162, 0.52) 58%, rgba(140, 130, 114, 0) 100%)'
                  : 'rgba(232, 214, 176, 0.92)',
              boxShadow:
                p.kind === 'mote'
                  ? '0 0 6px rgba(212, 168, 83, 0.45)'
                  : '0 0 10px rgba(226, 214, 190, 0.25)',
              '--dust-dx': `${p.dx.toFixed(1)}px`,
              '--dust-dy': `${p.dy.toFixed(1)}px`,
            } as React.CSSProperties
          }
        />
      ))}

      {/* Snezhok Actor Container (bottom-center anchored, facing left toward the news posts) */}
      <div
        ref={actorRef}
        className="fixed top-0 left-0 origin-bottom will-change-transform"
        style={{
          width: `${spriteSizePx}px`,
          height: `${spriteSizePx}px`,
        }}
      >
        {/* Grounded soft contact shadow under boots */}
        <div
          className="absolute left-1/2 -translate-x-1/2 bottom-[2px] rounded-full bg-black/55 blur-[4px]"
          style={{
            width: `${Math.round(spriteSizePx * 0.48)}px`,
            height: `${Math.round(spriteSizePx * 0.08)}px`,
          }}
        />

        {/* Crisp non-text anime surprise glint lines radiating toward the posts as her eyes widen in amazement */}
        {shockGlintVisible && (
          <svg
            viewBox="0 0 64 64"
            className="mascot-shock-glint absolute pointer-events-none"
            style={{
              ...(isLeftEdge
                ? { right: `${Math.round(spriteSizePx * 0.02)}px`, transform: 'scaleX(-1)' }
                : { left: `${Math.round(spriteSizePx * 0.02)}px` }),
              top: `${Math.round(spriteSizePx * 0.02)}px`,
              width: `${Math.round(spriteSizePx * 0.34)}px`,
              height: `${Math.round(spriteSizePx * 0.34)}px`,
              filter: 'drop-shadow(0 0 6px rgba(253, 224, 71, 0.85))',
            }}
          >
            <path
              d="M36 44 L14 26"
              stroke="#FEF08A"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <path
              d="M44 34 L34 10"
              stroke="#FFFFFF"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <path
              d="M30 52 L8 46"
              stroke="#F59E0B"
              strokeWidth="4"
              strokeLinecap="round"
            />
          </svg>
        )}

        {/* Native 320x320 supersampled 24 FPS mascot canvas (facing toward the news posts column) */}
        <SnezhokMascotCanvas
          frameRef={animFrameRef}
          facingLeft={!isLeftEdge}
          sizePx={spriteSizePx}
          staticPoseKey={staticPoseKey}
          cacheKey={cacheKey}
          spriteUrls={spriteUrls}
        />

        {cryingMode && (
          <UgolyokCryingOverlay
            variant="news"
            collectedCount={questProgress?.collected ?? 0}
            requiredClues={questProgress?.required ?? 7}
            bubbleAlign={isLeftEdge ? 'left' : 'right'}
          />
        )}
      </div>
    </div>
  );
};
