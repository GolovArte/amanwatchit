import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FastForward,
  Globe,
  Play,
  Radio,
  RotateCcw,
  Users,
} from 'lucide-react';
import {
  PLATFORM_META_BY_NAME,
  RETRO_PLATFORMS,
  isNetplayCapableCore,
  type EmulatorCore,
  type RetroGameEntry,
  type RetroPlatform,
  type RetroPlatformMeta,
} from '../emulatorConfig';
import {
  createCartridgeModel,
  createCartridgeResourcePool,
  type CartridgeRig,
} from './cartridgeModels';
import {
  createConsoleModelAsync,
  prefetchConsoleModel,
  type ConsoleRig,
} from './consoleModels';
import {
  disposeSharedDracoLoader,
  getCachedCartridgeGlbTemplate,
  isGlbCartridgeCore,
  loadCartridgeGlbTemplate,
  type GlbCartridgeCore,
} from './dracoGltfLoader';
import {
  playConsoleEjectSound,
  playConsoleInsertSound,
  playCrtPowerOffSound,
  playCrtPowerOnSound,
  unlockRetroLaunchAudio,
} from './launchAudio';
import {
  createPlatformPlaquePool,
  mapCoreToPlaqueKey,
  type PlaquePlatformKey,
} from './platformPlaques';
import {
  createBackdropVignetteTexture,
  createCoverTextureQueue,
  createDarkSatinShelfTexture,
  getMediaVisualKey,
  loadShelfBackdropTextureAsync,
  type MediaVisualKey,
} from './textures';

export type RetroLaunchPhase = 'shelf' | 'inserting' | 'playing' | 'ejecting';

interface RetroCartridgeShelf3DProps {
  games: readonly RetroGameEntry[];
  launchPhase?: RetroLaunchPhase;
  ejectingGame?: RetroGameEntry | null;
  paused?: boolean;
  isEmulatorReadyRef?: React.MutableRefObject<boolean>;
  isEmulatorErrorRef?: React.MutableRefObject<boolean>;
  externalLaunchRequest?: { id: number; game: RetroGameEntry } | null;
  onLaunchStart?: (game: RetroGameEntry) => void;
  onLaunchGame: (game: RetroGameEntry) => void;
  onCreateRoom?: (game: RetroGameEntry) => void;
  onEjectComplete?: () => void;
}

interface TierRuntime {
  core: EmulatorCore;
  platform: RetroPlatform;
  visualKey: MediaVisualKey;
  tierY: number;
  group: THREE.Group;
  gamesGroup: THREE.Group;
  rowWidth: number;
  scrollX: number;
  targetScrollX: number;
  maxScrollX: number;
  slots: SlotMeta[];
  backdropMat: THREE.MeshStandardMaterial;
  backdropMesh: THREE.Mesh;
  backdropW: number;
  backdropH: number;
  backdropLoaded: boolean;
  glbLoaded: boolean;
  coversQueued: boolean;
  visible: boolean;
}

interface SlotMeta {
  rig: CartridgeRig;
  game: RetroGameEntry;
  tier: TierRuntime;
  baseX: number;
  baseY: number;
  baseZ: number;
  shelfScale: number;
  inspectScale: number;
  coverLoaded: boolean;
}

interface PlatformTierGroup {
  meta: RetroPlatformMeta;
  games: RetroGameEntry[];
}

const TIER_STEP = 2.68;
const TIER_PLANK_THICKNESS = 0.18;
const FIXED_SHELF_WIDTH = 9.6;
// Inner clipping half-width sits 0.01 units inside the fixed walnut side walls (±4.80)
const SHELF_INNER_CLIP_HALF_W = FIXED_SHELF_WIDTH * 0.5 - 0.01;

// Harmonized lighting intensities across idle shelf, inspect focus, and console launch/eject
// (eliminates harsh ~2.6x brightness jumps between transitions)
const SHELF_KEY_LIGHT_IDLE = 0.9;
const SHELF_KEY_LIGHT_DIMMED = 0.52;
const SHELF_HEMI_LIGHT_IDLE = 0.25;
const SHELF_HEMI_LIGHT_DIMMED = 0.15;
const SHELF_INSPECT_LIGHT_MAX = 0.85;
const CONSOLE_KEY_LIGHT = 1.12;
const CONSOLE_HEMI_LIGHT = 0.28;
const CONSOLE_INSPECT_LIGHT = 1.05;

// Adaptive 4-phase launch timeline constants (read exclusively inside RAF)
const PHASE1_END_SEC = 0.6;
const PHASE2_END_SEC = 1.5;
const PHASE3_MIN_WAIT_SEC = 0.8;
const PHASE3_MAX_WAIT_SEC = 8.0;
const PHASE4_DURATION_SEC = 0.48;

// Reverse 3-phase eject timeline constants (total 1.5 s, read exclusively inside RAF)
const EJECT_PHASE1_END_SEC = 0.35;
const EJECT_PHASE2_END_SEC = 1.0;
const EJECT_DURATION_SEC = 1.5;

// Базовый витринный угол покоя на полке («ёлочкой»): 65° к плоскости полки вместо строгого бокового 90°.
// При rotation.y = 0° корешок (+Z) смотрит прямо в камеру, а при -90° в камеру смотрит обложка (+X).
const SHELF_REST_ROTATION_Y = -THREE.MathUtils.degToRad(90 - 65);
// Дополнительный доворот в сторону камеры при наведении мыши (12° → суммарно 53° к полке).
const SHELF_HOVER_ROTATION_OFFSET_Y = -THREE.MathUtils.degToRad(12);
// Лёгкое увеличение картриджей Game Boy на полке для читаемости обложек (без влияния на размер в консоли).
const getShelfScale = (core: EmulatorCore): number => (core === 'gb' ? 1.3 : 1);

// Pre-allocated math helpers at module scope to keep RAF GC-free
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2(99, 99);
const _pickNdc = new THREE.Vector2();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _qShelfRest = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(0, 1, 0),
  SHELF_REST_ROTATION_Y
);

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const k = 1 - t;
  return 1 - k * k * k;
}

