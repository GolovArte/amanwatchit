import React, { useEffect, useMemo, useState } from 'react';
import type { TitleSeasonDTO } from '../types';

export interface EpisodeProgressGridProps {
  seasons: TitleSeasonDTO[];
  watchedSeason: number;
  watchedEpisode: number;
  interactive: boolean;
  isUpdating?: boolean;
  compact?: boolean;
  onSelectProgress?: (seasonNumber: number, episodeNumber: number) => void;
}

function isEpisodeWatchedAt(
  seasonNumber: number,
  episodeNumber: number,
  targetSeason: number,
  targetEpisode: number
): boolean {
  if (targetSeason <= 0 || targetEpisode <= 0) return false;
  if (seasonNumber < targetSeason) return true;
  if (seasonNumber > targetSeason) return false;
  return episodeNumber <= targetEpisode;
}

function computePreviousPosition(
  seasons: TitleSeasonDTO[],
  seasonNumber: number,
  episodeNumber: number
): { season: number; episode: number } {
  if (episodeNumber > 1) {
    return { season: seasonNumber, episode: episodeNumber - 1 };
  }
  const idx = seasons.findIndex((s) => s.season_number === seasonNumber);
  if (idx > 0) {
    const prevSeason = seasons[idx - 1];
    return { season: prevSeason.season_number, episode: prevSeason.episode_count };
  }
  return { season: 0, episode: 0 };
}

