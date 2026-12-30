import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Check, CheckCircle2, Play, Star, X } from 'lucide-react';
import { ApiError, api } from '../api/client';
import { useAuth } from '../hooks/useAuth';
import { useBackdropClose } from '../hooks/useBackdropClose';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { useModalBackNavigation } from '../hooks/useModalBackNavigation';
import { useToast } from './Layout';
import { PosterImage } from './PosterImage';
import {
  WatchedReviewCharHint,
  formatWatchedRewardToast,
} from './WatchedRewardHint';
import { WatchedReviewMotivatorMascot } from '../features/watched/WatchedReviewMotivatorMascot';
import {
  CATEGORY_LABELS,
  getMediaDomainForEntry,
  getWatchStatusLabel,
  type TitleCategory,
  type TitleDTO,
  type WatchedEntryDTO,
  type WatchStatus,
} from '../types';

const STATUS_OPTIONS: WatchStatus[] = ['watched', 'watching', 'plan_to_watch'];

function getStatusIcon(status: WatchStatus) {
  if (status === 'watching') return Play;
  if (status === 'plan_to_watch') return Bookmark;
  return CheckCircle2;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrentMonthIso(): string {
  return getTodayIso().slice(0, 7);
}

/** Backend stores 1..10 half-star steps (1 = 0.5★, 10 = 5★). */
function formatStars(halfSteps: number): string {
  const stars = halfSteps / 2;
  return Number.isInteger(stars) ? `${stars}` : stars.toFixed(1);
}

export interface StarRatingInputProps {
  id?: string;
  value: number | null;
  onChange: (next: number | null) => void;
  required?: boolean;
  invalid?: boolean;
}

export function StarRatingInput({
  id,
  value,
  onChange,
  required = false,
  invalid = false,
}: StarRatingInputProps) {
  const [hoverValue, setHoverValue] = useState<number | null>(null);
  const displayValue = hoverValue ?? value ?? 0;

  return (
    <div
      id={id}
      role="radiogroup"
      aria-label="Оценка от 0.5 до 5 звёзд"
      aria-required={required}
      aria-invalid={invalid}
      onMouseLeave={() => setHoverValue(null)}
      className={`w-full px-3 py-2 min-h-[42px] rounded-lg bg-[#0B0B0E] border transition-colors flex items-center justify-between gap-2 ${
        invalid
          ? 'border-[#EF4444]/75 focus-within:border-[#EF4444]'
          : 'border-white/12 focus-within:border-[#D4A853]'
      }`}
    >
      <div className="flex items-center gap-1.5">
        {[1, 2, 3, 4, 5].map((starIndex) => {
          const fullStep = starIndex * 2;
          const halfStep = fullStep - 1;
          const fillState =
            displayValue >= fullStep ? 'full' : displayValue >= halfStep ? 'half' : 'empty';
          const isHoveredTarget = hoverValue === halfStep || hoverValue === fullStep;
          const isHoveredTrail = hoverValue !== null && displayValue >= halfStep && !isHoveredTarget;

          return (
            <div
              key={starIndex}
              className={`relative w-6 h-6 shrink-0 transition-transform duration-150 ease-out ${
                isHoveredTarget
                  ? 'scale-125 -translate-y-0.5 drop-shadow-[0_0_8px_rgba(212,168,83,0.65)]'
                  : isHoveredTrail
                    ? 'scale-110 drop-shadow-[0_0_4px_rgba(212,168,83,0.3)]'
                    : 'scale-100'
              }`}
            >
              <Star
                aria-hidden="true"
                className="w-6 h-6 text-white/20 transition-colors duration-150"
              />
              <span
                aria-hidden="true"
                className={`absolute inset-y-0 left-0 overflow-hidden pointer-events-none transition-all duration-150 ease-out ${
                  fillState === 'full' ? 'w-full' : fillState === 'half' ? 'w-1/2' : 'w-0'
                }`}
              >
                <Star className="w-6 h-6 shrink-0 text-[#D4A853] fill-[#D4A853]" />
              </span>
              <button
                type="button"
                role="radio"
                aria-checked={value === halfStep}
                aria-label={`${formatStars(halfStep)} из 5 звёзд`}
                onMouseEnter={() => setHoverValue(halfStep)}
                onFocus={() => setHoverValue(halfStep)}
                onBlur={() => setHoverValue(null)}
                onClick={() => onChange(required ? halfStep : value === halfStep ? null : halfStep)}
                className="absolute inset-y-0 left-0 w-1/2 cursor-pointer focus:outline-none"
              />
              <button
                type="button"
                role="radio"
                aria-checked={value === fullStep}
                aria-label={`${formatStars(fullStep)} из 5 звёзд`}
                onMouseEnter={() => setHoverValue(fullStep)}
                onFocus={() => setHoverValue(fullStep)}
                onBlur={() => setHoverValue(null)}
                onClick={() => onChange(required ? fullStep : value === fullStep ? null : fullStep)}
                className="absolute inset-y-0 right-0 w-1/2 cursor-pointer focus:outline-none"
              />
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <span
          className={`font-mono text-xs tabular-nums transition-colors duration-150 ${
            displayValue > 0
              ? 'font-semibold text-[#D4A853]'
              : invalid
                ? 'text-[#FCA5A5]'
                : 'text-[#68655F]'
          }`}
        >
          {displayValue > 0
            ? `${formatStars(displayValue)} / 5`
            : required
              ? 'Выберите оценку'
              : 'Без оценки'}
        </span>
        {!required && value !== null && (
          <button
            type="button"
            onClick={() => {
              setHoverValue(null);
              onChange(null);
            }}
            aria-label="Сбросить оценку"
            className="p-0.5 rounded text-[#68655F] hover:text-[#F5F3EE] transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

export interface AddToWatchedModalProps {
  title?: TitleDTO | null;
  customName?: string;
  category: TitleCategory;
  initialStatus?: WatchStatus;
  allowStatusSelect?: boolean;
  existingEntry?: WatchedEntryDTO | null;
  onClose: () => void;
  onSaved?: (entry: WatchedEntryDTO) => void;
}

export function AddToWatchedModal({
  title = null,
  customName,
  category,
  initialStatus = 'watched',
  allowStatusSelect = false,
  existingEntry = null,
  onClose,
  onSaved,
}: AddToWatchedModalProps) {
  const { updateBalanceLocal } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  useBodyScrollLock(true);
  useModalBackNavigation(true, onClose);

  const rewardStatusQuery = useQuery({
    queryKey: ['watched-reward-status'],
    queryFn: api.getWatchedRewardStatus,
  });

  useEffect(() => {
    const data = rewardStatusQuery.data;
    if (data && data.newly_awarded_coins && data.newly_awarded_coins > 0 && typeof data.coins_balance === 'number') {
      updateBalanceLocal(data.coins_balance);
    }
  }, [rewardStatusQuery.data?.newly_awarded_coins, rewardStatusQuery.data?.coins_balance, updateBalanceLocal]);

  const displayName = title?.name ?? customName ?? existingEntry?.name ?? '';
  const mediaDomain = getMediaDomainForEntry(category, title);
  const isGame = mediaDomain === 'game';
  const isReading = mediaDomain === 'reading';
  const [watchStatus, setWatchStatus] = useState<WatchStatus>(initialStatus);
  const statusLabel = getWatchStatusLabel(watchStatus, mediaDomain);
  const isEditingSameStatus = Boolean(
    existingEntry && existingEntry.watch_status === watchStatus
  );
  const isMovingExisting = Boolean(
    existingEntry && existingEntry.watch_status !== watchStatus
  );

  const initialDate =
    existingEntry?.watch_status === 'watched' && existingEntry.watched_date
      ? existingEntry.watched_date
      : getCurrentMonthIso();
  const [includeDay, setIncludeDay] = useState<boolean>(() =>
    /^\d{4}-\d{2}-\d{2}$/.test(initialDate)
  );
  const [watchedDate, setWatchedDate] = useState<string>(initialDate);
  const [rating, setRating] = useState<number | null>(existingEntry?.rating ?? null);
  const [ratingError, setRatingError] = useState(false);
  const [notes, setNotes] = useState<string>(existingEntry?.notes ?? '');

  useEffect(() => {
    setWatchStatus(initialStatus);
    setRatingError(false);
  }, [initialStatus, title?.id, customName]);

  useEffect(() => {
    const nextDate =
      existingEntry?.watch_status === 'watched' && existingEntry.watched_date
        ? existingEntry.watched_date
        : getCurrentMonthIso();
    setIncludeDay(/^\d{4}-\d{2}-\d{2}$/.test(nextDate));
    setWatchedDate(nextDate);
    setRating(existingEntry?.rating ?? null);
    setRatingError(false);
    setNotes(existingEntry?.notes ?? '');
  }, [title?.id, customName, existingEntry]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const trimmedNotes = notes.trim();
      const targetDate = watchedDate || getCurrentMonthIso();
      const ratingToSave = watchStatus === 'watched' ? rating : null;
      if (existingEntry) {
        return api.updateWatched(existingEntry.id, {
          watch_status: watchStatus,
          watched_date: targetDate,
          ...(watchStatus === 'watched' ? { rating: ratingToSave } : {}),
          notes: trimmedNotes || null,
        });
      }
      if (title?.id) {
        return api.createWatched({
          title_id: title.id,
          category,
          watch_status: watchStatus,
          watched_date: targetDate,
          rating: ratingToSave,
          notes: trimmedNotes || undefined,
        });
      }
      return api.createWatched({
        name: displayName,
        category,
        watch_status: watchStatus,
        watched_date: targetDate,
        rating: ratingToSave,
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
        updateBalanceLocal(saved.reward.coins_balance);
        queryClient.invalidateQueries({ queryKey: ['my-transactions'] });
        queryClient.invalidateQueries({ queryKey: ['admin-transactions'] });
      }
      const baseMsg = isEditingSameStatus
        ? watchStatus === 'watched'
          ? `Отзыв для «${displayName}» обновлён.`
          : `Заметка для «${displayName}» обновлена.`
        : isMovingExisting
          ? `«${displayName}» ${isGame || category === 'manga' ? 'перенесена' : 'перенесён'} в «${statusLabel}».`
          : `«${displayName}» ${isGame || category === 'manga' ? 'добавлена' : 'добавлен'} в «${statusLabel}».`;
      notify(formatWatchedRewardToast(baseMsg, saved.reward), 'success');
      onSaved?.(saved);
      onClose();
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : `Не удалось сохранить в «${statusLabel}».`,
        'error'
      );
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (watchStatus === 'watched' && rating === null) {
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

  const year = title?.release_date ? title.release_date.slice(0, 4) : null;
  const HeaderIcon = getStatusIcon(watchStatus);
  const isReviewMode = watchStatus === 'watched';

  const backdropClose = useBackdropClose(onClose);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-to-watched-modal-title"
      {...backdropClose}
    >
      <div
        data-quest-clue-surface="modal:add-to-watched"
        data-quest-clue-label="Форма добавления в «Просмотрено»"
        className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-xl border border-white/12 bg-[#141419] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 border-b border-white/[0.08] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#D4A853] flex items-center gap-1.5">
              <HeaderIcon className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isEditingSameStatus
                  ? `Редактировать в «${statusLabel}»`
                  : isMovingExisting
                    ? `Перенести в «${statusLabel}»`
                    : `Добавить в «${statusLabel}»`}
              </span>
            </p>
            <h3
              id="add-to-watched-modal-title"
              className="font-display text-xl font-semibold text-[#F5F3EE] mt-0.5 truncate"
            >
              {displayName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть форму добавления"
            className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Pre-selected title summary card */}
          <div className="flex items-center gap-3 p-3 rounded-lg bg-[#0B0B0E]/80 border border-white/[0.08]">
            <div className="w-11 aspect-[2/3] rounded overflow-hidden shrink-0 bg-[#141419] border border-white/10">
              <PosterImage
                src={title?.poster_url ?? null}
                alt={displayName}
                isGame={isGame}
                isReading={isReading}
                compact
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#F5F3EE] truncate">{displayName}</p>
              {title?.original_name && title.original_name !== displayName && (
                <p className="text-xs text-[#9A968E] truncate">{title.original_name}</p>
              )}
              <p className="mt-0.5 text-[11px] text-[#9A968E] flex flex-wrap items-center gap-1.5">
                <span className="text-[#D4A853]">{CATEGORY_LABELS[category]}</span>
                {year && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{year}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Target list selector */}
          {allowStatusSelect && (
            <div>
              <span className="block text-xs font-medium text-[#9A968E] mb-1.5">
                В какой раздел добавить
              </span>
              <div className="grid grid-cols-3 gap-2">
                {STATUS_OPTIONS.map((statusOption) => {
                  const OptionIcon = getStatusIcon(statusOption);
                  const isActive = watchStatus === statusOption;
                  const isCurrentOwn = existingEntry?.watch_status === statusOption;
                  return (
                    <button
                      key={statusOption}
                      type="button"
                      onClick={() => {
                        setWatchStatus(statusOption);
                        if (statusOption !== 'watched') setRatingError(false);
                      }}
                      className={`px-2.5 py-2 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        isActive
                          ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#D4A853]'
                          : 'border-white/10 bg-[#0B0B0E] text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25'
                      }`}
                    >
                      <OptionIcon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {getWatchStatusLabel(statusOption, mediaDomain)}
                      </span>
                      {isCurrentOwn && (
                        <Check
                          aria-label="Уже в этом разделе"
                          className="w-3 h-3 text-[#22C55E] shrink-0"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Star Rating (required for Watched / Completed) */}
          {isReviewMode && (
            <div>
              <label
                htmlFor="quick-watched-rating"
                className="block text-xs font-medium text-[#9A968E] mb-1.5"
              >
                Ваша оценка <span className="text-[#D4A853]">*</span>
              </label>
              <StarRatingInput
                id="quick-watched-rating"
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
                  Оценка обязательна для раздела «{statusLabel}».
                </p>
              ) : existingEntry &&
                existingEntry.watch_status === 'watched' &&
                existingEntry.rating === null &&
                rating === null ? (
                <p className="mt-1 text-[11px] text-[#D4A853]/90">
                  У этой записи ещё нет оценки — выберите звёзды, чтобы сохранить.
                </p>
              ) : null}
            </div>
          )}

          {/* Review / Notes */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="quick-watched-notes"
                className="block text-xs font-medium text-[#9A968E]"
              >
                {isReviewMode
                  ? 'Отзыв или впечатления (необязательно)'
                  : 'Заметка (необязательно)'}
              </label>
              <span className="text-[11px] font-mono tabular-nums text-[#68655F]">
                {notes.length}/1000
              </span>
            </div>
            <textarea
              id="quick-watched-notes"
              rows={4}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isReviewMode
                  ? isGame
                    ? 'Поделитесь впечатлениями после прохождения...'
                    : isReading
                      ? 'Поделитесь впечатлениями после прочтения...'
                      : 'Поделитесь впечатлениями после просмотра...'
                  : watchStatus === 'watching'
                    ? isGame
                      ? 'Текущие впечатления, прогресс или пометки...'
                      : isReading
                        ? 'Текущие впечатления, на какой главе или выпуске остановились...'
                        : 'Впечатления, на какой серии остановились или пометки...'
                    : isGame
                      ? 'Почему хотите пройти или кто посоветовал...'
                      : isReading
                        ? 'Почему хотите прочитать или кто посоветовал...'
                        : 'Почему хотите посмотреть или кто посоветовал...'
              }
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none resize-y"
            />
            <div className="mt-1.5">
              <WatchedReviewCharHint
                text={notes}
                progress={rewardStatusQuery.data}
                titleId={title?.id ?? null}
                kind={isReviewMode ? 'review' : 'note'}
              />
              {isReviewMode && (
                <WatchedReviewMotivatorMascot
                  text={notes}
                  rating={rating}
                  domain={mediaDomain}
                  progress={rewardStatusQuery.data}
                  titleId={title?.id ?? null}
                />
              )}
            </div>
          </div>

          {/* Date (shown for Watched/Completed, pre-filled automatically) */}
          {isReviewMode && (
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="quick-watched-date"
                  className="block text-xs font-medium text-[#9A968E]"
                >
                  {isGame
                    ? includeDay
                      ? 'Дата прохождения'
                      : 'Месяц прохождения'
                    : isReading
                      ? includeDay
                        ? 'Дата прочтения'
                        : 'Месяц прочтения'
                      : includeDay
                        ? 'Дата просмотра'
                        : 'Месяц просмотра'}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (includeDay) {
                      setIncludeDay(false);
                      setWatchedDate((prev) => prev.slice(0, 7) || getCurrentMonthIso());
                    } else {
                      setIncludeDay(true);
                      setWatchedDate((prev) => {
                        if (/^\d{4}-\d{2}-\d{2}$/.test(prev)) return prev;
                        const monthPart = /^\d{4}-\d{2}$/.test(prev)
                          ? prev
                          : getCurrentMonthIso();
                        const today = getTodayIso();
                        return monthPart === today.slice(0, 7) ? today : `${monthPart}-01`;
                      });
                    }
                  }}
                  className="text-[11px] font-medium text-[#D4A853] hover:text-[#E5BC6B] transition-colors cursor-pointer"
                >
                  {includeDay ? 'Только месяц' : '+ Указать день'}
                </button>
              </div>
              <input
                id="quick-watched-date"
                type={includeDay ? 'date' : 'month'}
                required
                value={watchedDate}
                onChange={(e) => setWatchedDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
              />
            </div>
          )}

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="px-5 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-50 cursor-pointer"
            >
              {saveMutation.isPending
                ? 'Сохраняем...'
                : isEditingSameStatus
                  ? isReviewMode
                    ? 'Сохранить отзыв'
                    : 'Сохранить заметку'
                  : isMovingExisting
                    ? `Перенести в «${statusLabel}»`
                    : `Добавить в «${statusLabel}»`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