function easeInCubic(t: number): number {
  return t * t * t;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutQuad(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

function easeInOutQuart(t: number): number {
  return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return /SwiftShader|llvmpipe|Software|Mesa|Microsoft Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

function groupGamesByPlatform(games: readonly RetroGameEntry[]): PlatformTierGroup[] {
  const byPlatform = new Map<string, RetroGameEntry[]>();
  for (const game of games) {
    const list = byPlatform.get(game.platform);
    if (list) {
      list.push(game);
    } else {
      byPlatform.set(game.platform, [game]);
    }
  }

  const tiers: PlatformTierGroup[] = [];
  for (const meta of RETRO_PLATFORMS) {
    const list = byPlatform.get(meta.platform);
    if (list && list.length > 0) {
      tiers.push({ meta, games: list });
    }
  }
  return tiers;
}

/**
 * Pure helper that finds which shelf tier owns a given bookcase-local Y coordinate.
 * Adjacent tier bands tile seamlessly at each plank's underside (`tierY - plankThickness`)
 * and return `null` when the pointer is outside all shelf bands.
 */
export function pickTierBandByLocalY<T extends { tierY: number }>(
  tiers: readonly T[],
  localY: number,
  tierStep = TIER_STEP,
  plankThickness = TIER_PLANK_THICKNESS
): T | null {
  for (let i = 0; i < tiers.length; i += 1) {
    const tier = tiers[i];
    const bandBottom = tier.tierY - plankThickness;
    const bandTop = tier.tierY + tierStep - plankThickness;
    if (localY >= bandBottom && localY <= bandTop) {
      return tier;
    }
  }
  return null;
}

export function RetroCartridgeShelf3D({
  games,
  launchPhase = 'shelf',
  ejectingGame = null,
  paused = false,
  isEmulatorReadyRef,
  isEmulatorErrorRef,
  externalLaunchRequest = null,
  onLaunchStart,
  onLaunchGame,
  onCreateRoom,
  onEjectComplete,
}: RetroCartridgeShelf3DProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [webglRestartNonce, setWebglRestartNonce] = useState(0);
  const [canScrollX, setCanScrollX] = useState(false);
  const [canScrollY, setCanScrollY] = useState(false);
  const [isLoadingConsole, setIsLoadingConsole] = useState(false);

  const isInserting = launchPhase === 'inserting';
  const isEjecting = launchPhase === 'ejecting';
  const isAnimatingTransition = isInserting || isEjecting;

  // Refs read exclusively inside RAF (never trigger React re-renders on frame/pointermove)
  const fallbackReadyRef = useRef<boolean>(true);
  const fallbackErrorRef = useRef<boolean>(false);
  const externalReadyRefHolder = useRef<React.MutableRefObject<boolean>>(
    isEmulatorReadyRef ?? fallbackReadyRef
  );
  const externalErrorRefHolder = useRef<React.MutableRefObject<boolean>>(
    isEmulatorErrorRef ?? fallbackErrorRef
  );
  externalReadyRefHolder.current = isEmulatorReadyRef ?? fallbackReadyRef;
  externalErrorRefHolder.current = isEmulatorErrorRef ?? fallbackErrorRef;

  const selectedIdRef = useRef<string | null>(null);
  const hoveredIdRef = useRef<string | null>(null);
  const hoveredTierPlatformRef = useRef<RetroPlatform | null>(null);
  const pausedRef = useRef<boolean>(paused);
  const isInsertingRef = useRef<boolean>(isInserting);
  const isEjectingRef = useRef<boolean>(isEjecting);
  const onLaunchGameRef = useRef(onLaunchGame);
  const onEjectCompleteRef = useRef(onEjectComplete);
  const pointerActiveRef = useRef<boolean>(false);
  const raycastDirtyRef = useRef<boolean>(false);

  const canScrollXRef = useRef<boolean>(false);
  const tierArrowRefs = useRef<
    Map<RetroPlatform, { left: HTMLButtonElement | null; right: HTMLButtonElement | null }>
  >(new Map());

  const scrollYRef = useRef<number>(0);
  const targetScrollYRef = useRef<number>(0);
  const minScrollYRef = useRef<number>(0);
  const maxScrollYRef = useRef<number>(0);
  const canScrollYRef = useRef<boolean>(false);

  const dimFactorRef = useRef<number>(0);
  const viewportWidthRef = useRef<number>(1024);
  const viewportHeightRef = useRef<number>(640);

  // Imperative DOM refs for the right-hand hover preview card & CRT power-on effect (zero setState in RAF)
  const gamesListRef = useRef<readonly RetroGameEntry[]>(games);
  gamesListRef.current = games;
  const gamesByIdRef = useRef<Map<string, RetroGameEntry>>(new Map());
  const hoverCardRef = useRef<HTMLDivElement | null>(null);
  const hoverPlatformRef = useRef<HTMLSpanElement | null>(null);
  const hoverMetaRef = useRef<HTMLSpanElement | null>(null);
  const hoverTitleRef = useRef<HTMLHeadingElement | null>(null);
  const hoverDescRef = useRef<HTMLParagraphElement | null>(null);
  const crtOverlayRef = useRef<HTMLDivElement | null>(null);
  const crtBeamRef = useRef<HTMLDivElement | null>(null);
  const crtScanlinesRef = useRef<HTMLDivElement | null>(null);

  const resetCrtOverlayDom = useCallback(() => {
    if (sectionRef.current) {
      sectionRef.current.style.opacity = '1';
    }
    if (mountRef.current) {
      mountRef.current.style.opacity = '1';
    }
    if (crtOverlayRef.current) {
      crtOverlayRef.current.style.opacity = '0';
      crtOverlayRef.current.style.backgroundColor = 'rgba(7, 8, 12, 0)';
    }
    if (crtBeamRef.current) {
      crtBeamRef.current.style.opacity = '0';
      crtBeamRef.current.style.transform = 'scale(0.02, 0.012)';
    }
    if (crtScanlinesRef.current) {
      crtScanlinesRef.current.style.opacity = '0';
    }
  }, []);

  const syncHoverCardDom = useCallback((gameId: string | null) => {
    const card = hoverCardRef.current;
    if (!card) return;
    if (!gameId || selectedIdRef.current) {
      card.style.opacity = '0';
      card.style.transform = 'translateY(6px)';
      return;
    }
    const game = gamesByIdRef.current.get(gameId);
    if (!game) {
      card.style.opacity = '0';
      card.style.transform = 'translateY(6px)';
      return;
    }
    const meta = PLATFORM_META_BY_NAME[game.platform];
    if (hoverPlatformRef.current) {
      hoverPlatformRef.current.textContent = game.platform;
      hoverPlatformRef.current.style.color = meta.accentHex;
    }
    if (hoverMetaRef.current) {
      const parts: string[] = [];
      if (typeof game.year === 'number') parts.push(String(game.year));
      if (typeof game.sizeMB === 'number') parts.push(`${game.sizeMB} МБ`);
      hoverMetaRef.current.textContent = parts.length > 0 ? `· ${parts.join(' · ')}` : '';
    }
    if (hoverTitleRef.current) {
      hoverTitleRef.current.textContent = game.title;
    }
    if (hoverDescRef.current) {
      hoverDescRef.current.textContent = game.description ?? '';
      hoverDescRef.current.style.display = game.description ? 'block' : 'none';
    }
    card.style.opacity = '1';
    card.style.transform = 'translateY(0px)';
  }, []);

  const sceneApiRef = useRef<{
    rebuildBookcase: (list: readonly RetroGameEntry[]) => void;
    nudgeTierScrollX: (platform: RetroPlatform, delta: number) => void;
    nudgeActiveTierScrollX: (delta: number) => void;
    nudgeScrollY: (delta: number) => void;
    syncTierArrows: () => void;
    focusGameX: (gameId: string) => void;
    preloadConsole: (key: MediaVisualKey) => void;
    startLaunch: (game: RetroGameEntry) => boolean;
    skipLaunch: () => void;
    startEject: (game: RetroGameEntry) => boolean;
    skipEject: () => void;
    wakeLoop: () => void;
    pauseLoop: () => void;
    resumeLoopIfNeeded: () => void;
  } | null>(null);

  const selectedGame = useMemo(
    () => (selectedGameId ? games.find((g) => g.id === selectedGameId) ?? null : null),
    [games, selectedGameId]
  );

  const selectedShelfGames = useMemo(
    () => (selectedGame ? games.filter((g) => g.platform === selectedGame.platform) : []),
    [games, selectedGame]
  );

  const selectedShelfIndex = useMemo(() => {
    if (!selectedGame) return -1;
    return selectedShelfGames.findIndex((g) => g.id === selectedGame.id);
  }, [selectedGame, selectedShelfGames]);

  const selectedShelfGamesRef = useRef<readonly RetroGameEntry[]>([]);
  useEffect(() => {
    selectedShelfGamesRef.current = selectedShelfGames;
  }, [selectedShelfGames]);

  const platformTiers = useMemo(() => groupGamesByPlatform(games), [games]);
  const tierCount = platformTiers.length;

  useEffect(() => {
    const map = new Map<string, RetroGameEntry>();
    for (const g of games) {
      map.set(g.id, g);
    }
    gamesByIdRef.current = map;
  }, [games]);

  useEffect(() => {
    if (selectedGameId && !games.some((g) => g.id === selectedGameId)) {
      setSelectedGameId(null);
    }
  }, [games, selectedGameId]);

  useEffect(() => {
    selectedIdRef.current = selectedGameId;
    if (selectedGameId) {
      syncHoverCardDom(null);
      const selected = gamesByIdRef.current.get(selectedGameId);
      if (selected) {
        // Preload console GLB + warm up GPU shaders/textures in background while user inspects the cover
        sceneApiRef.current?.preloadConsole(getMediaVisualKey(selected));
      }
    }
    sceneApiRef.current?.wakeLoop();
  }, [selectedGameId, syncHoverCardDom]);

  useEffect(() => {
    onLaunchGameRef.current = onLaunchGame;
  }, [onLaunchGame]);

  useEffect(() => {
    onEjectCompleteRef.current = onEjectComplete;
  }, [onEjectComplete]);

  useEffect(() => {
    isInsertingRef.current = isInserting;
    isEjectingRef.current = isEjecting;
    if (launchPhase === 'playing') {
      setSelectedGameId(null);
      resetCrtOverlayDom();
    }
  }, [isInserting, isEjecting, launchPhase, resetCrtOverlayDom]);

  // Trigger reverse 3D eject animation immediately when exiting from the emulator
  useEffect(() => {
    if (launchPhase !== 'ejecting') return;
    if (!ejectingGame) {
      onEjectCompleteRef.current?.();
      return;
    }
    pausedRef.current = false;
    const started = sceneApiRef.current?.startEject(ejectingGame) ?? false;
    if (!started) {
      onEjectCompleteRef.current?.();
    }
  }, [launchPhase, ejectingGame]);

  useEffect(() => {
    pausedRef.current = paused;
    if (paused) {
      sceneApiRef.current?.pauseLoop();
    } else {
      sceneApiRef.current?.resumeLoopIfNeeded();
    }
  }, [paused]);

  const handleReturnToShelf = useCallback(() => {
    if (isInsertingRef.current || isEjectingRef.current) return;
    setSelectedGameId(null);
  }, []);

  const handlePlaySelected = useCallback(
    (game: RetroGameEntry) => {
      if (isInsertingRef.current || isEjectingRef.current) return;
      // Unlock Web Audio synchronously inside user click gesture
      unlockRetroLaunchAudio();
      const started = sceneApiRef.current?.startLaunch(game) ?? false;
      if (started) {
        // React state transition #1: enter 'inserting' phase
        onLaunchStart?.(game);
      } else {
        onLaunchGame(game);
      }
    },
    [onLaunchGame, onLaunchStart]
  );

  // Trigger the exact same 3D cartridge/disc insertion animation programmatically (e.g. Join Room or ?room=<id>)
  const handledExternalLaunchIdRef = useRef<number>(0);
  useEffect(() => {
    if (!externalLaunchRequest) return;
    if (handledExternalLaunchIdRef.current === externalLaunchRequest.id) return;
    if (!games.some((g) => g.id === externalLaunchRequest.game.id)) return;

    handledExternalLaunchIdRef.current = externalLaunchRequest.id;
    const reqGame = externalLaunchRequest.game;
    const rafId = window.requestAnimationFrame(() => {
      if (isInsertingRef.current || isEjectingRef.current) return;
      pausedRef.current = false;
      unlockRetroLaunchAudio();
      const started = sceneApiRef.current?.startLaunch(reqGame) ?? false;
      if (started) {
        onLaunchStart?.(reqGame);
      } else {
        onLaunchGame(reqGame);
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [externalLaunchRequest, games, onLaunchGame, onLaunchStart]);

  const handleSkipLaunch = useCallback(() => {
    if (isEjectingRef.current) {
      sceneApiRef.current?.skipEject();
    } else {
      sceneApiRef.current?.skipLaunch();
    }
  }, []);

  const handleStepOnShelf = useCallback((direction: -1 | 1) => {
    if (isInsertingRef.current || isEjectingRef.current) return;
    const shelfList = selectedShelfGamesRef.current;
    const currentId = selectedIdRef.current;
    if (!currentId || shelfList.length <= 1) return;
    const currentIdx = shelfList.findIndex((g) => g.id === currentId);
    if (currentIdx < 0) return;
    const nextIdx = (currentIdx + direction + shelfList.length) % shelfList.length;
    const nextGame = shelfList[nextIdx];
    setSelectedGameId(nextGame.id);
    sceneApiRef.current?.focusGameX(nextGame.id);
  }, []);

  const handleScrollTierX = useCallback((platform: RetroPlatform, direction: -1 | 1) => {
    hoveredTierPlatformRef.current = platform;
    sceneApiRef.current?.nudgeTierScrollX(platform, direction * 2.2);
  }, []);

  const handleScrollY = useCallback((direction: -1 | 1) => {
    sceneApiRef.current?.nudgeScrollY(direction * TIER_STEP);
  }, []);

  // Keyboard navigation (scoped to focused shelf or open cartridge; never hijacks page scroll or active player)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (pausedRef.current) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (isEjectingRef.current) {
        if (e.key === 'Escape' || e.key === ' ' || e.code === 'Space') {
          e.preventDefault();
          sceneApiRef.current?.skipEject();
        }
        return;
      }

      if (isInsertingRef.current) {
        if (e.key === 'Escape' || e.key === ' ' || e.code === 'Space') {
          e.preventDefault();
          sceneApiRef.current?.skipLaunch();
        }
        return;
      }

      if (selectedIdRef.current) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setSelectedGameId(null);
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleStepOnShelf(-1);
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleStepOnShelf(1);
          return;
        }
        if (
          (e.key === 'Enter' || e.key === ' ' || e.code === 'Space') &&
          target?.tagName !== 'BUTTON' &&
          target?.tagName !== 'A'
        ) {
          const currentSelected = gamesByIdRef.current.get(selectedIdRef.current);
          if (currentSelected) {
            e.preventDefault();
            handlePlaySelected(currentSelected);
          }
          return;
        }
        return;
      }

      // Only intercept arrow/Enter/Space keys when keyboard focus is inside the 3D shelf section
      const focusInsideShelf = Boolean(
        sectionRef.current &&
          document.activeElement &&
          sectionRef.current.contains(document.activeElement)
      );
      if (!focusInsideShelf) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        if (canScrollXRef.current) {
          e.preventDefault();
          sceneApiRef.current?.nudgeActiveTierScrollX(-1.8);
        } else if (gamesListRef.current.length > 0) {
          e.preventDefault();
          const last = gamesListRef.current[gamesListRef.current.length - 1];
          setSelectedGameId(last.id);
        }
      } else if (e.key === 'ArrowRight') {
        if (canScrollXRef.current) {
          e.preventDefault();
          sceneApiRef.current?.nudgeActiveTierScrollX(1.8);
        } else if (gamesListRef.current.length > 0) {
          e.preventDefault();
          setSelectedGameId(gamesListRef.current[0].id);
        }
      } else if (e.key === 'ArrowUp') {
        if (canScrollYRef.current) {
          e.preventDefault();
          sceneApiRef.current?.nudgeScrollY(-TIER_STEP);
        }
      } else if (e.key === 'ArrowDown') {
        if (canScrollYRef.current) {
          e.preventDefault();
          sceneApiRef.current?.nudgeScrollY(TIER_STEP);
        }
      } else if (
        (e.key === 'Enter' || e.key === ' ' || e.code === 'Space') &&
        target?.tagName !== 'BUTTON' &&
        target?.tagName !== 'A'
      ) {
        const candidateId = hoveredIdRef.current ?? gamesListRef.current[0]?.id ?? null;
        if (candidateId) {
          e.preventDefault();
          setSelectedGameId(candidateId);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStepOnShelf, handlePlaySelected]);

  // Main Three.js scene lifecycle (mounts once, rebuilds bookcase tiers cleanly when `games` changes)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError(
        'Не удалось инициализировать WebGL для 3D-полки. Переключитесь в режим «Сетка».'
      );
      return undefined;
    }

    const initW = Math.max(container.clientWidth, 320);
    const initH = Math.max(container.clientHeight, 400);
    viewportWidthRef.current = initW;
    viewportHeightRef.current = initH;

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initW, initH);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute(
      'aria-label',
      'Интерактивная 3D-полка ретро-картриджей. Используйте стрелки и Enter для выбора игры.'
    );
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'pan-y';
    canvas.style.cursor = 'grab';
    canvas.style.outline = 'none';
    container.appendChild(canvas);

    const maxAnisotropy = isSoftwareGl ? 1 : renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090a0f);
    scene.fog = new THREE.FogExp2(0x090a0f, 0.02);

    const camera = new THREE.PerspectiveCamera(38, initW / initH, 0.1, 65);
    camera.position.set(0, 0, 7.6);
    camera.lookAt(0, 0, 0);

    // Restrained RoomEnvironment IBL via PMREMGenerator so brass & plaques shimmer without washing out plastics
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    const envTexture = envTarget.texture;
    scene.environment = envTexture;
    scene.environmentIntensity = 0.25;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // High-contrast gallery showcase lighting (deep shadows + saturated cartridge colors)
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x2a1f18, SHELF_HEMI_LIGHT_IDLE);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff3e0, SHELF_KEY_LIGHT_IDLE);
    keyLight.position.set(4.4, 5.4, 8.8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 26;
      keyLight.shadow.camera.left = -8.5;
      keyLight.shadow.camera.right = 8.5;
      keyLight.shadow.camera.top = 7.5;
      keyLight.shadow.camera.bottom = -7.5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.025;
      keyLight.shadow.radius = 2.5;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7aa4ee, 0.28);
    rimLight.position.set(-5.6, 3.2, -1.8);
    scene.add(rimLight);

    // Soft off-axis inspection light illuminating the pulled-out cover art without head-on glare
    const inspectLight = new THREE.DirectionalLight(0xfff5e4, 0);
    inspectLight.position.set(4.5, 5.6, 6.2);
    scene.add(inspectLight);

    // Shared static bookcase materials (disposed on unmount)
    const staticGeos: THREE.BufferGeometry[] = [];
    const staticMats: THREE.Material[] = [];
    const staticTextures: THREE.Texture[] = [];

    const satinShelfTex = createDarkSatinShelfTexture(maxAnisotropy);
    staticTextures.push(satinShelfTex);

    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x221c18,
      map: satinShelfTex,
      roughness: 0.65,
      metalness: 0.12,
      envMapIntensity: 0.3,
    });
    staticMats.push(woodMat);

    const darkWoodMat = new THREE.MeshStandardMaterial({
      color: 0x1b1a1c,
      map: satinShelfTex,
      roughness: 0.68,
      metalness: 0.12,
      envMapIntensity: 0.28,
    });
    staticMats.push(darkWoodMat);

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xdcb45c,
      roughness: 0.25,
      metalness: 0.85,
      envMapIntensity: 1.2,
    });
    staticMats.push(brassMat);

    const backWallMat = new THREE.MeshStandardMaterial({
      color: 0x12131c,
      roughness: 0.84,
      metalness: 0.06,
      envMapIntensity: 0.25,
    });
    staticMats.push(backWallMat);

    const ledStripMat = new THREE.MeshStandardMaterial({
      color: 0xfff8eb,
      emissive: 0xfff1d6,
      emissiveIntensity: 1.3,
      roughness: 0.24,
      metalness: 0.08,
      envMapIntensity: 0.35,
    });
    staticMats.push(ledStripMat);

    const backdropVignetteTex = createBackdropVignetteTexture(maxAnisotropy);
    staticTextures.push(backdropVignetteTex);
    const backdropVignetteMat = new THREE.MeshBasicMaterial({
      map: backdropVignetteTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    staticMats.push(backdropVignetteMat);

    // Bookcase root group (fixed at x = 0; only translated vertically by scrollY and in Z during transitions)
    const bookcaseGroup = new THREE.Group();
    scene.add(bookcaseGroup);

    // Local clipping planes flush with the fixed left/right wooden cabinet side walls so sliding games vanish cleanly inside the shelf
    const shelfClipPlanes = [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), SHELF_INNER_CLIP_HALF_W),
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), SHELF_INNER_CLIP_HALF_W),
    ];

    // Pool of 3 soft local under-shelf PointLights (decay: 2, no shadows) focusing on the active shelf niche
    const shelfPointLights: THREE.PointLight[] = [];
    for (let i = 0; i < 3; i += 1) {
      const pt = new THREE.PointLight(0xffe6c4, 0, 8.8, 2.0);
      pt.castShadow = false;
      bookcaseGroup.add(pt);
      shelfPointLights.push(pt);
    }

    // Subtle dark dimming veil placed between background bookcase and foreground inspected cartridge
    const veilGeo = new THREE.PlaneGeometry(40, 26);
    staticGeos.push(veilGeo);
    const veilMat = new THREE.MeshBasicMaterial({
      color: 0x050509,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    staticMats.push(veilMat);
    const veilMesh = new THREE.Mesh(veilGeo, veilMat);
    veilMesh.position.set(0, 0, 2.4);
    veilMesh.renderOrder = 1;
    scene.add(veilMesh);

    // Shared geometry, console material & fallback spine pool (persists across platform filter rebuilds)
    const cartridgePool = createCartridgeResourcePool(maxAnisotropy, isSoftwareGl, shelfClipPlanes);
    const plaquePool = createPlatformPlaquePool(maxAnisotropy);
    const coverQueue = createCoverTextureQueue(maxAnisotropy, 5);

    // Dynamic bookcase resources rebuilt whenever `games` filter changes
    let dynamicGeos: THREE.BufferGeometry[] = [];
    let dynamicMats: THREE.Material[] = [];
    let dynamicTextures: THREE.Texture[] = [];
    let dynamicObjects: THREE.Object3D[] = [];
    let tiersRuntime: TierRuntime[] = [];
    let slots: SlotMeta[] = [];
    const visibleHitMeshes: THREE.Object3D[] = [];
    let tierYs: number[] = [];
    let lastBuiltSignature = '';
    let bookcaseTopY = 2.6;
    let bookcaseBottomY = -0.3;
    let targetCameraZ = 7.6;
    let coverAbortController: AbortController | null = null;

    // Active 3D launch sequence state (mutated strictly inside RAF, zero React setState)
    interface LaunchSequenceState {
      game: RetroGameEntry;
      slot: SlotMeta;
      consoleRig: ConsoleRig;
      startTime: number | null;
      phase4StartTime: number | null;
      startKeyIntensity: number;
      startHemiIntensity: number;
      startInspectIntensity: number;
      startVeilOpacity: number;
      consoleStartPos: THREE.Vector3;
      consoleTargetPos: THREE.Vector3;
      consoleStartRotX: number;
      consoleStartRotY: number;
      consoleTargetScale: number;
      fitScale: number;
      cartStartPos: THREE.Vector3;
      cartStartQuat: THREE.Quaternion;
      cartStartScale: number;
      cartStagePos: THREE.Vector3;
      cartStageQuat: THREE.Quaternion;
      discCasePos: THREE.Vector3;
      discCaseQuat: THREE.Quaternion;
      recoilPos: number;
      recoilVel: number;
      insertTriggered: boolean;
      crtSoundTriggered: boolean;
    }
    let activeLaunch: LaunchSequenceState | null = null;
    let pendingLaunchGame: RetroGameEntry | null = null;
    let launchToken = 0;

    // Active reverse 3D eject sequence state (mutated strictly inside RAF, zero React setState)
    interface EjectSequenceState {
      game: RetroGameEntry;
      slot: SlotMeta;
      consoleRig: ConsoleRig;
      startTime: number | null;
      consoleStartPos: THREE.Vector3;
      consoleTargetPos: THREE.Vector3;
      consoleExitRotX: number;
      consoleExitRotY: number;
      consoleTargetScale: number;
      fitScale: number;
      cartStagePos: THREE.Vector3;
      cartStageQuat: THREE.Quaternion;
      discCasePos: THREE.Vector3;
      discCaseQuat: THREE.Quaternion;
      recoilPos: number;
      recoilVel: number;
      powerOffSoundTriggered: boolean;
      ejectSoundTriggered: boolean;
    }
    let activeEject: EjectSequenceState | null = null;
    let pendingEjectGame: RetroGameEntry | null = null;
    let ejectToken = 0;
    let pendingRebuildList: readonly RetroGameEntry[] | null = null;

    // Persistent per-platform console rig cache (Map<MediaVisualKey, ConsoleRig>) with GPU warm-up
    const consoleRigCache = new Map<MediaVisualKey, ConsoleRig>();
    const consoleRigPromises = new Map<MediaVisualKey, Promise<ConsoleRig>>();

    const resetConsoleRigVisualState = (rig: ConsoleRig) => {
      rig.setLidOpen(0);
      rig.setLedIntensity(0);
      rig.setCablePulse(0, false);
      if (rig.discGroup) {
        rig.discGroup.visible = false;
        rig.discGroup.rotation.set(0, 0, 0);
        rig.discGroup.scale.setScalar(1);
      }
    };

    const syncTierArrows = () => {
      camera.updateMatrixWorld();
      const vpH = Math.max(viewportHeightRef.current, 1);
      const hideAll =
        Boolean(selectedIdRef.current) ||
        isInsertingRef.current ||
        isEjectingRef.current ||
        Boolean(activeLaunch) ||
        Boolean(activeEject);
      const hoveredPlatform = hoveredTierPlatformRef.current;

      for (let i = 0; i < tiersRuntime.length; i += 1) {
        const tier = tiersRuntime[i];
        const refs = tierArrowRefs.current.get(tier.platform);
        if (!refs) continue;
        const { left: leftBtn, right: rightBtn } = refs;
        const scrollable = tier.maxScrollX > 0.15;

        let visibleOnScreen = false;
        let screenY = -999;
        if (!hideAll && tier.visible && scrollable) {
          const worldCenterY =
            tier.tierY + (TIER_STEP - TIER_PLANK_THICKNESS) * 0.48 + bookcaseGroup.position.y;
          _v1.set(0, worldCenterY, 0.75).project(camera);
          screenY = (-(_v1.y - 1) * 0.5) * vpH;
          if (_v1.z >= -1 && _v1.z <= 1 && screenY >= 28 && screenY <= vpH - 28) {
            visibleOnScreen = true;
          }
        }

        const canLeft = tier.targetScrollX > -tier.maxScrollX + 0.04;
        const canRight = tier.targetScrollX < tier.maxScrollX - 0.04;
        const isHoveredTier = hoveredPlatform === tier.platform;
        const activeOpacity = isHoveredTier ? '1' : '0.84';
        const topPx = `${Math.round(screenY)}px`;
        const rightPx = canScrollYRef.current && screenY < 112 ? '56px' : '12px';

        if (leftBtn) {
          if (!visibleOnScreen) {
            leftBtn.style.opacity = '0';
            leftBtn.style.pointerEvents = 'none';
            leftBtn.tabIndex = -1;
            leftBtn.setAttribute('aria-hidden', 'true');
          } else {
            leftBtn.style.top = topPx;
            leftBtn.style.opacity = canLeft ? activeOpacity : '0.26';
            leftBtn.style.pointerEvents = canLeft ? 'auto' : 'none';
            leftBtn.disabled = !canLeft;
            leftBtn.tabIndex = canLeft ? 0 : -1;
            leftBtn.removeAttribute('aria-hidden');
          }
        }

        if (rightBtn) {
          if (!visibleOnScreen) {
            rightBtn.style.opacity = '0';
            rightBtn.style.pointerEvents = 'none';
            rightBtn.tabIndex = -1;
            rightBtn.setAttribute('aria-hidden', 'true');
          } else {
            rightBtn.style.top = topPx;
            rightBtn.style.right = rightPx;
            rightBtn.style.opacity = canRight ? activeOpacity : '0.26';
            rightBtn.style.pointerEvents = canRight ? 'auto' : 'none';
            rightBtn.disabled = !canRight;
            rightBtn.tabIndex = canRight ? 0 : -1;
            rightBtn.removeAttribute('aria-hidden');
          }
        }
      }
    };

    const syncCanScrollX = () => {
      let anyVisibleScrollable = false;
      let anyVisibleTier = false;
      let anyScrollable = false;
      for (let i = 0; i < tiersRuntime.length; i += 1) {
        const tier = tiersRuntime[i];
        const scrollable = tier.maxScrollX > 0.15;
        if (scrollable) anyScrollable = true;
        if (tier.visible) {
          anyVisibleTier = true;
          if (scrollable) anyVisibleScrollable = true;
        }
      }
      const nextCanScrollX = anyVisibleTier ? anyVisibleScrollable : anyScrollable;
      if (nextCanScrollX !== canScrollXRef.current) {
        canScrollXRef.current = nextCanScrollX;
        setCanScrollX(nextCanScrollX);
      }
      syncTierArrows();
    };

    const recalcScrollBounds = (resetInitial = false) => {
      const fovRad = THREE.MathUtils.degToRad(camera.fov);
      const visibleH = 2 * Math.tan(fovRad / 2) * targetCameraZ;
      const visibleW = visibleH * camera.aspect;
      // Front edge of shelf planks & platform plaques sits at z = +1.35 (closer to camera),
      // so compute vertical scroll bounds against the front-edge frustum height so bottom plaques never clip.
      const frontVisibleH = 2 * Math.tan(fovRad / 2) * Math.max(2.5, targetCameraZ - 1.35);

      // Per-tier horizontal bounds within the fixed showcase shelf width (and narrower mobile viewports)
      const usableShelfW = Math.min(FIXED_SHELF_WIDTH - 0.56, visibleW * 0.84);
      for (let i = 0; i < tiersRuntime.length; i += 1) {
        const tier = tiersRuntime[i];
        const overflowX = Math.max(0, (tier.rowWidth - usableShelfW) * 0.5);
        tier.maxScrollX = overflowX;
        if (resetInitial) {
          // Start overflowing rows cleanly aligned from the first game on the left; short rows stay centered
          const initialX = overflowX > 0.05 ? -overflowX : 0;
          tier.scrollX = initialX;
          tier.targetScrollX = initialX;
        } else {
          tier.targetScrollX = THREE.MathUtils.clamp(tier.targetScrollX, -overflowX, overflowX);
          tier.scrollX = THREE.MathUtils.clamp(tier.scrollX, -overflowX, overflowX);
        }
        tier.gamesGroup.position.x = -tier.scrollX;
      }
      syncCanScrollX();

      // Vertical bounds across stacked platform shelves (with generous bottom breathing room)
      const totalH = bookcaseTopY - bookcaseBottomY;
      const topMargin = 0.16;
      const bottomMargin = 0.24;
      let nextCanScrollY = false;
      if (totalH <= frontVisibleH - (topMargin + bottomMargin)) {
        const centerY = -(bookcaseTopY + bookcaseBottomY) * 0.5;
        minScrollYRef.current = centerY;
        maxScrollYRef.current = centerY;
        targetScrollYRef.current = centerY;
        scrollYRef.current = centerY;
        nextCanScrollY = false;
      } else {
        const topAlignedY = frontVisibleH * 0.5 - topMargin - bookcaseTopY;
        const bottomAlignedY = -frontVisibleH * 0.5 + bottomMargin - bookcaseBottomY;
        minScrollYRef.current = Math.min(topAlignedY, bottomAlignedY);
        maxScrollYRef.current = Math.max(topAlignedY, bottomAlignedY);
        targetScrollYRef.current = THREE.MathUtils.clamp(
          targetScrollYRef.current,
          minScrollYRef.current,
          maxScrollYRef.current
        );
        scrollYRef.current = THREE.MathUtils.clamp(
          scrollYRef.current,
          minScrollYRef.current,
          maxScrollYRef.current
        );
        nextCanScrollY = maxScrollYRef.current - minScrollYRef.current > 0.15;
      }
      canScrollYRef.current = nextCanScrollY;
      setCanScrollY(nextCanScrollY);
      // Allow native vertical mobile page scroll when the bookcase fits vertically without scrolling
      canvas.style.touchAction = nextCanScrollY ? 'none' : 'pan-y';
    };

    const sinRest = Math.abs(Math.sin(SHELF_REST_ROTATION_Y));
    const cosRest = Math.abs(Math.cos(SHELF_REST_ROTATION_Y));
    const getHalfExtentX = (rig: CartridgeRig): number => {
      const s = getShelfScale(rig.core);
      return (rig.spineWidth * 0.5 * cosRest + rig.depth * 0.5 * sinRest) * s;
    };
    const getHalfExtentZ = (rig: CartridgeRig): number => {
      const s = getShelfScale(rig.core);
      return (rig.spineWidth * 0.5 * sinRest + rig.depth * 0.5 * cosRest) * s;
    };

    const applyGlbTemplateToTier = (tier: TierRuntime, template: ReturnType<typeof getCachedCartridgeGlbTemplate>) => {
      if (!template) return;
      template.setClippingPlanes(shelfClipPlanes);
      template.setShelfDim(dimFactorRef.current);
      for (let i = 0; i < tier.slots.length; i += 1) {
        const slot = tier.slots[i];
        slot.rig.applyGlbTemplate(template);
        slot.baseZ = 0.95 - getHalfExtentZ(slot.rig);
        if (
          slot.rig.group.parent === tier.gamesGroup &&
          selectedIdRef.current !== slot.rig.gameId &&
          activeLaunch?.slot !== slot &&
          activeEject?.slot !== slot
        ) {
          slot.rig.group.position.z = slot.baseZ;
        }
      }
      wakeLoop();
    };

    const ensureTierAssetsLoaded = (tier: TierRuntime) => {
      const controller = coverAbortController;
      if (!controller || controller.signal.aborted) return;

      // 1. Lazy shelf backdrop artwork load (fixed cabinet width 9.6 keeps backdrop proportions exact)
      if (!tier.backdropLoaded) {
        tier.backdropLoaded = true;
        const effectiveBackdropW = Math.min(tier.backdropW, FIXED_SHELF_WIDTH);
        void loadShelfBackdropTextureAsync(
          tier.visualKey,
          effectiveBackdropW / tier.backdropH,
          maxAnisotropy,
          controller.signal
        ).then((tex) => {
          if (!tex) return;
          if (controller.signal.aborted) {
            tex.dispose();
            return;
          }
          dynamicTextures.push(tex);
          tier.backdropMesh.scale.set(effectiveBackdropW / tier.backdropW, 1, 1);
          tier.backdropMat.color.setHex(0xeae8e2);
          tier.backdropMat.map = tex;
          tier.backdropMat.emissive.setHex(0xffffff);
          tier.backdropMat.emissiveMap = tex;
          tier.backdropMat.emissiveIntensity = 0.35;
          tier.backdropMat.needsUpdate = true;
          wakeLoop();
        });
      }

      // 2. Lazy Draco GLB cartridge model upgrade for visible tier only
      if (!tier.glbLoaded && tier.visualKey !== 'cps' && isGlbCartridgeCore(tier.core)) {
        tier.glbLoaded = true;
        const glbCore: GlbCartridgeCore = tier.core;
        const cached = getCachedCartridgeGlbTemplate(glbCore);
        if (cached) {
          applyGlbTemplateToTier(tier, cached);
        } else {
          void loadCartridgeGlbTemplate(glbCore, isSoftwareGl)
            .then((template) => {
              if (controller.signal.aborted) return;
              applyGlbTemplateToTier(tier, template);
            })
            .catch((err) => {
              if (!controller.signal.aborted) {
                console.warn(`[RetroShelf3D] Не удалось загрузить GLB картриджа ${glbCore}:`, err);
              }
            });
        }
      }

      // 3. Bounded-concurrency cover texture queue (prioritizes cartridges nearest this shelf's visible center)
      if (!tier.coversQueued) {
        tier.coversQueued = true;
        const centerX = tier.scrollX;
        const ordered = [...tier.slots].sort(
          (a, b) => Math.abs(a.baseX - centerX) - Math.abs(b.baseX - centerX)
        );
        for (let i = 0; i < ordered.length; i += 1) {
          const slot = ordered[i];
          if (slot.coverLoaded) continue;
          const isNearHoriz = Math.abs(slot.baseX - centerX) <= SHELF_INNER_CLIP_HALF_W + 1.4;
          coverQueue.enqueue(
            slot.rig.gameId,
            slot.game,
            isNearHoriz ? 'high' : 'low',
            (loaded) => {
              slot.rig.setFrontCoverTexture(loaded.frontTexture);
              if (loaded.spineTexture) {
                slot.rig.setSpineTexture(loaded.spineTexture);
              }
              slot.coverLoaded = true;
              wakeLoop();
            }
          );
        }
      }
    };

    const updateTierCulling = () => {
      const fovRad = THREE.MathUtils.degToRad(camera.fov);
      // Conservative distance to back wall so shelves/cartridges appear smoothly just before entering frustum
      const cullDist = targetCameraZ + 1.25;
      const halfVisH = Math.tan(fovRad * 0.5) * cullDist;
      const halfVisW = halfVisH * camera.aspect;
      const viewCenterLocalY = -bookcaseGroup.position.y;
      const marginY = TIER_STEP * 0.85;
      // Cartridges outside the fixed cabinet side walls are clipped; hide them completely once past wall + half-cartridge extent
      const horizCullLimit = Math.min(halfVisW + 1.6, SHELF_INNER_CLIP_HALF_W + 1.15);

      const selectedId = selectedIdRef.current;
      const hoverId = hoveredIdRef.current;
      const launchTier = activeLaunch?.slot.tier ?? null;
      const ejectTier = activeEject?.slot.tier ?? null;

      visibleHitMeshes.length = 0;

      for (let t = 0; t < tiersRuntime.length; t += 1) {
        const tier = tiersRuntime[t];
        const tierBottom = tier.tierY - 0.55;
        const tierTop = tier.tierY + TIER_STEP;
        const hasActiveMedia =
          tier === launchTier ||
          tier === ejectTier ||
          (selectedId !== null && tier.slots.some((s) => s.rig.gameId === selectedId));

        const inVerticalView =
          hasActiveMedia ||
          (tierTop >= viewCenterLocalY - halfVisH - marginY &&
            tierBottom <= viewCenterLocalY + halfVisH + marginY);

        tier.visible = inVerticalView;
        tier.group.visible = inVerticalView;

        if (!inVerticalView) continue;

        ensureTierAssetsLoaded(tier);

        const rowOffsetX = tier.gamesGroup.position.x;
        for (let i = 0; i < tier.slots.length; i += 1) {
          const slot = tier.slots[i];
          const inScene = slot.rig.group.parent === scene;
          if (inScene) {
            // Visibility of launching/ejecting cartridge is managed by the active transition timeline
            continue;
          }
          const isSpecial = slot.rig.gameId === selectedId || slot.rig.gameId === hoverId;
          const slotWorldX = slot.baseX + rowOffsetX;
          const inHorizView = isSpecial || Math.abs(slotWorldX) <= horizCullLimit;
          slot.rig.group.visible = inHorizView;
          if (inHorizView) {
            visibleHitMeshes.push(slot.rig.hitMesh);
            if (!slot.coverLoaded) {
              coverQueue.prioritize(slot.rig.gameId);
            }
          }
        }
      }

      syncCanScrollX();
    };

    const disposeDynamicBookcase = () => {
      launchToken += 1;
      pendingLaunchGame = null;
      ejectToken += 1;
      pendingEjectGame = null;
      if (activeLaunch) {
        resetConsoleRigVisualState(activeLaunch.consoleRig);
        activeLaunch.consoleRig.group.visible = false;
        activeLaunch.slot.rig.setCastShadow(false);
        if (activeLaunch.slot.rig.group.parent === scene) {
          scene.remove(activeLaunch.slot.rig.group);
        }
        activeLaunch = null;
        isInsertingRef.current = false;
        bookcaseGroup.position.z = 0;
        resetCrtOverlayDom();
      }
      if (activeEject) {
        resetConsoleRigVisualState(activeEject.consoleRig);
        activeEject.consoleRig.group.visible = false;
        activeEject.slot.rig.setCastShadow(false);
        if (activeEject.slot.rig.group.parent === scene) {
          scene.remove(activeEject.slot.rig.group);
        }
        activeEject = null;
        isEjectingRef.current = false;
        bookcaseGroup.position.z = 0;
        resetCrtOverlayDom();
      }
      if (coverAbortController) {
        coverAbortController.abort();
        coverAbortController = null;
      }
      const abortedReset = new AbortController();
      abortedReset.abort();
      coverQueue.reset(abortedReset.signal);

      for (const slot of slots) {
        slot.rig.group.parent?.remove(slot.rig.group);
        slot.rig.dispose();
      }
      for (const obj of dynamicObjects) {
        bookcaseGroup.remove(obj);
      }
      for (const g of dynamicGeos) g.dispose();
      for (const m of dynamicMats) m.dispose();
      for (const t of dynamicTextures) t.dispose();

      tiersRuntime = [];
      slots = [];
      visibleHitMeshes.length = 0;
      tierYs = [];
      lastBuiltSignature = '';
      dynamicObjects = [];
      dynamicGeos = [];
      dynamicMats = [];
      dynamicTextures = [];
      hoveredIdRef.current = null;
      syncHoverCardDom(null);
    };

    const rebuildBookcase = (list: readonly RetroGameEntry[]) => {
      // Never interrupt an active launch or eject animation — defer rebuild until idle
      if (activeLaunch || pendingLaunchGame || activeEject || pendingEjectGame) {
        pendingRebuildList = list;
        return;
      }
      pendingRebuildList = null;

      // When a search filter yields 0 results, keep the mounted WebGL shelf & caches intact
      // while the parent shows an overlay on top and pauses the RAF loop.
      if (list.length === 0) {
        hoveredIdRef.current = null;
        syncHoverCardDom(null);
        return;
      }

      const nextSignature = list.map((g) => g.id).join('\0');
      if (nextSignature === lastBuiltSignature && slots.length > 0) {
        wakeLoop();
        return;
      }

      disposeDynamicBookcase();
      lastBuiltSignature = nextSignature;

      const controller = new AbortController();
      coverAbortController = controller;
      coverQueue.reset(controller.signal);

      const tiers = groupGamesByPlatform(list);
      const activePlaqueKeys = new Set<PlaquePlatformKey>();
      for (let i = 0; i < tiers.length; i += 1) {
        activePlaqueKeys.add(mapCoreToPlaqueKey(tiers[i].meta.core, tiers[i].meta.platform));
      }
      plaquePool.pruneUnused(activePlaqueKeys);

      const baseClearGap = 0.3;
      // Шаг расстановки с учётом толщины, глубины обложки и угла поворота:
      // исключает пересечения в покое и при hover-довороте, открывая яркую полосу обложки.
      const getSlotPitch = (a: CartridgeRig, b: CartridgeRig): number => {
        const sa = getShelfScale(a.core);
        const sb = getShelfScale(b.core);
        const halfThicknessSum = (a.spineWidth * sa + b.spineWidth * sb) * 0.5;
        const avgDepth = (a.depth * sa + b.depth * sb) * 0.5;
        const minNoOverlap = halfThicknessSum / Math.max(cosRest, 0.25);
        const coverPeek = avgDepth * sinRest * 0.34;
        return Math.max(
          minNoOverlap + baseClearGap,
          halfThicknessSum * cosRest + coverPeek + baseClearGap
        );
      };

      // Measure each platform row width to compute per-tier horizontal sliding bounds.
      // Create cartridges with deferGlb: true so hidden tiers stay lightweight until scrolled into view.
      const tierBuiltRigs: Array<{ tier: PlatformTierGroup; rigs: CartridgeRig[]; width: number }> =
        [];

      for (const tier of tiers) {
        const rigs = tier.games.map((game) =>
          createCartridgeModel(game, cartridgePool, { deferGlb: true })
        );
        let rowW = 0;
        if (rigs.length > 0) {
          rowW = getHalfExtentX(rigs[0]) + getHalfExtentX(rigs[rigs.length - 1]);
          for (let i = 0; i < rigs.length - 1; i += 1) {
            rowW += getSlotPitch(rigs[i], rigs[i + 1]);
          }
        }
        tierBuiltRigs.push({ tier, rigs, width: rowW });
      }

      // Fixed-width bookcase cabinet stays centered in front of the stationary camera;
      // individual game rows slide left/right inside each tier's gamesGroup.
      const shelfWidth = FIXED_SHELF_WIDTH;
      satinShelfTex.repeat.set(Math.max(3, Math.round(shelfWidth / 2.4)), 2);

      const plankGeo = new THREE.BoxGeometry(shelfWidth, TIER_PLANK_THICKNESS, 2.52);
      const brassLipGeo = new THREE.BoxGeometry(shelfWidth, 0.04, 0.05);
      const ledGeo = new THREE.BoxGeometry(shelfWidth - 0.14, 0.026, 0.055);
      const backdropH = TIER_STEP - TIER_PLANK_THICKNESS;
      const backdropW = shelfWidth;
      const backdropGeo = new THREE.PlaneGeometry(backdropW, backdropH);
      dynamicGeos.push(plankGeo, brassLipGeo, ledGeo, backdropGeo);

      const addStatic = (obj: THREE.Object3D) => {
        bookcaseGroup.add(obj);
        dynamicObjects.push(obj);
      };

      // Top crown shelf closing the top of tier 0
      const crownY = TIER_STEP - TIER_PLANK_THICKNESS;
      const crownMesh = new THREE.Mesh(plankGeo, woodMat);
      crownMesh.position.set(0, crownY + TIER_PLANK_THICKNESS * 0.5, 0.04);
      crownMesh.receiveShadow = !isSoftwareGl;
      addStatic(crownMesh);

      const crownLip = new THREE.Mesh(brassLipGeo, brassMat);
      crownLip.position.set(0, crownY + TIER_PLANK_THICKNESS * 0.5, 1.31);
      addStatic(crownLip);

      // Build each platform shelf tier stacked vertically inside its own cullable THREE.Group
      for (let t = 0; t < tierBuiltRigs.length; t += 1) {
        const { tier, rigs, width } = tierBuiltRigs[t];
        const tierY = -t * TIER_STEP;
        tierYs.push(tierY);

        const tierVisualKey = getMediaVisualKey(tier.meta);
        const tierGroup = new THREE.Group();
        tierGroup.name = `shelf-tier-${tierVisualKey}`;
        addStatic(tierGroup);

        // Wooden plank (top surface sits cleanly at `y = tierY`)
        const plank = new THREE.Mesh(plankGeo, woodMat);
        plank.position.set(0, tierY - TIER_PLANK_THICKNESS * 0.5, 0.04);
        plank.receiveShadow = !isSoftwareGl;
        tierGroup.add(plank);

        // Brushed brass front rail
        const lip = new THREE.Mesh(brassLipGeo, brassMat);
        lip.position.set(0, tierY - 0.035, 1.31);
        tierGroup.add(lip);

        // Multi-layer museum-grade acrylic/metal nameplate plaque centered on the front shelf edge
        const plaqueGroup = plaquePool.createPlaqueGroup(
          tier.meta.core,
          tier.games.length,
          wakeLoop,
          tier.meta.platform
        );
        plaqueGroup.position.set(0, tierY - 0.16, 1.315);
        tierGroup.add(plaqueGroup);

        // Warm-white gallery LED strip tucked under the upper shelf across the full niche width
        const ledBar = new THREE.Mesh(ledGeo, ledStripMat);
        ledBar.position.set(0, tierY + TIER_STEP - TIER_PLANK_THICKNESS - 0.015, 0.94);
        tierGroup.add(ledBar);

        // Platform artwork backdrop with cover scaling capped at baseline 9.6 width
        const backdropMat = new THREE.MeshStandardMaterial({
          color: 0x131520,
          roughness: 0.78,
          metalness: 0.04,
          envMapIntensity: 0.25,
        });
        dynamicMats.push(backdropMat);
        const backdropPlane = new THREE.Mesh(backdropGeo, backdropMat);
        backdropPlane.position.set(0, tierY + backdropH * 0.5, -1.16);
        backdropPlane.receiveShadow = !isSoftwareGl;
        tierGroup.add(backdropPlane);

        const backdropVignettePlane = new THREE.Mesh(backdropGeo, backdropVignetteMat);
        backdropVignettePlane.position.set(0, tierY + backdropH * 0.5, -1.152);
        tierGroup.add(backdropVignettePlane);

        // Dedicated sliding container for this shelf's game list (plank, plaque, walls & backdrop remain fixed)
        const gamesGroup = new THREE.Group();
        gamesGroup.name = `shelf-games-${tierVisualKey}`;
        tierGroup.add(gamesGroup);

        const tierRuntime: TierRuntime = {
          core: tier.meta.core,
          platform: tier.meta.platform,
          visualKey: tierVisualKey,
          tierY,
          group: tierGroup,
          gamesGroup,
          rowWidth: width,
          scrollX: 0,
          targetScrollX: 0,
          maxScrollX: 0,
          slots: [],
          backdropMat,
          backdropMesh: backdropPlane,
          backdropW,
          backdropH,
          backdropLoaded: false,
          glbLoaded: false,
          coversQueued: false,
          visible: true,
        };
        tiersRuntime.push(tierRuntime);

        // Place each cartridge on this platform's shelf angled for herringbone spine + cover visibility
        let centerX = rigs.length > 0 ? -width * 0.5 + getHalfExtentX(rigs[0]) : 0;
        for (let i = 0; i < rigs.length; i += 1) {
          const rig = rigs[i];
          const game = tier.games[i];
          const slotX = centerX;
          if (i < rigs.length - 1) {
            centerX += getSlotPitch(rig, rigs[i + 1]);
          }

          const baseZ = 0.95 - getHalfExtentZ(rig);
          const baseY = tierY;
          const shelfScale = getShelfScale(game.core);

          rig.group.position.set(slotX, baseY, baseZ);
          rig.group.rotation.set(0, SHELF_REST_ROTATION_Y, 0);
          rig.group.scale.setScalar(shelfScale);
          gamesGroup.add(rig.group);

          const inspectScale =
            game.core === 'gba'
              ? 1.55
              : game.core === 'gb'
                ? 1.38
                : game.core === 'snes'
                  ? 1.2
                  : game.core === 'n64'
                    ? 1.18
                    : game.core === 'fbneo'
                      ? 1.04
                      : 1.12;

          const slotMeta: SlotMeta = {
            rig,
            game,
            tier: tierRuntime,
            baseX: slotX,
            baseY,
            baseZ,
            shelfScale,
            inspectScale,
            coverLoaded: false,
          };
          slots.push(slotMeta);
          tierRuntime.slots.push(slotMeta);
        }
      }

      // Full-height dark obsidian back wall, walnut side panels, and lower base plinth framing the bookcase
      const totalTiers = Math.max(1, tiers.length);
      const lastTierPlankBottomY = -(totalTiers - 1) * TIER_STEP - TIER_PLANK_THICKNESS;
      const basePlinthH = 0.34;
      bookcaseTopY = TIER_STEP + 0.08;
      // Extra bottom scene clearance so the last console nameplate plaque and wooden base plinth sit fully inside view
      bookcaseBottomY = lastTierPlankBottomY - basePlinthH - 0.24;
      const wallHeight = bookcaseTopY - bookcaseBottomY + 0.4;
      const wallCenterY = (bookcaseTopY + bookcaseBottomY) * 0.5;

      const plinthGeo = new THREE.BoxGeometry(shelfWidth + 0.04, basePlinthH, 2.34);
      dynamicGeos.push(plinthGeo);
      const basePlinth = new THREE.Mesh(plinthGeo, darkWoodMat);
      basePlinth.position.set(0, lastTierPlankBottomY - basePlinthH * 0.5, -0.02);
      basePlinth.receiveShadow = !isSoftwareGl;
      addStatic(basePlinth);

      const backWallGeo = new THREE.BoxGeometry(shelfWidth + 0.36, wallHeight, 0.14);
      dynamicGeos.push(backWallGeo);
      const backWall = new THREE.Mesh(backWallGeo, backWallMat);
      backWall.position.set(0, wallCenterY, -1.24);
      backWall.receiveShadow = !isSoftwareGl;
      addStatic(backWall);

      const sideWallGeo = new THREE.BoxGeometry(0.18, wallHeight, 2.58);
      dynamicGeos.push(sideWallGeo);
      const leftWall = new THREE.Mesh(sideWallGeo, darkWoodMat);
      leftWall.position.set(-shelfWidth * 0.5 - 0.09, wallCenterY, 0.04);
      leftWall.receiveShadow = !isSoftwareGl;
      addStatic(leftWall);

      const rightWall = new THREE.Mesh(sideWallGeo, darkWoodMat);
      rightWall.position.set(shelfWidth * 0.5 + 0.09, wallCenterY, 0.04);
      rightWall.receiveShadow = !isSoftwareGl;
      addStatic(rightWall);

      // Frame camera snugly for 1 platform tier or show ~2 full shelves for multi-platform bookcase
      targetCameraZ = totalTiers === 1 ? 6.55 : 7.8;
      camera.position.set(0, 0, targetCameraZ);
      camera.lookAt(0, 0, 0);
      veilMesh.position.z = 1.75;

      recalcScrollBounds(true);
      // Start aligned cleanly at the top shelf with fixed cabinet X = 0
      targetScrollYRef.current = minScrollYRef.current;
      scrollYRef.current = minScrollYRef.current;
      bookcaseGroup.position.set(0, scrollYRef.current, 0);
      updateTierCulling();
      wakeLoop();
    };

    const focusGameX = (gameId: string) => {
      const slot = slots.find((s) => s.rig.gameId === gameId);
      if (!slot || slot.tier.maxScrollX <= 0.05) return;
      slot.tier.targetScrollX = THREE.MathUtils.clamp(
        slot.baseX,
        -slot.tier.maxScrollX,
        slot.tier.maxScrollX
      );
      wakeLoop();
    };

    const nudgeSingleTierScrollX = (tier: TierRuntime | null | undefined, delta: number) => {
      if (!tier || tier.maxScrollX <= 0.05) return;
      const nextX = THREE.MathUtils.clamp(
        tier.targetScrollX + delta,
        -tier.maxScrollX,
        tier.maxScrollX
      );
      if (Math.abs(nextX - tier.targetScrollX) < 0.0001) return;
      tier.targetScrollX = nextX;
      syncTierArrows();
      wakeLoop();
    };

    const nudgeTierScrollX = (platform: RetroPlatform, delta: number) => {
      const targetTier = tiersRuntime.find((t) => t.platform === platform) ?? null;
      nudgeSingleTierScrollX(targetTier, delta);
    };

    // Keyboard ← / → strictly scrolls ONE shelf: the hovered shelf if scrollable,
    // otherwise the single visible scrollable shelf closest to the viewport center.
    const nudgeActiveTierScrollX = (delta: number) => {
      const hoveredPlatform = hoveredTierPlatformRef.current;
      if (hoveredPlatform) {
        const hoveredTier = tiersRuntime.find((t) => t.platform === hoveredPlatform);
        if (hoveredTier && hoveredTier.visible && hoveredTier.maxScrollX > 0.05) {
          nudgeSingleTierScrollX(hoveredTier, delta);
          return;
        }
      }

      const viewCenterLocalY = -bookcaseGroup.position.y;
      let bestTier: TierRuntime | null = null;
      let bestDist = Infinity;
      for (let i = 0; i < tiersRuntime.length; i += 1) {
        const tier = tiersRuntime[i];
        if (!tier.visible || tier.maxScrollX <= 0.05) continue;
        const centerY = tier.tierY + (TIER_STEP - TIER_PLANK_THICKNESS) * 0.5;
        const dist = Math.abs(centerY - viewCenterLocalY);
        if (dist < bestDist) {
          bestDist = dist;
          bestTier = tier;
        }
      }
      nudgeSingleTierScrollX(bestTier, delta);
    };

    const nudgeScrollY = (delta: number) => {
      if (maxScrollYRef.current - minScrollYRef.current <= 0.05) return;
      targetScrollYRef.current = THREE.MathUtils.clamp(
        targetScrollYRef.current + delta,
        minScrollYRef.current,
        maxScrollYRef.current
      );
      wakeLoop();
    };

    const warmUpConsoleRig = (rig: ConsoleRig) => {
      if (disposed) return;
      resetConsoleRigVisualState(rig);
      if (rig.group.parent !== scene) {
        scene.add(rig.group);
      }

      // Disable frustum culling during warm-up and upload every texture to VRAM upfront
      const savedCulling: Array<{ obj: THREE.Object3D; culled: boolean }> = [];
      const uploadedTextures = new Set<THREE.Texture>();
      const textureKeys = [
        'map',
        'normalMap',
        'roughnessMap',
        'metalnessMap',
        'aoMap',
        'emissiveMap',
        'alphaMap',
        'bumpMap',
        'displacementMap',
        'envMap',
        'specularMap',
        'clearcoatMap',
        'clearcoatRoughnessMap',
        'clearcoatNormalMap',
      ] as const;

      const initMaterialTextures = (mat: THREE.Material) => {
        const record = mat as unknown as Record<string, unknown>;
        for (const key of textureKeys) {
          const tex = record[key];
          if (tex instanceof THREE.Texture && !uploadedTextures.has(tex)) {
            uploadedTextures.add(tex);
            try {
              renderer.initTexture(tex);
            } catch {
              // Ignore texture upload errors if WebGL context is temporarily lost
            }
          }
        }
      };

      rig.group.traverse((obj) => {
        savedCulling.push({ obj, culled: obj.frustumCulled });
        obj.frustumCulled = false;
        if (obj instanceof THREE.Mesh) {
          if (Array.isArray(obj.material)) {
            for (const mat of obj.material) {
              initMaterialTextures(mat);
            }
          } else if (obj.material) {
            initMaterialTextures(obj.material);
          }
        }
      });

      // Keep console visible for shader pre-compilation, then hide immediately
      rig.group.position.set(0, -1.6, 2.2);
      rig.group.scale.setScalar(0.001);
      rig.group.visible = true;
      if (rig.discGroup) {
        rig.discGroup.visible = true;
      }
      rig.group.updateMatrixWorld(true);

      if (!isSoftwareGl) {
        try {
          renderer.compile(scene, camera);
        } catch {
          // Ignore compile errors on lost WebGL contexts
        }
      }

      if (rig.discGroup) {
        rig.discGroup.visible = false;
      }
      rig.group.visible = false;
      for (const entry of savedCulling) {
        entry.obj.frustumCulled = entry.culled;
      }
    };

    const ensureConsoleRig = (visualKey: MediaVisualKey): Promise<ConsoleRig> => {
      const cached = consoleRigCache.get(visualKey);
      if (cached) {
        return Promise.resolve(cached);
      }
      const inflight = consoleRigPromises.get(visualKey);
      if (inflight) {
        return inflight;
      }
      const promise = createConsoleModelAsync(visualKey, isSoftwareGl)
        .then((rig) => {
          consoleRigPromises.delete(visualKey);
          if (disposed) {
            rig.dispose();
            throw new Error('Scene disposed');
          }
          warmUpConsoleRig(rig);
          consoleRigCache.set(visualKey, rig);
          return rig;
        })
        .catch((err) => {
          consoleRigPromises.delete(visualKey);
          throw err;
        });
      consoleRigPromises.set(visualKey, promise);
      return promise;
    };

    const preloadConsole = (visualKey: MediaVisualKey) => {
      if (disposed) return;
      prefetchConsoleModel(visualKey);
      void ensureConsoleRig(visualKey).catch(() => {
        // Non-fatal background preload failure; startLaunch handles fallback cleanly
      });
    };

    const flushPendingRebuild = () => {
      if (
        !disposed &&
        pendingRebuildList &&
        !activeLaunch &&
        !pendingLaunchGame &&
        !activeEject &&
        !pendingEjectGame
      ) {
        const nextList = pendingRebuildList;
        pendingRebuildList = null;
        rebuildBookcase(nextList);
      }
    };

    const disposeLaunchSequence = (restoreCartridge: boolean) => {
      launchToken += 1;
      pendingLaunchGame = null;
      if (!disposed) {
        setIsLoadingConsole(false);
      }
      if (!activeLaunch) {
        resetCrtOverlayDom();
        return;
      }
      const launch = activeLaunch;
      activeLaunch = null;
      isInsertingRef.current = false;

      // Keep cached console rig mounted in scene (hidden & reset) for instant zero-freeze reuse
      resetConsoleRigVisualState(launch.consoleRig);
      launch.consoleRig.group.visible = false;

      if (restoreCartridge) {
        const { rig, tier, baseX, baseY, baseZ, shelfScale } = launch.slot;
        if (rig.group.parent === scene) {
          scene.remove(rig.group);
          tier.gamesGroup.add(rig.group);
        }
        rig.group.position.set(baseX, baseY, baseZ);
        rig.group.rotation.set(0, SHELF_REST_ROTATION_Y, 0);
        rig.group.scale.setScalar(shelfScale);
        rig.group.visible = true;
        rig.setCastShadow(false);
      }

      bookcaseGroup.position.z = 0;
      keyLight.intensity = SHELF_KEY_LIGHT_IDLE;
      hemiLight.intensity = SHELF_HEMI_LIGHT_IDLE;
      inspectLight.intensity = 0;
      camera.position.set(0, 0, targetCameraZ);
      camera.lookAt(0, 0, 0);
      resetCrtOverlayDom();
    };

    const completeLaunch = () => {
      const finishedGame = activeLaunch?.game ?? pendingLaunchGame;
      if (!finishedGame) return;
      cancelScheduledTick();
      disposeLaunchSequence(true);
      isInsertingRef.current = false;
      // React state transition #2: reveal live EmulatorJS iframe and pause Three.js loop
      onLaunchGameRef.current(finishedGame);
      flushPendingRebuild();
    };

    const beginLaunchWithConsole = (
      game: RetroGameEntry,
      slot: SlotMeta,
      consoleRig: ConsoleRig
    ) => {
      slot.tier.group.visible = true;
      slot.rig.group.visible = true;
      ensureTierAssetsLoaded(slot.tier);

      // If launching externally (e.g. joining an active room) and the cartridge is slid past the shelf walls,
      // bring its row into view so it launches cleanly out of the cabinet instead of behind the wall.
      const slotCurrentWorldX = slot.baseX + slot.tier.gamesGroup.position.x;
      if (Math.abs(slotCurrentWorldX) > SHELF_INNER_CLIP_HALF_W - 0.5 && slot.tier.maxScrollX > 0.05) {
        const focusedX = THREE.MathUtils.clamp(
          slot.baseX,
          -slot.tier.maxScrollX,
          slot.tier.maxScrollX
        );
        slot.tier.scrollX = focusedX;
        slot.tier.targetScrollX = focusedX;
        slot.tier.gamesGroup.position.x = -focusedX;
        bookcaseGroup.updateMatrixWorld(true);
      }

      const consoleWorldZ = 2.65;
      const dist = Math.max(3.2, targetCameraZ - consoleWorldZ);
      const fovRad = THREE.MathUtils.degToRad(camera.fov);
      const visH = 2 * Math.tan(fovRad * 0.5) * dist;
      const visW = visH * camera.aspect;
      const fitScale = Math.min(1.06, (visW * 0.62) / 2.95, (visH * 0.56) / 2.35);
      const consoleTargetScale = consoleRig.showcaseScale * fitScale;
      const consoleTargetY =
        game.core === 'gb'
          ? -1.04 * consoleTargetScale
          : game.core === 'gba'
            ? -0.74 * consoleTargetScale
            : -0.56 * consoleTargetScale;

      const consoleTargetPos = new THREE.Vector3(0, consoleTargetY, consoleWorldZ);
      const consoleStartPos = new THREE.Vector3(0, consoleTargetY - 2.65, 0.35);
      const consoleStartRotX = consoleRig.showcaseRotX + 0.36;
      const consoleStartRotY = consoleRig.showcaseRotY - 0.52;

      resetConsoleRigVisualState(consoleRig);
      if (consoleRig.group.parent !== scene) {
        scene.add(consoleRig.group);
      }
      consoleRig.group.position.copy(consoleStartPos);
      consoleRig.group.rotation.set(consoleStartRotX, consoleStartRotY, 0);
      consoleRig.group.scale.setScalar(consoleTargetScale * 0.72);
      consoleRig.group.visible = true;
      consoleRig.group.updateMatrixWorld(true);

      // Reparent selected cartridge directly to scene (preserving exact world transform) so bookcase can recede cleanly
      slot.rig.group.updateMatrixWorld(true);
      scene.attach(slot.rig.group);
      slot.rig.setHighlighted(true);
      slot.rig.setDimmed(0);
      slot.rig.setCastShadow(true);

      const cartStartPos = slot.rig.group.position.clone();
      const cartStartQuat = slot.rig.group.quaternion.clone();
      const cartStartScale = slot.rig.group.scale.x;

      // Poised staging spot above the rising console for Phase 1
      const cartStagePos =
        consoleRig.mediaType === 'disc'
          ? new THREE.Vector3(-1.42 * fitScale, consoleTargetY + 1.16 * fitScale, consoleWorldZ + 0.35)
          : consoleRig.core === 'nes'
            ? new THREE.Vector3(-0.22 * fitScale, consoleTargetY + 1.02 * fitScale, consoleWorldZ + 1.55 * fitScale)
            : new THREE.Vector3(0, consoleTargetY + 1.38 * fitScale, consoleWorldZ + 0.45);
      const cartStageQuat = new THREE.Quaternion().setFromEuler(
        consoleRig.mediaType === 'disc'
          ? new THREE.Euler(0.18, -Math.PI / 2 + 0.48, -0.14)
          : new THREE.Euler(0.08, -Math.PI / 2, 0)
      );

      const discCasePos = new THREE.Vector3(
        -1.56 * fitScale,
        consoleTargetY + 1.24 * fitScale,
        consoleWorldZ + 0.32
      );
      const discCaseQuat = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0.26, -Math.PI / 2 + 0.62, -0.22)
      );

      syncHoverCardDom(null);
      resetCrtOverlayDom();
      canvas.style.cursor = 'pointer';

      // startTime is stamped on the very first RAF frame so the animation strictly begins at t = 0
      activeLaunch = {
        game,
        slot,
        consoleRig,
        startTime: null,
        phase4StartTime: null,
        startKeyIntensity: keyLight.intensity,
        startHemiIntensity: hemiLight.intensity,
        startInspectIntensity: inspectLight.intensity,
        startVeilOpacity: veilMat.opacity,
        consoleStartPos,
        consoleTargetPos,
        consoleStartRotX,
        consoleStartRotY,
        consoleTargetScale,
        fitScale,
        cartStartPos,
        cartStartQuat,
        cartStartScale,
        cartStagePos,
        cartStageQuat,
        discCasePos,
        discCaseQuat,
        recoilPos: 0,
        recoilVel: 0,
        insertTriggered: false,
        crtSoundTriggered: false,
      };
      pendingLaunchGame = null;
      isInsertingRef.current = true;
      setIsLoadingConsole(false);
      wakeLoop();
    };

    const startLaunch = (game: RetroGameEntry): boolean => {
      if (activeLaunch || pendingLaunchGame) return true;
      const slot = slots.find((s) => s.rig.gameId === game.id);
      if (!slot) return false;

      const myToken = ++launchToken;
      pendingLaunchGame = game;
      isInsertingRef.current = true;
      syncHoverCardDom(null);
      resetCrtOverlayDom();
      canvas.style.cursor = 'pointer';

      // Fast path: model already preloaded & GPU-warmed when user clicked the cartridge
      const visualKey = getMediaVisualKey(game);
      const cachedRig = consoleRigCache.get(visualKey);
      if (cachedRig) {
        setIsLoadingConsole(false);
        beginLaunchWithConsole(game, slot, cachedRig);
        return true;
      }

      // Show a clean loading indicator while fetching an uncached console GLB
      setIsLoadingConsole(true);

      // If user clicked "Играть" immediately before preload finished, await model readiness first,
      // and ONLY THEN begin timeline from t = 0 (never popping in mid-animation).
      void ensureConsoleRig(visualKey)
        .then((consoleRig) => {
          if (disposed || myToken !== launchToken) {
            return;
          }
          beginLaunchWithConsole(game, slot, consoleRig);
        })
        .catch(() => {
          if (disposed || myToken !== launchToken) return;
          completeLaunch();
        });

      return true;
    };

    const skipLaunch = () => {
      if (activeLaunch || pendingLaunchGame) {
        completeLaunch();
      }
    };

    const disposeEjectSequence = (restoreCartridge: boolean) => {
      ejectToken += 1;
      pendingEjectGame = null;
      if (!activeEject) {
        resetCrtOverlayDom();
        return;
      }
      const eject = activeEject;
      activeEject = null;
      isEjectingRef.current = false;

      // Keep cached console rig mounted in scene (hidden & reset, never disposed) for instant reuse
      resetConsoleRigVisualState(eject.consoleRig);
      eject.consoleRig.group.visible = false;

      if (restoreCartridge) {
        const { rig, tier, baseX, baseY, baseZ, shelfScale } = eject.slot;
        if (rig.group.parent === scene) {
          scene.remove(rig.group);
          tier.gamesGroup.add(rig.group);
        }
        rig.group.position.set(baseX, baseY, baseZ);
        rig.group.rotation.set(0, SHELF_REST_ROTATION_Y, 0);
        rig.group.scale.setScalar(shelfScale);
        rig.group.visible = true;
        rig.setHighlighted(false);
        rig.setDimmed(0);
        rig.setCastShadow(false);
      }

      for (let i = 0; i < slots.length; i += 1) {
        slots[i].rig.setHighlighted(false);
        slots[i].rig.setDimmed(0);
        slots[i].rig.setCastShadow(false);
      }

      bookcaseGroup.position.z = 0;
      dimFactorRef.current = 0;
      cartridgePool.setShelfDim(0);
      veilMat.opacity = 0;
      veilMesh.visible = false;
      keyLight.intensity = SHELF_KEY_LIGHT_IDLE;
      hemiLight.intensity = SHELF_HEMI_LIGHT_IDLE;
      inspectLight.intensity = 0;
      camera.position.set(0, 0, targetCameraZ);
      camera.lookAt(0, 0, 0);
      resetCrtOverlayDom();
    };

    const completeEject = () => {
      if (!activeEject && !pendingEjectGame) return;
      disposeEjectSequence(true);
      selectedIdRef.current = null;
      hoveredIdRef.current = null;
      isEjectingRef.current = false;
      isPointerDown = false;
      didDrag = false;
      raycastDirtyRef.current = true;
      canvas.style.cursor = 'grab';
      // React state transition #2: return cleanly to normal interactive 'shelf' mode
      onEjectCompleteRef.current?.();
      flushPendingRebuild();
      wakeLoop();
    };

    const beginEjectWithConsole = (
      game: RetroGameEntry,
      slot: SlotMeta,
      consoleRig: ConsoleRig
    ) => {
      slot.tier.group.visible = true;
      slot.rig.group.visible = true;
      ensureTierAssetsLoaded(slot.tier);

      // Sync canvas size immediately in case viewport resized while hidden during gameplay
      if (container.clientWidth >= 10 && container.clientHeight >= 10) {
        const w = Math.max(Math.floor(container.clientWidth), 280);
        const h = Math.max(Math.floor(container.clientHeight), 360);
        if (w !== viewportWidthRef.current || h !== viewportHeightRef.current) {
          viewportWidthRef.current = w;
          viewportHeightRef.current = h;
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
          recalcScrollBounds();
        }
      }

      const consoleWorldZ = 2.65;
      const dist = Math.max(3.2, targetCameraZ - consoleWorldZ);
      const fovRad = THREE.MathUtils.degToRad(camera.fov);
      const visH = 2 * Math.tan(fovRad * 0.5) * dist;
      const visW = visH * camera.aspect;
      const fitScale = Math.min(1.06, (visW * 0.62) / 2.95, (visH * 0.56) / 2.35);
      const consoleTargetScale = consoleRig.showcaseScale * fitScale;
      const consoleTargetY =
        game.core === 'gb'
          ? -1.04 * consoleTargetScale
          : game.core === 'gba'
            ? -0.74 * consoleTargetScale
            : -0.56 * consoleTargetScale;

      const consoleTargetPos = new THREE.Vector3(0, consoleTargetY, consoleWorldZ);
      const consoleStartPos = new THREE.Vector3(0, consoleTargetY - 2.65, 0.35);
      const consoleExitRotX = consoleRig.showcaseRotX + 0.36;
      const consoleExitRotY = consoleRig.showcaseRotY - 0.52;

      resetConsoleRigVisualState(consoleRig);
      if (consoleRig.group.parent !== scene) {
        scene.add(consoleRig.group);
      }

      // Start in powered-on playing pose: console centered, LED glowing, cartridge/disc seated
      consoleRig.group.position.copy(consoleTargetPos);
      consoleRig.group.rotation.set(consoleRig.showcaseRotX, consoleRig.showcaseRotY, 0);
      consoleRig.group.scale.setScalar(consoleTargetScale);
      consoleRig.group.visible = true;
      consoleRig.setLedIntensity(1);
      consoleRig.setCablePulse(0, false);
      if (consoleRig.mediaType === 'cartridge' && consoleRig.core !== 'nes') {
        consoleRig.setLidOpen(1);
      } else {
        consoleRig.setLidOpen(0);
      }
      consoleRig.group.updateMatrixWorld(true);

      // Keep bookcase recessed & dimmed behind console at t = 0 (fixed cabinet X = 0)
      for (let i = 0; i < tiersRuntime.length; i += 1) {
        const tier = tiersRuntime[i];
        tier.scrollX = tier.targetScrollX;
        tier.gamesGroup.position.x = -tier.scrollX;
      }
      scrollYRef.current = targetScrollYRef.current;
      bookcaseGroup.position.set(0, scrollYRef.current, -4.2);
      cartridgePool.setShelfDim(1);
      for (let i = 0; i < slots.length; i += 1) {
        slots[i].rig.setHighlighted(false);
        slots[i].rig.setDimmed(slots[i] === slot ? 0 : 1);
      }
      veilMat.opacity = 0.88;
      veilMesh.visible = true;
      keyLight.intensity = CONSOLE_KEY_LIGHT;
      hemiLight.intensity = CONSOLE_HEMI_LIGHT;
      inspectLight.intensity = CONSOLE_INSPECT_LIGHT;

      // Reparent active cartridge to scene in its seated position inside the console
      slot.rig.group.updateMatrixWorld(true);
      if (slot.rig.group.parent !== scene) {
        scene.attach(slot.rig.group);
      }
      slot.rig.setHighlighted(true);
      slot.rig.setDimmed(0);
      slot.rig.setCastShadow(true);

      if (consoleRig.mediaType === 'cartridge') {
        _v3.copy(consoleRig.slotSeatedLocal).applyMatrix4(consoleRig.group.matrixWorld);
        _q1.copy(consoleRig.group.quaternion).multiply(consoleRig.slotCartridgeQuat);
        slot.rig.group.position.copy(_v3);
        slot.rig.group.quaternion.copy(_q1);
        slot.rig.group.scale.setScalar(consoleRig.slotCartridgeScale * consoleTargetScale);
        slot.rig.group.visible = true;
      } else {
        slot.rig.group.visible = false;
        if (consoleRig.discGroup && consoleRig.spindleSeatedLocal) {
          consoleRig.discGroup.visible = true;
          consoleRig.discGroup.position.copy(consoleRig.spindleSeatedLocal);
          consoleRig.discGroup.scale.setScalar(1);
        }
      }

      const cartStagePos =
        consoleRig.mediaType === 'disc'
          ? new THREE.Vector3(-1.42 * fitScale, consoleTargetY + 1.16 * fitScale, consoleWorldZ + 0.35)
          : consoleRig.core === 'nes'
            ? new THREE.Vector3(-0.22 * fitScale, consoleTargetY + 1.02 * fitScale, consoleWorldZ + 1.55 * fitScale)
            : new THREE.Vector3(0, consoleTargetY + 1.38 * fitScale, consoleWorldZ + 0.45);
      const cartStageQuat = new THREE.Quaternion().setFromEuler(
        consoleRig.mediaType === 'disc'
          ? new THREE.Euler(0.18, -Math.PI / 2 + 0.48, -0.14)
          : new THREE.Euler(0.08, -Math.PI / 2, 0)
      );

      const discCasePos = new THREE.Vector3(
        -1.56 * fitScale,
        consoleTargetY + 1.24 * fitScale,
        consoleWorldZ + 0.32
      );
      const discCaseQuat = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0.26, -Math.PI / 2 + 0.62, -0.22)
      );

      // Start camera zoomed toward the TV screen & show glowing CRT ready to collapse
      camera.position.set(0, 0.22, targetCameraZ - 1.75);
      camera.lookAt(0, consoleTargetPos.y + 0.48, 2.35);

      syncHoverCardDom(null);
      if (sectionRef.current) {
        sectionRef.current.style.opacity = '1';
      }
      if (mountRef.current) {
        mountRef.current.style.opacity = '1';
      }
      if (crtOverlayRef.current) {
        crtOverlayRef.current.style.opacity = '1';
        crtOverlayRef.current.style.backgroundColor = 'rgba(7, 8, 12, 0.94)';
      }
      if (crtBeamRef.current) {
        crtBeamRef.current.style.opacity = '1';
        crtBeamRef.current.style.transform = 'scale(1, 1)';
      }
      if (crtScanlinesRef.current) {
        crtScanlinesRef.current.style.opacity = '0.42';
      }
      canvas.style.cursor = 'pointer';

      activeEject = {
        game,
        slot,
        consoleRig,
        startTime: null,
        consoleStartPos,
        consoleTargetPos,
        consoleExitRotX,
        consoleExitRotY,
        consoleTargetScale,
        fitScale,
        cartStagePos,
        cartStageQuat,
        discCasePos,
        discCaseQuat,
        recoilPos: 0,
        recoilVel: 0,
        powerOffSoundTriggered: false,
        ejectSoundTriggered: false,
      };
      pendingEjectGame = null;
      isEjectingRef.current = true;

      // Render frame 0 immediately so the first visible paint has zero stale shelf flash
      renderer.render(scene, camera);
      wakeLoop();
    };

    const startEject = (game: RetroGameEntry): boolean => {
      if (activeEject || pendingEjectGame) return true;
      if (activeLaunch || pendingLaunchGame) {
        disposeLaunchSequence(true);
      }
      const slot = slots.find((s) => s.rig.gameId === game.id);
      if (!slot) return false;

      const myToken = ++ejectToken;
      pendingEjectGame = game;
      isEjectingRef.current = true;
      pausedRef.current = false;
      syncHoverCardDom(null);
      canvas.style.cursor = 'pointer';

      // Fast path: console is already cached & GPU-warmed in consoleRigCache
      const visualKey = getMediaVisualKey(game);
      const cachedRig = consoleRigCache.get(visualKey);
      if (cachedRig) {
        beginEjectWithConsole(game, slot, cachedRig);
        return true;
      }

      void ensureConsoleRig(visualKey)
        .then((consoleRig) => {
          if (disposed || myToken !== ejectToken) return;
          beginEjectWithConsole(game, slot, consoleRig);
        })
        .catch(() => {
          if (disposed || myToken !== ejectToken) return;
          completeEject();
        });

      return true;
    };

    const skipEject = () => {
      if (activeEject || pendingEjectGame) {
        completeEject();
      }
    };

    // Pointer interaction: hover raycast, per-tier drag-to-slide (X) & shelf scroll (Y), click-to-inspect
    let isPointerDown = false;
    let didDrag = false;
    let dragAxisLock: 'x' | 'y' | null = null;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragTargetTier: TierRuntime | null = null;
    let dragStartTierScrollX = 0;
    let dragStartScrollY = 0;

    const pickTierAtPointer = (clientX: number, clientY: number): TierRuntime | null => {
      if (tiersRuntime.length === 0) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;

      const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
      _pickNdc.set(ndcX, ndcY);
      _raycaster.layers.set(1);
      _raycaster.setFromCamera(_pickNdc, camera);

      // 1. Direct hit on a visible cartridge guarantees the exact shelf under the cursor
      const hits = _raycaster.intersectObjects(visibleHitMeshes, false);
      const hitGameId = pickVisibleHitGameId(hits);
      if (hitGameId) {
        const hitSlot = slots.find((s) => s.rig.gameId === hitGameId);
        if (hitSlot) return hitSlot.tier;
      }

      // 2. Otherwise intersect the camera ray with the shelf mid-plane (z = 0.25)
      const rayOrigin = _raycaster.ray.origin;
      const rayDir = _raycaster.ray.direction;
      if (Math.abs(rayDir.z) < 0.0001) return null;
      const tPlane = (0.25 - rayOrigin.z) / rayDir.z;
      const worldY = rayOrigin.y + rayDir.y * tPlane;
      const localY = worldY - bookcaseGroup.position.y;
      return pickTierBandByLocalY(tiersRuntime, localY);
    };

    const pickVisibleHitGameId = (hits: THREE.Intersection[]): string | null => {
      for (let i = 0; i < hits.length; i += 1) {
        const hit = hits[i];
        if (Math.abs(hit.point.x) > SHELF_INNER_CLIP_HALF_W) continue;
        if (typeof hit.object.userData.gameId === 'string') {
          return hit.object.userData.gameId as string;
        }
      }
      return null;
    };

    const updatePointerNdc = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      pointerActiveRef.current = true;
      raycastDirtyRef.current = true;
      const hoveredTier = pickTierAtPointer(clientX, clientY);
      const nextPlatform = hoveredTier ? hoveredTier.platform : null;
      if (nextPlatform !== hoveredTierPlatformRef.current) {
        hoveredTierPlatformRef.current = nextPlatform;
        syncTierArrows();
      }
      wakeLoop();
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      if (e.pointerType !== 'touch') {
        try {
          canvas.focus({ preventScroll: true });
        } catch {
          // Ignore focus restrictions
        }
      }
      if (activeEject || pendingEjectGame) {
        completeEject();
        return;
      }
      if (activeLaunch || pendingLaunchGame) {
        completeLaunch();
        return;
      }
      updatePointerNdc(e.clientX, e.clientY);
      isPointerDown = true;
      didDrag = false;
      dragAxisLock = null;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      const pickedTier = pickTierAtPointer(e.clientX, e.clientY);
      dragTargetTier = pickedTier && pickedTier.maxScrollX > 0.05 ? pickedTier : null;
      dragStartTierScrollX = dragTargetTier ? dragTargetTier.targetScrollX : 0;
      dragStartScrollY = targetScrollYRef.current;
      // On touch devices when shelf doesn't scroll vertically, skip eager capture so native pan-y page scroll works
      if (e.pointerType !== 'touch' || canScrollYRef.current) {
        canvas.setPointerCapture(e.pointerId);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activeLaunch || pendingLaunchGame || activeEject || pendingEjectGame) return;
      updatePointerNdc(e.clientX, e.clientY);
      if (isPointerDown && !selectedIdRef.current) {
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        if (Math.hypot(dx, dy) > 6) {
          // On touch when vertical shelf scrolling isn't needed, let vertical swipes scroll the page
          if (
            e.pointerType === 'touch' &&
            !canScrollYRef.current &&
            Math.abs(dy) > Math.abs(dx) * 1.2
          ) {
            isPointerDown = false;
            didDrag = false;
            dragAxisLock = null;
            dragTargetTier = null;
            return;
          }
          if (!didDrag) {
            didDrag = true;
            const canY = maxScrollYRef.current - minScrollYRef.current > 0.05;
            const canDragX = Boolean(dragTargetTier && dragTargetTier.maxScrollX > 0.05);
            if (canDragX && (!canY || Math.abs(dx) >= Math.abs(dy))) {
              dragAxisLock = 'x';
            } else if (canY) {
              dragAxisLock = 'y';
            } else {
              dragAxisLock = null;
            }
          }
          canvas.style.cursor = 'grabbing';
        }
        if (didDrag) {
          const rect = canvas.getBoundingClientRect();
          const fovRad = THREE.MathUtils.degToRad(camera.fov);
          const visibleH = 2 * Math.tan(fovRad / 2) * targetCameraZ;
          const visibleW = visibleH * camera.aspect;
          if (dragAxisLock === 'x' && dragTargetTier && dragTargetTier.maxScrollX > 0.05) {
            // Slide ONLY the grabbed tier's game row 1:1 with cursor movement while keeping camera & bookcase fixed
            const dragUnitsX = (dx / Math.max(rect.width, 1)) * visibleW * 1.05;
            dragTargetTier.targetScrollX = THREE.MathUtils.clamp(
              dragStartTierScrollX - dragUnitsX,
              -dragTargetTier.maxScrollX,
              dragTargetTier.maxScrollX
            );
            syncTierArrows();
          } else if (dragAxisLock === 'y' && maxScrollYRef.current - minScrollYRef.current > 0.05) {
            const dragUnitsY = (dy / Math.max(rect.height, 1)) * visibleH * 1.15;
            targetScrollYRef.current = THREE.MathUtils.clamp(
              dragStartScrollY - dragUnitsY,
              minScrollYRef.current,
              maxScrollYRef.current
            );
          }
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (activeLaunch || pendingLaunchGame || activeEject || pendingEjectGame) return;
      if (!isPointerDown) return;
      isPointerDown = false;
      dragAxisLock = null;
      dragTargetTier = null;
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
      updatePointerNdc(e.clientX, e.clientY);

      if (!didDrag) {
        if (selectedIdRef.current) {
          // Clicking anywhere on the 3D shelf immediately returns the open cartridge back to its slot
          setSelectedGameId(null);
        } else {
          _raycaster.layers.set(1);
          _raycaster.setFromCamera(_pointerNdc, camera);
          const hits = _raycaster.intersectObjects(visibleHitMeshes, false);
          const hitGameId = pickVisibleHitGameId(hits);
          if (hitGameId) {
            setSelectedGameId(hitGameId);
          }
        }
      }
      didDrag = false;
      raycastDirtyRef.current = true;
    };

    const onPointerLeave = () => {
      if (activeLaunch || pendingLaunchGame || activeEject || pendingEjectGame) return;
      pointerActiveRef.current = false;
      if (hoveredIdRef.current !== null) {
        hoveredIdRef.current = null;
        syncHoverCardDom(null);
        wakeLoop();
      }
      _pointerNdc.set(99, 99);
      if (!isPointerDown) {
        canvas.style.cursor = selectedIdRef.current ? 'pointer' : 'grab';
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (activeLaunch || pendingLaunchGame || activeEject || pendingEjectGame || selectedIdRef.current) return;
      const canY = maxScrollYRef.current - minScrollYRef.current > 0.05;
      const hoveredTier = pickTierAtPointer(e.clientX, e.clientY);
      hoveredTierPlatformRef.current = hoveredTier ? hoveredTier.platform : null;
      const hoveredCanX = Boolean(hoveredTier && hoveredTier.maxScrollX > 0.05);
      if (!canY && !hoveredCanX) return;

      // Shift+wheel or dominant horizontal wheel slides ONLY the hovered shelf horizontally
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        if (!hoveredTier || !hoveredCanX) return;
        const delta = Math.abs(e.deltaX) > 0.5 ? e.deltaX : e.deltaY;
        if (Math.abs(delta) < 0.5) return;
        const scrollingRight = delta > 0;
        const atRight = hoveredTier.targetScrollX >= hoveredTier.maxScrollX - 0.02;
        const atLeft = hoveredTier.targetScrollX <= -hoveredTier.maxScrollX + 0.02;
        if ((scrollingRight && !atRight) || (!scrollingRight && !atLeft)) {
          e.preventDefault();
          nudgeSingleTierScrollX(hoveredTier, delta * 0.0085);
        }
        return;
      }

      if (canY && Math.abs(e.deltaY) >= 0.5) {
        // Allow page scroll to continue naturally once user reaches top/bottom boundary of bookcase
        const scrollingDown = e.deltaY > 0;
        const atBottom = targetScrollYRef.current >= maxScrollYRef.current - 0.02;
        const atTop = targetScrollYRef.current <= minScrollYRef.current + 0.02;
        if ((scrollingDown && !atBottom) || (!scrollingDown && !atTop)) {
          e.preventDefault();
          nudgeScrollY(e.deltaY * 0.0075);
        }
        return;
      }

      // Single-shelf / vertically-fit view: vertical wheel slides ONLY the hovered shelf
      if (hoveredTier && hoveredCanX && Math.abs(e.deltaY) >= 0.5) {
        const scrollingRight = e.deltaY > 0;
        const atRight = hoveredTier.targetScrollX >= hoveredTier.maxScrollX - 0.02;
        const atLeft = hoveredTier.targetScrollX <= -hoveredTier.maxScrollX + 0.02;
        if ((scrollingRight && !atRight) || (!scrollingRight && !atLeft)) {
          e.preventDefault();
          nudgeSingleTierScrollX(hoveredTier, e.deltaY * 0.0085);
        }
      }
    };

    let contextLost = false;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      cancelScheduledTick();
      setWebglError(
        'Контекст WebGL временно потерян. Ожидаем восстановления или переключитесь в режим «Сетка».'
      );
    };

    const onContextRestored = () => {
      contextLost = false;
      setWebglError(null);
      // Fully reinitialize WebGLRenderer, PMREMGenerator/envTarget, textures and canvas attachment
      setWebglRestartNonce((n) => n + 1);
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    let pendingResizeOnResume = false;
    const applyContainerSize = (rawWidth: number, rawHeight: number) => {
      if (rawWidth < 10 || rawHeight < 10) return;
      const w = Math.max(Math.floor(rawWidth), 280);
      const h = Math.max(Math.floor(rawHeight), 360);
      if (w === viewportWidthRef.current && h === viewportHeightRef.current) return;
      viewportWidthRef.current = w;
      viewportHeightRef.current = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      recalcScrollBounds();
    };

    const resizeObserver = new ResizeObserver((entries) => {
      if (pausedRef.current) {
        pendingResizeOnResume = true;
        return;
      }
      for (const entry of entries) {
        if (entry.contentRect.width < 10 || entry.contentRect.height < 10) {
          continue;
        }
        applyContainerSize(entry.contentRect.width, entry.contentRect.height);
        wakeLoop();
      }
    });
    resizeObserver.observe(container);

    // On-demand render loop with automatic idle sleep (zero GPU/CPU cost when static,
    // strictly zero setState inside RAF, WebGL2 fence sync pacing on software WebGL)
    let disposed = false;
    let documentHidden = typeof document !== 'undefined' && document.hidden;
    let frameHandle: number | null = null;
    let timerHandle: number | null = null;
    let activeSync: WebGLSync | null = null;
    let prevTime = performance.now();

    const isLoopSuspended = () =>
      disposed || contextLost || pausedRef.current || documentHidden;

    const clearPendingSync = () => {
      if (activeSync) {
        const gl = renderer.getContext();
        if (
          typeof WebGL2RenderingContext !== 'undefined' &&
          gl instanceof WebGL2RenderingContext &&
          !gl.isContextLost()
        ) {
          gl.deleteSync(activeSync);
        }
        activeSync = null;
      }
    };

    const cancelScheduledTick = () => {
      if (frameHandle !== null) {
        cancelAnimationFrame(frameHandle);
        frameHandle = null;
      }
      if (timerHandle !== null) {
        window.clearTimeout(timerHandle);
        timerHandle = null;
      }
      clearPendingSync();
    };

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext();
      if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
        clearPendingSync();
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (sync) {
          activeSync = sync;
          gl.flush();
          const poll = () => {
            timerHandle = null;
            if (isLoopSuspended()) {
              clearPendingSync();
              return;
            }
            const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED) {
              timerHandle = window.setTimeout(poll, 6);
            } else {
              clearPendingSync();
              timerHandle = window.setTimeout(() => {
                timerHandle = null;
                cb();
              }, 60);
            }
          };
          timerHandle = window.setTimeout(poll, 6);
          return;
        }
      }
      timerHandle = window.setTimeout(() => {
        timerHandle = null;
        cb();
      }, 60);
    };

    const scheduleNextTick = () => {
      if (isLoopSuspended()) return;
      if (isSoftwareGl) {
        afterDraw(() => {
          if (isLoopSuspended()) return;
          frameHandle = requestAnimationFrame(animate);
        });
      } else {
        frameHandle = requestAnimationFrame(animate);
      }
    };

    function wakeLoop() {
      if (isLoopSuspended()) return;
      if (frameHandle === null && timerHandle === null) {
        prevTime = performance.now();
        frameHandle = requestAnimationFrame(animate);
      }
    }

    const onVisibilityChange = () => {
      documentHidden = document.hidden;
      if (documentHidden) {
        cancelScheduledTick();
      } else if (!pausedRef.current && !disposed) {
        prevTime = performance.now();
        wakeLoop();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const animate = (now: number) => {
      frameHandle = null;
      if (isLoopSuspended()) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      // Dedicated adaptive 4-phase launch sequence (strictly zero setState inside RAF)
      if (activeLaunch) {
        const launch = activeLaunch;
        if (launch.startTime === null) {
          launch.startTime = now;
        }
        const t = Math.max(0, (now - launch.startTime) / 1000);
        const { consoleRig, slot } = launch;
        const cartGroup = slot.rig.group;

        // Phase 1 (0.0 – 0.6 s): Shelf recedes & darkens, preloaded console glides smoothly into foreground
        const pArrive = easeOutCubic(clamp01(t / PHASE1_END_SEC));
        bookcaseGroup.position.z = -4.2 * pArrive;
        cartridgePool.setShelfDim(1);
        veilMat.opacity = THREE.MathUtils.lerp(launch.startVeilOpacity, 0.88, pArrive);
        veilMesh.visible = true;
        keyLight.intensity = THREE.MathUtils.lerp(
          launch.startKeyIntensity,
          CONSOLE_KEY_LIGHT,
          pArrive
        );
        hemiLight.intensity = THREE.MathUtils.lerp(
          launch.startHemiIntensity,
          CONSOLE_HEMI_LIGHT,
          pArrive
        );
        inspectLight.intensity = THREE.MathUtils.lerp(
          launch.startInspectIntensity,
          CONSOLE_INSPECT_LIGHT,
          pArrive
        );

        // Damped spring recoil integration on media insertion/latch
        const springDt = Math.min(dt, 0.033);
        const springAcc = -210 * launch.recoilPos - 15.5 * launch.recoilVel;
        launch.recoilVel += springAcc * springDt;
        launch.recoilPos += launch.recoilVel * springDt;

        _v1.lerpVectors(launch.consoleStartPos, launch.consoleTargetPos, pArrive);
        if (consoleRig.recoilAxis === 'y') {
          _v1.y += launch.recoilPos * 0.18;
        } else {
          _v1.z += launch.recoilPos * 0.18;
        }

        const cRotX =
          THREE.MathUtils.lerp(launch.consoleStartRotX, consoleRig.showcaseRotX, pArrive) +
          launch.recoilPos * 0.14;
        const cRotY = THREE.MathUtils.lerp(
          launch.consoleStartRotY,
          consoleRig.showcaseRotY,
          pArrive
        );
        const cScale = THREE.MathUtils.lerp(
          launch.consoleTargetScale * 0.72,
          launch.consoleTargetScale,
          pArrive
        );

        consoleRig.group.position.copy(_v1);
        consoleRig.group.rotation.set(cRotX, cRotY, 0);
        consoleRig.group.scale.setScalar(cScale);
        consoleRig.group.updateMatrixWorld(true);

        // Phase 2 (0.6 – 1.5 s): Media insertion (cartridge plunge OR disc drive open -> CD drop -> close)
        if (consoleRig.mediaType === 'cartridge') {
          // Hinged front door (NES) or dust flap (SNES / Neo Geo)
          if (consoleRig.core === 'nes') {
            if (t < 1.28) {
              consoleRig.setLidOpen(easeOutCubic(clamp01((t - 0.28) / 0.36)));
            } else {
              consoleRig.setLidOpen(1 - easeInOutCubic(clamp01((t - 1.28) / 0.2)));
            }
          } else {
            consoleRig.setLidOpen(easeOutCubic(clamp01((t - 0.5) / 0.3)));
          }

          // Compute live world-space slot entry & seated coordinates (moves in lockstep with recoil!)
          _v2.copy(consoleRig.slotEntryLocal).applyMatrix4(consoleRig.group.matrixWorld);
          _v3.copy(consoleRig.slotSeatedLocal).applyMatrix4(consoleRig.group.matrixWorld);
          _q1.copy(consoleRig.group.quaternion).multiply(consoleRig.slotCartridgeQuat);
          const slotCartWorldScale = consoleRig.slotCartridgeScale * cScale;

          if (t < 0.6) {
            const pStage = easeInOutQuad(clamp01(t / 0.6));
            cartGroup.position.lerpVectors(launch.cartStartPos, launch.cartStagePos, pStage);
            cartGroup.quaternion.slerpQuaternions(launch.cartStartQuat, launch.cartStageQuat, pStage);
            cartGroup.scale.setScalar(
              THREE.MathUtils.lerp(launch.cartStartScale, slotCartWorldScale * 1.12, pStage)
            );
          } else if (t < 1.04) {
            const pAlign = easeInOutCubic(clamp01((t - 0.6) / 0.44));
            cartGroup.position.lerpVectors(launch.cartStagePos, _v2, pAlign);
            if (consoleRig.core !== 'nes') {
              cartGroup.position.y += Math.sin(pAlign * Math.PI) * 0.26 * launch.fitScale;
            }
            cartGroup.quaternion.slerpQuaternions(launch.cartStageQuat, _q1, pAlign);
            cartGroup.scale.setScalar(
              THREE.MathUtils.lerp(slotCartWorldScale * 1.12, slotCartWorldScale, pAlign)
            );
          } else if (t < 1.28) {
            const pInsert = easeInCubic(clamp01((t - 1.04) / 0.24));
            cartGroup.position.lerpVectors(_v2, _v3, pInsert);
            cartGroup.quaternion.copy(_q1);
            cartGroup.scale.setScalar(slotCartWorldScale);
          } else {
            // Seated inside slot — moves physically with console spring recoil
            cartGroup.position.copy(_v3);
            cartGroup.quaternion.copy(_q1);
            cartGroup.scale.setScalar(slotCartWorldScale);

            if (!launch.insertTriggered) {
              launch.insertTriggered = true;
              launch.recoilVel = consoleRig.recoilAxis === 'y' ? -2.35 : -2.0;
              playConsoleInsertSound(launch.game.core, getMediaVisualKey(launch.game));
            }
          }

          if (t >= 1.28) {
            consoleRig.setLedIntensity(easeOutQuad(clamp01((t - 1.28) / 0.22)));
          }
        } else {
          // Disc consoles (PS1 / Sega Saturn): lid opens -> CD emerges from case & drops -> lid closes
          if (t < 1.24) {
            consoleRig.setLidOpen(easeOutCubic(clamp01((t - 0.28) / 0.4)));
          } else {
            consoleRig.setLidOpen(1 - easeInOutCubic(clamp01((t - 1.24) / 0.2)));
          }

          // Jewel case moves to upper-left staging pose, then gently exits after releasing CD
          if (t < 0.62) {
            const pCase = easeInOutCubic(clamp01(t / 0.62));
            cartGroup.position.lerpVectors(launch.cartStartPos, launch.discCasePos, pCase);
            cartGroup.quaternion.slerpQuaternions(launch.cartStartQuat, launch.discCaseQuat, pCase);
            cartGroup.scale.setScalar(
              THREE.MathUtils.lerp(launch.cartStartScale, 0.72 * launch.fitScale, pCase)
            );
          } else if (t < 1.18) {
            const pExit = easeInCubic(clamp01((t - 0.82) / 0.36));
            cartGroup.position.set(
              launch.discCasePos.x - pExit * 1.45,
              launch.discCasePos.y + pExit * 0.45,
              launch.discCasePos.z - pExit * 0.4
            );
            cartGroup.quaternion.copy(launch.discCaseQuat);
            cartGroup.scale.setScalar(
              THREE.MathUtils.lerp(0.72 * launch.fitScale, 0.01, pExit)
            );
            cartGroup.visible = pExit < 0.98;
          } else {
            cartGroup.visible = false;
          }

          // Animated metallic CD disc emerging from jewel case -> hovering over well -> seating on spindle
          const disc = consoleRig.discGroup;
          const entryLocal = consoleRig.spindleEntryLocal;
          const seatedLocal = consoleRig.spindleSeatedLocal;
          if (disc && entryLocal && seatedLocal) {
            if (t < 0.62) {
              disc.visible = false;
            } else if (t < 1.04) {
              const pFly = easeInOutCubic(clamp01((t - 0.62) / 0.42));
              disc.visible = true;
              _v4.copy(launch.discCasePos);
              _v4.y += 0.68 * launch.fitScale;
              consoleRig.group.worldToLocal(_v4);

              disc.position.lerpVectors(_v4, entryLocal, pFly);
              disc.position.y += Math.sin(pFly * Math.PI) * 0.48;
              disc.rotation.set(0, pFly * Math.PI * 1.5, (1 - pFly) * (Math.PI * 0.46));
              disc.scale.setScalar(THREE.MathUtils.lerp(0.62, 1, pFly));
            } else if (t < 1.24) {
              const pDrop = easeInCubic(clamp01((t - 1.04) / 0.2));
              disc.visible = true;
              disc.position.lerpVectors(entryLocal, seatedLocal, pDrop);
              disc.rotation.set(0, disc.rotation.y + dt * 4, 0);
              disc.scale.setScalar(1);
            } else {
              disc.visible = true;
              disc.position.copy(seatedLocal);
              disc.scale.setScalar(1);
              consoleRig.advanceDiscSpin(dt);
            }
          }

          if (t >= 1.38) {
            if (!launch.insertTriggered) {
              launch.insertTriggered = true;
              launch.recoilVel = -1.75;
              playConsoleInsertSound(launch.game.core, getMediaVisualKey(launch.game));
            }
            consoleRig.setLedIntensity(easeOutQuad(clamp01((t - 1.38) / 0.12)));
          }
        }

        // Phase 3 (t >= 1.5 s): Adaptive waiting phase (min 0.8 s, safety timeout 8 s)
        // Smoothly loops AV cable signal pulse & CRT warm-up until EJS_READY arrives
        const phase3Elapsed = Math.max(0, t - PHASE2_END_SEC);
        if (t >= PHASE2_END_SEC) {
          if (launch.phase4StartTime === null) {
            const isEmulatorReady = externalReadyRefHolder.current.current;
            const isEmulatorError = externalErrorRefHolder.current.current;
            const minWaitMet = phase3Elapsed >= PHASE3_MIN_WAIT_SEC;
            const timedOut = phase3Elapsed >= PHASE3_MAX_WAIT_SEC;
            if ((minWaitMet && isEmulatorReady) || isEmulatorError || timedOut) {
              launch.phase4StartTime = t;
            }
          }

          if (launch.phase4StartTime === null) {
            // Looping luminous AV cable signal pulse while emulator boots in background
            const pulseCycle = (phase3Elapsed % 0.92) / 0.92;
            consoleRig.setCablePulse(easeInOutQuad(pulseCycle), true);
          } else {
            consoleRig.setCablePulse(0, false);
          }
        } else {
          consoleRig.setCablePulse(0, false);
        }

        // Camera smoothly pushes toward the screen during Phase 3, with gentle living breath if waiting
        const pCam = easeInOutCubic(clamp01(phase3Elapsed / 0.85));
        const waitDrift =
          phase3Elapsed > 0.85 && launch.phase4StartTime === null
            ? Math.sin((phase3Elapsed - 0.85) * 1.8) * 0.04
            : 0;
        camera.position.set(
          waitDrift * 0.4,
          THREE.MathUtils.lerp(0, 0.22, pCam) + waitDrift * 0.25,
          THREE.MathUtils.lerp(targetCameraZ, targetCameraZ - 1.75, pCam) + waitDrift * 0.6
        );
        camera.lookAt(
          0,
          THREE.MathUtils.lerp(0, launch.consoleTargetPos.y + 0.48, pCam),
          THREE.MathUtils.lerp(0, 2.35, pCam)
        );

        // Imperative DOM updates for Phase 3 subtle CRT warm-up & Phase 4 flash/dissolve (zero setState!)
        const overlayEl = crtOverlayRef.current;
        const beamEl = crtBeamRef.current;
        const scanEl = crtScanlinesRef.current;
        const sectionEl = sectionRef.current;

        if (launch.phase4StartTime === null) {
          // Subtle CRT warm-up scanline shimmer while holding in Phase 3
          if (t >= PHASE2_END_SEC && overlayEl && scanEl) {
            const warmIn = easeOutQuad(clamp01(phase3Elapsed / 0.45));
            const pulseGlow = 0.5 + 0.5 * Math.sin(phase3Elapsed * 6.8);
            overlayEl.style.opacity = '1';
            overlayEl.style.backgroundColor = `rgba(7, 8, 12, ${(warmIn * (0.14 + 0.06 * pulseGlow)).toFixed(3)})`;
            scanEl.style.opacity = (warmIn * (0.16 + 0.08 * pulseGlow)).toFixed(3);
            if (beamEl) {
              beamEl.style.opacity = '0';
            }
          }
        } else {
          // Phase 4 (Finale): Crisp CRT TV flash + smooth fade of 3D layer to opacity: 0
          const p4 = clamp01((t - launch.phase4StartTime) / PHASE4_DURATION_SEC);
          if (!launch.crtSoundTriggered) {
            launch.crtSoundTriggered = true;
            playCrtPowerOnSound();
          }
          if (overlayEl && beamEl) {
            if (p4 < 0.34) {
              const pH = easeOutQuart(p4 / 0.34);
              overlayEl.style.opacity = '1';
              overlayEl.style.backgroundColor = `rgba(7, 8, 12, ${(0.2 + 0.72 * pH).toFixed(3)})`;
              beamEl.style.opacity = '1';
              beamEl.style.transform = `scale(${(0.04 + 0.96 * pH).toFixed(4)}, 0.015)`;
              if (scanEl) scanEl.style.opacity = '0.2';
            } else if (p4 < 0.62) {
              const pV = easeInOutQuart((p4 - 0.34) / 0.28);
              overlayEl.style.opacity = '1';
              overlayEl.style.backgroundColor = 'rgba(7, 8, 12, 0.94)';
              beamEl.style.opacity = '1';
              beamEl.style.transform = `scale(1, ${(0.015 + 0.985 * pV).toFixed(4)})`;
              if (scanEl) scanEl.style.opacity = (0.2 + pV * 0.32).toFixed(3);
            } else {
              const pFade = easeInOutQuad((p4 - 0.62) / 0.38);
              if (sectionEl) {
                sectionEl.style.opacity = (1 - pFade).toFixed(3);
              }
              if (mountRef.current) {
                mountRef.current.style.opacity = (1 - pFade).toFixed(3);
              }
              overlayEl.style.opacity = (1 - pFade * 0.65).toFixed(3);
              overlayEl.style.backgroundColor = 'rgba(9, 9, 14, 1)';
              beamEl.style.opacity = (1 - pFade).toFixed(3);
              beamEl.style.transform = 'scale(1, 1)';
              if (scanEl) scanEl.style.opacity = ((1 - pFade) * 0.45).toFixed(3);
            }
          }

          if (p4 >= 1) {
            completeLaunch();
            return;
          }
        }

        renderer.render(scene, camera);
        scheduleNextTick();
        return;
      }

      // Dedicated reverse 3-phase exit animation (1.5 s total, strictly zero setState inside RAF)
      if (activeEject) {
        const eject = activeEject;
        if (eject.startTime === null) {
          eject.startTime = now;
        }
        const t = Math.max(0, (now - eject.startTime) / 1000);
        const { consoleRig, slot } = eject;
        const cartGroup = slot.rig.group;

        if (t >= EJECT_DURATION_SEC) {
          completeEject();
          return;
        }

        // Phase 1 (0.0 – 0.35 s): CRT screen collapses into a thin bright line & vanishes; console LED fades off
        if (!eject.powerOffSoundTriggered) {
          eject.powerOffSoundTriggered = true;
          playCrtPowerOffSound();
        }
        consoleRig.setLedIntensity(1 - easeOutQuad(clamp01(t / 0.32)));

        const overlayEl = crtOverlayRef.current;
        const beamEl = crtBeamRef.current;
        const scanEl = crtScanlinesRef.current;
        if (overlayEl && beamEl) {
          if (t < 0.16) {
            // Vertical collapse into crisp horizontal scan line
            const pV = easeInCubic(t / 0.16);
            overlayEl.style.opacity = '1';
            overlayEl.style.backgroundColor = `rgba(7, 8, 12, ${(0.94 - 0.18 * pV).toFixed(3)})`;
            beamEl.style.opacity = '1';
            beamEl.style.transform = `scale(1, ${(1 - 0.985 * pV).toFixed(4)})`;
            if (scanEl) scanEl.style.opacity = (0.42 * (1 - pV)).toFixed(3);
          } else if (t < 0.28) {
            // Horizontal collapse into bright center dot
            const pH = easeOutQuart((t - 0.16) / 0.12);
            overlayEl.style.opacity = (1 - 0.55 * pH).toFixed(3);
            overlayEl.style.backgroundColor = `rgba(7, 8, 12, ${(0.76 * (1 - pH)).toFixed(3)})`;
            beamEl.style.opacity = (1 - 0.25 * pH).toFixed(3);
            beamEl.style.transform = `scale(${(1 - 0.97 * pH).toFixed(4)}, 0.014)`;
            if (scanEl) scanEl.style.opacity = '0';
          } else if (t < EJECT_PHASE1_END_SEC) {
            // Center dot fades cleanly to reveal the 3D console
            const pOff = easeOutQuad((t - 0.28) / (EJECT_PHASE1_END_SEC - 0.28));
            overlayEl.style.opacity = ((1 - pOff) * 0.45).toFixed(3);
            overlayEl.style.backgroundColor = 'rgba(7, 8, 12, 0)';
            beamEl.style.opacity = ((1 - pOff) * 0.75).toFixed(3);
            beamEl.style.transform = `scale(${(0.03 * (1 - pOff)).toFixed(4)}, 0.012)`;
            if (scanEl) scanEl.style.opacity = '0';
          } else {
            overlayEl.style.opacity = '0';
            beamEl.style.opacity = '0';
            if (scanEl) scanEl.style.opacity = '0';
          }
        }

        // Camera smoothly pulls back from zoomed CRT framing to standard shelf distance
        const pCamBack = easeOutCubic(clamp01((t - 0.05) / 0.48));
        camera.position.set(
          0,
          THREE.MathUtils.lerp(0.22, 0, pCamBack),
          THREE.MathUtils.lerp(targetCameraZ - 1.75, targetCameraZ, pCamBack)
        );
        camera.lookAt(
          0,
          THREE.MathUtils.lerp(eject.consoleTargetPos.y + 0.48, 0, pCamBack),
          THREE.MathUtils.lerp(2.35, 0, pCamBack)
        );

        // Damped spring recoil on cartridge release / CD lid pop
        const springDt = Math.min(dt, 0.033);
        const springAcc = -210 * eject.recoilPos - 15.5 * eject.recoilVel;
        eject.recoilVel += springAcc * springDt;
        eject.recoilPos += eject.recoilVel * springDt;

        // Phase 3 progress (1.0 – 1.5 s): Console glides away & hides, bookcase returns from dim
        const pReturn = easeInOutCubic(
          clamp01((t - EJECT_PHASE2_END_SEC) / (EJECT_DURATION_SEC - EJECT_PHASE2_END_SEC))
        );
        const shelfDim = 1 - pReturn;
        bookcaseGroup.position.set(
          0,
          scrollYRef.current,
          THREE.MathUtils.lerp(-4.2, 0, easeOutCubic(pReturn))
        );
        cartridgePool.setShelfDim(shelfDim);
        for (let i = 0; i < slots.length; i += 1) {
          if (slots[i] !== slot) {
            slots[i].rig.setDimmed(shelfDim);
          }
        }
        veilMat.opacity = 0.88 * shelfDim;
        veilMesh.visible = veilMat.opacity > 0.01;
        keyLight.intensity = THREE.MathUtils.lerp(CONSOLE_KEY_LIGHT, SHELF_KEY_LIGHT_IDLE, pReturn);
        hemiLight.intensity = THREE.MathUtils.lerp(
          CONSOLE_HEMI_LIGHT,
          SHELF_HEMI_LIGHT_IDLE,
          pReturn
        );
        inspectLight.intensity = CONSOLE_INSPECT_LIGHT * shelfDim;

        // Console position/scale/rotation (stays steady during Phases 1-2, recedes cleanly in Phase 3)
        _v1.lerpVectors(eject.consoleTargetPos, eject.consoleStartPos, pReturn);
        if (consoleRig.recoilAxis === 'y') {
          _v1.y += eject.recoilPos * 0.16;
        } else {
          _v1.z += eject.recoilPos * 0.16;
        }
        const cRotX =
          THREE.MathUtils.lerp(consoleRig.showcaseRotX, eject.consoleExitRotX, pReturn) +
          eject.recoilPos * 0.12;
        const cRotY = THREE.MathUtils.lerp(
          consoleRig.showcaseRotY,
          eject.consoleExitRotY,
          pReturn
        );
        const cScale = THREE.MathUtils.lerp(
          eject.consoleTargetScale,
          eject.consoleTargetScale * 0.72,
          pReturn
        );

        consoleRig.group.position.copy(_v1);
        consoleRig.group.rotation.set(cRotX, cRotY, 0);
        consoleRig.group.scale.setScalar(cScale);
        consoleRig.group.visible = pReturn < 0.96;
        consoleRig.group.updateMatrixWorld(true);

        // Compute world-space destination of the cartridge's original shelf slot
        const slotWorldX = slot.baseX + slot.tier.gamesGroup.position.x + bookcaseGroup.position.x;
        const slotWorldY = slot.baseY + bookcaseGroup.position.y;
        const slotWorldZ = slot.baseZ + bookcaseGroup.position.z;

        // Phase 2 (0.35 – 1.0 s) & Phase 3 (1.0 – 1.5 s): Media extraction & return to shelf
        if (consoleRig.mediaType === 'cartridge') {
          if (consoleRig.core === 'nes') {
            if (t < 0.78) {
              consoleRig.setLidOpen(easeOutCubic(clamp01((t - 0.24) / 0.2)));
            } else {
              consoleRig.setLidOpen(1 - easeInOutCubic(clamp01((t - 0.78) / 0.2)));
            }
          } else {
            consoleRig.setLidOpen(1 - easeInOutCubic(clamp01((t - 0.76) / 0.22)));
          }

          _v2.copy(consoleRig.slotEntryLocal).applyMatrix4(consoleRig.group.matrixWorld);
          _v3.copy(consoleRig.slotSeatedLocal).applyMatrix4(consoleRig.group.matrixWorld);
          _q1.copy(consoleRig.group.quaternion).multiply(consoleRig.slotCartridgeQuat);
          const slotCartWorldScale = consoleRig.slotCartridgeScale * cScale;

          if (t < EJECT_PHASE1_END_SEC) {
            // Still seated firmly inside console while CRT shuts down
            cartGroup.position.copy(_v3);
            cartGroup.quaternion.copy(_q1);
            cartGroup.scale.setScalar(slotCartWorldScale);
            cartGroup.visible = true;
          } else if (t < 0.68) {
            // Pop upward/forward out of the slot with spring impulse & mechanical click
            if (!eject.ejectSoundTriggered) {
              eject.ejectSoundTriggered = true;
              eject.recoilVel = consoleRig.recoilAxis === 'y' ? 2.15 : 1.85;
              playConsoleEjectSound(eject.game.core, getMediaVisualKey(eject.game));
            }
            const pPop = easeOutCubic(clamp01((t - EJECT_PHASE1_END_SEC) / 0.33));
            const springBump = Math.sin(pPop * Math.PI) * 0.14 * eject.fitScale;
            cartGroup.position.lerpVectors(_v3, _v2, pPop);
            if (consoleRig.recoilAxis === 'y') {
              cartGroup.position.y += springBump;
            } else {
              cartGroup.position.z += springBump;
            }
            cartGroup.quaternion.copy(_q1);
            cartGroup.scale.setScalar(slotCartWorldScale);
          } else if (t < EJECT_PHASE2_END_SEC) {
            // Float smoothly from slot mouth to poised staging pose above console
            const pFloat = easeInOutCubic(clamp01((t - 0.68) / 0.32));
            cartGroup.position.lerpVectors(_v2, eject.cartStagePos, pFloat);
            cartGroup.position.y += Math.sin(pFloat * Math.PI) * 0.2 * eject.fitScale;
            cartGroup.quaternion.slerpQuaternions(_q1, eject.cartStageQuat, pFloat);
            cartGroup.scale.setScalar(
              THREE.MathUtils.lerp(slotCartWorldScale, slotCartWorldScale * 1.08, pFloat)
            );
          } else {
            // Phase 3 (1.0 – 1.5 s): Rotate sideways & glide cleanly back into its shelf row slot
            const startScale = consoleRig.slotCartridgeScale * eject.consoleTargetScale * 1.08;
            _v4.set(slotWorldX, slotWorldY, slotWorldZ);
            cartGroup.position.lerpVectors(eject.cartStagePos, _v4, pReturn);
            cartGroup.position.z += Math.sin(pReturn * Math.PI) * 0.32;
            cartGroup.quaternion.slerpQuaternions(eject.cartStageQuat, _qShelfRest, pReturn);
            cartGroup.scale.setScalar(THREE.MathUtils.lerp(startScale, slot.shelfScale, pReturn));
            slot.rig.setHighlighted(pReturn < 0.7);
          }
        } else {
          // Disc consoles (PS1 / Sega Saturn): spin down -> lid opens -> CD returns to case -> lid closes -> case returns to shelf
          const disc = consoleRig.discGroup;
          const entryLocal = consoleRig.spindleEntryLocal;
          const seatedLocal = consoleRig.spindleSeatedLocal;

          if (t < 0.78) {
            consoleRig.setLidOpen(easeOutCubic(clamp01((t - 0.32) / 0.22)));
          } else {
            consoleRig.setLidOpen(1 - easeInOutCubic(clamp01((t - 0.78) / 0.22)));
          }

          if (t >= 0.35 && !eject.ejectSoundTriggered) {
            eject.ejectSoundTriggered = true;
            eject.recoilVel = 1.45;
            playConsoleEjectSound(eject.game.core, getMediaVisualKey(eject.game));
          }

          // Jewel case glides back in to receive the CD (0.44 – 0.68 s), then returns to shelf in Phase 3
          if (t < 0.44) {
            cartGroup.visible = false;
          } else if (t < 0.68) {
            const pCaseIn = easeOutCubic(clamp01((t - 0.44) / 0.24));
            cartGroup.visible = true;
            cartGroup.position.set(
              eject.discCasePos.x - (1 - pCaseIn) * 1.45,
              eject.discCasePos.y + (1 - pCaseIn) * 0.45,
              eject.discCasePos.z - (1 - pCaseIn) * 0.4
            );
            cartGroup.quaternion.copy(eject.discCaseQuat);
            cartGroup.scale.setScalar(THREE.MathUtils.lerp(0.01, 0.72 * eject.fitScale, pCaseIn));
          } else if (t < EJECT_PHASE2_END_SEC) {
            cartGroup.visible = true;
            cartGroup.position.copy(eject.discCasePos);
            cartGroup.quaternion.copy(eject.discCaseQuat);
            cartGroup.scale.setScalar(0.72 * eject.fitScale);
          } else {
            cartGroup.visible = true;
            _v4.set(slotWorldX, slotWorldY, slotWorldZ);
            cartGroup.position.lerpVectors(eject.discCasePos, _v4, pReturn);
            cartGroup.position.z += Math.sin(pReturn * Math.PI) * 0.32;
            cartGroup.quaternion.slerpQuaternions(eject.discCaseQuat, _qShelfRest, pReturn);
            cartGroup.scale.setScalar(THREE.MathUtils.lerp(0.72 * eject.fitScale, 1, pReturn));
            slot.rig.setHighlighted(pReturn < 0.7);
          }

          // CD lifts off spindle & arcs back into the open jewel case
          if (disc && entryLocal && seatedLocal) {
            if (t < 0.5) {
              disc.visible = true;
              disc.position.copy(seatedLocal);
              disc.scale.setScalar(1);
              const spinFactor = 1 - clamp01(t / 0.35);
              if (spinFactor > 0.01) {
                consoleRig.advanceDiscSpin(dt * spinFactor);
              }
            } else if (t < 0.66) {
              const pLift = easeOutCubic(clamp01((t - 0.5) / 0.16));
              disc.visible = true;
              disc.position.lerpVectors(seatedLocal, entryLocal, pLift);
              disc.scale.setScalar(1);
            } else if (t < 0.92) {
              const pFlyBack = easeInOutCubic(clamp01((t - 0.66) / 0.26));
              disc.visible = true;
              _v4.copy(eject.discCasePos);
              _v4.y += 0.68 * eject.fitScale;
              consoleRig.group.worldToLocal(_v4);

              disc.position.lerpVectors(entryLocal, _v4, pFlyBack);
              disc.position.y += Math.sin(pFlyBack * Math.PI) * 0.44;
              disc.rotation.set(0, (1 - pFlyBack) * Math.PI * 1.5, pFlyBack * (Math.PI * 0.46));
              disc.scale.setScalar(THREE.MathUtils.lerp(1, 0.58, pFlyBack));
            } else {
              disc.visible = false;
            }
          }
        }

        renderer.render(scene, camera);
        scheduleNextTick();
        return;
      }

      const selectedId = selectedIdRef.current;

      // 1. Hover raycast (only when pointer moved / games slid under cursor and no cartridge is open)
      if (!selectedId && !isPointerDown && pointerActiveRef.current && raycastDirtyRef.current) {
        raycastDirtyRef.current = false;
        _raycaster.layers.set(1);
        _raycaster.setFromCamera(_pointerNdc, camera);
        const hits = _raycaster.intersectObjects(visibleHitMeshes, false);
        const nextHover = pickVisibleHitGameId(hits);
        if (nextHover !== hoveredIdRef.current) {
          hoveredIdRef.current = nextHover;
          syncHoverCardDom(nextHover);
        }
        canvas.style.cursor = nextHover ? 'pointer' : 'grab';
      } else if (selectedId) {
        if (hoveredIdRef.current !== null) {
          hoveredIdRef.current = null;
          syncHoverCardDom(null);
        }
        if (!isPointerDown) {
          // Clearly signals clicking anywhere on the shelf returns the open cartridge
          canvas.style.cursor = 'pointer';
        }
      }

      // 2. Smooth per-tier horizontal game-list sliding + vertical bookcase scrolling (camera & cabinet X remain fixed at 0)
      let anyTierScrollingX = false;
      let slidUnderCursor = false;
      for (let t = 0; t < tiersRuntime.length; t += 1) {
        const tier = tiersRuntime[t];
        const prevX = tier.scrollX;
        tier.scrollX = THREE.MathUtils.damp(tier.scrollX, tier.targetScrollX, 9.5, dt);
        if (Math.abs(tier.scrollX - tier.targetScrollX) > 0.0005) {
          anyTierScrollingX = true;
        } else {
          tier.scrollX = tier.targetScrollX;
        }
        if (Math.abs(tier.scrollX - prevX) > 0.002) {
          slidUnderCursor = true;
        }
        tier.gamesGroup.position.x = -tier.scrollX;
      }

      const prevScrollY = scrollYRef.current;
      scrollYRef.current = THREE.MathUtils.damp(
        scrollYRef.current,
        targetScrollYRef.current,
        9.0,
        dt
      );
      if (Math.abs(scrollYRef.current - prevScrollY) > 0.002) {
        slidUnderCursor = true;
      }
      if (slidUnderCursor && !selectedId && !isPointerDown && pointerActiveRef.current) {
        raycastDirtyRef.current = true;
      }

      bookcaseGroup.position.x = 0;
      bookcaseGroup.position.y = scrollYRef.current;

      // Update tier/horizontal frustum culling & trigger lazy GLB/cover loading for newly visible tiers
      updateTierCulling();

      // 3. Dim background bookcase & pooled cartridge shells once per frame in O(6)
      const targetDim = selectedId ? 1 : 0;
      dimFactorRef.current = THREE.MathUtils.damp(dimFactorRef.current, targetDim, 7.5, dt);
      if (Math.abs(dimFactorRef.current - targetDim) < 0.0005) {
        dimFactorRef.current = targetDim;
      }
      const dim = dimFactorRef.current;

      cartridgePool.setShelfDim(dim);
      veilMat.opacity = dim * 0.62;
      veilMesh.visible = dim > 0.01;
      keyLight.intensity = THREE.MathUtils.lerp(SHELF_KEY_LIGHT_IDLE, SHELF_KEY_LIGHT_DIMMED, dim);
      hemiLight.intensity = THREE.MathUtils.lerp(
        SHELF_HEMI_LIGHT_IDLE,
        SHELF_HEMI_LIGHT_DIMMED,
        dim
      );
      inspectLight.intensity = dim * SHELF_INSPECT_LIGHT_MAX;

      // Position soft local under-shelf PointLights centered at x = 0 on the fixed cabinet
      const viewCenterLocalY = -bookcaseGroup.position.y;
      const activeTierLightIntensity = (1 - dim * 0.65) * 2.2;
      let nearestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < tierYs.length; i += 1) {
        const dist = Math.abs(tierYs[i] + 1.1 - viewCenterLocalY);
        if (dist < bestDist) {
          bestDist = dist;
          nearestIdx = i;
        }
      }

      if (tierYs.length <= shelfPointLights.length) {
        for (let i = 0; i < shelfPointLights.length; i += 1) {
          const pt = shelfPointLights[i];
          if (i < tierYs.length) {
            pt.position.set(0, tierYs[i] + TIER_STEP - 0.32, 0.85);
            pt.intensity =
              i === nearestIdx ? activeTierLightIntensity : activeTierLightIntensity * 0.55;
          } else {
            pt.intensity = 0;
          }
        }
      } else {
        const startIdx = Math.max(0, Math.min(tierYs.length - 3, nearestIdx - 1));
        for (let i = 0; i < 3; i += 1) {
          const pt = shelfPointLights[i];
          const tierIdx = startIdx + i;
          const ty = tierYs[tierIdx];
          pt.position.set(0, ty + TIER_STEP - 0.32, 0.85);
          pt.intensity =
            tierIdx === nearestIdx ? activeTierLightIntensity : activeTierLightIntensity * 0.55;
        }
      }

      // 4. Per-cartridge kinematic interpolation (hover pull-out + frustum-centered 90deg inspect)
      const vpW = Math.max(viewportWidthRef.current, 280);
      const vpH = Math.max(viewportHeightRef.current, 360);
      const isWide = vpW >= 768;

      // Keep inspected cartridge safely in front of veilMesh with generous camera distance
      const inspectDist = targetCameraZ <= 6.5 ? 3.8 : 4.35;
      const inspectWorldZ = targetCameraZ - inspectDist;
      const fovRad = THREE.MathUtils.degToRad(camera.fov);
      const visH = 2 * Math.tan(fovRad * 0.5) * inspectDist;
      const visW = visH * camera.aspect;

      let inspectWorldX = 0;
      let inspectCenterWorldY = 0;
      let maxAllowedW = visW * 0.72;
      let maxAllowedH = visH * 0.7;

      if (isWide) {
        // Reserve space for the right-hand HUD card and center cartridge cleanly in the remaining open area
        const hudReservePx = vpW >= 1024 ? 380 : 348;
        const freeFracX = Math.max(0.42, (vpW - hudReservePx) / vpW);
        const freeAreaW = visW * freeFracX;
        inspectWorldX = -((visW - freeAreaW) * 0.5);
        inspectCenterWorldY = 0;
        maxAllowedW = freeAreaW * 0.74;
        maxAllowedH = visH * 0.72;
      } else {
        // Mobile: HUD sits at bottom; center cartridge horizontally and in upper open area
        const hudReservePx = Math.min(240, vpH * 0.42);
        const freeFracY = Math.max(0.48, (vpH - hudReservePx) / vpH);
        const freeAreaH = visH * freeFracY;
        inspectWorldX = 0;
        inspectCenterWorldY = (visH - freeAreaH) * 0.5;
        maxAllowedW = visW * 0.76;
        maxAllowedH = freeAreaH * 0.76;
      }

      const hoverId = hoveredIdRef.current;
      const pointerTiltX = pointerActiveRef.current
        ? THREE.MathUtils.clamp(_pointerNdc.x, -1, 1)
        : 0;
      const pointerTiltY = pointerActiveRef.current
        ? THREE.MathUtils.clamp(_pointerNdc.y, -1, 1)
        : 0;

      // Idle sleep applies even when a cartridge is selected: once damping settles,
      // the loop stops at 0 FPS and wakes automatically on pointermove/click/keypress.
      let needsMoreFrames =
        raycastDirtyRef.current ||
        anyTierScrollingX ||
        Math.abs(scrollYRef.current - targetScrollYRef.current) > 0.0005 ||
        Math.abs(dim - targetDim) > 0.0005;

      for (let i = 0; i < slots.length; i += 1) {
        const slot = slots[i];
        const g = slot.rig.group;
        const isSelected = slot.rig.gameId === selectedId;
        const isHovered = !selectedId && slot.rig.gameId === hoverId;

        if (
          !slot.tier.visible &&
          !isSelected &&
          !isHovered &&
          g.position.x === slot.baseX &&
          g.position.y === slot.baseY &&
          g.position.z === slot.baseZ &&
          g.rotation.x === 0 &&
          g.rotation.y === SHELF_REST_ROTATION_Y &&
          g.rotation.z === 0 &&
          g.scale.x === slot.shelfScale
        ) {
          slot.rig.setHighlighted(false);
          slot.rig.setDimmed(dim);
          slot.rig.setCastShadow(false);
          continue;
        }

        let targetX = slot.baseX;
        let targetY = slot.baseY;
        let targetZ = slot.baseZ;
        let targetRotX = 0;
        let targetRotY = SHELF_REST_ROTATION_Y;
        let targetRotZ = 0;
        let targetScale = slot.shelfScale;

        if (isSelected) {
          // When rotated -90deg around Y, local `depth` (Z) becomes screen-horizontal width
          const fitScaleW = maxAllowedW / Math.max(0.5, slot.rig.depth);
          const fitScaleH = maxAllowedH / Math.max(0.5, slot.rig.height);
          targetScale = Math.min(fitScaleW, fitScaleH, slot.inspectScale);
          targetX = inspectWorldX - slot.tier.gamesGroup.position.x - bookcaseGroup.position.x;
          targetY =
            inspectCenterWorldY -
            slot.rig.height * targetScale * 0.5 -
            bookcaseGroup.position.y;
          targetZ = inspectWorldZ;
          targetRotY = -Math.PI / 2 + pointerTiltX * 0.22;
          targetRotX = -pointerTiltY * 0.12;
          targetRotZ = -pointerTiltX * 0.025;
          slot.rig.setHighlighted(true);
          slot.rig.setDimmed(0);
          slot.rig.setCastShadow(true);
        } else if (isHovered) {
          targetZ = slot.baseZ + 0.62;
          targetY = slot.baseY + 0.16;
          targetRotX = -0.05;
          targetRotY = SHELF_REST_ROTATION_Y + SHELF_HOVER_ROTATION_OFFSET_Y;
          targetScale = slot.shelfScale * 1.03;
          slot.rig.setHighlighted(true);
          slot.rig.setDimmed(0);
          slot.rig.setCastShadow(false);
        } else {
          slot.rig.setHighlighted(false);
          slot.rig.setDimmed(dim);
          slot.rig.setCastShadow(false);
        }

        const speed = isSelected ? 7.8 : 9.2;
        g.position.x = THREE.MathUtils.damp(g.position.x, targetX, speed, dt);
        g.position.y = THREE.MathUtils.damp(g.position.y, targetY, speed, dt);
        g.position.z = THREE.MathUtils.damp(g.position.z, targetZ, speed, dt);

        g.rotation.x = THREE.MathUtils.damp(g.rotation.x, targetRotX, speed, dt);
        g.rotation.y = THREE.MathUtils.damp(g.rotation.y, targetRotY, speed, dt);
        g.rotation.z = THREE.MathUtils.damp(g.rotation.z, targetRotZ, speed, dt);

        const nextScale = THREE.MathUtils.damp(g.scale.x, targetScale, speed, dt);
        g.scale.setScalar(nextScale);

        if (!needsMoreFrames) {
          const moving =
            Math.abs(g.position.x - targetX) > 0.0005 ||
            Math.abs(g.position.y - targetY) > 0.0005 ||
            Math.abs(g.position.z - targetZ) > 0.0005 ||
            Math.abs(g.rotation.x - targetRotX) > 0.0005 ||
            Math.abs(g.rotation.y - targetRotY) > 0.0005 ||
            Math.abs(g.rotation.z - targetRotZ) > 0.0005 ||
            Math.abs(nextScale - targetScale) > 0.0005;
          if (moving) {
            needsMoreFrames = true;
          } else {
            g.position.set(targetX, targetY, targetZ);
            g.rotation.set(targetRotX, targetRotY, targetRotZ);
            g.scale.setScalar(targetScale);
          }
        }
      }

      if (!needsMoreFrames) {
        scrollYRef.current = targetScrollYRef.current;
        bookcaseGroup.position.x = 0;
        bookcaseGroup.position.y = scrollYRef.current;
      }

      renderer.render(scene, camera);
      if (needsMoreFrames) {
        scheduleNextTick();
      }
    };

    sceneApiRef.current = {
      rebuildBookcase,
      nudgeTierScrollX,
      nudgeActiveTierScrollX,
      nudgeScrollY,
      syncTierArrows,
      focusGameX,
      preloadConsole,
      startLaunch,
      skipLaunch,
      startEject,
      skipEject,
      wakeLoop,
      pauseLoop: cancelScheduledTick,
      resumeLoopIfNeeded: () => {
        if (pendingResizeOnResume && !pausedRef.current && !disposed) {
          pendingResizeOnResume = false;
          const rect = container.getBoundingClientRect();
          applyContainerSize(rect.width, rect.height);
        }
        wakeLoop();
      },
    };

    rebuildBookcase(gamesListRef.current);
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    if (!pausedRef.current) {
      wakeLoop();
    }

    return () => {
      const interruptedLaunchGame = activeLaunch?.game ?? pendingLaunchGame;
      const interruptedEject = Boolean(activeEject || pendingEjectGame);

      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      cancelScheduledTick();
      disposeLaunchSequence(false);
      disposeEjectSequence(false);
      sceneApiRef.current = null;
      resizeObserver.disconnect();

      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);

      disposeDynamicBookcase();
      for (const rig of consoleRigCache.values()) {
        if (rig.group.parent === scene) {
          scene.remove(rig.group);
        }
        rig.dispose();
      }
      consoleRigCache.clear();
      consoleRigPromises.clear();

      cartridgePool.dispose();
      plaquePool.dispose();
      disposeSharedDracoLoader();

      for (const g of staticGeos) g.dispose();
      for (const m of staticMats) m.dispose();
      for (const t of staticTextures) t.dispose();
      envTexture.dispose();
      envTarget.dispose();
      scene.environment = null;
      renderer.dispose();

      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }

      // Never leave parent launchState deadlocked if 3D shelf unmounts mid-transition
      if (interruptedLaunchGame) {
        onLaunchGameRef.current(interruptedLaunchGame);
      } else if (interruptedEject) {
        onEjectCompleteRef.current?.();
      }
    };
    // Mount WebGL renderer once (and cleanly reinitialize on `webglcontextrestored` / manual retry);
    // game list updates sync via `sceneApiRef`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglRestartNonce]);

  // Sync filtered games onto stacked platform shelves without recreating WebGL context
  const initialGamesSyncedRef = useRef(false);
  useEffect(() => {
    if (!initialGamesSyncedRef.current) {
      initialGamesSyncedRef.current = true;
      return;
    }
    sceneApiRef.current?.rebuildBookcase(games);
  }, [games]);

  // Reposition freshly mounted per-shelf scroll arrow buttons whenever visibility or platform list changes
  useEffect(() => {
    sceneApiRef.current?.syncTierArrows();
  }, [selectedGameId, isAnimatingTransition, platformTiers, canScrollX, canScrollY]);

  const handleRetryWebgl = useCallback(() => {
    setWebglError(null);
    setWebglRestartNonce((n) => n + 1);
  }, []);

  const selectedMeta = selectedGame ? PLATFORM_META_BY_NAME[selectedGame.platform] : null;

  return (
    <section
      ref={sectionRef}
      aria-label="Интерактивная 3D-полка картриджей"
      onPointerLeave={() => {
        if (hoveredTierPlatformRef.current !== null) {
          hoveredTierPlatformRef.current = null;
          sceneApiRef.current?.syncTierArrows();
        }
      }}
      className="relative rounded-2xl border border-white/[0.09] bg-[#09090E] overflow-hidden select-none focus-within:ring-2 focus-within:ring-[#D4A853]/50"
    >
      {/* Dedicated Three.js mount container (kept mounted during WebGL context loss so webglcontextrestored fires) */}
      <div
        ref={mountRef}
        className="w-full h-[552px] sm:h-[624px] lg:h-[672px]"
      />

      {/* WebGL error / context-lost overlay rendered ON TOP of the mounted canvas container */}
      {webglError && (
        <div
          role="alert"
          className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#141419]/96 p-8 text-center space-y-3"
        >
          <p className="font-display text-lg text-[#F5F3EE]">3D-полка временно недоступна</p>
          <p className="text-sm text-[#9A968E] max-w-md">{webglError}</p>
          <button
            type="button"
            onClick={handleRetryWebgl}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl border border-[#D4A853]/45 bg-[#1C1B22] text-xs font-semibold text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Перезапустить 3D</span>
          </button>
        </div>
      )}

      {/* Indicator while fetching an uncached 3D console model before the launch animation starts */}
      {isLoadingConsole && isInserting && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#09090E]/55"
        >
          <div className="flex items-center gap-3 rounded-2xl border border-[#D4A853]/35 bg-[#121218]/95 px-5 py-3.5 shadow-2xl">
            <div className="w-5 h-5 rounded-full border-2 border-[#D4A853]/25 border-t-[#D4A853] animate-spin shrink-0" />
            <span className="text-sm font-medium text-[#F5F3EE]">Загружаем консоль…</span>
          </div>
        </div>
      )}

      {/* Imperative CRT television power-on/off beam & phosphor overlay (updated in RAF, zero setState) */}
      <div
        ref={crtOverlayRef}
        aria-hidden="true"
        onClick={isAnimatingTransition ? handleSkipLaunch : undefined}
        style={{ opacity: 0 }}
        className={`absolute inset-0 flex items-center justify-center overflow-hidden z-10 ${
          isAnimatingTransition ? 'cursor-pointer' : 'pointer-events-none'
        }`}
      >
        <div
          ref={crtBeamRef}
          style={{
            opacity: 0,
            transform: 'scale(0.02, 0.012)',
            boxShadow: '0 0 36px 10px rgba(255, 255, 255, 0.85), 0 0 80px 20px rgba(186, 230, 253, 0.55)',
          }}
          className="w-full h-full bg-[#F8FAFC] origin-center will-change-transform"
        />
        <div
          ref={crtScanlinesRef}
          style={{
            opacity: 0,
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(0,0,0,0.28) 0px, rgba(0,0,0,0.28) 1px, transparent 1px, transparent 4px)',
          }}
          className="pointer-events-none absolute inset-0"
        />
      </div>

      {/* Skip control during 3D console insertion / ejection animation */}
      {isAnimatingTransition && (
        <div className="absolute right-4 bottom-14 z-20 flex items-center gap-2">
          <button
            type="button"
            onClick={handleSkipLaunch}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-xl border border-white/20 bg-[#121218]/94 text-xs font-semibold text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] transition-colors shadow-xl cursor-pointer"
          >
            <FastForward className="w-3.5 h-3.5 shrink-0" />
            <span>Пропустить</span>
          </button>
        </div>
      )}

      {/* Dedicated per-shelf horizontal scroll arrows (positioned imperatively to each shelf's 3D Y center) */}
      {!selectedGame &&
        !isAnimatingTransition &&
        platformTiers.map(({ meta }) => {
          const registerBtn =
            (side: 'left' | 'right') => (el: HTMLButtonElement | null) => {
              const existing = tierArrowRefs.current.get(meta.platform) ?? {
                left: null,
                right: null,
              };
              existing[side] = el;
              if (existing.left || existing.right) {
                tierArrowRefs.current.set(meta.platform, existing);
              } else {
                tierArrowRefs.current.delete(meta.platform);
              }
            };
          return (
            <React.Fragment key={meta.platform}>
              <button
                ref={registerBtn('left')}
                type="button"
                onClick={() => handleScrollTierX(meta.platform, -1)}
                onMouseEnter={() => {
                  hoveredTierPlatformRef.current = meta.platform;
                  sceneApiRef.current?.syncTierArrows();
                }}
                aria-label={`Прокрутить полку ${meta.platform} влево`}
                title={`Прокрутить полку ${meta.platform} влево`}
                style={{ opacity: 0, pointerEvents: 'none', top: '-999px' }}
                className="absolute left-3 z-[5] -translate-y-1/2 w-10 h-10 rounded-xl border border-white/15 bg-[#121218]/92 text-[#F5F3EE] hover:border-[#D4A853]/70 hover:text-[#D4A853] flex items-center justify-center shadow-lg transition-[opacity,border-color,color] duration-150 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                ref={registerBtn('right')}
                type="button"
                onClick={() => handleScrollTierX(meta.platform, 1)}
                onMouseEnter={() => {
                  hoveredTierPlatformRef.current = meta.platform;
                  sceneApiRef.current?.syncTierArrows();
                }}
                aria-label={`Прокрутить полку ${meta.platform} вправо`}
                title={`Прокрутить полку ${meta.platform} вправо`}
                style={{ opacity: 0, pointerEvents: 'none', top: '-999px', right: '12px' }}
                className="absolute z-[5] -translate-y-1/2 w-10 h-10 rounded-xl border border-white/15 bg-[#121218]/92 text-[#F5F3EE] hover:border-[#D4A853]/70 hover:text-[#D4A853] flex items-center justify-center shadow-lg transition-[opacity,border-color,color] duration-150 cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </React.Fragment>
          );
        })}

      {/* Vertical shelf navigation buttons when multiple platform shelves stack */}
      {!selectedGame && !isAnimatingTransition && canScrollY && (
        <div className="absolute right-3 top-3 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => handleScrollY(-1)}
            aria-label="Полка выше"
            className="w-9 h-9 rounded-xl border border-white/15 bg-[#121218]/92 text-[#F5F3EE] hover:border-[#D4A853]/60 hover:text-[#D4A853] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleScrollY(1)}
            aria-label="Полка ниже"
            className="w-9 h-9 rounded-xl border border-white/15 bg-[#121218]/92 text-[#F5F3EE] hover:border-[#D4A853]/60 hover:text-[#D4A853] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Hover preview HUD card in the exact right-hand slot (imperative DOM update, zero setState in RAF) */}
      <div
        aria-live="polite"
        className="pointer-events-none absolute inset-x-3 bottom-3 md:inset-x-auto md:right-5 md:top-1/2 md:bottom-auto md:-translate-y-1/2 md:w-[320px] lg:w-[350px]"
      >
        <div
          ref={hoverCardRef}
          style={{ opacity: 0, transform: 'translateY(6px)' }}
          className="rounded-2xl border border-white/15 bg-[#121218]/94 p-5 shadow-2xl space-y-2.5 transition-[opacity,transform] duration-150 ease-out"
        >
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#9A968E]">
            <span ref={hoverPlatformRef} className="font-semibold" />
            <span ref={hoverMetaRef} className="font-mono tabular-nums" />
          </div>
          <h3
            ref={hoverTitleRef}
            className="font-display text-2xl font-semibold text-[#F5F3EE] leading-tight"
          />
          <p
            ref={hoverDescRef}
            className="text-xs sm:text-sm text-[#A7A39A] leading-relaxed line-clamp-3"
          />
          <div className="pt-2 border-t border-white/[0.08] text-[11px] font-mono text-[#D4A853]">
            Нажмите на картридж, чтобы достать
          </div>
        </div>
      </div>

      {/* Left / Right game switcher arrows within the same platform shelf while a cartridge is open */}
      {selectedGame && !isAnimatingTransition && selectedShelfGames.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => handleStepOnShelf(-1)}
            aria-label="Предыдущая игра на этой полке"
            className="absolute left-3 top-[34%] md:top-1/2 -translate-y-1/2 w-11 h-11 rounded-xl border border-[#D4A853]/35 bg-[#121218]/94 text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] flex items-center justify-center shadow-lg transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => handleStepOnShelf(1)}
            aria-label="Следующая игра на этой полке"
            className="absolute right-3 md:right-[356px] lg:right-[386px] top-[34%] md:top-1/2 -translate-y-1/2 w-11 h-11 rounded-xl border border-[#D4A853]/35 bg-[#121218]/94 text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] flex items-center justify-center shadow-lg transition-colors cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </>
      )}

      {/* Selected cartridge inspection HUD (solid dark surface — no backdrop-blur over WebGL) */}
      {selectedGame && selectedMeta && !isAnimatingTransition && (
        <aside
          aria-label={`Выбранная игра: ${selectedGame.title}`}
          className="absolute inset-x-3 bottom-3 md:inset-x-auto md:right-5 md:top-1/2 md:bottom-auto md:-translate-y-1/2 md:w-[320px] lg:w-[350px] rounded-2xl border border-[#D4A853]/40 bg-[#121218]/96 p-5 shadow-2xl space-y-4"
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9A968E]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold" style={{ color: selectedMeta.accentHex }}>
                  {selectedGame.platform}
                </span>
                {selectedGame.romSet && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[#D4D0C8]">{selectedGame.romSet}</span>
                  </>
                )}
                {typeof selectedGame.year === 'number' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{selectedGame.year}</span>
                  </>
                )}
                {typeof selectedGame.sizeMB === 'number' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{selectedGame.sizeMB} МБ</span>
                  </>
                )}
              </div>
              {selectedShelfGames.length > 1 && selectedShelfIndex >= 0 && (
                <span className="font-mono tabular-nums text-[11px] text-[#D4A853]">
                  {selectedShelfIndex + 1} / {selectedShelfGames.length}
                </span>
              )}
            </div>

            <h2 className="font-display text-2xl font-semibold text-[#F5F3EE] leading-tight">
              {selectedGame.title}
            </h2>

            {selectedGame.description && (
              <p className="text-xs sm:text-sm text-[#A7A39A] leading-relaxed">
                {selectedGame.description}
              </p>
            )}

            {((selectedGame.maxPlayers ?? 1) >= 2 ||
              (selectedGame.netplaySupported === true &&
                isNetplayCapableCore(selectedGame.core))) && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {(selectedGame.maxPlayers ?? 1) >= 2 && (
                  <span
                    title="Локально за одним ПК / 2 геймпада"
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#D4A853]/35 bg-[#D4A853]/10 px-2.5 py-1 text-[11px] font-medium text-[#E9CA86]"
                  >
                    <Users className="w-3.5 h-3.5 text-[#D4A853] shrink-0" aria-hidden="true" />
                    <span>
                      {(selectedGame.maxPlayers ?? 1) > 2
                        ? `До ${selectedGame.maxPlayers} игроков`
                        : '2 игрока'}
                    </span>
                  </span>
                )}
                {selectedGame.netplaySupported === true &&
                  isNetplayCapableCore(selectedGame.core) && (
                    <span
                      title="Совместная игра по сети через P2P WebRTC-комнату"
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#34D399]/35 bg-[#34D399]/10 px-2.5 py-1 text-[11px] font-medium text-[#6EE7B7]"
                    >
                      <Globe className="w-3.5 h-3.5 text-[#34D399] shrink-0" aria-hidden="true" />
                      <span>Онлайн (P2P)</span>
                    </span>
                  )}
              </div>
            )}

            {selectedMeta.performanceWarning && (
              <p className="rounded-lg border border-[#EF4444]/30 bg-[#1B1214]/90 px-3 py-2 text-[11px] leading-snug text-[#FCA5A5]">
                {selectedMeta.performanceWarning}
              </p>
            )}
          </div>

          <div className="pt-2 border-t border-white/[0.08] flex flex-col sm:flex-row md:flex-col gap-2.5">
            <button
              type="button"
              onClick={() => handlePlaySelected(selectedGame)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#D4A853] text-[#0B0B0E] text-sm font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current shrink-0" />
              <span>Играть</span>
            </button>

            {(selectedGame.maxPlayers ?? 1) >= 2 && onCreateRoom && (
              <button
                type="button"
                onClick={() => onCreateRoom(selectedGame)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 text-sm font-semibold hover:bg-emerald-500/25 transition-colors cursor-pointer"
              >
                <Radio className="w-4 h-4 shrink-0 text-emerald-300" />
                <span>Создать комнату</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleReturnToShelf}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-white/15 bg-[#191922] text-[#F5F3EE] text-sm font-medium hover:border-[#D4A853]/50 hover:text-[#D4A853] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>Убрать на полку</span>
            </button>
          </div>
        </aside>
      )}

      {/* Compact bottom status & interaction hint bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t border-white/[0.07] bg-[#0F0F16] text-xs text-[#9A968E]">
        <span>
          Полок:{' '}
          <strong className="font-mono tabular-nums text-[#D4A853]">{tierCount}</strong>
          {' · '}
          Игр:{' '}
          <strong className="font-mono tabular-nums text-[#F5F3EE]">{games.length}</strong>
        </span>
        <span className="text-[#7E7A72]">
          {isEjecting
            ? 'Клик в любом месте, Space или Esc — сразу вернуться на полку'
            : isInserting
              ? 'Клик в любом месте, Space или Esc — пропустить заставку'
              : selectedGame
                ? selectedShelfGames.length > 1
                  ? 'Стрелки ← / → переключают игры на этой полке · Клик по полке убирает картридж'
                  : 'Нажмите в любом месте на полке, чтобы убрать картридж обратно'
                : `Наведите на картридж · Кликните, чтобы достать${
                    canScrollY || canScrollX ? ' · Листайте полки колёсиком или мышью' : ''
                  }`}
        </span>
      </div>
    </section>
  );
}
