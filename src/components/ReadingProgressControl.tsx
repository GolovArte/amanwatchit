import React, { useEffect, useState } from 'react';
import { BookOpen, Check, Plus } from 'lucide-react';
import { isMangaEntry, type TitleCategory } from '../types';

export interface ReadingProgressControlProps {
  category: TitleCategory;
  watchedSeason: number | null;
  watchedEpisode: number | null;
  lastVolume?: string | null;
  lastChapter?: string | null;
  totalIssues?: number | null;
  interactive: boolean;
  isUpdating: boolean;
  compact?: boolean;
  onSelectProgress: (watchedSeason: number, watchedEpisode: number) => void;
}

export function formatReadingProgressBadge(
  category: TitleCategory,
  watchedSeason: number | null,
  watchedEpisode: number | null,
  totalIssues?: number | null,
  lastChapter?: string | null
): string | null {
  const isManga = isMangaEntry(category);
  const vol = typeof watchedSeason === 'number' && watchedSeason > 0 ? watchedSeason : 0;
  const ep = typeof watchedEpisode === 'number' && watchedEpisode > 0 ? watchedEpisode : 0;

  if (isManga) {
    if (vol === 0 && ep === 0) return null;
    const parts: string[] = [];
    if (vol > 0) parts.push(`Т. ${vol}`);
    if (ep > 0) {
      parts.push(lastChapter ? `Гл. ${ep} / ${lastChapter}` : `Гл. ${ep}`);
    }
    return parts.join(' · ');
  }

  if (ep === 0) return null;
  return totalIssues && totalIssues > 0 ? `Вып. ${ep} / ${totalIssues}` : `Вып. #${ep}`;
}

export function ReadingProgressControl({
  category,
  watchedSeason,
  watchedEpisode,
  lastVolume,
  lastChapter,
  totalIssues,
  interactive,
  isUpdating,
  compact = false,
  onSelectProgress,
}: ReadingProgressControlProps) {
  const isManga = isMangaEntry(category);
  const currentVol = typeof watchedSeason === 'number' && watchedSeason > 0 ? watchedSeason : 0;
  const currentEp = typeof watchedEpisode === 'number' && watchedEpisode > 0 ? watchedEpisode : 0;

  const [volDraft, setVolDraft] = useState<string>(currentVol > 0 ? String(currentVol) : '');
  const [epDraft, setEpDraft] = useState<string>(currentEp > 0 ? String(currentEp) : '');

  useEffect(() => {
    setVolDraft(currentVol > 0 ? String(currentVol) : '');
    setEpDraft(currentEp > 0 ? String(currentEp) : '');
  }, [currentVol, currentEp]);

  const parsedVol = isManga ? Math.min(500, Math.max(0, Number.parseInt(volDraft, 10) || 0)) : 0;
  const parsedEp = Math.min(10000, Math.max(0, Number.parseInt(epDraft, 10) || 0));
  const isDirty = (isManga && parsedVol !== currentVol) || parsedEp !== currentEp;

  const summary = formatReadingProgressBadge(
    category,
    currentVol,
    currentEp,
    totalIssues,
    lastChapter
  );

  const handleSave = (e?: React.FormEvent | React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!interactive || isUpdating) return;
    if (parsedVol === 0 && parsedEp === 0) {
      onSelectProgress(0, 0);
      return;
    }
    onSelectProgress(isManga ? parsedVol : 0, parsedEp);
  };

  const handleIncrement = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!interactive || isUpdating) return;
    const nextEp = Math.min(10000, currentEp + 1);
    onSelectProgress(isManga ? currentVol : 0, nextEp);
  };

  const stop = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  if (!interactive) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs text-[#9A968E]">
        <BookOpen className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
        <span className="font-mono tabular-nums text-[#E5E3DD]">
          {summary ?? (isManga ? 'Прогресс чтения не указан' : 'Выпуск не указан')}
        </span>
      </div>
    );
  }

  return (
    <div
      onClick={stop}
      onKeyDown={stop}
      className={`rounded-lg border border-white/[0.08] bg-[#0B0B0E]/75 ${
        compact ? 'px-2.5 py-2 space-y-2' : 'p-3.5 space-y-3'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 min-w-0">
          <BookOpen className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
          <span className="text-[11px] font-medium text-[#9A968E] whitespace-nowrap">
            {summary ? (
              <span className="font-mono tabular-nums font-semibold text-[#D4A853]">{summary}</span>
            ) : isManga ? (
              'Том и глава не указаны'
            ) : (
              'Текущий выпуск не указан'
            )}
          </span>
        </div>

        <button
          type="button"
          disabled={isUpdating || currentEp >= 10000}
          onClick={handleIncrement}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#D4A853]/35 bg-[#D4A853]/12 text-[11px] font-semibold text-[#D4A853] hover:bg-[#D4A853] hover:text-[#0B0B0E] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3 h-3 shrink-0" />
          <span>{isManga ? '+1 гл.' : '+1 вып.'}</span>
        </button>
      </div>

      <form onSubmit={handleSave} className="flex flex-wrap items-center gap-2">
        {isManga && (
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#9A968E]">
            <span>Том</span>
            <input
              type="number"
              min={0}
              max={500}
              inputMode="numeric"
              value={volDraft}
              onChange={(e) => setVolDraft(e.target.value)}
              placeholder={lastVolume ? `до ${lastVolume}` : '0'}
              className="w-16 px-2 py-1 rounded-md bg-[#141419] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
            />
          </label>
        )}

        <label className="inline-flex items-center gap-1.5 text-[11px] text-[#9A968E]">
          <span>{isManga ? 'Глава' : 'Выпуск'}</span>
          <input
            type="number"
            min={0}
            max={10000}
            inputMode="numeric"
            value={epDraft}
            onChange={(e) => setEpDraft(e.target.value)}
            placeholder={
              isManga
                ? lastChapter
                  ? `до ${lastChapter}`
                  : '0'
                : totalIssues
                  ? `из ${totalIssues}`
                  : '0'
            }
            className="w-20 px-2 py-1 rounded-md bg-[#141419] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
          />
        </label>

        {isDirty && (
          <button
            type="submit"
            disabled={isUpdating}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#D4A853] text-[#0B0B0E] text-[11px] font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Check className="w-3 h-3 shrink-0" />
            <span>{isUpdating ? '...' : 'Сохранить'}</span>
          </button>
        )}
      </form>
    </div>
  );
}
