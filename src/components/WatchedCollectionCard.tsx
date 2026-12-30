import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Layers,
  MessageSquare,
  Pencil,
  Star,
  X,
} from 'lucide-react';
import type { WatchedCollectionDTO, WatchedEntryDTO, WatchedMediaDomain } from '../types';
import { WatchedCollectionMascotPerch } from '../features/watched/WatchedCollectionMascotPerch';

interface WatchedCollectionCardProps {
  collection: WatchedCollectionDTO;
  entries: WatchedEntryDTO[];
  totalEntriesCount: number;
  isGamesDomain: boolean;
  mediaDomain?: WatchedMediaDomain;
  isExpanded: boolean;
  canManage: boolean;
  isSavingReview?: boolean;
  onToggleExpand: (collectionId: number) => void;
  onOpenEditModal: (collection: WatchedCollectionDTO) => void;
  onQuickSaveReview: (
    collectionId: number,
    payload: { rating: number | null; notes: string | null }
  ) => Promise<boolean | void>;
  renderEntryCard: (entry: WatchedEntryDTO) => React.ReactNode;
}

function formatRussianCount(count: number, isGame: boolean): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (isGame) {
    if (mod10 === 1 && mod100 !== 11) return `${count} игра`;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} игры`;
    return `${count} игр`;
  }
  if (mod10 === 1 && mod100 !== 11) return `${count} тайтл`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} тайтла`;
  return `${count} тайтлов`;
}

function formatStarsScore(value: number): string {
  const half = value / 2;
  return Number.isInteger(half) ? String(half) : half.toFixed(1);
}

function CompactStarRow({ value }: { value: number }) {
  const stars = value / 2;
  return (
    <span
      className="inline-flex items-center gap-0.5 text-[#D4A853]"
      title={`Оценка коллекции: ${formatStarsScore(value)} из 5`}
    >
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, stars - (i - 1)));
        return (
          <span key={i} className="relative inline-block w-3.5 h-3.5 shrink-0">
            <Star className="w-3.5 h-3.5 text-white/15" />
            {fill > 0 && (
              <span
                className="absolute inset-0 overflow-hidden"
                style={{ width: `${Math.round(fill * 100)}%` }}
              >
                <Star className="w-3.5 h-3.5 text-[#D4A853] fill-[#D4A853]" />
              </span>
            )}
          </span>
        );
      })}
      <span className="ml-1 font-mono text-xs font-semibold tabular-nums text-[#D4A853]">
        {formatStarsScore(value)}/5
      </span>
    </span>
  );
}

function InlineHalfStarPicker({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (next: number | null) => void;
}) {
  const [hoverVal, setHoverVal] = useState<number | null>(null);
  const displayVal = hoverVal ?? value ?? 0;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        className="inline-flex items-center gap-0.5"
        onMouseLeave={() => setHoverVal(null)}
        role="radiogroup"
        aria-label="Оценка коллекции"
      >
        {[1, 2, 3, 4, 5].map((starIdx) => {
          const leftVal = starIdx * 2 - 1;
          const rightVal = starIdx * 2;
          const fill = Math.max(0, Math.min(1, displayVal / 2 - (starIdx - 1)));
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
                onMouseEnter={() => setHoverVal(leftVal)}
                onClick={() => onChange(value === leftVal ? null : leftVal)}
                className="absolute inset-y-0 left-0 w-1/2 cursor-pointer"
              />
              <button
                type="button"
                aria-label={`${rightVal / 2} из 5`}
                onMouseEnter={() => setHoverVal(rightVal)}
                onClick={() => onChange(value === rightVal ? null : rightVal)}
                className="absolute inset-y-0 right-0 w-1/2 cursor-pointer"
              />
            </span>
          );
        })}
      </div>
      {value !== null ? (
        <div className="inline-flex items-center gap-2">
          <span className="font-mono text-xs font-semibold tabular-nums text-[#D4A853]">
            {formatStarsScore(value)}/5
          </span>
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-[11px] text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
          >
            Сбросить
          </button>
        </div>
      ) : (
        <span className="text-[11px] text-[#68655F]">Без оценки</span>
      )}
    </div>
  );
}

