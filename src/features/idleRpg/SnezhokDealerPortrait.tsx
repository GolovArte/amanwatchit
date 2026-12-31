import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CastleGameHost } from '../../idleRpg/castleLife';
import { UGOLYOK_V2_DEALER_FRAME_URLS } from '../dev/ugolyokAssets';
import type { BlackjackOutcome, CastleBlackjackHandDTO } from '../../types';
import {
  SnezhokLiveSpriteCanvas,
  type SnezhokLiveEnergyMode,
} from './SnezhokLiveSpriteCanvas';

/**
 * Semantic animation states for Snezhok at the castle blackjack table.
 */
export type SnezhokDealerAnimState =
  | 'idle'
  | 'dealing'
  | 'player_turn'
  | 'revealing'
  | 'win'
  | 'lose'
  | 'push'
  | 'bust'
  | 'blackjack'
  | 'dealer_bust';

export type SnezhokDealerFrameId =
  | 'neutral'
  | 'blink'
  | 'wink_right'
  | 'wink_left'
  | 'talk'
  | 'deal'
  | 'peek'
  | 'smug'
  | 'shock';

export interface SnezhokTimelineStep {
  frame: SnezhokDealerFrameId;
  durationMs: number;
}

export type SnezhokComicEmoteKind = 'giggle' | 'shock' | 'mega_shock' | null;

export interface SnezhokDealerFrameSequence {
  /** Ordered high-res transparent PNG URLs for this state. */
  frames: readonly string[];
  /** Default cadence metadata (first step duration). */
  frameDurationMs: number;
  /** Variable-timing frame choreography for lively 2D tabletop animation. */
  timeline: readonly SnezhokTimelineStep[];
  /** Optional brief intermediate bridge frames played when transitioning into this state. */
  entryBridge?: readonly SnezhokTimelineStep[];
  /** Frame displayed when prefers-reduced-motion is active. */
  staticFrame: SnezhokDealerFrameId;
  /** True to loop continuously; false to play once and settle cleanly. */
  loop: boolean;
  /** When loop is false, smoothly settle into calm idle after the reaction completes. */
  settleToIdle?: boolean;
  /** Whether quip lip-sync ('talk' smiling wink) is allowed in this state. */
  allowLipSync: boolean;
  /** Base mouth-closed/expressive frame paired with 'talk' during quip lip-sync bursts. */
  lipSyncRestFrame: SnezhokDealerFrameId;
  /** Delay before lip-sync starts on state entry. */
  lipSyncDelayMs: number;
  /** Subtle pixel comic emote indicator beside Snezhok. */
  emote: SnezhokComicEmoteKind;
  /** Compositor-only CSS motion class applied to the portrait rig. */
  motionClass: string;
  /** Subtle warm rim-light halo behind Snezhok matched to scene mood. */
  auraClass: string;
}

export const SNEZHOK_DEALER_NEUTRAL_URL = '/assets/npcs/snezhok_dealer_neutral.webp?v=1';
export const SNEZHOK_DEALER_BLINK_URL = '/assets/npcs/snezhok_dealer_blink.webp?v=1';
export const SNEZHOK_DEALER_IDLE_URL = '/assets/npcs/snezhok_dealer_idle.webp?v=3';
export const SNEZHOK_DEALER_WINK_LEFT_URL = '/assets/npcs/snezhok_dealer_wink_left.webp?v=1';
export const SNEZHOK_DEALER_TALK_URL = '/assets/npcs/snezhok_dealer_talk.webp?v=1';
export const SNEZHOK_DEALER_DEAL_URL = '/assets/npcs/snezhok_dealer_deal.webp?v=1';
export const SNEZHOK_DEALER_PEEK_URL = '/assets/npcs/snezhok_dealer_peek.webp?v=1';
export const SNEZHOK_DEALER_SMUG_URL = '/assets/npcs/snezhok_dealer_smug.webp?v=1';
export const SNEZHOK_DEALER_SHOCK_URL = '/assets/npcs/snezhok_dealer_shock.webp?v=1';

