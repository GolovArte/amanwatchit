import { useEffect, useRef } from 'react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { playGlassShatterTransitionSound, readWheelSoundMuted } from '../utils/wheelAudio';

export interface ShatterOrigin {
  x: number;
  y: number;
}

interface AuctionShatterTransitionProps {
  origin: ShatterOrigin | null;
  onRevealModal: () => void;
  onComplete: () => void;
}

interface Vec2 {
  x: number;
  y: number;
}

interface CrackSegment {
  points: Vec2[];
  startDistNorm: number;
  endDistNorm: number;
  thickness: number;
  isPrimary: boolean;
}

interface GlassShard {
  /** Local polygon vertices relative to centroid */
  localVerts: Vec2[];
  cx: number;
  cy: number;
  distNorm: number;
  breakDelayMs: number;
  /** 3D inward kinematics (positive Z plunges deeper into the page) */
  vz0: number;
  az: number;
  vx: number;
  vy: number;
  wx: number;
  wy: number;
  wz: number;
  tintShade: number;
  specularBias: number;
}

interface MicroSplinter {
  x: number;
  y: number;
  size: number;
  angle: number;
  spin: number;
  vx: number;
  vy: number;
  vz: number;
  az: number;
  delayMs: number;
  isGold: boolean;
}

const CRACK_END_MS = 580;
const GLOW_END_MS = 1150;
const REVEAL_MODAL_MS = 1520;
const TOTAL_DURATION_MS = 2350;
const REDUCED_MOTION_REVEAL_MS = 140;
const REDUCED_MOTION_TOTAL_MS = 320;
const FOCAL_LENGTH = 700;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function easeOutCubic(t: number): number {
  const u = clamp(t, 0, 1);
  return 1 - (1 - u) * (1 - u) * (1 - u);
}

function easeInOutQuad(t: number): number {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
}

/** Deterministic-ish fast PRNG so fracture geometry stays crisp and balanced */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Subdivides a straight fracture line into a jagged realistic glass crack polyline */
function buildJaggedEdge(a: Vec2, b: Vec2, steps: number, jitterAmp: number, rng: () => number): Vec2[] {
  const pts: Vec2[] = [a];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  for (let s = 1; s < steps; s += 1) {
    const t = s / steps;
    const envelope = Math.sin(t * Math.PI);
    const offset = (rng() - 0.5) * 2 * jitterAmp * envelope;
    pts.push({
      x: a.x + dx * t + nx * offset,
      y: a.y + dy * t + ny * offset,
    });
  }
  pts.push(b);
  return pts;
}

