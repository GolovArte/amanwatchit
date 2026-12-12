import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
} from 'motion/react';
import {
  ArrowDownUp,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Coins,
  RotateCcw,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useBackdropClose } from '../../hooks/useBackdropClose';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useModalBackNavigation } from '../../hooks/useModalBackNavigation';
import { useToast } from '../../components/Layout';
import { PosterImage } from '../../components/PosterImage';
import { WatchRezkaButton } from '../../components/WatchRezkaButton';
import {
  CATEGORY_LABELS,
  isGameEntry,
  normalizeTitleCategory,
  type TitleCategory,
} from '../../types';
import { WinnerTimelineCard, type TimelineWinnerEntry } from './WinnerTimelineCard';

const CATEGORY_OPTIONS: Array<{ value: TitleCategory | 'all'; label: string }> = [
  { value: 'all', label: 'Все' },
  { value: 'movie', label: 'Фильмы' },
  { value: 'series', label: 'Сериалы' },
  { value: 'cartoon', label: 'Мультфильмы / Аниме' },
  { value: 'game', label: 'Игры' },
];

const WINNERS_PAGE_BG_URL = '/assets/aistudio/images__4__51b063ec.jpg';
const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

function parseWinnerDate(raw: string): Date {
  if (!raw) return new Date(0);
  const trimmed = raw.trim();
  const normalized = trimmed.includes('T')
    ? trimmed
    : `${trimmed.replace(' ', 'T')}${trimmed.endsWith('Z') ? '' : 'Z'}`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed;
}

