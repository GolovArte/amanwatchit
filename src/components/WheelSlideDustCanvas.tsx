import React, { useEffect, useRef } from 'react';

export interface WheelSlideDustCanvasProps {
  /** Increment to trigger a directional flying sand, pebbles, stones, and dust burst. */
  burstTrigger: number;
  /** Direction the wheel is sliding ('to-center' sprays debris leftward; 'to-left' sprays rightward). */
  direction: 'to-center' | 'to-left';
  className?: string;
}

interface StoneParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  vAngle: number;
  sides: number;
  radii: number[];
  color: string;
  highlight: string;
  alpha: number;
  life: number;
  maxLife: number;
  bounces: number;
}

interface SandParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface DustPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
}

const STONE_PALETTE = [
  { fill: '#575047', hi: '#8C8173' },
  { fill: '#6E6254', hi: '#A89882' },
  { fill: '#453F38', hi: '#786E62' },
  { fill: '#827158', hi: '#C2AA85' },
] as const;

const SAND_COLORS = ['#E8CA8C', '#D4AE6A', '#B8955A', '#F2DFB6', '#9C825B'] as const;
const DUST_COLORS = ['196, 170, 128', '166, 146, 114', '214, 186, 138', '132, 118, 98'] as const;

/**
 * 60fps HTML5 Canvas particle burst simulating heavy stone/sand/dust kicked up
 * when the auction wheel slides across the stage floor to center and back.
 */