export const SNEZHOK_DEALER_FRAME_URLS: Record<SnezhokDealerFrameId, string> = {
  neutral: SNEZHOK_DEALER_NEUTRAL_URL,
  blink: SNEZHOK_DEALER_BLINK_URL,
  wink_right: SNEZHOK_DEALER_IDLE_URL,
  wink_left: SNEZHOK_DEALER_WINK_LEFT_URL,
  talk: SNEZHOK_DEALER_TALK_URL,
  deal: SNEZHOK_DEALER_DEAL_URL,
  peek: SNEZHOK_DEALER_PEEK_URL,
  smug: SNEZHOK_DEALER_SMUG_URL,
  shock: SNEZHOK_DEALER_SHOCK_URL,
};

const ALL_DEALER_FRAME_IDS: readonly SnezhokDealerFrameId[] = [
  'neutral',
  'blink',
  'wink_right',
  'wink_left',
  'talk',
  'deal',
  'peek',
  'smug',
  'shock',
];

const ALL_DEALER_FRAME_URLS: readonly string[] = ALL_DEALER_FRAME_IDS.map(
  (frameId) => SNEZHOK_DEALER_FRAME_URLS[frameId]
);

const ALL_UGOLYOK_DEALER_FRAME_URLS: readonly string[] = ALL_DEALER_FRAME_IDS.map(
  (frameId) => UGOLYOK_V2_DEALER_FRAME_URLS[frameId]
);

function mapDealerStateToLiveEnergy(state: SnezhokDealerAnimState): SnezhokLiveEnergyMode {
  switch (state) {
    case 'dealing':
    case 'win':
    case 'blackjack':
    case 'dealer_bust':
    case 'lose':
    case 'bust':
      return 'burst';
    case 'revealing':
      return 'lively';
    default:
      return 'calm';
  }
}

function timelineToUrls(timeline: readonly SnezhokTimelineStep[]): readonly string[] {
  return timeline.map((step) => SNEZHOK_DEALER_FRAME_URLS[step.frame]);
}

const BLINK_BRIDGE: readonly SnezhokTimelineStep[] = [{ frame: 'blink', durationMs: 125 }];

const QUICK_BLINK_BRIDGE: readonly SnezhokTimelineStep[] = [{ frame: 'blink', durationMs: 95 }];

/**
 * Calm idle: both sky-blue eyes open by default, natural single & double two-eyed blinks,
 * plus occasional playful winks alternating between right and left eyes.
 */
const IDLE_TIMELINE: readonly SnezhokTimelineStep[] = [
  { frame: 'neutral', durationMs: 2050 },
  { frame: 'blink', durationMs: 160 },
  { frame: 'neutral', durationMs: 2450 },
  { frame: 'blink', durationMs: 140 },
  { frame: 'neutral', durationMs: 175 },
  { frame: 'blink', durationMs: 150 },
  { frame: 'neutral', durationMs: 2000 },
  { frame: 'wink_right', durationMs: 420 },
  { frame: 'neutral', durationMs: 2200 },
  { frame: 'blink', durationMs: 160 },
  { frame: 'neutral', durationMs: 2150 },
  { frame: 'wink_left', durationMs: 420 },
  { frame: 'neutral', durationMs: 1850 },
  { frame: 'blink', durationMs: 140 },
  { frame: 'peek', durationMs: 680 },
  { frame: 'blink', durationMs: 150 },
];

const DEALING_TIMELINE: readonly SnezhokTimelineStep[] = [
  { frame: 'peek', durationMs: 80 },
  { frame: 'deal', durationMs: 360 },
  { frame: 'talk', durationMs: 155 },
  { frame: 'blink', durationMs: 120 },
];

const PLAYER_TURN_TIMELINE: readonly SnezhokTimelineStep[] = [
  { frame: 'peek', durationMs: 1850 },
  { frame: 'blink', durationMs: 155 },
  { frame: 'peek', durationMs: 1450 },
  { frame: 'blink', durationMs: 135 },
  { frame: 'neutral', durationMs: 1150 },
  { frame: 'blink', durationMs: 155 },
  { frame: 'neutral', durationMs: 720 },
  { frame: 'wink_left', durationMs: 390 },
  { frame: 'neutral', durationMs: 900 },
  { frame: 'blink', durationMs: 145 },
  { frame: 'peek', durationMs: 1550 },
  { frame: 'blink', durationMs: 140 },
  { frame: 'wink_right', durationMs: 380 },
  { frame: 'blink', durationMs: 140 },
];

