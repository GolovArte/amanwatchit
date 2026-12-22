import { useEffect, useRef, useState } from 'react';
import { playCastleCozyEntrySfx } from '../../idleRpg/soundEffects';

interface CozyMote {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  size: number;
  speedY: number;
  driftAmp: number;
  driftSpeed: number;
  twinklePhase: number;
  twinkleSpeed: number;
  alpha: number;
  kind: 'snow' | 'gold' | 'star';
}

const CASTLE_LETTERS = ['З', 'а', 'м', 'о', 'к'] as const;

const TOTAL_DURATION_MS = 2780;
const TITLE_EMERGE_AT_MS = 560;
const TITLE_DISSOLVE_AT_MS = 1860;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeInQuad(t: number): number {
  const x = clamp01(t);
  return x * x;
}

function createCozyMotes(count: number): CozyMote[] {
  const motes: CozyMote[] = [];
  for (let i = 0; i < count; i++) {
    const r = Math.random();
    const kind: CozyMote['kind'] = r < 0.45 ? 'snow' : r < 0.8 ? 'gold' : 'star';
    motes.push({
      x: Math.random(),
      y: Math.random(),
      size:
        kind === 'snow'
          ? 1.8 + Math.random() * 3.8
          : kind === 'star'
            ? 2.2 + Math.random() * 4.2
            : 1.5 + Math.random() * 3.2,
      speedY: kind === 'snow' ? 0.04 + Math.random() * 0.065 : -0.015 - Math.random() * 0.032,
      driftAmp: 0.008 + Math.random() * 0.022,
      driftSpeed: 0.8 + Math.random() * 1.4,
      twinklePhase: Math.random() * Math.PI * 2,
      twinkleSpeed: 1.8 + Math.random() * 2.8,
      alpha: 0.45 + Math.random() * 0.5,
      kind,
    });
  }
  return motes;
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  innerR: number
) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 4;
    const px = x + Math.cos(angle) * r;
    const py = y + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function drawGothicArchPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  bottomY: number,
  halfW: number,
  height: number
) {
  const springY = bottomY - height * 0.56;
  const apexY = bottomY - height;
  ctx.beginPath();
  ctx.moveTo(cx - halfW, bottomY);
  ctx.lineTo(cx - halfW, springY);
  ctx.bezierCurveTo(
    cx - halfW,
    springY - height * 0.25,
    cx - halfW * 0.42,
    apexY + height * 0.07,
    cx,
    apexY
  );
  ctx.bezierCurveTo(
    cx + halfW * 0.42,
    apexY + height * 0.07,
    cx + halfW,
    springY - height * 0.25,
    cx + halfW,
    springY
  );
  ctx.lineTo(cx + halfW, bottomY);
  ctx.closePath();
}

interface CastleCozyTransitionProps {
  active: boolean;
  triggerKey: number;
  onComplete: () => void;
}

