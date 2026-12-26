import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  MASCOT_ANIMATION_FPS,
  getNewsMascotDisplaySizePx,
} from '../features/mascot/mascotTypes';
import type { MascotAnimFrame } from '../features/mascot/mascotAnimator';
import {
  SnezhokMascotCanvas,
  preloadMascotSprites,
} from '../features/mascot/SnezhokMascotCanvas';
import {
  playSnezhokDragTransitionSound,
  readWheelSoundMuted,
} from '../utils/wheelAudio';

export interface AuctionSnezhokDragTransitionProps {
  /** True while the Snezhok rope-drag launch animation is active. */
  active: boolean;
  /** Ref to the real AuctionWheelModal outer stage div dragged onto screen from the left. */
  modalStageRef: React.RefObject<HTMLDivElement | null>;
  /** Called when the full animation (including horizontal panting & fade-out) finishes. */
  onComplete: () => void;
}

const HEAVE_COUNT = 5;
const HEAVE_DURATION_MS = 540;
const PHASE_WALK_END_MS = HEAVE_COUNT * HEAVE_DURATION_MS; // 2700ms: Snezhok reaches right edge & stops
const PHASE_STRETCH_END_MS = 3240; // Modal stretches itself into remaining space & locks flush
const PHASE_FLOP_IMPACT_MS = 2980; // Snezhok lands horizontally on her back
const PHASE_COLLAPSE_SETTLE_MS = 3160; // Floor bounce settles into panting
const PHASE_FADE_START_MS = 5450;
const TOTAL_DURATION_MS = 5900;
const BREATH_CYCLE_MS = 560;

/**
 * Exact normalized rope exit coordinates on Snezhok's shoulder inside the 320x320 pull sprites
 * (measured directly from processed snezhok_pull_1.png and snezhok_pull_2.png).
 */
const SHOULDER_ANCHOR_PULL_1 = { rx: 0.382, ry: 0.412 } as const;
const SHOULDER_ANCHOR_PULL_2 = { rx: 0.382, ry: 0.406 } as const;

interface PixelDustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  ageMs: number;
  lifeMs: number;
  color: string;
}

interface PixelSweatParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ageMs: number;
  lifeMs: number;
}

interface PixelBreathCloud {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  ageMs: number;
  lifeMs: number;
}

interface PixelCreakSpark {
  x: number;
  y: number;
  ageMs: number;
  lifeMs: number;
  seed: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuad(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

/**
 * Stick-slip heave progress curve within a single tug cycle (0..1):
 * - 0.00..0.18: brace feet & pull rope dead-straight taut (window sticks)
 * - 0.18..0.82: heavy creaking pull rightward
 * - 0.82..1.00: momentary pause with tiny rope relaxation before next tug
 */
function sampleStickSlipCycle(u: number): { progress: number; tension: number; isPulling: boolean } {
  const c = clamp01(u);
  if (c < 0.18) {
    const p = c / 0.18;
    return {
      progress: 0.04 * p * p,
      tension: 0.52 + 0.48 * p,
      isPulling: false,
    };
  }
  if (c < 0.82) {
    const p = (c - 0.18) / 0.64;
    const smooth = easeInOutQuad(p);
    const stutter = Math.sin(p * Math.PI * 3) * 0.022 * (1 - p * 0.4);
    return {
      progress: 0.04 + 0.92 * clamp01(smooth + stutter),
      tension: 1.0,
      isPulling: true,
    };
  }
  const p = (c - 0.82) / 0.18;
  return {
    progress: 0.96 + 0.04 * easeOutCubic(p),
    tension: 1.0 - 0.46 * p,
    isPulling: false,
  };
}

/**
 * Draws a crisp, thin 16-bit pixel-art rope matching Snezhok & Eldoria's exact pixel grid and palette:
 * - Dark purplish-black pixel outline (#20131C) top & bottom
 * - Alternating braided warm brown core pixels (#683E22, #996436, #C99457)
 * - Pulls razor-straight when tension === 1, dips smoothly when slack.
 */
function drawPixelArtRope(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  sagPx: number,
  vibrationPx: number,
  pxSize: number,
  alpha: number
): void {
  if (alpha <= 0.01) return;
  const dist = Math.hypot(x1 - x0, y1 - y0);
  if (dist < pxSize * 1.5) return;

  const midX = (x0 + x1) * 0.5;
  const midY = (y0 + y1) * 0.5 + sagPx + vibrationPx;
  const steps = Math.max(4, Math.ceil(dist / pxSize));

  ctx.save();
  ctx.globalAlpha = alpha;

  const p = pxSize;
  const snap = (v: number) => Math.round(v / p) * p;

  // Pass 1: Crisp 1px dark purplish-black pixel outline (#20131C)
  ctx.fillStyle = '#20131C';
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const inv = 1 - t;
    const px = snap(inv * inv * x0 + 2 * inv * t * midX + t * t * x1);
    const py = snap(inv * inv * y0 + 2 * inv * t * midY + t * t * y1);
    ctx.fillRect(px, py - p, p, p);
    ctx.fillRect(px, py + p, p, p);
  }

  // Pass 2: Thin 1-block braided brown core matching Snezhok's shoulder rope
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const inv = 1 - t;
    const px = snap(inv * inv * x0 + 2 * inv * t * midX + t * t * x1);
    const py = snap(inv * inv * y0 + 2 * inv * t * midY + t * t * y1);

    const pattern = i % 4;
    if (pattern === 0) {
      ctx.fillStyle = '#C99457'; // golden sunlit twist
    } else if (pattern === 1 || pattern === 2) {
      ctx.fillStyle = '#8F5C30'; // warm Eldoria hemp midtone
    } else {
      ctx.fillStyle = '#59331B'; // deep braided shadow notch
    }
    ctx.fillRect(px, py, p, p);
  }

