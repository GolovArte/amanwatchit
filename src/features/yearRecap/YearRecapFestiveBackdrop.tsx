import React, { useEffect, useRef } from 'react';
import { useSiteTheme } from '../../hooks/useSiteTheme';

interface Props {
  festiveMotionEnabled: boolean;
}

interface SnowParticle {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  drift: number;
  phase: number;
  opacity: number;
  tint: 'gold' | 'ice' | 'snow';
  isStar: boolean;
}

const GARLAND_BULBS = [
  { x: 4, y: 20, color: '#F5C451', glow: 'rgba(245, 196, 81, 0.7)', delay: '0s' },
  { x: 11, y: 29, color: '#E11D48', glow: 'rgba(225, 29, 72, 0.7)', delay: '0.45s' },
  { x: 18, y: 31, color: '#34D399', glow: 'rgba(52, 211, 153, 0.65)', delay: '0.9s' },
  { x: 25, y: 24, color: '#F5C451', glow: 'rgba(245, 196, 81, 0.7)', delay: '1.35s' },
  { x: 32, y: 17, color: '#60A5FA', glow: 'rgba(96, 165, 250, 0.65)', delay: '0.25s' },
  { x: 39, y: 25, color: '#E11D48', glow: 'rgba(225, 29, 72, 0.7)', delay: '0.7s' },
  { x: 46, y: 31, color: '#F5C451', glow: 'rgba(245, 196, 81, 0.75)', delay: '1.15s' },
  { x: 54, y: 31, color: '#34D399', glow: 'rgba(52, 211, 153, 0.65)', delay: '1.6s' },
  { x: 61, y: 25, color: '#F5C451', glow: 'rgba(245, 196, 81, 0.7)', delay: '0.5s' },
  { x: 68, y: 17, color: '#E11D48', glow: 'rgba(225, 29, 72, 0.7)', delay: '1.05s' },
  { x: 75, y: 24, color: '#60A5FA', glow: 'rgba(96, 165, 250, 0.65)', delay: '1.45s' },
  { x: 82, y: 31, color: '#F5C451', glow: 'rgba(245, 196, 81, 0.7)', delay: '0.35s' },
  { x: 89, y: 29, color: '#34D399', glow: 'rgba(52, 211, 153, 0.65)', delay: '0.8s' },
  { x: 96, y: 20, color: '#E11D48', glow: 'rgba(225, 29, 72, 0.7)', delay: '1.25s' },
];

/**
 * Festive New Year almanac garland strung gracefully across the top of the Hero panel.
 */
export function YearRecapHeroGarland({ animated }: { animated: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-14 overflow-hidden select-none"
    >
      <svg
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        className="w-full h-11 opacity-75"
      >
        <path
          d="M 0 12 Q 16 38 33 14 Q 50 39 67 14 Q 84 38 100 12"
          fill="none"
          stroke="rgba(212, 168, 83, 0.42)"
          strokeWidth="0.32"
        />
      </svg>
      {GARLAND_BULBS.map((bulb, idx) => (
        <span
          key={idx}
          className={animated ? 'ny-garland-bulb absolute rounded-full' : 'absolute rounded-full'}
          style={{
            left: `${bulb.x}%`,
            top: `${bulb.y * 0.95}px`,
            width: '7px',
            height: '7px',
            transform: 'translate(-50%, -50%)',
            backgroundColor: bulb.color,
            boxShadow: `0 0 12px 2px ${bulb.glow}`,
            animationDelay: bulb.delay,
          }}
        />
      ))}
    </div>
  );
}

/**
 * Page-scoped winter midnight-pine aurora + gentle golden/crystalline snowfall.
 * Automatically skips duplicating the global snow canvas if the site-wide New Year theme is already active.
 */
export function YearRecapFestiveBackdrop({ festiveMotionEnabled }: Props) {
  const { newYearThemeEnabled } = useSiteTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shouldDrawLocalSnow = festiveMotionEnabled && !newYearThemeEnabled;

  useEffect(() => {
    if (!shouldDrawLocalSnow) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    const targetCount = width < 640 ? 22 : width < 1024 ? 42 : 68;
    const particles: SnowParticle[] = Array.from({ length: targetCount }, (_, i) => {
      const roll = Math.random();
      const tint: SnowParticle['tint'] =
        roll > 0.72 ? 'gold' : roll > 0.45 ? 'ice' : 'snow';
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        radius: i % 6 === 0 ? 2.6 + Math.random() * 2.2 : 1.0 + Math.random() * 2.0,
        speedY: 0.25 + Math.random() * 0.6,
        drift: 0.2 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        opacity: 0.22 + Math.random() * 0.48,
        tint,
        isStar: i % 7 === 0,
      };
    });

    const getColor = (tint: SnowParticle['tint'], alpha: number) => {
      if (tint === 'gold') return `rgba(244, 210, 128, ${alpha})`;
      if (tint === 'ice') return `rgba(198, 226, 255, ${alpha})`;
      return `rgba(245, 243, 238, ${alpha})`;
    };

    let rafId = 0;

    const render = (now: number, move: boolean) => {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        if (move) {
          p.y += p.speedY;
          p.x += Math.sin(now * 0.00055 + p.phase) * p.drift;
          if (p.y > height + 12) {
            p.y = -10;
            p.x = Math.random() * width;
          }
          if (p.x > width + 12) p.x = -10;
          if (p.x < -12) p.x = width + 10;
        }
        const twinkle = move ? 0.78 + 0.22 * Math.sin(now * 0.002 + p.phase) : 1;
        ctx.fillStyle = getColor(p.tint, p.opacity * twinkle);
        if (p.isStar) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.fillRect(-p.radius, -0.5, p.radius * 2, 1);
          ctx.fillRect(-0.5, -p.radius, 1, p.radius * 2);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    if (reducedMotion) {
      render(0, false);
    } else {
      const tick = (now: number) => {
        if (!document.hidden) {
          render(now, true);
        }
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }

    window.addEventListener('resize', resize);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [shouldDrawLocalSnow]);

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <div
          className="absolute -top-32 left-1/2 -translate-x-1/2 w-[1100px] h-[540px] rounded-full blur-3xl opacity-45"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(20, 69, 52, 0.58) 0%, rgba(159, 29, 53, 0.16) 48%, rgba(11, 11, 14, 0) 76%)',
          }}
        />
        <div
          className="absolute top-20 right-[8%] w-[420px] h-[420px] rounded-full blur-3xl opacity-30"
          style={{
            background:
              'radial-gradient(circle, rgba(212, 168, 83, 0.34) 0%, rgba(11, 11, 14, 0) 70%)',
          }}
        />
        <div
          className="absolute bottom-0 left-[6%] w-[460px] h-[360px] rounded-full blur-3xl opacity-25"
          style={{
            background:
              'radial-gradient(circle, rgba(30, 58, 138, 0.35) 0%, rgba(11, 11, 14, 0) 72%)',
          }}
        />
      </div>
      {shouldDrawLocalSnow && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="fixed inset-0 z-[1] pointer-events-none"
        />
      )}
    </>
  );
}
