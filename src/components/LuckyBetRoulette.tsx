import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dices, Sparkles } from 'lucide-react';
import type { LuckyBetRollDTO, LuckyMultiplier } from '../types';
import {
  playWheelEliminationSound,
  playWheelSpinStartSound,
  playWheelTickSound,
  playWheelVictorySound,
  readWheelSoundMuted,
} from '../utils/wheelAudio';
import { UgolyokRouletteFinish } from './UgolyokRouletteFinish';
import { useUgolyokUnlocked } from '../features/mascot/ugolyokUnlock';
import { useMascotEnabled } from '../features/mascot/useMascotEnabled';

interface LuckyBetRouletteProps {
  titleName: string;
  roll: LuckyBetRollDTO;
  updatedCoinsTotal: number;
  updatedBalance: number;
  onRevealComplete: () => void;
  onSpinSpeedChange?: (speedRatio: number, progress: number) => void;
  onBetAgain: () => void;
  onClose: () => void;
}

const TILE_WIDTH = 86;
const TILE_GAP = 8;
const TILE_PITCH = TILE_WIDTH + TILE_GAP;
const TOTAL_TILES = 72;
const LANDING_INDEX = 56;
const SPIN_DURATION_MS = 3850;

// Weighted repeating cycle mirroring the normal distribution across the 7 multipliers (×0..×4, without ×0.25)
const VISUAL_CYCLE: LuckyMultiplier[] = [
  1, 2, 0.75, 1, 3, 0.5, 1, 2, 0.75, 4, 1, 0.5, 2, 0.75, 1, 0, 3, 1, 2, 0.75,
];

interface MultiplierTheme {
  label: string;
  sublabel: string;
  compactFont?: boolean;
  tileClass: string;
  activeGlowClass: string;
  accentTextClass: string;
  badgeClass: string;
}

const MULTIPLIER_THEMES: Record<LuckyMultiplier, MultiplierTheme> = {
  0: {
    label: '×0',
    sublabel: 'Сгорает',
    tileClass: 'border-red-500/35 bg-gradient-to-b from-red-950/80 to-[#1A1014] text-red-300',
    activeGlowClass:
      'border-red-400 bg-gradient-to-b from-red-900/90 to-[#241116] text-red-200 shadow-[0_0_28px_rgba(248,113,113,0.45)]',
    accentTextClass: 'text-red-400',
    badgeClass: 'border-red-500/40 bg-red-950/60 text-red-300',
  },
  0.5: {
    label: '×0.5',
    sublabel: 'Половина',
    compactFont: true,
    tileClass:
      'border-orange-500/35 bg-gradient-to-b from-orange-950/75 to-[#1D1410] text-orange-300',
    activeGlowClass:
      'border-orange-400 bg-gradient-to-b from-orange-900/85 to-[#281911] text-orange-200 shadow-[0_0_26px_rgba(251,146,60,0.4)]',
    accentTextClass: 'text-orange-300',
    badgeClass: 'border-orange-500/40 bg-orange-950/60 text-orange-300',
  },
  0.75: {
    label: '×0.75',
    sublabel: '3/4 ставки',
    compactFont: true,
    tileClass:
      'border-yellow-500/30 bg-gradient-to-b from-yellow-950/70 to-[#1B1810] text-yellow-200',
    activeGlowClass:
      'border-yellow-400 bg-gradient-to-b from-yellow-900/80 to-[#252012] text-yellow-100 shadow-[0_0_24px_rgba(250,204,21,0.34)]',
    accentTextClass: 'text-yellow-200',
    badgeClass: 'border-yellow-500/35 bg-yellow-950/55 text-yellow-200',
  },
  1: {
    label: '×1',
    sublabel: 'Без изм.',
    tileClass: 'border-white/15 bg-gradient-to-b from-[#23232C] to-[#16161C] text-[#E5E2DC]',
    activeGlowClass:
      'border-white/45 bg-gradient-to-b from-[#2D2D38] to-[#1A1A22] text-[#F5F3EE] shadow-[0_0_24px_rgba(245,243,238,0.22)]',
    accentTextClass: 'text-[#F5F3EE]',
    badgeClass: 'border-white/20 bg-[#1D1D24] text-[#D4D0C8]',
  },
  2: {
    label: '×2',
    sublabel: 'Двойная',
    tileClass:
      'border-emerald-500/35 bg-gradient-to-b from-emerald-950/80 to-[#111B18] text-emerald-300',
    activeGlowClass:
      'border-emerald-400 bg-gradient-to-b from-emerald-900/90 to-[#12241E] text-emerald-200 shadow-[0_0_28px_rgba(52,211,153,0.42)]',
    accentTextClass: 'text-emerald-400',
    badgeClass: 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300',
  },
  3: {
    label: '×3',
    sublabel: 'Тройная',
    tileClass:
      'border-amber-400/40 bg-gradient-to-b from-amber-950/80 to-[#1E1710] text-amber-300',
    activeGlowClass:
      'border-amber-300 bg-gradient-to-b from-amber-900/90 to-[#291E12] text-amber-200 shadow-[0_0_30px_rgba(251,191,36,0.45)]',
    accentTextClass: 'text-amber-300',
    badgeClass: 'border-amber-400/45 bg-amber-950/60 text-amber-300',
  },
  4: {
    label: '×4',
    sublabel: 'Джекпот',
    tileClass:
      'border-[#D4A853]/55 bg-gradient-to-b from-[#453312] to-[#1E170B] text-[#FCE199]',
    activeGlowClass:
      'border-[#FCE199] bg-gradient-to-b from-[#664B16] to-[#2C200B] text-[#FFF3CA] shadow-[0_0_36px_rgba(212,168,83,0.65)]',
    accentTextClass: 'text-[#F5D27B]',
    badgeClass: 'border-[#D4A853]/60 bg-[#D4A853]/20 text-[#FCE199]',
  },
};

