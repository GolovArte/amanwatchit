import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Box,
  Check,
  Disc3,
  Gamepad2,
  Globe,
  LayoutGrid,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import {
  PLATFORM_META_BY_NAME,
  RETRO_PLATFORMS,
  filterRetroGames,
  isDiscCore,
  type RetroGameEntry,
  type RetroPlatform,
} from './emulatorConfig';
import { RETRO_GAMES } from './games';
import {
  getCachedCoverUrl,
  getCoverCacheKey,
  getCoverUrlCandidates,
  setCachedCoverUrl,
} from './coverArt';
import { RetroEmulatorPlayer } from './RetroEmulatorPlayer';
import { RetroGuestPlayer } from './RetroGuestPlayer';
import { ActiveRoomsPanel } from './ActiveRoomsPanel';
import { RetroControlsGuide } from './RetroControlsGuide';
import { RetroShowcaseMascots } from './RetroShowcaseMascots';
import {
  RetroCartridgeShelf3D,
  type RetroLaunchPhase,
} from './shelf3d/RetroCartridgeShelf3D';
import { unlockRetroLaunchAudio } from './shelf3d/launchAudio';
import { useConnectedGamepads } from './useConnectedGamepads';
import { useRetroRooms } from './useRetroRooms';
import { buildRoomInviteUrl, type RetroRoomDTO } from './webrtcConfig';