function CollectionBackdropCollage({
  entries,
  denseScrim = false,
}: {
  entries: WatchedEntryDTO[];
  denseScrim?: boolean;
}) {
  const imageUrls: string[] = [];
  const seen = new Set<string>();
  const singleEntry = entries.length === 1;

  for (const entry of entries) {
    const candidate = singleEntry
      ? (entry.title?.backdrop_url ?? entry.title?.poster_url ?? null)
      : (entry.title?.poster_url ?? entry.title?.backdrop_url ?? null);
    if (candidate && !seen.has(candidate)) {
      seen.add(candidate);
      imageUrls.push(candidate);
    }
  }

  const shouldAnimateScroll = imageUrls.length > 3;
  const tileWidthPx = denseScrim ? 200 : 176;
  const minHalfWidthPx = denseScrim ? 1400 : 760;
  const repeatsPerHalf = shouldAnimateScroll
    ? Math.max(1, Math.ceil(minHalfWidthPx / (imageUrls.length * tileWidthPx)))
    : 1;
  const halfSequence = shouldAnimateScroll
    ? Array.from({ length: repeatsPerHalf }, () => imageUrls).flat()
    : imageUrls;
  const marqueeDurationSec = Math.max(18, halfSequence.length * 4.5);

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none select-none overflow-hidden"
    >
      {imageUrls.length > 0 ? (
        shouldAnimateScroll ? (
          <div className="w-full h-full overflow-hidden transition-transform duration-500 ease-out group-hover:scale-[1.03]">
            <div
              className="flex h-full w-max bg-[#0B0B0E]/75 collection-backdrop-marquee-track"
              style={
                {
                  '--collection-marquee-duration': `${marqueeDurationSec}s`,
                } as React.CSSProperties
              }
            >
              {[0, 1].map((copyIdx) => (
                <div key={copyIdx} className="flex h-full shrink-0">
                  {halfSequence.map((url, idx) => (
                    <div
                      key={`${copyIdx}-${idx}-${url}`}
                      className={`relative h-full shrink-0 pr-px bg-[#0B0B0E]/75 ${
                        denseScrim ? 'w-44 sm:w-52' : 'w-36 sm:w-44'
                      }`}
                    >
                      <div className="w-full h-full overflow-hidden bg-[#101016]">
                        <img
                          src={url}
                          alt=""
                          loading="lazy"
                          className={`w-full h-full object-cover object-center transition-all duration-300 ${
                            denseScrim
                              ? 'opacity-65 brightness-105'
                              : 'opacity-85 brightness-110 saturate-110 group-hover:opacity-95'
                          }`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex w-full h-full gap-px bg-[#0B0B0E]/60 transition-transform duration-500 ease-out group-hover:scale-[1.03]">
            {imageUrls.map((url, idx) => (
              <div
                key={`${url}-${idx}`}
                className="relative flex-1 h-full overflow-hidden bg-[#101016]"
              >
                <img
                  src={url}
                  alt=""
                  loading="lazy"
                  className={`w-full h-full object-cover object-center transition-all duration-300 ${
                    denseScrim
                      ? 'opacity-65 brightness-105'
                      : 'opacity-85 brightness-110 saturate-110 group-hover:opacity-95'
                  }`}
                />
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="w-full h-full bg-gradient-to-br from-[#1C1924] via-[#14141B] to-[#0B0B0E]" />
      )}

      {/* Lighter multi-stop scrim so cover artwork shines brightly while preserving readability */}
      <div
        className={`absolute inset-0 ${
          denseScrim
            ? 'bg-gradient-to-r from-[#0B0B0E]/72 via-[#0B0B0E]/50 to-[#0B0B0E]/35'
            : 'bg-gradient-to-r from-[#0B0B0E]/60 via-[#0B0B0E]/34 to-[#0B0B0E]/18'
        }`}
      />
      <div
        className={`absolute inset-0 ${
          denseScrim
            ? 'bg-gradient-to-t from-[#0B0B0E]/78 via-[#0B0B0E]/22 to-[#0B0B0E]/38'
            : 'bg-gradient-to-t from-[#0B0B0E]/72 via-[#0B0B0E]/14 to-[#0B0B0E]/28'
        }`}
      />
      <div className="absolute inset-0 bg-gradient-to-br from-[#D4A853]/[0.06] via-transparent to-transparent" />
    </div>
  );
}

export function WatchedCollectionCard({
  collection,
  entries,
  totalEntriesCount,
  isGamesDomain,
  mediaDomain,
  isExpanded,
  canManage,
  isSavingReview = false,
  onToggleExpand,
  onOpenEditModal,
  onQuickSaveReview,
  renderEntryCard,
}: WatchedCollectionCardProps) {
  const [editingReview, setEditingReview] = useState(false);
  const [draftRating, setDraftRating] = useState<number | null>(collection.rating);
  const [draftNotes, setDraftNotes] = useState(collection.notes ?? '');

  useEffect(() => {
    setDraftRating(collection.rating);
    setDraftNotes(collection.notes ?? '');
  }, [collection.rating, collection.notes]);

  // Average rating of entries if collection has no explicit overall rating
  const ratedEntries = entries.filter((e) => typeof e.rating === 'number' && e.rating > 0);
  const avgEntryRating =
    ratedEntries.length > 0
      ? ratedEntries.reduce((sum, e) => sum + (e.rating ?? 0), 0) / ratedEntries.length / 2
      : null;

  const countLabel = formatRussianCount(entries.length, isGamesDomain);
  const hasOtherTabEntries = totalEntriesCount > entries.length;

  const handleSaveInlineReview = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const saved = await onQuickSaveReview(collection.id, {
        rating: draftRating,
        notes: draftNotes.trim() ? draftNotes.trim() : null,
      });
      if (saved !== false) {
        setEditingReview(false);
      }
    } catch {
      // Keep inline editor open when saving fails
    }
  };

  if (!isExpanded) {
    return (
      <article
        onClick={() => onToggleExpand(collection.id)}
        role="button"
        tabIndex={0}
        aria-expanded={false}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleExpand(collection.id);
          }
        }}
        className="group relative overflow-hidden flex flex-col justify-between gap-3 p-4 sm:p-5 min-h-[188px] rounded-xl border border-[#D4A853]/35 bg-[#0E0E14] hover:border-[#D4A853]/65 transition-all cursor-pointer shadow-[0_10px_28px_rgba(0,0,0,0.45)]"
      >
        <CollectionBackdropCollage entries={entries} />

        {/* Foreground content */}
        <div className="relative z-10 min-w-0 flex-1 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            {/* Meta row */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#0B0B0E]/55 backdrop-blur-sm border border-white/10 text-[11px] font-medium text-[#F5F3EE]">
                <Layers className="w-3.5 h-3.5 shrink-0 text-[#D4A853]" />
                <span className="font-mono tabular-nums">{countLabel}</span>
              </div>

              {collection.rating ? (
                <div className="px-2 py-0.5 rounded-md bg-[#0B0B0E]/68 backdrop-blur-sm border border-white/12">
                  <CompactStarRow value={collection.rating} />
                </div>
              ) : avgEntryRating !== null ? (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#0B0B0E]/68 backdrop-blur-sm border border-white/12 text-xs font-mono tabular-nums text-[#E5E3DD]"
                  title="Средняя оценка тайтлов в коллекции"
                >
                  <Star className="w-3 h-3 text-[#D4A853] fill-[#D4A853]" />
                  <span>ср. {avgEntryRating.toFixed(1)}/5</span>
                </span>
              ) : null}
            </div>

            {/* Title */}
            <h4 className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] leading-snug [text-shadow:0_2px_10px_rgba(0,0,0,0.95)] group-hover:text-[#E5BC6B] transition-colors line-clamp-2">
              {collection.name}
            </h4>

            {/* Expanded review/note block */}
            {collection.notes ? (
              <div className="rounded-lg border border-white/15 bg-[#0B0B0E]/68 backdrop-blur-md px-3 py-2.5">
                <div className="flex items-start gap-2 text-xs sm:text-[13px] text-[#EDEAE3] leading-relaxed">
                  <MessageSquare className="w-3.5 h-3.5 text-[#D4A853] shrink-0 mt-0.5" />
                  <p className="line-clamp-5 whitespace-pre-line">{collection.notes}</p>
                </div>
              </div>
            ) : canManage ? (
              <p className="inline-block rounded-md bg-[#0B0B0E]/60 backdrop-blur-sm px-2.5 py-1.5 text-xs text-[#E5E3DD] italic">
                Разверните, чтобы добавить общий отзыв или заметку на коллекцию
              </p>
            ) : null}
          </div>

          {/* Footer controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/15">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 -ml-2 rounded-md bg-[#0B0B0E]/55 backdrop-blur-sm text-xs font-semibold text-[#D4A853] group-hover:text-[#E5BC6B] transition-colors">
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Развернуть ({entries.length})</span>
            </span>

            {canManage && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenEditModal(collection);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/15 bg-[#0B0B0E]/65 backdrop-blur-sm text-[11px] font-medium text-[#E5E3DD] hover:border-[#D4A853]/55 hover:text-[#F5F3EE] transition-colors cursor-pointer"
                title="Редактировать коллекцию"
              >
                <Pencil className="w-3 h-3" />
                <span>Изменить</span>
              </button>
            )}
          </div>
        </div>
      </article>
    );
  }

  // Expanded Full-Width Collection Panel
  const resolvedDomain: WatchedMediaDomain = mediaDomain ?? (isGamesDomain ? 'game' : 'video');
  return (
    <section
      aria-label={`Коллекция ${collection.name}`}
      className="relative lg:col-span-2 rounded-2xl border border-[#D4A853]/40 bg-[#141419]/33 backdrop-blur-md shadow-[0_18px_48px_rgba(0,0,0,0.55)] overflow-visible"
    >
      {/* Header Bar */}
      <div className="relative overflow-visible p-4 sm:p-5 border-b border-white/[0.08]">
        <div className="absolute inset-0 overflow-hidden rounded-t-2xl pointer-events-none">
          <CollectionBackdropCollage entries={entries} denseScrim />
        </div>
        <div className="relative z-10">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#E5E3DD]">
              <Layers className="w-3.5 h-3.5 shrink-0 text-[#D4A853]" />
              <span className="font-mono tabular-nums">
                {countLabel}
                {hasOtherTabEntries ? ` (всего: ${totalEntriesCount})` : ''}
              </span>
            </div>
            <h4 className="font-display text-2xl font-semibold text-[#F5F3EE] leading-tight [text-shadow:0_2px_8px_rgba(0,0,0,0.9)]">
              {collection.name}
            </h4>
            {collection.rating ? (
              <div className="pt-0.5">
                <CompactStarRow value={collection.rating} />
              </div>
            ) : avgEntryRating !== null ? (
              <p className="text-xs font-mono tabular-nums text-[#9A968E] inline-flex items-center gap-1">
                <Star className="w-3.5 h-3.5 text-[#D4A853]/80 fill-[#D4A853]/80" />
                <span>Средняя по тайтлам: {avgEntryRating.toFixed(1)}/5</span>
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <WatchedCollectionMascotPerch
              collectionName={collection.name}
              count={entries.length}
              domain={resolvedDomain}
              rating={editingReview ? draftRating : collection.rating}
            />
            {canManage && !editingReview && (
              <button
                type="button"
                onClick={() => {
                  setDraftRating(collection.rating);
                  setDraftNotes(collection.notes ?? '');
                  setEditingReview(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-white/[0.04] text-xs font-medium text-[#E8E6E0] hover:border-[#D4A853]/50 hover:text-[#D4A853] transition-colors cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>{collection.notes ? 'Изменить отзыв' : 'Написать отзыв'}</span>
              </button>
            )}
            {canManage && (
              <button
                type="button"
                onClick={() => onOpenEditModal(collection)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-white/[0.04] text-xs font-medium text-[#C8C4BC] hover:border-[#D4A853]/50 hover:text-[#F5F3EE] transition-colors cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Состав и настройки</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingReview(false);
                onToggleExpand(collection.id);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853]/15 border border-[#D4A853]/40 text-xs font-semibold text-[#D4A853] hover:bg-[#D4A853]/25 transition-colors cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Свернуть</span>
            </button>
          </div>
        </div>

        {/* Collection-Level Review / Note Display or Inline Editor */}
        {editingReview ? (
          <form
            onSubmit={handleSaveInlineReview}
            className="mt-4 p-4 rounded-xl border border-[#D4A853]/30 bg-[#0E0E13] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F5F3EE]">
                Общий отзыв и оценка на коллекцию целиком
              </span>
              <InlineHalfStarPicker value={draftRating} onChange={setDraftRating} />
            </div>
            <textarea
              rows={3}
              maxLength={4000}
              value={draftNotes}
              onChange={(e) => setDraftNotes(e.target.value)}
              placeholder="Поделитесь общим впечатлением о серии, франшизе или подборке..."
              className="w-full rounded-lg border border-white/10 bg-[#141419] px-3 py-2 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853]/60 resize-y"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingReview(false)}
                disabled={isSavingReview}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Отмена</span>
              </button>
              <button
                type="submit"
                disabled={isSavingReview}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isSavingReview ? 'Сохраняем...' : 'Сохранить'}</span>
              </button>
            </div>
          </form>
        ) : collection.notes ? (
          <div className="mt-4 p-3.5 rounded-xl border border-white/[0.08] bg-[#0E0E13]/85">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#D4A853]/85 mb-1.5">
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Отзыв на коллекцию</span>
            </div>
            <p className="text-sm text-[#E5E3DD] whitespace-pre-line leading-relaxed">
              {collection.notes}
            </p>
          </div>
        ) : null}
        </div>
      </div>

      {/* Expanded Member Cards */}
      <div className="p-4 sm:p-5 bg-[#0F0F14]/70 rounded-b-2xl">
        {entries.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-white/12 bg-[#141419]/60 text-center space-y-2">
            <p className="text-sm text-[#9A968E]">
              В этой коллекции пока нет тайтлов.
            </p>
            {canManage && (
              <p className="text-xs text-[#68655F]">
                Нажмите «Изменить», чтобы добавить тайтлы, переименовать или удалить коллекцию.
              </p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {entries.map((entry) => renderEntryCard(entry))}
          </div>
        )}
      </div>
    </section>
  );
}
