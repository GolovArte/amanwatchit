import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { CastleGameHost } from '../../idleRpg/castleLife';
import { UGOLYOK_V2_FULL_FRAME_URLS } from '../dev/ugolyokAssets';
import type { SnezhokDealerAnimState } from './SnezhokDealerPortrait';
import {
  preloadSnezhokSprites,
  SnezhokLiveSpriteCanvas,
  type SnezhokLiveEnergyMode,
  type SnezhokLiveSpriteCanvasHandle,
} from './SnezhokLiveSpriteCanvas';
import { sampleConcertDanceFrame } from './snezhokConcertDance';

export type SnezhokFullFrameId =
  | 'idle'
  | 'talk'
  | 'smug'
  | 'shock'
  | 'beckon'
  | 'curtsy'
  | 'cheer'
  | 'dance_left'
  | 'dance_right';

export const SNEZHOK_FULL_FRAME_URLS: Record<SnezhokFullFrameId, string> = {
  idle: '/assets/npcs/snezhok_full_idle.webp?v=2',
  talk: '/assets/npcs/snezhok_full_talk.webp?v=2',
  smug: '/assets/npcs/snezhok_full_smug.webp?v=2',
  shock: '/assets/npcs/snezhok_full_shock.webp?v=2',
  beckon: '/assets/npcs/snezhok_full_beckon.webp?v=2',
  curtsy: '/assets/npcs/snezhok_full_curtsy.webp?v=2',
  cheer: '/assets/npcs/snezhok_full_cheer.webp?v=2',
  dance_left: '/assets/npcs/snezhok_full_dance_left.webp?v=2',
  dance_right: '/assets/npcs/snezhok_full_dance_right.webp?v=2',
};

const ALL_FULL_FRAME_URLS: readonly string[] = [
  SNEZHOK_FULL_FRAME_URLS.idle,
  SNEZHOK_FULL_FRAME_URLS.talk,
  SNEZHOK_FULL_FRAME_URLS.smug,
  SNEZHOK_FULL_FRAME_URLS.shock,
  SNEZHOK_FULL_FRAME_URLS.beckon,
  SNEZHOK_FULL_FRAME_URLS.curtsy,
  SNEZHOK_FULL_FRAME_URLS.cheer,
  SNEZHOK_FULL_FRAME_URLS.dance_left,
  SNEZHOK_FULL_FRAME_URLS.dance_right,
];

const ALL_UGOLYOK_FULL_FRAME_URLS: readonly string[] = [
  UGOLYOK_V2_FULL_FRAME_URLS.idle,
  UGOLYOK_V2_FULL_FRAME_URLS.talk,
  UGOLYOK_V2_FULL_FRAME_URLS.smug,
  UGOLYOK_V2_FULL_FRAME_URLS.shock,
  UGOLYOK_V2_FULL_FRAME_URLS.beckon,
  UGOLYOK_V2_FULL_FRAME_URLS.curtsy,
  UGOLYOK_V2_FULL_FRAME_URLS.cheer,
  UGOLYOK_V2_FULL_FRAME_URLS.dance_left,
  UGOLYOK_V2_FULL_FRAME_URLS.dance_right,
];

interface DanceStep {
  frame: SnezhokFullFrameId;
  durationMs: number;
  motionClass: string;
}

const TAVERN_DANCE_ROUTINE: readonly DanceStep[] = [
  { frame: 'dance_left', durationMs: 470, motionClass: 'snezhok-full-dance-left' },
  { frame: 'dance_right', durationMs: 470, motionClass: 'snezhok-full-dance-right' },
  { frame: 'cheer', durationMs: 560, motionClass: 'snezhok-full-cheer-hop' },
  { frame: 'dance_right', durationMs: 470, motionClass: 'snezhok-full-dance-right' },
  { frame: 'dance_left', durationMs: 470, motionClass: 'snezhok-full-dance-left' },
  { frame: 'curtsy', durationMs: 820, motionClass: 'snezhok-full-curtsy' },
  { frame: 'beckon', durationMs: 580, motionClass: 'snezhok-full-pose-pop' },
  { frame: 'cheer', durationMs: 620, motionClass: 'snezhok-full-cheer-hop' },
];