function GameCoverArtwork({ game }: { game: RetroGameEntry }) {
  const cacheKey = getCoverCacheKey(game);
  const cachedUrl = getCachedCoverUrl(game);
  const candidates = useMemo(() => {
    if (cachedUrl === null) return [];
    if (typeof cachedUrl === 'string') return [cachedUrl];
    return getCoverUrlCandidates(game);
  }, [cachedUrl, game]);

  const [attempt, setAttempt] = useState<{
    key: string;
    idx: number;
    loadedUrl: string | null;
  }>({
    key: cacheKey,
    idx: 0,
    loadedUrl: null,
  });

  const isSameGame = attempt.key === cacheKey;
  const effectiveIdx = isSameGame ? attempt.idx : 0;
  const loadedUrl = isSameGame ? attempt.loadedUrl : null;
  const meta = PLATFORM_META_BY_NAME[game.platform];

  // Lock onto loadedUrl / cachedUrl synchronously during render so candidates shrinking
  // to [cachedUrl] after candidate k >= 1 succeeds never causes a 1-frame fallback flash.
  const currentUrl =
    loadedUrl ?? (typeof cachedUrl === 'string' ? cachedUrl : candidates[effectiveIdx]);

  if (currentUrl) {
    return (
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0E0E13]">
        <img
          src={currentUrl}
          alt={`Обложка ${game.title}`}
          loading="lazy"
          crossOrigin="anonymous"
          referrerPolicy="no-referrer"
          onLoad={() => {
            setCachedCoverUrl(game, currentUrl);
            if (loadedUrl !== currentUrl) {
              setAttempt({ key: cacheKey, idx: 0, loadedUrl: currentUrl });
            }
          }}
          onError={() => {
            if (loadedUrl !== null) {
              // Ignore stale error if already switched or fallback needed
              setAttempt({ key: cacheKey, idx: effectiveIdx + 1, loadedUrl: null });
              return;
            }
            const nextIdx = effectiveIdx + 1;
            if (nextIdx >= candidates.length) {
              setCachedCoverUrl(game, null);
            }
            setAttempt({ key: cacheKey, idx: nextIdx, loadedUrl: null });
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
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedPlatform, setSelectedPlatform] = useState<RetroPlatform | 'all'>('all');
  const [multiplayerFilter, setMultiplayerFilter] = useState<'all' | 'coop' | 'netplay'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'shelf3d' | 'grid'>('shelf3d');
  const [launchState, setLaunchState] = useState<{
    phase: RetroLaunchPhase;
    game: RetroGameEntry | null;
  }>({ phase: 'shelf', game: null });
  const [externalLaunchRequest, setExternalLaunchRequest] = useState<{
    id: number;
    game: RetroGameEntry;
  } | null>(null);
  const externalLaunchSeqRef = useRef(0);

  // P2P WebRTC Rooms state (Host or Guest)
  const [hostRoomSnapshot, setHostRoomSnapshot] = useState<RetroRoomDTO | null>(null);
  const hostRoomSnapshotRef = useRef<RetroRoomDTO | null>(null);
  hostRoomSnapshotRef.current = hostRoomSnapshot;
  const hostRoomConfirmedRef = useRef(false);
  const [guestSession, setGuestSession] = useState<{
    room: RetroRoomDTO;
    slotIndex: number;
    game: RetroGameEntry;
  } | null>(null);
  const [joiningRoomId, setJoiningRoomId] = useState<string | null>(null);
  const [roomNotice, setRoomNotice] = useState<{
    tone: 'info' | 'error';
    text: string;
  } | null>(null);
  const roomNoticeTimerRef = useRef<number | null>(null);
  const handledUrlRoomRef = useRef<string | null>(null);

  const gamepads = useConnectedGamepads();
  const {
    rooms,
    connected: roomsConnected,
    sendSignal,
    subscribe: subscribeRoomSignal,
    createRoom: sendCreateRoom,
    joinRoom: sendJoinRoom,
    leaveRoom: sendLeaveRoom,
  } = useRetroRooms(Boolean(user));

  useEffect(() => {
    if (searchQuery === '') {
      setDebouncedSearchQuery('');
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const gamesQuery = useQuery({
    queryKey: ['retro-games'],
    queryFn: api.listRetroGames,
  });

  const catalogGames: readonly RetroGameEntry[] =
    gamesQuery.data ??
    (import.meta.env.DEV && !gamesQuery.isLoading && !gamesQuery.isError ? RETRO_GAMES : []);

  const matchesMultiplayerFilter = useCallback(
    (game: RetroGameEntry, filter: 'all' | 'coop' | 'netplay') => {
      if (filter === 'coop' || filter === 'netplay') {
        return (game.maxPlayers ?? 1) >= 2;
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
      if ((game.maxPlayers ?? 1) >= 2) {
        coop += 1;
        netplay += 1;
      }
    }
    return { coop, netplay };
  }, [catalogGames, selectedPlatform]);

  const visibleGames = useMemo(() => {
    const base = filterRetroGames(catalogGames, selectedPlatform, debouncedSearchQuery);
    if (multiplayerFilter === 'all') return base;
    return base.filter((game) => matchesMultiplayerFilter(game, multiplayerFilter));
  }, [
    catalogGames,
    debouncedSearchQuery,
    matchesMultiplayerFilter,
    multiplayerFilter,
    selectedPlatform,
  ]);

  const isEmulatorReadyRef = useRef(false);
  const isEmulatorErrorRef = useRef(false);

  const handleEmulatorReady = useCallback(() => {
    isEmulatorReadyRef.current = true;
  }, []);

  const handleEmulatorError = useCallback(() => {
    isEmulatorErrorRef.current = true;
  }, []);

  const showRoomNotice = useCallback((tone: 'info' | 'error', text: string) => {
    setRoomNotice({ tone, text });
    if (roomNoticeTimerRef.current !== null) {
      window.clearTimeout(roomNoticeTimerRef.current);
    }
    roomNoticeTimerRef.current = window.setTimeout(() => {
      roomNoticeTimerRef.current = null;
      setRoomNotice(null);
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (roomNoticeTimerRef.current !== null) {
        window.clearTimeout(roomNoticeTimerRef.current);
      }
    };
  }, []);

  const clearRoomQueryParam = useCallback(() => {
    if (!searchParams.get('room')) return;
    const next = new URLSearchParams(searchParams);
    next.delete('room');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // Keep host & guest room snapshots synced with live WebSocket rooms list
  const activeHostRoom = useMemo(() => {
    if (!hostRoomSnapshot) return null;
    return rooms.find((r) => r.roomId === hostRoomSnapshot.roomId) ?? hostRoomSnapshot;
  }, [hostRoomSnapshot, rooms]);

  const activeGuestRoom = useMemo(() => {
    if (!guestSession) return null;
    return rooms.find((r) => r.roomId === guestSession.room.roomId) ?? guestSession.room;
  }, [guestSession, rooms]);

  const triggerGameLaunchWith3D = useCallback(
    (game: RetroGameEntry) => {
      isEmulatorReadyRef.current = false;
      isEmulatorErrorRef.current = false;
      if (viewMode === 'shelf3d' && catalogGames.some((g) => g.id === game.id)) {
        // Ensure filters don't hide the cartridge so the 3D shelf can pull and insert it
        if (!visibleGames.some((g) => g.id === game.id)) {
          setSelectedPlatform('all');
          setMultiplayerFilter('all');
          setSearchQuery('');
          setDebouncedSearchQuery('');
        }
        externalLaunchSeqRef.current += 1;
        setExternalLaunchRequest({ id: externalLaunchSeqRef.current, game });
        return;
      }
      setLaunchState({ phase: 'playing', game });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [catalogGames, viewMode, visibleGames]
  );

  // Resolve a catalog game entry from an active room DTO
  const resolveGameForRoom = useCallback(
    (room: RetroRoomDTO): RetroGameEntry => {
      const byId = catalogGames.find((g) => g.id === room.gameId);
      if (byId) return byId;
      const byTitle = catalogGames.find(
        (g) => g.title.toLowerCase() === room.gameTitle.toLowerCase()
      );
      if (byTitle) return byTitle;
      const fallbackPlatform = (
        Object.prototype.hasOwnProperty.call(PLATFORM_META_BY_NAME, room.platform)
          ? room.platform
          : 'NES'
      ) as RetroPlatform;
      return {
        id: room.gameId,
        gameId: 1,
        title: room.gameTitle,
        platform: fallbackPlatform,
        core: PLATFORM_META_BY_NAME[fallbackPlatform].core,
        romPath: '/roms/stream.zip',
        maxPlayers: room.maxPlayers,
        netplaySupported: true,
      };
    },
    [catalogGames]
  );

  // Listen to WebSocket room lifecycle responses (room-created, room-joined, rooms-updated, room-error)
  useEffect(() => {
    return subscribeRoomSignal((msg) => {
      if (msg.type === 'room-created') {
        hostRoomConfirmedRef.current = false;
        hostRoomSnapshotRef.current = msg.room;
        setHostRoomSnapshot(msg.room);
        const inviteUrl = buildRoomInviteUrl(msg.room.roomId);
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          void navigator.clipboard.writeText(inviteUrl).catch(() => {});
        }
        showRoomNotice(
          'info',
          `Комната создана (${msg.room.occupiedCount}/${msg.room.maxPlayers}). Ссылка-приглашение скопирована!`
        );
        return;
      }

      if (msg.type === 'rooms-updated') {
        const currentHostRoom = hostRoomSnapshotRef.current;
        if (currentHostRoom) {
          const liveRoom = msg.rooms.find((r) => r.roomId === currentHostRoom.roomId);
          if (liveRoom) {
            hostRoomConfirmedRef.current = true;
          } else if (hostRoomConfirmedRef.current) {
            hostRoomConfirmedRef.current = false;
            hostRoomSnapshotRef.current = null;
            setHostRoomSnapshot(null);
            showRoomNotice(
              'error',
              'Комната была закрыта после обрыва соединения с сервером. При необходимости создайте её заново.'
            );
          }
        }
        return;
      }

      if (msg.type === 'room-joined') {
        setJoiningRoomId(null);
        const matchedGame = resolveGameForRoom(msg.room);
        hostRoomConfirmedRef.current = false;
        hostRoomSnapshotRef.current = null;
        setHostRoomSnapshot(null);
        setGuestSession({
          room: msg.room,
          slotIndex: msg.slotIndex,
          game: matchedGame,
        });
        triggerGameLaunchWith3D(matchedGame);
        return;
      }

      if (msg.type === 'room-error') {
        setJoiningRoomId(null);
        showRoomNotice('error', msg.message);
      }
    });
  }, [resolveGameForRoom, showRoomNotice, subscribeRoomSignal, triggerGameLaunchWith3D]);

  const handleCreateRoomForGame = useCallback(
    (game: RetroGameEntry) => {
      const maxPlayers = Math.min(4, Math.max(2, game.maxPlayers ?? 1));
      if ((game.maxPlayers ?? 1) < 2) return;
      unlockRetroLaunchAudio();
      setGuestSession(null);
      const sent = sendCreateRoom({
        gameId: game.id,
        gameTitle: game.title,
        platform: game.platform,
        maxPlayers,
      });
      if (!sent) {
        showRoomNotice('error', 'Нет соединения с сервером комнат. Повторите через секунду.');
        return;
      }
      // If we are not already playing this game, launch it with the 3D animation
      if (launchState.game?.id !== game.id || launchState.phase === 'shelf') {
        triggerGameLaunchWith3D(game);
      }
    },
    [
      launchState.game?.id,
      launchState.phase,
      sendCreateRoom,
      showRoomNotice,
      triggerGameLaunchWith3D,
    ]
  );

  const handleCloseHostRoom = useCallback(() => {
    if (!hostRoomSnapshot) return;
    hostRoomConfirmedRef.current = false;
    hostRoomSnapshotRef.current = null;
    sendLeaveRoom(hostRoomSnapshot.roomId);
    setHostRoomSnapshot(null);
    showRoomNotice('info', 'Комната закрыта. Игра продолжается в обычном режиме.');
  }, [hostRoomSnapshot, sendLeaveRoom, showRoomNotice]);

  const handleJoinRoom = useCallback(
    (room: RetroRoomDTO) => {
      unlockRetroLaunchAudio();
      if (hostRoomSnapshot) {
        hostRoomConfirmedRef.current = false;
        hostRoomSnapshotRef.current = null;
        sendLeaveRoom(hostRoomSnapshot.roomId);
        setHostRoomSnapshot(null);
      }
      setJoiningRoomId(room.roomId);
      const sent = sendJoinRoom(room.roomId);
      if (!sent) {
        setJoiningRoomId(null);
        showRoomNotice('error', 'Нет соединения с сервером комнат. Попробуйте ещё раз.');
      }
    },
    [hostRoomSnapshot, sendJoinRoom, sendLeaveRoom, showRoomNotice]
  );

  // Auto-join when opening an invite link `/?room=<roomId>`
  const inviteRoomId = searchParams.get('room')?.trim() ?? '';
  useEffect(() => {
    if (!inviteRoomId || !roomsConnected || gamesQuery.isLoading) return;
    if (handledUrlRoomRef.current === inviteRoomId) return;
    if (guestSession?.room.roomId === inviteRoomId || hostRoomSnapshot?.roomId === inviteRoomId) {
      handledUrlRoomRef.current = inviteRoomId;
      return;
    }
    handledUrlRoomRef.current = inviteRoomId;
    setJoiningRoomId(inviteRoomId);
    sendJoinRoom(inviteRoomId);
  }, [
    inviteRoomId,
    roomsConnected,
    gamesQuery.isLoading,
    guestSession?.room.roomId,
    hostRoomSnapshot?.roomId,
    sendJoinRoom,
  ]);

  // React state transition #1: start 3D console insertion animation AND mount hidden player in parallel
  const handleStartLaunchAnimation = useCallback((game: RetroGameEntry) => {
    isEmulatorReadyRef.current = false;
    isEmulatorErrorRef.current = false;
    setLaunchState({ phase: 'inserting', game });
  }, []);

  // React state transition #2: reveal live EmulatorJS / Guest player (also used directly in 2D grid mode)
  const handleCompleteLaunch = useCallback((game: RetroGameEntry) => {
    setLaunchState({ phase: 'playing', game });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Exit React transition #1: leave active room, immediately unmount player, and play reverse 3D eject
  const handleExitPlayer = useCallback(() => {
    unlockRetroLaunchAudio();
    isEmulatorReadyRef.current = false;
    isEmulatorErrorRef.current = false;
    if (hostRoomSnapshot) {
      hostRoomConfirmedRef.current = false;
      hostRoomSnapshotRef.current = null;
      sendLeaveRoom(hostRoomSnapshot.roomId);
      setHostRoomSnapshot(null);
    }
    if (guestSession) {
      sendLeaveRoom(guestSession.room.roomId);
      setGuestSession(null);
      clearRoomQueryParam();
    }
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
  }, [
    clearRoomQueryParam,
    guestSession,
    hostRoomSnapshot,
    sendLeaveRoom,
    viewMode,
    visibleGames,
  ]);

  // Exit React transition #2: return to interactive shelf mode after eject animation finishes or is skipped
  const handleEjectComplete = useCallback(() => {
    setLaunchState({ phase: 'shelf', game: null });
  }, []);

  const isInserting = launchState.phase === 'inserting' && launchState.game !== null;
  const isPlaying = launchState.phase === 'playing' && launchState.game !== null;
  const isEjecting = launchState.phase === 'ejecting' && launchState.game !== null;
  const isTransitionLocked = isInserting || isEjecting;
  const shouldMountPlayer = (isInserting || isPlaying) && launchState.game !== null;

  // Safety guard: never leave launchState stuck in inserting/ejecting if 3D shelf unmounts to grid view
  useEffect(() => {
    if (viewMode !== 'grid') return;
    setLaunchState((prev) => {
      if (prev.phase === 'inserting' && prev.game) {
        return { phase: 'playing', game: prev.game };
      }
      if (prev.phase === 'ejecting') {
        return { phase: 'shelf', game: null };
      }
      return prev;
    });
  }, [viewMode]);

  // Browser Back protection: pressing Back during active game returns to shelf instead of leaving /retro
  const historyGuardActiveRef = useRef(false);
  const handleExitPlayerRef = useRef(handleExitPlayer);
  useEffect(() => {
    handleExitPlayerRef.current = handleExitPlayer;
  }, [handleExitPlayer]);

  useEffect(() => {
    if (shouldMountPlayer) {
      if (!historyGuardActiveRef.current) {
        try {
          window.history.pushState({ retroPlaying: true }, '');
          historyGuardActiveRef.current = true;
        } catch {
          // Ignore restricted history APIs
        }
      }

      const onPopState = () => {
        if (!historyGuardActiveRef.current) return;
        historyGuardActiveRef.current = false;
        handleExitPlayerRef.current();
      };
      window.addEventListener('popstate', onPopState);
      return () => {
        window.removeEventListener('popstate', onPopState);
      };
    }

    if (historyGuardActiveRef.current) {
      historyGuardActiveRef.current = false;
      try {
        const st = window.history.state as { retroPlaying?: boolean } | null;
        if (st && st.retroPlaying) {
          window.history.back();
        }
      } catch {
        // Ignore history navigation errors
      }
    }
    return undefined;
  }, [shouldMountPlayer]);

  // Confirm accidental tab close/reload while actively playing
  useEffect(() => {
    if (!isPlaying) return undefined;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isPlaying]);

  // Pause parent-page CSS animations, snow/particle canvas loops, and ambient layers during active gameplay
  useEffect(() => {
    const root = document.documentElement;
    if (isPlaying) {
      root.setAttribute('data-retro-playing', 'true');
      window.dispatchEvent(
        new CustomEvent('retro-emulator:playing-change', { detail: { playing: true } })
      );
    } else {
      root.removeAttribute('data-retro-playing');
      window.dispatchEvent(
        new CustomEvent('retro-emulator:playing-change', { detail: { playing: false } })
      );
    }
    return () => {
      root.removeAttribute('data-retro-playing');
      window.dispatchEvent(
        new CustomEvent('retro-emulator:playing-change', { detail: { playing: false } })
      );
    };
  }, [isPlaying]);

  return (
    <div className="relative">
      {/* Live Game Window Layer (Host/Solo EmulatorJS OR Guest WebRTC Stream):
          mounts on 'inserting' & 'playing' in parallel with the 3D insertion animation,
          and unmounts IMMEDIATELY on 'ejecting' before playing the reverse 3D eject animation. */}
      {shouldMountPlayer && launchState.game && (
        <div
          aria-hidden={isInserting}
          className={
            isInserting
              ? 'absolute inset-x-0 top-0 z-10 opacity-0 pointer-events-none select-none'
              : 'relative z-20 space-y-6 opacity-100 pointer-events-auto transition-opacity duration-200'
          }
        >
          {guestSession && activeGuestRoom ? (
            <RetroGuestPlayer
              key={`guest-${activeGuestRoom.roomId}-${guestSession.slotIndex}`}
              game={guestSession.game}
              room={activeGuestRoom}
              slotIndex={guestSession.slotIndex}
              sendSignal={sendSignal}
              subscribeSignal={subscribeRoomSignal}
              hiddenDuringIntro={isInserting}
              onStreamReady={handleEmulatorReady}
              onStreamError={handleEmulatorError}
              onClose={handleExitPlayer}
            />
          ) : (
            <RetroEmulatorPlayer
              key={launchState.game.id}
              game={launchState.game}
              gamepads={gamepads}
              hiddenBehindIntro={isInserting}
              backLabel={viewMode === 'shelf3d' ? 'Назад к полке' : 'Назад к списку'}
              hostRoom={
                activeHostRoom && activeHostRoom.gameId === launchState.game.id
                  ? activeHostRoom
                  : null
              }
              onCreateHostRoom={
                (launchState.game.maxPlayers ?? 1) >= 2
                  ? () => handleCreateRoomForGame(launchState.game!)
                  : undefined
              }
              onCloseHostRoom={handleCloseHostRoom}
              sendRoomSignal={sendSignal}
              subscribeRoomSignal={subscribeRoomSignal}
              onEmulatorReady={handleEmulatorReady}
              onEmulatorError={handleEmulatorError}
              onBack={handleExitPlayer}
            />
          )}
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
            paused={isPlaying}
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
            {user?.role === 'admin' && (
              <Link
                to="/admin?tab=retro"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4A853]/45 bg-[#D4A853]/12 text-xs font-medium text-[#F5F3EE] hover:bg-[#D4A853]/20 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 text-[#D4A853]" />
                <span>Добавить ROM</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Non-blocking room status toast */}
      {roomNotice && (
        <div
          role="status"
          aria-live="polite"
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${
            roomNotice.tone === 'error'
              ? 'border-rose-500/40 bg-rose-950/35 text-rose-200'
              : 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {roomNotice.tone === 'error' ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-300" />
            ) : (
              <Check className="h-4 w-4 shrink-0 text-emerald-300" />
            )}
            <span>{roomNotice.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setRoomNotice(null)}
            className="rounded p-1 hover:bg-white/10 cursor-pointer"
            aria-label="Скрыть уведомление"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Live Active P2P Multiplayer Rooms */}
      <ActiveRoomsPanel
        rooms={rooms}
        connected={roomsConnected}
        currentHostRoomId={activeHostRoom?.roomId ?? null}
        joiningRoomId={joiningRoomId}
        onJoinRoom={handleJoinRoom}
      />

      {/* Platform & Multiplayer Tabs + Search & View Mode Tabs */}
      <section
        aria-label="Фильтры каталога"
        aria-disabled={isTransitionLocked}
        className={`space-y-3.5 transition-opacity ${
          isTransitionLocked ? 'pointer-events-none opacity-60' : ''
        }`}
      >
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
              disabled={isTransitionLocked}
              aria-selected={selectedPlatform === 'all'}
              onClick={() => setSelectedPlatform('all')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed ${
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
                  disabled={isTransitionLocked}
                  aria-selected={isActive}
                  onClick={() => setSelectedPlatform(meta.platform)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed ${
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
              disabled={isTransitionLocked}
              aria-pressed={multiplayerFilter === 'coop'}
              onClick={() =>
                setMultiplayerFilter((prev) => (prev === 'coop' ? 'all' : 'coop'))
              }
              title="Игры для 2 и более игроков (локально или по сети)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed ${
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
              disabled={isTransitionLocked}
              aria-pressed={multiplayerFilter === 'netplay'}
              onClick={() =>
                setMultiplayerFilter((prev) => (prev === 'netplay' ? 'all' : 'netplay'))
              }
              title="Игры с поддержкой онлайн-комнат (P2P WebRTC)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed ${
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
              <span>Онлайн (P2P)</span>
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
              disabled={isTransitionLocked}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по названию..."
              aria-label="Поиск игры по названию"
              className="w-full h-10 pl-9 pr-9 rounded-xl bg-[#141419] border border-white/10 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none transition-colors disabled:cursor-not-allowed"
            />
            {searchQuery && (
              <button
                type="button"
                disabled={isTransitionLocked}
                onClick={() => setSearchQuery('')}
                aria-label="Очистить поиск"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer disabled:cursor-not-allowed"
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
              disabled={isTransitionLocked}
              aria-selected={viewMode === 'shelf3d'}
              onClick={() => setViewMode('shelf3d')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed ${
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
              disabled={isTransitionLocked}
              aria-selected={viewMode === 'grid'}
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed ${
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
      {gamesQuery.isLoading && !gamesQuery.data ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-white/[0.08] bg-[#141419]/80 p-12 text-center space-y-3"
        >
          <div className="w-8 h-8 rounded-full border-2 border-[#D4A853]/25 border-t-[#D4A853] animate-spin mx-auto" />
          <p className="font-display text-lg text-[#F5F3EE]">Загружаем каталог ретро-игр…</p>
          <p className="text-sm text-[#9A968E]">Проверяем доступные картриджи и образы на сервере.</p>
        </div>
      ) : gamesQuery.isError && !gamesQuery.data ? (
        <div
          role="alert"
          className="rounded-2xl border border-[#EF4444]/35 bg-[#1A1113]/90 p-10 text-center space-y-3"
        >
          <AlertTriangle className="w-8 h-8 text-[#F87171] mx-auto" aria-hidden="true" />
          <p className="font-display text-xl text-[#F5F3EE]">Не удалось загрузить каталог игр</p>
          <p className="text-sm text-[#D4D0C8] max-w-md mx-auto">
            {gamesQuery.error instanceof Error
              ? gamesQuery.error.message
              : 'Сервер временно не ответил. Проверьте подключение и попробуйте снова.'}
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => void gamesQuery.refetch()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#D4A853] text-xs font-semibold text-[#0B0B0E] hover:bg-[#E5BC6B] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Повторить</span>
            </button>
          </div>
        </div>
      ) : viewMode === 'shelf3d' ? (
        <div className="relative">
          <RetroCartridgeShelf3D
            games={visibleGames}
            launchPhase={launchState.phase}
            ejectingGame={isEjecting ? launchState.game : null}
            paused={isPlaying || visibleGames.length === 0}
            isEmulatorReadyRef={isEmulatorReadyRef}
            isEmulatorErrorRef={isEmulatorErrorRef}
            externalLaunchRequest={externalLaunchRequest}
            onLaunchStart={handleStartLaunchAnimation}
            onLaunchGame={handleCompleteLaunch}
            onCreateRoom={handleCreateRoomForGame}
            onEjectComplete={handleEjectComplete}
          />
          {visibleGames.length === 0 && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#141419]/96 p-10 text-center space-y-3">
              <Gamepad2 className="w-8 h-8 text-[#D4A853]/70 mx-auto" aria-hidden="true" />
              <p className="font-display text-xl text-[#F5F3EE]">Игры не найдены</p>
              <p className="text-sm text-[#9A968E] max-w-md mx-auto">
                {multiplayerFilter !== 'all'
                  ? 'По выбранному фильтру мультиплеера игр не нашлось. Попробуйте выбрать другую платформу или сбросить фильтр.'
                  : selectedPlatform !== 'all' && !searchQuery.trim()
                    ? `Для консоли ${selectedPlatform} пока нет доступных игр в каталоге.`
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
          )}
        </div>
      ) : visibleGames.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#141419]/80 p-10 text-center space-y-3">
          <Gamepad2 className="w-8 h-8 text-[#D4A853]/70 mx-auto" aria-hidden="true" />
          <p className="font-display text-xl text-[#F5F3EE]">Игры не найдены</p>
          <p className="text-sm text-[#9A968E] max-w-md mx-auto">
            {multiplayerFilter !== 'all'
              ? 'По выбранному фильтру мультиплеера игр не нашлось. Попробуйте выбрать другую платформу или сбросить фильтр.'
              : selectedPlatform !== 'all' && !searchQuery.trim()
                ? `Для консоли ${selectedPlatform} пока нет доступных игр в каталоге.`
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

                    {(game.maxPlayers ?? 1) >= 2 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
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
                        <span
                          title="Совместная игра по сети через P2P WebRTC-комнату"
                          className="inline-flex items-center gap-1 rounded-md border border-[#34D399]/35 bg-[#34D399]/10 px-2 py-0.5 text-[11px] font-medium text-[#6EE7B7]"
                        >
                          <Globe className="w-3 h-3 text-[#34D399] shrink-0" aria-hidden="true" />
                          <span>Онлайн (P2P)</span>
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-[#68655F] truncate">
                      {meta.mediaLabel}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {(game.maxPlayers ?? 1) >= 2 && (
                        <button
                          type="button"
                          onClick={() => handleCreateRoomForGame(game)}
                          title="Создать P2P-комнату и пригласить друзей"
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 text-xs font-semibold hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Radio className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                          <span>Создать комнату</span>
                        </button>
                      )}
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
