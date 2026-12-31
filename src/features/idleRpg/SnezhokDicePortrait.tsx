import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { CastleGameHost } from '../../idleRpg/castleLife';
import { UGOLYOK_V2_DICE_FRAME_URLS } from '../dev/ugolyokAssets';
import type { DicePokerOutcome } from '../../types';
import {
  SnezhokLiveSpriteCanvas,
  type SnezhokLiveEnergyMode,
  type SnezhokLiveSpriteCanvasHandle,
} from './SnezhokLiveSpriteCanvas';

/**
 * Semantic animation states for Snezhok seated across the 3D castle dice poker table.
 */
export type SnezhokDiceAnimState =
  | 'idle'
  | 'watching_shake'
  | 'shaking'
  | 'throwing'
  | 'player_turn'
  | 'win'
  | 'big_win'
  | 'lose'
  | 'draw';

export type SnezhokDiceFrameId =
  | 'idle'
  | 'blink'
  | 'talk'
  | 'shake'
  | 'throw'
  | 'peek'
  | 'smug'
  | 'shock';

interface TimelineStep {
  frame: SnezhokDiceFrameId;
  durationMs: number;
}

type ComicEmoteKind = 'giggle' | 'shock' | 'mega_shock' | 'rattle' | null;

interface DiceAnimConfig {
  timeline: readonly TimelineStep[];
  entryBridge?: readonly TimelineStep[];
  staticFrame: SnezhokDiceFrameId;
  loop: boolean;
  settleToIdle?: boolean;
  allowLipSync: boolean;
  lipSyncRestFrame: SnezhokDiceFrameId;
  lipSyncDelayMs: number;
  emote: ComicEmoteKind;
  motionClass: string;
  auraClass: string;
}

export const SNEZHOK_DICE_FRAME_URLS: Record<SnezhokDiceFrameId, string> = {
  idle: '/assets/npcs/snezhok_dice_idle.webp?v=1',
  blink: '/assets/npcs/snezhok_dice_blink.webp?v=1',
  talk: '/assets/npcs/snezhok_dice_talk.webp?v=1',
  shake: '/assets/npcs/snezhok_dice_shake.webp?v=1',
  throw: '/assets/npcs/snezhok_dice_throw.webp?v=1',
  peek: '/assets/npcs/snezhok_dice_peek.webp?v=1',
  smug: '/assets/npcs/snezhok_dice_smug.webp?v=1',
  shock: '/assets/npcs/snezhok_dice_shock.webp?v=1',
};

const ALL_DICE_FRAME_IDS: readonly SnezhokDiceFrameId[] = [
  'idle',
  'blink',
  'talk',
  'shake',
  'throw',
  'peek',
  'smug',
  'shock',
];

const ALL_DICE_FRAME_URLS: readonly string[] = ALL_DICE_FRAME_IDS.map(
  (frameId) => SNEZHOK_DICE_FRAME_URLS[frameId]
);

const ALL_UGOLYOK_DICE_FRAME_URLS: readonly string[] = ALL_DICE_FRAME_IDS.map(
  (frameId) => UGOLYOK_V2_DICE_FRAME_URLS[frameId]
);

function mapDiceStateToLiveEnergy(state: SnezhokDiceAnimState): SnezhokLiveEnergyMode {
  switch (state) {
    case 'shaking':
      return 'shake';
    case 'throwing':
    case 'win':
    case 'big_win':
    case 'lose':
      return 'burst';
    case 'watching_shake':
      return 'lively';
    default:
      return 'calm';
  }
}

const BLINK_BRIDGE: readonly TimelineStep[] = [{ frame: 'blink', durationMs: 110 }];

