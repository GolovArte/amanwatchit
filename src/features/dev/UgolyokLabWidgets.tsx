import React, { memo, useEffect, useRef, useState, type RefObject } from 'react';
import {
  MASCOT_ANIMATION_FPS,
  MASCOT_RUN_POSES,
  getNewsMascotDisplaySizePx,
  type MascotSpritePose,
} from '../mascot/mascotTypes';
import type { MascotAnimFrame } from '../mascot/mascotAnimator';
import {
  SnezhokLiveSpriteCanvas,
  type SnezhokLiveEnergyMode,
  type SnezhokLiveSpriteCanvasHandle,
} from '../idleRpg/SnezhokLiveSpriteCanvas';
import type {
  SnezhokDealerAnimState,
  SnezhokDealerFrameId,
} from '../idleRpg/SnezhokDealerPortrait';
import type { SnezhokDiceAnimState, SnezhokDiceFrameId } from '../idleRpg/SnezhokDicePortrait';
import type { SnezhokFullFrameId } from '../idleRpg/SnezhokFullBodyPortrait';
import { sampleConcertDanceFrame } from '../idleRpg/snezhokConcertDance';
import type { WheelSpinTelemetry } from '../../components/WheelCanvas';
import {
  UGOLYOK_DEALER_FRAME_URLS,
  UGOLYOK_DICE_FRAME_URLS,
  UGOLYOK_FULL_FRAME_URLS,
  UGOLYOK_V2_DEALER_FRAME_URLS,
  UGOLYOK_V2_DICE_FRAME_URLS,
  UGOLYOK_V2_FULL_FRAME_URLS,
  getUgolyokAssets,
  type UgolyokVersion,
} from './ugolyokAssets';

const CANVAS_RES = 320;
const ugolyokImageCache = new Map<string, HTMLImageElement>();
const preloadedVersions = new Set<UgolyokVersion>();

export function preloadUgolyokMascotSprites(version: UgolyokVersion = 'v2'): void {
  if (preloadedVersions.has(version) || typeof Image === 'undefined') return;
  preloadedVersions.add(version);
  const spriteUrls = getUgolyokAssets(version).mascot;
  (Object.entries(spriteUrls) as [MascotSpritePose, string][]).forEach(
    ([pose, url]) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      ugolyokImageCache.set(`${version}:${pose}`, img);
    }
  );
}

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
    const splitY = Math.round(CANVAS_RES * frame.seatAnchorRatio);
    const pivotX = CANVAS_RES * 0.52;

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

    ctx.save();
    ctx.translate(pivotX, splitY);
    ctx.rotate((frame.sitUpperTiltDeg * Math.PI) / 180);
    ctx.translate(-pivotX, -splitY);
    ctx.drawImage(img, 0, 0, img.naturalWidth, splitY + 4, 0, 0, CANVAS_RES, splitY + 4);
    ctx.restore();
    return;
  }

  ctx.drawImage(img, 0, 0, CANVAS_RES, CANVAS_RES);
}

/**
 * Isolated 320x320 supersampled 24 FPS canvas renderer for Ugolyok on the test lab page.
 */