const REVEALING_TIMELINE: readonly SnezhokTimelineStep[] = [
  { frame: 'peek', durationMs: 210 },
  { frame: 'deal', durationMs: 290 },
  { frame: 'blink', durationMs: 110 },
  { frame: 'peek', durationMs: 260 },
];

/**
 * Player won or Snezhok busted: genuine flustered shock ONLY (no smiling/winking talk frame),
 * then smoothly recovers via blink -> sheepish peek -> blink back to calm open-eyed idle.
 */
const SHOCK_WIN_TIMELINE: readonly SnezhokTimelineStep[] = [
  { frame: 'shock', durationMs: 920 },
  { frame: 'blink', durationMs: 185 },
  { frame: 'shock', durationMs: 430 },
  { frame: 'blink', durationMs: 195 },
  { frame: 'peek', durationMs: 560 },
  { frame: 'blink', durationMs: 160 },
  { frame: 'neutral', durationMs: 140 },
];

/**
 * Player hit natural blackjack: bigger comedic shock double-take, then smooth recovery to calm idle.
 */
const BLACKJACK_SHOCK_TIMELINE: readonly SnezhokTimelineStep[] = [
  { frame: 'shock', durationMs: 1100 },
  { frame: 'blink', durationMs: 180 },
  { frame: 'shock', durationMs: 500 },
  { frame: 'blink', durationMs: 200 },
  { frame: 'peek', durationMs: 620 },
  { frame: 'blink', durationMs: 165 },
  { frame: 'neutral', durationMs: 140 },
];

/**
 * Snezhok won / Player busted: one-shot triumphant "fufufu~" giggle arc, then settles smoothly to calm idle.
 */
const SMUG_GIGGLE_TIMELINE: readonly SnezhokTimelineStep[] = [
  { frame: 'smug', durationMs: 520 },
  { frame: 'talk', durationMs: 220 },
  { frame: 'smug', durationMs: 460 },
  { frame: 'blink', durationMs: 200 },
  { frame: 'smug', durationMs: 500 },
  { frame: 'blink', durationMs: 175 },
  { frame: 'neutral', durationMs: 140 },
];

/**
 * Tie: brief playful shrug & teasing glance, then settles smoothly to calm idle.
 */
const PUSH_TIMELINE: readonly SnezhokTimelineStep[] = [
  { frame: 'peek', durationMs: 520 },
  { frame: 'blink', durationMs: 120 },
  { frame: 'talk', durationMs: 280 },
  { frame: 'blink', durationMs: 130 },
  { frame: 'wink_left', durationMs: 420 },
  { frame: 'blink', durationMs: 155 },
  { frame: 'neutral', durationMs: 140 },
];

/**
 * Expressive multi-frame animation manifest for Snezhok behind the blackjack table.
 */
export const SNEZHOK_DEALER_ANIM_CONFIG: Record<
  SnezhokDealerAnimState,
  SnezhokDealerFrameSequence
