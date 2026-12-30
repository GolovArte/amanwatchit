import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Box, Disc3, Gamepad2, LayoutGrid, Play, Plus, Search, X } from 'lucide-react';
import { api } from '../../api/client';
import {
  PLATFORM_META_BY_NAME,
  RETRO_PLATFORMS,
  filterRetroGames,
  type RetroGameEntry,
  type RetroPlatform,
} from './emulatorConfig';
import { RETRO_GAMES } from './games';
import { getCoverUrlCandidates } from './coverArt';
import { RetroEmulatorPlayer } from './RetroEmulatorPlayer';
import { RetroControlsGuide } from './RetroControlsGuide';
import { RetroShowcaseMascots } from './RetroShowcaseMascots';
import { RetroCartridgeShelf3D } from './shelf3d/RetroCartridgeShelf3D';
import { useConnectedGamepads } from './useConnectedGamepads';

function GameCoverArtwork({ game }: { game: RetroGameEntry }) {
  const candidates = useMemo(() => getCoverUrlCandidates(game), [game]);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const meta = PLATFORM_META_BY_NAME[game.platform];

  useEffect(() => {
    setCandidateIdx(0);
  }, [game.id, game.cover, game.title]);

  const currentUrl = candidates[candidateIdx];

  if (currentUrl) {
    return (
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0E0E13]">
        <img
          src={currentUrl}
          alt={`Обложка ${game.title}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setCandidateIdx((prev) => prev + 1)}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#141419] via-transparent to-black/20"
        />
      </div>
    );
  }

  const isDisc = game.core === 'psx';
  return (
    <div
      className="relative aspect-[16/10] w-full overflow-hidden flex flex-col items-center justify-center px-5 text-center select-none"
      style={{
        background: `radial-gradient(circle at 50% 25%, ${meta.accentHex}24, #101016 74%)`,
      }}
    >
      {/* Subtle cartridge/disc ridge lines */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1"
        style={{ backgroundColor: `${meta.accentHex}88` }}
      />
      <div
        className="w-12 h-12 rounded-xl border border-white/10 bg-[#0B0B0E]/75 flex items-center justify-center mb-2.5 shadow-lg transition-transform duration-200 group-hover:scale-105"
        style={{ color: meta.accentHex }}
      >
        {isDisc ? <Disc3 className="w-6 h-6" /> : <Gamepad2 className="w-6 h-6" />}
      </div>
      <span className="text-[11px] font-mono tracking-wider text-[#9A968E]">
        {meta.shortLabel} · {meta.expectedExt.replace('.', '').toUpperCase()}
      </span>
    </div>
  );
}

export function RetroEmulatorPage() {
  const [selectedPlatform, setSelectedPlatform] = useState<RetroPlatform | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'shelf3d' | 'grid'>('shelf3d');
  const [activeGame, setActiveGame] = useState<RetroGameEntry | null>(null);
  const gamepads = useConnectedGamepads();

  const gamesQuery = useQuery({
    queryKey: ['retro-games'],
    queryFn: api.listRetroGames,
  });

  const catalogGames: readonly RetroGameEntry[] =
    gamesQuery.data ?? (import.meta.env.DEV ? RETRO_GAMES : []);

  const platformCounts = useMemo(() => {
    const counts: Record<string, number> = { all: catalogGames.length };
    for (const meta of RETRO_PLATFORMS) {
      counts[meta.platform] = 0;
    }
    for (const game of catalogGames) {
      counts[game.platform] = (counts[game.platform] ?? 0) + 1;
    }
    return counts;
  }, [catalogGames]);

  const visibleGames = useMemo(
    () => filterRetroGames(catalogGames, selectedPlatform, searchQuery),
    [catalogGames, searchQuery, selectedPlatform]
  );

  const handleLaunchGame = (game: RetroGameEntry) => {
    // User click on "Играть" unlocks browser WebAudio autoplay policy before mounting iframe
    setActiveGame(game);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (activeGame) {
    return (
      <div className="space-y-6">
        <RetroEmulatorPlayer
          game={activeGame}
          gamepads={gamepads}
          onBack={() => setActiveGame(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="space-y-1.5">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE] text-balance">
            Ретро-эмулятор
          </h1>
          <p className="text-sm text-[#9A968E] max-w-2xl leading-relaxed">
            Клубная коллекция классических консольных игр прямо в браузере на базе EmulatorJS.
            Выберите игру из серверного каталога и нажмите «Играть» — звук и ядро запустятся в
            изолированном окне.
          </p>
        </div>

        <div className="flex flex-col items-end gap-2 shrink-0 overflow-visible">
          <RetroShowcaseMascots
            activePlatform={selectedPlatform}
            gamepadCount={gamepads.length}
          />
          <div className="flex flex-wrap items-center justify-end gap-3 text-xs text-[#9A968E]">
            <span>
              В каталоге:{' '}
              <strong className="font-mono tabular-nums text-[#D4A853]">
                {catalogGames.length}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Геймпадов:{' '}
              <strong
                className={`font-mono tabular-nums ${
                  gamepads.length > 0 ? 'text-[#34D399]' : 'text-[#F5F3EE]'
                }`}
              >
                {gamepads.length}
              </strong>
            </span>
            <Link
              to="/admin?tab=retro"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4A853]/45 bg-[#D4A853]/12 text-xs font-medium text-[#F5F3EE] hover:bg-[#D4A853]/20 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-[#D4A853]" />
              <span>Добавить ROM</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Platform Filter Tabs & Title Search */}
      <section aria-label="Фильтры каталога" className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Фильтр по платформе"
          className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#141419] border border-white/[0.08]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedPlatform === 'all'}
            onClick={() => setSelectedPlatform('all')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedPlatform === 'all'
                ? 'bg-[#D4A853] text-[#0B0B0E]'
                : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.05]'
            }`}
          >
            <span>Все</span>
            <span
              className={`font-mono text-[11px] tabular-nums ${
                selectedPlatform === 'all' ? 'text-[#0B0B0E]/75' : 'text-[#68655F]'
              }`}
            >
              {platformCounts.all}
            </span>
          </button>

          {RETRO_PLATFORMS.map((meta) => {
            const isActive = selectedPlatform === meta.platform;
            const count = platformCounts[meta.platform] ?? 0;
            return (
              <button
                key={meta.platform}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelectedPlatform(meta.platform)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#D4A853] text-[#0B0B0E]'
                    : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.05]'
                }`}
              >
                <span>{meta.shortLabel}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    isActive ? 'text-[#0B0B0E]/75' : 'text-[#68655F]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search & 3D / Grid view toggle */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto shrink-0">
          <div className="relative flex-1 lg:w-64">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#68655F]"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по названию..."
              aria-label="Поиск игры по названию"
              className="w-full h-10 pl-9 pr-9 rounded-xl bg-[#141419] border border-white/10 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Очистить поиск"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Режим отображения витрины"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#141419] border border-white/[0.08] shrink-0"
          >
            <button
              type="button"
              onClick={() => setViewMode('shelf3d')}
              aria-pressed={viewMode === 'shelf3d'}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[32px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'shelf3d'
                  ? 'bg-[#D4A853] text-[#0B0B0E]'
                  : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.05]'
              }`}
            >
              <Box className="w-3.5 h-3.5 shrink-0" />
              <span>3D-полка</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-pressed={viewMode === 'grid'}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[32px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[#D4A853] text-[#0B0B0E]'
                  : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.05]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              <span>Сетка</span>
            </button>
          </div>
        </div>
      </section>

      {/* Games Showcase (3D Cartridge Shelf or 2D Grid) */}
      {visibleGames.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#141419]/80 p-10 text-center space-y-3">
          <Gamepad2 className="w-8 h-8 text-[#D4A853]/70 mx-auto" aria-hidden="true" />
          <p className="font-display text-xl text-[#F5F3EE]">Игры не найдены</p>
          <p className="text-sm text-[#9A968E] max-w-md mx-auto">
            {selectedPlatform !== 'all' && !searchQuery.trim()
              ? `Для консоли ${selectedPlatform} пока нет записей в каталоге games.ts.`
              : 'По вашему запросу ничего не нашлось. Попробуйте изменить название или сбросить фильтр.'}
          </p>
          {(selectedPlatform !== 'all' || searchQuery.trim()) && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedPlatform('all');
                  setSearchQuery('');
                }}
                className="inline-flex items-center justify-center px-4 py-2 min-h-[40px] rounded-lg border border-[#D4A853]/45 bg-[#D4A853]/12 text-xs font-semibold text-[#D4A853] hover:bg-[#D4A853] hover:text-[#0B0B0E] transition-colors cursor-pointer"
              >
                Сбросить фильтры
              </button>
            </div>
          )}
        </div>
      ) : viewMode === 'shelf3d' ? (
        <RetroCartridgeShelf3D
          games={visibleGames}
          paused={Boolean(activeGame)}
          onLaunchGame={handleLaunchGame}
        />
      ) : (
        <section
          aria-label="Каталог ретро-игр"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5"
        >
          {visibleGames.map((game) => {
            const meta = PLATFORM_META_BY_NAME[game.platform];
            return (
              <article
                key={game.id}
                className="group flex flex-col rounded-2xl border border-white/[0.09] bg-[#141419] overflow-hidden hover:border-[#D4A853]/45 transition-colors duration-200"
              >
                <GameCoverArtwork game={game} />

                <div className="flex flex-col flex-1 p-4 space-y-3">
                  <div className="space-y-1.5 flex-1">
                    {/* Clean unboxed metadata row */}
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#9A968E]">
                      <span className="font-medium" style={{ color: meta.accentHex }}>
                        {game.platform}
                      </span>
                      {typeof game.year === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{game.year}</span>
                        </>
                      )}
                      {typeof game.sizeMB === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{game.sizeMB} МБ</span>
                        </>
                      )}
                    </div>

                    <h2 className="font-display text-lg font-semibold text-[#F5F3EE] leading-snug">
                      {game.title}
                    </h2>

                    {game.description && (
                      <p className="text-xs text-[#9A968E] leading-relaxed line-clamp-2">
                        {game.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-[#68655F] truncate">
                      {meta.mediaLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleLaunchGame(game)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                      <span>Играть</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Controls & Gamepad guide */}
      <RetroControlsGuide gamepads={gamepads} />
    </div>
  );
}
