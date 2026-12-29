import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Coins,
  Crown,
  Flame,
  RotateCcw,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useBackdropClose } from '../../hooks/useBackdropClose';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useModalBackNavigation } from '../../hooks/useModalBackNavigation';
import { useToast } from '../../components/Layout';
import { PosterImage } from '../../components/PosterImage';
import { EliminationHistoryList } from '../../components/EliminationHistoryList';
import { StarRatingInput } from '../../components/AddToWatchedModal';
import { WatchRezkaButton } from '../../components/WatchRezkaButton';
import {
  WatchedReviewCharHint,
  formatWatchedRewardToast,
} from '../../components/WatchedRewardHint';
import {
  CATEGORY_LABELS,
  getMediaDomainForEntry,
  getWatchStatusLabel,
  hasActivePremiumPrivileges,
  isGameEntry,
  isReadingEntry,
  type TitleCategory,
  type TitleDTO,
  type WatchedEntryDTO,
  type WatchedReviewRewardProgressDTO,
} from '../../types';
import type { TimelineWinnerEntry } from './WinnerTimelineCard';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

interface WinnerDetailModalProps {
  entry: TimelineWinnerEntry | null;
  returningTitleId: number | null;
  onReturnToLots: (titleId: number, category: TitleCategory) => void;
  onClose: () => void;
}