export const EpisodeProgressGrid: React.FC<EpisodeProgressGridProps> = ({
  seasons,
  watchedSeason,
  watchedEpisode,
  interactive,
  isUpdating = false,
  compact = false,
  onSelectProgress,
}) => {
  const [hovered, setHovered] = useState<{ season: number; episode: number } | null>(null);

  const defaultVisibleSeason = useMemo(() => {
    if (seasons.length === 0) return 1;
    if (watchedSeason > 0 && seasons.some((s) => s.season_number === watchedSeason)) {
      return watchedSeason;
    }
    return seasons[0].season_number;
  }, [seasons, watchedSeason]);

  const [selectedSeasonTab, setSelectedSeasonTab] = useState<number | 'all'>(defaultVisibleSeason);
  const [chunkBySeason, setChunkBySeason] = useState<Record<number, number>>({});

  useEffect(() => {
    if (
      selectedSeasonTab !== 'all' &&
      !seasons.some((s) => s.season_number === selectedSeasonTab)
    ) {
      setSelectedSeasonTab(defaultVisibleSeason);
    }
  }, [seasons, selectedSeasonTab, defaultVisibleSeason]);

  const totals = useMemo(() => {
    let totalEpisodes = 0;
    let watchedTotal = 0;
    for (const s of seasons) {
      totalEpisodes += s.episode_count;
      if (watchedSeason > 0 && watchedEpisode > 0) {
        if (s.season_number < watchedSeason) {
          watchedTotal += s.episode_count;
        } else if (s.season_number === watchedSeason) {
          watchedTotal += Math.min(watchedEpisode, s.episode_count);
        }
      }
    }
    return { totalEpisodes, watchedTotal };
  }, [seasons, watchedSeason, watchedEpisode]);

  if (seasons.length === 0 || totals.totalEpisodes === 0) {
    return null;
  }

  const useSeasonTabs = compact && seasons.length > 2;
  const visibleSeasons =
    useSeasonTabs && selectedSeasonTab !== 'all'
      ? seasons.filter((s) => s.season_number === selectedSeasonTab)
      : seasons;

  const activeSeasonDisplay = hovered ? hovered.season : watchedSeason;
  const activeEpisodeDisplay = hovered ? hovered.episode : watchedEpisode;
  const chunkSize = compact ? 48 : 100;

  const handleCellClick = (seasonNumber: number, episodeNumber: number) => {
    if (!interactive || !onSelectProgress || isUpdating) return;
    if (watchedSeason === seasonNumber && watchedEpisode === episodeNumber) {
      const prev = computePreviousPosition(seasons, seasonNumber, episodeNumber);
      onSelectProgress(prev.season, prev.episode);
      return;
    }
    onSelectProgress(seasonNumber, episodeNumber);
  };

  return (
    <div
      className={`${
        compact
          ? 'mt-2.5 pt-2.5 border-t border-white/[0.06] space-y-2'
          : 'space-y-3.5'
      }`}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {/* Header summary + inline color legend */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px]">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[#9A968E]">
          <span className="font-medium text-[#E8E4DC]">
            {seasons.length === 1 ? '1 сезон' : `Сезонов: ${seasons.length}`}
          </span>
          <span className="font-mono tabular-nums text-[#F5F3EE]">
            {totals.watchedTotal}/{totals.totalEpisodes} серий
          </span>
          {watchedSeason > 0 && watchedEpisode > 0 && (
            <span className="font-mono tabular-nums text-[#4ADE80] font-medium">
              S{watchedSeason}E{watchedEpisode}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11px] text-[#9A968E]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-[2px] bg-[#22C55E] border border-[#4ADE80] shrink-0"
              aria-hidden="true"
            />
            <span>Просмотрено</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-[2px] bg-[#F97316] border border-[#FB923C] shrink-0"
              aria-hidden="true"
            />
            <span>Осталось</span>
          </span>
          {interactive && watchedSeason > 0 && watchedEpisode > 0 && (
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => onSelectProgress?.(0, 0)}
              className="hidden md:inline text-[#9A968E] hover:text-[#F5F3EE] underline decoration-white/25 underline-offset-2 disabled:opacity-45 transition-colors cursor-pointer"
            >
              Сбросить
            </button>
          )}
        </div>
      </div>

      {/* Compact season switcher when a show has 3+ seasons on card */}
      {useSeasonTabs && (
        <div className="flex flex-wrap items-center gap-1">
          {seasons.map((s) => {
            const seasonWatched =
              watchedSeason > s.season_number
                ? s.episode_count
                : watchedSeason === s.season_number
                  ? Math.min(watchedEpisode, s.episode_count)
                  : 0;
            const isComplete = seasonWatched >= s.episode_count;
            const isActiveTab = selectedSeasonTab === s.season_number;

            return (
              <button
                key={s.season_number}
                type="button"
                onClick={() => setSelectedSeasonTab(s.season_number)}
                className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  isActiveTab
                    ? 'bg-[#D4A853] border-[#D4A853] text-[#0B0B0E]'
                    : isComplete
                      ? 'bg-[#22C55E]/15 border-[#22C55E]/40 text-[#86EFAC] hover:border-[#4ADE80]'
                      : 'bg-[#F97316]/12 border-[#F97316]/35 text-[#FDBA74] hover:border-[#FB923C]'
                }`}
              >
                С{s.season_number}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setSelectedSeasonTab('all')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              selectedSeasonTab === 'all'
                ? 'bg-[#D4A853] border-[#D4A853] text-[#0B0B0E]'
                : 'bg-[#0B0B0E]/60 border-white/12 text-[#9A968E] hover:text-[#F5F3EE]'
            }`}
          >
            Все
          </button>
        </div>
      )}

      {/* Season rows with 1 cell = 1 episode */}
      <div
        className={compact ? 'space-y-2' : 'space-y-3'}
        onMouseLeave={() => setHovered(null)}
      >
        {visibleSeasons.map((season) => {
          const seasonWatched =
            watchedSeason > season.season_number
              ? season.episode_count
              : watchedSeason === season.season_number
                ? Math.min(watchedEpisode, season.episode_count)
                : 0;

          const totalChunks = Math.ceil(season.episode_count / chunkSize);
          const defaultChunk =
            watchedSeason === season.season_number && watchedEpisode > 0
              ? Math.min(totalChunks - 1, Math.floor((watchedEpisode - 1) / chunkSize))
              : 0;
          const activeChunk =
            chunkBySeason[season.season_number] !== undefined
              ? Math.min(totalChunks - 1, chunkBySeason[season.season_number])
              : defaultChunk;

          const startEp = activeChunk * chunkSize + 1;
          const endEp = Math.min(season.episode_count, startEp + chunkSize - 1);
          const episodes: number[] = [];
          for (let ep = startEp; ep <= endEp; ep += 1) {
            episodes.push(ep);
          }

          return (
            <div key={season.season_number} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-medium text-[#D4D0C8]">
                  Сезон {season.season_number}
                  {!compact &&
                    season.name &&
                    season.name !== `Сезон ${season.season_number}` && (
                      <span className="text-[#9A968E] font-normal"> · {season.name}</span>
                    )}
                </span>
                <span className="font-mono tabular-nums text-[#9A968E]">
                  {seasonWatched}/{season.episode_count}
                </span>
              </div>

              {totalChunks > 1 && (
                <div className="flex flex-wrap items-center gap-1">
                  {Array.from({ length: totalChunks }, (_, idx) => {
                    const cStart = idx * chunkSize + 1;
                    const cEnd = Math.min(season.episode_count, cStart + chunkSize - 1);
                    const isCurrentChunk = idx === activeChunk;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          setChunkBySeason((prev) => ({ ...prev, [season.season_number]: idx }))
                        }
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums border transition-colors cursor-pointer ${
                          isCurrentChunk
                            ? 'bg-white/15 border-white/30 text-[#F5F3EE]'
                            : 'bg-[#0B0B0E]/60 border-white/10 text-[#9A968E] hover:text-[#F5F3EE]'
                        }`}
                      >
                        {cStart}–{cEnd}
                      </button>
                    );
                  })}
                </div>
              )}

              <div
                className="flex flex-wrap gap-1"
                role="group"
                aria-label={`Эпизоды: Сезон ${season.season_number}`}
              >
                {episodes.map((epNum) => {
                  const isWatched = isEpisodeWatchedAt(
                    season.season_number,
                    epNum,
                    activeSeasonDisplay,
                    activeEpisodeDisplay
                  );
                  const isCurrentStop =
                    !hovered &&
                    watchedSeason === season.season_number &&
                    watchedEpisode === epNum;
                  const isHoveredCell =
                    hovered?.season === season.season_number && hovered?.episode === epNum;

                  const cellSize = compact
                    ? 'min-w-[24px] h-6 px-1 text-[10px]'
                    : 'min-w-[30px] h-7 px-1.5 text-[11px]';

                  const colorClasses = isWatched
                    ? 'bg-[#22C55E] border-[#4ADE80] text-[#052E16]'
                    : 'bg-[#F97316] border-[#FB923C] text-[#1C0A00]';

                  const ringClasses = isHoveredCell
                    ? 'scale-110 ring-2 ring-[#F5F3EE] z-[1]'
                    : isCurrentStop
                      ? 'ring-2 ring-[#F5F3EE] ring-offset-1 ring-offset-[#141419]'
                      : '';

                  if (!interactive) {
                    return (
                      <span
                        key={epNum}
                        title={`Сезон ${season.season_number}, Серия ${epNum} — ${
                          isWatched ? 'просмотрено' : 'не просмотрено'
                        }`}
                        aria-label={`Сезон ${season.season_number}, Серия ${epNum}: ${
                          isWatched ? 'просмотрено' : 'не просмотрено'
                        }`}
                        className={`inline-flex items-center justify-center rounded-[4px] border font-mono font-semibold tabular-nums select-none ${cellSize} ${colorClasses} ${ringClasses}`}
                      >
                        {epNum}
                      </span>
                    );
                  }

                  return (
                    <button
                      key={epNum}
                      type="button"
                      disabled={isUpdating}
                      onMouseEnter={() =>
                        setHovered({ season: season.season_number, episode: epNum })
                      }
                      onFocus={() =>
                        setHovered({ season: season.season_number, episode: epNum })
                      }
                      onBlur={() => setHovered(null)}
                      onClick={() => handleCellClick(season.season_number, epNum)}
                      title={
                        watchedSeason === season.season_number && watchedEpisode === epNum
                          ? `Сезон ${season.season_number}, Серия ${epNum} (текущая отметка — нажмите, чтобы отменить)`
                          : `Остановиться на: Сезон ${season.season_number}, Серия ${epNum}`
                      }
                      aria-label={`Сезон ${season.season_number}, Серия ${epNum} — ${
                        isWatched ? 'просмотрено' : 'не просмотрено'
                      }`}
                      aria-pressed={isWatched}
                      className={`inline-flex items-center justify-center rounded-[4px] border font-mono font-semibold tabular-nums transition-transform transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5F3EE] disabled:opacity-60 cursor-pointer ${cellSize} ${colorClasses} ${ringClasses}`}
                    >
                      {epNum}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