function buildFractureGeometry(
  width: number,
  height: number,
  originX: number,
  originY: number
): {
  cracks: CrackSegment[];
  shards: GlassShard[];
  splinters: MicroSplinter[];
  maxDist: number;
} {
  const rng = createRng(Math.floor(originX * 73 + originY * 137 + Date.now() % 9973));
  const corners: Vec2[] = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  const maxDist = Math.max(...corners.map((c) => Math.hypot(c.x - originX, c.y - originY)), 400);

  const numRays = 15;
  const ringFractions = [0.09, 0.22, 0.42, 0.72, 1.32];
  const rayAngles: number[] = [];
  const baseStep = (Math.PI * 2) / numRays;
  const angleOffset = rng() * Math.PI * 2;

  for (let i = 0; i < numRays; i += 1) {
    rayAngles.push(angleOffset + i * baseStep + (rng() - 0.5) * baseStep * 0.34);
  }

  // Grid of ring vertices: ringPoints[rayIndex][ringIndex]
  const ringPoints: Vec2[][] = [];
  for (let i = 0; i < numRays; i += 1) {
    const rayPts: Vec2[] = [];
    let currentAngle = rayAngles[i];
    for (let r = 0; r < ringFractions.length; r += 1) {
      currentAngle += (rng() - 0.5) * 0.13;
      const radialJitter = r === ringFractions.length - 1 ? 1.05 : 0.86 + rng() * 0.28;
      const dist = maxDist * ringFractions[r] * radialJitter;
      rayPts.push({
        x: originX + Math.cos(currentAngle) * dist,
        y: originY + Math.sin(currentAngle) * dist,
      });
    }
    ringPoints.push(rayPts);
  }

  const cracks: CrackSegment[] = [];
  const originPt: Vec2 = { x: originX, y: originY };

  // 1. Primary radial cracks radiating from impact point
  for (let i = 0; i < numRays; i += 1) {
    let prevPt = originPt;
    let prevDistNorm = 0;
    for (let r = 0; r < ringFractions.length; r += 1) {
      const nextPt = ringPoints[i][r];
      const nextDistNorm = clamp(Math.hypot(nextPt.x - originX, nextPt.y - originY) / maxDist, 0, 1.25);
      const jitter = r === 0 ? 4 : 7 + r * 3;
      cracks.push({
        points: buildJaggedEdge(prevPt, nextPt, r === 0 ? 2 : 3, jitter, rng),
        startDistNorm: prevDistNorm,
        endDistNorm: nextDistNorm,
        thickness: Math.max(1.2, 2.7 - r * 0.3),
        isPrimary: true,
      });
      prevPt = nextPt;
      prevDistNorm = nextDistNorm;
    }
  }

  // 2. Concentric cross-cracks linking rays into polygonal panes
  for (let r = 0; r < ringFractions.length - 1; r += 1) {
    for (let i = 0; i < numRays; i += 1) {
      const nextI = (i + 1) % numRays;
      const p1 = ringPoints[i][r];
      const p2 = ringPoints[nextI][r];
      const d1 = Math.hypot(p1.x - originX, p1.y - originY) / maxDist;
      const d2 = Math.hypot(p2.x - originX, p2.y - originY) / maxDist;
      const avgDist = (d1 + d2) * 0.5;

      cracks.push({
        points: buildJaggedEdge(p1, p2, 3, 5 + r * 2.5, rng),
        startDistNorm: clamp(avgDist * 0.88, 0.05, 1.0),
        endDistNorm: clamp(avgDist * 1.08 + 0.06, 0.12, 1.15),
        thickness: Math.max(1.0, 2.0 - r * 0.22),
        isPrimary: false,
      });
    }
  }

  // 3. Extra micro-hairline spurs near the epicenter for realistic impact web
  for (let s = 0; s < 12; s += 1) {
    const angle = rng() * Math.PI * 2;
    const len = maxDist * (0.06 + rng() * 0.16);
    const endPt: Vec2 = {
      x: originX + Math.cos(angle) * len,
      y: originY + Math.sin(angle) * len,
    };
    cracks.push({
      points: buildJaggedEdge(originPt, endPt, 3, 4.5, rng),
      startDistNorm: 0.02,
      endDistNorm: clamp(len / maxDist, 0.08, 0.35),
      thickness: 1.15,
      isPrimary: false,
    });
  }

  // 4. Construct polygonal 3D glass shards from the fracture cells
  const shards: GlassShard[] = [];
  const createShardFromPolygon = (poly: Vec2[]) => {
    // Skip shards completely outside the viewport with generous margin
    const minX = Math.min(...poly.map((p) => p.x));
    const maxX = Math.max(...poly.map((p) => p.x));
    const minY = Math.min(...poly.map((p) => p.y));
    const maxY = Math.max(...poly.map((p) => p.y));
    if (maxX < -60 || minX > width + 60 || maxY < -60 || minY > height + 60) {
      return;
    }

    let cx = 0;
    let cy = 0;
    for (const p of poly) {
      cx += p.x;
      cy += p.y;
    }
    cx /= poly.length;
    cy /= poly.length;

    const dx = cx - originX;
    const dy = cy - originY;
    const dist = Math.hypot(dx, dy);
    const distNorm = clamp(dist / maxDist, 0, 1);
    const dirX = dist > 1 ? dx / dist : rng() - 0.5;
    const dirY = dist > 1 ? dy / dist : rng() - 0.5;

    // Shards plunge INWARD into the screen (+Z) with center-first cascade & tumble
    const inwardSpeed = 1050 + (1 - distNorm) * 950 + rng() * 520;
    const inwardAccel = 1650 + (1 - distNorm) * 950 + rng() * 650;

    // Slight radial pull + organic scatter so shards separate cleanly while diving into the depth
    const radialBurst = 45 + (1 - distNorm) * 90 + rng() * 60;

    shards.push({
      localVerts: poly.map((p) => ({ x: p.x - cx, y: p.y - cy })),
      cx,
      cy,
      distNorm,
      breakDelayMs: distNorm * 115 + rng() * 28,
      vz0: inwardSpeed,
      az: inwardAccel,
      vx: dirX * radialBurst + (rng() - 0.5) * 70,
      vy: dirY * radialBurst + (rng() - 0.5) * 70 - 35,
      wx: (rng() - 0.5) * 5.2,
      wy: (rng() - 0.5) * 5.2,
      wz: (rng() - 0.5) * 2.4,
      tintShade: rng(),
      specularBias: rng() * Math.PI * 2,
    });
  };

  // Inner triangular wedges around impact point
  for (let i = 0; i < numRays; i += 1) {
    const nextI = (i + 1) % numRays;
    createShardFromPolygon([originPt, ringPoints[i][0], ringPoints[nextI][0]]);
  }

  // Outer quadrilateral cells (randomly split ~45% into diagonal triangles for authentic glass)
  for (let r = 0; r < ringFractions.length - 1; r += 1) {
    for (let i = 0; i < numRays; i += 1) {
      const nextI = (i + 1) % numRays;
      const p00 = ringPoints[i][r];
      const p10 = ringPoints[nextI][r];
      const p11 = ringPoints[nextI][r + 1];
      const p01 = ringPoints[i][r + 1];

      if (rng() < 0.48) {
        // Add subtle diagonal crack line too so split matches fracture pattern
        const dMid =
          (Math.hypot(p00.x - originX, p00.y - originY) +
            Math.hypot(p11.x - originX, p11.y - originY)) /
          (2 * maxDist);
        cracks.push({
          points: buildJaggedEdge(p00, p11, 2, 4.5, rng),
          startDistNorm: clamp(dMid * 0.9, 0.1, 1.0),
          endDistNorm: clamp(dMid * 1.12, 0.2, 1.15),
          thickness: 1.05,
          isPrimary: false,
        });
        createShardFromPolygon([p00, p10, p11]);
        createShardFromPolygon([p00, p11, p01]);
      } else {
        createShardFromPolygon([p00, p10, p11, p01]);
      }
    }
  }

  // 5. Tiny sparkling glass splinters & molten gold embers flying inward into the portal
  const splinters: MicroSplinter[] = [];
  for (let k = 0; k < 64; k += 1) {
    const angle = rng() * Math.PI * 2;
    const radius = Math.pow(rng(), 0.72) * maxDist * 0.85;
    splinters.push({
      x: originX + Math.cos(angle) * radius,
      y: originY + Math.sin(angle) * radius,
      size: 3 + rng() * 9,
      angle: rng() * Math.PI * 2,
      spin: (rng() - 0.5) * 12,
      vx: Math.cos(angle) * (40 + rng() * 140),
      vy: Math.sin(angle) * (40 + rng() * 140),
      vz: 1300 + rng() * 1400,
      az: 2100 + rng() * 1200,
      delayMs: rng() * 140,
      isGold: rng() < 0.42,
    });
  }

  return { cracks, shards, splinters, maxDist };
}