const IDLE_TIMELINE: readonly TimelineStep[] = [
  { frame: 'idle', durationMs: 2100 },
  { frame: 'blink', durationMs: 150 },
  { frame: 'idle', durationMs: 2350 },
  { frame: 'blink', durationMs: 135 },
  { frame: 'idle', durationMs: 165 },
  { frame: 'blink', durationMs: 145 },
  { frame: 'idle', durationMs: 1900 },
  { frame: 'peek', durationMs: 820 },
  { frame: 'blink', durationMs: 145 },
];

const WATCHING_SHAKE_TIMELINE: readonly TimelineStep[] = [
  { frame: 'peek', durationMs: 650 },
  { frame: 'idle', durationMs: 420 },
  { frame: 'blink', durationMs: 120 },
  { frame: 'peek', durationMs: 750 },
];

const SHAKING_TIMELINE: readonly TimelineStep[] = [
  { frame: 'shake', durationMs: 180 },
  { frame: 'idle', durationMs: 95 },
  { frame: 'shake', durationMs: 190 },
  { frame: 'talk', durationMs: 110 },
  { frame: 'shake', durationMs: 180 },
];

const THROWING_TIMELINE: readonly TimelineStep[] = [
  { frame: 'shake', durationMs: 110 },
  { frame: 'throw', durationMs: 520 },
  { frame: 'peek', durationMs: 440 },
  { frame: 'blink', durationMs: 125 },
  { frame: 'idle', durationMs: 180 },
];

const PLAYER_TURN_TIMELINE: readonly TimelineStep[] = [
  { frame: 'peek', durationMs: 1750 },
  { frame: 'blink', durationMs: 145 },
  { frame: 'peek', durationMs: 1450 },
  { frame: 'blink', durationMs: 130 },
  { frame: 'idle', durationMs: 1200 },
  { frame: 'blink', durationMs: 145 },
  { frame: 'shake', durationMs: 360 },
  { frame: 'idle', durationMs: 950 },
  { frame: 'blink', durationMs: 140 },
];

const WIN_SHOCK_TIMELINE: readonly TimelineStep[] = [
  { frame: 'shock', durationMs: 960 },
  { frame: 'blink', durationMs: 175 },
  { frame: 'shock', durationMs: 440 },
  { frame: 'blink', durationMs: 185 },
  { frame: 'peek', durationMs: 620 },
  { frame: 'blink', durationMs: 150 },
  { frame: 'idle', durationMs: 140 },
];

const BIG_WIN_SHOCK_TIMELINE: readonly TimelineStep[] = [
  { frame: 'shock', durationMs: 1180 },
  { frame: 'blink', durationMs: 170 },
  { frame: 'shock', durationMs: 540 },
  { frame: 'blink', durationMs: 190 },
  { frame: 'peek', durationMs: 680 },
  { frame: 'blink', durationMs: 155 },
  { frame: 'idle', durationMs: 140 },
];

const SMUG_TIMELINE: readonly TimelineStep[] = [
  { frame: 'smug', durationMs: 560 },
  { frame: 'talk', durationMs: 220 },
  { frame: 'smug', durationMs: 500 },
  { frame: 'blink', durationMs: 180 },
  { frame: 'smug', durationMs: 520 },
  { frame: 'blink', durationMs: 165 },
  { frame: 'idle', durationMs: 140 },
];

const DRAW_TIMELINE: readonly TimelineStep[] = [
  { frame: 'peek', durationMs: 520 },
  { frame: 'blink', durationMs: 120 },
  { frame: 'talk', durationMs: 280 },
  { frame: 'blink', durationMs: 130 },
  { frame: 'idle', durationMs: 240 },
];

