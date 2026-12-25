import {
  MASCOT_ANIMATION_FPS,
  MASCOT_BROOM_WALK_POSES,
  MASCOT_RUN_POSES,
  MASCOT_SPEED_SCALE,
  NEWS_MASCOT_TIMINGS_MS,
  computeRunFrameIndex,
  type MascotButtonPressVariant,
  type MascotPhase,
  type MascotSpritePose,
  type MultiplierReactionKind,
  type NewsMascotPhase,
} from './mascotTypes';

/**
 * Crisp 24 FPS frame snapshot rendered by SnezhokMascotCanvas.
 * Uses clean rigid-pivot rotation (no strip tearing, no semi-transparent double-exposure flashes)
 * so every single frame renders at identical razor-sharp 320px native sprite clarity.
 */
export interface MascotAnimFrame {
  /** Primary keyframe sprite to draw */
  pose: MascotSpritePose;
  /** Stepped 24 FPS integer frame counter for deterministic frame-by-frame motion */
  frameIndex: number;
  /** When sitting on a card, smoothly swings the dangling lower legs around hip pivot (degrees) */
  sitLegSwingDeg: number;
  /** Gentle upper-body sway around the sitting hips pivot (degrees) without lifting seat off card */
  sitUpperTiltDeg: number;
  /** Normalized seat pivot Y (0.64 when sitting, 0.96 when standing) */
  seatAnchorRatio: number;
  /** Overall actor squash/stretch, offset, and rotation applied cleanly on the 24 FPS step */
  bodyOffsetX: number;
  bodyOffsetY: number;
  bodyRotateDeg: number;
  bodyScaleX: number;
  bodyScaleY: number;
  /** Optional per-frame facing flip override */
  flipXOverride?: boolean;
}

export interface MascotFrameSampleInput {
  phase: MascotPhase;
  /** Stepped 24 FPS clock timestamp in milliseconds */
  steppedNowMs: number;
  /** Whether Snezhok is currently mid-air on a parabolic jump */
  isJumping: boolean;
  /** 0..1 progress of active parabolic jump */
  jumpProgress: number;
  /** Jump tilt degrees from parabolic arc */
  jumpTiltDeg: number;
  /** Active button-press animation style (two hands, one finger poke, fist bonk, or foot stomp) */
  buttonPressVariant: MascotButtonPressVariant;
  /** Active stomp/press hold progress (0..1) when pressing a preset button, or -1 if not holding */
  stompHoldProgress: number;
  /** Click bounce progress (0..1) when user clicks Snezhok on a card, or -1 */
  clickBounceProgress: number;
  /** Lucky mode perk progress (0..1), or -1 */
  luckyPerkProgress: number;
  /** Accumulated running stride phase (already slowed by MASCOT_SPEED_SCALE) */
  stridePhase: number;
  /** Live roulette speed ratio 0..1 */
  rouletteSpeed: number;
  /** Active roulette outcome reaction kind (when phase === 'roulette_outcome') */
  outcomeKind: MultiplierReactionKind | null;
  /** Elapsed ms since outcome started */
  outcomeElapsedMs: number;
  /** Optional 0..1 progress while smoothly sliding down the rope to Auctions */
  ropeDescentProgress?: number;
  /** Optional rope pendulum tilt in degrees while rappelling down */
  ropeTiltDeg?: number;
  /** Respect prefers-reduced-motion */
  reducedMotion: boolean;
}

const BASE_FRAME: Omit<MascotAnimFrame, 'pose' | 'frameIndex'> = {
  sitLegSwingDeg: 0,
  sitUpperTiltDeg: 0,
  seatAnchorRatio: 0.96,
  bodyOffsetX: 0,
  bodyOffsetY: 0,
  bodyRotateDeg: 0,
  bodyScaleX: 1,
  bodyScaleY: 1,
};