export const WheelSlideDustCanvas: React.FC<WheelSlideDustCanvasProps> = ({
  burstTrigger,
  direction,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastTriggerRef = useRef<number>(0);

  useEffect(() => {
    if (burstTrigger <= 0 || burstTrigger === lastTriggerRef.current) return;
    lastTriggerRef.current = burstTrigger;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const width = Math.max(320, rect.width);
    const height = Math.max(180, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Spray trails opposite to wheel travel direction, with secondary plume ahead
    const sprayDir = direction === 'to-center' ? -1 : 1;
    const floorY = height - 18;
    const originCenterX = direction === 'to-center' ? width * 0.44 : width * 0.56;

    const stones: StoneParticle[] = [];
    const sands: SandParticle[] = [];
    const puffs: DustPuff[] = [];

    // 1. Tumbling angular pebbles & stones
    for (let i = 0; i < 24; i += 1) {
      const palette = STONE_PALETTE[i % STONE_PALETTE.length];
      const sides = 5 + (i % 3);
      const radii: number[] = [];
      for (let s = 0; s < sides; s += 1) {
        radii.push(0.68 + Math.random() * 0.46);
      }
      const isTrailing = i < 19;
      const dir = isTrailing ? sprayDir : -sprayDir;
      const speedX = isTrailing ? 140 + Math.random() * 340 : 60 + Math.random() * 140;
      stones.push({
        x: originCenterX + (Math.random() - 0.5) * (width * 0.34),
        y: floorY - Math.random() * 20,
        vx: dir * speedX,
        vy: -(180 + Math.random() * 340),
        size: 3.5 + Math.random() * 6.5,
        angle: Math.random() * Math.PI * 2,
        vAngle: dir * (4 + Math.random() * 10),
        sides,
        radii,
        color: palette.fill,
        highlight: palette.hi,
        alpha: 1,
        life: 0,
        maxLife: 0.78 + Math.random() * 0.55,
        bounces: 0,
      });
    }

    // 2. Dense directional sand & grit spray
    for (let i = 0; i < 95; i += 1) {
      const isTrailing = i < 78;
      const dir = isTrailing ? sprayDir : -sprayDir;
      const speedX = isTrailing ? 120 + Math.random() * 440 : 40 + Math.random() * 170;
      sands.push({
        x: originCenterX + (Math.random() - 0.5) * (width * 0.42),
        y: floorY - Math.random() * 26,
        vx: dir * speedX,
        vy: -(80 + Math.random() * 290),
        size: 1.4 + Math.random() * 2.6,
        color: SAND_COLORS[i % SAND_COLORS.length],
        life: 0,
        maxLife: 0.52 + Math.random() * 0.62,
      });
    }

    // 3. Billowing warm dust clouds along the floor scrape path
    for (let i = 0; i < 28; i += 1) {
      const spreadT = i / 27;
      const startX =
        direction === 'to-center'
          ? width * (0.24 + spreadT * 0.46)
          : width * (0.76 - spreadT * 0.46);
      puffs.push({
        x: startX + (Math.random() - 0.5) * 44,
        y: floorY - 6 - Math.random() * 36,
        vx: sprayDir * (35 + Math.random() * 115),
        vy: -(18 + Math.random() * 58),
        radius: 16 + Math.random() * 20,
        maxRadius: 58 + Math.random() * 64,
        color: DUST_COLORS[i % DUST_COLORS.length],
        alpha: 0.24 + Math.random() * 0.22,
        life: -(spreadT * 0.22), // staggered ignition along the slide trail!
        maxLife: 0.9 + Math.random() * 0.55,
      });
    }

    let rafId = 0;
    let lastTs = performance.now();
    const GRAVITY = 1080;

    const frame = (now: number) => {
      const dt = Math.min(0.04, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;

      ctx.clearRect(0, 0, width, height);
      let aliveCount = 0;

      // Render billowing dust puffs first (background layer)
      for (const p of puffs) {
        p.life += dt;
        if (p.life < 0) {
          aliveCount += 1;
          continue;
        }
        if (p.life >= p.maxLife) continue;
        aliveCount += 1;

        const progress = p.life / p.maxLife;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.pow(0.28, dt);
        p.vy *= Math.pow(0.45, dt);

        const currentRadius = p.radius + (p.maxRadius - p.radius) * Math.pow(progress, 0.55);
        const fadeIn = Math.min(1, progress / 0.16);
        const fadeOut = Math.pow(1 - progress, 1.45);
        const a = p.alpha * fadeIn * fadeOut;

        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, currentRadius);
        grad.addColorStop(0, `rgba(${p.color}, ${a.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(${p.color}, ${(a * 0.45).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${p.color}, 0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, currentRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Render flying sand grains
      for (const s of sands) {
        s.life += dt;
        if (s.life >= s.maxLife) continue;
        aliveCount += 1;

        s.vy += GRAVITY * 0.85 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= Math.pow(0.45, dt);

        if (s.y > floorY) {
          s.y = floorY;
          s.vy *= -0.22;
          s.vx *= 0.65;
        }

        const progress = s.life / s.maxLife;
        ctx.globalAlpha = Math.max(0, 1 - Math.pow(progress, 1.5));
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Render tumbling angular stones & pebbles
      for (const st of stones) {
        st.life += dt;
        if (st.life >= st.maxLife) continue;
        aliveCount += 1;

        st.vy += GRAVITY * dt;
        st.x += st.vx * dt;
        st.y += st.vy * dt;
        st.angle += st.vAngle * dt;

        if (st.y > floorY) {
          st.y = floorY;
          if (st.bounces < 2 && Math.abs(st.vy) > 65) {
            st.vy *= -0.36;
            st.vx *= 0.68;
            st.vAngle *= 0.62;
            st.bounces += 1;
          } else {
            st.vy = 0;
            st.vx *= Math.pow(0.08, dt);
            st.vAngle *= Math.pow(0.1, dt);
          }
        }

        const progress = st.life / st.maxLife;
        const alpha = progress > 0.72 ? Math.max(0, 1 - (progress - 0.72) / 0.28) : 1;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(st.x, st.y);
        ctx.rotate(st.angle);

        ctx.beginPath();
        for (let k = 0; k < st.sides; k += 1) {
          const a = (k / st.sides) * Math.PI * 2;
          const r = st.size * st.radii[k];
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = st.color;
        ctx.fill();

        // Crisp sandstone top facet glint
        ctx.strokeStyle = st.highlight;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      ctx.globalAlpha = 1;

      if (aliveCount > 0) {
        rafId = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, width, height);
    };
  }, [burstTrigger, direction]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    />
  );
};