const SPIN_GROOVE_ROUTINE: readonly DanceStep[] = [
  { frame: 'dance_left', durationMs: 430, motionClass: 'snezhok-full-dance-left' },
  { frame: 'dance_right', durationMs: 430, motionClass: 'snezhok-full-dance-right' },
];

const IDLE_POSE_CYCLE: readonly {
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

interface FullStateStyle {
  baseFrame: SnezhokFullFrameId;
  allowLipSync: boolean;
  energyMode: SnezhokLiveEnergyMode;
  auraClass: string;
  motionClass: string;
  settleAfterMs?: number;
}

function getFullStateStyle(state: SnezhokDealerAnimState): FullStateStyle {
  switch (state) {
    case 'dealing':
      return {
        baseFrame: 'dance_left',
        allowLipSync: false,
        energyMode: 'lively',
        auraClass: 'bg-[#F59E0B]/28',
        motionClass: 'snezhok-full-dance-left',
      };
    case 'blackjack':
      return {
        baseFrame: 'shock',
        allowLipSync: false,
        energyMode: 'burst',
        auraClass: 'bg-[#FBBF24]/36',
        motionClass: 'snezhok-full-cheer-hop',
        settleAfterMs: 3600,
      };
    case 'win':
      return {
        baseFrame: 'cheer',
        allowLipSync: false,
        energyMode: 'burst',
        auraClass: 'bg-[#FBBF24]/30',
        motionClass: 'snezhok-full-cheer-hop',
        settleAfterMs: 3000,
      };
    case 'dealer_bust':
    case 'push':
      return {
        baseFrame: 'curtsy',
        allowLipSync: false,
        energyMode: 'lively',
        auraClass: 'bg-[#F59E0B]/24',
        motionClass: 'snezhok-full-curtsy',
        settleAfterMs: 2400,
      };
    case 'lose':
    case 'bust':
      return {
        baseFrame: 'smug',
        allowLipSync: true,
        energyMode: 'burst',
        auraClass: 'bg-[#34D399]/24',
        motionClass: 'snezhok-full-pose-pop',
        settleAfterMs: 2600,
      };
    default:
      return {
        baseFrame: 'idle',
        allowLipSync: true,
        energyMode: 'calm',
        auraClass: 'bg-[#D4A853]/18',
        motionClass: 'snezhok-full-idle',
      };
  }
}

export interface SnezhokFullBodyPortraitProps {
  host?: CastleGameHost;
  state?: SnezhokDealerAnimState;
  quipTrigger?: string;
  actionTrigger?: number;
  /** Increment to trigger a lively multi-step tavern dance burst on demand! */
  danceTrigger?: number;
  /** Keep dancing continuously while true (e.g. during toggled dance mode). */
  dancing?: boolean;
  /** Choose choreography: 'tavern' (classic short loop) or 'concert50s' (smooth 50s seamless concert loop). */
  danceRoutine?: 'tavern' | 'concert50s';
  mirrored?: boolean;
  className?: string;
}

const ALL_MOTION_CLASSES: readonly string[] = [
  'snezhok-full-idle',
  'snezhok-full-dance-left',
  'snezhok-full-dance-right',
  'snezhok-full-cheer-hop',
  'snezhok-full-curtsy',
  'snezhok-full-pose-pop',
];

function replayCssAnimation(el: HTMLElement | null): void {
  if (!el || typeof el.getAnimations !== 'function') return;
  const anims = el.getAnimations();
  for (let i = 0; i < anims.length; i += 1) {
    const anim = anims[i];
    anim.cancel();
    anim.play();
  }
}

function readPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Full-height (head-to-boots) animated Snezhok host rig with 9 unified pixel-art frames:
 * idle expressions, beckon, curtsy, victory cheer, and rhythmic left/right tavern & concert dances.
 */
export const SnezhokFullBodyPortrait = memo(function SnezhokFullBodyPortrait({
  host = 'snezhok',
  state = 'idle',
  quipTrigger,
  actionTrigger = 0,
  danceTrigger = 0,
  dancing = false,
  danceRoutine = 'tavern',
  mirrored = false,
  className = '',
}: SnezhokFullBodyPortraitProps) {
  const frameUrlMap = host === 'ugolyok' ? UGOLYOK_V2_FULL_FRAME_URLS : SNEZHOK_FULL_FRAME_URLS;
  const allHostFrameUrls =
    host === 'ugolyok' ? ALL_UGOLYOK_FULL_FRAME_URLS : ALL_FULL_FRAME_URLS;

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(
    readPrefersReducedMotion
  );
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [danceBurstActive, setDanceBurstActive] = useState<boolean>(false);
  const [jackpotDanceKey, setJackpotDanceKey] = useState<string | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const concertMotionRef = useRef<HTMLDivElement | null>(null);
  const spriteCanvasRef = useRef<SnezhokLiveSpriteCanvasHandle | null>(null);

  const prevQuipRef = useRef<string | undefined>(quipTrigger);
  const prevDanceTriggerRef = useRef<number>(danceTrigger);
  const lipFrameRef = useRef<SnezhokFullFrameId | null>(null);
  const idleWinkRef = useRef<boolean>(false);
  const idlePoseIdxRef = useRef<number>(0);
  const danceStepIdxRef = useRef<number>(0);
  const activeFrameIdRef = useRef<SnezhokFullFrameId>(getFullStateStyle(state).baseFrame);
  const activeMotionClassRef = useRef<string>('');
  const initialFrameUrlRef = useRef<string>(
    frameUrlMap[getFullStateStyle(state).baseFrame]
  );

  // Preload and decode all 9 full-body sprites for the active host so lever pulls never stall
  useEffect(() => {
    preloadSnezhokSprites(allHostFrameUrls);
    spriteCanvasRef.current?.setFrameUrl(frameUrlMap[activeFrameIdRef.current]);
  }, [allHostFrameUrls, frameUrlMap]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const rawKey = `${state}-${actionTrigger}`;
  const rawStyle = useMemo(() => getFullStateStyle(state), [state]);

  // Settle non-looping result reactions back to idle (never calls setState synchronously on reset)
  useEffect(() => {
    if (!rawStyle.settleAfterMs) return;
    const t = window.setTimeout(() => setSettledKey(rawKey), rawStyle.settleAfterMs);
    return () => window.clearTimeout(t);
  }, [rawKey, rawStyle.settleAfterMs]);

  const settledToIdle = settledKey !== null && settledKey === rawKey;
  const effectiveState: SnezhokDealerAnimState = settledToIdle ? 'idle' : state;
  const activeStyle = useMemo(() => getFullStateStyle(effectiveState), [effectiveState]);

  const effectiveStyleRef = useRef<FullStateStyle>(activeStyle);
  const mirroredRef = useRef<boolean>(mirrored);
  effectiveStyleRef.current = activeStyle;
  mirroredRef.current = mirrored;

  // On-demand dance burst whenever danceTrigger increments
  useEffect(() => {
    if (prevDanceTriggerRef.current === danceTrigger) return;
    prevDanceTriggerRef.current = danceTrigger;
    if (danceTrigger <= 0 || prefersReducedMotion) return;
    danceStepIdxRef.current = 0;
    spriteCanvasRef.current?.injectImpulse(1.2);
    setDanceBurstActive(true);
    const totalMs = TAVERN_DANCE_ROUTINE.reduce((acc, s) => acc + s.durationMs, 0);
    const timer = window.setTimeout(() => setDanceBurstActive(false), totalMs + 80);
    return () => window.clearTimeout(timer);
  }, [danceTrigger, prefersReducedMotion]);

  // Automatic celebratory mini-dance right after a jackpot shock moment
  useEffect(() => {
    if (state !== 'blackjack' || prefersReducedMotion) return;
    const t1 = window.setTimeout(() => setJackpotDanceKey(rawKey), 780);
    const t2 = window.setTimeout(() => setJackpotDanceKey(null), 3500);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [prefersReducedMotion, rawKey, state]);

  const jackpotDance = state === 'blackjack' && jackpotDanceKey === rawKey;
  const isConcert50s = !prefersReducedMotion && dancing && danceRoutine === 'concert50s';
  const isSpinGrooving = effectiveState === 'dealing' && !prefersReducedMotion && !isConcert50s;
  const isFullDancing =
    !prefersReducedMotion &&
    !isConcert50s &&
    (dancing || danceBurstActive || jackpotDance);

  const applyRigVisualRef = useRef<
    (
      frame: SnezhokFullFrameId,
      motionClass: string,
      energyMode: SnezhokLiveEnergyMode,
      nextMirrored: boolean,
      forceReplay?: boolean
    ) => void
  >(() => {});

  const applyRigVisual = (
    frame: SnezhokFullFrameId,
    motionClass: string,
    energyMode: SnezhokLiveEnergyMode,
    nextMirrored: boolean,
    forceReplay = false
  ) => {
    if (activeFrameIdRef.current !== frame) {
      activeFrameIdRef.current = frame;
      spriteCanvasRef.current?.setFrameUrl(frameUrlMap[frame]);
      rootRef.current?.setAttribute('data-pose', frame);
    }
    spriteCanvasRef.current?.setEnergyMode(energyMode);
    spriteCanvasRef.current?.setMirrored(nextMirrored);

    const el = concertMotionRef.current;
    if (el) {
      if (activeMotionClassRef.current !== motionClass) {
        for (let i = 0; i < ALL_MOTION_CLASSES.length; i += 1) {
          el.classList.remove(ALL_MOTION_CLASSES[i]);
        }
        if (motionClass) {
          el.classList.add(motionClass);
        }
        activeMotionClassRef.current = motionClass;
      } else if (forceReplay && motionClass) {
        replayCssAnimation(el);
      }
    }
  };
  applyRigVisualRef.current = applyRigVisual;

  // Helper to apply current non-dance standing/state visual from refs
  const applyBaseVisualRef = useRef<(forceReplay?: boolean) => void>(() => {});
  const applyBaseVisual = (forceReplay = false) => {
    if (isConcert50s || isFullDancing || isSpinGrooving) return;
    if (prefersReducedMotion) {
      applyRigVisual(activeStyle.baseFrame, '', activeStyle.energyMode, mirrored, false);
      return;
    }
    if (effectiveState === 'idle') {
      if (lipFrameRef.current) {
        applyRigVisual(lipFrameRef.current, 'snezhok-full-idle', 'lively', mirrored, false);
        return;
      }
      const pose = IDLE_POSE_CYCLE[idlePoseIdxRef.current % IDLE_POSE_CYCLE.length];
      const frame =
        idleWinkRef.current && pose.frame === 'idle'
          ? ('talk' as SnezhokFullFrameId)
          : pose.frame;
      applyRigVisual(
        frame,
        pose.motionClass,
        pose.frame === 'cheer' ? 'lively' : 'calm',
        mirrored,
        forceReplay
      );
      return;
    }
    applyRigVisual(
      lipFrameRef.current ?? activeStyle.baseFrame,
      activeStyle.motionClass,
      activeStyle.energyMode,
      mirrored,
      forceReplay
    );
  };
  applyBaseVisualRef.current = applyBaseVisual;

  // Sync base state/prop changes imperatively to WebGL + DOM (zero extra React re-renders)
  useEffect(() => {
    spriteCanvasRef.current?.setCrossFadeMs(isConcert50s ? 180 : 0);
    if (!isConcert50s && !isFullDancing && !isSpinGrooving) {
      if (!activeStyle.allowLipSync) {
        lipFrameRef.current = null;
      }
      applyBaseVisualRef.current(true);
      spriteCanvasRef.current?.injectImpulse(
        activeStyle.energyMode === 'burst'
          ? 1.35
          : activeStyle.energyMode === 'lively'
            ? 0.85
            : 0.5
      );
    }
  }, [
    actionTrigger,
    activeStyle.allowLipSync,
    activeStyle.baseFrame,
    activeStyle.energyMode,
    activeStyle.motionClass,
    effectiveState,
    isConcert50s,
    isFullDancing,
    isSpinGrooving,
    mirrored,
    prefersReducedMotion,
  ]);

  // Seamless 50-second concert choreography driven at 60fps via direct GPU transform & ref swaps (zero setState!)
  useEffect(() => {
    if (!isConcert50s) {
      if (concertMotionRef.current) {
        concertMotionRef.current.style.transform = '';
      }
      return;
    }

    let rafId = 0;
    const startTime = performance.now();
    let lastCueIndex = -1;

    const tick = (now: number) => {
      const sample = sampleConcertDanceFrame(now - startTime);

      if (concertMotionRef.current) {
        concertMotionRef.current.style.transform = `translate3d(${sample.translateX.toFixed(2)}px, ${sample.translateY.toFixed(2)}px, 0) rotate(${sample.rotateDeg.toFixed(2)}deg) scale(${sample.scaleX.toFixed(4)}, ${sample.scaleY.toFixed(4)})`;
      }

      if (sample.cueIndex !== lastCueIndex) {
        lastCueIndex = sample.cueIndex;
        applyRigVisualRef.current(
          sample.frame,
          '',
          sample.energyMode,
          mirroredRef.current !== sample.mirrored,
          false
        );
        spriteCanvasRef.current?.injectImpulse(
          sample.energyMode === 'burst' ? 1.2 : 0.7
        );
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (concertMotionRef.current) {
        concertMotionRef.current.style.transform = '';
      }
    };
  }, [isConcert50s]);

  // Advance choreographed tavern/spin dance frames on rhythm via refs (zero setState & zero canvas remount!)
  useEffect(() => {
    if (!isFullDancing && !isSpinGrooving) return;
    const routine = isFullDancing ? TAVERN_DANCE_ROUTINE : SPIN_GROOVE_ROUTINE;
    const energy: SnezhokLiveEnergyMode = isFullDancing ? 'burst' : 'lively';
    let alive = true;
    let curIdx = 0;
    let timerId = 0;

    danceStepIdxRef.current = 0;
    const first = routine[0];
    applyRigVisualRef.current(first.frame, first.motionClass, energy, mirroredRef.current, true);
    spriteCanvasRef.current?.injectImpulse(isFullDancing ? 1.15 : 0.8);

    const nextBeat = () => {
      if (!alive) return;
      const step = routine[curIdx % routine.length];
      timerId = window.setTimeout(() => {
        if (!alive) return;
        curIdx = (curIdx + 1) % routine.length;
        danceStepIdxRef.current = curIdx;
        const nextStep = routine[curIdx];
        applyRigVisualRef.current(
          nextStep.frame,
          nextStep.motionClass,
          energy,
          mirroredRef.current,
          true
        );
        spriteCanvasRef.current?.injectImpulse(isFullDancing ? 1.05 : 0.7);
        nextBeat();
      }, step.durationMs);
    };
    nextBeat();

    return () => {
      alive = false;
      window.clearTimeout(timerId);
    };
  }, [isFullDancing, isSpinGrooving]);

  // Automatic natural pose cycling when standing idle (zero setState per pose!)
  useEffect(() => {
    if (
      prefersReducedMotion ||
      effectiveState !== 'idle' ||
      isConcert50s ||
      isFullDancing ||
      isSpinGrooving
    ) {
      return;
    }
    let alive = true;
    let timerId = 0;

    const scheduleNext = () => {
      const waitMs = IDLE_POSE_CYCLE[idlePoseIdxRef.current % IDLE_POSE_CYCLE.length]?.durationMs ?? 3800;
      timerId = window.setTimeout(() => {
        if (!alive) return;
        idlePoseIdxRef.current = (idlePoseIdxRef.current + 1) % IDLE_POSE_CYCLE.length;
        applyBaseVisualRef.current(true);
        spriteCanvasRef.current?.injectImpulse(0.5);
        scheduleNext();
      }, waitMs);
    };
    scheduleNext();

    return () => {
      alive = false;
      window.clearTimeout(timerId);
    };
  }, [effectiveState, isConcert50s, isFullDancing, isSpinGrooving, prefersReducedMotion]);

  // Brief lip-sync talk flutter whenever Snezhok delivers a new quip (zero setState per syllable!)
  useEffect(() => {
    if (prevQuipRef.current === quipTrigger) return;
    prevQuipRef.current = quipTrigger;
    if (
      prefersReducedMotion ||
      !effectiveStyleRef.current.allowLipSync ||
      isFullDancing ||
      isSpinGrooving ||
      isConcert50s
    ) {
      return;
    }
    spriteCanvasRef.current?.injectImpulse(0.55);
    const frames: Array<[SnezhokFullFrameId | null, number]> = [
      ['talk', 0],
      ['idle', 190],
      ['talk', 360],
      ['idle', 560],
      ['talk', 720],
      [null, 940],
    ];
    const timers = frames.map(([f, delay]) =>
      window.setTimeout(() => {
        lipFrameRef.current = f;
        applyBaseVisualRef.current(false);
      }, delay)
    );
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      lipFrameRef.current = null;
      applyBaseVisualRef.current(false);
    };
  }, [isConcert50s, isFullDancing, isSpinGrooving, prefersReducedMotion, quipTrigger]);

  // Occasional playful idle wink while in the base idle pose (zero setState!)
  useEffect(() => {
    if (prefersReducedMotion || effectiveState !== 'idle' || isConcert50s || isFullDancing) {
      idleWinkRef.current = false;
      return;
    }
    let alive = true;
    let t1 = 0;
    let t2 = 0;
    const schedule = () => {
      t1 = window.setTimeout(() => {
        if (!alive) return;
        idleWinkRef.current = true;
        applyBaseVisualRef.current(false);
        t2 = window.setTimeout(() => {
          if (!alive) return;
          idleWinkRef.current = false;
          applyBaseVisualRef.current(false);
          schedule();
        }, 420);
      }, 3600 + Math.random() * 2400);
    };
    schedule();
    return () => {
      alive = false;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      idleWinkRef.current = false;
    };
  }, [effectiveState, isConcert50s, isFullDancing, prefersReducedMotion]);

  const showMusicNotes = isConcert50s || isFullDancing || isSpinGrooving;

  return (
    <div
      ref={rootRef}
      data-fullbody-rig={host}
      data-dealer-state={effectiveState}
      data-pose={activeFrameIdRef.current}
      data-dancing={showMusicNotes ? 'true' : 'false'}
      className={`relative select-none pointer-events-none aspect-[855/1281] ${className}`}
    >
      {/* Grounded contact shadow directly beneath host's boots */}
      <div
        aria-hidden="true"
        className={`absolute bottom-[1.2%] left-1/2 -translate-x-1/2 h-[4.5%] rounded-full bg-black/68 blur-md transition-all duration-300 ${
          showMusicNotes ? 'w-[68%] opacity-85' : 'w-[74%] opacity-70'
        }`}
      />
      {/* Warm candlelit rim halo */}
      <div
        aria-hidden="true"
        className={`absolute inset-x-[6%] top-[8%] bottom-[12%] rounded-full blur-2xl transition-colors duration-500 ${
          showMusicNotes ? 'bg-[#FBBF24]/28' : activeStyle.auraClass
        }`}
      />

      {/* Playful golden musical notes while dancing */}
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

      {/* Unkeyed pose/dance wrapper keeps SnezhokLiveSpriteCanvas WebGL context & all 9 textures alive permanently */}
      <div
        ref={concertMotionRef}
        style={isConcert50s ? { transformOrigin: '50% 96%', willChange: 'transform' } : undefined}
        className="relative w-full h-full flex items-end justify-center"
      >
        <SnezhokLiveSpriteCanvas
          ref={spriteCanvasRef}
          activeFrameUrl={initialFrameUrlRef.current}
          allFrameUrls={allHostFrameUrls}
          energyMode={activeStyle.energyMode}
          impulseTrigger={0}
          mirrored={mirrored}
          reducedMotion={prefersReducedMotion}
          framing="full_body"
          crossFadeMs={isConcert50s ? 180 : 0}
          alt={host === 'ugolyok' ? 'Уголёк в полный рост' : 'Снежок в полный рост'}
        />
      </div>
    </div>
  );
});