function getButtonPressPose(variant: MascotButtonPressVariant): MascotSpritePose {
  switch (variant) {
    case 'double_hand':
      return 'press_double_hand';
    case 'one_hand':
      return 'press_one_hand';
    case 'fist_bonk':
      return 'press_fist_bonk';
    case 'foot_stomp':
      return 'crouch';
  }
}

/**
 * Pure 24 FPS frame-by-frame animation sampler for ALL Snezhok mascot actions.
 * Every cycle and duration accounts for MASCOT_SPEED_SCALE (50% slower, rich 24fps readability).
 */
export function sampleMascotAnimFrame(input: MascotFrameSampleInput): MascotAnimFrame {
  const frameIndex = Math.floor((input.steppedNowMs * MASCOT_ANIMATION_FPS) / 1000);
  const tSec = frameIndex / MASCOT_ANIMATION_FPS;
  const slowSec = tSec * MASCOT_SPEED_SCALE;

  if (input.reducedMotion) {
    const staticPose: MascotSpritePose =
      input.phase === 'perched_card'
        ? 'sit_b'
        : input.phase === 'rope_descend'
          ? 'press_double_hand'
          : input.phase === 'auction_rope_lean' ||
              input.phase === 'modal_lean' ||
              input.phase === 'lucky_ready'
            ? 'lean_b'
            : input.phase === 'button_press'
              ? getButtonPressPose(input.buttonPressVariant)
              : input.phase === 'roulette_run'
                ? 'run_1'
                : input.outcomeKind === 'sign_3' || input.outcomeKind === 'sign_4'
                  ? 'sign_a'
                  : input.outcomeKind === 'pitfall_0'
                    ? 'fall_panic'
                    : input.outcomeKind === 'stumble_05' || input.outcomeKind === 'slip_075'
                      ? 'stumble'
                      : 'stand';
    return {
      ...BASE_FRAME,
      pose: staticPose,
      frameIndex,
      seatAnchorRatio: input.phase === 'perched_card' ? 0.64 : 0.96,
    };
  }

  // 1. Parabolic Jump (anticipation crouch -> soaring jump_air -> landing prep/hand-strike) at 24fps
  if (input.isJumping) {
    const p = Math.max(0, Math.min(1, input.jumpProgress));
    if (p < 0.14) {
      const cT = p / 0.14;
      const squash = Math.sin(Math.PI * cT);
      return {
        ...BASE_FRAME,
        pose: 'crouch',
        frameIndex,
        bodyScaleX: 1 + squash * 0.14,
        bodyScaleY: 1 - squash * 0.14,
        bodyOffsetY: squash * 3,
        bodyRotateDeg: input.jumpTiltDeg * 0.35,
      };
    }

    // When leaping to press a button, transition into the chosen hand-press / fist-bonk wind-up near landing!
    if (input.phase === 'button_press' && p > 0.68) {
      const strikeT = (p - 0.68) / 0.32;
      const pressPose = getButtonPressPose(input.buttonPressVariant);
      return {
        ...BASE_FRAME,
        pose: pressPose,
        frameIndex,
        bodyRotateDeg: input.jumpTiltDeg * (1 - strikeT * 0.6),
        bodyScaleX: 1 - (1 - strikeT) * 0.05,
        bodyScaleY: 1 + (1 - strikeT) * 0.06,
      };
    }

    if (p > 0.86) {
      const lT = (p - 0.86) / 0.14;
      return {
        ...BASE_FRAME,
        pose: 'crouch',
        frameIndex,
        bodyScaleX: 1 + lT * 0.1,
        bodyScaleY: 1 - lT * 0.1,
        bodyRotateDeg: input.jumpTiltDeg * (1 - lT),
      };
    }

    const airT = (p - 0.14) / 0.72;
    const stretch = Math.sin(Math.PI * airT) * 0.085;
    return {
      ...BASE_FRAME,
      pose: 'jump_air',
      frameIndex,
      bodyRotateDeg: input.jumpTiltDeg,
      bodyScaleX: 1 - stretch * 0.65,
      bodyScaleY: 1 + stretch,
    };
  }

  // 2. Perched Sitting Directly on Lot Card (96-frame 4.0s loop @ 24fps, 50% slowed!)
  // Zero strip blur, zero alpha flash: upper body tilts gently & dangling legs swing cleanly around hip pivot!
  if (input.phase === 'perched_card') {
    const cycleFrames = 96; // 4.0 seconds @ 24fps
    const f = ((frameIndex % cycleFrames) + cycleFrames) % cycleFrames;
    const phaseRad = (f / cycleFrames) * Math.PI * 2;

    // Crisp keyframe swap between cheerful open eyes (sit_b) and playful wink (sit_a) — zero blurred overlap!
    const pose: MascotSpritePose = f >= 56 && f < 82 ? 'sit_a' : 'sit_b';

    let clickOffsetY = 0;
    let clickScaleX = 1;
    let clickScaleY = 1;
    if (input.clickBounceProgress >= 0 && input.clickBounceProgress <= 1) {
      const c = input.clickBounceProgress;
      clickOffsetY = -Math.sin(Math.PI * c) * 12;
      clickScaleY = 1 + Math.sin(Math.PI * c) * 0.12;
      clickScaleX = 1 - Math.sin(Math.PI * c) * 0.08;
    }

    const breathe = Math.sin(phaseRad);
    const legSwingDeg = Math.sin(phaseRad * 2) * 5.2;

    return {
      ...BASE_FRAME,
      pose,
      frameIndex,
      seatAnchorRatio: 0.64,
      sitLegSwingDeg: legSwingDeg,
      sitUpperTiltDeg: Math.sin(phaseRad) * 1.6,
      bodyOffsetY: clickOffsetY,
      bodyScaleX: clickScaleX * (1 - breathe * 0.01),
      bodyScaleY: clickScaleY * (1 + breathe * 0.014),
    };
  }

  // 3. Leaning on Brick Wall in Investment Modal (108-frame 4.5s loop @ 24fps)
  if (input.phase === 'modal_lean' || input.phase === 'lucky_ready') {
    if (input.luckyPerkProgress >= 0 && input.luckyPerkProgress <= 1) {
      const p = input.luckyPerkProgress;
      const bounce = Math.abs(Math.sin(Math.PI * 2 * p));
      const useAir = bounce > 0.35;
      return {
        ...BASE_FRAME,
        pose: useAir ? 'jump_air' : 'crouch',
        frameIndex,
        bodyOffsetY: -bounce * 11,
        bodyScaleX: useAir ? 0.94 : 1.08,
        bodyScaleY: useAir ? 1.08 : 0.93,
      };
    }

    const cycleFrames = 108; // 4.5s @ 24fps
    const f = ((frameIndex % cycleFrames) + cycleFrames) % cycleFrames;
    const phaseRad = (f / cycleFrames) * Math.PI * 2;
    const isWink = f >= 68 && f < 94;
    const breathe = Math.sin(phaseRad);

    return {
      ...BASE_FRAME,
      pose: isWink ? 'lean_a' : 'lean_b',
      frameIndex,
      bodyRotateDeg: Math.sin(phaseRad) * 1.1,
      bodyScaleX: 1 - breathe * 0.01,
      bodyScaleY: 1 + breathe * 0.016,
    };
  }

  // 3b. Smoothly rappelling down the braided rope from the last catalog card to Auctions (24 FPS)
  if (input.phase === 'rope_descend') {
    const p = Math.max(0, Math.min(1, input.ropeDescentProgress ?? 0));
    const slidePulse = Math.sin(tSec * 7.2);
    const brakeT = p > 0.82 ? (p - 0.82) / 0.18 : 0;

    return {
      ...BASE_FRAME,
      pose: 'press_double_hand',
      frameIndex,
      bodyOffsetX: Math.sin(p * Math.PI * 2.5) * 1.6 * (1 - brakeT),
      bodyOffsetY: slidePulse * 2.2 * (1 - brakeT * 0.6),
      bodyRotateDeg: (input.ropeTiltDeg ?? 0) + slidePulse * 2.1 * (1 - brakeT * 0.5),
      bodyScaleX: 0.97 + brakeT * 0.05,
      bodyScaleY: 1.04 - brakeT * 0.05,
    };
  }

  // 3c. Casual confident leaning pose above the Auctions "Запустить" button, resting RIGHT hand on the rope!
  // Matches the reference pose: right arm extended to viewer's left onto the rope, left hand on hip, playful wink loop.
  if (input.phase === 'auction_rope_lean') {
    const cycleFrames = 108; // 4.5s @ 24fps
    const f = ((frameIndex % cycleFrames) + cycleFrames) % cycleFrames;
    const phaseRad = (f / cycleFrames) * Math.PI * 2;
    const isWink = f >= 66 && f < 92;
    const breathe = Math.sin(phaseRad);

    let clickOffsetY = 0;
    let clickScaleX = 1;
    let clickScaleY = 1;
    if (input.clickBounceProgress >= 0 && input.clickBounceProgress <= 1) {
      const c = input.clickBounceProgress;
      clickOffsetY = -Math.sin(Math.PI * c) * 10;
      clickScaleY = 1 + Math.sin(Math.PI * c) * 0.1;
      clickScaleX = 1 - Math.sin(Math.PI * c) * 0.06;
    }

    return {
      ...BASE_FRAME,
      pose: isWink ? 'lean_a' : 'lean_b',
      frameIndex,
      bodyOffsetY: clickOffsetY,
      // Subtle relaxed lean toward the rope on her right side (viewer's left)
      bodyRotateDeg: -1.6 + Math.sin(phaseRad) * 1.05,
      bodyScaleX: clickScaleX * (1 - breathe * 0.01),
      bodyScaleY: clickScaleY * (1 + breathe * 0.016),
    };
  }

  // 4. Varied Button-Press Impact on +N / "Всё" (2 hands, 1-hand boop, fist bonk, or foot stomp!)
  if (input.phase === 'button_press') {
    const h = Math.max(0, Math.min(1, input.stompHoldProgress >= 0 ? input.stompHoldProgress : 0.5));
    const pressPose = getButtonPressPose(input.buttonPressVariant);
    const impact = Math.sin(Math.PI * h);

    if (input.buttonPressVariant === 'double_hand') {
      // Firm two-hand press down onto the button with crisp rebound
      return {
        ...BASE_FRAME,
        pose: pressPose,
        frameIndex,
        bodyOffsetY: impact * 7,
        bodyRotateDeg: impact * 4,
        bodyScaleX: 1 + impact * 0.14,
        bodyScaleY: 1 - impact * 0.14,
      };
    }

    if (input.buttonPressVariant === 'one_hand') {
      // Playful cheeky one-finger poke with cute tilt
      return {
        ...BASE_FRAME,
        pose: pressPose,
        frameIndex,
        bodyOffsetY: impact * 5.5,
        bodyRotateDeg: -impact * 7,
        bodyScaleX: 1 + impact * 0.08,
        bodyScaleY: 1 - impact * 0.08,
      };
    }

    if (input.buttonPressVariant === 'fist_bonk') {
      // Energetic fist bonk slam with anime impact recoil!
      const slamCurve = h < 0.45 ? Math.sin((h / 0.45) * (Math.PI / 2)) : Math.cos(((h - 0.45) / 0.55) * (Math.PI / 2));
      return {
        ...BASE_FRAME,
        pose: pressPose,
        frameIndex,
        bodyOffsetY: slamCurve * 9,
        bodyRotateDeg: slamCurve * 6,
        bodyScaleX: 1 + slamCurve * 0.18,
        bodyScaleY: 1 - slamCurve * 0.16,
      };
    }

    // Classic foot stomp
    return {
      ...BASE_FRAME,
      pose: pressPose,
      frameIndex,
      bodyOffsetY: impact * 5,
      bodyScaleX: 1 + impact * 0.2,
      bodyScaleY: 1 - impact * 0.2,
    };
  }

  // 5. Running Alongside Lucky Bet Roulette (dedicated 4-frame mascot sprint @ 24fps, 50% slowed!)
  if (input.phase === 'roulette_run') {
    const speed = Math.max(0.08, Math.min(1, input.rouletteSpeed));
    const walkIdx = computeRunFrameIndex(input.stridePhase);
    const strideBounce = Math.abs(Math.sin(input.stridePhase * Math.PI)) * (4 + speed * 7);

    return {
      ...BASE_FRAME,
      pose: MASCOT_RUN_POSES[walkIdx],
      frameIndex,
      bodyOffsetY: -strideBounce,
      bodyRotateDeg: 2.5 + speed * 5.5,
      bodyScaleX: 1 + speed * 0.035,
      bodyScaleY: 1 - speed * 0.025,
    };
  }

  // 6. Roulette Outcome Reactions (all 7 multipliers, 50% slower & 24 FPS frame-by-frame!)
  if (input.phase === 'roulette_outcome') {
    const elapsed = Math.max(0, input.outcomeElapsedMs);
    const kind = input.outcomeKind;

    if (kind === 'pitfall_0') {
      if (elapsed < 360) {
        return {
          ...BASE_FRAME,
          pose: 'stumble',
          frameIndex,
          bodyOffsetY: -6,
          bodyRotateDeg: -4,
        };
      }
      if (elapsed < 840) {
        const flailFrame = Math.floor((elapsed - 360) / (1000 / MASCOT_ANIMATION_FPS));
        const shiver = Math.sin(flailFrame * 1.45) * 4.5;
        return {
          ...BASE_FRAME,
          pose: flailFrame % 4 < 2 ? 'fall_panic' : 'stumble',
          frameIndex,
          bodyOffsetX: shiver,
          bodyOffsetY: -10,
          bodyRotateDeg: shiver * 1.5,
          bodyScaleX: 0.96,
          bodyScaleY: 1.07,
        };
      }
      const dropT = Math.min(1, (elapsed - 840) / 600);
      const accel = dropT * dropT;
      return {
        ...BASE_FRAME,
        pose: 'fall_panic',
        frameIndex,
        bodyOffsetY: -10 + accel * 210,
        bodyRotateDeg: dropT * 14,
        bodyScaleX: 1 - dropT * 0.24,
        bodyScaleY: 1 + dropT * 0.22,
      };
    }

    if (kind === 'stumble_05') {
      if (elapsed < 920) {
        const t = elapsed / 920;
        const easeOut = 1 - Math.pow(1 - t, 3);
        return {
          ...BASE_FRAME,
          pose: 'stumble',
          frameIndex,
          bodyOffsetX: easeOut * 36,
          bodyOffsetY: -Math.sin(Math.PI * t) * 18 + easeOut * 4,
          bodyRotateDeg: Math.sin(Math.PI * t * 0.85) * 28,
          bodyScaleX: 1.06,
          bodyScaleY: 0.94,
        };
      }
      if (elapsed < 1380) {
        const cT = (elapsed - 920) / 460;
        return {
          ...BASE_FRAME,
          pose: 'crouch',
          frameIndex,
          bodyOffsetX: 36 * (1 - cT * 0.4),
          bodyRotateDeg: Math.sin(frameIndex * 0.6) * 8 * (1 - cT * 0.5),
          bodyScaleX: 1.08 - cT * 0.08,
          bodyScaleY: 0.92 + cT * 0.08,
        };
      }
      const sway = Math.sin(slowSec * 5.2);
      return {
        ...BASE_FRAME,
        pose: 'stand',
        frameIndex,
        bodyOffsetX: 20,
        bodyRotateDeg: sway * 4.5,
      };
    }

    if (kind === 'slip_075') {
      if (elapsed < 560) {
        const t = elapsed / 560;
        return {
          ...BASE_FRAME,
          pose: 'stumble',
          frameIndex,
          bodyOffsetX: -Math.sin(Math.PI * t) * 18,
          bodyRotateDeg: -Math.sin(Math.PI * t) * 15,
        };
      }
      if (elapsed < 860) {
        const cT = (elapsed - 560) / 300;
        return {
          ...BASE_FRAME,
          pose: 'crouch',
          frameIndex,
          bodyScaleX: 1 + (1 - cT) * 0.08,
          bodyScaleY: 1 - (1 - cT) * 0.08,
        };
      }
      const breathe = Math.sin(slowSec * 3.8);
      return {
        ...BASE_FRAME,
        pose: 'stand',
        frameIndex,
        bodyScaleY: 1 + breathe * 0.015,
      };
    }

    if (kind === 'calm_1') {
      if (elapsed < 420) {
        const t = elapsed / 420;
        const squash = Math.sin(Math.PI * t);
        return {
          ...BASE_FRAME,
          pose: t < 0.65 ? 'crouch' : 'stand',
          frameIndex,
          bodyOffsetY: -Math.sin(Math.PI * t) * 6,
          bodyScaleX: 1 + squash * 0.08,
          bodyScaleY: 1 - squash * 0.08,
        };
      }
      const breathe = Math.sin(slowSec * 3.4);
      return {
        ...BASE_FRAME,
        pose: 'stand',
        frameIndex,
        bodyOffsetY: breathe * 1.8,
        bodyScaleY: 1 + breathe * 0.016,
      };
    }

    if (kind === 'hop_2') {
      if (elapsed < 1520) {
        const hopPhase = (elapsed / 760) % 1;
        const isCrouch = hopPhase < 0.18 || hopPhase > 0.84;
        const lift = isCrouch ? 0 : Math.sin(Math.PI * ((hopPhase - 0.18) / 0.66));
        return {
          ...BASE_FRAME,
          pose: isCrouch ? 'crouch' : 'jump_air',
          frameIndex,
          bodyOffsetY: -lift * 28,
          bodyScaleY: isCrouch ? 0.91 : 1 + lift * 0.09,
          bodyScaleX: isCrouch ? 1.09 : 1 - lift * 0.06,
        };
      }
      const breathe = Math.sin(slowSec * 4.2);
      return {
        ...BASE_FRAME,
        pose: 'stand',
        frameIndex,
        bodyOffsetY: breathe * 2.2,
      };
    }

    if (kind === 'sign_3' || kind === 'sign_4') {
      const isJackpot = kind === 'sign_4';
      const popT = Math.min(1, elapsed / 440);
      const overshoot = popT < 1 ? 0.74 + 0.34 * Math.sin(popT * Math.PI * 0.7) : 1;

      const cycleFrames = isJackpot ? 24 : 32;
      const f = ((frameIndex % cycleFrames) + cycleFrames) % cycleFrames;
      const beat = f / cycleFrames;
      const inAir = beat >= 0.25 && beat < 0.75;
      const airLift = inAir ? Math.sin(Math.PI * ((beat - 0.25) / 0.5)) : 0;

      return {
        ...BASE_FRAME,
        pose: inAir ? 'sign_b' : 'sign_a',
        frameIndex,
        bodyOffsetY: -airLift * (isJackpot ? 15 : 10),
        bodyRotateDeg: Math.sin(beat * Math.PI * 2) * (isJackpot ? 3.5 : 2.2),
        bodyScaleX: overshoot * (inAir ? 0.97 : 1.03),
        bodyScaleY: overshoot * (inAir ? 1.04 : 0.97),
      };
    }
  }

  return {
    ...BASE_FRAME,
    pose: 'stand',
    frameIndex,
  };
}

