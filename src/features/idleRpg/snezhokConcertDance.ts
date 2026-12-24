import type { SnezhokFullFrameId } from './SnezhokFullBodyPortrait';
import type { SnezhokLiveEnergyMode } from './SnezhokLiveSpriteCanvas';

/** Exact duration of Snezhok's seamless looped concert dance routine (50 seconds). */
export const CONCERT_DANCE_DURATION_MS = 50_000;

export interface ConcertDanceCue {
  frame: SnezhokFullFrameId;
  durationMs: number;
  energyMode: SnezhokLiveEnergyMode;
  /** Target horizontal offset multiplier (-1..1) for smooth act choreography */
  swayBias: number;
  /** Vertical bounce intensity (0..1.4) for this beat */
  bounceAmp: number;
  /** Gentle upper-body lean bias in degrees */
  tiltBias: number;
  /** Whether to flip sprite horizontally on this cue for playful turn variety */
  mirrored?: boolean;
}

/**
 * 6-act, 50.000-second seamlessly looped concert choreography for Snezhok.
 * Sum of all `durationMs` entries equals EXACTLY 50,000 ms.
 * Starts and finishes in calm centered `idle` so loop wrap at 50s -> 0s is invisible.
 */
export const CONCERT_50S_DANCE_TIMELINE: readonly ConcertDanceCue[] = [
  // Act 1 (0.0s – 8.0s): Warmup Groove & Audience Welcome (8,000 ms)
  { frame: 'idle', durationMs: 1100, energyMode: 'calm', swayBias: 0, bounceAmp: 0.25, tiltBias: 0 },
  { frame: 'beckon', durationMs: 1150, energyMode: 'lively', swayBias: 0.25, bounceAmp: 0.45, tiltBias: 1.2 },
  { frame: 'dance_left', durationMs: 950, energyMode: 'lively', swayBias: -0.55, bounceAmp: 0.65, tiltBias: -2.0 },
  { frame: 'dance_right', durationMs: 950, energyMode: 'lively', swayBias: 0.55, bounceAmp: 0.65, tiltBias: 2.0 },
  { frame: 'talk', durationMs: 950, energyMode: 'lively', swayBias: 0.1, bounceAmp: 0.4, tiltBias: 0.6 },
  { frame: 'smug', durationMs: 1000, energyMode: 'lively', swayBias: -0.2, bounceAmp: 0.45, tiltBias: -1.1 },
  { frame: 'dance_left', durationMs: 950, energyMode: 'lively', swayBias: -0.65, bounceAmp: 0.72, tiltBias: -2.2 },
  { frame: 'dance_right', durationMs: 950, energyMode: 'lively', swayBias: 0.65, bounceAmp: 0.72, tiltBias: 2.2 },

  // Act 2 (8.0s – 17.5s): Rhythmic Concert Two-Step & Hops (9,500 ms)
  { frame: 'dance_left', durationMs: 800, energyMode: 'lively', swayBias: -0.8, bounceAmp: 0.85, tiltBias: -2.6 },
  { frame: 'dance_right', durationMs: 800, energyMode: 'lively', swayBias: 0.8, bounceAmp: 0.85, tiltBias: 2.6 },
  { frame: 'cheer', durationMs: 1050, energyMode: 'burst', swayBias: 0, bounceAmp: 1.25, tiltBias: 0.4 },
  { frame: 'dance_right', durationMs: 800, energyMode: 'lively', swayBias: 0.75, bounceAmp: 0.82, tiltBias: 2.4 },
  { frame: 'dance_left', durationMs: 800, energyMode: 'lively', swayBias: -0.75, bounceAmp: 0.82, tiltBias: -2.4 },
  { frame: 'dance_right', durationMs: 800, energyMode: 'lively', swayBias: 0.85, bounceAmp: 0.88, tiltBias: 2.7 },
  { frame: 'beckon', durationMs: 1000, energyMode: 'lively', swayBias: 0.3, bounceAmp: 0.52, tiltBias: 1.4, mirrored: true },
  { frame: 'dance_left', durationMs: 800, energyMode: 'lively', swayBias: -0.82, bounceAmp: 0.85, tiltBias: -2.5 },
  { frame: 'dance_right', durationMs: 800, energyMode: 'lively', swayBias: 0.82, bounceAmp: 0.85, tiltBias: 2.5 },
  { frame: 'cheer', durationMs: 1050, energyMode: 'burst', swayBias: 0.15, bounceAmp: 1.28, tiltBias: -0.6 },
  { frame: 'talk', durationMs: 800, energyMode: 'lively', swayBias: -0.15, bounceAmp: 0.5, tiltBias: -0.8 },

  // Act 3 (17.5s – 26.5s): Lyrical Spotlight Waltz & Curtsy (9,000 ms)
  { frame: 'dance_left', durationMs: 1150, energyMode: 'lively', swayBias: -0.95, bounceAmp: 0.55, tiltBias: -3.2 },
  { frame: 'curtsy', durationMs: 1350, energyMode: 'lively', swayBias: -0.25, bounceAmp: 0.35, tiltBias: -1.8 },
  { frame: 'dance_right', durationMs: 1150, energyMode: 'lively', swayBias: 0.95, bounceAmp: 0.55, tiltBias: 3.2 },
  { frame: 'beckon', durationMs: 1100, energyMode: 'lively', swayBias: 0.4, bounceAmp: 0.42, tiltBias: 1.6 },
  { frame: 'smug', durationMs: 1100, energyMode: 'lively', swayBias: -0.35, bounceAmp: 0.42, tiltBias: -1.4, mirrored: true },
  { frame: 'dance_left', durationMs: 1000, energyMode: 'lively', swayBias: -0.78, bounceAmp: 0.62, tiltBias: -2.6 },
  { frame: 'dance_right', durationMs: 1000, energyMode: 'lively', swayBias: 0.78, bounceAmp: 0.62, tiltBias: 2.6 },
  { frame: 'curtsy', durationMs: 1150, energyMode: 'lively', swayBias: 0.1, bounceAmp: 0.35, tiltBias: 1.2 },

  // Act 4 (26.5s – 36.5s): High-Energy Concert Chorus Finale (10,000 ms)
  { frame: 'cheer', durationMs: 950, energyMode: 'burst', swayBias: 0, bounceAmp: 1.35, tiltBias: 0 },
  { frame: 'dance_left', durationMs: 700, energyMode: 'burst', swayBias: -0.92, bounceAmp: 1.05, tiltBias: -3.2 },
  { frame: 'dance_right', durationMs: 700, energyMode: 'burst', swayBias: 0.92, bounceAmp: 1.05, tiltBias: 3.2 },
  { frame: 'dance_left', durationMs: 700, energyMode: 'burst', swayBias: -0.95, bounceAmp: 1.1, tiltBias: -3.4, mirrored: true },
  { frame: 'dance_right', durationMs: 700, energyMode: 'burst', swayBias: 0.95, bounceAmp: 1.1, tiltBias: 3.4, mirrored: true },
  { frame: 'shock', durationMs: 750, energyMode: 'burst', swayBias: 0, bounceAmp: 1.15, tiltBias: -1.2 },
  { frame: 'cheer', durationMs: 1050, energyMode: 'burst', swayBias: 0.15, bounceAmp: 1.4, tiltBias: 1.0 },
  { frame: 'dance_right', durationMs: 700, energyMode: 'burst', swayBias: 0.9, bounceAmp: 1.02, tiltBias: 3.1 },
  { frame: 'dance_left', durationMs: 700, energyMode: 'burst', swayBias: -0.9, bounceAmp: 1.02, tiltBias: -3.1 },
  { frame: 'dance_right', durationMs: 700, energyMode: 'burst', swayBias: 0.95, bounceAmp: 1.08, tiltBias: 3.3 },
  { frame: 'dance_left', durationMs: 700, energyMode: 'burst', swayBias: -0.95, bounceAmp: 1.08, tiltBias: -3.3 },
  { frame: 'cheer', durationMs: 950, energyMode: 'burst', swayBias: -0.1, bounceAmp: 1.32, tiltBias: -0.8 },
  { frame: 'talk', durationMs: 700, energyMode: 'lively', swayBias: 0.2, bounceAmp: 0.75, tiltBias: 1.2 },

  // Act 5 (36.5s – 44.5s): Playful Groove Wave & Crowd Flirt (8,000 ms)
  { frame: 'smug', durationMs: 1050, energyMode: 'lively', swayBias: 0.35, bounceAmp: 0.55, tiltBias: 1.6 },
  { frame: 'dance_right', durationMs: 850, energyMode: 'lively', swayBias: 0.8, bounceAmp: 0.82, tiltBias: 2.6 },
  { frame: 'dance_left', durationMs: 850, energyMode: 'lively', swayBias: -0.8, bounceAmp: 0.82, tiltBias: -2.6 },
  { frame: 'beckon', durationMs: 1050, energyMode: 'lively', swayBias: -0.35, bounceAmp: 0.55, tiltBias: -1.6 },
  { frame: 'dance_left', durationMs: 850, energyMode: 'lively', swayBias: -0.75, bounceAmp: 0.78, tiltBias: -2.4, mirrored: true },
  { frame: 'dance_right', durationMs: 850, energyMode: 'lively', swayBias: 0.75, bounceAmp: 0.78, tiltBias: 2.4, mirrored: true },
  { frame: 'talk', durationMs: 850, energyMode: 'lively', swayBias: 0.25, bounceAmp: 0.58, tiltBias: 1.0 },
  { frame: 'dance_right', durationMs: 800, energyMode: 'lively', swayBias: 0.65, bounceAmp: 0.72, tiltBias: 2.1 },
  { frame: 'dance_left', durationMs: 850, energyMode: 'lively', swayBias: -0.65, bounceAmp: 0.72, tiltBias: -2.1 },

  // Act 6 (44.5s – 50.0s): Grand Finale Bow & Seamless Return to Cycle Start (5,500 ms)
  { frame: 'cheer', durationMs: 1100, energyMode: 'burst', swayBias: 0, bounceAmp: 1.2, tiltBias: 0 },
  { frame: 'dance_right', durationMs: 900, energyMode: 'lively', swayBias: 0.55, bounceAmp: 0.62, tiltBias: 1.8 },
  { frame: 'curtsy', durationMs: 1400, energyMode: 'lively', swayBias: 0, bounceAmp: 0.3, tiltBias: -0.6 },
  { frame: 'beckon', durationMs: 1050, energyMode: 'lively', swayBias: -0.15, bounceAmp: 0.35, tiltBias: -0.5 },
  { frame: 'idle', durationMs: 1050, energyMode: 'calm', swayBias: 0, bounceAmp: 0.25, tiltBias: 0 },
];

