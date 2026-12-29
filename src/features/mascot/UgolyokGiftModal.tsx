import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import {
  UGOLYOK_V2_FINISH_SPRITE_URLS,
  UGOLYOK_V2_MASCOT_SPRITE_URLS,
} from '../dev/ugolyokAssets';
import { playGiftOpenRevealSound, playRibbonUntieSound } from './ugolyokGiftAudio';

export interface UgolyokGiftModalProps {
  /** Called immediately when the gift lid opens so the unlock is persisted right away. */
  onUnlockPersisted: () => void;
  /** Called when the user finishes celebrating and dismisses the modal. */
  onClose: () => void;
}

type RevealStage = 'idle' | 'tumbling' | 'recovering' | 'celebrating';

interface SparkleBurst {
  id: number;
  x: number;
  y: number;
  angle: number;
  dist: number;
  size: number;
  color: string;
}

interface ConfettiSpec {
  id: number;
  leftPct: number;
  delay: number;
  duration: number;
  driftX: number;
  rotate: number;
  width: number;
  height: number;
  color: string;
}

const REVEAL_SPRITES = [
  UGOLYOK_V2_MASCOT_SPRITE_URLS.fall_panic,
  UGOLYOK_V2_MASCOT_SPRITE_URLS.stumble,
  UGOLYOK_V2_FINISH_SPRITE_URLS.jackpot,
  UGOLYOK_V2_FINISH_SPRITE_URLS.cheer,
] as const;

const CONFETTI_PALETTE = ['#D4A853', '#FCE199', '#C83E4D', '#F5F3EE', '#E5BC6B', '#9F1D2C'];

function buildConfetti(): ConfettiSpec[] {
  return Array.from({ length: 34 }, (_, i) => {
    const spread = ((i * 37) % 100) / 100;
    const alt = ((i * 53) % 100) / 100;
    return {
      id: i,
      leftPct: 12 + spread * 76,
      delay: (i % 7) * 0.055,
      duration: 2.1 + alt * 1.4,
      driftX: (spread - 0.5) * 180,
      rotate: (i % 2 === 0 ? 1 : -1) * (240 + Math.round(alt * 360)),
      width: i % 3 === 0 ? 8 : 6,
      height: i % 4 === 0 ? 14 : 10,
      color: CONFETTI_PALETTE[i % CONFETTI_PALETTE.length],
    };
  });
}

function makeSparkBurst(baseId: number, x: number, y: number, count = 10): SparkleBurst[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (Math.PI * 2 * i) / count + (i % 2 === 0 ? 0.14 : -0.1);
    return {
      id: baseId + i,
      x,
      y,
      angle,
      dist: 38 + (i % 3) * 20,
      size: i % 2 === 0 ? 7 : 5,
      color: i % 3 === 0 ? '#FCE199' : i % 3 === 1 ? '#D4A853' : '#F5F3EE',
    };
  });
}

