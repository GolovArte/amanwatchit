import React, { useEffect, useRef, useState, type RefObject } from 'react';
import {
  MASCOT_ANIMATION_FPS,
  MASCOT_RUN_POSES,
} from '../features/mascot/mascotTypes';
import type { MascotAnimFrame } from '../features/mascot/mascotAnimator';
import {
  SnezhokMascotCanvas,
  preloadMascotSprites,
} from '../features/mascot/SnezhokMascotCanvas';
import {
  playSnezhokWheelHopInSound,
  playSnezhokWheelTripAndFlingSound,
  readWheelSoundMuted,
} from '../utils/wheelAudio';
import type { WheelSpinTelemetry } from './WheelCanvas';

export interface SnezhokWheelRunnerProps {
  /** Increment this counter whenever a round spin or replay starts. */
  triggerCount: number;
  /** Live wheel spin speed & deceleration telemetry updated every frame by WheelCanvas. */
  spinTelemetryRef: RefObject<WheelSpinTelemetry>;
  /** Fired right as Snezhok lands inside the wheel and kicks it into motion. */
  onSpinImpulse?: () => void;
  /** Fired after Snezhok finishes flying off the wheel. */
  onSequenceEnd?: () => void;
}

type RunnerPhase = 'idle' | 'hop_in' | 'running' | 'stumble_ride' | 'fly_off';

const HOP_IN_DURATION_MS = 380;
const LAND_CROUCH_MS = 70;
const IMPULSE_AT_MS = HOP_IN_DURATION_MS + LAND_CROUCH_MS; // 450ms
const STUMBLE_TRIP_MS = 180;
const STUMBLE_RIDE_TOTAL_MS = 500;
const FLY_OFF_DURATION_MS = 1150;

interface FxSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  ageMs: number;
  lifeMs: number;
  color: string;
  kind: 'dust' | 'star' | 'sweat';
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

/**
 * Pixel-art Snezhok running INSIDE the auction wheel like a hamster wheel:
 * 1. Leaps onto the bottom inner track and kicks the wheel into clockwise rotation.
 * 2. Runs faster and faster along the lower-right inner rim in real-time sync with
 *    the wheel's live angular velocity (works for any spin duration 2s–120s).
 * 3. Near the end as the wheel decelerates, her boot catches, she stumbles (`stumble`),
 *    gets swept partway up the left inner rim, and gets catapulted flying head-over-heels
 *    (`fall_panic`) right off the wheel across the arena with pixel stars & dust!
 */