const ANIM_CONFIGS: Record<SnezhokDiceAnimState, DiceAnimConfig> = {
  idle: {
    timeline: IDLE_TIMELINE,
    entryBridge: BLINK_BRIDGE,
    staticFrame: 'idle',
    loop: true,
    allowLipSync: true,
    lipSyncRestFrame: 'idle',
    lipSyncDelayMs: 40,
    emote: null,
    motionClass: 'snezhok-dealer-idle',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(232,178,94,0.26)_0%,rgba(196,112,48,0.12)_45%,transparent_72%)]',
  },
  watching_shake: {
    timeline: WATCHING_SHAKE_TIMELINE,
    staticFrame: 'peek',
    loop: true,
    allowLipSync: false,
    lipSyncRestFrame: 'peek',
    lipSyncDelayMs: 0,
    emote: null,
    motionClass: 'snezhok-dealer-turn',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(245,196,98,0.34)_0%,rgba(212,140,56,0.14)_46%,transparent_72%)]',
  },
  shaking: {
    timeline: SHAKING_TIMELINE,
    staticFrame: 'shake',
    loop: true,
    allowLipSync: false,
    lipSyncRestFrame: 'shake',
    lipSyncDelayMs: 0,
    emote: 'rattle',
    motionClass: 'snezhok-dice-shaking',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(251,191,36,0.38)_0%,rgba(212,140,56,0.16)_46%,transparent_72%)]',
  },
  throwing: {
    timeline: THROWING_TIMELINE,
    staticFrame: 'throw',
    loop: false,
    settleToIdle: true,
    allowLipSync: false,
    lipSyncRestFrame: 'throw',
    lipSyncDelayMs: 0,
    emote: null,
    motionClass: 'snezhok-dice-throwing',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(251,191,36,0.42)_0%,rgba(212,140,56,0.18)_46%,transparent_72%)]',
  },
  player_turn: {
    timeline: PLAYER_TURN_TIMELINE,
    entryBridge: BLINK_BRIDGE,
    staticFrame: 'peek',
    loop: true,
    allowLipSync: true,
    lipSyncRestFrame: 'peek',
    lipSyncDelayMs: 60,
    emote: null,
    motionClass: 'snezhok-dealer-turn',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(232,182,96,0.30)_0%,rgba(182,126,56,0.12)_45%,transparent_72%)]',
  },
  win: {
    timeline: WIN_SHOCK_TIMELINE,
    staticFrame: 'shock',
    loop: false,
    settleToIdle: true,
    allowLipSync: false,
    lipSyncRestFrame: 'shock',
    lipSyncDelayMs: 0,
    emote: 'shock',
    motionClass: 'snezhok-dealer-surprised',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(74,222,128,0.26)_0%,rgba(212,168,83,0.14)_48%,transparent_72%)]',
  },
  big_win: {
    timeline: BIG_WIN_SHOCK_TIMELINE,
    staticFrame: 'shock',
    loop: false,
    settleToIdle: true,
    allowLipSync: false,
    lipSyncRestFrame: 'shock',
    lipSyncDelayMs: 0,
    emote: 'mega_shock',
    motionClass: 'snezhok-dealer-blackjack-shock',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(251,191,36,0.42)_0%,rgba(245,158,11,0.18)_48%,transparent_74%)]',
  },
  lose: {
    timeline: SMUG_TIMELINE,
    entryBridge: BLINK_BRIDGE,
    staticFrame: 'smug',
    loop: false,
    settleToIdle: true,
    allowLipSync: false,
    lipSyncRestFrame: 'smug',
    lipSyncDelayMs: 0,
    emote: 'giggle',
    motionClass: 'snezhok-dealer-smug',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(248,113,113,0.26)_0%,rgba(212,140,72,0.14)_48%,transparent_72%)]',
  },
  draw: {
    timeline: DRAW_TIMELINE,
    entryBridge: BLINK_BRIDGE,
    staticFrame: 'idle',
    loop: false,
    settleToIdle: true,
    allowLipSync: false,
    lipSyncRestFrame: 'idle',
    lipSyncDelayMs: 0,
    emote: null,
    motionClass: 'snezhok-dealer-push',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(212,168,83,0.28)_0%,rgba(148,118,74,0.12)_46%,transparent_72%)]',
  },
};