export const UgolyokGiftModal: React.FC<UgolyokGiftModalProps> = ({
  onUnlockPersisted,
  onClose,
}) => {
  const [leftUntied, setLeftUntied] = useState(false);
  const [rightUntied, setRightUntied] = useState(false);
  const [bowUntied, setBowUntied] = useState(false);
  const [lidOpened, setLidOpened] = useState(false);
  const [revealStage, setRevealStage] = useState<RevealStage>('idle');
  const [cheerFrame, setCheerFrame] = useState<0 | 1>(0);
  const [shakeSeq, setShakeSeq] = useState(0);
  const [hintSidePulse, setHintSidePulse] = useState(false);
  const [bursts, setBursts] = useState<SparkleBurst[]>([]);
  const [closing, setClosing] = useState(false);

  const burstSeqRef = useRef(1);
  const unlockedNotifiedRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const confetti = useMemo(buildConfetti, []);

  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  useBodyScrollLock(true);

  useEffect(() => {
    for (const url of REVEAL_SPRITES) {
      const img = new Image();
      img.decoding = 'sync';
      img.src = url;
    }
    return () => {
      for (const id of timersRef.current) {
        window.clearTimeout(id);
      }
      timersRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (revealStage !== 'celebrating' || prefersReducedMotion) return;
    const interval = window.setInterval(() => {
      setCheerFrame((prev) => (prev === 0 ? 1 : 0));
    }, 1250);
    return () => window.clearInterval(interval);
  }, [revealStage, prefersReducedMotion]);

  const schedule = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  };

  const spawnSparks = (x: number, y: number, count = 12) => {
    const startId = burstSeqRef.current;
    burstSeqRef.current += count + 1;
    const added = makeSparkBurst(startId, x, y, count);
    setBursts((prev) => [...prev, ...added]);
    schedule(() => {
      const ids = new Set(added.map((s) => s.id));
      setBursts((prev) => prev.filter((s) => !ids.has(s.id)));
    }, 760);
  };

  const bothSidesUntied = leftUntied && rightUntied;
  const readyToOpenLid = bothSidesUntied && bowUntied && !lidOpened;

  const handleUntieLeft = () => {
    if (leftUntied || lidOpened) return;
    setLeftUntied(true);
    setShakeSeq((n) => n + 1);
    playRibbonUntieSound(rightUntied ? 2 : 1);
    spawnSparks(-110, 12, 10);
  };

  const handleUntieRight = () => {
    if (rightUntied || lidOpened) return;
    setRightUntied(true);
    setShakeSeq((n) => n + 1);
    playRibbonUntieSound(leftUntied ? 2 : 1);
    spawnSparks(110, 12, 10);
  };

  const handleUntieBow = () => {
    if (bowUntied || lidOpened) return;
    if (!bothSidesUntied) {
      setShakeSeq((n) => n + 1);
      setHintSidePulse(true);
      schedule(() => setHintSidePulse(false), 650);
      return;
    }
    setBowUntied(true);
    setShakeSeq((n) => n + 1);
    playRibbonUntieSound(3);
    spawnSparks(0, -68, 16);
  };

  const handleOpenLid = () => {
    if (!readyToOpenLid) return;
    setLidOpened(true);
    setRevealStage('tumbling');

    if (!unlockedNotifiedRef.current) {
      unlockedNotifiedRef.current = true;
      onUnlockPersisted();
    }

    playGiftOpenRevealSound();
    spawnSparks(0, -40, 22);

    if (prefersReducedMotion) {
      setRevealStage('celebrating');
      return;
    }

    schedule(() => {
      setRevealStage('recovering');
    }, 460);
    schedule(() => {
      setRevealStage('celebrating');
      spawnSparks(0, -82, 14);
    }, 920);
  };

  const handleClaim = () => {
    if (closing) return;
    setClosing(true);
    schedule(() => {
      onClose();
    }, 260);
  };

  const instructionText = lidOpened
    ? 'Вы разблокировали Уголька — теперь она ждёт на главной странице, в инвестициях, в рулетке удачи и в ленте новостей.'
    : readyToOpenLid
      ? 'Лента развязана! Нажмите на крышку, чтобы открыть подарок.'
      : bothSidesUntied
        ? 'Отлично! Теперь нажмите на бант сверху.'
        : leftUntied || rightUntied
          ? 'Хорошо! Теперь развяжите вторую сторону коробки.'
          : 'Нажмите на ленточки с обеих сторон коробки, чтобы развязать её.';

  const ugolyokSprite =
    revealStage === 'tumbling'
      ? UGOLYOK_V2_MASCOT_SPRITE_URLS.fall_panic
      : revealStage === 'recovering'
        ? UGOLYOK_V2_MASCOT_SPRITE_URLS.stumble
        : cheerFrame === 0
          ? UGOLYOK_V2_FINISH_SPRITE_URLS.jackpot
          : UGOLYOK_V2_FINISH_SPRITE_URLS.cheer;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: closing ? 0 : 1 }}
      transition={{ duration: 0.28 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ugolyok-gift-title"
      className="fixed inset-0 z-[80] flex flex-col items-center justify-center p-5 bg-[#070609]/90 backdrop-blur-md overflow-hidden select-none"
    >
      {/* Warm cinema-luxury spotlight behind the gift */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: lidOpened
            ? 'radial-gradient(circle at 50% 48%, rgba(212,168,83,0.28) 0%, rgba(122,24,38,0.18) 32%, rgba(7,6,9,0) 68%)'
            : 'radial-gradient(circle at 50% 52%, rgba(145,28,44,0.26) 0%, rgba(212,168,83,0.12) 26%, rgba(7,6,9,0) 62%)',
        }}
      />

      {/* Confetti shower after opening */}
      {lidOpened && !prefersReducedMotion && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-20">
          {confetti.map((piece) => (
            <motion.span
              key={piece.id}
              initial={{ x: 0, y: -20, opacity: 0, rotate: 0, scale: 0.6 }}
              animate={{
                x: [0, piece.driftX * 0.6, piece.driftX],
                y: [-20, 260, 760],
                opacity: [0, 1, 1, 0],
                rotate: [0, piece.rotate * 0.5, piece.rotate],
                scale: [0.6, 1, 0.9],
              }}
              transition={{
                duration: piece.duration,
                delay: piece.delay,
                ease: 'easeOut',
                repeat: Infinity,
                repeatDelay: 0.85,
              }}
              className="absolute top-0 rounded-[2px]"
              style={{
                left: `${piece.leftPct}%`,
                width: `${piece.width}px`,
                height: `${piece.height}px`,
                backgroundColor: piece.color,
              }}
            />
          ))}
        </div>
      )}

      {/* Main stage */}
      <div className="relative z-10 w-full max-w-md flex flex-col items-center text-center">
        {/* Heading */}
        <motion.h2
          id="ugolyok-gift-title"
          key={lidOpened ? 'opened-title' : 'wrapped-title'}
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE] tracking-tight"
          style={{ textWrap: 'balance' }}
        >
          {lidOpened ? 'Из подарка выпала Уголёк!' : 'Подарок к обновлению'}
        </motion.h2>

        <p className="mt-2.5 text-sm text-[#B8B3A9] max-w-sm leading-relaxed min-h-[2.75rem]">
          {instructionText}
        </p>

        {/* Quiet 3-step ribbon progress pips before lid opens */}
        {!lidOpened && (
          <div aria-hidden="true" className="mt-3 flex items-center gap-2.5">
            {[leftUntied, rightUntied, bowUntied].map((done, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  done
                    ? 'w-7 bg-[#D4A853] shadow-[0_0_10px_rgba(212,168,83,0.65)]'
                    : 'w-2 bg-white/20'
                }`}
              />
            ))}
          </div>
        )}

        {/* Interactive Gift + Ugolyok Stage */}
        <div className="relative mt-6 w-[300px] sm:w-[340px] h-[270px] flex items-end justify-center">
          {/* Spinning sunburst halo once opened */}
          <AnimatePresence>
            {lidOpened && (
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0, scale: 0.4 }}
                animate={{
                  opacity: 0.85,
                  scale: 1,
                  rotate: prefersReducedMotion ? 0 : 360,
                }}
                exit={{ opacity: 0 }}
                transition={{
                  opacity: { duration: 0.4 },
                  scale: { duration: 0.55, ease: 'easeOut' },
                  rotate: { duration: 18, ease: 'linear', repeat: Infinity },
                }}
                className="pointer-events-none absolute left-1/2 top-[38%] -translate-x-1/2 -translate-y-1/2 w-[260px] h-[260px] rounded-full"
                style={{
                  background:
                    'repeating-conic-gradient(from 0deg, rgba(252,225,153,0.28) 0deg 12deg, transparent 12deg 24deg)',
                  maskImage: 'radial-gradient(circle, rgba(0,0,0,1) 16%, transparent 70%)',
                  WebkitMaskImage: 'radial-gradient(circle, rgba(0,0,0,1) 16%, transparent 70%)',
                }}
              />
            )}
          </AnimatePresence>

          {/* Local gold spark bursts */}
          <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-[52%] w-0 h-0 z-40">
            {bursts.map((sp) => {
              const dx = Math.cos(sp.angle) * sp.dist;
              const dy = Math.sin(sp.angle) * sp.dist;
              return (
                <motion.span
                  key={sp.id}
                  initial={{ x: sp.x, y: sp.y, scale: 0.3, opacity: 1 }}
                  animate={{ x: sp.x + dx, y: sp.y + dy, scale: 1.15, opacity: 0 }}
                  transition={{ duration: 0.65, ease: 'easeOut' }}
                  className="absolute leading-none"
                  style={{
                    color: sp.color,
                    fontSize: `${sp.size + 6}px`,
                    textShadow: `0 0 8px ${sp.color}`,
                  }}
                >
                  ✦
                </motion.span>
              );
            })}
          </div>

          {/* Grounded shadow under gift */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 w-[228px] h-[24px] rounded-full bg-black/75 blur-lg"
          />

          {/* Ugolyok v2 popping out of the box */}
          <AnimatePresence>
            {lidOpened && (
              <motion.div
                key="ugolyok-reveal"
                initial={
                  prefersReducedMotion
                    ? { opacity: 0, y: 12, scale: 0.92 }
                    : { opacity: 1, y: 78, x: 0, scale: 0.45, rotate: -18 }
                }
                animate={
                  revealStage === 'tumbling'
                    ? { opacity: 1, y: -62, x: -6, scale: 1.05, rotate: 12 }
                    : revealStage === 'recovering'
                      ? { opacity: 1, y: -22, x: 4, scale: 1, rotate: -5 }
                      : { opacity: 1, y: prefersReducedMotion ? -28 : [-34, -48, -34], x: 0, scale: 1.08, rotate: 0 }
                }
                transition={
                  revealStage === 'celebrating' && !prefersReducedMotion
                    ? { y: { duration: 1.1, repeat: Infinity, ease: 'easeInOut' }, rotate: { duration: 0.28 }, scale: { duration: 0.28 } }
                    : { duration: revealStage === 'tumbling' ? 0.44 : 0.36, ease: 'easeOut' }
                }
                className="pointer-events-none absolute bottom-[34px] left-1/2 -translate-x-1/2 z-30 flex items-end justify-center"
              >
                <img
                  src={ugolyokSprite}
                  alt="Уголёк"
                  draggable={false}
                  className="h-[212px] sm:h-[224px] w-auto max-w-none object-contain drop-shadow-[0_10px_22px_rgba(0,0,0,0.75)]"
                />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Gift box assembly */}
          <motion.div
            key={`box-${shakeSeq}`}
            animate={
              lidOpened
                ? { scale: 0.9, y: 24, opacity: 0.72 }
                : readyToOpenLid && !prefersReducedMotion
                  ? { y: [0, -4, 0], rotate: [0, -1.6, 1.6, -1.2, 1.2, 0] }
                  : shakeSeq > 0 && !prefersReducedMotion
                    ? { x: [0, -6, 6, -4, 3, 0], rotate: [0, -2, 2, -1, 0] }
                    : { x: 0, y: 0, rotate: 0 }
            }
            transition={
              readyToOpenLid && !prefersReducedMotion
                ? { duration: 0.95, repeat: Infinity, repeatDelay: 0.55 }
                : { duration: 0.38, ease: 'easeOut' }
            }
            className="relative w-[224px] h-[168px] mb-3"
          >
            {/* Warm inner glow visible once lid frees / opens */}
            {(readyToOpenLid || lidOpened) && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute left-1/2 -translate-x-1/2 top-[22px] w-[196px] h-[44px] rounded-full blur-md transition-opacity duration-300 ${
                  lidOpened ? 'bg-[#FCE199]/90 opacity-100' : 'bg-[#D4A853]/65 opacity-80'
                }`}
              />
            )}

            {/* Open box dark velvet interior */}
            {lidOpened && (
              <div
                aria-hidden="true"
                className="absolute left-[14px] right-[14px] top-[26px] h-[28px] rounded-t-md bg-gradient-to-b from-[#20050A] to-[#4A0F1A] border border-[#D4A853]/35"
              />
            )}

            {/* Box base body */}
            <div
              className="absolute left-[14px] right-[14px] bottom-0 top-[44px] rounded-b-xl overflow-hidden border border-[#D4A853]/40 shadow-[0_20px_40px_rgba(0,0,0,0.72)]"
              style={{
                background:
                  'linear-gradient(145deg, #7E1D2B 0%, #57121D 48%, #340810 100%)',
              }}
            >
              {/* Subtle woven gold diagonal sheen */}
              <div
                aria-hidden="true"
                className="absolute inset-0 opacity-[0.09]"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(45deg, #FCE199 0px, #FCE199 1px, transparent 1px, transparent 16px)',
                }}
              />

              {/* Center vertical gold ribbon band */}
              <div
                aria-hidden="true"
                className={`absolute inset-y-0 left-1/2 -translate-x-1/2 w-[32px] transition-opacity duration-500 ${
                  lidOpened ? 'opacity-25' : 'opacity-100'
                }`}
                style={{
                  background:
                    'linear-gradient(90deg, #9C7529 0%, #E7C679 34%, #F7DF9F 50%, #D4A853 68%, #7E5D1E 100%)',
                  boxShadow: 'inset 0 0 8px rgba(0,0,0,0.28)',
                }}
              />

              {/* Subtle side rim highlights */}
              <div
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-white/10 to-transparent"
              />
              <div
                aria-hidden="true"
                className="absolute inset-y-0 right-0 w-3 bg-gradient-to-l from-black/35 to-transparent"
              />

              {/* Horizontal ribbon left half */}
              <motion.div
                aria-hidden="true"
                animate={
                  leftUntied
                    ? { x: -120, rotate: -26, opacity: 0 }
                    : { x: 0, rotate: 0, opacity: 1 }
                }
                transition={{ duration: 0.45, ease: 'easeIn' }}
                className="absolute left-0 right-1/2 top-[44%] -translate-y-1/2 h-[26px]"
                style={{
                  background:
                    'linear-gradient(180deg, #F5DA95 0%, #D4A853 45%, #8B6923 100%)',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.35)',
                }}
              />

              {/* Horizontal ribbon right half */}
              <motion.div
                aria-hidden="true"
                animate={
                  rightUntied
                    ? { x: 120, rotate: 26, opacity: 0 }
                    : { x: 0, rotate: 0, opacity: 1 }
                }
                transition={{ duration: 0.45, ease: 'easeIn' }}
                className="absolute left-1/2 right-0 top-[44%] -translate-y-1/2 h-[26px]"
                style={{
                  background:
                    'linear-gradient(180deg, #F5DA95 0%, #D4A853 45%, #8B6923 100%)',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.35)',
                }}
              />
            </div>

            {/* LEFT Interactive Ribbon Pull-Tab */}
            <AnimatePresence>
              {!leftUntied && !lidOpened && (
                <motion.button
                  key="ribbon-left"
                  type="button"
                  onClick={handleUntieLeft}
                  aria-label="Развязать ленточку слева"
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{
                    scale: hintSidePulse ? [1, 1.14, 1] : 1,
                    opacity: 1,
                    x: prefersReducedMotion ? 0 : [0, -3, 0],
                  }}
                  exit={{ x: -95, rotate: -35, opacity: 0, scale: 0.7, transition: { duration: 0.35 } }}
                  transition={
                    hintSidePulse
                      ? { duration: 0.45 }
                      : { x: { duration: 1.5, repeat: Infinity, ease: 'easeInOut' } }
                  }
                  className="absolute -left-[22px] top-[76px] z-30 w-[56px] h-[56px] rounded-full flex items-center justify-center cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCE199]"
                >
                  <span
                    aria-hidden="true"
                    className={`absolute inset-1 rounded-full border-2 border-[#FCE199]/80 ${
                      prefersReducedMotion ? '' : 'animate-ping opacity-35'
                    }`}
                  />
                  <span
                    className="relative w-[42px] h-[42px] rounded-full border-2 border-[#FCE199] shadow-[0_6px_16px_rgba(0,0,0,0.6),0_0_16px_rgba(212,168,83,0.45)] flex items-center justify-center group-hover:scale-110 transition-transform"
                    style={{
                      background: 'linear-gradient(145deg, #FCE199 0%, #D4A853 55%, #8D6B22 100%)',
                    }}
                  >
                    <svg viewBox="0 0 24 24" className="w-5 h-5 text-[#2E1A04]" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M15 18l-6-6 6-6" />
                    </svg>
                  </span>
                </motion.button>
              )}
            </AnimatePresence>

            {/* RIGHT Interactive Ribbon Pull-Tab */}
            <AnimatePresence>
              {!rightUntied && !lidOpened && (
                <motion.button
                  key="ribbon-right"
                  type="button"
                  onClick={handleUntieRight}
                  aria-label="Развязать ленточку справа"
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{
                    scale: hintSidePulse ? [1, 1.14, 1] : 1,
                    opacity: 1,
                    x: prefersReducedMotion ? 0 : [0, 3, 0],
                  }}
                  exit={{ x: 95, rotate: 35, opacity: 0, scale: 0.7, transition: { duration: 0.35 } }}
                  transition={
                    hintSidePulse
                      ? { duration: 0.45 }
                      : { x: { duration: 1.5, repeat: Infinity, ease: 'easeInOut' } }
                  }
                  className="absolute -right-[22px] top-[76px] z-30 w-[56px] h-[56px] rounded-full flex items-center justify-center cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCE199]"
                >
                  <span
                    aria-hidden="true"
                    className={`absolute inset-1 rounded-full border-2 border-[#FCE199]/80 ${
                      prefersReducedMotion ? '' : 'animate-ping opacity-35'
                    }`}
                  />
                  <span
                    className="relative w-[42px] h-[42px] rounded-full border-2 border-[#FCE199] shadow-[0_6px_16px_rgba(0,0,0,0.6),0_0_16px_rgba(212,168,83,0.45)] flex items-center justify-center group-hover:scale-110 transition-transform"
                    style={{
                      background: 'linear-gradient(145deg, #FCE199 0%, #D4A853 55%, #8D6B22 100%)',
                    }}
                  >
                    <svg viewBox="0 0 24 24" className="w-5 h-5 text-[#2E1A04]" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M9 18l6-6-6-6" />
                    </svg>
                  </span>
                </motion.button>
              )}
            </AnimatePresence>

            {/* Box Lid (launches upward spinning when opened!) */}
            <motion.button
              type="button"
              onClick={handleOpenLid}
              disabled={!readyToOpenLid}
              aria-label={readyToOpenLid ? 'Открыть крышку подарка' : 'Крышка подарка'}
              animate={
                lidOpened
                  ? { y: -260, x: 115, rotate: 46, opacity: 0, scale: 0.78 }
                  : readyToOpenLid && !prefersReducedMotion
                    ? { y: [0, -8, -2, -6, 0], rotate: [0, -2, 2, -1, 0] }
                    : { y: 0, x: 0, rotate: 0, opacity: 1 }
              }
              transition={
                lidOpened
                  ? { duration: 0.58, ease: [0.2, 0.85, 0.35, 1] }
                  : readyToOpenLid && !prefersReducedMotion
                    ? { duration: 0.9, repeat: Infinity, repeatDelay: 0.5 }
                    : { duration: 0.3 }
              }
              className={`absolute left-0 right-0 top-[24px] h-[34px] z-20 rounded-lg border border-[#D4A853]/55 shadow-[0_8px_18px_rgba(0,0,0,0.65)] overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCE199] ${
                readyToOpenLid ? 'cursor-pointer hover:brightness-110' : 'cursor-default'
              }`}
              style={{
                background:
                  'linear-gradient(180deg, #982436 0%, #6A1724 58%, #410C15 100%)',
              }}
            >
              {/* Gold ribbon center strap across lid */}
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[34px]"
                style={{
                  background:
                    'linear-gradient(90deg, #9C7529 0%, #E7C679 34%, #F7DF9F 50%, #D4A853 68%, #7E5D1E 100%)',
                }}
              />
              {/* Top sheen */}
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-transparent via-[#FCE199]/65 to-transparent"
              />
            </motion.button>

            {/* TOP Satin Bow Knot (interactive!) */}
            <AnimatePresence>
              {!bowUntied && !lidOpened && (
                <motion.button
                  key="top-bow"
                  type="button"
                  onClick={handleUntieBow}
                  aria-label="Развязать бант сверху"
                  initial={{ scale: 0.95, opacity: 1 }}
                  animate={
                    bothSidesUntied && !prefersReducedMotion
                      ? { scale: [1, 1.1, 1], y: [0, -3, 0] }
                      : { scale: 1, y: 0 }
                  }
                  exit={{ y: -95, scale: 0.5, rotate: -32, opacity: 0, transition: { duration: 0.42, ease: 'easeIn' } }}
                  transition={
                    bothSidesUntied && !prefersReducedMotion
                      ? { duration: 1.05, repeat: Infinity, ease: 'easeInOut' }
                      : undefined
                  }
                  className="absolute left-1/2 -translate-x-1/2 -top-[18px] z-30 w-[124px] h-[54px] flex items-center justify-center cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCE199] rounded-full"
                >
                  {bothSidesUntied && (
                    <span
                      aria-hidden="true"
                      className={`absolute inset-x-4 inset-y-1 rounded-full border-2 border-[#FCE199]/80 ${
                        prefersReducedMotion ? '' : 'animate-ping opacity-40'
                      }`}
                    />
                  )}
                  <svg
                    viewBox="0 0 120 52"
                    className={`w-[116px] h-[50px] drop-shadow-[0_6px_12px_rgba(0,0,0,0.6)] transition-transform ${
                      bothSidesUntied ? 'group-hover:scale-110' : 'opacity-90'
                    }`}
                  >
                    <defs>
                      <linearGradient id="giftBowGold" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#FCE6A6" />
                        <stop offset="52%" stopColor="#D4A853" />
                        <stop offset="100%" stopColor="#85621E" />
                      </linearGradient>
                    </defs>
                    {/* Left loop */}
                    <path
                      d="M58 34 C38 8, 8 8, 12 28 C15 44, 42 42, 58 34 Z"
                      fill="url(#giftBowGold)"
                      stroke="#6E4E15"
                      strokeWidth="1.6"
                    />
                    {/* Left inner fold */}
                    <path
                      d="M52 33 C39 18, 22 18, 23 27 C24 34, 40 35, 52 33 Z"
                      fill="#7D5A1C"
                      opacity="0.45"
                    />
                    {/* Right loop */}
                    <path
                      d="M62 34 C82 8, 112 8, 108 28 C105 44, 78 42, 62 34 Z"
                      fill="url(#giftBowGold)"
                      stroke="#6E4E15"
                      strokeWidth="1.6"
                    />
                    {/* Right inner fold */}
                    <path
                      d="M68 33 C81 18, 98 18, 97 27 C96 34, 80 35, 68 33 Z"
                      fill="#7D5A1C"
                      opacity="0.45"
                    />
                    {/* Center knot */}
                    <rect
                      x="48"
                      y="24"
                      width="24"
                      height="20"
                      rx="7"
                      fill="url(#giftBowGold)"
                      stroke="#6E4E15"
                      strokeWidth="1.6"
                    />
                    <path
                      d="M53 28 L67 28"
                      stroke="#FFF6D6"
                      strokeWidth="2"
                      strokeLinecap="round"
                      opacity="0.7"
                    />
                  </svg>
                </motion.button>
              )}
            </AnimatePresence>
          </motion.div>
        </div>

        {/* Action area */}
        <div className="mt-6 min-h-[48px] flex items-center justify-center">
          <AnimatePresence mode="wait">
            {lidOpened ? (
              <motion.button
                key="claim-btn"
                type="button"
                onClick={handleClaim}
                initial={{ opacity: 0, y: 12, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ delay: prefersReducedMotion ? 0.05 : 0.65, duration: 0.28 }}
                className="px-7 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] active:scale-[0.98] transition-all cursor-pointer shadow-[0_6px_22px_rgba(212,168,83,0.38)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCE199]"
              >
                Забрать подарок
              </motion.button>
            ) : readyToOpenLid ? (
              <motion.button
                key="open-lid-btn"
                type="button"
                onClick={handleOpenLid}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="px-6 py-2.5 rounded-lg border border-[#D4A853]/70 bg-[#D4A853]/15 text-[#FCE199] text-sm font-semibold hover:bg-[#D4A853]/25 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCE199]"
              >
                Открыть крышку
              </motion.button>
            ) : (
              <motion.span
                key="hint-blank"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="text-xs text-[#8C877E]"
              >
                {bothSidesUntied
                  ? 'Потяните за золотой бант'
                  : 'Нажмите на золотые ленты по бокам'}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
};