export const SnezhokWheelRunner: React.FC<SnezhokWheelRunnerProps> = ({
  triggerCount,
  spinTelemetryRef,
  onSpinImpulse,
  onSequenceEnd,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const actorWrapperRef = useRef<HTMLDivElement | null>(null);

  const [isActive, setIsActive] = useState(false);
  const [spriteSizePx, setSpriteSizePx] = useState(128);

  const lastTriggerRef = useRef<number>(0);
  const onSpinImpulseRef = useRef(onSpinImpulse);
  const onSequenceEndRef = useRef(onSequenceEnd);
  onSpinImpulseRef.current = onSpinImpulse;
  onSequenceEndRef.current = onSequenceEnd;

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
    preloadMascotSprites();
  }, []);

  useEffect(() => {
    if (triggerCount <= 0) {
      lastTriggerRef.current = 0;
      setIsActive(false);
      return;
    }
    if (triggerCount === lastTriggerRef.current) return;
    lastTriggerRef.current = triggerCount;

    preloadMascotSprites();

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setIsActive(false);
      const tImpulse = window.setTimeout(() => {
        onSpinImpulseRef.current?.();
      }, 80);
      const tEnd = window.setTimeout(() => {
        onSequenceEndRef.current?.();
      }, 240);
      return () => {
        window.clearTimeout(tImpulse);
        window.clearTimeout(tEnd);
      };
    }

    setIsActive(true);
  }, [triggerCount]);

  useEffect(() => {
    if (!isActive) return;

    const container = containerRef.current;
    const fxCanvas = fxCanvasRef.current;
    const fxCtx = fxCanvas?.getContext('2d') ?? null;

    let boxSize = 480;
    let fxMargin = 0;
    let fxW = 0;
    let fxH = 0;
    let sizePx = 128;
    let cx = 240;
    let cy = 240;
    let wheelRadius = 222;
    let trackRadius = wheelRadius * 0.89;
    let px = 2.5;

    const recalcLayout = () => {
      const nextBoxSize = Math.max(240, container?.clientWidth || 480);
      boxSize = nextBoxSize;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      // Oversized FX canvas around the wheel so flying stars & dust extend well outside the wheel rim
      fxMargin = Math.round(boxSize * 0.65);
      fxW = boxSize + fxMargin * 2;
      fxH = boxSize + fxMargin * 2;

      if (fxCanvas && fxCtx) {
        const targetW = Math.round(fxW * dpr);
        const targetH = Math.round(fxH * dpr);
        if (fxCanvas.width !== targetW || fxCanvas.height !== targetH) {
          fxCanvas.width = targetW;
          fxCanvas.height = targetH;
        }
        fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        fxCtx.imageSmoothingEnabled = false;
      }

      sizePx = Math.round(Math.max(82, Math.min(144, boxSize * 0.265)));
      setSpriteSizePx(sizePx);

      cx = boxSize / 2;
      cy = boxSize / 2;
      wheelRadius = boxSize / 2 - 18;
      // Inner track radius where Snezhok's boots touch the inside of the wheel rim
      trackRadius = wheelRadius * 0.89;
      px = boxSize >= 420 ? 2.5 : 2;
    };

    recalcLayout();
    const resizeObserver =
      container && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(recalcLayout)
        : null;
    if (container && resizeObserver) {
      resizeObserver.observe(container);
    }
    window.addEventListener('resize', recalcLayout, { passive: true });

    playSnezhokWheelHopInSound(readWheelSoundMuted());

    let phase: RunnerPhase = 'hop_in';
    let phaseStartTime = performance.now();
    const seqStartTime = phaseStartTime;
    let prevTime = phaseStartTime;

    let impulseFired = false;
    let hasSeenSpinActive = false;
    let peakSpeedSeen = 0;
    let runningWaitMs = 0;
    let stridePhase = 0;
    let currentThetaDeg = 86;

    // Ballistic fly-off state initialized when transitioning from stumble_ride -> fly_off
    let flyStartX = cx;
    let flyStartY = cy;
    let flyVx = 0;
    let flyVy = 0;
    let flyGravity = boxSize * 2.15;
    let flyStartSpinDeg = 0;

    let stopFlingAudio: (() => void) | null = null;
    const sparks: FxSpark[] = [];
    let lastDustMs = -100;
    let lastSweatMs = -100;
    let lastStarMs = -100;
    let landDustSpawned = false;
    let rafId = 0;

    const spawnSparks = (
      x: number,
      y: number,
      vxBase: number,
      vyBase: number,
      count: number,
      kind: FxSpark['kind'],
      color: string
    ) => {
      for (let i = 0; i < count; i += 1) {
        sparks.push({
          x: x + (Math.random() - 0.5) * 10,
          y: y + (Math.random() - 0.5) * 10,
          vx: vxBase + (Math.random() - 0.5) * 65,
          vy: vyBase + (Math.random() - 0.5) * 55,
          size: kind === 'star' ? px * 2.4 : px * (1.8 + Math.random() * 1.4),
          ageMs: 0,
          lifeMs: kind === 'star' ? 520 + Math.random() * 240 : 340 + Math.random() * 240,
          color,
          kind,
        });
      }
    };

    const tick = (now: number) => {
      const dtMs = Math.min(48, Math.max(1, now - prevTime));
      const dtSec = dtMs / 1000;
      prevTime = now;

      const totalElapsed = now - seqStartTime;
      const phaseElapsed = now - phaseStartTime;
      const telemetry = spinTelemetryRef.current;

      const frameIndex = Math.floor((totalElapsed * MASCOT_ANIMATION_FPS) / 1000);
      let activePose: MascotAnimFrame['pose'] = 'run_1';
      let footX = cx;
      let footY = cy + trackRadius;
      let rotateDeg = 0;
      let scaleX = 1;
      let scaleY = 1;
      let opacity = 1;

      if (phase === 'hop_in') {
        if (phaseElapsed < HOP_IN_DURATION_MS) {
          // Parabolic jump from lower-left outside into the bottom inner track of the wheel
          const t = clamp01(phaseElapsed / HOP_IN_DURATION_MS);
          const startX = cx - wheelRadius * 0.58;
          const startY = cy + wheelRadius * 1.15;
          const landRad = (84 * Math.PI) / 180;
          const endX = cx + Math.cos(landRad) * trackRadius;
          const endY = cy + Math.sin(landRad) * trackRadius;
          const arcLift = -Math.sin(t * Math.PI) * (boxSize * 0.24);

          footX = startX + (endX - startX) * easeOutCubic(t);
          footY = startY + (endY - startY) * t + arcLift;
          activePose = 'jump_air';
          rotateDeg = -14 + t * 18;
          scaleX = 0.94 + t * 0.06;
          scaleY = 1.06 - t * 0.06;
        } else {
          // Quick cushioned landing crouch right on the inner rim before kicking the wheel
          if (!landDustSpawned) {
            landDustSpawned = true;
            const landRad = (84 * Math.PI) / 180;
            spawnSparks(
              cx + Math.cos(landRad) * trackRadius,
              cy + Math.sin(landRad) * trackRadius,
              -24,
              -36,
              6,
              'dust',
              '#E5D7BF'
            );
          }
          const landRad = (84 * Math.PI) / 180;
          footX = cx + Math.cos(landRad) * trackRadius;
          footY = cy + Math.sin(landRad) * trackRadius;
          activePose = 'crouch';
          rotateDeg = -4;
          scaleX = 1.12;
          scaleY = 0.88;
        }

        if (!impulseFired && phaseElapsed >= IMPULSE_AT_MS) {
          impulseFired = true;
          onSpinImpulseRef.current?.();
          phase = 'running';
          phaseStartTime = now;
          currentThetaDeg = 84;
        }
      } else if (phase === 'running') {
        const isSpinning = Boolean(telemetry?.active);
        const speedRatio = isSpinning ? telemetry.speedRatio : 0;

        if (isSpinning) {
          hasSeenSpinActive = true;
          if (speedRatio > peakSpeedSeen) peakSpeedSeen = speedRatio;
        } else {
          runningWaitMs += dtMs;
        }

        // Climb slightly up the right inner curve of the wheel as speed increases (hamster wheel physics!)
        const effectiveSpeed = isSpinning ? speedRatio : 0.24;
        const targetThetaDeg = 88 - effectiveSpeed * 20; // 88° (near bottom) -> 68° (lower-right slope)
        currentThetaDeg += (targetThetaDeg - currentThetaDeg) * Math.min(1, dtSec * 7.5);

        // Stride cycle speed matches real-time angular velocity of the wheel!
        const stepsPerSec = isSpinning ? 6.5 + effectiveSpeed * 20 : 8.5;
        stridePhase += dtSec * stepsPerSec;
        activePose = MASCOT_RUN_POSES[Math.floor(stridePhase) % MASCOT_RUN_POSES.length];

        const thetaRad = (currentThetaDeg * Math.PI) / 180;
        const strideBounce = Math.abs(Math.sin(stridePhase * Math.PI)) * (2.5 + effectiveSpeed * 4.5);
        // Subtle off-balance wobble once the wheel starts decelerating
        const decelWobble =
          telemetry?.isDecelerating && telemetry.progress > 0.55
            ? Math.sin(totalElapsed * 0.032) * 5.5
            : 0;

        // Place boots directly along inner circumference, bouncing slightly inward toward center
        const rBounce = trackRadius - strideBounce;
        footX = cx + Math.cos(thetaRad) * rBounce;
        footY = cy + Math.sin(thetaRad) * rBounce;
        // Tilt tangent to the curved inner rim (at 90deg -> 0deg, at 70deg -> -20deg leaning uphill!)
        rotateDeg = currentThetaDeg - 90 + 6 + decelWobble;
        scaleX = 1 + effectiveSpeed * 0.04;
        scaleY = 1 - effectiveSpeed * 0.03;

        // Kicking golden sparks & dust flying backward (clockwise along bottom rim -> left!)
        if (totalElapsed - lastDustMs > (effectiveSpeed > 0.5 ? 58 : 110)) {
          lastDustMs = totalElapsed;
          const tangentAngle = thetaRad + Math.PI / 2; // clockwise tangent = behind her boots
          const kickSpeed = 65 + effectiveSpeed * 125;
          spawnSparks(
            footX,
            footY - 4,
            Math.cos(tangentAngle) * kickSpeed,
            Math.sin(tangentAngle) * kickSpeed - 18,
            effectiveSpeed > 0.6 ? 2 : 1,
            'dust',
            effectiveSpeed > 0.55 ? '#F3D27A' : '#CFC3AE'
          );
        }

        // Flying effort sweat drops when sprinting hard
        if (effectiveSpeed > 0.55 && totalElapsed - lastSweatMs > 280) {
          lastSweatMs = totalElapsed;
          spawnSparks(
            footX - 6,
            footY - sizePx * 0.72,
            -48,
            -58,
            1,
            'sweat',
            '#7DD3FC'
          );
        }

        // Trigger the stumble & fly-off right as the wheel noticeably slows down near the end!
        const shouldTripNow =
          (telemetry?.active &&
            telemetry.isDecelerating &&
            ((telemetry.phase === 'phaseA' && telemetry.speedRatio <= 0.34 && peakSpeedSeen >= 0.42) ||
              telemetry.phase === 'fakeOutHold' ||
              telemetry.phase === 'fakeOutCreep')) ||
          (hasSeenSpinActive && !telemetry?.active) ||
          (!hasSeenSpinActive && runningWaitMs > 6000);

        if (shouldTripNow) {
          phase = 'stumble_ride';
          phaseStartTime = now;
          stopFlingAudio = playSnezhokWheelTripAndFlingSound(readWheelSoundMuted());
          // Immediate comic trip star & dust burst at her boots
          spawnSparks(footX, footY - 8, -40, -60, 5, 'star', '#FDE047');
          spawnSparks(footX, footY, -55, -25, 5, 'dust', '#E5D7BF');
        }
      } else if (phase === 'stumble_ride') {
        const t = clamp01(phaseElapsed / STUMBLE_RIDE_TOTAL_MS);

        if (phaseElapsed < STUMBLE_TRIP_MS) {
          // 1. Sudden trip on the slowing rim — loses footing!
          const tripP = phaseElapsed / STUMBLE_TRIP_MS;
          activePose = 'stumble';
          currentThetaDeg = currentThetaDeg + dtSec * 72; // slips backward (clockwise -> left!)
          const thetaRad = (currentThetaDeg * Math.PI) / 180;
          footX = cx + Math.cos(thetaRad) * (trackRadius - 6);
          footY = cy + Math.sin(thetaRad) * (trackRadius - 6);
          rotateDeg = currentThetaDeg - 90 + tripP * 48;
          scaleX = 1.06;
          scaleY = 0.94;
        } else {
          // 2. Carried clockwise up the left inner side of the spinning wheel (90° -> ~168°)
          const rideP = clamp01((phaseElapsed - STUMBLE_TRIP_MS) / (STUMBLE_RIDE_TOTAL_MS - STUMBLE_TRIP_MS));
          activePose = 'fall_panic';
          const rideTheta = 96 + easeOutCubic(rideP) * 72; // sweeps from 96° up to 168° (left side!)
          currentThetaDeg = rideTheta;
          const thetaRad = (rideTheta * Math.PI) / 180;
          const rCarry = trackRadius * (0.86 - rideP * 0.06);
          footX = cx + Math.cos(thetaRad) * rCarry;
          footY = cy + Math.sin(thetaRad) * rCarry;
          rotateDeg = 48 + rideP * 195;

          if (totalElapsed - lastStarMs > 95) {
            lastStarMs = totalElapsed;
            spawnSparks(footX, footY - sizePx * 0.4, -20, -30, 1, 'star', '#FDE047');
          }
        }

        if (t >= 1) {
          // Launch tangentially UP and OUT to the LEFT off the wheel!
          phase = 'fly_off';
          phaseStartTime = now;
          flyStartX = footX;
          flyStartY = footY;
          flyVx = -boxSize * 0.78;
          flyVy = -boxSize * 1.18;
          flyGravity = boxSize * 2.25;
          flyStartSpinDeg = rotateDeg;
          spawnSparks(footX, footY - sizePx * 0.3, -90, -110, 7, 'star', '#FDE047');
          spawnSparks(footX, footY - sizePx * 0.2, -70, -70, 5, 'dust', '#E5D7BF');
        }
      } else if (phase === 'fly_off') {
        const tSec = phaseElapsed / 1000;
        const p = clamp01(phaseElapsed / FLY_OFF_DURATION_MS);

        activePose = 'fall_panic';
        footX = flyStartX + flyVx * tSec;
        footY = flyStartY + flyVy * tSec + 0.5 * flyGravity * tSec * tSec;
        // Wild comedic head-over-heels spin flying off the wheel
        rotateDeg = flyStartSpinDeg + tSec * 660;
        // Slight receding scale as she sails away off the arena
        const s = 1 - p * 0.16;
        scaleX = s;
        scaleY = s;
        opacity = p > 0.72 ? 1 - clamp01((p - 0.72) / 0.28) : 1;

        if (totalElapsed - lastStarMs > 70 && p < 0.78) {
          lastStarMs = totalElapsed;
          spawnSparks(
            footX,
            footY - sizePx * 0.45,
            flyVx * 0.12,
            flyVy * 0.08,
            1,
            Math.random() > 0.45 ? 'star' : 'dust',
            Math.random() > 0.45 ? '#FDE047' : '#F8FAFC'
          );
        }

        if (p >= 1) {
          phase = 'idle';
          setIsActive(false);
          onSequenceEndRef.current?.();
          return;
        }
      }

      // Update Snezhok's crisp 24 FPS canvas sprite frame
      frameRef.current = {
        pose: activePose,
        frameIndex,
        sitLegSwingDeg: 0,
        sitUpperTiltDeg: 0,
        seatAnchorRatio: 0.96,
        bodyOffsetX: 0,
        bodyOffsetY: 0,
        bodyRotateDeg: 0,
        bodyScaleX: 1,
        bodyScaleY: 1,
      };

      // Position Snezhok wrapper at 60 FPS (pivot at bottom-center while running, center while tumbling!)
      const wrapper = actorWrapperRef.current;
      if (wrapper) {
        const isTumbling = phase === 'fly_off' || (phase === 'stumble_ride' && phaseElapsed >= STUMBLE_TRIP_MS);
        wrapper.style.transformOrigin = isTumbling ? '50% 55%' : '50% 96%';
        wrapper.style.transform = `translate3d(${(footX - sizePx * 0.5).toFixed(1)}px, ${(footY - sizePx * 0.96).toFixed(1)}px, 0) rotate(${rotateDeg.toFixed(1)}deg) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
        wrapper.style.opacity = opacity.toFixed(3);
      }

      // Update & render pixel-art sparks, speed dust, sweat, and dizzy stars
      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const sp = sparks[i];
        sp.ageMs += dtMs;
        if (sp.ageMs >= sp.lifeMs) {
          sparks.splice(i, 1);
          continue;
        }
        sp.x += sp.vx * dtSec;
        sp.y += sp.vy * dtSec;
        if (sp.kind === 'sweat') {
          sp.vy += 260 * dtSec;
        } else {
          sp.vx *= 0.94;
          sp.vy *= 0.94;
        }
      }

      if (fxCtx) {
        fxCtx.clearRect(0, 0, fxW, fxH);

        for (const sp of sparks) {
          const t = clamp01(sp.ageMs / sp.lifeMs);
          const a = (1 - t) * 0.92;
          if (a <= 0.02) continue;

          const sx = Math.round((sp.x + fxMargin) / px) * px;
          const sy = Math.round((sp.y + fxMargin) / px) * px;

          fxCtx.save();
          fxCtx.globalAlpha = a;

          if (sp.kind === 'star') {
            // Crisp 4-point pixel star
            fxCtx.fillStyle = '#20131C';
            fxCtx.fillRect(sx - px, sy - px * 2, px * 3, px * 5);
            fxCtx.fillRect(sx - px * 2, sy - px, px * 5, px * 3);
            fxCtx.fillStyle = sp.color;
            fxCtx.fillRect(sx, sy - px, px, px * 3);
            fxCtx.fillRect(sx - px, sy, px * 3, px);
            fxCtx.fillStyle = '#FFFFFF';
            fxCtx.fillRect(sx, sy, px, px);
          } else if (sp.kind === 'sweat') {
            fxCtx.fillStyle = '#20131C';
            fxCtx.fillRect(sx - px, sy - px, px * 3, px * 4);
            fxCtx.fillStyle = sp.color;
            fxCtx.fillRect(sx, sy, px, px * 2);
            fxCtx.fillStyle = '#E0F2FE';
            fxCtx.fillRect(sx, sy, px, px);
          } else {
            const s = Math.max(px, Math.round((sp.size * (1 + t * 0.45)) / px) * px);
            fxCtx.fillStyle = 'rgba(32, 19, 28, 0.55)';
            fxCtx.fillRect(sx - px, sy - px, s + px * 2, s + px * 2);
            fxCtx.fillStyle = sp.color;
            fxCtx.fillRect(sx, sy, s, s);
          }

          fxCtx.restore();
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', recalcLayout);
      window.cancelAnimationFrame(rafId);
      stopFlingAudio?.();
    };
  }, [isActive, triggerCount, spinTelemetryRef]);

  if (!isActive) return null;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      data-snezhok-wheel-runner="active"
      className="pointer-events-none absolute inset-0 z-[25] overflow-visible select-none"
    >
      {/* Oversized pixel-art FX canvas extending beyond the wheel rim for flying stars & boot dust */}
      <canvas
        ref={fxCanvasRef}
        className="pointer-events-none absolute"
        style={{
          left: '-65%',
          top: '-65%',
          width: '230%',
          height: '230%',
        }}
      />

      {/* Pixel-art Snezhok running inside the wheel -> stumbling -> flying off */}
      <div
        ref={actorWrapperRef}
        className="pointer-events-none absolute left-0 top-0 will-change-transform"
        style={{
          width: `${spriteSizePx}px`,
          height: `${spriteSizePx}px`,
          transformOrigin: '50% 96%',
        }}
      >
        <SnezhokMascotCanvas
          frameRef={frameRef}
          facingLeft={false}
          sizePx={spriteSizePx}
        />
      </div>
    </div>
  );
};
