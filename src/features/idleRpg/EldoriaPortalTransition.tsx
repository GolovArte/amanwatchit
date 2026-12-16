import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client';
import { playEldoriaFirePortalSfx } from '../../idleRpg/soundEffects';

export interface PortalOrigin {
  xPx: number;
  yPx: number;
}

interface EldoriaPortalContextValue {
  isTransitioning: boolean;
  isDiving: boolean;
  startEldoriaPortal: (origin?: PortalOrigin) => void;
}

const EldoriaPortalContext = createContext<EldoriaPortalContextValue>({
  isTransitioning: false,
  isDiving: false,
  startEldoriaPortal: () => {},
});

export function useEldoriaPortal() {
  return useContext(EldoriaPortalContext);
}

interface FireVortexParticle {
  angle: number;
  baseRadiusNorm: number;
  angularSpeed: number;
  size: number;
  heat: number; // 0 = crimson, 0.5 = orange, 1 = white-gold
  wobblePhase: number;
  wobbleAmp: number;
  trailLen: number;
  kind: 'flame' | 'ember' | 'ribbon';
}

interface RushSpark {
  angle: number;
  dist: number;
  speed: number;
  size: number;
  alpha: number;
  heat: number;
}

const ELDORIA_LETTERS = ['E', 'l', 'd', 'o', 'r', 'i', 'a'] as const;

const TOTAL_DURATION_MS = 3500;
const NAVIGATE_AT_MS = 1020;
const DIVE_END_MS = 920;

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

function createVortexParticles(count: number): FireVortexParticle[] {
  const list: FireVortexParticle[] = [];
  for (let i = 0; i < count; i++) {
    const r = Math.random();
    const kind: FireVortexParticle['kind'] =
      r < 0.52 ? 'flame' : r < 0.8 ? 'ember' : 'ribbon';
    list.push({
      angle: Math.random() * Math.PI * 2,
      baseRadiusNorm: Math.pow(Math.random(), 0.72),
      angularSpeed: (kind === 'ember' ? 2.4 : kind === 'ribbon' ? 2.1 : 1.45) + Math.random() * 1.45,
      size:
        kind === 'flame'
          ? 34 + Math.random() * 72
          : kind === 'ribbon'
            ? 20 + Math.random() * 44
            : 2.2 + Math.random() * 4.5,
      heat: Math.random(),
      wobblePhase: Math.random() * Math.PI * 2,
      wobbleAmp: 0.04 + Math.random() * 0.14,
      trailLen: 0.16 + Math.random() * 0.28,
      kind,
    });
  }
  return list;
}

function createRushSparks(count: number): RushSpark[] {
  const list: RushSpark[] = [];
  for (let i = 0; i < count; i++) {
    list.push({
      angle: Math.random() * Math.PI * 2,
      dist: Math.random() * 0.45,
      speed: 0.55 + Math.random() * 1.35,
      size: 1.8 + Math.random() * 3.8,
      alpha: 0.55 + Math.random() * 0.45,
      heat: Math.random(),
    });
  }
  return list;
}

function fireColor(heat: number, alpha: number): string {
  if (heat > 0.82) return `rgba(255, 246, 205, ${alpha})`;
  if (heat > 0.56) return `rgba(255, 198, 72, ${alpha})`;
  if (heat > 0.28) return `rgba(249, 108, 22, ${alpha})`;
  return `rgba(186, 36, 12, ${alpha})`;
}

