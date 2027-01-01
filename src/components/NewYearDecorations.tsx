import React, { useEffect, useRef } from 'react';

interface Snowflake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  driftAmp: number;
  driftFreq: number;
  phase: number;
  opacity: number;
  rotation: number;
  rotationSpeed: number;
  isCrystal: boolean;
  tint: 'snow' | 'ice' | 'gold';
}

function drawCrystalFlake(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rotation: number,
  color: string
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(0.7, r * 0.16);
  ctx.lineCap = 'round';

  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    // Tiny side crystal branches
    ctx.moveTo(0, -r * 0.56);
    ctx.lineTo(-r * 0.28, -r * 0.78);
    ctx.moveTo(0, -r * 0.56);
    ctx.lineTo(r * 0.28, -r * 0.78);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Full-viewport gentle falling snow canvas overlay.
 * Strictly pointer-events-none, pauses when tab is hidden, respects prefers-reduced-motion.
 */
export function NewYearSnowOverlay() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReduced = reducedMotionQuery.matches;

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

    const getTargetFlakeCount = (viewportWidth: number) => {
      if (viewportWidth < 640) {
        return Math.min(18, Math.max(12, Math.floor(viewportWidth / 28)));
      }
      if (viewportWidth < 1024) {
        return Math.min(36, Math.max(22, Math.floor(viewportWidth / 28)));
      }
      return Math.min(82, Math.max(38, Math.floor(viewportWidth / 22)));
    };

    const createFlake = (idx: number): Snowflake => {
      const isCrystal = idx % 5 === 0;
      const depth = 0.35 + Math.random() * 0.85;
      const tintRoll = Math.random();
      const tint: Snowflake['tint'] =
        tintRoll > 0.86 ? 'gold' : tintRoll > 0.58 ? 'ice' : 'snow';

      return {
        x: Math.random() * width,
        y: Math.random() * height,
        radius: isCrystal ? 3.4 + depth * 3.1 : 1.1 + depth * 2.1,
        speedY: (0.28 + depth * 0.65) * (isCrystal ? 0.82 : 1),
        driftAmp: 0.22 + Math.random() * 0.55,
        driftFreq: 0.004 + Math.random() * 0.009,
        phase: Math.random() * Math.PI * 2,
        opacity: isCrystal ? 0.24 + depth * 0.3 : 0.2 + depth * 0.45,
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.012,
        isCrystal,
        tint,
      };
    };

    const flakes: Snowflake[] = Array.from({ length: getTargetFlakeCount(width) }, (_, idx) =>
      createFlake(idx)
    );

    const syncFlakeCount = () => {
      const targetCount = getTargetFlakeCount(width);
      if (flakes.length > targetCount) {
        flakes.length = targetCount;
      } else {
        while (flakes.length < targetCount) {
          flakes.push(createFlake(flakes.length));
        }
      }
    };

    const getColor = (tint: Snowflake['tint'], alpha: number) => {
      if (tint === 'gold') return `rgba(244, 214, 138, ${alpha})`;
      if (tint === 'ice') return `rgba(204, 229, 255, ${alpha})`;
      return `rgba(245, 243, 238, ${alpha})`;
    };

    const drawFrame = (time: number, advance: boolean) => {
      ctx.clearRect(0, 0, width, height);
      const isMobile = width < 640;
      const speedScale = isMobile ? 0.72 : 1;
      const opacityScale = isMobile ? 0.82 : 1;

      for (const f of flakes) {
        if (advance) {
          f.y += f.speedY * speedScale;
          f.x += Math.sin(time * f.driftFreq * 0.08 + f.phase) * f.driftAmp * speedScale;
          f.rotation += f.rotationSpeed * speedScale;

          if (f.y > height + 16) {
            f.y = -14;
            f.x = Math.random() * width;
          }
          if (f.x > width + 16) f.x = -14;
          if (f.x < -16) f.x = width + 14;
        }

        const color = getColor(f.tint, f.opacity * opacityScale);
        if (f.isCrystal) {
          drawCrystalFlake(ctx, f.x, f.y, f.radius, f.rotation, color);
        } else {
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
        }
      }
    };

    let rafId = 0;
    let retroPaused = document.documentElement.getAttribute('data-retro-playing') === 'true';
    let pendingResize = false;

    const shouldRunLoop = () => !prefersReduced && !retroPaused && !document.hidden;

    const stopLoop = () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = (now: number) => {
      rafId = 0;
      if (!shouldRunLoop()) return;
      drawFrame(now, true);
      rafId = window.requestAnimationFrame(tick);
    };

    const syncLoopState = () => {
      if (!retroPaused && pendingResize) {
        pendingResize = false;
        resize();
        syncFlakeCount();
      }
      if (shouldRunLoop()) {
        if (rafId === 0) {
          rafId = window.requestAnimationFrame(tick);
        }
      } else {
        stopLoop();
        if (prefersReduced && !retroPaused) {
          drawFrame(0, false);
        }
      }
    };

    syncLoopState();

    const handleMotionChange = (e: MediaQueryListEvent) => {
      prefersReduced = e.matches;
      syncLoopState();
    };

    const handleRetroPlayingChange = (e: Event) => {
      const detail = (e as CustomEvent<{ playing?: boolean }>).detail;
      retroPaused =
        typeof detail?.playing === 'boolean'
          ? detail.playing
          : document.documentElement.getAttribute('data-retro-playing') === 'true';
      syncLoopState();
    };

    const handleVisibilityChange = () => {
      syncLoopState();
    };

    const handleResize = () => {
      if (retroPaused) {
        pendingResize = true;
        return;
      }
      resize();
      syncFlakeCount();
      if (prefersReduced) {
        drawFrame(0, false);
      }
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('retro-emulator:playing-change', handleRetroPlayingChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    reducedMotionQuery.addEventListener('change', handleMotionChange);

    return () => {
      stopLoop();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('retro-emulator:playing-change', handleRetroPlayingChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      reducedMotionQuery.removeEventListener('change', handleMotionChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-retro-pause-bg="true"
      className="pointer-events-none fixed inset-0 z-[35] select-none"
    />
  );
}

/**
 * Subtle winter night radial aurora & frosty corner glow.
 * Pure atmospheric background tint; does not affect text contrast.
 */
export function NewYearAmbientBackdrop() {
  return (
    <div
      aria-hidden="true"
      data-retro-pause-bg="true"
      className="pointer-events-none page-backdrop-fixed z-0 select-none overflow-hidden"
    >
      <div className="absolute -top-32 left-1/4 w-[44rem] h-[22rem] rounded-full bg-[#1E3A5F]/18 blur-[120px]" />
      <div className="absolute -top-28 right-1/6 w-[34rem] h-[20rem] rounded-full bg-[#D4A853]/10 blur-[110px]" />
      <div className="absolute bottom-0 left-0 right-0 h-44 bg-gradient-to-t from-[#0E1826]/35 to-transparent" />
    </div>
  );
}

/**
 * Handcrafted crimson velvet Santa hat perched over the first letter of the brand wordmark.
 */
export function SantaHatLogoAccent() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 44 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="pointer-events-none select-none absolute -top-[13px] -left-[11px] w-[28px] h-[25px] -rotate-[15deg] drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
    >
      <defs>
        <linearGradient id="ny-hat-red" x1="8" y1="6" x2="34" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EF4444" />
          <stop offset="52%" stopColor="#C81E1E" />
          <stop offset="100%" stopColor="#7F1D1D" />
        </linearGradient>
        <linearGradient id="ny-hat-fur" x1="6" y1="26" x2="32" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#F1EFEA" />
          <stop offset="100%" stopColor="#D6D3CB" />
        </linearGradient>
      </defs>

      {/* Main velvet cap cone curving to the right */}
      <path
        d="M8.5 27.5C9.2 17 15.8 7.5 24.5 6.8C30.8 6.3 35.6 10.6 38.2 16.2C33.4 15.6 29.8 18.2 27.8 22.8C26.7 25.4 27 27.2 28.4 28.2L8.5 27.5Z"
        fill="url(#ny-hat-red)"
      />
      {/* Subtle velvet specular crease */}
      <path
        d="M14.5 23.5C15.8 16.5 20.5 11.2 26.8 10.2"
        stroke="#FCA5A5"
        strokeOpacity="0.45"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      {/* Soft fur brim */}
      <rect
        x="5"
        y="25.5"
        width="25"
        height="7.5"
        rx="3.75"
        fill="url(#ny-hat-fur)"
      />
      <path
        d="M8 28.3C12 27.4 22 27.4 27 28.4"
        stroke="#FFFFFF"
        strokeOpacity="0.7"
        strokeWidth="1"
        strokeLinecap="round"
      />
      {/* Gently swaying pom-pom */}
      <g className="ny-hat-pom">
        <circle cx="38.2" cy="17.8" r="4.3" fill="url(#ny-hat-fur)" />
        <circle cx="37.2" cy="16.5" r="1.4" fill="#FFFFFF" fillOpacity="0.8" />
      </g>
    </svg>
  );
}

const GARLAND_BULBS: Array<{
  color: string;
  glow: string;
  delay: string;
  duration: string;
}> = [
  { color: '#F5D076', glow: 'rgba(245, 208, 118, 0.72)', delay: '0s', duration: '3.2s' },
  { color: '#EF4444', glow: 'rgba(239, 68, 68, 0.65)', delay: '0.7s', duration: '3.8s' },
  { color: '#93C5FD', glow: 'rgba(147, 197, 253, 0.68)', delay: '1.4s', duration: '3.4s' },
  { color: '#34D399', glow: 'rgba(52, 211, 153, 0.6)', delay: '0.4s', duration: '4.1s' },
  { color: '#F5D076', glow: 'rgba(245, 208, 118, 0.72)', delay: '1.9s', duration: '3.5s' },
  { color: '#FB7185', glow: 'rgba(251, 113, 133, 0.62)', delay: '1.1s', duration: '3.9s' },
];

/**
 * Delicate warm fairy-lights garland draped along the bottom edge of the sticky header.
 * Zero added header height; overflows softly beneath the hairline border.
 */
export function NewYearHeaderGarland() {
  const bulbs = Array.from({ length: 24 }, (_, idx) => {
    const spec = GARLAND_BULBS[idx % GARLAND_BULBS.length];
    return { id: idx, ...spec };
  });

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-x-0 -bottom-[11px] h-[14px] overflow-hidden"
    >
      {/* Draped fine wire */}
      <svg
        viewBox="0 0 1200 14"
        preserveAspectRatio="none"
        className="w-full h-[9px] text-white/15"
        fill="none"
      >
        <path
          d="M0 1 Q 50 11 100 1 T 200 1 T 300 1 T 400 1 T 500 1 T 600 1 T 700 1 T 800 1 T 900 1 T 1000 1 T 1100 1 T 1200 1"
          stroke="currentColor"
          strokeWidth="1.2"
        />
      </svg>

      {/* Twinkling miniature glass bulbs */}
      <div className="absolute inset-x-0 top-[2px] flex items-start justify-around px-3">
        {bulbs.map((bulb, idx) => (
          <span
            key={bulb.id}
            className={`relative flex flex-col items-center ${idx % 2 === 1 ? 'mt-[3px]' : 'mt-[1px]'} ${
              idx >= 12 ? 'hidden sm:flex' : 'flex'
            }`}
          >
            {/* Tiny metallic socket */}
            <span className="w-[3px] h-[2px] rounded-t-[1px] bg-[#52525B]" />
            {/* Glowing bulb */}
            <span
              className="ny-garland-bulb w-[5px] h-[7px] rounded-full"
              style={{
                backgroundColor: bulb.color,
                boxShadow: `0 0 8px 1px ${bulb.glow}`,
                animationDelay: bulb.delay,
                animationDuration: bulb.duration,
              }}
            />
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * Tiny crystalline snowflake ornament for the footer brand signature.
 */
export function NewYearSnowflakeIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07" />
      <path d="M12 5l2-2M12 5l-2-2M12 19l2 2M12 19l-2 2M5 12l-2-2M5 12l-2 2M19 12l2-2M19 12l2 2" />
    </svg>
  );
}
