import React, { useEffect, useRef, useState } from 'react';
import type { LuckyMultiplier } from '../types';
import { UGOLYOK_V2_FINISH_SPRITE_URLS } from '../features/dev/ugolyokAssets';
import { quantizeMsTo24Fps } from '../features/mascot/mascotTypes';
import { useMascotEnabled } from '../features/mascot/useMascotEnabled';

interface UgolyokRouletteFinishProps {
  phase: 'spinning' | 'revealed';
  multiplier: LuckyMultiplier;
}

const PRELOAD_URLS = Object.values(UGOLYOK_V2_FINISH_SPRITE_URLS);
const preloadedImages: HTMLImageElement[] = [];

function ensurePreloaded() {
  if (typeof window === 'undefined' || preloadedImages.length > 0) return;
  for (const url of PRELOAD_URLS) {
    const img = new Image();
    img.decoding = 'sync';
    img.src = url;
    preloadedImages.push(img);
  }
}

interface ConfettiPiece {
  angleDeg: number;
  speed: number;
  size: number;
  color: string;
  phase: number;
  spin: number;
}

const JACKPOT_CONFETTI: ConfettiPiece[] = [
  { angleDeg: -145, speed: 46, size: 5, color: '#FCE199', phase: 0.0, spin: 1 },
  { angleDeg: -115, speed: 54, size: 4, color: '#F59E0B', phase: 0.14, spin: -1 },
  { angleDeg: -85, speed: 58, size: 5, color: '#FFF7D6', phase: 0.28, spin: 1 },
  { angleDeg: -55, speed: 52, size: 4, color: '#D4A853', phase: 0.42, spin: -1 },
  { angleDeg: -32, speed: 44, size: 5, color: '#FBBF24', phase: 0.56, spin: 1 },
  { angleDeg: -162, speed: 38, size: 4, color: '#FB7185', phase: 0.68, spin: -1 },
  { angleDeg: -18, speed: 40, size: 4, color: '#34D399', phase: 0.8, spin: 1 },
  { angleDeg: -102, speed: 48, size: 4, color: '#FDE68A', phase: 0.9, spin: -1 },
];

const TRIPLE_CONFETTI: ConfettiPiece[] = [
  { angleDeg: -140, speed: 36, size: 4, color: '#FCD34D', phase: 0.05, spin: 1 },
  { angleDeg: -105, speed: 42, size: 4, color: '#F59E0B', phase: 0.25, spin: -1 },
  { angleDeg: -72, speed: 40, size: 4, color: '#FEF08A', phase: 0.48, spin: 1 },
  { angleDeg: -38, speed: 34, size: 4, color: '#D4A853', phase: 0.72, spin: -1 },
];

const DOUBLE_SPARKLES = [
  { x: -24, y: -56, delay: 0.0, size: 8, color: '#6EE7B7' },
  { x: 26, y: -62, delay: 0.35, size: 7, color: '#FCD34D' },
  { x: -30, y: -32, delay: 0.65, size: 6, color: '#A7F3D0' },
  { x: 30, y: -38, delay: 0.85, size: 6, color: '#FDE68A' },
];

function getFinishGlowClass(phase: 'spinning' | 'revealed', multiplier: LuckyMultiplier): string {
  if (phase === 'spinning') return 'bg-[#D4A853]/30';
  switch (multiplier) {
    case 0:
      return 'bg-red-500/35';
    case 0.5:
      return 'bg-orange-400/35';
    case 0.75:
      return 'bg-yellow-400/30';
    case 1:
      return 'bg-white/15';
    case 2:
      return 'bg-emerald-400/40';
    case 3:
      return 'bg-amber-400/45';
    case 4:
      return 'bg-[#FCE199]/60';
  }
}