> = {
  idle: {
    frames: timelineToUrls(IDLE_TIMELINE),
    frameDurationMs: 260,
    timeline: IDLE_TIMELINE,
    entryBridge: BLINK_BRIDGE,
    staticFrame: 'neutral',
    loop: true,
    allowLipSync: true,
    lipSyncRestFrame: 'neutral',
    lipSyncDelayMs: 50,
    emote: null,
    motionClass: 'snezhok-dealer-idle',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(232,178,94,0.28)_0%,rgba(196,112,48,0.12)_45%,transparent_72%)]',
  },
  dealing: {
    frames: timelineToUrls(DEALING_TIMELINE),
    frameDurationMs: 150,
    timeline: DEALING_TIMELINE,
    staticFrame: 'deal',
    loop: false,
    allowLipSync: false,
    lipSyncRestFrame: 'deal',
    lipSyncDelayMs: 0,
    emote: null,
    motionClass: 'snezhok-dealer-dealing',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(245,196,98,0.36)_0%,rgba(212,140,56,0.15)_46%,transparent_72%)]',
  },
  player_turn: {
    frames: timelineToUrls(PLAYER_TURN_TIMELINE),
    frameDurationMs: 240,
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
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(232,182,96,0.31)_0%,rgba(182,126,56,0.12)_45%,transparent_72%)]',
  },
  revealing: {
    frames: timelineToUrls(REVEALING_TIMELINE),
    frameDurationMs: 220,
    timeline: REVEALING_TIMELINE,
    entryBridge: QUICK_BLINK_BRIDGE,
    staticFrame: 'deal',
    loop: true,
    allowLipSync: false,
    lipSyncRestFrame: 'peek',
    lipSyncDelayMs: 0,
    emote: null,
    motionClass: 'snezhok-dealer-revealing',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(251,191,36,0.38)_0%,rgba(212,140,56,0.16)_46%,transparent_72%)]',
  },
  win: {
    frames: timelineToUrls(SHOCK_WIN_TIMELINE),
    frameDurationMs: 220,
    timeline: SHOCK_WIN_TIMELINE,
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
  blackjack: {
    frames: timelineToUrls(BLACKJACK_SHOCK_TIMELINE),
    frameDurationMs: 190,
    timeline: BLACKJACK_SHOCK_TIMELINE,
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
  dealer_bust: {
    frames: timelineToUrls(SHOCK_WIN_TIMELINE),
    frameDurationMs: 220,
    timeline: SHOCK_WIN_TIMELINE,
    staticFrame: 'shock',
    loop: false,
    settleToIdle: true,
    allowLipSync: false,
    lipSyncRestFrame: 'shock',
    lipSyncDelayMs: 0,
    emote: 'shock',
    motionClass: 'snezhok-dealer-surprised',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(74,222,128,0.26)_0%,rgba(212,168,83,0.12)_48%,transparent_72%)]',
  },
  lose: {
    frames: timelineToUrls(SMUG_GIGGLE_TIMELINE),
    frameDurationMs: 240,
    timeline: SMUG_GIGGLE_TIMELINE,
    entryBridge: QUICK_BLINK_BRIDGE,
    staticFrame: 'smug',
    loop: false,
    settleToIdle: true,
    allowLipSync: false,
    lipSyncRestFrame: 'smug',
    lipSyncDelayMs: 0,
    emote: 'giggle',
    motionClass: 'snezhok-dealer-smug',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(248,113,113,0.25)_0%,rgba(212,140,72,0.14)_48%,transparent_72%)]',
  },
  bust: {
    frames: timelineToUrls(SMUG_GIGGLE_TIMELINE),
    frameDurationMs: 240,
    timeline: SMUG_GIGGLE_TIMELINE,
    entryBridge: QUICK_BLINK_BRIDGE,
    staticFrame: 'smug',
    loop: false,
    settleToIdle: true,
    allowLipSync: false,
    lipSyncRestFrame: 'smug',
    lipSyncDelayMs: 0,
    emote: 'giggle',
    motionClass: 'snezhok-dealer-smug',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(248,113,113,0.23)_0%,rgba(212,140,72,0.14)_48%,transparent_72%)]',
  },
  push: {
    frames: timelineToUrls(PUSH_TIMELINE),
    frameDurationMs: 260,
    timeline: PUSH_TIMELINE,
    entryBridge: BLINK_BRIDGE,
    staticFrame: 'neutral',
    loop: false,
    settleToIdle: true,
    allowLipSync: false,
    lipSyncRestFrame: 'neutral',
    lipSyncDelayMs: 0,
    emote: null,
    motionClass: 'snezhok-dealer-push',
    auraClass:
      'bg-[radial-gradient(ellipse_at_50%_46%,rgba(212,168,83,0.28)_0%,rgba(148,118,74,0.12)_46%,transparent_72%)]',
  },
};