export function deriveSnezhokDiceAnimState(params: {
  snezhokCupPhase: 'idle' | 'shaking' | 'throwing';
  playerCupGrabbed: boolean;
  isRolling: boolean;
  roundPhase: 'idle' | 'player_reroll' | 'resolved' | undefined;
  outcomeRevealed: boolean;
  outcome: DicePokerOutcome;
}): SnezhokDiceAnimState {
  const {
    snezhokCupPhase,
    playerCupGrabbed,
    isRolling,
    roundPhase,
    outcomeRevealed,
    outcome,
  } = params;

  if (snezhokCupPhase === 'throwing') return 'throwing';
  if (snezhokCupPhase === 'shaking') return 'shaking';
  if (playerCupGrabbed) return 'watching_shake';
  if (isRolling) return 'watching_shake';
  if (roundPhase === 'resolved' && outcomeRevealed && outcome) {
    if (outcome === 'poker_win' || outcome === 'quads_win') return 'big_win';
    if (outcome === 'win') return 'win';
    if (outcome === 'lose') return 'lose';
    if (outcome === 'draw') return 'draw';
  }
  if (roundPhase === 'player_reroll') return 'player_turn';
  return 'idle';
}

const preloadedDiceUrls = new Set<string>();

function preloadDiceFrames(frameUrls: Record<SnezhokDiceFrameId, string>): void {
  if (typeof Image === 'undefined') return;
  for (const id of ALL_DICE_FRAME_IDS) {
    const url = frameUrls[id];
    if (!url || preloadedDiceUrls.has(url)) continue;
    preloadedDiceUrls.add(url);
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.src = url;
  }
}

const DiceComicEmote: React.FC<{ kind: ComicEmoteKind }> = ({ kind }) => {
  if (!kind) return null;

  if (kind === 'rattle') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-3 sm:-left-5 top-[22%] z-10 snezhok-emote-float"
      >
        <span className="font-display font-black text-sm sm:text-base leading-none text-[#FDE68A] drop-shadow-[0_2px_0_rgba(24,12,6,0.95)]">
          ✦
        </span>
      </div>
    );
  }

  if (kind === 'giggle') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-4 sm:-right-6 top-[12%] z-10 flex flex-col items-center gap-0.5 snezhok-emote-float"
      >
        <span className="font-display font-black text-base sm:text-xl leading-none text-[#FDE68A] drop-shadow-[0_2px_0_rgba(24,12,6,0.95)]">
          ♪
        </span>
        <span className="font-display font-bold text-xs sm:text-sm leading-none text-[#FCA5A5] translate-x-1.5 drop-shadow-[0_2px_0_rgba(24,12,6,0.95)]">
          ✦
        </span>
      </div>
    );
  }

  if (kind === 'mega_shock' || kind === 'shock') {
    const isMega = kind === 'mega_shock';
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-4 sm:-right-6 top-[10%] z-10 snezhok-emote-shock"
      >
        <span
          className={`font-display font-black tracking-tight leading-none drop-shadow-[0_2px_0_rgba(18,8,10,0.96)] ${
            isMega
              ? 'text-xl sm:text-3xl text-[#FDE047]'
              : 'text-lg sm:text-2xl text-[#FCA5A5]'
          }`}
        >
          {isMega ? '?!' : '!'}
        </span>
      </div>
    );
  }

  return null;
};

export interface SnezhokDicePortraitProps {
  host?: CastleGameHost;
  state: SnezhokDiceAnimState;
  quipTrigger?: string;
  actionTrigger?: number;
  className?: string;
}

function replayCssAnimation(el: HTMLElement | null): void {
  if (!el || typeof el.getAnimations !== 'function') return;
  const anims = el.getAnimations();
  for (let i = 0; i < anims.length; i += 1) {
    const anim = anims[i];
    anim.cancel();
    anim.play();
  }
}