interface IndexedCue extends ConcertDanceCue {
  index: number;
  startMs: number;
  endMs: number;
}

const INDEXED_TIMELINE: IndexedCue[] = (() => {
  let cursor = 0;
  return CONCERT_50S_DANCE_TIMELINE.map((cue, index) => {
    const startMs = cursor;
    cursor += cue.durationMs;
    return { ...cue, index, startMs, endMs: cursor };
  });
})();

export interface ConcertDanceSample {
  cueIndex: number;
  frame: SnezhokFullFrameId;
  energyMode: SnezhokLiveEnergyMode;
  mirrored: boolean;
  /** Smoothly interpolated GPU transform values (zero discontinuities at 50s seam) */
  translateX: number;
  translateY: number;
  rotateDeg: number;
  scaleX: number;
  scaleY: number;
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Samples Snezhok's 50-second seamless looped concert dance at any elapsed millisecond.
 * All periodic harmonics use integer multiples of `2 * PI * (cycleMs / 50000)` and cue
 * biases cross-blend smoothly between adjacent beats so there is zero jerk or loop seam.
 */
export function sampleConcertDanceFrame(elapsedMs: number): ConcertDanceSample {
  const cycleMs =
    ((elapsedMs % CONCERT_DANCE_DURATION_MS) + CONCERT_DANCE_DURATION_MS) %
    CONCERT_DANCE_DURATION_MS;
  const phase = cycleMs / CONCERT_DANCE_DURATION_MS; // [0, 1)
  const tau = Math.PI * 2;

  // Locate active cue in the 50,000 ms timeline
  let active = INDEXED_TIMELINE[INDEXED_TIMELINE.length - 1];
  for (let i = 0; i < INDEXED_TIMELINE.length; i += 1) {
    const item = INDEXED_TIMELINE[i];
    if (cycleMs >= item.startMs && cycleMs < item.endMs) {
      active = item;
      break;
    }
  }

  const prev =
    INDEXED_TIMELINE[(active.index - 1 + INDEXED_TIMELINE.length) % INDEXED_TIMELINE.length];
  const next = INDEXED_TIMELINE[(active.index + 1) % INDEXED_TIMELINE.length];
  const localProgress = (cycleMs - active.startMs) / Math.max(1, active.durationMs);

  // Smooth C1 blend across cue boundaries so bias/amplitude never jumps
  let blendedSwayBias = active.swayBias;
  let blendedBounceAmp = active.bounceAmp;
  let blendedTiltBias = active.tiltBias;

  if (localProgress < 0.25) {
    const k = smoothstep((localProgress + 0.25) / 0.5);
    blendedSwayBias = prev.swayBias + (active.swayBias - prev.swayBias) * k;
    blendedBounceAmp = prev.bounceAmp + (active.bounceAmp - prev.bounceAmp) * k;
    blendedTiltBias = prev.tiltBias + (active.tiltBias - prev.tiltBias) * k;
  } else if (localProgress > 0.75) {
    const k = smoothstep((localProgress - 0.75) / 0.5);
    blendedSwayBias = active.swayBias + (next.swayBias - active.swayBias) * k;
    blendedBounceAmp = active.bounceAmp + (next.bounceAmp - active.bounceAmp) * k;
    blendedTiltBias = active.tiltBias + (next.tiltBias - active.tiltBias) * k;
  }

  // Exact integer harmonics over 50s -> identical value & slope at 0s and 50s!
  // 25 cycles / 50s = 0.5 Hz sway; 50 cycles / 50s = 1.0 Hz groove; 100 cycles / 50s = 2.0 Hz beat bounce
  const slowGlide = Math.sin(tau * 6 * phase) * 10 + Math.sin(tau * 18 * phase) * 6;
  const beatSway = Math.sin(tau * 32 * phase) * 9;
  const bounceWave = Math.sin(tau * 64 * phase - Math.PI / 2) * 0.5 + 0.5; // [0..1]
  const microGroove = Math.sin(tau * 128 * phase) * 0.5 + 0.5;

  // Curtsy gently dips slightly lower while cheers rise higher
  const curtsyDip = active.frame === 'curtsy' ? Math.sin(Math.PI * localProgress) * 9 : 0;
  const cheerLift =
    active.frame === 'cheer' ? Math.sin(Math.PI * localProgress) * 16 : 0;

  const translateX = blendedSwayBias * 16 + slowGlide * 0.65 + beatSway * 0.55;
  const translateY = -(bounceWave * 14 * blendedBounceAmp + microGroove * 2.5 * blendedBounceAmp + cheerLift) + curtsyDip;
  const rotateDeg =
    blendedTiltBias * 0.85 + Math.cos(tau * 32 * phase) * 1.45 + Math.sin(tau * 12 * phase) * 0.85;

  // Subtle squash-and-stretch coupled to vertical lift (boots stay grounded cleanly)
  const stretch = Math.max(-0.032, Math.min(0.036, (-translateY - 6) * 0.0014));
  const scaleY = 1 + stretch;
  const scaleX = 1 - stretch * 0.72;

  return {
    cueIndex: active.index,
    frame: active.frame,
    energyMode: active.energyMode,
    mirrored: Boolean(active.mirrored),
    translateX,
    translateY,
    rotateDeg,
    scaleX,
    scaleY,
  };
}