function formatChapterLabel(date: Date): string {
  const formatted = date.toLocaleDateString('ru-RU', {
    month: 'long',
    year: 'numeric',
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1).replace(/\s*г\.?$/, '');
}

function formatFullDate(date: Date): string {
  return date
    .toLocaleDateString('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    .replace(/\s*г\.?$/, '');
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface TimelineChapter {
  key: string;
  label: string;
  entries: TimelineWinnerEntry[];
}

export function WinnersPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const prefersReducedMotion = useReducedMotion();

  const [searchText, setSearchText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<TitleCategory | 'all'>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [selectedSpinId, setSelectedSpinId] = useState<number | null>(null);
  const detailBackdropClose = useBackdropClose(() => setSelectedSpinId(null));

  const winnersQuery = useQuery({
    queryKey: ['winners'],
    queryFn: api.listWinners,
  });

  const returnToLotsMutation = useMutation({
    mutationFn: ({ titleId, category }: { titleId: number; category: TitleCategory }) =>
      api.returnWinnerToLots(titleId, category),
    onSuccess: (created) => {
      notify(
        `«${created.catalog_item.title.name}» возвращён в лоты (${CATEGORY_LABELS[created.catalog_item.category]}) с 0 е-баллов.`,
        'success'
      );
      queryClient.invalidateQueries({ queryKey: ['winners'] });
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
      queryClient.invalidateQueries({ queryKey: ['site-titles'] });
      queryClient.invalidateQueries({ queryKey: ['requests'] });
      queryClient.invalidateQueries({ queryKey: ['current-auction'] });
      queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });
      queryClient.invalidateQueries({ queryKey: ['watched'] });
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось вернуть тайтл в лоты.',
        'error'
      );
    },
  });

  // Assign stable historical chronicle numbers (#1 = first win ever, #N = most recent win)
  const indexedEntries = useMemo<TimelineWinnerEntry[]>(() => {
    const raw = winnersQuery.data ?? [];
    const total = raw.length;
    return raw.map((winner, idx) => {
      const date = parseWinnerDate(winner.won_at);
      return {
        winner,
        winNumber: total - idx,
        date,
        formattedDate: formatFullDate(date),
        formattedTime: formatTime(date),
        isLatest: idx === 0,
      };
    });
  }, [winnersQuery.data]);

  const filteredEntries = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const list = indexedEntries.filter(({ winner }) => {
      if (
        categoryFilter !== 'all' &&
        normalizeTitleCategory(winner.category) !== categoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        winner.title.name.toLowerCase().includes(q) ||
        (winner.title.original_name ?? '').toLowerCase().includes(q) ||
        winner.auction_name.toLowerCase().includes(q)
      );
    });
    return sortOrder === 'newest' ? list : [...list].reverse();
  }, [indexedEntries, searchText, categoryFilter, sortOrder]);

  // Group filtered timeline entries into chronological Month + Year chapters
  const chapters = useMemo<TimelineChapter[]>(() => {
    const groups: TimelineChapter[] = [];
    for (const entry of filteredEntries) {
      const year = entry.date.getFullYear();
      const month = String(entry.date.getMonth() + 1).padStart(2, '0');
      const key = `${year}-${month}`;
      const existing = groups[groups.length - 1];
      if (existing && existing.key === key) {
        existing.entries.push(entry);
      } else {
        groups.push({
          key,
          label: formatChapterLabel(entry.date),
          entries: [entry],
        });
      }
    }
    return groups;
  }, [filteredEntries]);

  const selectedEntry = useMemo(
    () => indexedEntries.find((item) => item.winner.spin_id === selectedSpinId) ?? null,
    [indexedEntries, selectedSpinId]
  );

  useBodyScrollLock(Boolean(selectedEntry));
  useModalBackNavigation(Boolean(selectedEntry), () => setSelectedSpinId(null));

  // Close modal on Escape
  useEffect(() => {
    if (!selectedSpinId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedSpinId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedSpinId]);

  const totalCount = indexedEntries.length;
  const uniqueTitlesCount = useMemo(() => {
    const ids = new Set(indexedEntries.map((item) => item.winner.title.id));
    return ids.size;
  }, [indexedEntries]);

  const scrollToChapter = (chapterKey: string) => {
    const el = document.getElementById(`winner-chapter-${chapterKey}`);
    if (el) {
      el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  };

  return (
    <>
      {/* Full-viewport atmospheric backdrop for the Winners («Победители») tab */}
      <div
        aria-hidden="true"
        className="page-backdrop-fixed z-0 pointer-events-none select-none overflow-hidden bg-[#0B0B0E]"
      >
        <img
          src={WINNERS_PAGE_BG_URL}
          alt=""
          className="w-full h-full object-contain object-center opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0E]/65 via-[#0B0B0E]/45 to-[#0B0B0E]/88" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_22%,rgba(11,11,14,0.8)_100%)]" />
      </div>

      <div className="relative z-10 space-y-8 pb-10">
        {/* Editorial Chronicle Header */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.48, ease: EASE_OUT_EXPO }}
          className="flex flex-col gap-5 border-b border-white/[0.08] pb-6"
        >
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
              Хроника победителей
            </h1>
            <p className="mt-2 text-sm text-[#9A968E] max-w-2xl leading-relaxed">
              История всех тайтлов, выпавших на колесе аукциона. Любой участник может вернуть
              победителя в активные лоты для нового раунда с 0 е-баллов — прошлые победы и ставки
              остаются в хронике.
            </p>
          </div>

          <div className="w-full pt-4 border-t border-white/[0.08]">
            <div
              className={`w-full grid items-center ${
                uniqueTitlesCount > 0 && uniqueTitlesCount !== totalCount
                  ? 'grid-cols-2'
                  : 'grid-cols-1'
              }`}
            >
              <div className="text-center px-3">
                <p className="text-xs text-[#9A968E]">Всего побед</p>
                <p className="mt-0.5 text-xl font-mono font-semibold tabular-nums text-[#D4A853]">
                  {totalCount}
                </p>
              </div>
              {uniqueTitlesCount > 0 && uniqueTitlesCount !== totalCount && (
                <div className="text-center px-3 border-l border-white/[0.08]">
                  <p className="text-xs text-[#9A968E]">Уникальных тайтлов</p>
                  <p className="mt-0.5 text-xl font-mono font-semibold tabular-nums text-[#F5F3EE]">
                    {uniqueTitlesCount}
                  </p>
                </div>
              )}
            </div>
          </div>
        </motion.div>

        {/* Interactive Filter, Search, Sort & Chapter Quick-Jump Bar */}
        {totalCount > 0 && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, delay: 0.06, ease: EASE_OUT_EXPO }}
            className="space-y-3.5"
          >
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
              {/* Category Filter Dropdown */}
              <select
                aria-label="Фильтр по категории"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as TitleCategory | 'all')}
                className="order-1 flex-1 basis-0 min-w-0 sm:flex-none sm:basis-auto sm:w-36 h-9 px-2.5 sm:px-3 rounded-lg bg-[#141419]/30 backdrop-blur-md border border-white/15 text-xs font-medium text-[#F5F3EE] focus:border-[#D4A853] focus:bg-[#141419]/45 focus:outline-none cursor-pointer truncate"
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {/* Search */}
              <div className="order-3 sm:order-2 relative w-full h-9 sm:flex-1 sm:max-w-64 sm:ml-auto">
                <Search className="w-4 h-4 text-[#9A968E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Поиск по названию или аукциону..."
                  className="w-full h-9 pl-9 pr-8 rounded-lg bg-[#141419]/30 backdrop-blur-md border border-white/15 text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:bg-[#141419]/45 focus:outline-none"
                />
                {searchText && (
                  <button
                    type="button"
                    onClick={() => setSearchText('')}
                    aria-label="Очистить поиск"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Chronological Direction Toggle */}
              <button
                type="button"
                onClick={() =>
                  setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))
                }
                className="order-2 sm:order-3 flex-1 basis-0 min-w-0 sm:flex-none sm:basis-auto sm:w-44 h-9 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 rounded-lg bg-[#141419]/30 backdrop-blur-md border border-white/15 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] transition-colors whitespace-nowrap cursor-pointer"
              >
                <ArrowDownUp className="w-3.5 h-3.5 shrink-0 text-[#D4A853]" />
                <span className="whitespace-nowrap">
                  {sortOrder === 'newest' ? 'Сначала новые' : 'Сначала первые'}
                </span>
              </button>
            </div>

            {/* Chapter Quick-Jump Rail when multiple months exist */}
            {chapters.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <span className="inline-flex items-center gap-1.5 text-xs text-[#68655F] whitespace-nowrap shrink-0">
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span>Периоды:</span>
                </span>
                <div className="flex items-center gap-1.5">
                  {chapters.map((chapter) => (
                    <button
                      key={chapter.key}
                      type="button"
                      onClick={() => scrollToChapter(chapter.key)}
                      className="px-2.5 py-1 rounded-md border border-white/15 bg-[#141419]/30 backdrop-blur-md text-xs text-[#9A968E] hover:border-[#D4A853]/50 hover:text-[#D4A853] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {chapter.label}{' '}
                      <span className="font-mono tabular-nums text-[#68655F]">
                        ({chapter.entries.length})
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}

        {/* Timeline Content */}
        {winnersQuery.isLoading ? (
          <div className="relative max-w-5xl mx-auto py-6 space-y-8">
            <div
              aria-hidden="true"
              className="hidden lg:block absolute left-1/2 top-0 bottom-0 w-px -translate-x-1/2 bg-white/[0.08]"
            />
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="grid grid-cols-1 lg:grid-cols-[1fr_72px_1fr] items-center gap-4"
              >
                <div
                  className={
                    n % 2 === 1
                      ? 'h-48 rounded-xl bg-[#141419]/30 backdrop-blur-md animate-pulse border border-white/15'
                      : 'hidden lg:block'
                  }
                />
                <div className="hidden lg:flex justify-center">
                  <div className="w-10 h-10 rounded-full bg-[#141419]/40 border border-white/15" />
                </div>
                <div
                  className={
                    n % 2 === 0
                      ? 'h-48 rounded-xl bg-[#141419]/30 backdrop-blur-md animate-pulse border border-white/15'
                      : 'hidden lg:block'
                  }
                />
              </div>
            ))}
          </div>
        ) : winnersQuery.isError ? (
          <div className="p-6 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 text-sm text-[#FCA5A5]">
            Не удалось загрузить хронику победителей. Обновите страницу.
          </div>
        ) : totalCount === 0 ? (
          <div className="p-12 rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md text-center space-y-3">
            <Trophy className="w-8 h-8 text-[#D4A853]/70 mx-auto" />
            <p className="font-display text-xl text-[#F5F3EE]">Победителей пока нет</p>
            <p className="text-sm text-[#9A968E] max-w-md mx-auto">
              Запустите первый аукцион на главной странице — выбранный колесом тайтл откроет
              хронику победителей.
            </p>
            <div className="pt-2">
              <Link
                to="/catalog#auctions"
                className="inline-flex px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors"
              >
                Перейти к аукциону
              </Link>
            </div>
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="p-10 rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md text-center space-y-3">
            <p className="text-sm text-[#9A968E]">По заданному фильтру победителей не найдено.</p>
            <button
              type="button"
              onClick={() => {
                setSearchText('');
                setCategoryFilter('all');
              }}
              className="px-3.5 py-1.5 rounded-lg border border-white/12 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] transition-colors cursor-pointer"
            >
              Сбросить фильтры
            </button>
          </div>
        ) : (
          <WinnersTimelineTrack
            chapters={chapters}
            totalShown={filteredEntries.length}
            prefersReducedMotion={Boolean(prefersReducedMotion)}
            returningTitleId={
              returnToLotsMutation.isPending
                ? (returnToLotsMutation.variables?.titleId ?? null)
                : null
            }
            onReturnToLots={(titleId, category) =>
              returnToLotsMutation.mutate({ titleId, category })
            }
            onSelectDetail={(spinId) => setSelectedSpinId(spinId)}
          />
        )}
      </div>

      {/* Expanded Winner Chronicle Detail Modal */}
      <AnimatePresence>
        {selectedEntry && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 sm:p-6 overscroll-contain"
            role="dialog"
            aria-modal="true"
            aria-labelledby="winner-detail-modal-title"
            {...detailBackdropClose}
          >
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-3xl max-h-[86vh] rounded-2xl border border-white/15 bg-[#141419]/75 backdrop-blur-xl overflow-hidden shadow-2xl flex flex-col"
            >
              {selectedEntry.winner.title.backdrop_url && (
                <div className="relative h-32 sm:h-40 w-full shrink-0 overflow-hidden bg-[#0B0B0E]">
                  <img
                    src={selectedEntry.winner.title.backdrop_url}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover opacity-35"
                  />
                  <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0E]/20 via-[#141419]/65 to-[#141419]" />
                </div>
              )}

              <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
                <WatchRezkaButton
                  titleName={selectedEntry.winner.title.name}
                  category={selectedEntry.winner.category}
                  title={selectedEntry.winner.title}
                  className="bg-[#0B0B0E]/80 backdrop-blur-sm py-2 px-3"
                />
                <button
                  type="button"
                  onClick={() => setSelectedSpinId(null)}
                  aria-label="Закрыть карточку победителя"
                  className="p-2 rounded-lg bg-[#0B0B0E]/75 border border-white/12 text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div
                className={`flex-1 overflow-y-auto overscroll-contain px-6 sm:px-8 pb-7 ${
                  selectedEntry.winner.title.backdrop_url
                    ? '-mt-14 sm:-mt-16 relative z-[1]'
                    : 'pt-7'
                }`}
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                  <div className="md:col-span-4 space-y-4">
                    <div className="w-40 sm:w-48 md:w-full mx-auto md:mx-0 aspect-[2/3] rounded-xl overflow-hidden bg-[#0B0B0E] border border-white/10 shadow-xl">
                      <PosterImage
                        src={selectedEntry.winner.title.poster_url}
                        alt={selectedEntry.winner.title.name}
                        isGame={isGameEntry(
                          selectedEntry.winner.category,
                          selectedEntry.winner.title
                        )}
                      />
                    </div>

                    <div className="p-4 rounded-xl bg-[#0B0B0E]/45 backdrop-blur-sm border border-white/10 space-y-2.5 text-xs">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[#9A968E]">Дата победы</span>
                        <span className="font-mono tabular-nums text-[#F5F3EE]">
                          {selectedEntry.formattedDate}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[#9A968E]">Вес на колесе</span>
                        <span className="font-mono tabular-nums text-[#D4A853] font-semibold">
                          {selectedEntry.winner.effective_weight}/
                          {selectedEntry.winner.total_weight} (
                          {(selectedEntry.winner.probability * 100).toFixed(1)}%)
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[#9A968E]">Е-баллов в раунде</span>
                        <span className="font-mono tabular-nums text-[#F5F3EE] inline-flex items-center gap-1">
                          <Coins className="w-3 h-3 text-[#D4A853]" />
                          {selectedEntry.winner.coins_total.toLocaleString('ru-RU')}
                        </span>
                      </div>

                      <div className="pt-2 space-y-2">
                        {selectedEntry.winner.is_currently_in_lots ? (
                          <Link
                            to="/catalog"
                            onClick={() => setSelectedSpinId(null)}
                            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border border-[#22C55E]/35 bg-[#22C55E]/10 text-xs font-semibold text-[#86EFAC] hover:bg-[#22C55E]/15 transition-colors"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Уже в лотах</span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          </Link>
                        ) : (
                          <button
                            type="button"
                            disabled={
                              returnToLotsMutation.isPending &&
                              returnToLotsMutation.variables?.titleId ===
                                selectedEntry.winner.title.id
                            }
                            onClick={() =>
                              returnToLotsMutation.mutate({
                                titleId: selectedEntry.winner.title.id,
                                category: selectedEntry.winner.category,
                              })
                            }
                            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {returnToLotsMutation.isPending &&
                              returnToLotsMutation.variables?.titleId ===
                                selectedEntry.winner.title.id
                                ? 'Возвращаем...'
                                : 'Вернуть в лоты (0 е-баллов)'}
                            </span>
                          </button>
                        )}

                        <Link
                          to={`/auction/${selectedEntry.winner.auction_id}`}
                          onClick={() => setSelectedSpinId(null)}
                          className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-white/12 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] transition-colors"
                        >
                          <span className="truncate">{selectedEntry.winner.auction_name}</span>
                          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                        </Link>
                      </div>
                    </div>
                  </div>

                  <div className="md:col-span-8 flex flex-col min-w-0 pt-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#9A968E] mb-2">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-[#D4A853]">
                        <Trophy className="w-3.5 h-3.5 shrink-0" />
                        <span>Победа #{selectedEntry.winNumber}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#F5F3EE] font-medium">
                        {CATEGORY_LABELS[selectedEntry.winner.category]}
                      </span>
                      {selectedEntry.winner.title.release_date && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {selectedEntry.winner.title.release_date.slice(0, 4)}
                          </span>
                        </>
                      )}
                      {selectedEntry.winner.title.tmdb_rating !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[#D4A853] font-semibold">
                            ★ {selectedEntry.winner.title.tmdb_rating.toFixed(1)}
                          </span>
                        </>
                      )}
                      {selectedEntry.winner.title_win_count > 1 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[#86EFAC] font-medium">
                            Всего побед: {selectedEntry.winner.title_win_count}
                          </span>
                        </>
                      )}
                    </div>

                    <h2
                      id="winner-detail-modal-title"
                      className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE] leading-tight pr-8"
                    >
                      {selectedEntry.winner.title.name}
                    </h2>

                    {selectedEntry.winner.title.original_name &&
                      selectedEntry.winner.title.original_name !==
                        selectedEntry.winner.title.name && (
                        <p className="mt-1 text-sm text-[#9A968E]">
                          {selectedEntry.winner.title.original_name}
                        </p>
                      )}

                    {(selectedEntry.winner.title.platforms?.length ?? 0) > 0 && (
                      <div className="mt-3 text-xs text-[#9A968E]">
                        Платформы:{' '}
                        <span className="text-[#F5F3EE]">
                          {selectedEntry.winner.title.platforms!.join(' · ')}
                        </span>
                      </div>
                    )}

                    {selectedEntry.winner.title.genres.length > 0 && (
                      <div className="mt-2 text-xs text-[#9A968E]">
                        Жанры:{' '}
                        <span className="text-[#F5F3EE]">
                          {selectedEntry.winner.title.genres.join(', ')}
                        </span>
                      </div>
                    )}

                    <div className="mt-5 space-y-1.5">
                      <h3 className="text-xs font-semibold text-[#9A968E]">Описание</h3>
                      {selectedEntry.winner.title.overview ? (
                        <p className="text-sm text-[#E2DFD9] leading-relaxed whitespace-pre-line">
                          {selectedEntry.winner.title.overview}
                        </p>
                      ) : (
                        <p className="text-sm text-[#68655F]">
                          Описание для этого тайтла не указано.
                        </p>
                      )}
                    </div>

                    {selectedEntry.winner.title.why_watch && (
                      <>
                        <hr className="border-0 h-px bg-white/12 my-5" />
                        <div className="space-y-1.5">
                          <h3 className="text-xs font-semibold text-[#D4A853]">
                            {isGameEntry(
                              selectedEntry.winner.category,
                              selectedEntry.winner.title
                            )
                              ? 'Почему стоит сыграть'
                              : 'Почему стоит посмотреть'}
                          </h3>
                          <p className="text-sm text-[#F5F3EE] leading-relaxed whitespace-pre-line">
                            {selectedEntry.winner.title.why_watch}
                          </p>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

interface WinnersTimelineTrackProps {
  chapters: TimelineChapter[];
  totalShown: number;
  prefersReducedMotion: boolean;
  returningTitleId: number | null;
  onReturnToLots: (titleId: number, category: TitleCategory) => void;
  onSelectDetail: (spinId: number) => void;
}

function WinnersTimelineTrack({
  chapters,
  totalShown,
  prefersReducedMotion,
  returningTitleId,
  onReturnToLots,
  onSelectDetail,
}: WinnersTimelineTrackProps) {
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: timelineRef,
    offset: ['start 72%', 'end 82%'],
  });
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 110,
    damping: 26,
    restDelta: 0.001,
  });

  let runningCardIndex = 0;

  return (
    <div ref={timelineRef} className="relative pt-2 pb-10">
      {/* Vertical Timeline Spine: left-aligned on mobile/tablet, centered on desktop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 bottom-4 left-5 lg:left-1/2 -translate-x-1/2 w-[2px] overflow-hidden"
      >
        {/* Static hairline base track */}
        <div className="absolute inset-0 bg-gradient-to-b from-white/[0.04] via-white/[0.11] to-white/[0.03]" />

        {/* Subtle continuous golden light shimmer travelling along the spine */}
        {!prefersReducedMotion && (
          <div className="animate-timeline-beam-flow absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-transparent via-[#E5BC6B]/65 to-transparent" />
        )}

        {/* Scroll-driven champagne-gold progress beam */}
        <motion.div
          style={{
            scaleY: prefersReducedMotion ? 1 : smoothProgress,
            transformOrigin: 'top center',
          }}
          className="absolute inset-0 bg-gradient-to-b from-[#D4A853] via-[#F2D28B] to-[#D4A853]/85 shadow-[0_0_16px_rgba(212,168,83,0.65)]"
        />
      </div>

      {/* Chapters & Alternating Entries */}
      <div className="space-y-12">
        {chapters.map((chapter) => (
          <section
            key={chapter.key}
            id={`winner-chapter-${chapter.key}`}
            className="scroll-mt-24 space-y-8"
          >
            {/* Editorial Month/Year Chapter Divider straddling the spine */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10, scale: 0.96 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              viewport={{ once: true, amount: 0.4 }}
              transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
              className="relative z-20 flex items-center lg:justify-center pl-12 sm:pl-14 lg:pl-0"
            >
              {/* Small mobile spine diamond marker */}
              <span
                aria-hidden="true"
                className="lg:hidden absolute left-5 -translate-x-1/2 w-2.5 h-2.5 rotate-45 border border-[#D4A853] bg-[#0B0B0E]"
              />
              <div className="inline-flex items-center gap-3 px-4 py-1.5 rounded-lg border border-[#D4A853]/30 bg-[#141419]/40 backdrop-blur-md shadow-[0_6px_24px_rgba(0,0,0,0.45)]">
                <span className="font-display text-base sm:text-lg font-semibold text-[#F5F3EE]">
                  {chapter.label}
                </span>
                <span aria-hidden="true" className="text-[#68655F]">
                  ·
                </span>
                <span className="text-xs font-mono tabular-nums text-[#D4A853]">
                  {chapter.entries.length}
                </span>
              </div>
            </motion.div>

            {/* Timeline Items inside this Month/Year Chapter */}
            <div className="space-y-8 lg:space-y-10">
              <AnimatePresence mode="popLayout">
                {chapter.entries.map((entry) => {
                  const side: 'left' | 'right' = runningCardIndex % 2 === 0 ? 'left' : 'right';
                  runningCardIndex += 1;

                  return (
                    <WinnerTimelineCard
                      key={entry.winner.spin_id}
                      entry={entry}
                      side={side}
                      isReturning={returningTitleId === entry.winner.title.id}
                      onReturnToLots={onReturnToLots}
                      onSelectDetail={(item) => onSelectDetail(item.winner.spin_id)}
                    />
                  );
                })}
              </AnimatePresence>
            </div>
          </section>
        ))}
      </div>

      {/* Bottom Chronicle Finial Cap */}
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.85 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
        className="relative z-20 mt-12 flex items-center lg:justify-center pl-12 sm:pl-14 lg:pl-0"
      >
        <span
          aria-hidden="true"
          className="lg:hidden absolute left-5 -translate-x-1/2 w-3 h-3 rounded-full border border-[#D4A853]/70 bg-[#141419]"
        />
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border border-white/15 bg-[#141419]/35 backdrop-blur-md text-xs text-[#9A968E]">
          <Trophy className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
          <span>
            Показано побед:{' '}
            <span className="font-mono tabular-nums text-[#F5F3EE] font-semibold">
              {totalShown}
            </span>
          </span>
        </div>
      </motion.div>
    </div>
  );
}