export function deriveSnezhokDealerAnimState(params: {
  isMutating: boolean;
  isDealingBurst?: boolean;
  isRevealingDealer: boolean;
  handStatus: CastleBlackjackHandDTO['status'] | undefined;
  outcomeRevealed: boolean;
  outcome: BlackjackOutcome | null | undefined;
}): SnezhokDealerAnimState {
  const {
    isMutating,
    isDealingBurst = false,
    isRevealingDealer,
    handStatus,
    outcomeRevealed,
    outcome,
  } = params;
  if (isRevealingDealer) return 'revealing';
  if (isMutating || isDealingBurst) return 'dealing';
  if (handStatus === 'resolved' && outcomeRevealed && outcome) {
    return outcome;
  }
  if (handStatus === 'player_turn') return 'player_turn';
  return 'idle';
}

const preloadedDealerUrls = new Set<string>();

function preloadDealerFrames(frameUrls: Record<SnezhokDealerFrameId, string>): void {
  if (typeof Image === 'undefined') return;
  for (const frameId of ALL_DEALER_FRAME_IDS) {
    const url = frameUrls[frameId];
    if (!url || preloadedDealerUrls.has(url)) continue;
    preloadedDealerUrls.add(url);
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.src = url;
  }
}

const PixelComicEmote: React.FC<{ kind: SnezhokComicEmoteKind }> = ({ kind }) => {
  if (!kind) return null;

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

export interface SnezhokDealerPortraitProps {
  host?: CastleGameHost;
  state: SnezhokDealerAnimState;
  /** Change this value whenever the dealer delivers a new line to trigger expressive lip-sync + bounce. */
  quipTrigger?: string;
  /** Increment whenever a card-toss or reveal action fires to replay one-shot card-deal motion crisply. */
  actionTrigger?: number;
  /** Optional className to control dimensions/placement in the scene. */
  className?: string;
  /** Optional horizontal flip for alternate compositions. */
  mirrored?: boolean;
  /** Optional future layered VFX / expression / prop slot rendered over the sprite. */
  overlaySlot?: React.ReactNode;
  /** Fires once when a non-looping multi-frame sequence reaches its final frame. */
  onSequenceComplete?: (state: SnezhokDealerAnimState) => void;
}

export const SnezhokDealerPortrait: React.FC<SnezhokDealerPortraitProps> = ({
  host = 'snezhok',
  state,
  quipTrigger,
  actionTrigger = 0,
  className = '',
  mirrored = false,
  overlaySlot,
  onSequenceComplete,
}) => {
  const frameUrlMap = host === 'ugolyok' ? UGOLYOK_V2_DEALER_FRAME_URLS : SNEZHOK_DEALER_FRAME_URLS;
  const allHostFrameUrls =
    host === 'ugolyok' ? ALL_UGOLYOK_DEALER_FRAME_URLS : ALL_DEALER_FRAME_URLS;
  const [settledState, setSettledState] = useState<SnezhokDealerAnimState | null>(null);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(false);
  const [speakPulseKey, setSpeakPulseKey] = useState<number>(0);
  const [stateShiftKey, setStateShiftKey] = useState<number>(0);
  const [lipSyncFrame, setLipSyncFrame] = useState<SnezhokDealerFrameId | null>(null);

  const prevQuipRef = useRef<string | undefined>(quipTrigger);
  const prevStateRef = useRef<SnezhokDealerAnimState>(state);
  const onCompleteRef = useRef(onSequenceComplete);

  const settledToIdle = settledState !== null && settledState === state;
  const effectiveState: SnezhokDealerAnimState = settledToIdle ? 'idle' : state;
  const config =
    SNEZHOK_DEALER_ANIM_CONFIG[effectiveState] ?? SNEZHOK_DEALER_ANIM_CONFIG.idle;
  const effectiveStateRef = useRef<SnezhokDealerAnimState>(effectiveState);

  useEffect(() => {
    onCompleteRef.current = onSequenceComplete;
  }, [onSequenceComplete]);

  useEffect(() => {
    effectiveStateRef.current = effectiveState;
  }, [effectiveState]);

  // Clear stale settled flag and trigger a gentle squash-and-stretch transition impulse on state changes
  useEffect(() => {
    if (prevStateRef.current !== state) {
      prevStateRef.current = state;
      setSettledState(null);
      setStateShiftKey((k) => k + 1);
    }
  }, [state]);

  // Preload all 9 aligned dealer PNGs for the active host so swaps never stall or flicker
  useEffect(() => {
    preloadDealerFrames(frameUrlMap);
  }, [frameUrlMap]);

  // Track user reduced-motion preference live
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPrefersReducedMotion(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // Trigger animated lip-sync ONLY in states where the smiling/winking 'talk' frame matches the mood
  useEffect(() => {
    if (quipTrigger === undefined) return;
    if (prevQuipRef.current === quipTrigger) return;
    prevQuipRef.current = quipTrigger;

    if (prefersReducedMotion) return;

    const currentState = effectiveStateRef.current;
    const currentConfig =
      SNEZHOK_DEALER_ANIM_CONFIG[currentState] ?? SNEZHOK_DEALER_ANIM_CONFIG.idle;

    if (!currentConfig.allowLipSync) {
      return;
    }

    setSpeakPulseKey((k) => k + 1);

    const restFrame = currentConfig.lipSyncRestFrame;
    const syllables: readonly { frame: SnezhokDealerFrameId; ms: number }[] = [
      { frame: 'blink', ms: 90 },
      { frame: 'talk', ms: 165 },
      { frame: restFrame, ms: 120 },
      { frame: 'talk', ms: 180 },
      { frame: restFrame, ms: 115 },
      { frame: 'talk', ms: 160 },
      { frame: 'blink', ms: 105 },
    ];

    let cancelled = false;
    const timers: number[] = [];

    const startTimeout = window.setTimeout(() => {
      if (cancelled) return;
      let elapsed = 0;
      syllables.forEach((syl) => {
        const id = window.setTimeout(() => {
          if (cancelled) return;
          const liveConfig = SNEZHOK_DEALER_ANIM_CONFIG[effectiveStateRef.current];
          if (!liveConfig?.allowLipSync) {
            setLipSyncFrame(null);
            return;
          }
          setLipSyncFrame(syl.frame);
        }, elapsed);
        timers.push(id);
        elapsed += syl.ms;
      });

      const endId = window.setTimeout(() => {
        if (!cancelled) setLipSyncFrame(null);
      }, elapsed);
      timers.push(endId);
    }, currentConfig.lipSyncDelayMs);

    timers.push(startTimeout);

    return () => {
      cancelled = true;
      for (const id of timers) window.clearTimeout(id);
      setLipSyncFrame(null);
    };
  }, [quipTrigger, prefersReducedMotion]);

  // Clear lip-sync override immediately if Snezhok switches to a non-lip-sync state
  useEffect(() => {
    if (!config.allowLipSync) {
      setLipSyncFrame(null);
    }
  }, [config.allowLipSync]);

  // Build full playback steps including optional intermediate blink bridge when transitioning between states
  const activeSteps = useMemo(() => {
    const includeBridge =
      !settledToIdle && stateShiftKey > 0 && config.entryBridge && config.entryBridge.length > 0;
    if (includeBridge && config.entryBridge) {
      return [...config.entryBridge, ...config.timeline];
    }
    return config.timeline;
  }, [config.entryBridge, config.timeline, settledToIdle, stateShiftKey]);

  const bridgeLength =
    !settledToIdle && stateShiftKey > 0 && config.entryBridge ? config.entryBridge.length : 0;

  // Variable-timing multi-frame choreography scheduler
  useEffect(() => {
    setStepIndex(0);
    if (prefersReducedMotion || activeSteps.length <= 1) {
      return;
    }

    let cancelled = false;
    let current = 0;
    let timeoutId = 0;

    const scheduleNext = () => {
      const currentStep = activeSteps[current];
      const delay = Math.max(45, currentStep?.durationMs ?? config.frameDurationMs);
      timeoutId = window.setTimeout(() => {
        if (cancelled) return;
        const next = current + 1;
        if (next >= activeSteps.length) {
          if (config.loop) {
            // Loop only the main timeline (skip the one-time entry transition bridge on subsequent loops)
            current = bridgeLength < activeSteps.length ? bridgeLength : 0;
            setStepIndex(current);
            scheduleNext();
          } else {
            setStepIndex(activeSteps.length - 1);
            onCompleteRef.current?.(state);
            if (config.settleToIdle) {
              setSettledState(state);
            }
          }
        } else {
          current = next;
          setStepIndex(next);
          scheduleNext();
        }
      }, delay);
    };

    scheduleNext();

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [
    actionTrigger,
    activeSteps,
    bridgeLength,
    config.frameDurationMs,
    config.loop,
    config.settleToIdle,
    effectiveState,
    prefersReducedMotion,
    state,
  ]);

  const currentStep = useMemo(() => {
    const safeIdx = Math.min(stepIndex, Math.max(0, activeSteps.length - 1));
    return activeSteps[safeIdx];
  }, [activeSteps, stepIndex]);

  const activeFrameId: SnezhokDealerFrameId = useMemo(() => {
    if (prefersReducedMotion) {
      return config.staticFrame;
    }
    if (lipSyncFrame && config.allowLipSync) {
      return lipSyncFrame;
    }
    return currentStep?.frame ?? config.staticFrame;
  }, [config.allowLipSync, config.staticFrame, currentStep?.frame, lipSyncFrame, prefersReducedMotion]);

  const motionClass = prefersReducedMotion ? '' : config.motionClass;
  const isNeutralState = effectiveState === 'idle' || effectiveState === 'player_turn';
  const rigAnimKey =
    effectiveState === 'dealing'
      ? `dealing-${actionTrigger}`
      : isNeutralState
        ? 'neutral'
        : effectiveState;

  return (
    <div
      data-dealer-rig={host}
      data-dealer-state={effectiveState}
      data-dealer-raw-state={state}
      data-dealer-frame={activeFrameId}
      data-dealer-frame-count={activeSteps.length}
      className={`relative select-none pointer-events-none ${className}`}
    >
      {/* Warm candlelit atmospheric rim halo behind dealer */}
      <div
        aria-hidden="true"
        className={`absolute -inset-x-6 -inset-y-4 rounded-full blur-2xl transition-all duration-500 ${
          prefersReducedMotion ? 'opacity-80' : 'snezhok-dealer-aura-pulse'
        } ${config.auraClass}`}
      />

      {/* Animated rig wrapper: keyed on reactions & card-toss triggers so squash-and-stretch replays crisply */}
      <div
        key={rigAnimKey}
        className={`relative w-full h-full flex items-end justify-center ${motionClass}`}
      >
        <div
          key={`${stateShiftKey}-${speakPulseKey}`}
          className={`relative w-full h-full flex items-end justify-center ${
            !prefersReducedMotion &&
            (speakPulseKey > 0 || stateShiftKey > 0) &&
            isNeutralState
              ? 'snezhok-dealer-state-shift'
              : ''
          }`}
        >
          {/* All 9 pixel-aligned frames pre-uploaded to WebGL for 0ms swaps + live hair & bust spring physics */}
          <div className="relative w-full h-full">
            <SnezhokLiveSpriteCanvas
              activeFrameUrl={frameUrlMap[activeFrameId]}
              allFrameUrls={allHostFrameUrls}
              energyMode={mapDealerStateToLiveEnergy(effectiveState)}
              impulseTrigger={actionTrigger + stateShiftKey + speakPulseKey}
              mirrored={mirrored}
              reducedMotion={prefersReducedMotion}
              alt={host === 'ugolyok' ? 'Крупье Уголёк' : 'Крупье Снежок'}
            />
          </div>

          {/* Crisp pixel-style comic reaction emote (giggle note / shock mark), fades out smoothly on settle */}
          {!prefersReducedMotion && !settledToIdle && <PixelComicEmote kind={config.emote} />}

          {/* Optional layered animation slot */}
          {overlaySlot && (
            <div className="absolute inset-0 pointer-events-none">{overlaySlot}</div>
          )}
        </div>
      </div>
    </div>
  );
};