export const UgolyokMascotCanvas: React.FC<{
  frameRef: React.RefObject<MascotAnimFrame>;
  facingLeft: boolean;
  sizePx: number;
  version?: UgolyokVersion;
  staticPoseKey?: string | number;
  className?: string;
}> = ({ frameRef, facingLeft, sizePx, version = 'v2', staticPoseKey, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const facingLeftRef = useRef(facingLeft);
  facingLeftRef.current = facingLeft;

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  useEffect(() => {
    preloadUgolyokMascotSprites(version);
  }, [version]);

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

      const primaryImg = ugolyokImageCache.get(`${version}:${frame.pose}`);
      const primaryLoaded =
        primaryImg && primaryImg.complete && primaryImg.naturalWidth > 0 ? 1 : 0;
      const drawKey = `${version}:${frame.frameIndex}:${frame.pose}:${facingLeftRef.current ? 1 : 0}:${primaryLoaded}`;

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

    const loop = () => {
      if (disposed || (typeof document !== 'undefined' && document.hidden)) {
        rafId = 0;
        return;
      }
      drawCurrentFrame(false);
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    const onVisibility = () => {
      if (document.hidden) {
        if (rafId !== 0) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (rafId === 0) {
        lastDrawnKey = '';
        rafId = window.requestAnimationFrame(loop);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      detachImageLoad();
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [frameRef, facingLeft, sizePx, version, staticPoseKey, prefersReducedMotion]);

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
      className={className}
      aria-label="Уголёк"
    />
  );
};

// ---------------------------------------------------------------------------
// Full-body Slots & Concert Portrait (Ugolyok)
// ---------------------------------------------------------------------------

const ALL_UGOLYOK_FULL_URLS: Record<UgolyokVersion, string[]> = {
  v1: Object.values(UGOLYOK_FULL_FRAME_URLS),
  v2: Object.values(UGOLYOK_V2_FULL_FRAME_URLS),
};

function getFullAuraClass(state: SnezhokDealerAnimState): string {
  switch (state) {
    case 'dealing':
    case 'revealing':
      return 'bg-[#F59E0B]/28';
    case 'blackjack':
      return 'bg-[#FBBF24]/36';
    case 'win':
      return 'bg-[#FBBF24]/30';
    case 'dealer_bust':
    case 'push':
      return 'bg-[#34D399]/22';
    case 'lose':
    case 'bust':
      return 'bg-[#EF4444]/24';
    default:
      return 'bg-[#D4A853]/22';
  }
}

const FULL_TAVERN_DANCE: readonly {
  frame: SnezhokFullFrameId;
  durationMs: number;
  motionClass: string;
}[] = [
  { frame: 'dance_left', durationMs: 470, motionClass: 'snezhok-full-dance-left' },
  { frame: 'dance_right', durationMs: 470, motionClass: 'snezhok-full-dance-right' },
  { frame: 'cheer', durationMs: 560, motionClass: 'snezhok-full-cheer-hop' },
  { frame: 'dance_right', durationMs: 470, motionClass: 'snezhok-full-dance-right' },
  { frame: 'dance_left', durationMs: 470, motionClass: 'snezhok-full-dance-left' },
  { frame: 'curtsy', durationMs: 820, motionClass: 'snezhok-full-curtsy' },
  { frame: 'beckon', durationMs: 580, motionClass: 'snezhok-full-pose-pop' },
  { frame: 'cheer', durationMs: 620, motionClass: 'snezhok-full-cheer-hop' },
];

const FULL_IDLE_CYCLE: readonly {
  frame: SnezhokFullFrameId;
  motionClass: string;
  durationMs: number;
}[] = [
  { frame: 'idle', motionClass: 'snezhok-full-idle', durationMs: 4600 },
  { frame: 'beckon', motionClass: 'snezhok-full-pose-pop', durationMs: 3200 },
  { frame: 'idle', motionClass: 'snezhok-full-idle', durationMs: 3800 },
  { frame: 'curtsy', motionClass: 'snezhok-full-curtsy', durationMs: 2600 },
  { frame: 'smug', motionClass: 'snezhok-full-pose-pop', durationMs: 2800 },
  { frame: 'cheer', motionClass: 'snezhok-full-cheer-hop', durationMs: 2400 },
];

const ALL_FULL_MOTION_CLASSES = [
  'snezhok-full-idle',
  'snezhok-full-dance-left',
  'snezhok-full-dance-right',
  'snezhok-full-cheer-hop',
  'snezhok-full-curtsy',
  'snezhok-full-pose-pop',
] as const;

function getFullStateConfig(state: SnezhokDealerAnimState): {
  baseFrame: SnezhokFullFrameId;
  allowLipSync: boolean;
  energyMode: SnezhokLiveEnergyMode;
  motionClass: string;
} {
  switch (state) {
    case 'dealing':
      return { baseFrame: 'dance_left', allowLipSync: false, energyMode: 'lively', motionClass: 'snezhok-full-dance-left' };
    case 'blackjack':
      return { baseFrame: 'shock', allowLipSync: false, energyMode: 'burst', motionClass: 'snezhok-full-cheer-hop' };
    case 'win':
      return { baseFrame: 'cheer', allowLipSync: false, energyMode: 'burst', motionClass: 'snezhok-full-cheer-hop' };
    case 'dealer_bust':
    case 'push':
      return { baseFrame: 'curtsy', allowLipSync: false, energyMode: 'lively', motionClass: 'snezhok-full-curtsy' };
    case 'lose':
    case 'bust':
      return { baseFrame: 'smug', allowLipSync: true, energyMode: 'burst', motionClass: 'snezhok-full-pose-pop' };
    default:
      return { baseFrame: 'idle', allowLipSync: true, energyMode: 'calm', motionClass: 'snezhok-full-idle' };
  }
}

export const UgolyokFullBodyPortrait = memo(function UgolyokFullBodyPortrait({
  state = 'idle',
  quipTrigger,
  actionTrigger = 0,
  danceTrigger = 0,
  dancing = false,
  danceRoutine = 'tavern',
  mirrored = false,
  version = 'v2',
  className = '',
}: {
  state?: SnezhokDealerAnimState;
  quipTrigger?: string;
  actionTrigger?: number;
  danceTrigger?: number;
  dancing?: boolean;
  danceRoutine?: 'tavern' | 'concert50s';
  mirrored?: boolean;
  version?: UgolyokVersion;
  className?: string;
}) {
  const frameUrls = getUgolyokAssets(version).full;
  const allUrls = ALL_UGOLYOK_FULL_URLS[version];
  const spriteRef = useRef<SnezhokLiveSpriteCanvasHandle | null>(null);
  const motionRef = useRef<HTMLDivElement | null>(null);
  const baseFrameRef = useRef<SnezhokFullFrameId>('idle');
  const energyRef = useRef<SnezhokLiveEnergyMode>('calm');
  const lastActionRef = useRef(actionTrigger);
  const [impulseTrigger, setImpulseTrigger] = useState(0);

  const applyFrame = (frame: SnezhokFullFrameId, motionClass: string, energy: SnezhokLiveEnergyMode, flip = mirrored) => {
    baseFrameRef.current = frame;
    energyRef.current = energy;
    spriteRef.current?.setFrameUrl(frameUrls[frame]);
    spriteRef.current?.setEnergyMode(energy);
    spriteRef.current?.setMirrored(flip);
    const el = motionRef.current;
    if (el) {
      for (const cls of ALL_FULL_MOTION_CLASSES) el.classList.remove(cls);
      if (motionClass) el.classList.add(motionClass);
    }
  };

  useEffect(() => {
    if (dancing && danceRoutine === 'concert50s') {
      const start = performance.now();
      let rafId = 0;
      let lastFrame: SnezhokFullFrameId | null = null;
      let lastMirrored: boolean | null = null;

      const tick = (now: number) => {
        const sample = sampleConcertDanceFrame(now - start);
        const shouldFlip = mirrored ? !sample.mirrored : sample.mirrored;
        if (sample.frame !== lastFrame) {
          lastFrame = sample.frame;
          spriteRef.current?.setFrameUrl(frameUrls[sample.frame]);
          spriteRef.current?.setCrossFadeMs(120);
          spriteRef.current?.injectImpulse(sample.energyMode === 'burst' ? 1.0 : 0.65);
        }
        if (shouldFlip !== lastMirrored) {
          lastMirrored = shouldFlip;
          spriteRef.current?.setMirrored(shouldFlip);
        }
        spriteRef.current?.setEnergyMode(sample.energyMode);
        if (motionRef.current) {
          for (const cls of ALL_FULL_MOTION_CLASSES) motionRef.current.classList.remove(cls);
          motionRef.current.style.transform = `translate3d(${sample.translateX.toFixed(1)}px, ${sample.translateY.toFixed(1)}px, 0) rotate(${sample.rotateDeg.toFixed(2)}deg) scale(${sample.scaleX.toFixed(3)}, ${sample.scaleY.toFixed(3)})`;
        }
        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
      return () => {
        window.cancelAnimationFrame(rafId);
        spriteRef.current?.setCrossFadeMs(0);
        if (motionRef.current) motionRef.current.style.transform = '';
      };
    }

    if (motionRef.current) motionRef.current.style.transform = '';

    if (dancing && danceRoutine === 'tavern') {
      let stepIdx = 0;
      let timer = 0;
      let cancelled = false;
      const runStep = () => {
        if (cancelled) return;
        const step = FULL_TAVERN_DANCE[stepIdx % FULL_TAVERN_DANCE.length];
        applyFrame(step.frame, step.motionClass, 'burst', mirrored);
        spriteRef.current?.injectImpulse(0.95);
        stepIdx += 1;
        timer = window.setTimeout(runStep, step.durationMs);
      };
      runStep();
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

    const cfg = getFullStateConfig(state);
    if (state === 'idle' || state === 'player_turn') {
      let idx = 0;
      let timer = 0;
      let cancelled = false;
      const runIdle = () => {
        if (cancelled) return;
        const step = FULL_IDLE_CYCLE[idx % FULL_IDLE_CYCLE.length];
        applyFrame(step.frame, step.motionClass, 'calm', mirrored);
        idx += 1;
        timer = window.setTimeout(runIdle, step.durationMs);
      };
      runIdle();
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

    applyFrame(cfg.baseFrame, cfg.motionClass, cfg.energyMode, mirrored);
    spriteRef.current?.injectImpulse(0.9);
  }, [state, dancing, danceRoutine, danceTrigger, mirrored, version]);

  useEffect(() => {
    if (!quipTrigger || dancing) return;
    const cfg = getFullStateConfig(state);
    if (!cfg.allowLipSync) return;
    let cancelled = false;
    const timers: number[] = [];
    const sequence: { frame: SnezhokFullFrameId; ms: number }[] = [
      { frame: 'talk', ms: 160 },
      { frame: cfg.baseFrame, ms: 90 },
      { frame: 'talk', ms: 190 },
      { frame: cfg.baseFrame, ms: 80 },
      { frame: 'talk', ms: 150 },
      { frame: cfg.baseFrame, ms: 100 },
    ];
    let elapsed = 0;
    for (const s of sequence) {
      timers.push(
        window.setTimeout(() => {
          if (cancelled) return;
          spriteRef.current?.setFrameUrl(frameUrls[s.frame]);
        }, elapsed)
      );
      elapsed += s.ms;
    }
    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [quipTrigger, state, dancing, version]);

  useEffect(() => {
    if (actionTrigger === lastActionRef.current) return;
    lastActionRef.current = actionTrigger;
    setImpulseTrigger((n) => n + 1);
    spriteRef.current?.injectImpulse(1.2);
  }, [actionTrigger]);

  const showMusicNotes = dancing || state === 'dealing';

  return (
    <div className={`relative flex items-end justify-center select-none pointer-events-none ${className}`}>
      {/* Grounded contact shadow directly beneath Ugolyok's boots */}
      <div
        aria-hidden="true"
        className={`absolute bottom-[1.2%] left-1/2 -translate-x-1/2 h-[4.5%] rounded-full bg-black/68 blur-md transition-all duration-300 ${
          showMusicNotes ? 'w-[68%] opacity-85' : 'w-[74%] opacity-70'
        }`}
      />
      {/* Warm candlelit rim halo separating dark hair and crisp outlines from dark stage */}
      <div
        aria-hidden="true"
        className={`absolute inset-x-[6%] top-[8%] bottom-[12%] rounded-full blur-2xl transition-colors duration-500 ${
          showMusicNotes ? 'bg-[#FBBF24]/28' : getFullAuraClass(state)
        }`}
      />
      {showMusicNotes && (
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-20 overflow-visible">
          <span
            className="snezhok-dance-note absolute top-[14%] right-[12%] text-xl font-bold text-[#FDE047] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]"
            style={{ animationDelay: '0ms' }}
          >
            ♪
          </span>
          <span
            className="snezhok-dance-note absolute top-[24%] left-[10%] text-lg font-bold text-[#F59E0B] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]"
            style={{ animationDelay: '480ms' }}
          >
            ♫
          </span>
          <span
            className="snezhok-dance-note absolute top-[8%] left-[38%] text-base font-bold text-[#FEF08A] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]"
            style={{ animationDelay: '900ms' }}
          >
            ♪
          </span>
        </div>
      )}
      <div ref={motionRef} className="relative z-10 w-full h-full flex items-end justify-center will-change-transform origin-bottom">
        <SnezhokLiveSpriteCanvas
          ref={spriteRef}
          activeFrameUrl={frameUrls.idle}
          allFrameUrls={allUrls}
          energyMode="calm"
          impulseTrigger={impulseTrigger}
          mirrored={mirrored}
          framing="full_body"
          alt={`Уголёк ${version}`}
          className="w-full h-full object-contain object-bottom"
        />
      </div>
    </div>
  );
});

// ---------------------------------------------------------------------------
// Blackjack Dealer Portrait (Ugolyok)
// ---------------------------------------------------------------------------

const ALL_UGOLYOK_DEALER_URLS: Record<UgolyokVersion, string[]> = {
  v1: Object.values(UGOLYOK_DEALER_FRAME_URLS),
  v2: Object.values(UGOLYOK_V2_DEALER_FRAME_URLS),
};

function getDealerAuraClass(state: SnezhokDealerAnimState): string {
  switch (state) {
    case 'dealing':
    case 'revealing':
      return 'bg-[#F59E0B]/24';
    case 'win':
    case 'blackjack':
      return 'bg-[#FBBF24]/30';
    case 'lose':
    case 'bust':
      return 'bg-[#EF4444]/24';
    case 'dealer_bust':
    case 'push':
      return 'bg-[#34D399]/22';
    case 'player_turn':
      return 'bg-[#D4A853]/22';
    default:
      return 'bg-[#D4A853]/20';
  }
}

const DEALER_TIMELINES: Record<SnezhokDealerAnimState, {
  steps: { frame: SnezhokDealerFrameId; ms: number }[];
  energy: SnezhokLiveEnergyMode;
  allowLipSync: boolean;
}> = {
  idle: {
    steps: [
      { frame: 'neutral', ms: 1800 },
      { frame: 'blink', ms: 130 },
      { frame: 'wink_right', ms: 1200 },
      { frame: 'neutral', ms: 1600 },
      { frame: 'wink_left', ms: 900 },
    ],
    energy: 'calm',
    allowLipSync: true,
  },
  dealing: {
    steps: [
      { frame: 'deal', ms: 520 },
      { frame: 'wink_right', ms: 380 },
      { frame: 'deal', ms: 520 },
      { frame: 'neutral', ms: 420 },
    ],
    energy: 'lively',
    allowLipSync: false,
  },
  player_turn: {
    steps: [
      { frame: 'peek', ms: 1400 },
      { frame: 'neutral', ms: 1200 },
      { frame: 'blink', ms: 130 },
      { frame: 'wink_left', ms: 950 },
    ],
    energy: 'calm',
    allowLipSync: true,
  },
  revealing: {
    steps: [
      { frame: 'peek', ms: 700 },
      { frame: 'deal', ms: 500 },
    ],
    energy: 'lively',
    allowLipSync: false,
  },
  win: {
    steps: [
      { frame: 'shock', ms: 900 },
      { frame: 'wink_right', ms: 1000 },
      { frame: 'talk', ms: 500 },
    ],
    energy: 'burst',
    allowLipSync: true,
  },
  lose: {
    steps: [
      { frame: 'smug', ms: 1200 },
      { frame: 'wink_left', ms: 900 },
    ],
    energy: 'lively',
    allowLipSync: true,
  },
  push: {
    steps: [
      { frame: 'neutral', ms: 900 },
      { frame: 'wink_right', ms: 900 },
    ],
    energy: 'calm',
    allowLipSync: true,
  },
  bust: {
    steps: [
      { frame: 'smug', ms: 1100 },
      { frame: 'talk', ms: 500 },
      { frame: 'wink_right', ms: 900 },
    ],
    energy: 'burst',
    allowLipSync: true,
  },
  blackjack: {
    steps: [
      { frame: 'shock', ms: 1200 },
      { frame: 'talk', ms: 550 },
      { frame: 'wink_left', ms: 900 },
    ],
    energy: 'burst',
    allowLipSync: false,
  },
  dealer_bust: {
    steps: [
      { frame: 'shock', ms: 1100 },
      { frame: 'blink', ms: 140 },
      { frame: 'neutral', ms: 1000 },
    ],
    energy: 'burst',
    allowLipSync: true,
  },
};

export const UgolyokDealerPortrait = memo(function UgolyokDealerPortrait({
  state = 'idle',
  quipTrigger,
  actionTrigger = 0,
  mirrored = false,
  version = 'v2',
  className = '',
}: {
  state?: SnezhokDealerAnimState;
  quipTrigger?: string;
  actionTrigger?: number;
  mirrored?: boolean;
  version?: UgolyokVersion;
  className?: string;
}) {
  const frameUrls = getUgolyokAssets(version).dealer;
  const allUrls = ALL_UGOLYOK_DEALER_URLS[version];
  const spriteRef = useRef<SnezhokLiveSpriteCanvasHandle | null>(null);
  const lastActionRef = useRef(actionTrigger);
  const [impulseTrigger, setImpulseTrigger] = useState(0);

  useEffect(() => {
    const cfg = DEALER_TIMELINES[state];
    let idx = 0;
    let timer = 0;
    let cancelled = false;
    spriteRef.current?.setEnergyMode(cfg.energy);
    spriteRef.current?.setMirrored(mirrored);
    const run = () => {
      if (cancelled) return;
      const step = cfg.steps[idx % cfg.steps.length];
      spriteRef.current?.setFrameUrl(frameUrls[step.frame]);
      idx += 1;
      timer = window.setTimeout(run, step.ms);
    };
    run();
    spriteRef.current?.injectImpulse(0.8);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [state, mirrored, version]);

  useEffect(() => {
    if (!quipTrigger) return;
    const cfg = DEALER_TIMELINES[state];
    if (!cfg.allowLipSync) return;
    let cancelled = false;
    const timers: number[] = [];
    const rest = cfg.steps[0].frame;
    const seq: { frame: SnezhokDealerFrameId; ms: number }[] = [
      { frame: 'talk', ms: 150 },
      { frame: rest, ms: 90 },
      { frame: 'talk', ms: 170 },
      { frame: rest, ms: 90 },
      { frame: 'talk', ms: 140 },
      { frame: rest, ms: 100 },
    ];
    let elapsed = 0;
    for (const s of seq) {
      timers.push(
        window.setTimeout(() => {
          if (!cancelled) spriteRef.current?.setFrameUrl(frameUrls[s.frame]);
        }, elapsed)
      );
      elapsed += s.ms;
    }
    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [quipTrigger, state, version]);

  useEffect(() => {
    if (actionTrigger === lastActionRef.current) return;
    lastActionRef.current = actionTrigger;
    setImpulseTrigger((n) => n + 1);
    spriteRef.current?.injectImpulse(1.2);
    spriteRef.current?.setFrameUrl(frameUrls.deal);
  }, [actionTrigger, version]);

  return (
    <div className={`relative flex items-end justify-center select-none pointer-events-none ${className}`}>
      {/* Warm atmospheric rim halo behind dealer */}
      <div
        aria-hidden="true"
        className={`absolute -inset-x-6 -inset-y-4 rounded-full blur-2xl transition-all duration-500 snezhok-dealer-aura-pulse ${getDealerAuraClass(state)}`}
      />
      <SnezhokLiveSpriteCanvas
        ref={spriteRef}
        activeFrameUrl={frameUrls.neutral}
        allFrameUrls={allUrls}
        energyMode="calm"
        impulseTrigger={impulseTrigger}
        mirrored={mirrored}
        framing="bust"
        alt={`Уголёк ${version} — крупье`}
        className="relative z-10 w-full h-full object-contain object-bottom"
      />
    </div>
  );
});

// ---------------------------------------------------------------------------
// Dice Poker Portrait (Ugolyok)
// ---------------------------------------------------------------------------

const ALL_UGOLYOK_DICE_URLS: Record<UgolyokVersion, string[]> = {
  v1: Object.values(UGOLYOK_DICE_FRAME_URLS),
  v2: Object.values(UGOLYOK_V2_DICE_FRAME_URLS),
};

function getDiceAuraClass(state: SnezhokDiceAnimState): string {
  switch (state) {
    case 'watching_shake':
    case 'shaking':
    case 'throwing':
      return 'bg-[#F59E0B]/26';
    case 'win':
    case 'big_win':
      return 'bg-[#FBBF24]/32';
    case 'lose':
      return 'bg-[#EF4444]/24';
    default:
      return 'bg-[#D4A853]/20';
  }
}

const DICE_TIMELINES: Record<SnezhokDiceAnimState, {
  steps: { frame: SnezhokDiceFrameId; ms: number }[];
  energy: SnezhokLiveEnergyMode;
  allowLipSync: boolean;
}> = {
  idle: {
    steps: [
      { frame: 'idle', ms: 2100 },
      { frame: 'blink', ms: 150 },
      { frame: 'idle', ms: 1700 },
      { frame: 'peek', ms: 1000 },
    ],
    energy: 'calm',
    allowLipSync: true,
  },
  watching_shake: {
    steps: [
      { frame: 'peek', ms: 750 },
      { frame: 'idle', ms: 650 },
      { frame: 'blink', ms: 120 },
    ],
    energy: 'lively',
    allowLipSync: true,
  },
  shaking: {
    steps: [
      { frame: 'shake', ms: 220 },
      { frame: 'talk', ms: 180 },
    ],
    energy: 'shake',
    allowLipSync: false,
  },
  throwing: {
    steps: [
      { frame: 'throw', ms: 750 },
      { frame: 'smug', ms: 650 },
    ],
    energy: 'burst',
    allowLipSync: false,
  },
  player_turn: {
    steps: [
      { frame: 'peek', ms: 1300 },
      { frame: 'idle', ms: 1400 },
      { frame: 'blink', ms: 140 },
    ],
    energy: 'calm',
    allowLipSync: true,
  },
  win: {
    steps: [
      { frame: 'smug', ms: 1100 },
      { frame: 'talk', ms: 480 },
    ],
    energy: 'burst',
    allowLipSync: true,
  },
  big_win: {
    steps: [
      { frame: 'shock', ms: 1100 },
      { frame: 'smug', ms: 900 },
    ],
    energy: 'burst',
    allowLipSync: true,
  },
  lose: {
    steps: [
      { frame: 'shock', ms: 950 },
      { frame: 'blink', ms: 150 },
      { frame: 'idle', ms: 900 },
    ],
    energy: 'burst',
    allowLipSync: true,
  },
  draw: {
    steps: [
      { frame: 'idle', ms: 1100 },
      { frame: 'peek', ms: 900 },
    ],
    energy: 'calm',
    allowLipSync: true,
  },
};

export const UgolyokDicePortrait = memo(function UgolyokDicePortrait({
  state = 'idle',
  quipTrigger,
  actionTrigger = 0,
  version = 'v2',
  className = '',
}: {
  state?: SnezhokDiceAnimState;
  quipTrigger?: string;
  actionTrigger?: number;
  version?: UgolyokVersion;
  className?: string;
}) {
  const frameUrls = getUgolyokAssets(version).dice;
  const allUrls = ALL_UGOLYOK_DICE_URLS[version];
  const spriteRef = useRef<SnezhokLiveSpriteCanvasHandle | null>(null);
  const lastActionRef = useRef(actionTrigger);
  const [impulseTrigger, setImpulseTrigger] = useState(0);

  useEffect(() => {
    const cfg = DICE_TIMELINES[state];
    let idx = 0;
    let timer = 0;
    let cancelled = false;
    spriteRef.current?.setEnergyMode(cfg.energy);
    const run = () => {
      if (cancelled) return;
      const step = cfg.steps[idx % cfg.steps.length];
      spriteRef.current?.setFrameUrl(frameUrls[step.frame]);
      idx += 1;
      timer = window.setTimeout(run, step.ms);
    };
    run();
    spriteRef.current?.injectImpulse(0.8);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [state, version]);

  useEffect(() => {
    if (!quipTrigger) return;
    const cfg = DICE_TIMELINES[state];
    if (!cfg.allowLipSync) return;
    let cancelled = false;
    const timers: number[] = [];
    const rest = cfg.steps[0].frame;
    const seq: { frame: SnezhokDiceFrameId; ms: number }[] = [
      { frame: 'talk', ms: 150 },
      { frame: rest, ms: 90 },
      { frame: 'talk', ms: 170 },
      { frame: rest, ms: 90 },
      { frame: 'talk', ms: 140 },
      { frame: rest, ms: 100 },
    ];
    let elapsed = 0;
    for (const s of seq) {
      timers.push(
        window.setTimeout(() => {
          if (!cancelled) spriteRef.current?.setFrameUrl(frameUrls[s.frame]);
        }, elapsed)
      );
      elapsed += s.ms;
    }
    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [quipTrigger, state, version]);

  useEffect(() => {
    if (actionTrigger === lastActionRef.current) return;
    lastActionRef.current = actionTrigger;
    setImpulseTrigger((n) => n + 1);
    spriteRef.current?.injectImpulse(1.25);
    spriteRef.current?.setFrameUrl(frameUrls.throw);
  }, [actionTrigger, version]);

  return (
    <div className={`relative flex items-end justify-center select-none pointer-events-none ${className}`}>
      {/* Warm atmospheric rim halo behind dice player */}
      <div
        aria-hidden="true"
        className={`absolute -inset-x-6 -inset-y-4 rounded-full blur-2xl transition-all duration-500 snezhok-dealer-aura-pulse ${getDiceAuraClass(state)}`}
      />
      <SnezhokLiveSpriteCanvas
        ref={spriteRef}
        activeFrameUrl={frameUrls.idle}
        allFrameUrls={allUrls}
        energyMode="calm"
        impulseTrigger={impulseTrigger}
        framing="bust"
        alt={`Уголёк ${version} — покер на костях`}
        className="relative z-10 w-full h-full object-contain object-bottom"
      />
    </div>
  );
});

// ---------------------------------------------------------------------------
// Wheel Runner Transition (Ugolyok)
// ---------------------------------------------------------------------------

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

export const UgolyokWheelRunner: React.FC<{
  triggerCount: number;
  spinTelemetryRef: RefObject<WheelSpinTelemetry>;
  version?: UgolyokVersion;
}> = ({ triggerCount, spinTelemetryRef, version = 'v2' }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const actorWrapperRef = useRef<HTMLDivElement | null>(null);
  const [isActive, setIsActive] = useState(false);
  const [spriteSizePx, setSpriteSizePx] = useState(96);
  const lastTriggerRef = useRef(0);

  const frameRef = useRef<MascotAnimFrame>({
    pose: 'jump_air',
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

  useEffect(() => {
    preloadUgolyokMascotSprites(version);
  }, [version]);

  useEffect(() => {
    if (triggerCount <= 0) {
      lastTriggerRef.current = 0;
      setIsActive(false);
      return;
    }
    if (triggerCount === lastTriggerRef.current) return;
    lastTriggerRef.current = triggerCount;
    setIsActive(true);
  }, [triggerCount]);

  useEffect(() => {
    if (!isActive) return;
    const container = containerRef.current;
    const fxCanvas = fxCanvasRef.current;
    const fxCtx = fxCanvas?.getContext('2d') ?? null;

    const boxSize = Math.max(240, container?.clientWidth || 288);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const fxMargin = Math.round(boxSize * 0.65);
    const fxW = boxSize + fxMargin * 2;
    const fxH = boxSize + fxMargin * 2;
    if (fxCanvas && fxCtx) {
      fxCanvas.width = Math.round(fxW * dpr);
      fxCanvas.height = Math.round(fxH * dpr);
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fxCtx.imageSmoothingEnabled = false;
    }
    const sizePx = Math.round(Math.max(82, Math.min(144, boxSize * 0.28)));
    setSpriteSizePx(sizePx);

    const cx = boxSize / 2;
    const cy = boxSize / 2;
    const wheelRadius = boxSize / 2 - 14;
    const trackRadius = wheelRadius * 0.89;
    const px = 2;

    type Phase = 'hop_in' | 'running' | 'stumble_ride' | 'fly_off';
    let phase: Phase = 'hop_in';
    const seqStart = performance.now();
    let phaseStart = seqStart;
    let prevTime = seqStart;
    let stridePhase = 0;
    let currentThetaDeg = 84;
    let hasSeenActive = false;
    let flyStartX = cx;
    let flyStartY = cy;
    let flyStartSpin = 0;

    const sparks: { x: number; y: number; vx: number; vy: number; age: number; life: number; color: string }[] = [];
    let lastSpark = -100;
    let rafId = 0;

    const tick = (now: number) => {
      const dtMs = Math.min(48, Math.max(1, now - prevTime));
      const dtSec = dtMs / 1000;
      prevTime = now;
      const totalElapsed = now - seqStart;
      const phaseElapsed = now - phaseStart;
      const telemetry = spinTelemetryRef.current;

      let activePose: MascotSpritePose = 'run_1';
      let footX = cx;
      let footY = cy + trackRadius;
      let rotateDeg = 0;
      let opacity = 1;

      if (phase === 'hop_in') {
        const t = clamp01(phaseElapsed / 420);
        const landRad = (84 * Math.PI) / 180;
        const endX = cx + Math.cos(landRad) * trackRadius;
        const endY = cy + Math.sin(landRad) * trackRadius;
        footX = cx - wheelRadius * 0.58 + (endX - (cx - wheelRadius * 0.58)) * easeOutCubic(t);
        footY = cy + wheelRadius * 1.1 + (endY - (cy + wheelRadius * 1.1)) * t - Math.sin(t * Math.PI) * boxSize * 0.24;
        activePose = t < 0.84 ? 'jump_air' : 'crouch';
        rotateDeg = -14 + t * 18;
        if (phaseElapsed >= 450) {
          phase = 'running';
          phaseStart = now;
        }
      } else if (phase === 'running') {
        const spinning = Boolean(telemetry?.active);
        if (spinning) hasSeenActive = true;
        const speed = spinning ? telemetry.speedRatio : 0.28;
        currentThetaDeg += (88 - speed * 20 - currentThetaDeg) * Math.min(1, dtSec * 7);
        stridePhase += dtSec * (6.5 + speed * 20);
        activePose = MASCOT_RUN_POSES[Math.floor(stridePhase) % MASCOT_RUN_POSES.length];
        const thetaRad = (currentThetaDeg * Math.PI) / 180;
        const rBounce = trackRadius - Math.abs(Math.sin(stridePhase * Math.PI)) * (2.5 + speed * 4);
        footX = cx + Math.cos(thetaRad) * rBounce;
        footY = cy + Math.sin(thetaRad) * rBounce;
        rotateDeg = currentThetaDeg - 90 + 6;
        if (totalElapsed - lastSpark > 75) {
          lastSpark = totalElapsed;
          sparks.push({ x: footX, y: footY - 4, vx: -60 - speed * 80, vy: -22, age: 0, life: 420, color: speed > 0.5 ? '#F3D27A' : '#E5D7BF' });
        }
        if ((telemetry?.active && telemetry.isDecelerating && telemetry.speedRatio <= 0.34) || (hasSeenActive && !spinning) || totalElapsed > 4200) {
          phase = 'stumble_ride';
          phaseStart = now;
        }
      } else if (phase === 'stumble_ride') {
        const p = clamp01(phaseElapsed / 500);
        if (phaseElapsed < 180) {
          activePose = 'stumble';
          currentThetaDeg += dtSec * 72;
          const r = (currentThetaDeg * Math.PI) / 180;
          footX = cx + Math.cos(r) * (trackRadius - 6);
          footY = cy + Math.sin(r) * (trackRadius - 6);
          rotateDeg = currentThetaDeg - 90 + (phaseElapsed / 180) * 48;
        } else {
          const rideP = clamp01((phaseElapsed - 180) / 320);
          activePose = 'fall_panic';
          const r = ((96 + easeOutCubic(rideP) * 72) * Math.PI) / 180;
          footX = cx + Math.cos(r) * trackRadius * (0.86 - rideP * 0.06);
          footY = cy + Math.sin(r) * trackRadius * (0.86 - rideP * 0.06);
          rotateDeg = 48 + rideP * 195;
        }
        if (p >= 1) {
          phase = 'fly_off';
          phaseStart = now;
          flyStartX = footX;
          flyStartY = footY;
          flyStartSpin = rotateDeg;
        }
      } else {
        const tSec = phaseElapsed / 1000;
        const p = clamp01(phaseElapsed / 1150);
        activePose = 'fall_panic';
        footX = flyStartX - boxSize * 0.78 * tSec;
        footY = flyStartY - boxSize * 1.18 * tSec + 0.5 * boxSize * 2.25 * tSec * tSec;
        rotateDeg = flyStartSpin + tSec * 660;
        opacity = p > 0.72 ? 1 - (p - 0.72) / 0.28 : 1;
        if (p >= 1) {
          setIsActive(false);
          return;
        }
      }

      frameRef.current = {
        pose: activePose,
        frameIndex: Math.floor((totalElapsed * MASCOT_ANIMATION_FPS) / 1000),
        sitLegSwingDeg: 0,
        sitUpperTiltDeg: 0,
        seatAnchorRatio: 0.96,
        bodyOffsetX: 0,
        bodyOffsetY: 0,
        bodyRotateDeg: 0,
        bodyScaleX: 1,
        bodyScaleY: 1,
      };

      if (actorWrapperRef.current) {
        const tumbling = phase === 'fly_off' || (phase === 'stumble_ride' && phaseElapsed >= 180);
        actorWrapperRef.current.style.transformOrigin = tumbling ? '50% 55%' : '50% 96%';
        actorWrapperRef.current.style.transform = `translate3d(${(footX - sizePx * 0.5).toFixed(1)}px, ${(footY - sizePx * 0.96).toFixed(1)}px, 0) rotate(${rotateDeg.toFixed(1)}deg)`;
        actorWrapperRef.current.style.opacity = opacity.toFixed(3);
      }

      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        sparks[i].age += dtMs;
        if (sparks[i].age >= sparks[i].life) {
          sparks.splice(i, 1);
          continue;
        }
        sparks[i].x += sparks[i].vx * dtSec;
        sparks[i].y += sparks[i].vy * dtSec;
      }

      if (fxCtx) {
        fxCtx.clearRect(0, 0, fxW, fxH);
        for (const sp of sparks) {
          const a = (1 - sp.age / sp.life) * 0.9;
          fxCtx.save();
          fxCtx.globalAlpha = a;
          fxCtx.fillStyle = sp.color;
          fxCtx.fillRect(Math.round(sp.x + fxMargin), Math.round(sp.y + fxMargin), px * 2, px * 2);
          fxCtx.restore();
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isActive, triggerCount, spinTelemetryRef]);

  if (!isActive) return null;

  return (
    <div ref={containerRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-[25] overflow-visible select-none">
      <canvas
        ref={fxCanvasRef}
        className="pointer-events-none absolute"
        style={{ left: '-65%', top: '-65%', width: '230%', height: '230%' }}
      />
      <div
        ref={actorWrapperRef}
        className="pointer-events-none absolute left-0 top-0 will-change-transform"
        style={{ width: `${spriteSizePx}px`, height: `${spriteSizePx}px` }}
      >
        <UgolyokMascotCanvas frameRef={frameRef} facingLeft={false} sizePx={spriteSizePx} version={version} />
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Auction Rope Drag Transition (Ugolyok)
// ---------------------------------------------------------------------------

export const UgolyokDragTransition: React.FC<{
  active: boolean;
  modalStageRef: React.RefObject<HTMLDivElement | null>;
  version?: UgolyokVersion;
  onComplete: () => void;
}> = ({ active, modalStageRef, version = 'v2', onComplete }) => {
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const actorWrapperRef = useRef<HTMLDivElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const [sizePx, setSizePx] = useState(184);

  const frameRef = useRef<MascotAnimFrame>({
    pose: 'pull_1',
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

  useEffect(() => {
    preloadUgolyokMascotSprites(version);
  }, [version]);

  useEffect(() => {
    if (!active) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isDesktop = vw >= 768;
    const sz = getNewsMascotDisplaySizePx(isDesktop);
    setSizePx(sz);

    const canvas = fxCanvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas && ctx) {
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
    }

    const floorY = Math.round(vh * (isDesktop ? 0.77 : 0.8));
    const ropeLen = isDesktop ? 124 : 74;
    const startX = -sz * 0.42;
    const stopX = vw - sz * (isDesktop ? 0.58 : 0.54);
    const lyingX = Math.min(stopX - sz * 0.08, vw - sz * 0.54);
    const stopEdge = Math.min(vw - (isDesktop ? 90 : 54), stopX - ropeLen);
    const totalMs = 5900;
    const walkEnd = 2700;
    const startTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTs;
      let pose: MascotSpritePose = 'pull_1';
      let x = stopX;
      let y = floorY;
      let rot = 0;
      let opacity = 1;
      let modalEdge = vw;
      let ropeAlpha = 1;
      let scaleY = 1;

      if (elapsed < walkEnd) {
        const overall = elapsed / walkEnd;
        const cycleU = (elapsed % 540) / 540;
        const isPulling = cycleU >= 0.18 && cycleU <= 0.82;
        x = startX + (stopX - startX) * overall;
        y = floorY - (isPulling ? Math.abs(Math.sin(elapsed * 0.015)) * 4 : 0);
        pose = Math.floor(elapsed / 180) % 2 === 0 ? 'pull_1' : 'pull_2';
        rot = isPulling ? 10 : 6;
        modalEdge = Math.min(stopEdge, x - sz * 0.1 - ropeLen);
      } else {
        const post = elapsed - walkEnd;
        const stretchP = clamp01(post / 540);
        modalEdge = stopEdge + Math.max(0, vw - stopEdge) * easeOutCubic(stretchP);
        ropeAlpha = Math.max(0, 1 - post / 380);
        if (elapsed < 2980) {
          const p = clamp01(post / 280);
          pose = 'fall_panic';
          x = stopX + (lyingX - stopX) * p;
          y = floorY - Math.sin(p * Math.PI) * 14;
          rot = 8 - 84 * p * p;
        } else {
          pose = 'pant_lying';
          x = lyingX;
          y = floorY;
          rot = 0;
          scaleY = 1 + Math.sin(((elapsed - 2980) / 560) * Math.PI * 2) * 0.06;
          if (elapsed > 5450) {
            opacity = 1 - easeOutCubic(clamp01((elapsed - 5450) / 450));
          }
        }
      }

      if (modalStageRef.current) {
        const offsetX = Math.min(0, modalEdge - vw);
        modalStageRef.current.style.transformOrigin = '0% 50%';
        modalStageRef.current.style.transform =
          elapsed < 3240 ? `translate3d(${offsetX.toFixed(1)}px, 0, 0)` : '';
      }

      frameRef.current = {
        pose,
        frameIndex: Math.floor((elapsed * MASCOT_ANIMATION_FPS) / 1000),
        sitLegSwingDeg: 0,
        sitUpperTiltDeg: 0,
        seatAnchorRatio: 0.96,
        bodyOffsetX: 0,
        bodyOffsetY: 0,
        bodyRotateDeg: 0,
        bodyScaleX: 1,
        bodyScaleY: 1,
      };

      if (actorWrapperRef.current) {
        actorWrapperRef.current.style.transform = `translate3d(${(x - sz * 0.5).toFixed(1)}px, ${(y - sz).toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg) scale(1, ${scaleY.toFixed(3)})`;
        actorWrapperRef.current.style.opacity = opacity.toFixed(3);
      }

      if (ctx) {
        ctx.clearRect(0, 0, vw, vh);
        if (ropeAlpha > 0.02 && modalEdge < x) {
          ctx.save();
          ctx.globalAlpha = ropeAlpha;
          ctx.strokeStyle = '#C99457';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(Math.max(0, modalEdge), floorY - sz * 0.56);
          ctx.lineTo(x - sz * 0.1, floorY - sz * 0.56);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (elapsed < totalMs) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        onCompleteRef.current();
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (modalStageRef.current) modalStageRef.current.style.transform = '';
    };
  }, [active, modalStageRef]);

  if (!active) return null;

  return (
    <div className="fixed inset-0 z-[55] overflow-hidden select-none pointer-events-none" aria-hidden="true">
      <canvas ref={fxCanvasRef} className="absolute inset-0 w-full h-full z-10" />
      <div
        ref={actorWrapperRef}
        className="absolute left-0 top-0 z-20 will-change-transform"
        style={{ width: `${sizePx}px`, height: `${sizePx}px`, transformOrigin: '50% 100%' }}
      >
        <UgolyokMascotCanvas frameRef={frameRef} facingLeft={false} sizePx={sizePx} version={version} />
      </div>
    </div>
  );
};
