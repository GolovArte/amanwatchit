import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Crown, Eye, Gift, Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import type { YearRecapCategory, YearRecapEntryDTO, YearRecapRank } from '../../types';
import { YEAR_RECAP_CATEGORY_LABELS } from '../../types';
import { RecapPosterCard, getCategoryIcon, getRankLabel } from './RecapPosterCard';

interface Props {
  year: number;
  memberId: number;
  memberUsername: string;
  category: YearRecapCategory;
  entries: YearRecapEntryDTO[];
  festiveMotionEnabled: boolean;
  isPreviewMode?: boolean;
  onBurst: (clientX: number, clientY: number, intensity?: 'soft' | 'grand') => void;
  onGrandFinale: () => void;
}

interface BoxTheme {
  wrapBg: string;
  lidBg: string;
  ribbonColor: string;
  ribbonHighlight: string;
  borderColor: string;
  sealBg: string;
  sealText: string;
  glowShadow: string;
  tagline: string;
}

const BOX_THEMES: Record<YearRecapRank, BoxTheme> = {
  5: {
    wrapBg: 'linear-gradient(155deg, #163E31 0%, #0E261E 58%, #091713 100%)',
    lidBg: 'linear-gradient(180deg, #1E5241 0%, #123328 100%)',
    ribbonColor: '#D4A853',
    ribbonHighlight: '#F7DF9A',
    borderColor: 'border-[#D4A853]/35',
    sealBg: 'bg-[#D4A853]',
    sealText: 'text-[#0B0B0E]',
    glowShadow: 'hover:shadow-[0_14px_38px_-12px_rgba(212,168,83,0.38)]',
    tagline: 'Открываем с 5-го места',
  },
  4: {
    wrapBg: 'linear-gradient(155deg, #172B4D 0%, #101D35 58%, #0A1221 100%)',
    lidBg: 'linear-gradient(180deg, #1F3A68 0%, #142544 100%)',
    ribbonColor: '#93C5FD',
    ribbonHighlight: '#E0F2FE',
    borderColor: 'border-[#93C5FD]/35',
    sealBg: 'bg-[#DBEAFE]',
    sealText: 'text-[#0F172A]',
    glowShadow: 'hover:shadow-[0_14px_38px_-12px_rgba(147,197,253,0.35)]',
    tagline: 'Четвёртый подарок',
  },
  3: {
    wrapBg: 'linear-gradient(155deg, #3A1C3E 0%, #241128 58%, #160A18 100%)',
    lidBg: 'linear-gradient(180deg, #4E2654 0%, #2F1634 100%)',
    ribbonColor: '#E8A87C',
    ribbonHighlight: '#FDE1C9',
    borderColor: 'border-[#E8A87C]/40',
    sealBg: 'bg-[#F3C29F]',
    sealText: 'text-[#1C1018]',
    glowShadow: 'hover:shadow-[0_14px_38px_-12px_rgba(232,168,124,0.38)]',
    tagline: 'Бронза года',
  },
  2: {
    wrapBg: 'linear-gradient(155deg, #332713 0%, #20180B 58%, #130E07 100%)',
    lidBg: 'linear-gradient(180deg, #47361B 0%, #2B200F 100%)',
    ribbonColor: '#F5D27B',
    ribbonHighlight: '#FFF4CE',
    borderColor: 'border-[#F5D27B]/45',
    sealBg: 'bg-[#F5D27B]',
    sealText: 'text-[#1A1307]',
    glowShadow: 'hover:shadow-[0_16px_42px_-12px_rgba(245,210,123,0.45)]',
    tagline: 'В шаге от вершины',
  },
  1: {
    wrapBg: 'linear-gradient(145deg, #7A1429 0%, #4E0C1A 52%, #29070F 100%)',
    lidBg: 'linear-gradient(180deg, #981B34 0%, #611021 100%)',
    ribbonColor: '#F5D27B',
    ribbonHighlight: '#FFF7D6',
    borderColor: 'border-[#F5D27B]/65',
    sealBg: 'bg-gradient-to-br from-[#FFF1B8] via-[#F0C25B] to-[#C8922F]',
    sealText: 'text-[#231504]',
    glowShadow: 'hover:shadow-[0_22px_56px_-14px_rgba(245,210,123,0.52)]',
    tagline: 'Главный подарок года',
  },
};