function buildRouletteTiles(target: LuckyMultiplier): LuckyMultiplier[] {
  const tiles: LuckyMultiplier[] = [];
  for (let i = 0; i < TOTAL_TILES; i += 1) {
    tiles.push(VISUAL_CYCLE[i % VISUAL_CYCLE.length]);
  }
  tiles[LANDING_INDEX] = target;

  // Ensure immediate neighbors differ from target for crisp visual contrast at the stop frame
  const fallbackBefore: LuckyMultiplier = target === 4 ? 0 : 4;
  const fallbackAfter: LuckyMultiplier = target === 0 ? 3 : 0;
  if (tiles[LANDING_INDEX - 1] === target) {
    tiles[LANDING_INDEX - 1] = fallbackBefore;
  }
  if (tiles[LANDING_INDEX + 1] === target) {
    tiles[LANDING_INDEX + 1] = fallbackAfter;
  }

  return tiles;
}

function getOutcomeHeadline(roll: LuckyBetRollDTO): string {
  switch (roll.multiplier) {
    case 0:
      return 'Не повезло — ставка сгорела';
    case 0.5:
      return 'Множитель ×0.5 — прошла половина ставки';
    case 0.75:
      return 'Множитель ×0.75 — прошло три четверти ставки';
    case 1:
      return 'Без изменений — стандартный вклад';
    case 2:
      return 'Удача на вашей стороне — ставка удвоена!';
    case 3:
      return 'Отличный бросок — ставка утроена!';
    case 4:
      return 'Джекпот ×4 — максимальный множитель!';
  }
}