function strokePartialPolyline(
  ctx: CanvasRenderingContext2D,
  pts: Vec2[],
  fraction: number
): void {
  if (pts.length < 2 || fraction <= 0) return;
  const f = clamp(fraction, 0, 1);
  if (f >= 0.999) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
    return;
  }

  // Compute partial length along jagged crack
  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 1; i < pts.length; i += 1) {
    const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    segLens.push(l);
    totalLen += l;
  }
  let targetLen = totalLen * f;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 0; i < segLens.length; i += 1) {
    if (targetLen <= segLens[i]) {
      const ratio = segLens[i] > 0 ? targetLen / segLens[i] : 0;
      const x = pts[i].x + (pts[i + 1].x - pts[i].x) * ratio;
      const y = pts[i].y + (pts[i + 1].y - pts[i].y) * ratio;
      ctx.lineTo(x, y);
      break;
    }
    ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
    targetLen -= segLens[i];
  }
  ctx.stroke();
}

export function AuctionShatterTransition({
  origin,
  onRevealModal,
  onComplete,
}: AuctionShatterTransitionProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onRevealRef = useRef(onRevealModal);
  const onCompleteRef = useRef(onComplete);

  useBodyScrollLock(Boolean(origin));

  useEffect(() => {
    onRevealRef.current = onRevealModal;
    onCompleteRef.current = onComplete;
  }, [onRevealModal, onComplete]);

  useEffect(() => {
    if (!origin) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    playGlassShatterTransitionSound(readWheelSoundMuted());

    if (prefersReduced) {
      const revealTimer = window.setTimeout(() => {
        onRevealRef.current();
      }, REDUCED_MOTION_REVEAL_MS);
      const completeTimer = window.setTimeout(() => {
        onCompleteRef.current();
      }, REDUCED_MOTION_TOTAL_MS);
      return () => {
        window.clearTimeout(revealTimer);
        window.clearTimeout(completeTimer);
      };
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    // Keep impact origin well within viewport so cracks sweep dramatically across the entire screen
    const ox = clamp(origin.x, width * 0.1, width * 0.9);
    const oy = clamp(origin.y, height * 0.1, height * 0.9);
    const viewCx = width * 0.5;
    const viewCy = height * 0.5;

    const { cracks, shards, splinters } = buildFractureGeometry(width, height, ox, oy);
    const startTime = performance.now();
    let revealed = false;
    let rafId = 0;

    const renderFrame = (now: number) => {
      const elapsed = now - startTime;

      if (!revealed && elapsed >= REVEAL_MODAL_MS) {
        revealed = true;
        onRevealRef.current();
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      if (elapsed < GLOW_END_MS) {
        // ============================================================
        // PHASE 1 (0..580ms): Fracture Propagation
        // PHASE 2 (580..1150ms): Glowing Cracks Building to Shatter
        // ============================================================
        const crackProgress = easeOutCubic(elapsed / CRACK_END_MS);
        const glowProgress =
          elapsed <= CRACK_END_MS
            ? 0
            : easeInOutQuad((elapsed - CRACK_END_MS) / (GLOW_END_MS - CRACK_END_MS));

        // Micro camera-shake right on impact (0..180ms) and pre-shatter tremor (980..1150ms)
        let shakeX = 0;
        let shakeY = 0;
        if (elapsed < 180) {
          const decay = 1 - elapsed / 180;
          shakeX = Math.sin(elapsed * 0.24) * 5 * decay;
          shakeY = Math.cos(elapsed * 0.31) * 4 * decay;
        } else if (elapsed > 960) {
          const ramp = (elapsed - 960) / (GLOW_END_MS - 960);
          shakeX = Math.sin(elapsed * 0.52) * 2.8 * ramp;
          shakeY = Math.cos(elapsed * 0.44) * 2.4 * ramp;
        }
        ctx.translate(shakeX, shakeY);

        // Subtle smoked-glass pressure veil over the live page
        const veilAlpha = 0.08 + crackProgress * 0.14 + glowProgress * 0.24;
        ctx.fillStyle = `rgba(7, 7, 11, ${veilAlpha.toFixed(3)})`;
        ctx.fillRect(-16, -16, width + 32, height + 32);

        // Subtle refractive glass highlights on inner facets as pressure builds
        if (glowProgress > 0.05) {
          const epicGlow = ctx.createRadialGradient(ox, oy, 0, ox, oy, Math.max(width, height) * 0.65);
          epicGlow.addColorStop(0, `rgba(255, 228, 152, ${(0.34 * glowProgress).toFixed(3)})`);
          epicGlow.addColorStop(0.28, `rgba(212, 168, 83, ${(0.18 * glowProgress).toFixed(3)})`);
          epicGlow.addColorStop(1, 'rgba(212, 168, 83, 0)');
          ctx.fillStyle = epicGlow;
          ctx.fillRect(0, 0, width, height);
        }

        // Initial impact spark ring at the launch button
        if (elapsed < 340) {
          const ringT = easeOutCubic(elapsed / 340);
          const ringR = 14 + ringT * 135;
          ctx.beginPath();
          ctx.arc(ox, oy, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(255, 232, 168, ${((1 - ringT) * 0.75).toFixed(3)})`;
          ctx.lineWidth = 2.5 * (1 - ringT) + 0.6;
          ctx.stroke();
        }

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Pass A: Dark glass refraction shadow beneath every crack
        for (const crack of cracks) {
          const span = Math.max(0.05, crack.endDistNorm - crack.startDistNorm);
          const localFrac = clamp((crackProgress * 1.18 - crack.startDistNorm) / span, 0, 1);
          if (localFrac <= 0) continue;

          ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
          ctx.lineWidth = crack.thickness + 1.8;
          strokePartialPolyline(ctx, crack.points, localFrac);

          // Crisp frosty glass fracture ridge
          ctx.strokeStyle = `rgba(232, 238, 250, ${(0.62 + glowProgress * 0.32).toFixed(3)})`;
          ctx.lineWidth = crack.thickness * 0.85;
          strokePartialPolyline(ctx, crack.points, localFrac);
        }

        // Pass B: Luminous glowing crack energy spreading from epicenter outward
        if (glowProgress > 0) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const pulse = 0.9 + 0.1 * Math.sin(elapsed * 0.032);

          for (const crack of cracks) {
            // Glow wave rolls outward from origin across the entire fracture web
            const glowLocal = clamp((glowProgress * 1.38 - crack.startDistNorm * 0.48) * pulse, 0, 1);
            if (glowLocal <= 0) continue;

            // Wide golden outer halo
            ctx.shadowColor = '#F5BE4F';
            ctx.shadowBlur = 18 * glowLocal;
            ctx.strokeStyle = `rgba(212, 168, 83, ${(0.52 * glowLocal).toFixed(3)})`;
            ctx.lineWidth = crack.thickness * (2.6 + glowLocal * 2.2);
            strokePartialPolyline(ctx, crack.points, 1);

            // Warm molten amber mid-core
            ctx.shadowBlur = 8 * glowLocal;
            ctx.strokeStyle = `rgba(255, 218, 125, ${(0.88 * glowLocal).toFixed(3)})`;
            ctx.lineWidth = crack.thickness * (1.2 + glowLocal * 0.8);
            strokePartialPolyline(ctx, crack.points, 1);

            // Incandescent white-gold center filament
            ctx.shadowBlur = 0;
            ctx.strokeStyle = `rgba(255, 253, 245, ${(0.95 * glowLocal).toFixed(3)})`;
            ctx.lineWidth = Math.max(1, crack.thickness * 0.58 * glowLocal);
            strokePartialPolyline(ctx, crack.points, 1);
          }

          // Center radiant core flare building right before shatter
          const coreRadius = 18 + glowProgress * 92;
          const coreGrad = ctx.createRadialGradient(ox, oy, 0, ox, oy, coreRadius);
          coreGrad.addColorStop(0, `rgba(255, 254, 248, ${(0.9 * glowProgress).toFixed(3)})`);
          coreGrad.addColorStop(0.35, `rgba(255, 214, 112, ${(0.55 * glowProgress).toFixed(3)})`);
          coreGrad.addColorStop(1, 'rgba(212, 168, 83, 0)');
          ctx.fillStyle = coreGrad;
          ctx.beginPath();
          ctx.arc(ox, oy, coreRadius, 0, Math.PI * 2);
          ctx.fill();

          ctx.restore();
        }
      } else {
        // ============================================================
        // PHASE 3 & 4 (1150..2350ms): Shatter & Inward Glass Flight
        // ============================================================
        const shatterElapsed = elapsed - GLOW_END_MS;
        const shatterNorm = clamp(shatterElapsed / (TOTAL_DURATION_MS - GLOW_END_MS), 0, 1);

        // Deep dark abyss behind the breaking glass panes (full-screen modal emerges from here!)
        const abyssFadeIn = clamp(shatterElapsed / 140, 0, 1);
        ctx.fillStyle = `rgba(7, 7, 11, ${(0.88 + abyssFadeIn * 0.12).toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);

        // Warm golden portal aura deep inside the page where the full-screen window rises from
        const portalBreath = Math.sin(clamp(shatterNorm * 1.4, 0, 1) * Math.PI);
        const portalRadius = Math.max(width, height) * (0.28 + shatterNorm * 0.42);
        const portalGrad = ctx.createRadialGradient(
          viewCx,
          viewCy,
          0,
          viewCx,
          viewCy,
          portalRadius
        );
        portalGrad.addColorStop(0, `rgba(212, 168, 83, ${(0.24 * portalBreath).toFixed(3)})`);
        portalGrad.addColorStop(0.42, `rgba(120, 88, 34, ${(0.12 * portalBreath).toFixed(3)})`);
        portalGrad.addColorStop(1, 'rgba(7, 7, 11, 0)');
        ctx.fillStyle = portalGrad;
        ctx.fillRect(0, 0, width, height);

        // Sort shards back-to-front by current Z depth so nearer shards overlap deeper ones cleanly
        const projectedShards: Array<{
          z: number;
          alpha: number;
          verts: Vec2[];
          normalZ: number;
          glowCool: number;
          tintShade: number;
        }> = [];

        for (const shard of shards) {
          const dtMs = Math.max(0, shatterElapsed - shard.breakDelayMs);
          const dt = dtMs / 1000;

          // Z increases rapidly -> shard plunges INWARD into the screen away from the viewer
          const z = shard.vz0 * dt + 0.5 * shard.az * dt * dt;
          const alpha = clamp(1 - z / 2450, 0, 1) * clamp(1 - Math.max(0, shatterNorm - 0.72) / 0.28, 0, 1);
          if (alpha <= 0.01) continue;

          const worldCx = shard.cx + shard.vx * dt;
          const worldCy = shard.cy + shard.vy * dt + 140 * dt * dt;

          const ax = shard.wx * dt;
          const ay = shard.wy * dt;
          const az = shard.wz * dt;

          const cosX = Math.cos(ax);
          const sinX = Math.sin(ax);
          const cosY = Math.cos(ay);
          const sinY = Math.sin(ay);
          const cosZ = Math.cos(az);
          const sinZ = Math.sin(az);

          const verts: Vec2[] = [];
          for (const lv of shard.localVerts) {
            // 3D rotation around shard centroid (Z -> X -> Y)
            const x1 = lv.x * cosZ - lv.y * sinZ;
            const y1 = lv.x * sinZ + lv.y * cosZ;
            const y2 = y1 * cosX;
            const z2 = y1 * sinX;
            const x3 = x1 * cosY + z2 * sinY;
            const z3 = -x1 * sinY + z2 * cosY;

            const vz = Math.max(-FOCAL_LENGTH * 0.45, z + z3);
            const persp = FOCAL_LENGTH / (FOCAL_LENGTH + vz);
            verts.push({
              x: viewCx + (worldCx + x3 - viewCx) * persp,
              y: viewCy + (worldCy + y2 - viewCy) * persp,
            });
          }

          // Specular reflection factor based on tumbling face orientation
          const normalZ = Math.abs(cosX * cosY);
          const glowCool = clamp(1 - dt / 0.48, 0, 1);

          projectedShards.push({
            z,
            alpha,
            verts,
            normalZ,
            glowCool,
            tintShade: shard.tintShade,
          });
        }

        // Farther shards first, closer shards on top
        projectedShards.sort((a, b) => b.z - a.z);

        for (const item of projectedShards) {
          const { verts, alpha, normalZ, glowCool, tintShade } = item;
          if (verts.length < 3) continue;

          ctx.beginPath();
          ctx.moveTo(verts[0].x, verts[0].y);
          for (let i = 1; i < verts.length; i += 1) {
            ctx.lineTo(verts[i].x, verts[i].y);
          }
          ctx.closePath();

          // Smoked tempered glass face that catches dynamic silver-gold specular glints as it tumbles
          const glint = Math.pow(normalZ, 2.2);
          const baseR = Math.round(18 + tintShade * 14 + glint * 58);
          const baseG = Math.round(20 + tintShade * 14 + glint * 54);
          const baseB = Math.round(28 + tintShade * 18 + glint * 52);
          ctx.fillStyle = `rgba(${baseR}, ${baseG}, ${baseB}, ${(alpha * (0.72 + glint * 0.2)).toFixed(3)})`;
          ctx.fill();

          // Diagonal glass sheen highlight on tumbling panes catching the light
          if (glint > 0.55) {
            ctx.fillStyle = `rgba(255, 240, 200, ${((glint - 0.55) * 0.48 * alpha).toFixed(3)})`;
            ctx.fill();
          }

          // Crisp frosty glass bevel + cooling molten-gold fractured edge
          const edgeR = Math.round(215 + glowCool * 40);
          const edgeG = Math.round(220 - glowCool * 16);
          const edgeB = Math.round(235 - glowCool * 120);
          ctx.strokeStyle = `rgba(${edgeR}, ${edgeG}, ${edgeB}, ${(alpha * (0.55 + glowCool * 0.45)).toFixed(3)})`;
          ctx.lineWidth = 1.1 + glowCool * 1.4;
          ctx.stroke();
        }

        // Draw tiny glittering glass splinters & golden dust streaming inward into the void
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const sp of splinters) {
          const dtMs = Math.max(0, shatterElapsed - sp.delayMs);
          if (dtMs <= 0) continue;
          const dt = dtMs / 1000;
          const z = sp.vz * dt + 0.5 * sp.az * dt * dt;
          const persp = FOCAL_LENGTH / (FOCAL_LENGTH + z);
          const alpha = clamp(1 - z / 2200, 0, 1) * (1 - shatterNorm * 0.65);
          if (alpha <= 0.02) continue;

          const sx = viewCx + (sp.x + sp.vx * dt - viewCx) * persp;
          const sy = viewCy + (sp.y + sp.vy * dt + 95 * dt * dt - viewCy) * persp;
          const sz = sp.size * persp;
          const ang = sp.angle + sp.spin * dt;

          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(0, -sz);
          ctx.lineTo(sz * 0.72, sz * 0.65);
          ctx.lineTo(-sz * 0.6, sz * 0.45);
          ctx.closePath();
          ctx.fillStyle = sp.isGold
            ? `rgba(255, 218, 125, ${(alpha * 0.85).toFixed(3)})`
            : `rgba(226, 238, 255, ${(alpha * 0.78).toFixed(3)})`;
          ctx.fill();
          ctx.restore();
        }

        // Initial high-energy shatter flash right at t = 1150ms (decays cleanly in 210ms)
        if (shatterElapsed < 210) {
          const flashAlpha = Math.pow(1 - shatterElapsed / 210, 1.8) * 0.58;
          const flashGrad = ctx.createRadialGradient(ox, oy, 0, ox, oy, Math.max(width, height) * 0.85);
          flashGrad.addColorStop(0, `rgba(255, 252, 236, ${flashAlpha.toFixed(3)})`);
          flashGrad.addColorStop(0.45, `rgba(212, 168, 83, ${(flashAlpha * 0.55).toFixed(3)})`);
          flashGrad.addColorStop(1, 'rgba(212, 168, 83, 0)');
          ctx.fillStyle = flashGrad;
          ctx.fillRect(0, 0, width, height);
        }
        ctx.restore();
      }

      ctx.restore();

      if (elapsed < TOTAL_DURATION_MS) {
        rafId = requestAnimationFrame(renderFrame);
      } else {
        onCompleteRef.current();
      }
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [origin]);

  if (!origin) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[48] pointer-events-auto select-none overflow-hidden"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
}