export function CastleCozyTransition({
  active,
  triggerKey,
  onComplete,
}: CastleCozyTransitionProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [titlePhase, setTitlePhase] = useState<'hidden' | 'emerge' | 'dissolve'>('hidden');
  const [reducedFadeMode, setReducedFadeMode] = useState(false);

  useEffect(() => {
    if (!active) {
      setTitlePhase('hidden');
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setReducedFadeMode(prefersReduced);
    setTitlePhase('hidden');

    playCastleCozyEntrySfx(prefersReduced);

    const timers: number[] = [];
    if (prefersReduced) {
      setTitlePhase('emerge');
      timers.push(
        window.setTimeout(() => {
          setTitlePhase('hidden');
          onCompleteRef.current();
        }, 900)
      );
      return () => {
        timers.forEach((id) => window.clearTimeout(id));
      };
    }

    timers.push(window.setTimeout(() => setTitlePhase('emerge'), TITLE_EMERGE_AT_MS));
    timers.push(window.setTimeout(() => setTitlePhase('dissolve'), TITLE_DISSOLVE_AT_MS));
    timers.push(
      window.setTimeout(() => {
        setTitlePhase('hidden');
        onCompleteRef.current();
      }, TOTAL_DURATION_MS)
    );

    const canvas = canvasRef.current;
    if (!canvas) {
      return () => {
        timers.forEach((id) => window.clearTimeout(id));
      };
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return () => {
        timers.forEach((id) => window.clearTimeout(id));
      };
    }

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const motes = createCozyMotes(92);
    const startMs = performance.now();

    const renderFrame = (nowMs: number) => {
      const elapsed = nowMs - startMs;
      const timeSec = elapsed * 0.001;
      const cx = width * 0.5;
      const cy = height * 0.5;
      const maxDim = Math.hypot(width, height) * 0.56;

      ctx.clearRect(0, 0, width, height);

      // Phase envelopes
      const curtainIn = easeOutCubic(clamp01(elapsed / 560));
      const bloomRaw = clamp01((elapsed - 260) / 920);
      const bloomBell = Math.sin(bloomRaw * Math.PI);
      const revealRaw = clamp01((elapsed - 1680) / 1060);
      const revealProgress = easeInOutCubic(revealRaw);
      const overallOut = 1 - easeInQuad(clamp01((elapsed - 2380) / 400));

      // --- LAYER 1: Velvet Twilight Indigo Veil ---
      const veilAlpha = Math.min(1, curtainIn * 1.04) * overallOut;
      if (veilAlpha > 0.01) {
        ctx.save();
        // Base midnight indigo with subtle warm upper-center skylight tint
        const bgGrad = ctx.createRadialGradient(cx, cy * 0.92, 20, cx, cy, maxDim * 1.15);
        bgGrad.addColorStop(0, `rgba(34, 42, 74, ${veilAlpha * 0.96})`);
        bgGrad.addColorStop(0.5, `rgba(18, 22, 42, ${veilAlpha * 0.98})`);
        bgGrad.addColorStop(1, `rgba(9, 11, 22, ${veilAlpha})`);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        // Soft top-down moonlit glow halo
        const haloGrad = ctx.createRadialGradient(cx, height * 0.3, 10, cx, height * 0.45, maxDim * 0.72);
        haloGrad.addColorStop(0, `rgba(186, 210, 250, ${veilAlpha * 0.17})`);
        haloGrad.addColorStop(0.5, `rgba(245, 225, 164, ${veilAlpha * 0.09})`);
        haloGrad.addColorStop(1, 'rgba(18, 22, 42, 0)');
        ctx.fillStyle = haloGrad;
        ctx.fillRect(0, 0, width, height);

        // Subtle arched glowing doorway outline in the middle during hold phase
        const archFade =
          easeOutCubic(clamp01((elapsed - 280) / 560)) *
          (1 - easeInQuad(clamp01((elapsed - 1660) / 420)));
        if (archFade > 0.01) {
          const archW = Math.min(width * 0.32, 270);
          const archH = Math.min(height * 0.68, 460);
          const archBottom = cy + archH * 0.52;

          ctx.save();
          // Warm pale-cream interior glow behind the title
          drawGothicArchPath(ctx, cx, archBottom, archW, archH);
          const innerArchGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, archH * 0.68);
          innerArchGrad.addColorStop(0, `rgba(255, 248, 222, ${archFade * 0.2})`);
          innerArchGrad.addColorStop(0.55, `rgba(222, 206, 160, ${archFade * 0.08})`);
          innerArchGrad.addColorStop(1, 'rgba(157, 185, 240, 0)');
          ctx.fillStyle = innerArchGrad;
          ctx.fill();

          // Outer delicate pearl-gold arch trim
          ctx.strokeStyle = `rgba(245, 225, 164, ${archFade * 0.42})`;
          ctx.lineWidth = 2;
          ctx.stroke();

          // Secondary slightly wider moonlit halo line
          drawGothicArchPath(ctx, cx, archBottom + 10, archW + 14, archH + 22);
          ctx.strokeStyle = `rgba(199, 216, 250, ${archFade * 0.2})`;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }

        // --- LAYER 2: Gentle Archway / Iris Reveal Cutout (1680..2740ms) ---
        if (revealRaw > 0.005) {
          ctx.save();
          ctx.globalCompositeOperation = 'destination-out';
          const openScale = revealProgress;
          const holeR = openScale * maxDim * 1.24;

          // Feathered soft circular cutout so the castle hall emerges warmly
          const cutoutGrad = ctx.createRadialGradient(
            cx,
            cy,
            Math.max(0, holeR * 0.55),
            cx,
            cy,
            Math.max(1, holeR * 1.15)
          );
          cutoutGrad.addColorStop(0, 'rgba(0, 0, 0, 1)');
          cutoutGrad.addColorStop(0.68, 'rgba(0, 0, 0, 0.92)');
          cutoutGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = cutoutGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, holeR * 1.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Soft shimmering pearl-gold rim following the expanding reveal ring
          const rimAlpha = (1 - easeInQuad(clamp01((revealRaw - 0.65) / 0.35))) * 0.62;
          if (rimAlpha > 0.01 && holeR > 12) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const rimGrad = ctx.createRadialGradient(
              cx,
              cy,
              Math.max(0, holeR * 0.78),
              cx,
              cy,
              holeR * 1.06
            );
            rimGrad.addColorStop(0, 'rgba(255, 249, 232, 0)');
            rimGrad.addColorStop(0.55, `rgba(245, 225, 164, ${rimAlpha * 0.55})`);
            rimGrad.addColorStop(0.82, `rgba(199, 216, 250, ${rimAlpha * 0.4})`);
            rimGrad.addColorStop(1, 'rgba(199, 216, 250, 0)');
            ctx.fillStyle = rimGrad;
            ctx.beginPath();
            ctx.arc(cx, cy, holeR * 1.06, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
        ctx.restore();
      }

      // --- LAYER 3: Drifting Snowflakes, Warm Lantern Motes & Twinkling Stars ---
      const moteEnvelope =
        easeOutCubic(clamp01(elapsed / 420)) *
        (1 - easeInQuad(clamp01((elapsed - 2220) / 560)));
      if (moteEnvelope > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const m of motes) {
          const wrappedY = ((m.y + timeSec * m.speedY) % 1 + 1) % 1;
          const xPx =
            (m.x + Math.sin(timeSec * m.driftSpeed + m.twinklePhase) * m.driftAmp) * width;
          const yPx = wrappedY * height;

          // Push motes gently outward during the iris reveal
          let drawX = xPx;
          let drawY = yPx;
          if (revealRaw > 0.02) {
            const dx = xPx - cx;
            const dy = yPx - cy;
            const push = 1 + revealProgress * 0.24;
            drawX = cx + dx * push;
            drawY = cy + dy * push;
          }

          const twinkle = 0.55 + 0.45 * Math.sin(timeSec * m.twinkleSpeed + m.twinklePhase);
          const a = m.alpha * twinkle * moteEnvelope;
          if (a <= 0.01) continue;

          if (m.kind === 'snow') {
            ctx.fillStyle = `rgba(226, 240, 255, ${a * 0.72})`;
            ctx.beginPath();
            ctx.arc(drawX, drawY, m.size, 0, Math.PI * 2);
            ctx.fill();
          } else if (m.kind === 'gold') {
            const r = m.size * 2.1;
            const g = ctx.createRadialGradient(drawX, drawY, 0, drawX, drawY, r);
            g.addColorStop(0, `rgba(255, 249, 224, ${a * 0.92})`);
            g.addColorStop(0.5, `rgba(245, 225, 164, ${a * 0.36})`);
            g.addColorStop(1, 'rgba(245, 225, 164, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(drawX, drawY, r, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = `rgba(255, 250, 232, ${a * 0.88})`;
            drawFourPointStar(ctx, drawX, drawY, m.size * 1.45, m.size * 0.36);
          }
        }
        ctx.restore();
      }

      // --- LAYER 4: Soft Pearlescent Threshold Bloom (no fire!) ---
      if (bloomBell > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const bloomGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxDim * 0.85);
        bloomGrad.addColorStop(0, `rgba(255, 250, 234, ${bloomBell * 0.34})`);
        bloomGrad.addColorStop(0.42, `rgba(245, 225, 164, ${bloomBell * 0.16})`);
        bloomGrad.addColorStop(0.75, `rgba(199, 216, 250, ${bloomBell * 0.08})`);
        bloomGrad.addColorStop(1, 'rgba(199, 216, 250, 0)');
        ctx.fillStyle = bloomGrad;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      if (elapsed < TOTAL_DURATION_MS + 40) {
        rafRef.current = window.requestAnimationFrame(renderFrame);
      }
    };

    rafRef.current = window.requestAnimationFrame(renderFrame);

    return () => {
      window.removeEventListener('resize', resize);
      timers.forEach((id) => window.clearTimeout(id));
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [active, triggerKey]);

  if (!active) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Переход в ваш замок"
      className="fixed inset-0 z-[120] pointer-events-auto select-none overflow-hidden"
    >
      {reducedFadeMode ? (
        <div className="absolute inset-0 bg-[#11162A]/95 flex flex-col items-center justify-center gap-3">
          <span className="font-display text-5xl sm:text-7xl font-bold tracking-[0.22em] text-[#FFF8E6] drop-shadow-[0_0_24px_rgba(245,225,164,0.65)]">
            Замок
          </span>
          <span className="text-xs sm:text-sm tracking-[0.24em] uppercase text-[#C7D8FA]">
            С возвращением домой
          </span>
        </div>
      ) : (
        <>
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="absolute inset-0 w-full h-full block"
          />

          {titlePhase !== 'hidden' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center px-6 pointer-events-none">
              <div
                className={`flex flex-col items-center ${
                  titlePhase === 'dissolve' ? 'castle-cozy-title-dissolve' : ''
                }`}
              >
                <div className="flex items-center justify-center gap-1.5 sm:gap-3">
                  {CASTLE_LETTERS.map((letter, idx) => (
                    <span
                      key={`${triggerKey}-${letter}-${idx}`}
                      style={{ animationDelay: `${idx * 75}ms` }}
                      className="castle-cozy-letter font-display text-5xl sm:text-7xl md:text-8xl font-bold tracking-[0.14em] text-transparent bg-clip-text bg-gradient-to-b from-[#FFFCF2] via-[#F7E5AE] to-[#C8D8F5]"
                    >
                      {letter}
                    </span>
                  ))}
                </div>
                <div
                  aria-hidden="true"
                  className="castle-cozy-divider mt-4 flex items-center justify-center gap-2 w-52 sm:w-72"
                >
                  <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-[#F5E1A4]/80 to-[#F5E1A4]" />
                  <span className="w-1.5 h-1.5 rotate-45 bg-[#FFF9E8] shadow-[0_0_10px_rgba(245,225,164,0.95)]" />
                  <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent via-[#F5E1A4]/80 to-[#F5E1A4]" />
                </div>
                <p className="castle-cozy-subtitle mt-3 text-[11px] sm:text-xs font-medium tracking-[0.28em] uppercase text-[#DCE7FC]/90">
                  С возвращением домой
                </p>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
