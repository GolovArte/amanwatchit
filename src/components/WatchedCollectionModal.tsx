import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Layers,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useBackdropClose } from '../hooks/useBackdropClose';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { useModalBackNavigation } from '../hooks/useModalBackNavigation';
import {
  getWatchStatusLabel,
  type WatchedCollectionDTO,
  type WatchedCollectionSortOrder,
  type WatchedEntryDTO,
  type WatchedMediaDomain,
} from '../types';
import { PosterImage } from './PosterImage';

interface WatchedCollectionModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  mediaDomain: WatchedMediaDomain;
  initialCollection: WatchedCollectionDTO | null;
  availableEntries: WatchedEntryDTO[];
  allCollections: WatchedCollectionDTO[];
  isSubmitting: boolean;
  isDeleting: boolean;
  onClose: () => void;
  onSave: (payload: {
    id?: number;
    name: string;
    rating: number | null;
    notes: string | null;
    sort_order: WatchedCollectionSortOrder;
    entry_ids: number[];
  }) => Promise<void>;
  onDelete?: (collectionId: number) => Promise<void>;
}

function formatStarsScore(value: number): string {
  const half = value / 2;
  return Number.isInteger(half) ? String(half) : half.toFixed(1);
}

export function WatchedCollectionModal({
  isOpen,
  mode,
  mediaDomain,
  initialCollection,
  availableEntries,
  allCollections,
  isSubmitting,
  isDeleting,
  onClose,
  onSave,
  onDelete,
}: WatchedCollectionModalProps) {
  const isGamesDomain = mediaDomain === 'game';
  const isReadingDomain = mediaDomain === 'reading';
  const [name, setName] = useState('');
  const [rating, setRating] = useState<number | null>(null);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [sortOrder, setSortOrder] = useState<WatchedCollectionSortOrder>('release_asc');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [entrySearch, setEntrySearch] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useBodyScrollLock(isOpen);
  useModalBackNavigation(isOpen, onClose);
  const backdropClose = useBackdropClose(onClose);

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'edit' && initialCollection) {
      setName(initialCollection.name);
      setRating(initialCollection.rating);
      setNotes(initialCollection.notes ?? '');
      setSortOrder(initialCollection.sort_order ?? 'release_asc');
      setSelectedIds(initialCollection.entry_ids);
    } else {
      setName('');
      setRating(null);
      setNotes('');
      setSortOrder('release_asc');
      setSelectedIds([]);
    }
    setEntrySearch('');
    setConfirmDelete(false);
    setValidationError(null);
  }, [isOpen, mode, initialCollection]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // Map entryId -> other collection name (excluding the currently edited collection)
  const otherCollectionByEntryId = useMemo(() => {
    const map = new Map<number, string>();
    for (const col of allCollections) {
      if (mode === 'edit' && initialCollection && col.id === initialCollection.id) {
        continue;
      }
      for (const entryId of col.entry_ids) {
        map.set(entryId, col.name);
      }
    }
    return map;
  }, [allCollections, mode, initialCollection]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const filteredEntries = useMemo(() => {
    const q = entrySearch.trim().toLowerCase();
    const list = availableEntries.filter((entry) => {
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        (entry.title?.original_name ?? '').toLowerCase().includes(q)
      );
    });
    const compareReleaseDate = (a: WatchedEntryDTO, b: WatchedEntryDTO): number => {
      const aDate = a.title?.release_date?.trim() ?? '';
      const bDate = b.title?.release_date?.trim() ?? '';
      if (aDate && bDate) {
        const cmp = sortOrder === 'release_desc' ? bDate.localeCompare(aDate) : aDate.localeCompare(bDate);
        if (cmp !== 0) return cmp;
      } else if (aDate && !bDate) {
        return -1;
      } else if (!aDate && bDate) {
        return 1;
      }
      return a.name.localeCompare(b.name, 'ru');
    };
    // Sort selected first, then available, then already in another collection (each group by selected release order)
    return [...list].sort((a, b) => {
      const aSelected = selectedSet.has(a.id) ? 0 : 1;
      const bSelected = selectedSet.has(b.id) ? 0 : 1;
      if (aSelected !== bSelected) return aSelected - bSelected;
      const aLocked = otherCollectionByEntryId.has(a.id) ? 1 : 0;
      const bLocked = otherCollectionByEntryId.has(b.id) ? 1 : 0;
      if (aLocked !== bLocked) return aLocked - bLocked;
      return compareReleaseDate(a, b);
    });
  }, [availableEntries, entrySearch, selectedSet, otherCollectionByEntryId, sortOrder]);

  if (!isOpen) return null;

  const toggleEntry = (entryId: number) => {
    if (otherCollectionByEntryId.has(entryId) && !selectedSet.has(entryId)) {
      return;
    }
    setValidationError(null);
    setSelectedIds((prev) =>
      prev.includes(entryId) ? prev.filter((id) => id !== entryId) : [...prev, entryId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setValidationError('Укажите название коллекции.');
      return;
    }
    const allowedIds = selectedIds.filter((id) => !otherCollectionByEntryId.has(id));
    if (allowedIds.length === 0) {
      setValidationError(
        isGamesDomain
          ? 'Выберите хотя бы одну игру для коллекции.'
          : 'Выберите хотя бы один тайтл для коллекции.'
      );
      return;
    }
    setValidationError(null);
    try {
      await onSave({
        id: mode === 'edit' ? initialCollection?.id : undefined,
        name: trimmedName,
        rating,
        notes: notes.trim() ? notes.trim() : null,
        sort_order: sortOrder,
        entry_ids: allowedIds,
      });
    } catch {
      // Error feedback is handled by parent mutation onError
    }
  };

  const displayRating = hoverRating ?? rating ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 sm:p-6 overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="watched-collection-modal-title"
      {...backdropClose}
    >
      <div
        className="relative w-full max-w-2xl max-h-[88vh] rounded-2xl border border-white/12 bg-[#141419] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.08] bg-[#16161D]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Layers className="w-5 h-5 text-[#D4A853] shrink-0" />
            <h2
              id="watched-collection-modal-title"
              className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] truncate"
            >
              {mode === 'edit' ? 'Редактировать коллекцию' : 'Новая коллекция'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form id="watched-collection-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {validationError && (
            <div className="p-3 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs text-[#FCA5A5]">
              {validationError}
            </div>
          )}

          {/* Collection Name */}
          <div className="space-y-1.5">
            <label
              htmlFor="collection-name-input"
              className="block text-xs font-medium text-[#9A968E]"
            >
              Название коллекции
            </label>
            <input
              id="collection-name-input"
              type="text"
              maxLength={120}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder={
                isGamesDomain
                  ? 'Например: Трилогия Ведьмак, Серия Dark Souls, Halo...'
                  : isReadingDomain
                    ? 'Например: Берсерк, Человек-паук, Вселенная DC...'
                    : 'Например: Гарри Поттер, Властелин колец, Вселенная Marvel...'
              }
              className="w-full rounded-lg border border-white/10 bg-[#0E0E13] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853]/60"
            />
          </div>

          {/* Collection Overall Rating */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#9A968E]">
              Общая оценка коллекции (необязательно)
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <div
                className="inline-flex items-center gap-0.5"
                onMouseLeave={() => setHoverRating(null)}
                role="radiogroup"
                aria-label="Оценка коллекции"
              >
                {[1, 2, 3, 4, 5].map((starIdx) => {
                  const leftVal = starIdx * 2 - 1;
                  const rightVal = starIdx * 2;
                  const fill = Math.max(0, Math.min(1, displayRating / 2 - (starIdx - 1)));
                  return (
                    <span key={starIdx} className="relative inline-block w-6 h-6 shrink-0">
                      <Star className="w-6 h-6 text-white/15" />
                      {fill > 0 && (
                        <span
                          className="absolute inset-0 overflow-hidden pointer-events-none"
                          style={{ width: `${Math.round(fill * 100)}%` }}
                        >
                          <Star className="w-6 h-6 text-[#D4A853] fill-[#D4A853]" />
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label={`${leftVal / 2} из 5`}
                        onMouseEnter={() => setHoverRating(leftVal)}
                        onClick={() => setRating(rating === leftVal ? null : leftVal)}
                        className="absolute inset-y-0 left-0 w-1/2 cursor-pointer"
                      />
                      <button
                        type="button"
                        aria-label={`${rightVal / 2} из 5`}
                        onMouseEnter={() => setHoverRating(rightVal)}
                        onClick={() => setRating(rating === rightVal ? null : rightVal)}
                        className="absolute inset-y-0 right-0 w-1/2 cursor-pointer"
                      />
                    </span>
                  );
                })}
              </div>
              {rating !== null ? (
                <div className="inline-flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#D4A853]">
                    {formatStarsScore(rating)}/5
                  </span>
                  <button
                    type="button"
                    onClick={() => setRating(null)}
                    className="text-xs text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
                  >
                    Сбросить
                  </button>
                </div>
              ) : (
                <span className="text-xs text-[#68655F]">
                  Если не указывать, на карточке покажется средняя оценка
                </span>
              )}
            </div>
          </div>

          {/* Collection-wide Review / Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="collection-notes-input"
              className="block text-xs font-medium text-[#9A968E]"
            >
              Отзыв или заметка на коллекцию целиком (необязательно)
            </label>
            <textarea
              id="collection-notes-input"
              rows={3}
              maxLength={4000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isReadingDomain
                  ? 'Напишите общее впечатление о серии, порядок чтения или личную заметку...'
                  : 'Напишите общее впечатление о серии, порядок просмотра или личную заметку...'
              }
              className="w-full rounded-lg border border-white/10 bg-[#0E0E13] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853]/60 resize-y"
            />
          </div>

          {/* Release Date Sort Order Setting */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#9A968E]">
              Порядок тайтлов по дате выхода
            </span>
            <div
              role="radiogroup"
              aria-label="Порядок тайтлов по дате выхода"
              className="grid grid-cols-1 sm:grid-cols-2 gap-2"
            >
              <button
                type="button"
                role="radio"
                aria-checked={sortOrder === 'release_asc'}
                onClick={() => setSortOrder('release_asc')}
                className={`px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer text-left ${
                  sortOrder === 'release_asc'
                    ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#F5F3EE]'
                    : 'border-white/10 bg-[#0E0E13] text-[#9A968E] hover:border-white/25 hover:text-[#F5F3EE]'
                }`}
              >
                От старых к новым
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={sortOrder === 'release_desc'}
                onClick={() => setSortOrder('release_desc')}
                className={`px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer text-left ${
                  sortOrder === 'release_desc'
                    ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#F5F3EE]'
                    : 'border-white/10 bg-[#0E0E13] text-[#9A968E] hover:border-white/25 hover:text-[#F5F3EE]'
                }`}
              >
                От новых к старым
              </button>
            </div>
          </div>

          {/* Member Entries Picker */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#9A968E]">
                {isGamesDomain
                  ? 'Выберите игры для объединения'
                  : 'Выберите тайтлы для объединения'}
              </span>
              <span className="font-mono text-xs tabular-nums text-[#D4A853]">
                Выбрано: {selectedIds.length}
              </span>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#9A968E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={entrySearch}
                onChange={(e) => setEntrySearch(e.target.value)}
                placeholder={
                  isGamesDomain ? 'Поиск по вашим играм...' : 'Поиск по вашим тайтлам...'
                }
                className="w-full rounded-lg border border-white/10 bg-[#0E0E13] pl-9 pr-3 py-2 text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853]/60"
              />
            </div>

            {availableEntries.length === 0 ? (
              <div className="p-6 rounded-xl border border-white/[0.08] bg-[#0E0E13] text-center text-xs text-[#9A968E]">
                {isGamesDomain
                  ? 'В вашем разделе «Пройдено» пока нет игр. Сначала отметьте пройденные игры, чтобы объединить их в коллекцию.'
                  : isReadingDomain
                    ? 'В вашем разделе «Прочитано» пока нет манги или комиксов. Сначала отметьте прочитанные тайтлы, чтобы объединить их в коллекцию.'
                    : 'В вашем разделе «Просмотрено» пока нет тайтлов. Сначала добавьте просмотренные фильмы или сериалы, чтобы объединить их в коллекцию.'}
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className="p-5 rounded-xl border border-white/[0.08] bg-[#0E0E13] text-center text-xs text-[#9A968E]">
                По запросу «{entrySearch}» ничего не найдено.
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#0E0E13] divide-y divide-white/[0.06]">
                {filteredEntries.map((entry) => {
                  const isSelected = selectedSet.has(entry.id);
                  const otherColName = otherCollectionByEntryId.get(entry.id);
                  const isLockedByOtherCollection = Boolean(otherColName && !isSelected);
                  const releaseYear = entry.title?.release_date
                    ? entry.title.release_date.slice(0, 4)
                    : null;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      disabled={isLockedByOtherCollection}
                      onClick={() => toggleEntry(entry.id)}
                      className={`w-full flex items-center gap-3 p-2.5 text-left transition-colors ${
                        isLockedByOtherCollection
                          ? 'opacity-50 cursor-not-allowed bg-white/[0.01]'
                          : isSelected
                            ? 'bg-[#D4A853]/12 hover:bg-[#D4A853]/16 cursor-pointer'
                            : 'hover:bg-white/[0.04] cursor-pointer'
                      }`}
                    >
                      <div
                        className={`w-5 h-5 rounded flex items-center justify-center border shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-[#D4A853] border-[#D4A853] text-[#0B0B0E]'
                            : isLockedByOtherCollection
                              ? 'border-white/10 bg-white/[0.03]'
                              : 'border-white/20 bg-transparent'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                      </div>

                      <div className="w-8 aspect-[2/3] rounded overflow-hidden bg-[#141419] shrink-0">
                        <PosterImage
                          src={entry.title?.poster_url ?? null}
                          alt={entry.name}
                          compact
                          isGame={isGamesDomain}
                          isReading={isReadingDomain}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#F5F3EE] truncate">{entry.name}</p>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#9A968E]">
                          {releaseYear && (
                            <>
                              <span className="font-mono tabular-nums">{releaseYear}</span>
                              <span className="text-white/20">·</span>
                            </>
                          )}
                          <span>{getWatchStatusLabel(entry.watch_status, mediaDomain)}</span>
                          {entry.rating !== null && (
                            <>
                              <span className="text-white/20">·</span>
                              <span className="font-mono text-[#D4A853]">
                                ★ {formatStarsScore(entry.rating)}/5
                              </span>
                            </>
                          )}
                          {otherColName && (
                            <>
                              <span className="text-white/20">·</span>
                              <span className="text-[#E5BC6B]/90 truncate">
                                Уже в «{otherColName}»
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </form>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-white/[0.08] bg-[#16161D] flex flex-wrap items-center justify-between gap-3">
          <div>
            {mode === 'edit' && initialCollection && onDelete && (
              confirmDelete ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[#FCA5A5]">
                    Удалить? Тайтлы останутся в списке.
                  </span>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => {
                      void Promise.resolve(onDelete(initialCollection.id)).catch(() => {
                        // Error feedback is handled by parent mutation onError
                      });
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#EF4444] text-white text-xs font-semibold hover:bg-[#DC2626] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isDeleting ? 'Удаляем...' : 'Да, удалить'}
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-1.5 rounded-lg border border-white/12 text-xs text-[#C8C4BC] hover:text-[#F5F3EE] transition-colors cursor-pointer"
                  >
                    Отмена
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#EF4444]/30 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/15 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Удалить коллекцию</span>
                </button>
              )
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting || isDeleting}
              className="px-4 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#C8C4BC] hover:text-[#F5F3EE] hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              form="watched-collection-form"
              disabled={isSubmitting || isDeleting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>
                {isSubmitting
                  ? 'Сохраняем...'
                  : mode === 'edit'
                    ? 'Сохранить изменения'
                    : 'Создать коллекцию'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