  ctx.restore();
}

/**
 * Draws a crisp 16-bit pixel-art Eldoria iron bracket & golden tow-ring bolted to the right edge
 * of the sliding auction window.
 */
function drawPixelModalTowRing(
  ctx: CanvasRenderingContext2D,
  edgeX: number,
  ringY: number,
  pxSize: number,
  alpha: number
): void {
  if (alpha <= 0.01) return;
  const p = pxSize;
  const sx = Math.round(edgeX / p) * p;
  const sy = Math.round(ringY / p) * p;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Cast drop shadow & gilded edge trim along the right border of the auction modal
  const edgeGrad = ctx.createLinearGradient(edgeX - 4, 0, edgeX + 20, 0);
  edgeGrad.addColorStop(0, 'rgba(212, 168, 83, 0.36)');
  edgeGrad.addColorStop(0.22, 'rgba(0, 0, 0, 0.62)');
  edgeGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(edgeX - 4, 0, 24, ctx.canvas.height);

  // Pixel iron plate bolted onto window edge
  ctx.fillStyle = '#20131C';
  ctx.fillRect(sx - 5 * p, sy - 5 * p, 6 * p, 11 * p);
  ctx.fillStyle = '#3B3647';
  ctx.fillRect(sx - 4 * p, sy - 4 * p, 4 * p, 9 * p);
  ctx.fillStyle = '#5B546B';
  ctx.fillRect(sx - 4 * p, sy - 4 * p, 1 * p, 9 * p);
  // Gold pixel rivets
  ctx.fillStyle = '#E6B95C';
  ctx.fillRect(sx - 3 * p, sy - 3 * p, p, p);
  ctx.fillRect(sx - 3 * p, sy + 3 * p, p, p);

  // Pixel brass tow-ring loop
  ctx.fillStyle = '#20131C';
  ctx.fillRect(sx + 1 * p, sy - 3 * p, 4 * p, 7 * p);
  ctx.fillStyle = '#C99438';
  ctx.fillRect(sx + 1 * p, sy - 2 * p, 3 * p, 5 * p);
  ctx.fillStyle = '#F3D27A';
  ctx.fillRect(sx + 1 * p, sy - 2 * p, 2 * p, p);
  // Hollow center of ring
  ctx.fillStyle = '#20131C';
  ctx.fillRect(sx + 2 * p, sy - 1 * p, p, 3 * p);

  // Tied brown pixel rope knot around right side of ring
  ctx.fillStyle = '#20131C';
  ctx.fillRect(sx + 4 * p, sy - 2 * p, 3 * p, 5 * p);
  ctx.fillStyle = '#996436';
  ctx.fillRect(sx + 4 * p, sy - 1 * p, 2 * p, 3 * p);
  ctx.fillStyle = '#C99457';
  ctx.fillRect(sx + 4 * p, sy - 1 * p, p, p);

  ctx.restore();
}

/**
 * Full-screen auction launch animation:
 * Snezhok (at her exact News-page display size: 184px desktop / 138px mobile) marches in from
 * the left edge holding a thin 16-bit pixel-art rope over her shoulder with both hands, pulling
 * the real live AuctionWheelModal across the screen with creaks & floor dust.
 * Once Snezhok reaches the right edge of the viewport, she stops, releases the rope, and collapses
 * flat horizontally onto her back catching her breath, while the auction modal frame smoothly
 * stretches itself across the remaining gap to fill the screen.
 */
