import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

export interface CelebrationCanvasHandle {
  triggerBurst: (clientX: number, clientY: number, intensity?: 'soft' | 'grand') => void;
  triggerGrandFinale: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  size: number;
  rotation: number;
  rotationSpeed: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'confetti' | 'spark' | 'star';
}

const FESTIVE_PALETTE = [
  '#F5D27B', // warm champagne gold
  '#D4A853', // antique gold
  '#E11D48', // festive ruby
  '#FB7185', // soft rose
  '#34D399', // pine emerald
  '#60A5FA', // winter sapphire
  '#FFF7ED', // ivory sparkle
];

const GOLD_SPARK_PALETTE = ['#FFFBEB', '#FDE68A', '#F5D27B', '#D4A853', '#FB923C'];

function drawFivePointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerRadius: number,
  rotation: number,
  color: string
) {
  const innerRadius = outerRadius * 0.45;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

interface Props {
  enabled: boolean;
}

export const FestiveCelebrationCanvas = forwardRef<CelebrationCanvasHandle, Props>(
  function FestiveCelebrationCanvas({ enabled }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const particlesRef = useRef<Particle[]>([]);
    const rafIdRef = useRef<number | null>(null);
    const timersRef = useRef<number[]>([]);
    const enabledRef = useRef(enabled);
    enabledRef.current = enabled;

    const resizeCanvas = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = window.innerWidth;
      const height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    const startLoop = () => {
      if (rafIdRef.current !== null) return;
      let lastTs = performance.now();

      const step = (now: number) => {
        const canvas = canvasRef.current;
        if (!canvas) {
          rafIdRef.current = null;
          return;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          rafIdRef.current = null;
          return;
        }

        const dt = Math.min(0.05, Math.max(0.008, (now - lastTs) / 1000));
        lastTs = now;

        const width = window.innerWidth;
        const height = window.innerHeight;
        ctx.clearRect(0, 0, width, height);

        const particles = particlesRef.current;
        const next: Particle[] = [];

        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          p.life += dt;
          if (p.life >= p.maxLife) continue;

          p.vx *= Math.pow(p.drag, dt * 60);
          p.vy = p.vy * Math.pow(p.drag, dt * 60) + p.gravity * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rotation += p.rotationSpeed * dt;

          const progress = p.life / p.maxLife;
          const fade = progress > 0.65 ? Math.max(0, 1 - (progress - 0.65) / 0.35) : 1;
          ctx.globalAlpha = p.alpha * fade;

          if (p.shape === 'confetti') {
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rotation);
            const flip = Math.cos(p.life * 8 + p.rotation);
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.size * 0.5, -p.size * 0.28 * flip, p.size, Math.max(1.5, p.size * 0.55));
            ctx.restore();
          } else if (p.shape === 'star') {
            drawFivePointStar(ctx, p.x, p.y, p.size, p.rotation, p.color);
          } else {
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fillStyle = p.color;
            ctx.fill();
          }

          next.push(p);
        }

        ctx.globalAlpha = 1;
        particlesRef.current = next;

        if (next.length > 0 && enabledRef.current) {
          rafIdRef.current = window.requestAnimationFrame(step);
        } else {
          ctx.clearRect(0, 0, width, height);
          particlesRef.current = [];
          rafIdRef.current = null;
        }
      };

      rafIdRef.current = window.requestAnimationFrame(step);
    };

    const spawnBurst = (x: number, y: number, intensity: 'soft' | 'grand') => {
      if (!enabledRef.current) return;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

      resizeCanvas();
      const count = intensity === 'grand' ? 78 : 34;
      const particles = particlesRef.current;

      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const speed =
          intensity === 'grand'
            ? 140 + Math.random() * 440
            : 95 + Math.random() * 270;
        const roll = Math.random();
        const shape: Particle['shape'] =
          roll > 0.72 ? 'star' : roll > 0.32 ? 'confetti' : 'spark';
        const palette = shape === 'spark' ? GOLD_SPARK_PALETTE : FESTIVE_PALETTE;
        const color = palette[Math.floor(Math.random() * palette.length)];

        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (intensity === 'grand' ? 140 : 85),
          gravity: shape === 'confetti' ? 320 : 210,
          drag: shape === 'confetti' ? 0.975 : 0.962,
          size:
            shape === 'confetti'
              ? 6 + Math.random() * 5.5
              : shape === 'star'
                ? 4.2 + Math.random() * 4.5
                : 1.8 + Math.random() * 2.4,
          rotation: Math.random() * Math.PI * 2,
          rotationSpeed: (Math.random() - 0.5) * 8,
          color,
          alpha: 0.95,
          life: 0,
          maxLife: intensity === 'grand' ? 1.55 + Math.random() * 0.9 : 1.05 + Math.random() * 0.55,
          shape,
        });
      }

      if (particles.length > 420) {
        particlesRef.current = particles.slice(particles.length - 420);
      }
      startLoop();
    };

    useImperativeHandle(ref, () => ({
      triggerBurst(clientX: number, clientY: number, intensity = 'soft') {
        spawnBurst(clientX, clientY, intensity);
      },
      triggerGrandFinale() {
        if (!enabledRef.current) return;
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        const w = window.innerWidth;
        const h = window.innerHeight;
        const shots: Array<[number, number, number]> = [
          [w * 0.5, h * 0.34, 0],
          [w * 0.24, h * 0.3, 210],
          [w * 0.76, h * 0.3, 390],
          [w * 0.38, h * 0.24, 620],
          [w * 0.62, h * 0.24, 800],
        ];
        for (const [sx, sy, delay] of shots) {
          const id = window.setTimeout(() => {
            spawnBurst(sx, sy, 'grand');
          }, delay);
          timersRef.current.push(id);
        }
      },
    }));

    useEffect(() => {
      resizeCanvas();
      window.addEventListener('resize', resizeCanvas);
      return () => {
        window.removeEventListener('resize', resizeCanvas);
        if (rafIdRef.current !== null) {
          window.cancelAnimationFrame(rafIdRef.current);
        }
        for (const id of timersRef.current) {
          window.clearTimeout(id);
        }
        timersRef.current = [];
      };
    }, []);

    return (
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 z-[130] pointer-events-none"
      />
    );
  }
);