export function LuckyBetRoulette({
  titleName,
  roll,
  updatedCoinsTotal,
  updatedBalance,
  onRevealComplete,
  onSpinSpeedChange,
  onBetAgain,
  onClose,
}: LuckyBetRouletteProps) {
  const { unlocked: ugolyokUnlocked } = useUgolyokUnlocked();
  const { enabled: mascotEnabled } = useMascotEnabled();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const onRevealCompleteRef = useRef(onRevealComplete);
  onRevealCompleteRef.current = onRevealComplete;
  const onSpinSpeedChangeRef = useRef(onSpinSpeedChange);
  onSpinSpeedChangeRef.current = onSpinSpeedChange;

  const mutedRef = useRef<boolean>(readWheelSoundMuted());

  const [phase, setPhase] = useState<'spinning' | 'revealed'>('spinning');
  const [centeredIndex, setCenteredIndex] = useState<number>(3);

  const tiles = useMemo(() => buildRouletteTiles(roll.multiplier), [roll.multiplier]);
  const targetTheme = MULTIPLIER_THEMES[roll.multiplier];

  useEffect(() => {
    const viewportEl = viewportRef.current;
    const trackEl = trackRef.current;
    if (!viewportEl || !trackEl) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const startIndex = 3;
    let viewportWidth = viewportEl.clientWidth || 440;
    const getOffsetForIndex = (idx: number) =>
      idx * TILE_PITCH + TILE_WIDTH / 2 - viewportWidth / 2;

    let startX = getOffsetForIndex(startIndex);
    let targetX = getOffsetForIndex(LANDING_INDEX);
    let totalDistance = targetX - startX;

    let rafId = 0;
    let disposed = false;
    let lastCrossedIndex = startIndex;
    let completed = false;
    let startedAt = performance.now();
    let hiddenAtMs: number | null = null;

    const syncViewportMetrics = () => {
      const nextWidth = viewportEl.clientWidth;
      if (nextWidth <= 0 || nextWidth === viewportWidth) return;
      viewportWidth = nextWidth;
      startX = getOffsetForIndex(startIndex);
      targetX = getOffsetForIndex(LANDING_INDEX);
      totalDistance = targetX - startX;
      if (completed) {
        trackEl.style.transform = `translate3d(${-targetX}px, 0, 0)`;
      }
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncViewportMetrics) : null;
    resizeObserver?.observe(viewportEl);
    window.addEventListener('resize', syncViewportMetrics, { passive: true });

    playWheelSpinStartSound(mutedRef.current);

    const finalize = () => {
      if (completed) return;
      completed = true;
      syncViewportMetrics();
      trackEl.style.transform = `translate3d(${-targetX}px, 0, 0)`;
      setCenteredIndex(LANDING_INDEX);
      setPhase('revealed');

      if (roll.multiplier < 1) {
        playWheelEliminationSound(mutedRef.current);
      } else if (roll.multiplier >= 2) {
        playWheelVictorySound(mutedRef.current);
      } else {
        playWheelTickSound(mutedRef.current, 0.15);
      }

      onRevealCompleteRef.current();
    };

    if (prefersReducedMotion) {
      const timer = window.setTimeout(finalize, 180);
      return () => {
        window.clearTimeout(timer);
        resizeObserver?.disconnect();
        window.removeEventListener('resize', syncViewportMetrics);
      };
    }

    const tick = (now: number) => {
      if (disposed || completed || (typeof document !== 'undefined' && document.hidden)) {
        rafId = 0;
        return;
      }

      const elapsed = Math.max(0, now - startedAt);
      const progress = Math.min(1, elapsed / SPIN_DURATION_MS);

      // Smooth mechanical deceleration (quintic-like ease-out with long dramatic slowdown)
      const eased = 1 - Math.pow(1 - progress, 4.4);
      const currentX = startX + totalDistance * eased;

      trackEl.style.transform = `translate3d(${-currentX}px, 0, 0)`;

      const speedRatio = Math.max(0.05, Math.min(1, Math.pow(1 - progress, 2.2)));
      onSpinSpeedChangeRef.current?.(speedRatio, progress);

      const currentIdx = Math.round((currentX + viewportWidth / 2 - TILE_WIDTH / 2) / TILE_PITCH);
      if (currentIdx !== lastCrossedIndex) {
        lastCrossedIndex = currentIdx;
        setCenteredIndex(currentIdx);
        playWheelTickSound(mutedRef.current, speedRatio);
      }

      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
        onSpinSpeedChangeRef.current?.(0, 1);
        finalize();
      }
    };

    const startLoop = () => {
      if (disposed || completed || rafId !== 0) return;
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
      if (typeof document === 'undefined' || disposed || completed) return;
      if (document.hidden) {
        if (hiddenAtMs === null) {
          hiddenAtMs = performance.now();
        }
        stopLoop();
      } else {
        if (hiddenAtMs !== null) {
          startedAt += Math.max(0, performance.now() - hiddenAtMs);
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
      resizeObserver?.disconnect();
      window.removeEventListener('resize', syncViewportMetrics);
    };
  }, [roll.multiplier]);

  const currentCenterValue = tiles[Math.max(0, Math.min(tiles.length - 1, centeredIndex))];

  return (
    <div className="p-5 space-y-5">
      {/* Header strip */}
      <div className="flex items-end justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0 pb-1.5">
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#D4A853]/15 border border-[#D4A853]/35 text-[#D4A853] shrink-0">
            <Dices className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#F5F3EE] truncate">
              Рулетка удачи · Ставка{' '}
              <span className="font-mono tabular-nums text-[#D4A853]">
                {roll.staked_amount.toLocaleString('ru-RU')}
              </span>
            </p>
            <p className="text-[11px] text-[#9A968E] truncate">
              {phase === 'spinning'
                ? 'Выбираем множитель от ×0 до ×4...'
                : `Тайтл «${titleName}»`}
            </p>
          </div>
        </div>

        {ugolyokUnlocked && mascotEnabled && (
          <UgolyokRouletteFinish phase={phase} multiplier={roll.multiplier} />
        )}
      </div>

      {/* Roulette window */}
      <div
        data-mascot-anchor="roulette-track"
        className="relative rounded-xl border border-white/12 bg-[#0B0B0E] py-5 overflow-hidden select-none"
      >
        {/* Top brass pointer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center"
        >
          <div className="w-0 h-0 border-l-[8px] border-r-[8px] border-t-[10px] border-l-transparent border-r-transparent border-t-[#D4A853] drop-shadow-[0_2px_6px_rgba(212,168,83,0.7)]" />
        </div>

        {/* Center vertical highlight guide */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-2 left-1/2 -translate-x-1/2 z-10 w-[92px] rounded-xl border-2 transition-colors duration-300 ${
            phase === 'revealed'
              ? roll.multiplier === 0
                ? 'border-red-400/80 shadow-[inset_0_0_24px_rgba(248,113,113,0.22)]'
                : roll.multiplier < 1
                  ? 'border-orange-400/80 shadow-[inset_0_0_24px_rgba(251,146,60,0.2)]'
                  : roll.multiplier === 1
                    ? 'border-white/40'
                    : 'border-[#D4A853] shadow-[inset_0_0_28px_rgba(212,168,83,0.28)]'
              : 'border-[#D4A853]/55'
          }`}
        />

        {/* Bottom brass pointer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center"
        >
          <div className="w-0 h-0 border-l-[8px] border-r-[8px] border-b-[10px] border-l-transparent border-r-transparent border-b-[#D4A853] drop-shadow-[0_-2px_6px_rgba(212,168,83,0.7)]" />
        </div>

        {/* Left & Right edge fades */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-20 z-10 bg-gradient-to-r from-[#0B0B0E] via-[#0B0B0E]/80 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-20 z-10 bg-gradient-to-l from-[#0B0B0E] via-[#0B0B0E]/80 to-transparent"
        />

        {/* Scrolling strip */}
        <div ref={viewportRef} className="relative overflow-hidden">
          <div
            ref={trackRef}
            className="flex items-center will-change-transform"
            style={{ gap: `${TILE_GAP}px` }}
          >
            {tiles.map((mult, idx) => {
              const theme = MULTIPLIER_THEMES[mult];
              const isWinnerTile = phase === 'revealed' && idx === LANDING_INDEX;
              const isCentered = idx === centeredIndex;
              return (
                <div
                  key={idx}
                  style={{ width: `${TILE_WIDTH}px` }}
                  className={`shrink-0 h-[92px] rounded-xl border flex flex-col items-center justify-center transition-transform duration-200 ${
                    isWinnerTile
                      ? `${theme.activeGlowClass} scale-[1.04]`
                      : `${theme.tileClass} ${isCentered ? 'opacity-100' : 'opacity-75'}`
                  }`}
                >
                  <span
                    className={`font-mono font-bold tabular-nums leading-none ${
                      theme.compactFont ? 'text-xl' : 'text-3xl'
                    }`}
                  >
                    {theme.label}
                  </span>
                  <span className="mt-1.5 text-[10px] font-medium uppercase tracking-wider opacity-80">
                    {theme.sublabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live readout / Final reveal */}
      {phase === 'spinning' ? (
        <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#0B0B0E]/70 border border-white/[0.08] text-xs">
          <span className="text-[#9A968E]">Текущий сектор</span>
          <span className="font-mono font-semibold tabular-nums text-[#F5F3EE]">
            ×{currentCenterValue} →{' '}
            {(currentCenterValue < 1
              ? Math.floor(roll.staked_amount * currentCenterValue)
              : Math.round(roll.staked_amount * currentCenterValue)
            ).toLocaleString('ru-RU')}{' '}
            е-баллов
          </span>
        </div>
      ) : (
        <div
          className={`rounded-xl border p-4 space-y-3 transition-opacity duration-300 ${
            roll.multiplier === 0
              ? 'border-red-500/30 bg-red-950/20'
              : roll.multiplier < 1
                ? 'border-orange-500/30 bg-orange-950/20'
                : roll.multiplier === 1
                  ? 'border-white/12 bg-[#1B1B22]'
                  : 'border-[#D4A853]/45 bg-[#D4A853]/[0.08]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className={`text-sm font-semibold ${targetTheme.accentTextClass}`}>
                {getOutcomeHeadline(roll)}
              </p>
              <p className="mt-1 text-xs text-[#D4D0C8] font-mono tabular-nums">
                {roll.staked_amount.toLocaleString('ru-RU')} × {roll.multiplier} ={' '}
                <span className={`font-bold ${targetTheme.accentTextClass}`}>
                  {roll.final_amount.toLocaleString('ru-RU')} е-баллов
                </span>
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-mono text-sm font-bold tabular-nums shrink-0 ${targetTheme.badgeClass}`}
            >
              {roll.multiplier >= 3 && <Sparkles className="w-3.5 h-3.5" />}
              {targetTheme.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.08] text-xs text-[#9A968E]">
            <span>
              Новый вес лота:{' '}
              <span className="font-mono font-semibold tabular-nums text-[#D4A853]">
                {updatedCoinsTotal.toLocaleString('ru-RU')}
              </span>
            </span>
            <span>
              Остаток баланса:{' '}
              <span className="font-mono font-semibold tabular-nums text-[#F5F3EE]">
                {updatedBalance.toLocaleString('ru-RU')}
              </span>
            </span>
          </div>
        </div>
      )}

      {/* Footer actions */}
      <div className="flex items-center justify-end gap-3 pt-1">
        {phase === 'spinning' ? (
          <p className="text-xs text-[#9A968E]">Дождитесь остановки рулетки...</p>
        ) : (
          <>
            {updatedBalance > 0 && (
              <button
                type="button"
                onClick={onBetAgain}
                className="px-4 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#D4D0C8] hover:text-[#F5F3EE] hover:border-white/25 transition-colors cursor-pointer"
              >
                Вложить ещё
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer"
            >
              Готово
            </button>
          </>
        )}
      </div>
    </div>
  );
}