export interface NewsMascotSampleResult {
  phase: NewsMascotPhase;
  /** 0..1 eased horizontal travel from right screen edge (0) to gutter midpoint (1) */
  walkProgress: number;
  /** Non-negative stroke index (0..5) during each forward broom push for dust bursts; -1 otherwise */
  sweepStrokeIndex: number;
  /** True during the initial comic eye-widening shock pop when noticing the post */
  shockPopActive: boolean;
  /** Strict 24 FPS animation frame consumed by SnezhokMascotCanvas */
  frame: MascotAnimFrame;
}

/**
 * Pure 24 FPS frame-by-frame sampler for Snezhok on the News Feed:
 * 1. walk_in: leisurely right-to-left walk carrying her broom to halfway between screen & posts edge.
 * 2. sweeping: rhythmic broom sweeps pushing dust clouds & motes leftward from under the bristles.
 * 3. notice_turn: stops sweeping, stands still with broom, lifts head toward the news post.
 * 4. amazed_stare: eyes snap wide open in comical amazement with a brief startled pop, then holds staring forever.
 */
export function sampleNewsMascotFrame(
  steppedElapsedMs: number,
  reducedMotion: boolean
): NewsMascotSampleResult {
  const safeMs = Math.max(0, steppedElapsedMs);
  const frameIndex = Math.floor((safeMs * MASCOT_ANIMATION_FPS) / 1000);
  const tMs = (frameIndex * 1000) / MASCOT_ANIMATION_FPS;
  const tSec = frameIndex / MASCOT_ANIMATION_FPS;

  if (reducedMotion) {
    return {
      phase: 'amazed_stare',
      walkProgress: 1,
      sweepStrokeIndex: -1,
      shockPopActive: false,
      frame: {
        ...BASE_FRAME,
        pose: 'gaze_shock',
        frameIndex,
      },
    };
  }

  const walkEndMs = NEWS_MASCOT_TIMINGS_MS.walkInMs;
  const sweepEndMs = walkEndMs + NEWS_MASCOT_TIMINGS_MS.sweepDurationMs;
  const noticeEndMs = sweepEndMs + NEWS_MASCOT_TIMINGS_MS.noticeTurnMs;

  // Act 1: Walking right-to-left from right edge of the screen to gutter midpoint (24 FPS, 50% leisurely speed)
  if (tMs < walkEndMs) {
    const rawP = tMs / walkEndMs;
    const walkProgress = 1 - Math.pow(1 - rawP, 2.05);
    // Leisurely broom-carrying stride cadence (~3.4 beats/sec @ 24fps)
    const stridePhase = tSec * 3.4;
    const walkIdx = Math.floor(stridePhase) % MASCOT_BROOM_WALK_POSES.length;
    const stepBounce = Math.abs(Math.sin(stridePhase * Math.PI)) * 6.5;
    const decelerateFactor = 1 - rawP * 0.45;

    return {
      phase: 'walk_in',
      walkProgress,
      sweepStrokeIndex: -1,
      shockPopActive: false,
      frame: {
        ...BASE_FRAME,
        pose: MASCOT_BROOM_WALK_POSES[walkIdx],
        frameIndex,
        bodyOffsetY: -stepBounce * decelerateFactor,
        bodyRotateDeg: -2.2 * decelerateFactor,
        bodyScaleX: 1 + Math.sin(stridePhase * Math.PI) * 0.018,
        bodyScaleY: 1 - Math.sin(stridePhase * Math.PI) * 0.015,
      },
    };
  }

  // Act 2: Sweeping dust with her broom (rhythmic forward push -> backswing, emitting dust clouds on each push)
  if (tMs < sweepEndMs) {
    const sweepElapsed = tMs - walkEndMs;
    const strokeMs = NEWS_MASCOT_TIMINGS_MS.sweepStrokeMs;
    const strokeIndex = Math.floor(sweepElapsed / strokeMs);
    const strokeT = (sweepElapsed % strokeMs) / strokeMs;

    if (strokeT < 0.56) {
      // Forward push stroke (bristles sweep leftward across the floor!)
      const pushT = strokeT / 0.56;
      const pushCurve = Math.sin(pushT * Math.PI);
      return {
        phase: 'sweeping',
        walkProgress: 1,
        sweepStrokeIndex: strokeT >= 0.1 ? strokeIndex : -1,
        shockPopActive: false,
        frame: {
          ...BASE_FRAME,
          pose: 'sweep_1',
          frameIndex,
          bodyOffsetX: -pushCurve * 12,
          bodyOffsetY: pushCurve * 2.8,
          bodyRotateDeg: -pushCurve * 4.8,
          bodyScaleX: 1 + pushCurve * 0.036,
          bodyScaleY: 1 - pushCurve * 0.032,
        },
      };
    }

    // Backswing pull-back to ready the next sweep
    const backT = (strokeT - 0.56) / 0.44;
    const backCurve = Math.sin(backT * Math.PI);
    return {
      phase: 'sweeping',
      walkProgress: 1,
      sweepStrokeIndex: -1,
      shockPopActive: false,
      frame: {
        ...BASE_FRAME,
        pose: 'sweep_2',
        frameIndex,
        bodyOffsetX: backCurve * 6.5,
        bodyOffsetY: -backCurve * 2.2,
        bodyRotateDeg: backCurve * 3.4,
        bodyScaleX: 1 - backCurve * 0.022,
        bodyScaleY: 1 + backCurve * 0.026,
      },
    };
  }

  // Act 3: Stops sweeping and raises her head toward the news post on the left
  if (tMs < noticeEndMs) {
    const noticeT = (tMs - sweepEndMs) / NEWS_MASCOT_TIMINGS_MS.noticeTurnMs;
    const lift = Math.sin(Math.min(1, noticeT * 1.15) * (Math.PI / 2));
    return {
      phase: 'notice_turn',
      walkProgress: 1,
      sweepStrokeIndex: -1,
      shockPopActive: false,
      frame: {
        ...BASE_FRAME,
        pose: 'gaze_normal',
        frameIndex,
        bodyOffsetY: -lift * 2.5,
        bodyRotateDeg: lift * 2.4,
        bodyScaleX: 1 - lift * 0.012,
        bodyScaleY: 1 + lift * 0.02,
      },
    };
  }

  // Act 4: Eyes widen hugely in amazement! Startled comic pop -> holds wide-eyed stare indefinitely
  const stareElapsed = tMs - noticeEndMs;
  const shockPopActive = stareElapsed < NEWS_MASCOT_TIMINGS_MS.shockPopMs;

  if (stareElapsed < 440) {
    const popT = stareElapsed / 440;
    const jumpPop = Math.sin(Math.PI * popT);
    const settleBounce = Math.sin(popT * Math.PI * 2) * (1 - popT) * 0.04;
    return {
      phase: 'amazed_stare',
      walkProgress: 1,
      sweepStrokeIndex: -1,
      shockPopActive,
      frame: {
        ...BASE_FRAME,
        pose: 'gaze_shock',
        frameIndex,
        bodyOffsetX: jumpPop * 5,
        bodyOffsetY: -jumpPop * 15,
        bodyRotateDeg: 2.4 + jumpPop * 4.6,
        bodyScaleX: 1 + jumpPop * 0.08 + settleBounce,
        bodyScaleY: 1 + jumpPop * 0.11 - settleBounce,
      },
    };
  }

  // Persistent amazed wide-eyed stare with subtle 24 FPS awe breathing & gentle lean toward post
  const breathe = Math.sin((stareElapsed / 1000) * 2.1);
  return {
    phase: 'amazed_stare',
    walkProgress: 1,
    sweepStrokeIndex: -1,
    shockPopActive,
    frame: {
      ...BASE_FRAME,
      pose: 'gaze_shock',
      frameIndex,
      bodyOffsetY: breathe * 1.6,
      bodyRotateDeg: 2.2 + breathe * 0.65,
      bodyScaleX: 1 - breathe * 0.008,
      bodyScaleY: 1 + breathe * 0.014,
    },
  };
}