function pulseStateShift(el: HTMLElement | null): void {
  if (!el) return;
  if (!el.classList.contains('snezhok-dealer-state-shift')) {
    el.classList.add('snezhok-dealer-state-shift');
    return;
  }
  replayCssAnimation(el);
}

function readPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const SnezhokDicePortrait = memo(function SnezhokDicePortrait({
  host = 'snezhok',
  state,
  quipTrigger,
  actionTrigger = 0,
  className = '',
}: SnezhokDicePortraitProps) {
  const frameUrlMap = host === 'ugolyok' ? UGOLYOK_V2_DICE_FRAME_URLS : SNEZHOK_DICE_FRAME_URLS;
  const allHostFrameUrls =
    host === 'ugolyok' ? ALL_UGOLYOK_DICE_FRAME_URLS : ALL_DICE_FRAME_URLS;

  const [settledState, setSettledState] = useState<SnezhokDiceAnimState | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(
    readPrefersReducedMotion
  );

  const rootRef = useRef<HTMLDivElement | null>(null);
  const rigMotionRef = useRef<HTMLDivElement | null>(null);
  const stateShiftRef = useRef<HTMLDivElement | null>(null);
  const spriteCanvasRef = useRef<SnezhokLiveSpriteCanvasHandle | null>(null);

  const prevQuipRef = useRef<string | undefined>(quipTrigger);
  const prevStateRef = useRef<SnezhokDiceAnimState>(state);
  const prevActionTriggerRef = useRef<number>(actionTrigger);
  const hasShiftedRef = useRef<boolean>(false);
  const stepIndexRef = useRef<number>(0);
  const lipSyncFrameRef = useRef<SnezhokDiceFrameId | null>(null);

  const settledToIdle = settledState !== null && settledState === state;
  const effectiveState: SnezhokDiceAnimState = settledToIdle ? 'idle' : state;
  const config = ANIM_CONFIGS[effectiveState] ?? ANIM_CONFIGS.idle;
  const effectiveStateRef = useRef<SnezhokDiceAnimState>(effectiveState);
  const activeFrameIdRef = useRef<SnezhokDiceFrameId>(config.staticFrame);
  const initialCanvasFrameUrlRef = useRef<string>(frameUrlMap[config.staticFrame]);
  const applyTimelineFrameRef = useRef<(() => void) | null>(null);

  effectiveStateRef.current = effectiveState;

  useEffect(() => {
    preloadDiceFrames(frameUrlMap);
    spriteCanvasRef.current?.setFrameUrl(frameUrlMap[activeFrameIdRef.current]);
  }, [frameUrlMap]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const stateJustChanged = prevStateRef.current !== state;
  if (stateJustChanged) {
    prevStateRef.current = state;
    hasShiftedRef.current = true;
  }

  const activeSteps = useMemo(() => {
    const includeBridge =
      !settledToIdle &&
      hasShiftedRef.current &&
      config.entryBridge &&
      config.entryBridge.length > 0;
    if (includeBridge && config.entryBridge) {
      return [...config.entryBridge, ...config.timeline];
    }
    return config.timeline;
  }, [config.entryBridge, config.timeline, settledToIdle]);

  const bridgeLength =
    !settledToIdle && hasShiftedRef.current && config.entryBridge
      ? config.entryBridge.length
      : 0;

  const isNeutralState = effectiveState === 'idle' || effectiveState === 'player_turn';

  // Trigger secondary physics impulse & CSS shift pulse imperatively on state change (zero setState)
  useEffect(() => {
    if (!config.allowLipSync) {
      lipSyncFrameRef.current = null;
    }

    if (prefersReducedMotion) {
      stateShiftRef.current?.classList.remove('snezhok-dealer-state-shift');
      return;
    }

    if (isNeutralState) {
      if (hasShiftedRef.current) {
        pulseStateShift(stateShiftRef.current);
      }
    } else {
      stateShiftRef.current?.classList.remove('snezhok-dealer-state-shift');
    }

    if (effectiveState === 'throwing' && prevActionTriggerRef.current !== actionTrigger) {
      replayCssAnimation(rigMotionRef.current);
    }
    prevActionTriggerRef.current = actionTrigger;

    if (hasShiftedRef.current) {
      const energy = mapDiceStateToLiveEnergy(effectiveState);
      if (energy === 'burst') {
        spriteCanvasRef.current?.injectImpulse(1.35);
      } else if (energy === 'shake') {
        spriteCanvasRef.current?.injectImpulse(0.9);
      } else {
        spriteCanvasRef.current?.injectImpulse(0.55);
      }
    }
  }, [actionTrigger, config.allowLipSync, effectiveState, isNeutralState, prefersReducedMotion]);

  // Imperative lip-sync syllable scheduler (zero React setState calls per syllable or cleanup)
  useEffect(() => {
    if (quipTrigger === undefined || prevQuipRef.current === quipTrigger) return;
    prevQuipRef.current = quipTrigger;
    if (prefersReducedMotion) return;

    const currentConfig = ANIM_CONFIGS[effectiveStateRef.current] ?? ANIM_CONFIGS.idle;
    if (!currentConfig.allowLipSync) {
      lipSyncFrameRef.current = null;
      return;
    }

    pulseStateShift(stateShiftRef.current);
    spriteCanvasRef.current?.injectImpulse(0.55);

    const restFrame = currentConfig.lipSyncRestFrame;
    const syllables: readonly { frame: SnezhokDiceFrameId; ms: number }[] = [
      { frame: 'blink', ms: 85 },
      { frame: 'talk', ms: 160 },
      { frame: restFrame, ms: 115 },
      { frame: 'talk', ms: 170 },
      { frame: restFrame, ms: 110 },
      { frame: 'talk', ms: 150 },
      { frame: 'blink', ms: 100 },
    ];

    let cancelled = false;
    const timers: number[] = [];

    const setFrameDirect = (frameId: SnezhokDiceFrameId) => {
      if (activeFrameIdRef.current === frameId) return;
      activeFrameIdRef.current = frameId;
      spriteCanvasRef.current?.setFrameUrl(frameUrlMap[frameId]);
      rootRef.current?.setAttribute('data-dice-frame', frameId);
    };

    const startId = window.setTimeout(() => {
      if (cancelled) return;
      let elapsed = 0;
      syllables.forEach((syl) => {
        const id = window.setTimeout(() => {
          if (cancelled) return;
          const liveConfig = ANIM_CONFIGS[effectiveStateRef.current];
          if (!liveConfig?.allowLipSync) {
            lipSyncFrameRef.current = null;
            return;
          }
          lipSyncFrameRef.current = syl.frame;
          setFrameDirect(syl.frame);
        }, elapsed);
        timers.push(id);
        elapsed += syl.ms;
      });
      timers.push(
        window.setTimeout(() => {
          if (cancelled) return;
          lipSyncFrameRef.current = null;
          applyTimelineFrameRef.current?.();
        }, elapsed)
      );
    }, currentConfig.lipSyncDelayMs);

    timers.push(startId);
    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
      lipSyncFrameRef.current = null;
      applyTimelineFrameRef.current?.();
    };
  }, [frameUrlMap, quipTrigger, prefersReducedMotion]);

  // Imperative frame timeline loop: updates WebGL texture & data attribute directly (zero setState per frame)
  useEffect(() => {
    const applyCurrentFrame = () => {
      let nextFrame: SnezhokDiceFrameId;
      if (prefersReducedMotion) {
        nextFrame = config.staticFrame;
      } else if (lipSyncFrameRef.current && config.allowLipSync) {
        nextFrame = lipSyncFrameRef.current;
      } else {
        const safeIdx = Math.min(stepIndexRef.current, Math.max(0, activeSteps.length - 1));
        nextFrame = activeSteps[safeIdx]?.frame ?? config.staticFrame;
      }

      if (activeFrameIdRef.current !== nextFrame) {
        activeFrameIdRef.current = nextFrame;
        spriteCanvasRef.current?.setFrameUrl(frameUrlMap[nextFrame]);
        rootRef.current?.setAttribute('data-dice-frame', nextFrame);
      }
    };

    applyTimelineFrameRef.current = applyCurrentFrame;
    stepIndexRef.current = 0;
    if (!config.allowLipSync) {
      lipSyncFrameRef.current = null;
    }
    applyCurrentFrame();

    if (prefersReducedMotion || activeSteps.length <= 1) {
      return () => {
        if (applyTimelineFrameRef.current === applyCurrentFrame) {
          applyTimelineFrameRef.current = null;
        }
      };
    }

    let cancelled = false;
    let current = 0;
    let timeoutId = 0;

    const scheduleNext = () => {
      const step = activeSteps[current];
      const delay = Math.max(45, step?.durationMs ?? 200);
      timeoutId = window.setTimeout(() => {
        if (cancelled) return;
        const next = current + 1;
        if (next >= activeSteps.length) {
          if (config.loop) {
            current = bridgeLength < activeSteps.length ? bridgeLength : 0;
            stepIndexRef.current = current;
            applyCurrentFrame();
            scheduleNext();
          } else {
            stepIndexRef.current = activeSteps.length - 1;
            applyCurrentFrame();
            if (config.settleToIdle) {
              setSettledState(state);
            }
          }
        } else {
          current = next;
          stepIndexRef.current = next;
          applyCurrentFrame();
          scheduleNext();
        }
      }, delay);
    };

    scheduleNext();
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      if (applyTimelineFrameRef.current === applyCurrentFrame) {
        applyTimelineFrameRef.current = null;
      }
    };
  }, [
    actionTrigger,
    activeSteps,
    bridgeLength,
    config.allowLipSync,
    config.loop,
    config.settleToIdle,
    config.staticFrame,
    effectiveState,
    frameUrlMap,
    prefersReducedMotion,
    state,
  ]);

  const motionClass = prefersReducedMotion ? '' : config.motionClass;
  const emoteKey = `${effectiveState}-${actionTrigger}`;

  return (
    <div
      ref={rootRef}
      data-dice-rig={host}
      data-dice-state={effectiveState}
      data-dice-frame={activeFrameIdRef.current}
      className={`relative select-none pointer-events-none ${className}`}
    >
      <div
        aria-hidden="true"
        className={`absolute -inset-x-6 -inset-y-4 rounded-full blur-2xl transition-all duration-500 ${
          prefersReducedMotion ? 'opacity-80' : 'snezhok-dealer-aura-pulse'
        } ${config.auraClass}`}
      />

      {/* Unkeyed motion wrappers keep SnezhokLiveSpriteCanvas WebGL context & all 8 textures alive permanently */}
      <div
        ref={rigMotionRef}
        className={`relative w-full h-full flex items-end justify-center ${motionClass}`}
      >
        <div
          ref={stateShiftRef}
          className="relative w-full h-full flex items-end justify-center"
        >
          <div className="relative w-full h-full">
            <SnezhokLiveSpriteCanvas
              ref={spriteCanvasRef}
              activeFrameUrl={initialCanvasFrameUrlRef.current}
              allFrameUrls={allHostFrameUrls}
              energyMode={mapDiceStateToLiveEnergy(effectiveState)}
              impulseTrigger={actionTrigger}
              reducedMotion={prefersReducedMotion}
              alt={host === 'ugolyok' ? 'Уголёк за столом с костями' : 'Снежок за столом с костями'}
            />
          </div>

          {!prefersReducedMotion && !settledToIdle && config.emote && (
            <DiceComicEmote key={emoteKey} kind={config.emote} />
          )}
        </div>
      </div>
    </div>
  );
});