export function EldoriaPortalProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [isTransitioning, setIsTransitioning] = useState(false);
  const [isDiving, setIsDiving] = useState(false);
  const [reducedFadeMode, setReducedFadeMode] = useState(false);
  const [titlePhase, setTitlePhase] = useState<'hidden' | 'emerge' | 'dissolve'>('hidden');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const originRef = useRef<PortalOrigin | null>(null);
  const isActiveRef = useRef(false);

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearAllTimers();
      document.body.style.overflow = '';
    };
  }, [clearAllTimers]);

  const startEldoriaPortal = useCallback(
    (origin?: PortalOrigin) => {
      if (isActiveRef.current) return;
      isActiveRef.current = true;
      originRef.current = origin ?? null;

      // Prefetch Eldoria state immediately so the page renders ready behind the flames
      void queryClient.prefetchQuery({
        queryKey: ['idle-rpg-state'],
        queryFn: api.getIdleRpgState,
      });

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      playEldoriaFirePortalSfx(prefersReducedMotion);

      if (prefersReducedMotion) {
        setReducedFadeMode(true);
        setIsTransitioning(true);
        setTitlePhase('emerge');

        const navTimer = window.setTimeout(() => {
          navigate('/rpg');
          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        }, 320);

        const endTimer = window.setTimeout(() => {
          setTitlePhase('hidden');
          setIsTransitioning(false);
          setReducedFadeMode(false);
          isActiveRef.current = false;
        }, 720);

        timersRef.current.push(navTimer, endTimer);
        return;
      }

      document.body.style.overflow = 'hidden';
      setReducedFadeMode(false);
      setIsTransitioning(true);
      setIsDiving(true);
      setTitlePhase('hidden');

      const navTimer = window.setTimeout(() => {
        navigate('/rpg');
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }, NAVIGATE_AT_MS);

      const diveEndTimer = window.setTimeout(() => {
        setIsDiving(false);
      }, DIVE_END_MS);

      const titleEmergeTimer = window.setTimeout(() => {
        setTitlePhase('emerge');
      }, 960);

      const titleDissolveTimer = window.setTimeout(() => {
        setTitlePhase('dissolve');
      }, 2120);

      const finishTimer = window.setTimeout(() => {
        clearAllTimers();
        document.body.style.overflow = '';
        setTitlePhase('hidden');
        setIsDiving(false);
        setIsTransitioning(false);
        isActiveRef.current = false;
      }, TOTAL_DURATION_MS + 60);

      timersRef.current.push(
        navTimer,
        diveEndTimer,
        titleEmergeTimer,
        titleDissolveTimer,
        finishTimer
      );
    },
    [clearAllTimers, navigate, queryClient]
  );

  // Full-screen Canvas 2D swirling fire flash & circular outward vortex animation
  useEffect(() => {
    if (!isTransitioning || reducedFadeMode) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const particles = createVortexParticles(210);
    const rushSparks = createRushSparks(95);
    const startTime = performance.now();
    let prevTime = startTime;

    const renderFrame = (now: number) => {
      const elapsed = now - startTime;
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;

      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5;
      const cy = height * 0.5;
      const ox = originRef.current ? originRef.current.xPx : cx;
      const oy = originRef.current ? originRef.current.yPx : cy * 1.15;
      const maxRadius = Math.hypot(cx, cy) * 1.24;

      // Interpolate focal center from fireplace hearth into viewport center during dive
      const diveT = clamp01(elapsed / 860);
      const focusX = ox + (cx - ox) * easeInOutCubic(diveT);
      const focusY = oy + (cy - oy) * easeInOutCubic(diveT);

      // Phase envelope weights
      // 1) Approach fire glow (0..900ms)
      const approachAlpha = easeInQuad(clamp01(elapsed / 780));

      // 2) Blazing fire wall coverage (660..3500ms)
      const igniteT = clamp01((elapsed - 640) / 340);
      const wallAlpha = easeOutCubic(igniteT);

      // 3) White-hot flash burst peaking at ~890ms
      const flashIn = clamp01((elapsed - 630) / 240);
      const flashOut = 1 - clamp01((elapsed - 890) / 360);
      const flashStrength = Math.sin(flashIn * Math.PI * 0.5) * clamp01(flashOut);

      // 4) Circular outward vortex reveal (2160..3460ms)
      const revealRaw = clamp01((elapsed - 2160) / 1280);
      const revealEase = easeInOutCubic(revealRaw);
      const holeRadius = revealEase * maxRadius * 1.14;
      const fadeOutAll = 1 - easeInQuad(clamp01((elapsed - 3140) / 340));

      // --- LAYER A: During camera dive (0..980ms), hearth fire blooms & rushing embers fly past camera ---
      if (elapsed < 1050) {
        const bloomRadius = 90 + easeInQuad(diveT) * maxRadius * 1.15;
        const hearthGrad = ctx.createRadialGradient(
          focusX,
          focusY,
          8,
          focusX,
          focusY,
          bloomRadius
        );
        hearthGrad.addColorStop(0, `rgba(255, 245, 200, ${0.95 * approachAlpha})`);
        hearthGrad.addColorStop(0.28, `rgba(255, 168, 46, ${0.88 * approachAlpha})`);
        hearthGrad.addColorStop(0.62, `rgba(220, 62, 14, ${0.72 * approachAlpha})`);
        hearthGrad.addColorStop(1, 'rgba(32, 8, 4, 0)');
        ctx.fillStyle = hearthGrad;
        ctx.fillRect(0, 0, width, height);

        // Rushing speed-sparks streaming radially from the fireplace toward viewer
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const s of rushSparks) {
          s.dist += s.speed * dt * (1.2 + diveT * 2.8);
          if (s.dist > 1.25) {
            s.dist = 0.03 + Math.random() * 0.14;
            s.angle = Math.random() * Math.PI * 2;
          }
          const rNow = s.dist * maxRadius * 0.95;
          const rPrev = Math.max(0, rNow - (18 + s.dist * 76));
          const x1 = focusX + Math.cos(s.angle) * rPrev;
          const y1 = focusY + Math.sin(s.angle) * rPrev;
          const x2 = focusX + Math.cos(s.angle) * rNow;
          const y2 = focusY + Math.sin(s.angle) * rNow;

          ctx.strokeStyle = fireColor(s.heat, s.alpha * Math.min(1, diveT * 1.4));
          ctx.lineWidth = s.size * (0.7 + s.dist * 0.9);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // --- LAYER B: Full-screen roaring firestorm backdrop (640..3480ms) ---
      if (wallAlpha > 0.005 && fadeOutAll > 0.005) {
        const bgAlpha = wallAlpha * fadeOutAll;
        const pulse = 0.94 + Math.sin(elapsed * 0.011) * 0.06;

        // Deep molten crimson-amber base covering 100% of screen so route swap is invisible
        const baseGrad = ctx.createRadialGradient(cx, cy, 20, cx, cy, maxRadius * pulse);
        baseGrad.addColorStop(0, `rgba(116, 26, 6, ${bgAlpha})`);
        baseGrad.addColorStop(0.45, `rgba(68, 13, 5, ${bgAlpha})`);
        baseGrad.addColorStop(0.85, `rgba(28, 6, 4, ${bgAlpha})`);
        baseGrad.addColorStop(1, `rgba(14, 4, 3, ${bgAlpha})`);
        ctx.fillStyle = baseGrad;
        ctx.fillRect(0, 0, width, height);

        // Swirling flame plumes & spiral fire ribbons inside the full-screen blaze
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const swirlSpinBoost = 1 + revealEase * 3.1;
        const timeSec = elapsed * 0.001;

        for (const p of particles) {
          p.angle += p.angularSpeed * swirlSpinBoost * dt;

          // During reveal, push particles circularly outward into the expanding fire ring
          let radiusPx: number;
          let pAlpha: number;

          if (revealRaw <= 0.001) {
            const wobble = Math.sin(timeSec * 3.2 + p.wobblePhase) * p.wobbleAmp;
            radiusPx = (0.06 + p.baseRadiusNorm * 0.96 + wobble) * maxRadius;
            pAlpha = bgAlpha * (p.kind === 'flame' ? 0.34 : p.kind === 'ribbon' ? 0.42 : 0.82);
          } else {
            // Circular spiral expansion toward screen edges
            const bandWidth = maxRadius * (0.38 - revealEase * 0.12);
            const wobble = Math.sin(timeSec * 5.2 + p.wobblePhase) * 24;
            radiusPx = holeRadius * 0.92 + p.baseRadiusNorm * bandWidth + wobble;
            const ringFade = 1 - easeInQuad(clamp01((revealRaw - 0.72) / 0.28));
            pAlpha =
              bgAlpha *
              ringFade *
              (p.kind === 'flame' ? 0.48 : p.kind === 'ribbon' ? 0.62 : 0.92);
          }

          if (pAlpha <= 0.01) continue;

          const px = cx + Math.cos(p.angle) * radiusPx;
          const py = cy + Math.sin(p.angle) * radiusPx;

          if (p.kind === 'flame') {
            const rSize = p.size * (0.9 + Math.sin(timeSec * 4 + p.wobblePhase) * 0.2);
            const g = ctx.createRadialGradient(px, py, 0, px, py, rSize);
            g.addColorStop(0, fireColor(Math.min(1, p.heat + 0.22), pAlpha * 0.92));
            g.addColorStop(0.45, fireColor(p.heat * 0.65, pAlpha * 0.55));
            g.addColorStop(1, 'rgba(180, 32, 8, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(px, py, rSize, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.kind === 'ribbon') {
            // Tangential curved fire streak reinforcing circular motion
            const arcSpan = p.trailLen * (1 + revealEase * 1.65);
            ctx.strokeStyle = fireColor(Math.min(1, p.heat + 0.15), pAlpha * 0.65);
            ctx.lineWidth = Math.max(4, p.size * (0.28 + revealEase * 0.2));
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(cx, cy, Math.max(8, radiusPx), p.angle - arcSpan, p.angle);
            ctx.stroke();
          } else {
            // Bright orbiting spark with short tangential tail
            const tailAngle = p.angle - (0.045 + revealEase * 0.09);
            const tx = cx + Math.cos(tailAngle) * (radiusPx * 0.985);
            const ty = cy + Math.sin(tailAngle) * (radiusPx * 0.985);
            ctx.strokeStyle = fireColor(Math.min(1, p.heat + 0.35), pAlpha);
            ctx.lineWidth = p.size;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.lineTo(px, py);
            ctx.stroke();
          }
        }
        ctx.restore();

        // --- LAYER C: Carve out expanding swirling circular aperture so Eldoria appears cleanly ---
        if (revealRaw > 0.001 && holeRadius > 2) {
          ctx.save();
          ctx.globalCompositeOperation = 'destination-out';

          // Organic rotating jagged flame-edge aperture
          const segments = 72;
          const rot = timeSec * 2.8;
          ctx.beginPath();
          for (let i = 0; i <= segments; i++) {
            const theta = (i / segments) * Math.PI * 2;
            const wave =
              Math.sin(theta * 6 - rot * 2.2) * 0.045 +
              Math.cos(theta * 11 + rot * 3.1) * 0.025;
            const r = Math.max(0, holeRadius * (0.86 + wave));
            const x = cx + Math.cos(theta) * r;
            const y = cy + Math.sin(theta) * r;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.fillStyle = 'rgba(0, 0, 0, 1)';
          ctx.fill();

          // Soft radial feather outside the crisp flame cutout
          const featherInner = Math.max(0, holeRadius * 0.72);
          const featherOuter = holeRadius * 1.12;
          const cutoutGrad = ctx.createRadialGradient(cx, cy, featherInner, cx, cy, featherOuter);
          cutoutGrad.addColorStop(0, 'rgba(0, 0, 0, 1)');
          cutoutGrad.addColorStop(0.65, 'rgba(0, 0, 0, 0.78)');
          cutoutGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = cutoutGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, featherOuter, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Draw an incandescent swirling ring of golden flame right on the retreating circular rim
          const rimAlpha = (1 - easeInQuad(clamp01((revealRaw - 0.78) / 0.22))) * 0.9;
          if (rimAlpha > 0.01) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const ringBands = 4;
            for (let b = 0; b < ringBands; b++) {
              const bandOffset = (b / ringBands) * Math.PI * 2 + timeSec * (2.6 + b * 0.55);
              const r = holeRadius * (0.95 + b * 0.045);
              ctx.strokeStyle =
                b % 2 === 0
                  ? `rgba(255, 214, 102, ${rimAlpha * 0.62})`
                  : `rgba(249, 115, 22, ${rimAlpha * 0.72})`;
              ctx.lineWidth = 18 - b * 2.5;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.arc(cx, cy, r, bandOffset, bandOffset + Math.PI * 0.85);
              ctx.stroke();

              ctx.beginPath();
              ctx.arc(cx, cy, r * 1.03, bandOffset + Math.PI, bandOffset + Math.PI * 1.82);
              ctx.stroke();
            }
            ctx.restore();
          }
        }
      }

      // --- LAYER D: Peak Fire Flash (630..1250ms) ---
      if (flashStrength > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const flashGrad = ctx.createRadialGradient(
          focusX,
          focusY,
          0,
          focusX,
          focusY,
          maxRadius * 1.1
        );
        flashGrad.addColorStop(0, `rgba(255, 252, 232, ${flashStrength * 0.96})`);
        flashGrad.addColorStop(0.35, `rgba(255, 206, 86, ${flashStrength * 0.82})`);
        flashGrad.addColorStop(0.75, `rgba(249, 102, 20, ${flashStrength * 0.52})`);
        flashGrad.addColorStop(1, `rgba(180, 32, 8, ${flashStrength * 0.22})`);
        ctx.fillStyle = flashGrad;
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
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isTransitioning, reducedFadeMode]);

  const contextValue = useMemo(
    () => ({
      isTransitioning,
      isDiving,
      startEldoriaPortal,
    }),
    [isTransitioning, isDiving, startEldoriaPortal]
  );

  return (
    <EldoriaPortalContext.Provider value={contextValue}>
      {children}

      {isTransitioning && (
        <div
          aria-live="polite"
          aria-label="Переход в Элдорию"
          className="fixed inset-0 z-[120] pointer-events-auto select-none overflow-hidden"
        >
          {reducedFadeMode ? (
            <div className="absolute inset-0 bg-[#140A05]/95 flex items-center justify-center">
              <span className="font-display text-5xl sm:text-7xl font-bold tracking-[0.22em] text-[#FFE8A3] drop-shadow-[0_0_24px_rgba(249,115,22,0.85)]">
                Eldoria
              </span>
            </div>
          ) : (
            <>
              <canvas
                ref={canvasRef}
                aria-hidden="true"
                className="absolute inset-0 w-full h-full block"
              />

              {/* Emerging "Eldoria" letters forged directly out of the flames */}
              {titlePhase !== 'hidden' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center px-6 pointer-events-none">
                  <div
                    className={`flex items-center justify-center gap-1 sm:gap-2.5 ${
                      titlePhase === 'dissolve' ? 'eldoria-title-dissolve' : ''
                    }`}
                  >
                    {ELDORIA_LETTERS.map((letter, idx) => (
                      <span
                        key={`${letter}-${idx}`}
                        style={{ animationDelay: `${idx * 70}ms` }}
                        className="eldoria-fire-letter font-display text-5xl sm:text-7xl md:text-8xl font-bold tracking-[0.12em] text-transparent bg-clip-text bg-gradient-to-b from-[#FFFCE8] via-[#FFD873] to-[#F97316]"
                      >
                        {letter}
                      </span>
                    ))}
                  </div>
                  <div
                    aria-hidden="true"
                    className={`mt-4 h-[2px] w-48 sm:w-72 rounded-full bg-gradient-to-r from-transparent via-[#FDBA74] to-transparent shadow-[0_0_18px_rgba(251,146,60,0.95)] ${
                      titlePhase === 'dissolve'
                        ? 'opacity-0 transition-opacity duration-500'
                        : 'eldoria-rune-line'
                    }`}
                  />
                </div>
              )}
            </>
          )}
        </div>
      )}
    </EldoriaPortalContext.Provider>
  );
}
