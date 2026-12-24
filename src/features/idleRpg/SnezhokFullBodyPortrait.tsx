import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { SnezhokDealerAnimState } from './SnezhokDealerPortrait';
import {
  SnezhokLiveSpriteCanvas,
  type SnezhokLiveEnergyMode,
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
  idle: '/assets/npcs/snezhok_full_idle.png?v=2',
  talk: '/assets/npcs/snezhok_full_talk.png?v=2',
  smug: '/assets/npcs/snezhok_full_smug.png?v=2',
  shock: '/assets/npcs/snezhok_full_shock.png?v=2',
  beckon: '/assets/npcs/snezhok_full_beckon.png?v=2',
  curtsy: '/assets/npcs/snezhok_full_curtsy.png?v=2',
  cheer: '/assets/npcs/snezhok_full_cheer.png?v=2',
  dance_left: '/assets/npcs/snezhok_full_dance_left.png?v=2',
  dance_right: '/assets/npcs/snezhok_full_dance_right.png?v=2',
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

/**
 * Full-height (head-to-boots) animated Snezhok host rig with 9 unified pixel-art frames:
 * idle expressions, beckon, curtsy, victory cheer, and rhythmic left/right tavern & concert dances.
 */
export const SnezhokFullBodyPortrait: React.FC<SnezhokFullBodyPortraitProps> = ({
  state = 'idle',
  quipTrigger,
  actionTrigger = 0,
  danceTrigger = 0,
  dancing = false,
  danceRoutine = 'tavern',
  mirrored = false,
  className = '',
}) => {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(false);
  const [settledToIdle, setSettledToIdle] = useState<boolean>(false);
  const [lipFrame, setLipFrame] = useState<SnezhokFullFrameId | null>(null);
  const [idleWink, setIdleWink] = useState<boolean>(false);
  const [idlePoseIdx, setIdlePoseIdx] = useState<number>(0);
  const [danceBurstActive, setDanceBurstActive] = useState<boolean>(false);
  const [danceStepIdx, setDanceStepIdx] = useState<number>(0);
  const [stepSeq, setStepSeq] = useState<number>(0);
  const [pulseSeq, setPulseSeq] = useState<number>(0);
  const [concertCue, setConcertCue] = useState<{
    frame: SnezhokFullFrameId;
    energyMode: SnezhokLiveEnergyMode;
    mirrored: boolean;
  }>({
    frame: 'idle',
    energyMode: 'lively',
    mirrored: false,
  });

  const concertMotionRef = useRef<HTMLDivElement | null>(null);
  const prevQuipRef = useRef<string | undefined>(quipTrigger);
  const prevDanceTriggerRef = useRef<number>(danceTrigger);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPrefersReducedMotion(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const rawStyle = useMemo(() => getFullStateStyle(state), [state]);

  // Reset settle timer whenever state or actionTrigger changes
  useEffect(() => {
    setSettledToIdle(false);
    if (!rawStyle.settleAfterMs) return;
    const t = window.setTimeout(() => setSettledToIdle(true), rawStyle.settleAfterMs);
    return () => window.clearTimeout(t);
  }, [actionTrigger, rawStyle.settleAfterMs, state]);

  const effectiveState: SnezhokDealerAnimState = settledToIdle ? 'idle' : state;
  const activeStyle = useMemo(() => getFullStateStyle(effectiveState), [effectiveState]);

  // On-demand dance burst whenever danceTrigger increments
  useEffect(() => {
    if (prevDanceTriggerRef.current === danceTrigger) return;
    prevDanceTriggerRef.current = danceTrigger;
    if (danceTrigger <= 0 || prefersReducedMotion) return;
    setDanceBurstActive(true);
    setDanceStepIdx(0);
    setPulseSeq((s) => s + 1);
    const totalMs = TAVERN_DANCE_ROUTINE.reduce((acc, s) => acc + s.durationMs, 0);
    const timer = window.setTimeout(() => setDanceBurstActive(false), totalMs + 80);
    return () => window.clearTimeout(timer);
  }, [danceTrigger, prefersReducedMotion]);

  // Automatic celebratory mini-dance right after a jackpot shock moment
  const [jackpotDance, setJackpotDance] = useState<boolean>(false);
  useEffect(() => {
    if (state !== 'blackjack' || prefersReducedMotion) {
      setJackpotDance(false);
      return;
    }
    const t1 = window.setTimeout(() => setJackpotDance(true), 780);
    const t2 = window.setTimeout(() => setJackpotDance(false), 3500);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      setJackpotDance(false);
    };
  }, [actionTrigger, prefersReducedMotion, state]);

  const isConcert50s = !prefersReducedMotion && dancing && danceRoutine === 'concert50s';
  const isSpinGrooving = effectiveState === 'dealing' && !prefersReducedMotion && !isConcert50s;
  const isFullDancing =
    !prefersReducedMotion &&
    !isConcert50s &&
    (dancing || danceBurstActive || jackpotDance);

  // Seamless 50-second concert choreography driven at 60fps via direct GPU transform (zero keyframe hitch)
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
        setConcertCue({
          frame: sample.frame,
          energyMode: sample.energyMode,
          mirrored: sample.mirrored,
        });
        setStepSeq((s) => s + 1);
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

  // Advance choreographed tavern/spin dance frames on rhythm
  useEffect(() => {
    if (!isFullDancing && !isSpinGrooving) return;
    const routine = isFullDancing ? TAVERN_DANCE_ROUTINE : SPIN_GROOVE_ROUTINE;
    let alive = true;
    let curIdx = 0;
    let timerId = 0;

    setDanceStepIdx(0);
    setStepSeq((s) => s + 1);

    const nextBeat = () => {
      if (!alive) return;
      const step = routine[curIdx % routine.length];
      timerId = window.setTimeout(() => {
        if (!alive) return;
        curIdx = (curIdx + 1) % routine.length;
        setDanceStepIdx(curIdx);
        setStepSeq((s) => s + 1);
        nextBeat();
      }, step.durationMs);
    };
    nextBeat();

    return () => {
      alive = false;
      window.clearTimeout(timerId);
    };
  }, [isFullDancing, isSpinGrooving]);

  // Automatic natural pose cycling when standing idle (with occasional dance burst!)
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

    const scheduleNext = (idx: number) => {
      const waitMs = IDLE_POSE_CYCLE[idx]?.durationMs ?? 3800;
      timerId = window.setTimeout(() => {
        if (!alive) return;
        const nextIdx = (idx + 1) % IDLE_POSE_CYCLE.length;
        setIdlePoseIdx(nextIdx);
        setStepSeq((s) => s + 1);
        scheduleNext(nextIdx);
      }, waitMs);
    };
    scheduleNext(idlePoseIdx);

    return () => {
      alive = false;
      window.clearTimeout(timerId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveState, isConcert50s, isFullDancing, isSpinGrooving, prefersReducedMotion]);

  // Brief lip-sync talk flutter whenever Snezhok delivers a new quip (only on standing poses)
  useEffect(() => {
    if (prevQuipRef.current === quipTrigger) return;
    prevQuipRef.current = quipTrigger;
    setPulseSeq((s) => s + 1);
    if (prefersReducedMotion || !activeStyle.allowLipSync || isFullDancing || isSpinGrooving) {
      return;
    }
    const frames: Array<[SnezhokFullFrameId | null, number]> = [
      ['talk', 0],
      ['idle', 190],
      ['talk', 360],
      ['idle', 560],
      ['talk', 720],
      [null, 940],
    ];
    const timers = frames.map(([f, delay]) =>
      window.setTimeout(() => setLipFrame(f), delay)
    );
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      setLipFrame(null);
    };
  }, [activeStyle.allowLipSync, isFullDancing, isSpinGrooving, prefersReducedMotion, quipTrigger]);

  // Occasional playful idle wink while in the base idle pose
  useEffect(() => {
    if (prefersReducedMotion || effectiveState !== 'idle' || isConcert50s || isFullDancing) {
      setIdleWink(false);
      return;
    }
    let alive = true;
    let t1 = 0;
    let t2 = 0;
    const schedule = () => {
      t1 = window.setTimeout(() => {
        if (!alive) return;
        setIdleWink(true);
        t2 = window.setTimeout(() => {
          if (!alive) return;
          setIdleWink(false);
          schedule();
        }, 420);
      }, 3600 + Math.random() * 2400);
    };
    schedule();
    return () => {
      alive = false;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [effectiveState, isConcert50s, isFullDancing, prefersReducedMotion]);

  const { activeFrameId, activeMotionClass, activeEnergyMode, animKey } = useMemo(() => {
    if (isConcert50s) {
      return {
        activeFrameId: concertCue.frame,
        activeMotionClass: '',
        activeEnergyMode: concertCue.energyMode,
        animKey: 'concert50s-continuous',
      };
    }

    if (isFullDancing) {
      const step = TAVERN_DANCE_ROUTINE[danceStepIdx % TAVERN_DANCE_ROUTINE.length];
      return {
        activeFrameId: step.frame,
        activeMotionClass: step.motionClass,
        activeEnergyMode: 'burst' as SnezhokLiveEnergyMode,
        animKey: `dance-${stepSeq}`,
      };
    }

    if (isSpinGrooving) {
      const step = SPIN_GROOVE_ROUTINE[danceStepIdx % SPIN_GROOVE_ROUTINE.length];
      return {
        activeFrameId: step.frame,
        activeMotionClass: step.motionClass,
        activeEnergyMode: 'lively' as SnezhokLiveEnergyMode,
        animKey: `spin-${stepSeq}`,
      };
    }

    if (effectiveState === 'idle' && !prefersReducedMotion) {
      if (lipFrame) {
        return {
          activeFrameId: lipFrame,
          activeMotionClass: 'snezhok-full-idle',
          activeEnergyMode: 'lively' as SnezhokLiveEnergyMode,
          animKey: 'idle-talk',
        };
      }
      const pose = IDLE_POSE_CYCLE[idlePoseIdx % IDLE_POSE_CYCLE.length];
      const frame =
        idleWink && pose.frame === 'idle' ? ('talk' as SnezhokFullFrameId) : pose.frame;
      return {
        activeFrameId: frame,
        activeMotionClass: pose.motionClass,
        activeEnergyMode: (pose.frame === 'cheer' ? 'lively' : 'calm') as SnezhokLiveEnergyMode,
        animKey: `idle-${idlePoseIdx}-${pose.frame}`,
      };
    }

    return {
      activeFrameId: prefersReducedMotion
        ? activeStyle.baseFrame
        : lipFrame ?? activeStyle.baseFrame,
      activeMotionClass: prefersReducedMotion ? '' : activeStyle.motionClass,
      activeEnergyMode: activeStyle.energyMode,
      animKey: `state-${effectiveState}-${actionTrigger}`,
    };
  }, [
    actionTrigger,
    activeStyle.baseFrame,
    activeStyle.energyMode,
    activeStyle.motionClass,
    concertCue.energyMode,
    concertCue.frame,
    danceStepIdx,
    effectiveState,
    idlePoseIdx,
    idleWink,
    isConcert50s,
    isFullDancing,
    isSpinGrooving,
    lipFrame,
    prefersReducedMotion,
    stepSeq,
  ]);

  const showMusicNotes = isConcert50s || isFullDancing || isSpinGrooving;
  const effectiveMirrored = isConcert50s ? mirrored !== concertCue.mirrored : mirrored;

  return (
    <div
      data-fullbody-rig="snezhok"
      data-dealer-state={effectiveState}
      data-pose={activeFrameId}
      data-dancing={showMusicNotes ? 'true' : 'false'}
      className={`relative select-none pointer-events-none aspect-[855/1281] ${className}`}
    >
      {/* Grounded contact shadow directly beneath Snezhok's boots */}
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

      {/* Playful golden musical notes while Snezhok dances */}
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

      {/* Animated pose/dance wrapper (never remounts during continuous concert50s loop) */}
      <div
        key={animKey}
        ref={concertMotionRef}
        style={isConcert50s ? { transformOrigin: '50% 96%', willChange: 'transform' } : undefined}
        className={`relative w-full h-full flex items-end justify-center ${activeMotionClass}`}
      >
        <SnezhokLiveSpriteCanvas
          activeFrameUrl={SNEZHOK_FULL_FRAME_URLS[activeFrameId]}
          allFrameUrls={ALL_FULL_FRAME_URLS}
          energyMode={activeEnergyMode}
          impulseTrigger={actionTrigger + pulseSeq + stepSeq}
          mirrored={effectiveMirrored}
          reducedMotion={prefersReducedMotion}
          framing="full_body"
          crossFadeMs={isConcert50s ? 180 : 0}
          alt="Снежок в полный рост"
        />
      </div>
    </div>
  );
};