export function WinnerDetailModal({
  entry,
  returningTitleId,
  onReturnToLots,
  onClose,
}: WinnerDetailModalProps) {
  const { user, updateBalanceLocal } = useAuth();
  const prefersReducedMotion = useReducedMotion();
  const canUsePremiumReviewPanel = hasActivePremiumPrivileges(user);
  const detailBackdropClose = useBackdropClose(onClose);

  useBodyScrollLock(Boolean(entry));
  useModalBackNavigation(Boolean(entry), onClose);

  useEffect(() => {
    if (!entry) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [entry, onClose]);

  const myWatchedQuery = useQuery({
    queryKey: ['watched', user?.id, 'all'],
    queryFn: () => api.listWatched(user!.id),
    enabled: Boolean(user && canUsePremiumReviewPanel && entry !== null),
  });

  const rewardStatusQuery = useQuery({
    queryKey: ['watched-reward-status'],
    queryFn: api.getWatchedRewardStatus,
    enabled: Boolean(user && canUsePremiumReviewPanel && entry !== null),
  });

  return (
    <AnimatePresence>
      {entry && (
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
            data-quest-clue-surface={`modal:winner-detail:${entry.winner.spin_id}`}
            data-quest-clue-label="Карточка победителя аукциона"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-3xl max-h-[86vh] rounded-2xl border border-white/15 bg-[#141419]/75 backdrop-blur-xl overflow-hidden shadow-2xl flex flex-col"
          >
            {entry.winner.title.backdrop_url && (
              <div className="relative h-32 sm:h-40 w-full shrink-0 overflow-hidden bg-[#0B0B0E]">
                <img
                  src={entry.winner.title.backdrop_url}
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
                titleName={entry.winner.title.name}
                category={entry.winner.category}
                title={entry.winner.title}
                className="bg-[#0B0B0E]/80 backdrop-blur-sm py-2 px-3"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть карточку победителя"
                className="p-2 rounded-lg bg-[#0B0B0E]/75 border border-white/12 text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div
              className={`flex-1 overflow-y-auto overscroll-contain px-6 sm:px-8 pb-7 ${
                entry.winner.title.backdrop_url ? '-mt-14 sm:-mt-16 relative z-[1]' : 'pt-7'
              }`}
            >
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                <div className="md:col-span-4 space-y-4">
                  <div className="w-40 sm:w-48 md:w-full mx-auto md:mx-0 aspect-[2/3] rounded-xl overflow-hidden bg-[#0B0B0E] border border-white/10 shadow-xl">
                    <PosterImage
                      src={entry.winner.title.poster_url}
                      alt={entry.winner.title.name}
                      isGame={isGameEntry(entry.winner.category, entry.winner.title)}
                      isReading={isReadingEntry(entry.winner.category, entry.winner.title)}
                    />
                  </div>

                  <div className="p-4 rounded-xl bg-[#0B0B0E]/45 backdrop-blur-sm border border-white/10 space-y-2.5 text-xs">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[#9A968E]">Дата победы</span>
                      <span className="font-mono tabular-nums text-[#F5F3EE]">
                        {entry.formattedDate}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[#9A968E]">
                        {entry.winner.auction_type === 'elimination'
                          ? 'Вес на старте'
                          : 'Вес на колесе'}
                      </span>
                      <span className="font-mono tabular-nums text-[#D4A853] font-semibold">
                        {entry.winner.effective_weight}/{entry.winner.total_weight} (
                        {(entry.winner.probability * 100).toFixed(1)}%)
                      </span>
                    </div>
                    {entry.winner.auction_type === 'elimination' && (
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[#9A968E]">На выбывание</span>
                        <span className="font-mono tabular-nums text-[#FCA5A5]">
                          {entry.winner.initial_lots_count} лотов · {entry.winner.rounds_count} р.
                        </span>
                      </div>
                    )}
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[#9A968E]">Е-баллов на старте</span>
                      <span className="font-mono tabular-nums text-[#F5F3EE] inline-flex items-center gap-1">
                        <Coins className="w-3 h-3 text-[#D4A853]" />
                        {entry.winner.coins_total.toLocaleString('ru-RU')}
                      </span>
                    </div>

                    <div className="pt-2 space-y-2">
                      {entry.winner.is_currently_in_lots ? (
                        <Link
                          to="/catalog"
                          onClick={onClose}
                          className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border border-[#22C55E]/35 bg-[#22C55E]/10 text-xs font-semibold text-[#86EFAC] hover:bg-[#22C55E]/15 transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Уже в лотах</span>
                          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                        </Link>
                      ) : (
                        <button
                          type="button"
                          disabled={returningTitleId === entry.winner.title.id}
                          onClick={() =>
                            onReturnToLots(entry.winner.title.id, entry.winner.category)
                          }
                          className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {returningTitleId === entry.winner.title.id
                              ? 'Возвращаем...'
                              : 'Вернуть в лоты (0 е-баллов)'}
                          </span>
                        </button>
                      )}

                      <Link
                        to={`/auction/${entry.winner.auction_id}`}
                        onClick={onClose}
                        className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-white/12 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] transition-colors"
                      >
                        <span className="truncate">{entry.winner.auction_name}</span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                      </Link>
                    </div>
                  </div>
                </div>

                <div className="md:col-span-8 flex flex-col min-w-0 pt-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#9A968E] mb-2">
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-[#D4A853]">
                      <Trophy className="w-3.5 h-3.5 shrink-0" />
                      <span>Победа #{entry.winNumber}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#F5F3EE] font-medium">
                      {CATEGORY_LABELS[entry.winner.category]}
                    </span>
                    {entry.winner.title.release_date && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {entry.winner.title.release_date.slice(0, 4)}
                        </span>
                      </>
                    )}
                    {entry.winner.title.tmdb_rating !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[#D4A853] font-semibold">
                          ★ {entry.winner.title.tmdb_rating.toFixed(1)}
                        </span>
                      </>
                    )}
                    {entry.winner.title_win_count > 1 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[#86EFAC] font-medium">
                          Всего побед: {entry.winner.title_win_count}
                        </span>
                      </>
                    )}
                  </div>

                  <h2
                    id="winner-detail-modal-title"
                    className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE] leading-tight pr-8"
                  >
                    {entry.winner.title.name}
                  </h2>

                  {entry.winner.title.original_name &&
                    entry.winner.title.original_name !== entry.winner.title.name && (
                      <p className="mt-1 text-sm text-[#9A968E]">
                        {entry.winner.title.original_name}
                      </p>
                    )}

                  {(entry.winner.title.platforms?.length ?? 0) > 0 && (
                    <div className="mt-3 text-xs text-[#9A968E]">
                      Платформы:{' '}
                      <span className="text-[#F5F3EE]">
                        {entry.winner.title.platforms!.join(' · ')}
                      </span>
                    </div>
                  )}

                  {entry.winner.title.publisher && (
                    <div className="mt-3 text-xs text-[#9A968E]">
                      Издатель:{' '}
                      <span className="text-[#F5F3EE]">{entry.winner.title.publisher}</span>
                    </div>
                  )}
                  {entry.winner.title.total_issues != null && (
                    <div className="mt-2 text-xs text-[#9A968E]">
                      Выпусков:{' '}
                      <span className="font-mono tabular-nums text-[#F5F3EE]">
                        {entry.winner.title.total_issues}
                      </span>
                    </div>
                  )}
                  {(entry.winner.title.authors?.length ?? 0) > 0 && (
                    <div className="mt-2 text-xs text-[#9A968E]">
                      Авторы:{' '}
                      <span className="text-[#F5F3EE]">
                        {entry.winner.title.authors!.join(', ')}
                      </span>
                    </div>
                  )}

                  {entry.winner.title.genres.length > 0 && (
                    <div className="mt-2 text-xs text-[#9A968E]">
                      Жанры:{' '}
                      <span className="text-[#F5F3EE]">
                        {entry.winner.title.genres.join(', ')}
                      </span>
                    </div>
                  )}

                  <div className="mt-5 space-y-1.5">
                    <h3 className="text-xs font-semibold text-[#9A968E]">Описание</h3>
                    {entry.winner.title.overview ? (
                      <p className="text-sm text-[#E2DFD9] leading-relaxed whitespace-pre-line">
                        {entry.winner.title.overview}
                      </p>
                    ) : (
                      <p className="text-sm text-[#68655F]">
                        Описание для этого тайтла не указано.
                      </p>
                    )}
                  </div>

                  {entry.winner.title.why_watch && (
                    <>
                      <hr className="border-0 h-px bg-white/12 my-5" />
                      <div className="space-y-1.5">
                        <h3 className="text-xs font-semibold text-[#D4A853]">
                          {getMediaDomainForEntry(entry.winner.category, entry.winner.title) ===
                          'game'
                            ? 'Почему стоит сыграть'
                            : getMediaDomainForEntry(
                                  entry.winner.category,
                                  entry.winner.title
                                ) === 'reading'
                              ? 'Почему стоит прочитать'
                              : 'Почему стоит посмотреть'}
                        </h3>
                        <p className="text-sm text-[#F5F3EE] leading-relaxed whitespace-pre-line">
                          {entry.winner.title.why_watch}
                        </p>
                      </div>
                    </>
                  )}
                  {entry.winner.auction_type === 'elimination' &&
                    entry.winner.elimination_history.length > 0 && (
                      <>
                        <hr className="border-0 h-px bg-white/12 my-5" />
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FCA5A5]">
                              <Flame className="w-3.5 h-3.5 text-[#F87171] shrink-0" />
                              <span>Порядок выбывания</span>
                            </h3>
                            <span className="font-mono text-[11px] tabular-nums text-[#9A968E]">
                              {entry.winner.initial_lots_count} лотов · {entry.winner.rounds_count}{' '}
                              р.
                            </span>
                          </div>
                          <EliminationHistoryList
                            entries={entry.winner.elimination_history}
                            winnerName={entry.winner.title.name}
                            winnerWeight={entry.winner.effective_weight}
                            winnerInitialProbability={entry.winner.probability}
                            compact
                          />
                        </div>
                      </>
                    )}
                  {canUsePremiumReviewPanel && (
                    <>
                      <hr className="border-0 h-px bg-white/12 my-5" />
                      <WinnerPremiumReviewPanel
                        key={entry.winner.title.id}
                        title={entry.winner.title}
                        category={entry.winner.category}
                        existingEntry={
                          myWatchedQuery.data?.find(
                            (item) => item.title_id === entry.winner.title.id
                          ) ?? null
                        }
                        isLoadingEntry={myWatchedQuery.isLoading}
                        rewardProgress={rewardStatusQuery.data}
                        onBalanceChange={updateBalanceLocal}
                      />
                    </>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function getCurrentMonthIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatHalfStars(halfSteps: number): string {
  const stars = halfSteps / 2;
  return Number.isInteger(stars) ? `${stars}` : stars.toFixed(1);
}

interface WinnerPremiumReviewPanelProps {
  title: TitleDTO;
  category: TitleCategory;
  existingEntry: WatchedEntryDTO | null;
  isLoadingEntry: boolean;
  rewardProgress: WatchedReviewRewardProgressDTO | undefined;
  onBalanceChange: (nextBalance: number) => void;
}

function WinnerPremiumReviewPanel({
  title,
  category,
  existingEntry,
  isLoadingEntry,
  rewardProgress,
  onBalanceChange,
}: WinnerPremiumReviewPanelProps) {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const mediaDomain = getMediaDomainForEntry(category, title);
  const isGame = mediaDomain === 'game';
  const isReading = mediaDomain === 'reading';
  const watchedLabel = getWatchStatusLabel('watched', mediaDomain);
  const isAlreadyWatched = existingEntry?.watch_status === 'watched';

  const [rating, setRating] = useState<number | null>(existingEntry?.rating ?? null);
  const [notes, setNotes] = useState<string>(existingEntry?.notes ?? '');
  const [ratingError, setRatingError] = useState(false);

  useEffect(() => {
    setRating(existingEntry?.rating ?? null);
    setNotes(existingEntry?.notes ?? '');
    setRatingError(false);
  }, [existingEntry?.id, existingEntry?.rating, existingEntry?.notes, title.id]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const trimmedNotes = notes.trim();
      const targetDate =
        existingEntry?.watch_status === 'watched' && existingEntry.watched_date
          ? existingEntry.watched_date
          : getCurrentMonthIso();

      if (existingEntry) {
        return api.updateWatched(existingEntry.id, {
          watch_status: 'watched',
          watched_date: targetDate,
          rating,
          notes: trimmedNotes || null,
        });
      }

      return api.createWatched({
        title_id: title.id,
        category,
        watch_status: 'watched',
        watched_date: targetDate,
        rating,
        notes: trimmedNotes || undefined,
      });
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['watched'] });
      queryClient.invalidateQueries({ queryKey: ['watched-users'] });
      queryClient.invalidateQueries({ queryKey: ['watched-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['watched-collections'] });
      queryClient.invalidateQueries({ queryKey: ['site-titles'] });
      queryClient.invalidateQueries({ queryKey: ['watched-reward-status'] });
      if (saved.reward && saved.reward.coins_awarded > 0) {
        onBalanceChange(saved.reward.coins_balance);
        queryClient.invalidateQueries({ queryKey: ['my-transactions'] });
        queryClient.invalidateQueries({ queryKey: ['admin-transactions'] });
      }
      const baseMsg = isAlreadyWatched
        ? `Оценка и отзыв для «${title.name}» обновлены.`
        : `«${title.name}» ${
            isGame
              ? 'отмечена пройденной'
              : isReading
                ? 'отмечен прочитанным'
                : 'отмечен просмотренным'
          }.`;
      notify(formatWatchedRewardToast(baseMsg, saved.reward), 'success');
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : `Не удалось сохранить в «${watchedLabel}».`,
        'error'
      );
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (rating === null) {
      setRatingError(true);
      notify(
        isGame
          ? 'Поставьте оценку от 0.5 до 5 звёзд для пройденной игры.'
          : isReading
            ? 'Поставьте оценку от 0.5 до 5 звёзд для прочитанного тайтла.'
            : 'Поставьте оценку от 0.5 до 5 звёзд для просмотренного тайтла.',
        'error'
      );
      return;
    }
    setRatingError(false);
    saveMutation.mutate();
  };

  return (
    <section
      aria-label={
        isGame
          ? 'Отметка о прохождении и отзыв'
          : isReading
            ? 'Отметка о прочтении и отзыв'
            : 'Отметка о просмотре и отзыв'
      }
      className="rounded-xl border border-[#D4A853]/30 bg-[#0B0B0E]/55 backdrop-blur-sm p-4 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Crown className="w-4 h-4 text-[#D4A853] shrink-0" />
          <h3 className="text-xs font-semibold text-[#F5F3EE]">
            {isAlreadyWatched
              ? `Ваша оценка и отзыв · ${watchedLabel}`
              : isGame
                ? 'Отметить пройденной и оставить отзыв'
                : isReading
                  ? 'Отметить прочитанным и оставить отзыв'
                  : 'Отметить просмотренным и оставить отзыв'}
          </h3>
        </div>

        {isAlreadyWatched ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#86EFAC]">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{watchedLabel}</span>
            {existingEntry.rating !== null && (
              <span className="inline-flex items-center gap-0.5 font-mono tabular-nums text-[#D4A853]">
                <Star className="w-3 h-3 fill-current" />
                {formatHalfStars(existingEntry.rating)}/5
              </span>
            )}
          </span>
        ) : existingEntry ? (
          <span className="text-[11px] text-[#9A968E]">
            Сейчас в «{getWatchStatusLabel(existingEntry.watch_status, mediaDomain)}»
          </span>
        ) : null}
      </div>

      {isLoadingEntry ? (
        <p className="text-xs text-[#9A968E] py-2">Проверяем ваш статус...</p>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          <div>
            <label
              htmlFor="winner-premium-rating"
              className="block text-xs font-medium text-[#9A968E] mb-1.5"
            >
              Ваша оценка <span className="text-[#D4A853]">*</span>
            </label>
            <StarRatingInput
              id="winner-premium-rating"
              value={rating}
              onChange={(next) => {
                setRating(next);
                if (next !== null) setRatingError(false);
              }}
              required
              invalid={ratingError}
            />
            {ratingError ? (
              <p className="mt-1 text-[11px] text-[#FCA5A5]">
                Оценка обязательна для раздела «{watchedLabel}».
              </p>
            ) : isAlreadyWatched && existingEntry.rating === null && rating === null ? (
              <p className="mt-1 text-[11px] text-[#D4A853]/90">
                У этой записи ещё нет оценки — выберите звёзды, чтобы сохранить.
              </p>
            ) : null}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="winner-premium-notes"
                className="block text-xs font-medium text-[#9A968E]"
              >
                Отзыв или впечатления (необязательно)
              </label>
              <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
                {notes.length}/1000
              </span>
            </div>
            <textarea
              id="winner-premium-notes"
              rows={3}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isGame
                  ? 'Поделитесь впечатлениями после прохождения...'
                  : isReading
                    ? 'Поделитесь впечатлениями после прочтения...'
                    : 'Поделитесь впечатлениями после просмотра...'
              }
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none resize-y"
            />
            <div className="mt-1.5">
              <WatchedReviewCharHint
                text={notes}
                progress={rewardProgress}
                titleId={title.id}
                kind="review"
              />
            </div>
          </div>

          <div className="flex justify-end pt-0.5">
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                {saveMutation.isPending
                  ? 'Сохраняем...'
                  : isAlreadyWatched
                    ? 'Сохранить оценку и отзыв'
                    : isGame
                      ? 'Отметить пройденной'
                      : isReading
                        ? 'Отметить прочитанным'
                        : 'Отметить просмотренным'}
              </span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
