import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Box, Disc3, Gamepad2, Globe, LayoutGrid, Play, Plus, Search, Users, X } from 'lucide-react';
import { api } from '../../api/client';
import {
  PLATFORM_META_BY_NAME,
  RETRO_PLATFORMS,
  filterRetroGames,
  isDiscCore,
  isNetplayCapableCore,
  type RetroGameEntry,
  type RetroPlatform,
} from './emulatorConfig';
import { RETRO_GAMES } from './games';
import {
  getCachedCoverUrl,
  getCoverUrlCandidates,
  setCachedCoverUrl,
} from './coverArt';
import { RetroEmulatorPlayer } from './RetroEmulatorPlayer';
import { RetroControlsGuide } from './RetroControlsGuide';
import { RetroShowcaseMascots } from './RetroShowcaseMascots';
import {
  RetroCartridgeShelf3D,
  type RetroLaunchPhase,
} from './shelf3d/RetroCartridgeShelf3D';
import { unlockRetroLaunchAudio } from './shelf3d/launchAudio';
import { useConnectedGamepads } from './useConnectedGamepads';

function GameCoverArtwork({ game }: { game: RetroGameEntry }) {
  const cachedUrl = getCachedCoverUrl(game);
  const candidates = useMemo(() => {
    if (cachedUrl === null) return [];
    if (typeof cachedUrl === 'string') return [cachedUrl];
    return getCoverUrlCandidates(game);
  }, [cachedUrl, game]);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const meta = PLATFORM_META_BY_NAME[game.platform];

  useEffect(() => {
    setCandidateIdx(0);
  }, [game.id, game.cover, game.title, cachedUrl]);

  const currentUrl = candidates[candidateIdx];

  if (currentUrl) {
    return (
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0E0E13]">
        <img
          src={currentUrl}
          alt={`Обложка ${game.title}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={() => setCachedCoverUrl(game, currentUrl)}
          onError={() => {
            const nextIdx = candidateIdx + 1;
            if (nextIdx >= candidates.length) {
              setCachedCoverUrl(game, null);
            }
            setCandidateIdx(nextIdx);
          }}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#141419] via-transparent to-black/20"
        />
      </div>
    );
  }

  const isDisc = isDiscCore(game.core);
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
  const [multiplayerFilter, setMultiplayerFilter] = useState<'all' | 'coop' | 'netplay'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'shelf3d' | 'grid'>('shelf3d');
  const [launchState, setLaunchState] = useState<{
    phase: RetroLaunchPhase;
    game: RetroGameEntry | null;
  }>({ phase: 'shelf', game: null });
  const gamepads = useConnectedGamepads();

  const gamesQuery = useQuery({
    queryKey: ['retro-games'],
    queryFn: api.listRetroGames,
  });

  const catalogGames: readonly RetroGameEntry[] =
    gamesQuery.data ?? (import.meta.env.DEV ? RETRO_GAMES : []);

  const matchesMultiplayerFilter = useCallback(
    (game: RetroGameEntry, filter: 'all' | 'coop' | 'netplay') => {
      if (filter === 'coop') return (game.maxPlayers ?? 1) >= 2;
      if (filter === 'netplay') {
        return game.netplaySupported === true && isNetplayCapableCore(game.core);
      }
      return true;
    },
    []
  );

  const platformCounts = useMemo(() => {
    const filteredByMp = catalogGames.filter((g) => matchesMultiplayerFilter(g, multiplayerFilter));
    const counts: Record<string, number> = { all: filteredByMp.length };
    for (const meta of RETRO_PLATFORMS) {
      counts[meta.platform] = 0;
    }
    for (const game of filteredByMp) {
      counts[game.platform] = (counts[game.platform] ?? 0) + 1;
    }
    return counts;
  }, [catalogGames, matchesMultiplayerFilter, multiplayerFilter]);

  const multiplayerCounts = useMemo(() => {
    const platformScoped =
      selectedPlatform === 'all'
        ? catalogGames
        : catalogGames.filter((g) => g.platform === selectedPlatform);
    let coop = 0;
    let netplay = 0;
    for (const game of platformScoped) {
      if ((game.maxPlayers ?? 1) >= 2) coop += 1;
      if (game.netplaySupported === true && isNetplayCapableCore(game.core)) netplay += 1;
    }
    return { coop, netplay };
  }, [catalogGames, selectedPlatform]);

  const visibleGames = useMemo(() => {
    const base = filterRetroGames(catalogGames, selectedPlatform, searchQuery);
    if (multiplayerFilter === 'all') return base;
    return base.filter((game) => matchesMultiplayerFilter(game, multiplayerFilter));
  }, [catalogGames, matchesMultiplayerFilter, multiplayerFilter, searchQuery, selectedPlatform]);

  const isEmulatorReadyRef = useRef(false);
  const isEmulatorErrorRef = useRef(false);

  const handleEmulatorReady = useCallback(() => {
    isEmulatorReadyRef.current = true;
  }, []);

  const handleEmulatorError = useCallback(() => {
    isEmulatorErrorRef.current = true;
  }, []);

  // React state transition #1: start 3D console insertion animation AND mount hidden iframe in parallel
  const handleStartLaunchAnimation = useCallback((game: RetroGameEntry) => {
    isEmulatorReadyRef.current = false;
    isEmulatorErrorRef.current = false;
    setLaunchState({ phase: 'inserting', game });
  }, []);

  // React state transition #2: reveal live EmulatorJS iframe (also used directly in 2D grid mode)
  const handleCompleteLaunch = useCallback((game: RetroGameEntry) => {
    setLaunchState({ phase: 'playing', game });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Exit React transition #1: immediately unmount iframe (silencing audio & freeing WASM) and play reverse 3D eject
  const handleExitPlayer = useCallback(() => {
    unlockRetroLaunchAudio();
    isEmulatorReadyRef.current = false;
    isEmulatorErrorRef.current = false;
    setLaunchState((prev) => {
      if (
        viewMode === 'shelf3d' &&
        prev.game &&
        visibleGames.some((g) => g.id === prev.game?.id)
      ) {
        return { phase: 'ejecting', game: prev.game };
      }
      return { phase: 'shelf', game: null };
    });
  }, [viewMode, visibleGames]);

  // Exit React transition #2: return to interactive shelf mode after eject animation finishes or is skipped
  const handleEjectComplete = useCallback(() => {
    setLaunchState({ phase: 'shelf', game: null });
  }, []);

  const isInserting = launchState.phase === 'inserting' && launchState.game !== null;
  const isPlaying = launchState.phase === 'playing' && launchState.game !== null;
  const isEjecting = launchState.phase === 'ejecting' && launchState.game !== null;
  const shouldMountPlayer = (isInserting || isPlaying) && launchState.game !== null;

  return (
    <div className="relative">
      {/* Live Emulator Layer: mounts on 'inserting' & 'playing', and unmounts IMMEDIATELY on 'ejecting'
          to stop audio and release WebAssembly memory before playing the reverse 3D eject animation. */}
      {shouldMountPlayer && launchState.game && (
        <div
          aria-hidden={isInserting}
          className={
            isInserting
              ? 'absolute inset-x-0 top-0 z-10 opacity-0 pointer-events-none select-none'
              : 'relative z-20 space-y-6 opacity-100 pointer-events-auto transition-opacity duration-200'
          }
        >
          <RetroEmulatorPlayer
            key={launchState.game.id}
            game={launchState.game}
            gamepads={gamepads}
            hiddenBehindIntro={isInserting}
            backLabel={viewMode === 'shelf3d' ? 'Назад к полке' : 'Назад к списку'}
            onEmulatorReady={handleEmulatorReady}
            onEmulatorError={handleEmulatorError}
            onBack={handleExitPlayer}
          />
        </div>
      )}

      {/* Catalog & 3D Shelf Layer: stays mounted (paused & hidden during 'playing') so exiting back
          to the shelf resumes Three.js immediately with cached console models already in VRAM. */}
      <div
        className={
          isPlaying
            ? 'hidden'
            : isInserting || isEjecting
              ? 'relative z-20 space-y-7'
              : 'space-y-7'
        }
      >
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

      {/* Platform & Multiplayer Tabs + Search & View Mode Tabs */}
      <section aria-label="Фильтры каталога" className="space-y-3.5">
        {/* Top Tab Row: Platforms on the left, Multiplayer filter directly to the right */}
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-x-6 gap-y-2 border-b border-white/[0.08]">
          <div
            role="tablist"
            aria-label="Фильтр по платформе"
            className="flex flex-wrap items-center gap-x-1 gap-y-1 -mb-px"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedPlatform === 'all'}
              onClick={() => setSelectedPlatform('all')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedPlatform === 'all'
                  ? 'border-[#D4A853] text-[#F5F3EE]'
                  : 'border-transparent text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/20'
              }`}
            >
              <span>Все</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  selectedPlatform === 'all' ? 'text-[#D4A853]' : 'text-[#68655F]'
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
                  className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-[#D4A853] text-[#F5F3EE]'
                      : 'border-transparent text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/20'
                  }`}
                >
                  <span>{meta.shortLabel}</span>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      isActive ? 'text-[#D4A853]' : 'text-[#68655F]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Multiplayer Filter Tabs (to the right of platforms) */}
          <div
            role="group"
            aria-label="Фильтр мультиплеерных игр"
            className="flex items-center gap-1 shrink-0 -mb-px xl:border-l xl:border-white/[0.08] xl:pl-4"
          >
            <button
              type="button"
              aria-pressed={multiplayerFilter === 'coop'}
              onClick={() =>
                setMultiplayerFilter((prev) => (prev === 'coop' ? 'all' : 'coop'))
              }
              title="Игры для 2 и более игроков (локально или по сети)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                multiplayerFilter === 'coop'
                  ? 'border-[#D4A853] text-[#F5F3EE]'
                  : 'border-transparent text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/20'
              }`}
            >
              <Users
                className={`w-3.5 h-3.5 shrink-0 ${
                  multiplayerFilter === 'coop' ? 'text-[#D4A853]' : 'text-[#7E7A72]'
                }`}
                aria-hidden="true"
              />
              <span>2+ игрока</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  multiplayerFilter === 'coop' ? 'text-[#D4A853]' : 'text-[#68655F]'
                }`}
              >
                {multiplayerCounts.coop}
              </span>
            </button>

            <button
              type="button"
              aria-pressed={multiplayerFilter === 'netplay'}
              onClick={() =>
                setMultiplayerFilter((prev) => (prev === 'netplay' ? 'all' : 'netplay'))
              }
              title="Игры с поддержкой онлайн-мультиплеера (EmulatorJS Netplay)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                multiplayerFilter === 'netplay'
                  ? 'border-[#34D399] text-[#F5F3EE]'
                  : 'border-transparent text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/20'
              }`}
            >
              <Globe
                className={`w-3.5 h-3.5 shrink-0 ${
                  multiplayerFilter === 'netplay' ? 'text-[#34D399]' : 'text-[#7E7A72]'
                }`}
                aria-hidden="true"
              />
              <span>Онлайн</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  multiplayerFilter === 'netplay' ? 'text-[#34D399]' : 'text-[#68655F]'
                }`}
              >
                {multiplayerCounts.netplay}
              </span>
            </button>
          </div>
        </div>

        {/* Bottom Utility Row: Search & View Mode Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 sm:max-w-xs">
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
            role="tablist"
            aria-label="Режим отображения витрины"
            className="inline-flex items-center gap-1 border-b border-white/[0.08] shrink-0 self-start sm:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'shelf3d'}
              onClick={() => setViewMode('shelf3d')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'shelf3d'
                  ? 'border-[#D4A853] text-[#F5F3EE]'
                  : 'border-transparent text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/20'
              }`}
            >
              <Box
                className={`w-3.5 h-3.5 shrink-0 ${
                  viewMode === 'shelf3d' ? 'text-[#D4A853]' : ''
                }`}
              />
              <span>3D-полка</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'grid'}
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'grid'
                  ? 'border-[#D4A853] text-[#F5F3EE]'
                  : 'border-transparent text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/20'
              }`}
            >
              <LayoutGrid
                className={`w-3.5 h-3.5 shrink-0 ${
                  viewMode === 'grid' ? 'text-[#D4A853]' : ''
                }`}
              />
              <span>Сетка</span>
            </button>
          </div>
        </div>
      </section>

      {selectedPlatform !== 'all' && PLATFORM_META_BY_NAME[selectedPlatform].performanceWarning && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#EF4444]/30 bg-[#1B1214]/85 px-4 py-3 text-xs text-[#E8E6E0]">
          <AlertTriangle className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            {PLATFORM_META_BY_NAME[selectedPlatform].performanceWarning}
          </p>
        </div>
      )}

      {/* Games Showcase (3D Cartridge Shelf or 2D Grid) */}
      {visibleGames.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#141419]/80 p-10 text-center space-y-3">
          <Gamepad2 className="w-8 h-8 text-[#D4A853]/70 mx-auto" aria-hidden="true" />
          <p className="font-display text-xl text-[#F5F3EE]">Игры не найдены</p>
          <p className="text-sm text-[#9A968E] max-w-md mx-auto">
            {multiplayerFilter !== 'all'
              ? 'По выбранному фильтру мультиплеера игр не нашлось. Попробуйте выбрать другую платформу или сбросить фильтр.'
              : selectedPlatform !== 'all' && !searchQuery.trim()
                ? `Для консоли ${selectedPlatform} пока нет записей в каталоге games.ts.`
                : 'По вашему запросу ничего не нашлось. Попробуйте изменить название или сбросить фильтр.'}
          </p>
          {(selectedPlatform !== 'all' || multiplayerFilter !== 'all' || searchQuery.trim()) && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedPlatform('all');
                  setMultiplayerFilter('all');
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
          launchPhase={launchState.phase}
          ejectingGame={isEjecting ? launchState.game : null}
          paused={isPlaying}
          isEmulatorReadyRef={isEmulatorReadyRef}
          isEmulatorErrorRef={isEmulatorErrorRef}
          onLaunchStart={handleStartLaunchAnimation}
          onLaunchGame={handleCompleteLaunch}
          onEjectComplete={handleEjectComplete}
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
                      {game.romSet && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[#D4D0C8]">{game.romSet}</span>
                        </>
                      )}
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

                    {((game.maxPlayers ?? 1) >= 2 ||
                      (game.netplaySupported === true && isNetplayCapableCore(game.core))) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {(game.maxPlayers ?? 1) >= 2 && (
                          <span
                            title="Локально за одним ПК / 2 геймпада"
                            className="inline-flex items-center gap-1 rounded-md border border-[#D4A853]/35 bg-[#D4A853]/10 px-2 py-0.5 text-[11px] font-medium text-[#E9CA86]"
                          >
                            <Users className="w-3 h-3 text-[#D4A853] shrink-0" aria-hidden="true" />
                            <span>
                              {(game.maxPlayers ?? 1) > 2
                                ? `До ${game.maxPlayers} игроков`
                                : '2 игрока'}
                            </span>
                          </span>
                        )}
                        {game.netplaySupported === true && isNetplayCapableCore(game.core) && (
                          <span
                            title="Онлайн-мультиплеер через EmulatorJS Netplay"
                            className="inline-flex items-center gap-1 rounded-md border border-[#34D399]/35 bg-[#34D399]/10 px-2 py-0.5 text-[11px] font-medium text-[#6EE7B7]"
                          >
                            <Globe className="w-3 h-3 text-[#34D399] shrink-0" aria-hidden="true" />
                            <span>Онлайн (Netplay)</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-[#68655F] truncate">
                      {meta.mediaLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCompleteLaunch(game)}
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
    </div>
  );
}