export function UgolyokRouletteFinish({ phase, multiplier }: UgolyokRouletteFinishProps) {
  const { ugolyokEnabled: enabled, prefersReducedMotion } = useMascotEnabled();
  const actorRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const haloRef = useRef<HTMLDivElement | null>(null);
  const soulRef = useRef<HTMLDivElement | null>(null);
  const sweatRef = useRef<HTMLDivElement | null>(null);
  const dotsRef = useRef<HTMLDivElement | null>(null);
  const panicLeftRef = useRef<HTMLDivElement | null>(null);
  const panicRightRef = useRef<HTMLDivElement | null>(null);
  const sparkleRefs = useRef<(HTMLDivElement | null)[]>([]);
  const confettiRefs = useRef<(HTMLDivElement | null)[]>([]);

  const stateKey = phase === 'spinning' ? 'spinning' : `mult_${multiplier}`;
  const stateStartMsRef = useRef<number>(0);
  const [signFrame, setSignFrame] = useState<0 | 1>(0);

  useEffect(() => {
    if (!enabled) return;
    ensurePreloaded();
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    stateStartMsRef.current = quantizeMsTo24Fps(performance.now());
    setSignFrame(0);

    const actorEl = actorRef.current;
    if (!actorEl) return;

    const resetTransform = () => {
      const flip = phase === 'spinning' ? -1 : 1;
      actorEl.style.transform = `translate3d(0px, 0px, 0) scaleX(${flip})`;
      if (shadowRef.current) {
        shadowRef.current.style.transform = 'scaleX(1)';
        shadowRef.current.style.opacity = '0.55';
      }
    };

    if (prefersReducedMotion) {
      resetTransform();
      return;
    }

    let rafId = 0;
    let disposed = false;
    let hiddenAtMs: number | null = null;
    let lastSignToggle = 0;

    const tick = (now: number) => {
      if (disposed || (typeof document !== 'undefined' && document.hidden)) {
        rafId = 0;
        return;
      }
      const steppedNow = quantizeMsTo24Fps(now);
      const elapsedSec = Math.max(0, (steppedNow - stateStartMsRef.current) / 1000);

      let tx = 0;
      let ty = 0;
      let rot = 0;
      let sx = 1;
      let sy = 1;
      let shadowScale = 1;
      let shadowOpacity = 0.55;

      if (phase === 'spinning') {
        // Eagerly leaning left toward Snezhok & waving the checkered flag
        const wave = elapsedSec * 9.5;
        const hop = Math.abs(Math.sin(wave * 0.5));
        tx = -2 + Math.sin(wave * 0.5) * 2.2;
        ty = -hop * 5.5;
        rot = -4.5 + Math.sin(wave) * 5.2;
        sx = -1 * (1 + Math.sin(wave) * 0.025);
        sy = 1 - Math.sin(wave) * 0.025;
        shadowScale = 1 - hop * 0.16;
        shadowOpacity = 0.55 - hop * 0.12;
      } else if (multiplier === 0) {
        // Dramatic fall to knees + comic despair tremble + rising soul puff
        const dropT = Math.min(1, elapsedSec / 0.22);
        const dropBounce = dropT < 1 ? (1 - dropT) * -14 : 0;
        const panicShake = elapsedSec < 0.7 ? Math.sin(elapsedSec * 44) * 3.2 * (1 - elapsedSec / 0.7) : 0;
        const sobHeave = Math.sin(elapsedSec * 6.4);
        tx = panicShake;
        ty = dropBounce + Math.abs(sobHeave) * 1.4;
        rot = panicShake * 0.6 + Math.sin(elapsedSec * 3.2) * 1.2;
        sx = 1 + sobHeave * 0.025;
        sy = 1 - sobHeave * 0.032;
        shadowScale = 1.08 + Math.abs(sobHeave) * 0.04;
        shadowOpacity = 0.62;

        if (soulRef.current) {
          const soulCycle = (elapsedSec * 0.55) % 1;
          const rise = soulCycle * 30;
          const sway = Math.sin(elapsedSec * 5.2) * 5;
          const alpha = soulCycle < 0.2 ? soulCycle / 0.2 : Math.max(0, 1 - (soulCycle - 0.2) / 0.8);
          soulRef.current.style.transform = `translate3d(${sway.toFixed(1)}px, ${(-rise).toFixed(1)}px, 0) scale(${(0.75 + soulCycle * 0.35).toFixed(2)})`;
          soulRef.current.style.opacity = (alpha * 0.85).toFixed(2);
        }
      } else if (multiplier === 0.5) {
        // Nervous shivering knee wobble + sliding blue sweat drop
        const shiver = Math.sin(elapsedSec * 28) * 1.3;
        const duck = Math.sin(elapsedSec * 4.5);
        tx = shiver;
        ty = 2 + duck * 2.1;
        rot = Math.sin(elapsedSec * 6.2) * 3.4;
        sx = 1 + duck * 0.022;
        sy = 1 - duck * 0.028;
        shadowScale = 0.98 + duck * 0.05;

        if (sweatRef.current) {
          const dropCycle = (elapsedSec * 0.85) % 1;
          const dropY = dropCycle * 14;
          const dropAlpha = dropCycle < 0.15 ? dropCycle / 0.15 : dropCycle > 0.78 ? (1 - dropCycle) / 0.22 : 1;
          sweatRef.current.style.transform = `translate3d(0px, ${dropY.toFixed(1)}px, 0) scale(${(0.85 + dropCycle * 0.2).toFixed(2)})`;
          sweatRef.current.style.opacity = dropAlpha.toFixed(2);
        }
      } else if (multiplier === 0.75) {
        // Startled "almost tripped!" hop & wobble recovery
        const cycle = elapsedSec % 1.85;
        let hop = 0;
        let tilt = 0;
        if (cycle < 0.48) {
          const p = cycle / 0.48;
          hop = Math.sin(p * Math.PI) * 10;
          tilt = Math.sin(p * Math.PI * 2) * 8;
        } else {
          tilt = Math.sin((cycle - 0.48) * 7.5) * 2.2 * Math.max(0, 1 - (cycle - 0.48) / 0.8);
        }
        tx = Math.sin(elapsedSec * 5.2) * 1.8;
        ty = -hop;
        rot = tilt;
        sx = 1 + (hop > 0 ? -0.03 : 0.02);
        sy = 1 + (hop > 0 ? 0.04 : -0.02);
        shadowScale = Math.max(0.65, 1 - hop * 0.028);
        shadowOpacity = Math.max(0.28, 0.55 - hop * 0.02);

        const panicVis = cycle < 0.42 ? Math.sin((cycle / 0.42) * Math.PI) : 0;
        if (panicLeftRef.current) {
          panicLeftRef.current.style.opacity = panicVis.toFixed(2);
          panicLeftRef.current.style.transform = `translate3d(${(-4 * panicVis).toFixed(1)}px, ${(-4 * panicVis).toFixed(1)}px, 0) rotate(-18deg)`;
        }
        if (panicRightRef.current) {
          panicRightRef.current.style.opacity = panicVis.toFixed(2);
          panicRightRef.current.style.transform = `translate3d(${(4 * panicVis).toFixed(1)}px, ${(-4 * panicVis).toFixed(1)}px, 0) rotate(18deg)`;
        }
      } else if (multiplier === 1) {
        // Deadpan slow shrug + subtle floating dot-ellipses
        const shrugWave = Math.sin(elapsedSec * 3.1);
        const lift = Math.max(0, shrugWave) * 3.5;
        ty = -lift;
        rot = Math.sin(elapsedSec * 1.55) * 1.8;
        sx = 1 - Math.max(0, shrugWave) * 0.015;
        sy = 1 + Math.max(0, shrugWave) * 0.03;
        shadowScale = 1 - lift * 0.025;

        if (dotsRef.current) {
          const children = dotsRef.current.children;
          for (let i = 0; i < children.length; i++) {
            const dotEl = children[i] as HTMLElement;
            const dPhase = (elapsedSec * 0.9 - i * 0.22 + 10) % 1;
            const opacity = dPhase < 0.25 ? dPhase / 0.25 : dPhase > 0.72 ? (1 - dPhase) / 0.28 : 1;
            const dy = -Math.sin(dPhase * Math.PI) * 3;
            dotEl.style.opacity = (opacity * 0.85).toFixed(2);
            dotEl.style.transform = `translate3d(0px, ${dy.toFixed(1)}px, 0)`;
          }
        }
      } else if (multiplier === 2) {
        // Cheerful bouncy victory hop + twinkling emerald/gold sparkles
        const beat = elapsedSec * 7.2;
        const hop = Math.abs(Math.sin(beat));
        const sway = Math.sin(beat * 0.5);
        tx = sway * 4;
        ty = -hop * 9.5;
        rot = sway * 5.8;
        sx = hop < 0.16 ? 1.07 : 0.97;
        sy = hop < 0.16 ? 0.92 : 1.04;
        shadowScale = Math.max(0.68, 1 - hop * 0.28);
        shadowOpacity = Math.max(0.3, 0.55 - hop * 0.2);

        DOUBLE_SPARKLES.forEach((sp, i) => {
          const el = sparkleRefs.current[i];
          if (!el) return;
          const p = (elapsedSec * 0.95 + sp.delay) % 1;
          const alpha = Math.sin(p * Math.PI);
          const scale = 0.45 + alpha * 0.7;
          el.style.opacity = alpha.toFixed(2);
          el.style.transform = `translate3d(0px, ${(-p * 12).toFixed(1)}px, 0) scale(${scale.toFixed(2)}) rotate(${(p * 65).toFixed(0)}deg)`;
        });
      } else if (multiplier === 3) {
        // Alternating bouncy chalkboard cheer (sign_a <-> sign_b) + amber confetti
        const frameIdx: 0 | 1 = Math.floor(elapsedSec / 0.24) % 2 === 0 ? 0 : 1;
        if (frameIdx !== lastSignToggle) {
          lastSignToggle = frameIdx;
          setSignFrame(frameIdx);
        }
        const hop = Math.abs(Math.sin(elapsedSec * 6.5));
        const sway = Math.sin(elapsedSec * 3.25);
        tx = sway * 3;
        ty = -hop * 8.5;
        rot = sway * 4.5;
        sx = hop < 0.15 ? 1.06 : 0.98;
        sy = hop < 0.15 ? 0.94 : 1.03;
        shadowScale = Math.max(0.7, 1 - hop * 0.24);
        shadowOpacity = Math.max(0.32, 0.55 - hop * 0.18);

        TRIPLE_CONFETTI.forEach((piece, i) => {
          const el = confettiRefs.current[i];
          if (!el) return;
          const p = (elapsedSec * 0.8 + piece.phase) % 1;
          const rad = (piece.angleDeg * Math.PI) / 180;
          const dist = Math.sin(p * Math.PI * 0.85) * piece.speed;
          const cx = Math.cos(rad) * dist;
          const cy = Math.sin(rad) * dist + p * p * 28;
          const alpha = p < 0.15 ? p / 0.15 : Math.max(0, 1 - (p - 0.15) / 0.85);
          el.style.opacity = alpha.toFixed(2);
          el.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) rotate(${(p * 320 * piece.spin).toFixed(0)}deg)`;
        });
      } else {
        // ×4 JACKPOT: ecstatic soaring double-jump loop + spinning halo + confetti burst!
        const jumpBeat = elapsedSec * 6.8;
        const hop = Math.abs(Math.sin(jumpBeat));
        const burstLift = Math.max(0, Math.sin(elapsedSec * 3.4)) * 7;
        const totalLift = hop * 14 + burstLift;
        tx = Math.sin(elapsedSec * 3.4) * 3.5;
        ty = -totalLift;
        rot = Math.sin(elapsedSec * 6.8) * 6.5;
        const squash = hop < 0.14 ? 0.08 : -0.03;
        sx = 1 + squash;
        sy = 1 - squash;
        shadowScale = Math.max(0.5, 1 - totalLift * 0.024);
        shadowOpacity = Math.max(0.22, 0.58 - totalLift * 0.018);

        if (haloRef.current) {
          haloRef.current.style.transform = `translate(-50%, -50%) rotate(${(elapsedSec * 52).toFixed(1)}deg) scale(${(0.92 + Math.sin(elapsedSec * 6) * 0.1).toFixed(2)})`;
          haloRef.current.style.opacity = (0.68 + Math.sin(elapsedSec * 8) * 0.22).toFixed(2);
        }

        JACKPOT_CONFETTI.forEach((piece, i) => {
          const el = confettiRefs.current[i];
          if (!el) return;
          const p = (elapsedSec * 0.92 + piece.phase) % 1;
          const rad = (piece.angleDeg * Math.PI) / 180;
          const dist = Math.sin(p * Math.PI * 0.85) * piece.speed;
          const cx = Math.cos(rad) * dist;
          const cy = Math.sin(rad) * dist + p * p * 34;
          const alpha = p < 0.12 ? p / 0.12 : Math.max(0, 1 - (p - 0.12) / 0.88);
          el.style.opacity = alpha.toFixed(2);
          el.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) rotate(${(p * 420 * piece.spin).toFixed(0)}deg)`;
        });
      }

      actorEl.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      if (shadowRef.current) {
        shadowRef.current.style.transform = `scaleX(${shadowScale.toFixed(3)})`;
        shadowRef.current.style.opacity = shadowOpacity.toFixed(2);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (disposed || rafId !== 0) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      rafId = window.requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined' || disposed) return;
      if (document.hidden) {
        if (hiddenAtMs === null) {
          hiddenAtMs = performance.now();
        }
        stopLoop();
      } else {
        if (hiddenAtMs !== null) {
          stateStartMsRef.current += Math.max(0, performance.now() - hiddenAtMs);
          hiddenAtMs = null;
        }
        startLoop();
      }
    };

    if (typeof document !== 'undefined' && document.hidden) {
      hiddenAtMs = performance.now();
    } else {
      startLoop();
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      disposed = true;
      stopLoop();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [enabled, prefersReducedMotion, phase, multiplier, stateKey]);

  if (!enabled) return null;

  const spriteSrc = (() => {
    if (phase === 'spinning') return UGOLYOK_V2_FINISH_SPRITE_URLS.wait;
    switch (multiplier) {
      case 0:
        return UGOLYOK_V2_FINISH_SPRITE_URLS.zero;
      case 0.5:
        return UGOLYOK_V2_FINISH_SPRITE_URLS.half;
      case 0.75:
        return UGOLYOK_V2_FINISH_SPRITE_URLS.stumble;
      case 1:
        return UGOLYOK_V2_FINISH_SPRITE_URLS.shrug;
      case 2:
        return UGOLYOK_V2_FINISH_SPRITE_URLS.cheer;
      case 3:
        return signFrame === 0
          ? UGOLYOK_V2_FINISH_SPRITE_URLS.sign_a
          : UGOLYOK_V2_FINISH_SPRITE_URLS.sign_b;
      case 4:
        return UGOLYOK_V2_FINISH_SPRITE_URLS.jackpot;
    }
  })();

  const glowClass = getFinishGlowClass(phase, multiplier);
  const confettiList = phase === 'revealed' && multiplier === 4
    ? JACKPOT_CONFETTI
    : phase === 'revealed' && multiplier === 3
      ? TRIPLE_CONFETTI
      : [];

  return (
    <div
      aria-hidden="true"
      className="relative w-[88px] h-[88px] shrink-0 select-none pointer-events-none overflow-visible -mt-2"
    >
      {/* Subtle colored ambient aura */}
      <div
        className={`absolute left-1/2 bottom-1.5 -translate-x-1/2 w-[70px] h-[18px] rounded-full blur-md transition-colors duration-300 ${glowClass}`}
      />

      {/* Jackpot spinning starburst halo */}
      {phase === 'revealed' && multiplier === 4 && (
        <div
          ref={haloRef}
          className="absolute left-1/2 top-[44%] w-[78px] h-[78px] rounded-full opacity-75"
          style={{
            transform: 'translate(-50%, -50%)',
            background:
              'repeating-conic-gradient(from 0deg, rgba(252,225,153,0.45) 0deg 14deg, transparent 14deg 30deg)',
            maskImage: 'radial-gradient(circle, rgba(0,0,0,0.95) 18%, transparent 72%)',
            WebkitMaskImage: 'radial-gradient(circle, rgba(0,0,0,0.95) 18%, transparent 72%)',
          }}
        />
      )}

      {/* Mini checkered finish-line strip at her boots */}
      <div className="absolute left-1/2 -translate-x-1/2 bottom-[2px] w-[74px] h-[7px] rounded-[2px] overflow-hidden border border-white/20 shadow-[0_2px_6px_rgba(0,0,0,0.65)] flex">
        {Array.from({ length: 12 }).map((_, i) => (
          <div key={i} className="flex-1 flex flex-col">
            <div className={`flex-1 ${i % 2 === 0 ? 'bg-[#F5F3EE]/90' : 'bg-[#141418]'}`} />
            <div className={`flex-1 ${i % 2 === 0 ? 'bg-[#141418]' : 'bg-[#F5F3EE]/90'}`} />
          </div>
        ))}
      </div>

      {/* Grounded contact shadow */}
      <div
        ref={shadowRef}
        className="absolute left-1/2 -translate-x-1/2 bottom-[5px] w-[42px] h-[7px] rounded-full bg-black/70 blur-[2px]"
      />

      {/* Confetti burst layer for ×3 and ×4 */}
      {confettiList.length > 0 && (
        <div className="absolute left-1/2 bottom-[46px] w-0 h-0 z-20">
          {confettiList.map((piece, i) => (
            <div
              key={`${stateKey}-${i}`}
              ref={(el) => {
                confettiRefs.current[i] = el;
              }}
              className="absolute rounded-[1px]"
              style={{
                width: `${piece.size}px`,
                height: `${piece.size * 1.4}px`,
                backgroundColor: piece.color,
                opacity: 0,
              }}
            />
          ))}
        </div>
      )}

      {/* ×2 twinkling sparkles */}
      {phase === 'revealed' && multiplier === 2 && (
        <div className="absolute left-1/2 bottom-[14px] w-0 h-0 z-20">
          {DOUBLE_SPARKLES.map((sp, i) => (
            <div
              key={i}
              ref={(el) => {
                sparkleRefs.current[i] = el;
              }}
              className="absolute leading-none font-bold"
              style={{
                left: `${sp.x}px`,
                top: `${sp.y}px`,
                fontSize: `${sp.size + 4}px`,
                color: sp.color,
                textShadow: '0 0 6px currentColor',
                opacity: 0,
              }}
            >
              ✦
            </div>
          ))}
        </div>
      )}

      {/* Animated sprite actor */}
      <div
        ref={actorRef}
        className="absolute inset-x-0 bottom-[6px] h-[82px] flex items-end justify-center origin-bottom will-change-transform z-10"
      >
        <img
          src={spriteSrc}
          alt=""
          draggable={false}
          className="h-[82px] w-auto max-w-none object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.65)]"
        />

        {/* ×3 chalkboard chalk numeral overlay (cleanly in upper board above her hair) */}
        {phase === 'revealed' && multiplier === 3 && (
          <div
            className="absolute left-1/2 -translate-x-1/2 text-[13px] font-black font-mono leading-none tracking-tight text-[#FCE199] pointer-events-none"
            style={{
              top: '8px',
              textShadow: '0 1px 2px rgba(0,0,0,0.9), 0 0 6px rgba(251,191,36,0.65)',
            }}
          >
            ×3!
          </div>
        )}
      </div>

      {/* ×0 rising comic ghost soul puff */}
      {phase === 'revealed' && multiplier === 0 && (
        <div
          ref={soulRef}
          className="absolute right-[10px] top-[6px] w-[14px] h-[18px] z-20 opacity-0 pointer-events-none"
        >
          <svg viewBox="0 0 18 24" className="w-full h-full drop-shadow-[0_0_4px_rgba(248,250,252,0.55)]">
            <path
              d="M9 1 C4.5 1 2 4.8 2 9 C2 12 4.5 14 5 17 C5.5 20 3.5 22 6 23 C8 21.5 9.5 19.5 9 16 C12 18 16 14.5 16 9 C16 4.8 13.5 1 9 1 Z"
              fill="rgba(226,232,240,0.88)"
            />
            <circle cx="6.8" cy="8.5" r="1.1" fill="#334155" />
            <circle cx="11.2" cy="8.5" r="1.1" fill="#334155" />
          </svg>
        </div>
      )}

      {/* ×0.5 sliding anime sweat drop */}
      {phase === 'revealed' && multiplier === 0.5 && (
        <div
          ref={sweatRef}
          className="absolute right-[20px] top-[14px] w-[9px] h-[13px] z-20 opacity-0 pointer-events-none"
        >
          <svg viewBox="0 0 12 18" className="w-full h-full drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">
            <path
              d="M6 1 C6 1 1 8.5 1 12 C1 15 3.2 17 6 17 C8.8 17 11 15 11 12 C11 8.5 6 1 6 1 Z"
              fill="#7DD3FC"
              stroke="#0C4A6E"
              strokeWidth="1.2"
            />
            <ellipse cx="4.2" cy="11.2" rx="1.2" ry="2.2" fill="#E0F2FE" />
          </svg>
        </div>
      )}

      {/* ×0.75 startled panic lines */}
      {phase === 'revealed' && multiplier === 0.75 && (
        <>
          <div
            ref={panicLeftRef}
            className="absolute left-[10px] top-[12px] text-[10px] font-black text-yellow-200 z-20 opacity-0 leading-none"
            style={{ textShadow: '0 1px 3px rgba(0,0,0,0.9)' }}
          >
            !
          </div>
          <div
            ref={panicRightRef}
            className="absolute right-[10px] top-[12px] text-[10px] font-black text-yellow-200 z-20 opacity-0 leading-none"
            style={{ textShadow: '0 1px 3px rgba(0,0,0,0.9)' }}
          >
            !
          </div>
        </>
      )}

      {/* ×1 deadpan floating dots */}
      {phase === 'revealed' && multiplier === 1 && (
        <div
          ref={dotsRef}
          className="absolute right-[4px] top-[8px] flex items-center gap-[3px] z-20 pointer-events-none"
        >
          <span className="w-[4px] h-[4px] rounded-full bg-[#D4D0C8] shadow-[0_1px_2px_rgba(0,0,0,0.85)]" />
          <span className="w-[4px] h-[4px] rounded-full bg-[#D4D0C8] shadow-[0_1px_2px_rgba(0,0,0,0.85)]" />
          <span className="w-[4px] h-[4px] rounded-full bg-[#D4D0C8] shadow-[0_1px_2px_rgba(0,0,0,0.85)]" />
        </div>
      )}
    </div>
  );
}