const REVEAL_ORDER: YearRecapRank[] = [5, 4, 3, 2, 1];

function readSessionOpened(storageKey: string): Set<number> {
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((n): n is number => typeof n === 'number'));
  } catch {
    return new Set();
  }
}

function writeSessionOpened(storageKey: string, ranks: Set<number>): void {
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify(Array.from(ranks)));
  } catch {
    // ignore private browsing quota errors
  }
}

interface GiftBoxCardProps {
  entry: YearRecapEntryDTO;
  isOpened: boolean;
  isUnwrapping: boolean;
  festiveMotionEnabled: boolean;
  isHeroRank: boolean;
  boxRef: (el: HTMLDivElement | null) => void;
  onClickUnwrap: (rank: YearRecapRank) => void;
}

function GiftBoxCard({
  entry,
  isOpened,
  isUnwrapping,
  festiveMotionEnabled,
  isHeroRank,
  boxRef,
  onClickUnwrap,
}: GiftBoxCardProps) {
  const theme = BOX_THEMES[entry.rank];

  return (
    <div
      ref={boxRef}
      className={`relative ${isHeroRank ? 'col-span-full' : ''}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        {!isOpened ? (
          <motion.button
            key={`wrapped-${entry.rank}`}
            type="button"
            onClick={() => onClickUnwrap(entry.rank)}
            disabled={isUnwrapping}
            initial={festiveMotionEnabled ? { opacity: 0, scale: 0.94 } : false}
            animate={
              isUnwrapping && festiveMotionEnabled
                ? {
                    opacity: 1,
                    scale: [1, 1.04, 0.97, 1.08],
                    rotate: [0, -2.5, 2.5, -1.5, 0],
                    transition: { duration: 0.34, ease: 'easeOut' },
                  }
                : { opacity: 1, scale: 1, rotate: 0 }
            }
            exit={
              festiveMotionEnabled
                ? {
                    opacity: 0,
                    scale: 1.09,
                    y: -14,
                    transition: { duration: 0.24, ease: 'easeIn' },
                  }
                : { opacity: 0 }
            }
            whileHover={festiveMotionEnabled && !isUnwrapping ? { y: -4, scale: 1.015 } : undefined}
            whileTap={festiveMotionEnabled && !isUnwrapping ? { scale: 0.985 } : undefined}
            className={`group relative w-full text-left overflow-hidden rounded-2xl border ${theme.borderColor} ${theme.glowShadow} transition-shadow duration-300 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] ${
              isHeroRank ? 'min-h-[260px] sm:min-h-[290px]' : 'min-h-[300px] sm:min-h-[330px]'
            }`}
            style={{ background: theme.wrapBg }}
          >
            {/* Subtle diagonal luxury wrapping paper sheen */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(135deg, rgba(255,255,255,0.08) 0px, rgba(255,255,255,0.08) 2px, transparent 2px, transparent 18px)',
              }}
            />

            {/* Top gift box lid */}
            <motion.div
              aria-hidden="true"
              animate={
                isUnwrapping && festiveMotionEnabled
                  ? { y: -42, rotate: -6, opacity: 0 }
                  : { y: 0, rotate: 0, opacity: 1 }
              }
              transition={{ duration: 0.32, ease: 'easeOut' }}
              className="absolute inset-x-0 top-0 h-14 border-b border-black/35 shadow-lg"
              style={{ background: theme.lidBg }}
            >
              {/* Lid horizontal gloss */}
              <div className="absolute inset-x-0 bottom-0 h-[1px] bg-white/15" />
            </motion.div>

            {/* Vertical silk ribbon */}
            <motion.div
              aria-hidden="true"
              animate={
                isUnwrapping && festiveMotionEnabled
                  ? { scaleY: 0, opacity: 0 }
                  : { scaleY: 1, opacity: 1 }
              }
              transition={{ duration: 0.25 }}
              className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-7 sm:w-8 shadow-md"
              style={{
                background: `linear-gradient(90deg, ${theme.ribbonColor} 0%, ${theme.ribbonHighlight} 50%, ${theme.ribbonColor} 100%)`,
              }}
            />

            {/* Horizontal silk ribbon */}
            <motion.div
              aria-hidden="true"
              animate={
                isUnwrapping && festiveMotionEnabled
                  ? { scaleX: 0, opacity: 0 }
                  : { scaleX: 1, opacity: 1 }
              }
              transition={{ duration: 0.25 }}
              className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-6 sm:h-7 shadow-md"
              style={{
                background: `linear-gradient(180deg, ${theme.ribbonColor} 0%, ${theme.ribbonHighlight} 50%, ${theme.ribbonColor} 100%)`,
              }}
            />

            {/* Center ornate bow & rank wax seal */}
            <div className="relative z-10 h-full min-h-[inherit] flex flex-col items-center justify-between p-5 sm:p-6">
              <div className="w-full flex items-center justify-between">
                <span className="font-mono text-xs uppercase tracking-[0.2em] text-[#F5F3EE]/85 bg-black/35 backdrop-blur-sm px-2.5 py-1 rounded-md border border-white/15">
                  № {entry.rank}
                </span>
                {isHeroRank && (
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-[#FFF1B8] bg-black/40 backdrop-blur-sm px-2.5 py-1 rounded-md border border-[#F5D27B]/40">
                    <Crown className="w-3.5 h-3.5 text-[#F5D27B]" />
                    Финал
                  </span>
                )}
              </div>

              {/* Wax seal medallion */}
              <div className="my-auto flex flex-col items-center">
                <div
                  className={`relative flex items-center justify-center rounded-full shadow-2xl border-2 border-white/30 transition-transform duration-300 group-hover:scale-110 ${theme.sealBg} ${theme.sealText} ${
                    isHeroRank ? 'w-20 h-20' : 'w-16 h-16'
                  }`}
                >
                  <div className="flex flex-col items-center leading-none">
                    {isHeroRank ? (
                      <Crown className="w-5 h-5 mb-0.5" />
                    ) : (
                      <Gift className="w-4 h-4 mb-0.5 opacity-80" />
                    )}
                    <span className="font-display font-bold text-2xl tabular-nums">
                      {entry.rank}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bottom prompt */}
              <div className="w-full text-center bg-black/45 backdrop-blur-md rounded-xl border border-white/12 px-3.5 py-2.5">
                <p className="font-display text-sm sm:text-base text-[#F5F3EE] leading-tight">
                  {theme.tagline}
                </p>
                <p className="mt-1 text-[11px] uppercase tracking-[0.16em] text-[#D4A853] group-hover:text-[#F5D27B] transition-colors">
                  Нажмите, чтобы распаковать
                </p>
              </div>
            </div>
          </motion.button>
        ) : (
          <motion.article
            key={`opened-${entry.rank}`}
            initial={
              festiveMotionEnabled
                ? { opacity: 0, scale: 0.88, y: 18 }
                : { opacity: 1 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{
              duration: isHeroRank ? 0.52 : 0.4,
              ease: [0.22, 1, 0.36, 1],
            }}
            className={`group relative overflow-hidden rounded-2xl border bg-[#141419]/95 backdrop-blur-md ${
              isHeroRank
                ? 'border-[#D4A853]/55 shadow-[0_24px_64px_-20px_rgba(212,168,83,0.34)]'
                : 'border-white/12 shadow-[0_14px_34px_-18px_rgba(0,0,0,0.8)]'
            }`}
          >
            {/* Subtle top gold foil gleam on #1 */}
            {isHeroRank && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-32 opacity-30"
                style={{
                  background:
                    'radial-gradient(ellipse at top center, rgba(212,168,83,0.45) 0%, rgba(159,29,53,0.18) 45%, transparent 78%)',
                }}
              />
            )}

            {isHeroRank ? (
              <div className="relative p-5 sm:p-7 flex flex-col sm:flex-row gap-6 items-start">
                <div className="w-36 sm:w-44 shrink-0 mx-auto sm:mx-0">
                  <RecapPosterCard
                    title={entry.title_name}
                    category={entry.category}
                    coverUrl={entry.cover_url}
                    releaseYear={entry.release_year}
                    className="shadow-2xl border-[#D4A853]/40"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-4">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs uppercase tracking-[0.18em] text-[#D4A853]">
                    <Crown className="w-4 h-4 shrink-0" />
                    <span className="font-mono font-semibold">{getRankLabel(entry.rank)}</span>
                    {entry.release_year && (
                      <>
                        <span className="text-white/25">·</span>
                        <span className="font-mono text-[#9A968E] tabular-nums">
                          {entry.release_year}
                        </span>
                      </>
                    )}
                  </div>

                  <h4 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE] leading-tight">
                    {entry.title_name}
                  </h4>

                  {entry.note ? (
                    <blockquote className="border-t border-b border-[#D4A853]/25 py-3.5 font-display italic text-base sm:text-lg text-[#ECE8DF] leading-relaxed">
                      «{entry.note}»
                    </blockquote>
                  ) : (
                    <p className="text-sm text-[#9A968E] italic">
                      Без дополнительной заметки — выбор говорит сам за себя.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-4 flex flex-col h-full">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="font-mono text-xs uppercase tracking-[0.18em] text-[#D4A853] tabular-nums">
                    № {entry.rank}
                  </span>
                  {entry.release_year && (
                    <span className="font-mono text-xs text-[#9A968E] tabular-nums">
                      {entry.release_year}
                    </span>
                  )}
                </div>

                <RecapPosterCard
                  title={entry.title_name}
                  category={entry.category}
                  coverUrl={entry.cover_url}
                  releaseYear={entry.release_year}
                  className="w-full mb-3.5"
                />

                <h4 className="font-display text-lg font-semibold text-[#F5F3EE] leading-snug line-clamp-2">
                  {entry.title_name}
                </h4>

                {entry.note && (
                  <blockquote className="mt-3 pt-2.5 border-t border-white/10 font-display italic text-sm text-[#D6D2C9] leading-relaxed">
                    «{entry.note}»
                  </blockquote>
                )}
              </div>
            )}
          </motion.article>
        )}
      </AnimatePresence>
    </div>
  );
}

export function GiftUnwrapStage({
  year,
  memberId,
  memberUsername,
  category,
  entries,
  festiveMotionEnabled,
  isPreviewMode = false,
  onBurst,
  onGrandFinale,
}: Props) {
  const storageKey = `ww_recap_opened_v1_${year}_${memberId}_${category}`;

  const [openedRanks, setOpenedRanks] = useState<Set<number>>(() =>
    isPreviewMode ? new Set() : readSessionOpened(storageKey)
  );
  const [unwrappingRank, setUnwrappingRank] = useState<number | null>(null);
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);

  const boxRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const unwrapTimersRef = useRef<number[]>([]);

  // Reset stage state cleanly when switching year / member / category
  useEffect(() => {
    setIsAutoPlaying(false);
    setUnwrappingRank(null);
    for (const id of unwrapTimersRef.current) {
      window.clearTimeout(id);
    }
    unwrapTimersRef.current = [];
    setOpenedRanks(isPreviewMode ? new Set() : readSessionOpened(storageKey));
  }, [storageKey, isPreviewMode]);

  useEffect(() => {
    return () => {
      for (const id of unwrapTimersRef.current) {
        window.clearTimeout(id);
      }
      unwrapTimersRef.current = [];
    };
  }, []);

  const orderedEntries = useMemo(() => {
    const byRank = new Map<number, YearRecapEntryDTO>();
    for (const item of entries) {
      if (item.category === category) {
        byRank.set(item.rank, item);
      }
    }
    return REVEAL_ORDER.map((rank) => byRank.get(rank)).filter(
      (item): item is YearRecapEntryDTO => Boolean(item)
    );
  }, [entries, category]);

  const secondaryEntries = useMemo(
    () => orderedEntries.filter((e) => e.rank !== 1),
    [orderedEntries]
  );
  const heroEntry = useMemo(
    () => orderedEntries.find((e) => e.rank === 1) ?? null,
    [orderedEntries]
  );

  const unopenedEntries = useMemo(
    () => orderedEntries.filter((e) => !openedRanks.has(e.rank)),
    [orderedEntries, openedRanks]
  );

  const commitOpened = useCallback(
    (updater: (prev: Set<number>) => Set<number>) => {
      setOpenedRanks((prev) => {
        const next = updater(prev);
        if (!isPreviewMode) {
          writeSessionOpened(storageKey, next);
        }
        return next;
      });
    },
    [isPreviewMode, storageKey]
  );

  const triggerUnwrapRank = useCallback(
    (rank: YearRecapRank) => {
      if (openedRanks.has(rank) || unwrappingRank === rank) return;

      const el = boxRefs.current.get(rank);
      const fireParticles = () => {
        if (el) {
          const rect = el.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + Math.min(rect.height * 0.45, 160);
          onBurst(cx, cy, rank === 1 ? 'grand' : 'soft');
        } else {
          onBurst(window.innerWidth / 2, window.innerHeight * 0.4, rank === 1 ? 'grand' : 'soft');
        }
        if (rank === 1) {
          onGrandFinale();
        }
      };

      if (!festiveMotionEnabled) {
        commitOpened((prev) => new Set(prev).add(rank));
        return;
      }

      setUnwrappingRank(rank);
      const timerId = window.setTimeout(() => {
        fireParticles();
        setUnwrappingRank((current) => (current === rank ? null : current));
        commitOpened((prev) => new Set(prev).add(rank));
      }, 290);
      unwrapTimersRef.current.push(timerId);
    },
    [openedRanks, unwrappingRank, festiveMotionEnabled, onBurst, onGrandFinale, commitOpened]
  );

  // Sequential Auto-Unwrap (5 -> 4 -> 3 -> 2 -> 1)
  useEffect(() => {
    if (!isAutoPlaying) return;
    const nextToOpen = orderedEntries.find((e) => !openedRanks.has(e.rank));
    if (!nextToOpen) {
      setIsAutoPlaying(false);
      return;
    }

    const delayMs =
      openedRanks.size === 0
        ? 180
        : nextToOpen.rank === 1
          ? 1450
          : 1100;

    const timerId = window.setTimeout(() => {
      const targetEl = boxRefs.current.get(nextToOpen.rank);
      if (targetEl) {
        const rect = targetEl.getBoundingClientRect();
        if (rect.top < 80 || rect.bottom > window.innerHeight - 40) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      triggerUnwrapRank(nextToOpen.rank);
    }, delayMs);

    return () => window.clearTimeout(timerId);
  }, [isAutoPlaying, orderedEntries, openedRanks, triggerUnwrapRank]);

  const handleOpenAll = () => {
    setIsAutoPlaying(false);
    setUnwrappingRank(null);
    const hasHero = orderedEntries.some((e) => e.rank === 1 && !openedRanks.has(1));
    commitOpened(() => new Set(orderedEntries.map((e) => e.rank)));
    if (festiveMotionEnabled && unopenedEntries.length > 0) {
      if (hasHero) {
        onGrandFinale();
      } else {
        onBurst(window.innerWidth / 2, window.innerHeight * 0.35, 'grand');
      }
    }
  };

  const handleRewrapAll = () => {
    setIsAutoPlaying(false);
    setUnwrappingRank(null);
    commitOpened(() => new Set());
  };

  if (orderedEntries.length === 0) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#141419]/80 px-6 py-12 text-center">
        <div className="mx-auto w-12 h-12 rounded-xl border border-white/10 bg-[#1D1D24] flex items-center justify-center text-[#9A968E] mb-4">
          {getCategoryIcon(category, 'w-5 h-5')}
        </div>
        <p className="font-display text-xl text-[#F5F3EE]">
          В категории «{YEAR_RECAP_CATEGORY_LABELS[category]}» пока пусто
        </p>
        <p className="mt-1.5 text-sm text-[#9A968E]">
          {memberUsername} ещё не добавил(а) подарки для этой категории за {year} год.
        </p>
      </div>
    );
  }

  const openedCount = orderedEntries.length - unopenedEntries.length;
  const allOpened = unopenedEntries.length === 0;

  return (
    <div className="space-y-6">
      {/* Stage controls ribbon */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-[#D4A853]">
            {getCategoryIcon(category, 'w-3.5 h-3.5')}
            <span>{YEAR_RECAP_CATEGORY_LABELS[category]}</span>
            <span className="text-white/25">·</span>
            <span className="font-mono text-[#9A968E] tabular-nums">
              Открыто {openedCount} из {orderedEntries.length}
            </span>
          </div>
          <p className="text-sm text-[#9A968E]">
            {allOpened
              ? `Все подарки участника ${memberUsername} в этой категории распакованы.`
              : 'Нажимайте на коробки в любом порядке или запустите авто-распаковку от 5-го места к 1-му.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!allOpened && (
            <button
              type="button"
              onClick={() => setIsAutoPlaying((prev) => !prev)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              {isAutoPlaying ? (
                <>
                  <Pause className="w-4 h-4" />
                  <span>Пауза</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  <span>Авто-распаковка (5 → 1)</span>
                </>
              )}
            </button>
          )}

          {!allOpened && (
            <button
              type="button"
              onClick={handleOpenAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/14 bg-[#1D1D24] hover:border-[#D4A853]/50 text-[#F5F3EE] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-4 h-4 text-[#D4A853]" />
              <span>Открыть все</span>
            </button>
          )}

          {openedCount > 0 && (
            <button
              type="button"
              onClick={handleRewrapAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/12 bg-transparent hover:bg-white/[0.04] text-[#9A968E] hover:text-[#F5F3EE] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Упаковать снова</span>
            </button>
          )}
        </div>
      </div>

      {/* Countdown gifts 5 -> 4 -> 3 -> 2 */}
      {secondaryEntries.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {secondaryEntries.map((entry) => (
            <GiftBoxCard
              key={entry.rank}
              entry={entry}
              isOpened={openedRanks.has(entry.rank)}
              isUnwrapping={unwrappingRank === entry.rank}
              festiveMotionEnabled={festiveMotionEnabled}
              isHeroRank={false}
              boxRef={(el) => {
                if (el) boxRefs.current.set(entry.rank, el);
                else boxRefs.current.delete(entry.rank);
              }}
              onClickUnwrap={triggerUnwrapRank}
            />
          ))}
        </div>
      )}

      {/* Grand Climax: Rank #1 Centerpiece */}
      {heroEntry && (
        <div className="pt-2">
          <div className="flex items-center gap-3 mb-3">
            <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#D4A853]/40 to-transparent" />
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.22em] text-[#D4A853]">
              <Sparkles className="w-3.5 h-3.5" />
              Главный выбор · 1 место
            </span>
            <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#D4A853]/40 to-transparent" />
          </div>

          <GiftBoxCard
            entry={heroEntry}
            isOpened={openedRanks.has(heroEntry.rank)}
            isUnwrapping={unwrappingRank === heroEntry.rank}
            festiveMotionEnabled={festiveMotionEnabled}
            isHeroRank={true}
            boxRef={(el) => {
              if (el) boxRefs.current.set(heroEntry.rank, el);
              else boxRefs.current.delete(heroEntry.rank);
            }}
            onClickUnwrap={triggerUnwrapRank}
          />
        </div>
      )}
    </div>
  );
}