export const AuctionSnezhokDragTransition: React.FC<AuctionSnezhokDragTransitionProps> = ({
  active,
  modalStageRef,
  onComplete,
}) => {
  const backCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frontCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const actorWrapperRef = useRef<HTMLDivElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [isDraggingBlocking, setIsDraggingBlocking] = useState(true);
  const [spriteSizePx, setSpriteSizePx] = useState(() =>
    typeof window !== 'undefined' ? getNewsMascotDisplaySizePx(window.innerWidth >= 768) : 184
  );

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
    preloadMascotSprites();
  }, []);

  // Synchronously push the newly opened AuctionWheelModal off-screen left BEFORE first paint
  useLayoutEffect(() => {
    if (!active) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      if (modalStageRef.current) {
        modalStageRef.current.style.transform = '';
        modalStageRef.current.style.transformOrigin = '';
        modalStageRef.current.style.boxShadow = '';
      }
      return;
    }

    const stage = modalStageRef.current;
    if (stage) {
      stage.style.transformOrigin = '0% 50%';
      stage.style.transform = 'translate3d(-125vw, 0, 0)';
      stage.style.willChange = 'transform';
    }
  }, [active, modalStageRef]);

  useEffect(() => {
    if (!active) return;

    preloadMascotSprites();
    setIsDraggingBlocking(true);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      const stage = modalStageRef.current;
      if (stage) {
        stage.style.transform = '';
        stage.style.transformOrigin = '';
        stage.style.willChange = '';
        stage.style.boxShadow = '';
      }
      const timer = window.setTimeout(() => {
        onCompleteRef.current();
      }, 120);
      return () => window.clearTimeout(timer);
    }

    let vw = window.innerWidth;
    let vh = window.innerHeight;
    let isDesktop = vw >= 768;
    let sizePx = getNewsMascotDisplaySizePx(isDesktop);
    let pxSize = isDesktop ? 2.5 : 2;
    let floorY = 0;
    let ropeLen = 0;
    let startSnezhokX = 0;
    let stopSnezhokX = 0;
    let lyingCenterX = 0;
    let modalStopRightEdge = 0;
    let remainingGapPx = 0;

    const backCanvas = backCanvasRef.current;
    const frontCanvas = frontCanvasRef.current;
    const backCtx = backCanvas?.getContext('2d') ?? null;
    const frontCtx = frontCanvas?.getContext('2d') ?? null;

    const recalcLayout = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      isDesktop = vw >= 768;
      sizePx = getNewsMascotDisplaySizePx(isDesktop);
      pxSize = isDesktop ? 2.5 : 2;
      setSpriteSizePx(sizePx);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (backCanvas && backCtx) {
        backCanvas.width = Math.round(vw * dpr);
        backCanvas.height = Math.round(vh * dpr);
        backCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        backCtx.imageSmoothingEnabled = false;
      }
      if (frontCanvas && frontCtx) {
        frontCanvas.width = Math.round(vw * dpr);
        frontCanvas.height = Math.round(vh * dpr);
        frontCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        frontCtx.imageSmoothingEnabled = false;
      }

      // Geometry
      floorY = Math.round(vh * (isDesktop ? 0.77 : 0.8));
      // Taut horizontal rope distance from auction window right edge to Snezhok's shoulder
      ropeLen = isDesktop ? 124 : 74;
      startSnezhokX = -sizePx * 0.42;
      // Snezhok stops when she reaches the right side of the screen (leaving the auction frame ~160–220px short so it stretches itself into place!)
      stopSnezhokX = vw - sizePx * (isDesktop ? 0.58 : 0.54);
      // Horizontal resting center for snezhok_pant_lying so her full horizontal body stays 100% inside the right edge
      lyingCenterX = Math.min(stopSnezhokX - sizePx * 0.08, vw - sizePx * 0.54);

      // Exact modal right edge when Snezhok reaches the right edge and stops pulling (accounting for her 9deg lean)
      const endLeanRad = (9 * Math.PI) / 180;
      const endLx = (SHOULDER_ANCHOR_PULL_1.rx - 0.5) * sizePx;
      const endLy = (SHOULDER_ANCHOR_PULL_1.ry - 1.0) * sizePx;
      const endShoulderOffsetX = endLx * Math.cos(endLeanRad) - endLy * Math.sin(endLeanRad);
      modalStopRightEdge = Math.min(
        vw - (isDesktop ? 90 : 54),
        stopSnezhokX + endShoulderOffsetX - ropeLen
      );
      remainingGapPx = Math.max(0, vw - modalStopRightEdge);
    };

    recalcLayout();
    window.addEventListener('resize', recalcLayout, { passive: true });

    // Synchronized Web Audio creaks, stretch whoosh, flop, and panting
    const stopAudio = playSnezhokDragTransitionSound(readWheelSoundMuted());

    // Pixel particle pools
    const dustParticles: PixelDustParticle[] = [];
    const sweatParticles: PixelSweatParticle[] = [];
    const breathClouds: PixelBreathCloud[] = [];
    const creakSparks: PixelCreakSpark[] = [];

    let lastDustSpawnMs = -100;
    let lastSweatSpawnMs = -100;
    let lastCreakSpawnMs = -200;
    let flopDustSpawned = false;
    let modalStretchFinished = false;
    let lastBreathCycleEmitted = -1;
    let stridePhase = 0;

    const startTime = performance.now();
    let prevTime = startTime;
    let rafId = 0;

    const spawnDust = (
      x: number,
      y: number,
      vxBase: number,
      vyBase: number,
      count: number,
      color = '#CFC3AE'
    ) => {
      for (let i = 0; i < count; i += 1) {
        dustParticles.push({
          x: x + (Math.random() - 0.5) * 14,
          y: y + (Math.random() - 0.5) * 8,
          vx: vxBase + (Math.random() - 0.5) * 38,
          vy: vyBase - Math.random() * 28,
          size: pxSize * (2 + Math.floor(Math.random() * 2)),
          alpha: 0.72 + Math.random() * 0.2,
          ageMs: 0,
          lifeMs: 380 + Math.random() * 300,
          color,
        });
      }
    };

    const spawnSweat = (x: number, y: number) => {
      sweatParticles.push({
        x,
        y,
        vx: 24 + Math.random() * 40,
        vy: -(52 + Math.random() * 44),
        ageMs: 0,
        lifeMs: 480 + Math.random() * 180,
      });
    };

    const spawnBreathPuff = (x: number, y: number) => {
      for (let i = 0; i < 3; i += 1) {
        breathClouds.push({
          x: x + (Math.random() - 0.5) * 8,
          y: y - i * 4,
          vx: (Math.random() - 0.5) * 16,
          vy: -(28 + Math.random() * 18 + i * 7),
          size: pxSize * (2.5 + i * 0.8),
          ageMs: i * 48,
          lifeMs: 640 + Math.random() * 200,
        });
      }
    };

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const dtMs = Math.min(48, Math.max(1, now - prevTime));
      const dtSec = dtMs / 1000;
      prevTime = now;

      let snezhokX = stopSnezhokX;
      let snezhokY = floorY;
      let rotateDeg = 0;
      let scaleX = 1;
      let scaleY = 1;
      let actorOpacity = 1;

      let modalRightEdge = vw;
      let modalWobbleY = 0;
      let modalTiltDeg = 0;
      let modalStretchScaleX = 1;
      let ropeTension = 1;
      let ropeVisibleAlpha = 1;
      let towRingAlpha = 1;
      let slackDropPx = 0;
      let isPanting = false;
      let breathInhaleAmount = 0;

      const frameIndex = Math.floor((elapsed * MASCOT_ANIMATION_FPS) / 1000);
      let activePose: MascotAnimFrame['pose'] = 'pull_1';

      if (elapsed < PHASE_WALK_END_MS) {
        // PHASE 1: Snezhok walks from left edge to right edge pulling the auction modal in 5 creaking heaves
        const cycleIdx = Math.min(HEAVE_COUNT - 1, Math.floor(elapsed / HEAVE_DURATION_MS));
        const cycleU = (elapsed - cycleIdx * HEAVE_DURATION_MS) / HEAVE_DURATION_MS;
        const { progress: cycleProg, tension, isPulling } = sampleStickSlipCycle(cycleU);
        const overallWalk = (cycleIdx + cycleProg) / HEAVE_COUNT;

        snezhokX = startSnezhokX + (stopSnezhokX - startSnezhokX) * overallWalk;
        ropeTension = tension;

        // Alternate between our two dedicated two-hand rope-pulling pixel sprites
        stridePhase += dtSec * (isPulling ? 5.6 : 1.8);
        activePose = Math.floor(stridePhase) % 2 === 0 ? 'pull_1' : 'pull_2';

        // Heavy forward leaning effort matching the reference pose
        rotateDeg = isPulling
          ? 10 + Math.sin(cycleU * Math.PI * 2) * 2.5
          : 5 + cycleU * 4;
        snezhokY = floorY + (isPulling ? Math.abs(Math.sin(stridePhase * Math.PI)) * -4 : 0);
        scaleX = isPulling ? 1.03 : 1.0;
        scaleY = isPulling ? 0.97 : 1.0;

        // Compute exact rotated shoulder X so the rope stays constant taut length to the window
        const anchor = activePose === 'pull_1' ? SHOULDER_ANCHOR_PULL_1 : SHOULDER_ANCHOR_PULL_2;
        const rad = (rotateDeg * Math.PI) / 180;
        const lx = (anchor.rx - 0.5) * sizePx * scaleX;
        const ly = (anchor.ry - 1.0) * sizePx * scaleY;
        const currentShoulderX = snezhokX + lx * Math.cos(rad) - ly * Math.sin(rad);

        // When pulling, rope is stretched slightly extra taut; between tugs window pauses momentarily
        const ropeStretchPx = isPulling ? 5 : 0;
        modalRightEdge = Math.min(modalStopRightEdge, currentShoulderX - ropeLen - ropeStretchPx);

        // Creaky window micro-wobble during each active pull
        if (isPulling) {
          modalWobbleY = Math.sin(elapsed * 0.05) * 2.2;
          modalTiltDeg = Math.sin(elapsed * 0.036) * 0.36;

          if (elapsed - lastDustSpawnMs > 76) {
            lastDustSpawnMs = elapsed;
            spawnDust(snezhokX - sizePx * 0.14, floorY - 3, -34, -14, 1);
            if (modalRightEdge > 12) {
              spawnDust(modalRightEdge - 5, vh - 14, -22, -26, 2, '#D4A853');
            }
          }

          if (elapsed - lastSweatSpawnMs > 300 && snezhokX > 24) {
            lastSweatSpawnMs = elapsed;
            spawnSweat(snezhokX + sizePx * 0.1, floorY - sizePx * 0.72);
          }

          if (elapsed - lastCreakSpawnMs > 420 && modalRightEdge > 36) {
            lastCreakSpawnMs = elapsed;
            creakSparks.push({
              x: modalRightEdge - 2,
              y: floorY - sizePx * 0.56 + (Math.random() - 0.5) * 60,
              ageMs: 0,
              lifeMs: 400,
              seed: Math.random() * 100,
            });
          }
        }
      } else {
        // PHASE 2 & 3: Snezhok stops at the right edge & collapses horizontally onto her back,
        // while the auction modal frame stretches itself across the remaining gap!
        const postElapsed = elapsed - PHASE_WALK_END_MS;

        // --- A. Auction Modal Self-Stretch across the remaining gap (2700ms -> 3240ms) ---
        if (elapsed < PHASE_STRETCH_END_MS) {
          const stretchP = clamp01(postElapsed / (PHASE_STRETCH_END_MS - PHASE_WALK_END_MS));
          const eased = easeOutCubic(stretchP);
          // Right edge glides smoothly across remainingGapPx to vw while subtly stretching horizontally
          modalRightEdge = modalStopRightEdge + remainingGapPx * eased;
          // Gentle elastic stretch bloom that settles cleanly back to 1.0
          modalStretchScaleX = 1 + Math.sin(stretchP * Math.PI) * 0.024 * (1 - stretchP * 0.25);
          towRingAlpha = Math.max(0, 1 - stretchP * 2.6);
        } else {
          modalRightEdge = vw;
          modalStretchScaleX = 1;
          towRingAlpha = 0;
          if (!modalStretchFinished) {
            modalStretchFinished = true;
            setIsDraggingBlocking(false);
            if (modalStageRef.current) {
              modalStageRef.current.style.transform = '';
              modalStageRef.current.style.transformOrigin = '';
              modalStageRef.current.style.willChange = '';
              modalStageRef.current.style.boxShadow = '';
            }
          }
        }

        // Rope goes completely slack immediately as Snezhok lets go and fades out cleanly
        ropeTension = 0;
        ropeVisibleAlpha = Math.max(0, 1 - postElapsed / 380);
        slackDropPx = easeOutCubic(clamp01(postElapsed / 340)) * sizePx * 0.55;

        // --- B. Snezhok Collapse -> Horizontal Lying & Panting ---
        if (elapsed < PHASE_FLOP_IMPACT_MS) {
          // Tipping backward off her feet right after releasing the rope (2700..2980ms)
          const fallP = clamp01(postElapsed / (PHASE_FLOP_IMPACT_MS - PHASE_WALK_END_MS));
          const accel = Math.pow(fallP, 1.9);
          activePose = 'fall_panic';
          snezhokX = stopSnezhokX + (lyingCenterX - stopSnezhokX) * fallP;
          snezhokY = floorY - Math.sin(fallP * Math.PI) * 14;
          rotateDeg = 8 - 84 * accel;
          scaleX = 1 + accel * 0.04;
          scaleY = 1 - accel * 0.04;
        } else if (elapsed < PHASE_COLLAPSE_SETTLE_MS) {
          // Impact into dedicated horizontal lying pixel sprite with soft floor squash-bounce (2980..3160ms)
          if (!flopDustSpawned) {
            flopDustSpawned = true;
            spawnDust(lyingCenterX - sizePx * 0.28, floorY + 2, -26, -22, 6);
            spawnDust(lyingCenterX + sizePx * 0.22, floorY + 2, 22, -20, 4);
          }
          const settleP = clamp01(
            (elapsed - PHASE_FLOP_IMPACT_MS) / (PHASE_COLLAPSE_SETTLE_MS - PHASE_FLOP_IMPACT_MS)
          );
          const bounce = Math.sin(settleP * Math.PI) * (1 - settleP * 0.3);
          activePose = 'pant_lying';
          snezhokX = lyingCenterX;
          snezhokY = floorY - bounce * 5;
          rotateDeg = 0;
          scaleX = 1 + bounce * 0.07;
          scaleY = 1 - bounce * 0.09;
        } else {
          // Lying completely flat horizontally catching her breath (3160..5900ms)
          isPanting = true;
          activePose = 'pant_lying';
          snezhokX = lyingCenterX;
          snezhokY = floorY;
          rotateDeg = 0;

          const pantElapsed = elapsed - PHASE_COLLAPSE_SETTLE_MS;
          const cycleIdx = Math.floor(pantElapsed / BREATH_CYCLE_MS);
          const cycleU = (pantElapsed % BREATH_CYCLE_MS) / BREATH_CYCLE_MS;

          if (cycleU < 0.38) {
            breathInhaleAmount = Math.sin((cycleU / 0.38) * Math.PI * 0.5);
          } else {
            breathInhaleAmount = Math.cos(((cycleU - 0.38) / 0.62) * Math.PI * 0.5);
          }

          // Emit rising pixel-art white breath puffs straight up from her open mouth on each exhale
          if (cycleU >= 0.4 && cycleIdx !== lastBreathCycleEmitted && elapsed < PHASE_FADE_START_MS) {
            lastBreathCycleEmitted = cycleIdx;
            const mouthX = lyingCenterX - sizePx * 0.24;
            const mouthY = floorY - sizePx * 0.32;
            spawnBreathPuff(mouthX, mouthY);
          }

          // Visible horizontal chest heave while back stays planted on the floor
          scaleY = 1 + breathInhaleAmount * 0.085;
          scaleX = 1 - breathInhaleAmount * 0.025;

          if (elapsed >= PHASE_FADE_START_MS) {
            const fadeP = clamp01(
              (elapsed - PHASE_FADE_START_MS) / (TOTAL_DURATION_MS - PHASE_FADE_START_MS)
            );
            actorOpacity = 1 - easeOutCubic(fadeP);
          }
        }
      }

      // Apply live GPU transform to the REAL AuctionWheelModal while dragging & self-stretching
      const stage = modalStageRef.current;
      if (stage && !modalStretchFinished) {
        const modalOffsetX = Math.min(0, modalRightEdge - vw);
        stage.style.transformOrigin = '0% 50%';
        stage.style.transform = `translate3d(${modalOffsetX.toFixed(1)}px, ${modalWobbleY.toFixed(1)}px, 0) scaleX(${modalStretchScaleX.toFixed(4)}) rotate(${modalTiltDeg.toFixed(3)}deg)`;
        stage.style.boxShadow =
          modalOffsetX < -2 ? '16px 0 38px rgba(0, 0, 0, 0.76)' : 'none';
      }

      // Update Snezhok's 24 FPS canvas sprite frame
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

      // Position Snezhok wrapper at 60 FPS anchored at bottom-center (feet / back on floor)
      const wrapper = actorWrapperRef.current;
      if (wrapper) {
        wrapper.style.transform = `translate3d(${(snezhokX - sizePx * 0.5).toFixed(1)}px, ${(snezhokY - sizePx).toFixed(1)}px, 0) rotate(${rotateDeg.toFixed(2)}deg) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
        wrapper.style.opacity = actorOpacity.toFixed(3);
      }

      // Compute exact world shoulder rope attachment pixel on Snezhok's sprite
      const anchor = activePose === 'pull_2' ? SHOULDER_ANCHOR_PULL_2 : SHOULDER_ANCHOR_PULL_1;
      const rad = (rotateDeg * Math.PI) / 180;
      const lx = (anchor.rx - 0.5) * sizePx * scaleX;
      const ly = (anchor.ry - 1.0) * sizePx * scaleY;
      const shoulderWorldX = snezhokX + lx * Math.cos(rad) - ly * Math.sin(rad);
      const shoulderWorldY = snezhokY + lx * Math.sin(rad) + ly * Math.cos(rad);

      // Update pixel particle pools
      for (let i = dustParticles.length - 1; i >= 0; i -= 1) {
        const d = dustParticles[i];
        d.ageMs += dtMs;
        if (d.ageMs >= d.lifeMs) {
          dustParticles.splice(i, 1);
          continue;
        }
        d.x += d.vx * dtSec;
        d.y += d.vy * dtSec;
        d.vx *= 0.93;
        d.vy *= 0.93;
      }

      for (let i = sweatParticles.length - 1; i >= 0; i -= 1) {
        const s = sweatParticles[i];
        s.ageMs += dtMs;
        if (s.ageMs >= s.lifeMs) {
          sweatParticles.splice(i, 1);
          continue;
        }
        s.x += s.vx * dtSec;
        s.y += s.vy * dtSec;
        s.vy += 260 * dtSec;
      }

      for (let i = breathClouds.length - 1; i >= 0; i -= 1) {
        const b = breathClouds[i];
        b.ageMs += dtMs;
        if (b.ageMs >= b.lifeMs) {
          breathClouds.splice(i, 1);
          continue;
        }
        if (b.ageMs > 0) {
          b.x += b.vx * dtSec;
          b.y += b.vy * dtSec;
          b.vy *= 0.97;
        }
      }

      for (let i = creakSparks.length - 1; i >= 0; i -= 1) {
        const c = creakSparks[i];
        c.ageMs += dtMs;
        if (c.ageMs >= c.lifeMs) {
          creakSparks.splice(i, 1);
        }
      }

      // --- BACK CANVAS (behind Snezhok): floor shadow, pixel tow-ring, thin taut pixel rope, floor dust ---
      if (backCtx) {
        backCtx.clearRect(0, 0, vw, vh);

        // Contact shadow under Snezhok
        backCtx.save();
        backCtx.globalAlpha = actorOpacity * 0.44;
        backCtx.fillStyle = '#07060A';
        backCtx.beginPath();
        if (elapsed >= PHASE_FLOP_IMPACT_MS) {
          backCtx.ellipse(lyingCenterX, floorY - 2, sizePx * 0.46, 8, 0, 0, Math.PI * 2);
        } else {
          backCtx.ellipse(snezhokX, floorY + 2, sizePx * 0.24, 7, 0, 0, Math.PI * 2);
        }
        backCtx.fill();
        backCtx.restore();

        // Keep tow-ring horizontally aligned with Snezhok's shoulder so the taut rope pulls dead-straight horizontally!
        const ringY = floorY - sizePx * (1 - SHOULDER_ANCHOR_PULL_1.ry) + 3 + modalWobbleY;

        if (towRingAlpha > 0.01 && modalRightEdge > -20) {
          drawPixelModalTowRing(backCtx, modalRightEdge, ringY, pxSize, towRingAlpha);
        }

        // Thin pixel-art rope running taut from the modal's brass ring straight to Snezhok's shoulder
        if (ropeVisibleAlpha > 0.01 && modalRightEdge < shoulderWorldX + 12) {
          const ropeStartX = modalRightEdge + 5 * pxSize;
          const ropeStartY = ringY;
          const ropeEndX = shoulderWorldX + 2;
          const ropeEndY = shoulderWorldY + slackDropPx;
          // Dead straight (0px sag) when pulled taut, slight catenary sag between tugs, drops loose on release
          const sagPx = (1 - ropeTension) * 16 + slackDropPx * 0.55;
          const vibPx = ropeTension >= 0.96 ? Math.sin(elapsed * 0.14) * 1.1 : 0;

          drawPixelArtRope(
            backCtx,
            ropeStartX,
            ropeStartY,
            ropeEndX,
            ropeEndY,
            sagPx,
            vibPx,
            pxSize,
            ropeVisibleAlpha
          );
        }

        // Crisp square pixel-art dust puffs
        for (const d of dustParticles) {
          const t = clamp01(d.ageMs / d.lifeMs);
          const a = d.alpha * (1 - t) * actorOpacity;
          if (a <= 0.02) continue;
          const s = Math.round((d.size * (1 + t * 0.6)) / pxSize) * pxSize;
          const dx = Math.round(d.x / pxSize) * pxSize;
          const dy = Math.round(d.y / pxSize) * pxSize;
          backCtx.save();
          backCtx.globalAlpha = a;
          backCtx.fillStyle = '#20131C';
          backCtx.fillRect(dx - pxSize, dy - pxSize, s + pxSize * 2, s + pxSize * 2);
          backCtx.fillStyle = d.color;
          backCtx.fillRect(dx, dy, s, s);
          backCtx.restore();
        }
      }

      // --- FRONT CANVAS (above Snezhok): pixel creak marks, pixel sweat drops, pixel breath clouds ---
      if (frontCtx) {
        frontCtx.clearRect(0, 0, vw, vh);
        const p = pxSize;

        // Crisp stepped pixel-art creak lines near scraping modal edge
        for (const c of creakSparks) {
          const t = clamp01(c.ageMs / c.lifeMs);
          const a = Math.sin(t * Math.PI) * 0.88;
          frontCtx.save();
          frontCtx.globalAlpha = a;
          for (let k = 0; k < 2; k += 1) {
            const oy = (k === 0 ? -14 : 14) + Math.sin(c.seed + k) * 6;
            const bx = Math.round((c.x + 8 + t * 14) / p) * p;
            const by = Math.round((c.y + oy) / p) * p;
            const pts: ReadonlyArray<[number, number]> = [
              [0, 0],
              [1, -1],
              [2, -2],
              [3, -1],
              [4, 0],
              [5, -1],
              [6, -2],
            ];
            frontCtx.fillStyle = '#20131C';
            for (const [gx, gy] of pts) {
              frontCtx.fillRect(bx + gx * p - p * 0.5, by + gy * p - p * 0.5, p * 2, p * 2);
            }
            frontCtx.fillStyle = '#F5D07A';
            for (const [gx, gy] of pts) {
              frontCtx.fillRect(bx + gx * p, by + gy * p, p, p);
            }
          }
          frontCtx.restore();
        }

        // Pixel-art effort sweat drops
        for (const s of sweatParticles) {
          const t = clamp01(s.ageMs / s.lifeMs);
          const a = (1 - t) * 0.92;
          const sx = Math.round(s.x / p) * p;
          const sy = Math.round(s.y / p) * p;
          frontCtx.save();
          frontCtx.globalAlpha = a;
          frontCtx.fillStyle = '#20131C';
          frontCtx.fillRect(sx - p, sy - p, p * 3, p * 4);
          frontCtx.fillStyle = '#7DD3FC';
          frontCtx.fillRect(sx, sy, p, p * 2);
          frontCtx.fillStyle = '#E0F2FE';
          frontCtx.fillRect(sx, sy, p, p);
          frontCtx.restore();
        }

        // Pixel-art forehead sweat drop while lying horizontally panting
        if (isPanting && actorOpacity > 0.05) {
          const dropX = Math.round((lyingCenterX - sizePx * 0.34) / p) * p;
          const dropY = Math.round((floorY - sizePx * 0.42 - breathInhaleAmount * 3) / p) * p;
          frontCtx.save();
          frontCtx.globalAlpha = actorOpacity * 0.92;
          frontCtx.fillStyle = '#20131C';
          frontCtx.fillRect(dropX, dropY - p, p * 2, p);
          frontCtx.fillRect(dropX - p, dropY, p * 4, p * 3);
          frontCtx.fillRect(dropX, dropY + p * 3, p * 2, p);
          frontCtx.fillStyle = '#38BDF8';
          frontCtx.fillRect(dropX, dropY, p * 2, p * 3);
          frontCtx.fillStyle = '#E0F2FE';
          frontCtx.fillRect(dropX, dropY, p, p);
          frontCtx.restore();
        }

        // Rising crisp pixel-art white breath clouds while panting horizontally
        for (const b of breathClouds) {
          if (b.ageMs < 0) continue;
          const t = clamp01(b.ageMs / b.lifeMs);
          const a = Math.sin(t * Math.PI) * 0.78 * actorOpacity;
          if (a <= 0.02) continue;
          const bx = Math.round(b.x / p) * p;
          const by = Math.round(b.y / p) * p;
          const s = Math.max(p * 2, Math.round((b.size * (0.7 + easeOutCubic(t) * 0.7)) / p) * p);
          frontCtx.save();
          frontCtx.globalAlpha = a;
          // Soft dark outline + white fluffy pixel cloud block
          frontCtx.fillStyle = 'rgba(32, 19, 28, 0.55)';
          frontCtx.fillRect(bx - p, by, s + p * 2, s);
          frontCtx.fillRect(bx, by - p, s, s + p * 2);
          frontCtx.fillStyle = '#F8FAFC';
          frontCtx.fillRect(bx, by, s, s);
          frontCtx.fillRect(bx + p, by - p * 0.5, s - p, s * 0.6);
          frontCtx.restore();
        }
      }

      if (elapsed < TOTAL_DURATION_MS) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        onCompleteRef.current();
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('resize', recalcLayout);
      window.cancelAnimationFrame(rafId);
      stopAudio();
      const stage = modalStageRef.current;
      if (stage) {
        stage.style.transform = '';
        stage.style.transformOrigin = '';
        stage.style.willChange = '';
        stage.style.boxShadow = '';
      }
    };
  }, [active, modalStageRef]);

  if (!active) return null;

  return (
    <div
      data-snezhok-drag-overlay="true"
      className={`fixed inset-0 z-[55] overflow-hidden select-none ${
        isDraggingBlocking ? 'pointer-events-auto cursor-wait' : 'pointer-events-none'
      }`}
      aria-hidden="true"
    >
      {/* Back FX Canvas: thin pixel-art rope, pixel iron/gold tow-ring, contact shadow, pixel dust */}
      <canvas
        ref={backCanvasRef}
        className="absolute inset-0 w-full h-full z-10 pointer-events-none"
      />

      {/* Snezhok Mascot Sprite (News-page size: 184px desktop / 138px mobile) */}
      <div
        ref={actorWrapperRef}
        className="absolute left-0 top-0 z-20 will-change-transform pointer-events-none"
        style={{
          width: `${spriteSizePx}px`,
          height: `${spriteSizePx}px`,
          transformOrigin: '50% 100%',
        }}
      >
        <SnezhokMascotCanvas
          frameRef={frameRef}
          facingLeft={false}
          sizePx={spriteSizePx}
        />
      </div>

      {/* Front FX Canvas: pixel creak lines, sweat drops, rising panting breath puffs */}
      <canvas
        ref={frontCanvasRef}
        className="absolute inset-0 w-full h-full z-30 pointer-events-none"
      />
    </div>
  );
};
