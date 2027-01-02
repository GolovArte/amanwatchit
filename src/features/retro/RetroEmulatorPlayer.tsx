import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Cloud,
  Coins,
  Copy,
  Globe,
  HelpCircle,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import type { RetroRewardsSettingsDTO } from '../../types';
import {
  PLATFORM_META_BY_NAME,
  buildEmulatorPlayerUrl,
  isEmulatorIframeMessage,
  resolveGameBiosPath,
  validateGameRomPath,
  type RetroGameEntry,
} from './emulatorConfig';
import {
  buildRoomInviteUrl,
  getRtcIceServers,
  type RetroRoomDTO,
  type RoomsServerMessage,
} from './webrtcConfig';
import {
  CLOUD_SAVE_MAX_TOTAL,
  CloudSaveApiError,
  deleteCloudSaveState,
  downloadCloudSaveState,
  listCloudSaveStates,
  uploadCloudSaveState,
  type CloudSaveStateMeta,
} from './cloudSaveApi';
import { RetroCloudSavesPanel, type CloudSaveFeedback } from './RetroCloudSavesPanel';
import { RetroGameControlsCard, type ControlsViewTab } from './RetroGameControlsCard';
import type { ConnectedGamepadInfo } from './useConnectedGamepads';
import {
  extractPressedControllerElements,
  type ControllerElementId,
} from './gamepadDiagramMapping';
import {
  GAMEPAD_PAUSE_STORAGE_KEY,
  GAMEPAD_PAUSE_UPDATED_EVENT,
  GamepadBindingCaptureSession,
  GamepadPauseDetector,
  buildGamepadBindingKey,
  clearGamepadPauseBinding,
  loadStoredGamepadPauseBindings,
  saveGamepadPauseBinding,
  selectFreshestGamepadSnapshot,
  type GamepadPauseBinding,
} from './gamepadPause';
import { notifyControlsBindingUpdated, type ControlButtonKey } from '../../data/gameControls';

export interface RetroEmulatorPlayerProps {
  game: RetroGameEntry;
  gamepads: readonly ConnectedGamepadInfo[];
  hiddenBehindIntro?: boolean;
  backLabel?: string;
  hostRoom?: RetroRoomDTO | null;
  onCreateHostRoom?: () => void;
  onCloseHostRoom?: () => void;
  sendRoomSignal?: (payload: Record<string, unknown>) => boolean;
  subscribeRoomSignal?: (
    listener: (msg: RoomsServerMessage) => void,
    options?: { replayRoomId?: string }
  ) => () => void;
  onEmulatorReady?: () => void;
  onEmulatorError?: (message: string) => void;
  onBack: () => void;
}

type PlayerLoadState = 'checking' | 'loading' | 'ui-mounted' | 'ready' | 'error';

function isAbortError(err: unknown): boolean {
  return (
    (typeof DOMException !== 'undefined' &&
      err instanceof DOMException &&
      err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

const HEARTBEAT_INTERVAL_MS = 30_000;

interface PlaytimeRewardTrackerState {
  settings: RetroRewardsSettingsDTO;
  activeSeconds: number;
  sessionCoinsAwarded: number;
  todayEarnedCoins: number;
  dailyCapCoins: number;
  nextRewardInSeconds: number;
}

function formatCountdownClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Isolated EmulatorJS console screen.
 * Mounts `/emulator/player.html` inside a dedicated <iframe> as soon as a game launch begins
 * (initially hidden behind the 3D console animation) and unmounts cleanly on exit or restart.
 */
export const RetroEmulatorPlayer: React.FC<RetroEmulatorPlayerProps> = ({
  game,
  gamepads,
  hiddenBehindIntro = false,
  backLabel = 'Назад к списку',
  hostRoom = null,
  onCreateHostRoom,
  onCloseHostRoom,
  sendRoomSignal,
  subscribeRoomSignal,
  onEmulatorReady,
  onEmulatorError,
  onBack,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const iframeRespondedRef = useRef(false);
  const hiddenBehindIntroRef = useRef(hiddenBehindIntro);
  const onEmulatorReadyRef = useRef(onEmulatorReady);
  const onEmulatorErrorRef = useRef(onEmulatorError);
  const sendRoomSignalRef = useRef(sendRoomSignal);
  const hostRoomRef = useRef(hostRoom);

  useEffect(() => {
    hiddenBehindIntroRef.current = hiddenBehindIntro;
  }, [hiddenBehindIntro]);

  useEffect(() => {
    onEmulatorReadyRef.current = onEmulatorReady;
  }, [onEmulatorReady]);

  useEffect(() => {
    onEmulatorErrorRef.current = onEmulatorError;
  }, [onEmulatorError]);

  useEffect(() => {
    sendRoomSignalRef.current = sendRoomSignal;
  }, [sendRoomSignal]);

  useEffect(() => {
    hostRoomRef.current = hostRoom;
  }, [hostRoom]);

  const { user, updateBalanceLocal } = useAuth();
  const queryClient = useQueryClient();
  const [sessionNonce, setSessionNonce] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showMultiplayerGuide, setShowMultiplayerGuide] = useState(false);
  const [showCloudPanel, setShowCloudPanel] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [hostStreamError, setHostStreamError] = useState<string | null>(null);
  const [liveEmulatorControls, setLiveEmulatorControls] = useState<Partial<
    Record<ControlButtonKey, string>
  > | null>(null);
  const [liveEmulatorGamepadControls, setLiveEmulatorGamepadControls] = useState<Partial<
    Record<string, string | number>
  > | null>(null);
  const [pressedControllerElements, setPressedControllerElements] = useState<ControllerElementId[]>(
    []
  );
  const activeControlsTabRef = useRef<ControlsViewTab>('keyboard');
  const lastPressedElementsKeyRef = useRef<string>('');
  const handleActiveControlsTabChange = useCallback((tab: ControlsViewTab) => {
    activeControlsTabRef.current = tab;
    if (tab === 'keyboard' && lastPressedElementsKeyRef.current !== '') {
      lastPressedElementsKeyRef.current = '';
      setPressedControllerElements([]);
    }
  }, []);
  const linkCopiedTimerRef = useRef<number | null>(null);
  const guideAnchorRef = useRef<HTMLDivElement | null>(null);
  const cloudAnchorRef = useRef<HTMLDivElement | null>(null);

  const [cloudStates, setCloudStates] = useState<CloudSaveStateMeta[]>([]);
  const [cloudTotalUsed, setCloudTotalUsed] = useState(0);
  const [cloudMaxTotal, setCloudMaxTotal] = useState(CLOUD_SAVE_MAX_TOTAL);
  const [cloudLoadingList, setCloudLoadingList] = useState(false);
  const [cloudBusyAction, setCloudBusyAction] = useState<string | null>(null);
  const [cloudFeedback, setCloudFeedback] = useState<CloudSaveFeedback | null>(null);

  const [playtimeTracker, setPlaytimeTracker] = useState<PlaytimeRewardTrackerState | null>(null);
  const [rewardToast, setRewardToast] = useState<{ id: number; amount: number } | null>(null);
  const activePlaySessionIdRef = useRef<string | null>(null);
  const rewardToastTimerRef = useRef<number | null>(null);

  const [isEmulatorPaused, setIsEmulatorPaused] = useState(false);
  const [pauseToast, setPauseToast] = useState<{ id: number; paused: boolean } | null>(null);
  const pauseToastTimerRef = useRef<number | null>(null);
  const [storedPauseBindings, setStoredPauseBindings] = useState<
    Record<string, GamepadPauseBinding>
  >(() => loadStoredGamepadPauseBindings());
  const [captureTargetDeviceKey, setCaptureTargetDeviceKey] = useState<string | null>(null);
  const [capturePreviewButtons, setCapturePreviewButtons] = useState<number[]>([]);

  const storedPauseBindingsRef = useRef(storedPauseBindings);
  const captureTargetDeviceKeyRef = useRef<string | null>(captureTargetDeviceKey);
  const captureSessionRef = useRef<GamepadBindingCaptureSession | null>(null);
  const capturePreviewKeyRef = useRef<string>('');
  const pauseDetectorRef = useRef<GamepadPauseDetector>(new GamepadPauseDetector());

  useEffect(() => {
    storedPauseBindingsRef.current = storedPauseBindings;
    pauseDetectorRef.current.markNeedsRebaseline();
  }, [storedPauseBindings]);

  useEffect(() => {
    captureTargetDeviceKeyRef.current = captureTargetDeviceKey;
  }, [captureTargetDeviceKey]);

  const showPauseNotification = useCallback((paused: boolean) => {
    if (pauseToastTimerRef.current !== null) {
      window.clearTimeout(pauseToastTimerRef.current);
    }
    setPauseToast({ id: Date.now(), paused });
    pauseToastTimerRef.current = window.setTimeout(() => {
      pauseToastTimerRef.current = null;
      setPauseToast(null);
    }, 1700);
  }, []);

  const handleStartCapturePauseBinding = useCallback((deviceKey: string) => {
    captureSessionRef.current = new GamepadBindingCaptureSession(deviceKey);
    capturePreviewKeyRef.current = '';
    setCapturePreviewButtons([]);
    setCaptureTargetDeviceKey(deviceKey);
    pauseDetectorRef.current.markNeedsRebaseline();
  }, []);

  const handleCancelCapturePauseBinding = useCallback(() => {
    captureSessionRef.current = null;
    capturePreviewKeyRef.current = '';
    setCapturePreviewButtons([]);
    setCaptureTargetDeviceKey(null);
    pauseDetectorRef.current.markNeedsRebaseline();
  }, []);

  const handleSavePauseBinding = useCallback(
    (id: string, mapping: string, buttons: readonly number[]) => {
      saveGamepadPauseBinding(id, mapping, buttons);
      setStoredPauseBindings(loadStoredGamepadPauseBindings());
      captureSessionRef.current = null;
      capturePreviewKeyRef.current = '';
      setCapturePreviewButtons([]);
      setCaptureTargetDeviceKey(null);
      pauseDetectorRef.current.markNeedsRebaseline();
    },
    []
  );

  const handleClearPauseBinding = useCallback((id: string, mapping: string) => {
    clearGamepadPauseBinding(id, mapping);
    setStoredPauseBindings(loadStoredGamepadPauseBindings());
    pauseDetectorRef.current.markNeedsRebaseline();
  }, []);

  const pendingStateRequestsRef = useRef<
    Map<
      string,
      {
        resolve: (value: ArrayBuffer | undefined) => void;
        reject: (err: Error) => void;
        timer: number;
      }
    >
  >(new Map());

  const pendingActivityRequestsRef = useRef<
    Map<
      string,
      {
        resolve: (value: { hasInputActivity: boolean; frameHash: string }) => void;
        timer: number;
      }
    >
  >(new Map());

  const supportsMultiplayerRoom = (game.maxPlayers ?? 1) >= 2;

  useEffect(() => {
    if (!showMultiplayerGuide && !showCloudPanel) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowMultiplayerGuide(false);
        setShowCloudPanel(false);
      }
    };
    const handlePointerDown = (event: MouseEvent) => {
      if (
        showMultiplayerGuide &&
        guideAnchorRef.current &&
        event.target instanceof Node &&
        !guideAnchorRef.current.contains(event.target)
      ) {
        setShowMultiplayerGuide(false);
      }
      if (
        showCloudPanel &&
        cloudAnchorRef.current &&
        event.target instanceof Node &&
        !cloudAnchorRef.current.contains(event.target)
      ) {
        setShowCloudPanel(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [showMultiplayerGuide, showCloudPanel]);

  const cloudAbortRef = useRef<AbortController | null>(null);

  const getCloudAbortSignal = useCallback((): AbortSignal => {
    if (!cloudAbortRef.current || cloudAbortRef.current.signal.aborted) {
      cloudAbortRef.current = new AbortController();
    }
    return cloudAbortRef.current.signal;
  }, []);

  const abortCloudRequests = useCallback(() => {
    if (cloudAbortRef.current) {
      cloudAbortRef.current.abort();
      cloudAbortRef.current = null;
    }
  }, []);

  const refreshCloudStates = useCallback(async () => {
    if (!user) {
      setCloudStates([]);
      setCloudTotalUsed(0);
      return;
    }
    const signal = getCloudAbortSignal();
    setCloudLoadingList(true);
    try {
      const data = await listCloudSaveStates(undefined, signal);
      if (signal.aborted) return;
      setCloudStates(data.states);
      setCloudTotalUsed(data.totalUsed);
      setCloudMaxTotal(data.maxTotal);
    } catch (err) {
      if (signal.aborted || isAbortError(err)) return;
      if (err instanceof CloudSaveApiError && err.status === 401) {
        setCloudStates([]);
        setCloudTotalUsed(0);
      } else {
        setCloudFeedback({
          type: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Не удалось загрузить список облачных сохранений.',
        });
      }
    } finally {
      if (!signal.aborted) {
        setCloudLoadingList(false);
      }
    }
  }, [user, getCloudAbortSignal]);

  useEffect(() => {
    if (!user) {
      abortCloudRequests();
      setCloudStates([]);
      setCloudTotalUsed(0);
      setShowCloudPanel(false);
      return;
    }
    void refreshCloudStates();
  }, [user, refreshCloudStates, abortCloudRequests]);

  // Clear inline feedback and abort stale cloud requests when switching games or unmounting
  useEffect(() => {
    setCloudFeedback(null);
    return () => {
      abortCloudRequests();
    };
  }, [game.id, abortCloudRequests]);

  const romValidation = useMemo(
    () => validateGameRomPath(game.core, game.romPath, game.romSet),
    [game.core, game.romPath, game.romSet]
  );

  const [loadState, setLoadState] = useState<PlayerLoadState>(() =>
    romValidation.ok ? 'checking' : 'error'
  );
  const loadStateRef = useRef<PlayerLoadState>(loadState);
  useEffect(() => {
    loadStateRef.current = loadState;
  }, [loadState]);
  const [errorMessage, setErrorMessage] = useState<string | null>(() =>
    romValidation.ok ? null : romValidation.reason
  );
  const [statusDetail, setStatusDetail] = useState<string>('Проверяем файл игры на сервере…');

  const platformMeta = PLATFORM_META_BY_NAME[game.platform];
  const resolvedBiosPath = useMemo(() => resolveGameBiosPath(game), [game]);

  const iframeSrc = useMemo(() => {
    if (!romValidation.ok) return null;
    return buildEmulatorPlayerUrl(game, { sessionNonce });
  }, [game, romValidation.ok, sessionNonce]);

  // Reset status when switching game or restarting
  useEffect(() => {
    if (!romValidation.ok) {
      setLoadState('error');
      setErrorMessage(romValidation.reason);
      onEmulatorErrorRef.current?.(romValidation.reason);
      return;
    }
    setLoadState('checking');
    setErrorMessage(null);
    setStatusDetail('Проверяем файл игры на сервере…');
  }, [game.id, romValidation, sessionNonce]);

  // Focus iframe cleanly once the 3D launch overlay reveals the live game
  useEffect(() => {
    if (!hiddenBehindIntro && (loadState === 'ready' || loadState === 'ui-mounted')) {
      try {
        iframeRef.current?.focus();
      } catch {
        // Ignore focus restrictions
      }
    }
  }, [hiddenBehindIntro, loadState]);

  // Receive status, EJS_READY, and error updates strictly from our same-origin emulator iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      if (!isEmulatorIframeMessage(event.data)) return;
      iframeRespondedRef.current = true;

      if (event.data.type === 'EJS_READY') {
        setLoadState('ready');
        setErrorMessage(null);
        onEmulatorReadyRef.current?.();
        if (!hiddenBehindIntroRef.current) {
          try {
            iframeRef.current?.focus();
          } catch {
            // Ignore focus restrictions
          }
        }
      } else if (event.data.type === 'EJS_ERROR') {
        const msg =
          event.data.message ||
          'Файл игры не найден на сервере или не поддерживается выбранным ядром.';
        setLoadState('error');
        setErrorMessage(msg);
        onEmulatorErrorRef.current?.(msg);
      } else if (event.data.type === 'retro-emulator:status') {
        const nextStatus = event.data.status;
        if (nextStatus === 'ui-mounted') {
          setLoadState((prev) => (prev === 'ready' ? prev : 'ui-mounted'));
        } else if (nextStatus === 'ready') {
          setLoadState('ready');
          setErrorMessage(null);
          if (!hiddenBehindIntroRef.current) {
            try {
              iframeRef.current?.focus();
            } catch {
              // Ignore focus restrictions
            }
          }
        } else {
          setLoadState((prev) =>
            prev === 'ready' || prev === 'ui-mounted' ? prev : nextStatus
          );
        }
        if (event.data.detail) {
          setStatusDetail(event.data.detail);
        }
      } else if (event.data.type === 'retro-emulator:error') {
        setLoadState('error');
        setErrorMessage(event.data.message);
        onEmulatorErrorRef.current?.(event.data.message);
      } else if (event.data.type === 'EJS_STATE_DATA') {
        const pending = pendingStateRequestsRef.current.get(event.data.requestId);
        if (pending) {
          window.clearTimeout(pending.timer);
          pendingStateRequestsRef.current.delete(event.data.requestId);
          pending.resolve(event.data.buffer);
        }
      } else if (event.data.type === 'EJS_STATE_LOADED') {
        const pending = pendingStateRequestsRef.current.get(event.data.requestId);
        if (pending) {
          window.clearTimeout(pending.timer);
          pendingStateRequestsRef.current.delete(event.data.requestId);
          pending.resolve(undefined);
        }
      } else if (event.data.type === 'EJS_STATE_ERROR') {
        const pending = pendingStateRequestsRef.current.get(event.data.requestId);
        if (pending) {
          window.clearTimeout(pending.timer);
          pendingStateRequestsRef.current.delete(event.data.requestId);
          pending.reject(
            new Error(event.data.error || 'Эмулятор не смог обработать состояние игры.')
          );
        }
      } else if (event.data.type === 'EJS_ACTIVITY_SAMPLE') {
        const pending = pendingActivityRequestsRef.current.get(event.data.requestId);
        if (pending) {
          window.clearTimeout(pending.timer);
          pendingActivityRequestsRef.current.delete(event.data.requestId);
          pending.resolve({
            hasInputActivity: event.data.hasInputActivity,
            frameHash: event.data.frameHash,
          });
        }
      } else if (event.data.type === 'P2P_HOST_OFFER') {
        sendRoomSignalRef.current?.({
          type: 'offer',
          roomId: event.data.roomId,
          slotIndex: event.data.slotIndex,
          sdp: event.data.sdp,
        });
      } else if (event.data.type === 'P2P_HOST_ICE') {
        sendRoomSignalRef.current?.({
          type: 'ice-candidate',
          roomId: event.data.roomId,
          slotIndex: event.data.slotIndex,
          candidate: event.data.candidate,
        });
      } else if (event.data.type === 'P2P_HOST_ERROR') {
        setHostStreamError(event.data.message);
      } else if (event.data.type === 'P2P_HOST_READY') {
        setHostStreamError(null);
      } else if (event.data.type === 'EJS_CONTROLS_UPDATED') {
        const mapped: Partial<Record<ControlButtonKey, string>> = {};
        for (const [key, val] of Object.entries(event.data.controls)) {
          if (val !== undefined && val !== null) {
            mapped[key as ControlButtonKey] = String(val);
          }
        }
        setLiveEmulatorControls(mapped);
        if (event.data.gamepadControls && typeof event.data.gamepadControls === 'object') {
          setLiveEmulatorGamepadControls(event.data.gamepadControls);
        }
        notifyControlsBindingUpdated();
      } else if (event.data.type === 'EJS_PAUSE_STATE') {
        setIsEmulatorPaused(event.data.paused);
        if (event.data.source === 'gamepad' || event.data.source === 'ui') {
          showPauseNotification(event.data.paused);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      for (const pending of pendingStateRequestsRef.current.values()) {
        window.clearTimeout(pending.timer);
        pending.reject(new Error('Плеер эмулятора был закрыт.'));
      }
      pendingStateRequestsRef.current.clear();
      for (const pending of pendingActivityRequestsRef.current.values()) {
        window.clearTimeout(pending.timer);
        pending.resolve({ hasInputActivity: false, frameHash: '' });
      }
      pendingActivityRequestsRef.current.clear();
    };
  }, [showPauseNotification]);

  // Keep saved gamepad pause bindings synced across tabs/events
  useEffect(() => {
    const syncBindings = () => {
      setStoredPauseBindings(loadStoredGamepadPauseBindings());
    };
    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === GAMEPAD_PAUSE_STORAGE_KEY) {
        syncBindings();
      }
    };
    window.addEventListener(GAMEPAD_PAUSE_UPDATED_EVENT, syncBindings);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(GAMEPAD_PAUSE_UPDATED_EVENT, syncBindings);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  // Cancel interactive pause-button capture on Escape
  useEffect(() => {
    if (!captureTargetDeviceKey) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleCancelCapturePauseBinding();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [captureTargetDeviceKey, handleCancelCapturePauseBinding]);

  // Single Gamepad API polling loop for host/local emulator pause toggle & binding capture.
  // Runs ONLY in RetroEmulatorPlayer (never inside player.html, never in RetroGuestPlayer).
  // Continues running while EmulatorJS is paused so the same button/combo resumes gameplay.
  useEffect(() => {
    if (hiddenBehindIntro) {
      pauseDetectorRef.current.reset();
      return undefined;
    }
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return undefined;
    }

    let rafId = 0;
    const detector = pauseDetectorRef.current;
    detector.reset();

    const handleRebaseline = () => {
      detector.markNeedsRebaseline();
    };

    const handleWindowBlur = () => {
      // Moving focus into our own emulator iframe does not leave the app;
      // only rebaseline when focus actually leaves the page/window.
      if (typeof document !== 'undefined' && document.activeElement === iframeRef.current) {
        return;
      }
      detector.markNeedsRebaseline();
    };

    const handleWindowFocus = () => {
      detector.markNeedsRebaseline();
    };

    window.addEventListener('gamepadconnected', handleRebaseline);
    window.addEventListener('gamepaddisconnected', handleRebaseline);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleRebaseline);

    const tick = () => {
      rafId = window.requestAnimationFrame(tick);

      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        detector.markNeedsRebaseline();
        return;
      }

      const parentRaw = navigator.getGamepads ? navigator.getGamepads() : [];
      const parentPads: Array<Gamepad | null> = [];
      for (let i = 0; i < parentRaw.length; i += 1) {
        parentPads.push(parentRaw[i] ?? null);
      }

      const iframePads: Array<Gamepad | null> = [];
      let iframeTimeOrigin = 0;
      try {
        const iframeWin = iframeRef.current?.contentWindow;
        if (iframeWin && iframeWin.navigator && typeof iframeWin.navigator.getGamepads === 'function') {
          const rawIframePads = iframeWin.navigator.getGamepads();
          if (rawIframePads) {
            for (let i = 0; i < rawIframePads.length; i += 1) {
              iframePads.push(rawIframePads[i] ?? null);
            }
          }
          if (iframeWin.performance && typeof iframeWin.performance.timeOrigin === 'number') {
            iframeTimeOrigin = iframeWin.performance.timeOrigin;
          }
        }
      } catch {
        // Ignore cross-origin or detached iframe navigator access errors
      }

      const parentTimeOrigin =
        typeof window !== 'undefined' &&
        window.performance &&
        typeof window.performance.timeOrigin === 'number'
          ? window.performance.timeOrigin
          : 0;

      const pads = selectFreshestGamepadSnapshot(parentPads, iframePads, {
        parentTimeOrigin,
        iframeTimeOrigin,
      });

      // Live pressed-button highlight for active gamepad diagram tab (reuses this single RAF loop)
      const currentTab = activeControlsTabRef.current;
      if (currentTab === 'dualsense' || currentTab === 'xbox-series') {
        const pressedNow = extractPressedControllerElements(pads, currentTab);
        const pressedKey = pressedNow.join(',');
        if (pressedKey !== lastPressedElementsKeyRef.current) {
          lastPressedElementsKeyRef.current = pressedKey;
          setPressedControllerElements(pressedNow);
        }
      } else if (lastPressedElementsKeyRef.current !== '') {
        lastPressedElementsKeyRef.current = '';
        setPressedControllerElements([]);
      }

      // While user is assigning a custom pause button/combo, capture input and NEVER trigger pause
      const activeCapture = captureSessionRef.current;
      if (activeCapture) {
        const result = activeCapture.poll(pads);
        const previewKey = result.activePreview.join('+');
        if (previewKey !== capturePreviewKeyRef.current) {
          capturePreviewKeyRef.current = previewKey;
          setCapturePreviewButtons(result.activePreview);
        }
        if (result.completedCombo && result.completedCombo.length > 0) {
          const targetKey = captureTargetDeviceKeyRef.current;
          for (const pad of pads) {
            if (!pad || !pad.connected) continue;
            const deviceKey = buildGamepadBindingKey(pad.id, pad.mapping);
            if (deviceKey === targetKey) {
              handleSavePauseBinding(pad.id, pad.mapping, result.completedCombo);
              break;
            }
          }
          // Even if gamepad disconnected mid-release, exit capture cleanly
          captureSessionRef.current = null;
          capturePreviewKeyRef.current = '';
          setCapturePreviewButtons([]);
          setCaptureTargetDeviceKey(null);
          detector.markNeedsRebaseline();
        }
        return;
      }

      // Wait until EmulatorJS has actually started before firing pause hotkeys
      if (loadStateRef.current !== 'ready') {
        detector.markNeedsRebaseline();
        return;
      }

      const pollResult = detector.poll(pads, storedPauseBindingsRef.current);
      if (pollResult.triggered) {
        const contentWindow = iframeRef.current?.contentWindow;
        if (contentWindow) {
          try {
            contentWindow.postMessage({ type: 'EJS_TOGGLE_PAUSE' }, window.location.origin);
          } catch {
            // ignore cross-origin/detached iframe errors
          }
        }
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('gamepadconnected', handleRebaseline);
      window.removeEventListener('gamepaddisconnected', handleRebaseline);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleRebaseline);
      detector.reset();
    };
  }, [hiddenBehindIntro, game.id, sessionNonce, handleSavePauseBinding]);

  const readyGuestSlotsRef = useRef<Set<number>>(new Set());
  const hostStartedSessionRef = useRef<string | null>(null);
  const sessionNonceRef = useRef(sessionNonce);
  sessionNonceRef.current = sessionNonce;

  // Reset tracked ready guest slots when switching or closing host room
  useEffect(() => {
    readyGuestSlotsRef.current.clear();
    hostStartedSessionRef.current = null;
  }, [hostRoom?.roomId]);

  // Bridge WebSocket room signaling into player.html iframe when hosting a P2P room
  useEffect(() => {
    const contentWindow = iframeRef.current?.contentWindow;
    const currentRoom = hostRoomRef.current;
    if (!currentRoom) {
      hostStartedSessionRef.current = null;
      readyGuestSlotsRef.current.clear();
      setHostStreamError(null);
      if (contentWindow) {
        try {
          contentWindow.postMessage({ type: 'P2P_HOST_STOP' }, window.location.origin);
        } catch {
          // ignore
        }
      }
      return;
    }

    if (loadState !== 'ready' || !contentWindow) {
      hostStartedSessionRef.current = null;
      return;
    }

    const sessionKey = `${currentRoom.roomId}:${sessionNonce}`;
    try {
      contentWindow.postMessage(
        {
          type: 'P2P_HOST_START',
          roomId: currentRoom.roomId,
          iceServers: getRtcIceServers(),
        },
        window.location.origin
      );
      hostStartedSessionRef.current = sessionKey;

      // Connect (or reconnect after host restart) any guests that already announced guest-ready
      for (const slot of currentRoom.slots) {
        if (
          slot.slotIndex >= 1 &&
          slot.occupied &&
          readyGuestSlotsRef.current.has(slot.slotIndex)
        ) {
          contentWindow.postMessage(
            {
              type: 'P2P_GUEST_READY',
              roomId: currentRoom.roomId,
              slotIndex: slot.slotIndex,
            },
            window.location.origin
          );
        }
      }
    } catch {
      // ignore
    }
  }, [hostRoom?.roomId, loadState, sessionNonce]);

  useEffect(() => {
    if (!hostRoom || !subscribeRoomSignal) return;
    const activeRoomId = hostRoom.roomId;
    const isIframeHostActive = () =>
      loadStateRef.current === 'ready' &&
      hostStartedSessionRef.current === `${activeRoomId}:${sessionNonceRef.current}`;

    return subscribeRoomSignal((msg) => {
      if (msg.type === 'guest-ready' && msg.roomId === activeRoomId) {
        readyGuestSlotsRef.current.add(msg.slotIndex);
        const contentWindow = iframeRef.current?.contentWindow;
        if (contentWindow && isIframeHostActive()) {
          contentWindow.postMessage(
            {
              type: 'P2P_GUEST_READY',
              roomId: activeRoomId,
              slotIndex: msg.slotIndex,
            },
            window.location.origin
          );
        }
        return;
      }

      if (msg.type === 'leave-room' && msg.roomId === activeRoomId) {
        readyGuestSlotsRef.current.delete(msg.slotIndex);
        const contentWindow = iframeRef.current?.contentWindow;
        if (contentWindow && isIframeHostActive()) {
          contentWindow.postMessage(
            {
              type: 'P2P_GUEST_LEFT',
              roomId: activeRoomId,
              slotIndex: msg.slotIndex,
            },
            window.location.origin
          );
        }
        return;
      }

      const contentWindow = iframeRef.current?.contentWindow;
      if (!contentWindow || !isIframeHostActive()) return;

      if (msg.type === 'answer' && msg.roomId === activeRoomId) {
        contentWindow.postMessage(
          {
            type: 'P2P_GUEST_ANSWER',
            roomId: activeRoomId,
            slotIndex: msg.slotIndex,
            sdp: msg.sdp,
          },
          window.location.origin
        );
        return;
      }

      if (
        msg.type === 'ice-candidate' &&
        msg.roomId === activeRoomId &&
        msg.from === 'guest'
      ) {
        contentWindow.postMessage(
          {
            type: 'P2P_GUEST_ICE',
            roomId: activeRoomId,
            slotIndex: msg.slotIndex,
            candidate: msg.candidate,
          },
          window.location.origin
        );
      }
    });
  }, [hostRoom?.roomId, subscribeRoomSignal]);

  useEffect(() => {
    return () => {
      if (linkCopiedTimerRef.current !== null) {
        window.clearTimeout(linkCopiedTimerRef.current);
      }
    };
  }, []);

  const handleCopyInviteLink = useCallback(() => {
    if (!hostRoom) return;
    const url = buildRoomInviteUrl(hostRoom.roomId);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      void navigator.clipboard.writeText(url).catch(() => {});
    }
    setLinkCopied(true);
    if (linkCopiedTimerRef.current !== null) {
      window.clearTimeout(linkCopiedTimerRef.current);
    }
    linkCopiedTimerRef.current = window.setTimeout(() => {
      setLinkCopied(false);
    }, 2400);
  }, [hostRoom]);

  // Reset iframe response flag & cancel any stale state/cloud requests on game switch or restart
  useEffect(() => {
    iframeRespondedRef.current = false;
    setCloudBusyAction(null);
    setLiveEmulatorControls(null);
    setLiveEmulatorGamepadControls(null);
    lastPressedElementsKeyRef.current = '';
    setPressedControllerElements([]);
    setIsEmulatorPaused(false);
    setPauseToast(null);
    captureSessionRef.current = null;
    capturePreviewKeyRef.current = '';
    setCapturePreviewButtons([]);
    setCaptureTargetDeviceKey(null);
    pauseDetectorRef.current.reset();
    for (const pending of pendingStateRequestsRef.current.values()) {
      window.clearTimeout(pending.timer);
      pending.reject(new Error('Сессия эмулятора перезапущена.'));
    }
    pendingStateRequestsRef.current.clear();
    for (const pending of pendingActivityRequestsRef.current.values()) {
      window.clearTimeout(pending.timer);
      pending.resolve({ hasInputActivity: false, frameHash: '' });
    }
    pendingActivityRequestsRef.current.clear();
  }, [game.id, sessionNonce]);

  const requestIframeActivitySample = useCallback((): Promise<{
    hasInputActivity: boolean;
    frameHash: string;
  }> => {
    const contentWindow = iframeRef.current?.contentWindow;
    if (!contentWindow) {
      return Promise.resolve({ hasInputActivity: false, frameHash: '' });
    }
    const requestId = `act-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        pendingActivityRequestsRef.current.delete(requestId);
        resolve({ hasInputActivity: false, frameHash: '' });
      }, 5_000);
      pendingActivityRequestsRef.current.set(requestId, { resolve, timer });
      try {
        contentWindow.postMessage(
          { type: 'EJS_SAMPLE_ACTIVITY', requestId },
          window.location.origin
        );
      } catch {
        window.clearTimeout(timer);
        pendingActivityRequestsRef.current.delete(requestId);
        resolve({ hasInputActivity: false, frameHash: '' });
      }
    });
  }, []);

  const endActivePlaySession = useCallback((keepalive = false) => {
    const sid = activePlaySessionIdRef.current;
    if (!sid) return;
    activePlaySessionIdRef.current = null;
    void api.endRetroSession(sid, keepalive).catch(() => {});
  }, []);

  // Clean up reward & pause toast timers on unmount
  useEffect(() => {
    return () => {
      if (rewardToastTimerRef.current !== null) {
        window.clearTimeout(rewardToastTimerRef.current);
        rewardToastTimerRef.current = null;
      }
      if (pauseToastTimerRef.current !== null) {
        window.clearTimeout(pauseToastTimerRef.current);
        pauseToastTimerRef.current = null;
      }
    };
  }, []);

  // Start playtime reward session once EmulatorJS emits EJS_READY and send anti-AFK heartbeats every 30s
  useEffect(() => {
    if (!user || loadState !== 'ready') {
      return undefined;
    }

    let cancelled = false;
    let heartbeatTimer: number | null = null;
    let heartbeatInFlight = false;

    const showAwardBadge = (amount: number) => {
      if (rewardToastTimerRef.current !== null) {
        window.clearTimeout(rewardToastTimerRef.current);
      }
      setRewardToast({ id: Date.now(), amount });
      rewardToastTimerRef.current = window.setTimeout(() => {
        rewardToastTimerRef.current = null;
        setRewardToast(null);
      }, 5_000);
    };

    const runHeartbeat = async () => {
      if (cancelled || heartbeatInFlight) return;
      const sessionId = activePlaySessionIdRef.current;
      if (!sessionId) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      heartbeatInFlight = true;
      try {
        const sample = await requestIframeActivitySample();
        if (cancelled || activePlaySessionIdRef.current !== sessionId) return;
        const isFocused =
          typeof document !== 'undefined' &&
          document.visibilityState === 'visible' &&
          !document.hidden;
        const res = await api.heartbeatRetroSession(sessionId, {
          hasInputActivity: sample.hasInputActivity,
          frameHash: sample.frameHash,
          isFocused,
        });
        if (cancelled || activePlaySessionIdRef.current !== sessionId) return;
        setPlaytimeTracker((prev) =>
          prev
            ? {
                ...prev,
                activeSeconds: res.activeSeconds,
                sessionCoinsAwarded: res.sessionCoinsAwarded,
                todayEarnedCoins: res.todayEarnedCoins,
                dailyCapCoins: res.dailyCapCoins,
                nextRewardInSeconds: res.nextRewardInSeconds,
              }
            : prev
        );
        if (res.coinsAwardedNow > 0) {
          showAwardBadge(res.coinsAwardedNow);
          if (typeof res.coinsBalance === 'number') {
            updateBalanceLocal(res.coinsBalance);
          }
          void queryClient.invalidateQueries({ queryKey: ['me'] });
          void queryClient.invalidateQueries({ queryKey: ['my-transactions'] });
          void queryClient.invalidateQueries({ queryKey: ['admin-transactions'] });
          void queryClient.invalidateQueries({ queryKey: ['retro-config'] });
        }
      } catch (err) {
        if (err instanceof ApiError && (err.status === 404 || err.status === 409)) {
          if (activePlaySessionIdRef.current === sessionId) {
            activePlaySessionIdRef.current = null;
          }
        }
      } finally {
        heartbeatInFlight = false;
      }
    };

    api
      .startRetroSession(game.id)
      .then((started) => {
        if (cancelled) {
          void api.endRetroSession(started.sessionId, true).catch(() => {});
          return;
        }
        activePlaySessionIdRef.current = started.sessionId;
        const intervalSec = started.settings.playtimeIntervalMinutes * 60;
        const capReached =
          !started.settings.playtimeRewardsEnabled ||
          started.dailyCapCoins <= 0 ||
          started.todayEarnedCoins >= started.dailyCapCoins;
        setPlaytimeTracker({
          settings: started.settings,
          activeSeconds: 0,
          sessionCoinsAwarded: 0,
          todayEarnedCoins: started.todayEarnedCoins,
          dailyCapCoins: started.dailyCapCoins,
          nextRewardInSeconds: capReached ? 0 : intervalSec,
        });
        heartbeatTimer = window.setInterval(() => {
          void runHeartbeat();
        }, HEARTBEAT_INTERVAL_MS);
      })
      .catch(() => {
        // Non-fatal: emulator still plays normally even if reward session could not start
      });

    const handlePageHide = () => {
      endActivePlaySession(true);
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      cancelled = true;
      window.removeEventListener('pagehide', handlePageHide);
      if (heartbeatTimer !== null) {
        window.clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      endActivePlaySession(true);
    };
  }, [
    user?.id,
    loadState,
    game.id,
    sessionNonce,
    requestIframeActivitySample,
    endActivePlaySession,
    updateBalanceLocal,
    queryClient,
  ]);

  const requestEmulatorState = useCallback((): Promise<ArrayBuffer> => {
    const contentWindow = iframeRef.current?.contentWindow;
    if (!contentWindow) {
      return Promise.reject(new Error('Окно эмулятора недоступно.'));
    }
    const requestId = `get-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    return new Promise<ArrayBuffer>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        pendingStateRequestsRef.current.delete(requestId);
        reject(new Error('Эмулятор не ответил на запрос сохранения. Попробуйте ещё раз.'));
      }, 15_000);
      pendingStateRequestsRef.current.set(requestId, {
        resolve: (value) => {
          if (value instanceof ArrayBuffer && value.byteLength > 0) {
            resolve(value);
          } else {
            reject(new Error('Эмулятор вернул пустое состояние игры.'));
          }
        },
        reject,
        timer,
      });
      contentWindow.postMessage(
        { type: 'EJS_GET_STATE', requestId },
        window.location.origin
      );
    });
  }, []);

  const loadEmulatorState = useCallback((buffer: ArrayBuffer): Promise<void> => {
    const contentWindow = iframeRef.current?.contentWindow;
    if (!contentWindow) {
      return Promise.reject(new Error('Окно эмулятора недоступно.'));
    }
    const requestId = `load-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const transferableBuffer = buffer.slice(0);
    return new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        pendingStateRequestsRef.current.delete(requestId);
        reject(new Error('Эмулятор не ответил на загрузку состояния. Попробуйте ещё раз.'));
      }, 15_000);
      pendingStateRequestsRef.current.set(requestId, {
        resolve: () => resolve(),
        reject,
        timer,
      });
      contentWindow.postMessage(
        { type: 'EJS_LOAD_STATE', requestId, buffer: transferableBuffer },
        window.location.origin,
        [transferableBuffer]
      );
    });
  }, []);

  const handleSaveCloudSlot = useCallback(
    async (slot: 1 | 2) => {
      if (!user || loadState !== 'ready' || cloudBusyAction !== null) return;
      const signal = getCloudAbortSignal();
      setCloudBusyAction(`save:${slot}`);
      setCloudFeedback(null);
      try {
        const buffer = await requestEmulatorState();
        if (signal.aborted) return;
        const result = await uploadCloudSaveState({
          gameId: game.id,
          slot,
          gameTitle: game.title,
          platform: game.platform,
          buffer,
          signal,
        });
        if (signal.aborted) return;
        setCloudTotalUsed(result.totalUsed);
        setCloudMaxTotal(result.maxTotal);
        setCloudStates((prev) => {
          const filtered = prev.filter(
            (item) => !(item.gameId === result.state.gameId && item.slot === result.state.slot)
          );
          return [result.state, ...filtered];
        });
        setCloudFeedback({
          type: 'success',
          message: `Состояние сохранено в облачный Слот ${slot}.`,
        });
      } catch (err) {
        if (signal.aborted || isAbortError(err)) return;
        const isLimitError = err instanceof CloudSaveApiError && err.status === 409;
        setCloudFeedback({
          type: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Не удалось сохранить состояние в облако.',
          isLimitError,
        });
      } finally {
        if (!signal.aborted) {
          setCloudBusyAction(null);
        }
      }
    },
    [
      user,
      loadState,
      cloudBusyAction,
      getCloudAbortSignal,
      requestEmulatorState,
      game.id,
      game.title,
      game.platform,
    ]
  );

  const handleLoadCloudSlot = useCallback(
    async (slot: 1 | 2) => {
      if (!user || loadState !== 'ready' || cloudBusyAction !== null) return;
      const signal = getCloudAbortSignal();
      setCloudBusyAction(`load:${slot}`);
      setCloudFeedback(null);
      try {
        const buffer = await downloadCloudSaveState(game.id, slot, signal);
        if (signal.aborted) return;
        await loadEmulatorState(buffer);
        if (signal.aborted) return;
        setCloudFeedback({
          type: 'success',
          message: `Слот ${slot} успешно загружен.`,
        });
        try {
          iframeRef.current?.focus();
        } catch {
          // Ignore focus restrictions
        }
      } catch (err) {
        if (signal.aborted || isAbortError(err)) return;
        setCloudFeedback({
          type: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Не удалось загрузить сохранение из облака.',
        });
      } finally {
        if (!signal.aborted) {
          setCloudBusyAction(null);
        }
      }
    },
    [user, loadState, cloudBusyAction, getCloudAbortSignal, game.id, loadEmulatorState]
  );

  const handleDeleteCloudSlot = useCallback(
    async (targetGameId: string, slot: 1 | 2) => {
      if (!user || cloudBusyAction !== null) return;
      const signal = getCloudAbortSignal();
      setCloudBusyAction(`delete:${targetGameId}:${slot}`);
      setCloudFeedback(null);
      try {
        const result = await deleteCloudSaveState(targetGameId, slot, signal);
        if (signal.aborted) return;
        setCloudTotalUsed(result.totalUsed);
        setCloudMaxTotal(result.maxTotal);
        setCloudStates((prev) =>
          prev.filter((item) => !(item.gameId === targetGameId && item.slot === slot))
        );
        setCloudFeedback({
          type: 'success',
          message:
            targetGameId === game.id
              ? `Слот ${slot} удалён из облака.`
              : `Слот #${slot} удалён. Свободно: ${result.maxTotal - result.totalUsed} из ${result.maxTotal}.`,
        });
      } catch (err) {
        if (signal.aborted || isAbortError(err)) return;
        setCloudFeedback({
          type: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Не удалось удалить облачное сохранение.',
        });
      } finally {
        if (!signal.aborted) {
          setCloudBusyAction(null);
        }
      }
    },
    [user, cloudBusyAction, getCloudAbortSignal, game.id]
  );

  // Watchdog: only trigger if the iframe itself never sends any status message at all
  useEffect(() => {
    if (loadState !== 'checking') return;
    const timer = window.setTimeout(() => {
      if (!iframeRespondedRef.current) {
        const msg =
          'Плеер эмулятора (/emulator/player.html) не ответил. Нажмите «Повторить» или обновите страницу.';
        setLoadState('error');
        setErrorMessage(msg);
        onEmulatorErrorRef.current?.(msg);
      }
    }, 35000);
    return () => window.clearTimeout(timer);
  }, [loadState, game.id, sessionNonce]);

  // Track Fullscreen API state cleanly
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const handleRestart = useCallback(() => {
    if (!romValidation.ok) return;
    endActivePlaySession(true);
    abortCloudRequests();
    hostStartedSessionRef.current = null;
    loadStateRef.current = 'checking';
    setLoadState('checking');
    setCloudBusyAction(null);
    setCloudLoadingList(false);
    setSessionNonce((prev) => prev + 1);
  }, [romValidation.ok, abortCloudRequests, endActivePlaySession]);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      const target = stageRef.current ?? iframeRef.current;
      if (target && typeof target.requestFullscreen === 'function') {
        await target.requestFullscreen();
      }
    } catch {
      // Browser blocked fullscreen or unsupported on iOS Safari — stay gracefully inline
    }
  }, []);

  const handleBack = useCallback(() => {
    endActivePlaySession(true);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    onBack();
  }, [onBack, endActivePlaySession]);

  const rewardIntervalSeconds = playtimeTracker
    ? playtimeTracker.settings.playtimeIntervalMinutes * 60
    : 0;
  const rewardCapReached = Boolean(
    playtimeTracker &&
      playtimeTracker.dailyCapCoins > 0 &&
      playtimeTracker.todayEarnedCoins >= playtimeTracker.dailyCapCoins
  );
  const rewardProgressPct =
    playtimeTracker && rewardIntervalSeconds > 0 && !rewardCapReached
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((rewardIntervalSeconds - playtimeTracker.nextRewardInSeconds) /
                rewardIntervalSeconds) *
                100
            )
          )
        )
      : rewardCapReached
        ? 100
        : 0;

  return (
    <div className="space-y-5">
      {/* Console Header */}
      <div className="pb-4 border-b border-white/[0.08]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#9A968E]">
            <span className="font-semibold text-[#D4A853]">{game.platform}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{game.core}</span>
            {game.romSet && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[#D4D0C8]">{game.romSet}</span>
              </>
            )}
            {typeof game.sizeMB === 'number' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{game.sizeMB} МБ</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-mono uppercase">{platformMeta.expectedExt.replace('.', '')}</span>
          </div>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE] truncate">
            {game.title}
          </h1>

          {/* Compact Playtime Reward Progress Strip & Coin Award Badge */}
          {user &&
            playtimeTracker &&
            playtimeTracker.settings.playtimeRewardsEnabled &&
            playtimeTracker.dailyCapCoins > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-[#B8B4AC]">
                <div className="inline-flex items-center gap-2">
                  <Coins className="w-3.5 h-3.5 text-[#D4A853] shrink-0" aria-hidden="true" />
                  {rewardCapReached ? (
                    <span className="text-[#86EFAC] font-medium">
                      Дневной лимит достигнут
                    </span>
                  ) : (
                    <>
                      <span>
                        До{' '}
                        <strong className="font-mono text-[#D4A853]">
                          +{playtimeTracker.settings.playtimeCoinsPerInterval} Е
                        </strong>
                        :{' '}
                        <strong className="font-mono tabular-nums text-[#F5F3EE]">
                          {formatCountdownClock(playtimeTracker.nextRewardInSeconds)}
                        </strong>
                      </span>
                      <div
                        aria-hidden="true"
                        className="w-20 h-1.5 rounded-full bg-white/10 overflow-hidden"
                      >
                        <div
                          className="h-full bg-[#D4A853] transition-all duration-300"
                          style={{ width: `${rewardProgressPct}%` }}
                        />
                      </div>
                    </>
                  )}
                </div>

                <span aria-hidden="true" className="text-white/20">
                  ·
                </span>

                <span className="font-mono tabular-nums text-[#9A968E]">
                  сегодня{' '}
                  <strong className="text-[#F5F3EE]">{playtimeTracker.todayEarnedCoins}</strong> /{' '}
                  {playtimeTracker.dailyCapCoins} е-баллов
                </span>

                {rewardToast && (
                  <span
                    key={rewardToast.id}
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-[#22C55E]/40 bg-[#112018] text-[#86EFAC] font-medium animate-pulse"
                  >
                    <Sparkles className="w-3 h-3 text-[#D4A853] shrink-0" aria-hidden="true" />
                    <span>+{rewardToast.amount} е-баллов за игру в Ретро</span>
                  </span>
                )}
              </div>
            )}
        </div>
      </div>

      {/* Compact Host Room Status Bar (shown when hosting a P2P room) */}
      {hostRoom && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-950/25 px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              Комната активна (Хост)
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[#F5F3EE]">
              <Users className="h-3.5 w-3.5 text-[#D4A853]" />
              {hostRoom.occupiedCount} / {hostRoom.maxPlayers}
            </span>
            <span className="flex flex-wrap items-center gap-1.5">
              {hostRoom.slots.slice(0, hostRoom.maxPlayers).map((slot) => (
                <span
                  key={slot.slotIndex}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] ${
                    slot.occupied
                      ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                      : 'border-white/10 bg-white/5 text-[#9A968E]'
                  }`}
                >
                  P{slot.slotIndex + 1}
                  {slot.username ? `: ${slot.username}` : ': свободно'}
                </span>
              ))}
            </span>
            {hostStreamError && (
              <span className="text-rose-300">{hostStreamError}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative group/tip">
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A853]/40 bg-[#D4A853]/15 px-3 py-1.5 text-xs font-semibold text-[#F5F3EE] hover:bg-[#D4A853]/25 transition-colors cursor-pointer"
              >
                {linkCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-300" />
                    <span>Ссылка скопирована</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#D4A853]" />
                    <span>Скопировать ссылку</span>
                  </>
                )}
              </button>
              <div
                role="tooltip"
                className="pointer-events-none absolute right-0 top-full mt-2 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[#D4A853]/45 bg-[#14141C]/98 px-3 py-2 text-left text-[11.5px] leading-snug text-[#E8E6E0] shadow-[0_14px_34px_rgba(0,0,0,0.78)] opacity-0 translate-y-1 transition-all duration-150 group-hover/tip:opacity-100 group-hover/tip:translate-y-0 group-focus-within/tip:opacity-100 group-focus-within/tip:translate-y-0"
              >
                <span className="block font-bold text-[#D4A853] mb-0.5">Скопировать приглашение</span>
                <span>Кладёт ссылку на твою комнату в буфер обмена. Осталось закинуть её другу и ждать, пока он подключится (и забудет кнопку прыжка).</span>
              </div>
            </div>
            {onCloseHostRoom && (
              <div className="relative group/tip">
                <button
                  type="button"
                  onClick={onCloseHostRoom}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20 transition-colors cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Закрыть комнату</span>
                </button>
                <div
                  role="tooltip"
                  className="pointer-events-none absolute right-0 top-full mt-2 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[#D4A853]/45 bg-[#14141C]/98 px-3 py-2 text-left text-[11.5px] leading-snug text-[#E8E6E0] shadow-[0_14px_34px_rgba(0,0,0,0.78)] opacity-0 translate-y-1 transition-all duration-150 group-hover/tip:opacity-100 group-hover/tip:translate-y-0 group-focus-within/tip:opacity-100 group-focus-within/tip:translate-y-0"
                >
                  <span className="block font-bold text-[#D4A853] mb-0.5">Закрыть комнату</span>
                  <span>Завершает сетевую сессию и вежливо провожает всех подключённых гостей. Пригодится, когда матч-реванш отложен до завтра.</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Heavy-platform desktop recommendation notice (e.g., Sega Saturn / Yabause) */}
      {platformMeta.performanceWarning && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#EF4444]/30 bg-[#1B1214]/90 px-4 py-3 text-xs text-[#E8E6E0]">
          <AlertTriangle className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">{platformMeta.performanceWarning}</p>
        </div>
      )}

      {/* Emulator Stage + Right-hand Desktop Controls Sidebar */}
      <div className="relative flex flex-col gap-4 lg:left-1/2 lg:-translate-x-1/2 lg:w-[min(calc(100vw-3rem),1468px)] lg:flex-row lg:items-start lg:gap-6 min-[1760px]:left-0 min-[1760px]:translate-x-0 min-[1760px]:w-full">
        {/* Isolated Emulator Viewport (pure game screen + docked emulator buttons below) */}
        <div
          ref={stageRef}
          data-retro-player-stage="true"
          className={`order-2 lg:order-1 relative w-full lg:flex-1 lg:min-w-0 overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0B0B0E] shadow-[0_24px_64px_rgba(0,0,0,0.65)] ${
            isFullscreen
              ? 'h-screen rounded-none border-0'
              : 'aspect-[4/3] max-h-[82vh] min-h-[390px] sm:min-h-[510px]'
          }`}
        >
          {iframeSrc && loadState !== 'error' && (
            <iframe
              key={`${game.id}-${sessionNonce}`}
              ref={iframeRef}
              src={iframeSrc}
              title={`Эмулятор: ${game.title}`}
              allow="autoplay; fullscreen; gamepad; cross-origin-isolated"
              allowFullScreen
              onError={() => {
                const msg =
                  'Не удалось открыть изолированный плеер эмулятора (/emulator/player.html).';
                setLoadState('error');
                setErrorMessage(msg);
                onEmulatorErrorRef.current?.(msg);
              }}
              className="block w-full h-full border-0 bg-[#0B0B0E]"
            />
          )}

          {/* Short non-blocking Pause / Resume toast notification */}
          {pauseToast && loadState === 'ready' && (
            <div
              key={pauseToast.id}
              role="status"
              aria-live="polite"
              className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-2 rounded-lg border border-[#D4A853]/50 bg-[#0E0E14]/92 px-3.5 py-2 text-xs font-semibold text-[#F5F3EE] shadow-[0_12px_32px_rgba(0,0,0,0.75)] backdrop-blur-sm"
            >
              {pauseToast.paused ? (
                <Pause className="w-3.5 h-3.5 text-[#D4A853] shrink-0" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              )}
              <span>{pauseToast.paused ? 'Пауза' : 'Игра продолжена'}</span>
            </div>
          )}

          {/* Loading status veil (removed as soon as EmulatorJS signals ready) */}
          {(loadState === 'checking' || loadState === 'loading') && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#0B0B0E] px-6 text-center"
            >
              <div className="w-8 h-8 rounded-full border-2 border-[#D4A853]/25 border-t-[#D4A853] animate-spin mb-3" />
              <p className="text-sm font-medium text-[#F5F3EE]">{statusDetail}</p>
              <p className="mt-1 text-xs font-mono text-[#9A968E]">{game.romPath}</p>
            </div>
          )}

          {/* Clear, actionable Russian error screen instead of a blank frame */}
          {loadState === 'error' && (
            <div
              role="alert"
              className="absolute inset-0 z-20 flex items-center justify-center p-6 bg-[#0B0B0E]/95"
            >
              <div className="w-full max-w-lg rounded-xl border border-[#EF4444]/40 bg-[#1A1113] p-6 text-center space-y-4 shadow-2xl">
                <div className="mx-auto w-11 h-11 rounded-full bg-[#EF4444]/15 border border-[#EF4444]/35 flex items-center justify-center text-[#FCA5A5]">
                  <AlertTriangle className="w-5 h-5" />
                </div>

                <div className="space-y-1.5">
                  <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
                    Не удалось загрузить игру
                  </h2>
                  <p className="text-sm text-[#D4D0C8] leading-relaxed">
                    {errorMessage ??
                      'Файл игры не найден на сервере или не поддерживается выбранным ядром.'}
                  </p>
                </div>

                <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0E]/80 px-3 py-2 text-xs font-mono text-[#D4A853] break-all space-y-1">
                  <div>ROM: {game.romPath}</div>
                  {resolvedBiosPath && (
                    <div className="text-[#9A968E]">
                      {platformMeta.requiresBios ? 'BIOS' : 'BIOS (опц.)'}: {resolvedBiosPath}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  {romValidation.ok && (
                    <button
                      type="button"
                      onClick={handleRestart}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Повторить</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleBack}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] rounded-lg border border-white/12 bg-[#141419] text-xs font-medium text-[#F5F3EE] hover:border-white/25 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{backLabel}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Action Controls (wrapping row above on mobile/tablet, vertical sidebar further to the right of the full-size window on desktop) */}
        <div className="order-1 lg:order-2 flex flex-wrap lg:flex-col items-center lg:items-stretch gap-2 lg:gap-2.5 lg:w-[228px] lg:shrink-0 lg:rounded-2xl lg:border lg:border-white/[0.08] lg:bg-[#101016]/90 lg:p-3 min-[1760px]:absolute min-[1760px]:left-full min-[1760px]:top-0 min-[1760px]:ml-7">
          <div className="relative group/tip lg:w-full">
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center justify-center lg:justify-start gap-2 px-3.5 py-2 min-h-[40px] lg:w-full rounded-lg border border-[#EF4444]/70 bg-[#DC2626] text-xs font-semibold text-white hover:bg-[#EF4444] hover:border-[#F87171] shadow-[0_4px_14px_rgba(220,38,38,0.28)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>{backLabel}</span>
            </button>
            <div
              role="tooltip"
              className="pointer-events-none absolute left-0 top-full mt-2 lg:left-auto lg:right-full lg:top-1/2 lg:-translate-y-1/2 lg:mt-0 lg:mr-3 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[#D4A853]/45 bg-[#14141C]/98 px-3 py-2 text-left text-[11.5px] leading-snug text-[#E8E6E0] shadow-[0_14px_34px_rgba(0,0,0,0.78)] opacity-0 transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100"
            >
              <span className="block font-bold text-[#D4A853] mb-0.5">{backLabel}</span>
              <span>Сворачивает текущую катку и уносит тебя обратно в каталог. Если проходил важного босса, сначала сохранись — приставка шуток не понимает.</span>
            </div>
          </div>

          {user ? (
            <div ref={cloudAnchorRef} className="relative group/tip lg:w-full">
              <button
                type="button"
                onClick={() => {
                  setShowMultiplayerGuide(false);
                  setShowCloudPanel((prev) => {
                    const next = !prev;
                    if (next) {
                      void refreshCloudStates();
                    }
                    return next;
                  });
                }}
                aria-expanded={showCloudPanel}
                aria-haspopup="dialog"
                className={`inline-flex items-center justify-center lg:justify-start gap-2 px-3.5 py-2 min-h-[40px] lg:w-full rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showCloudPanel
                    ? 'border-[#D4A853]/60 bg-[#D4A853]/15 text-[#F5F3EE]'
                    : 'border-white/12 bg-[#141419] text-[#E8E6E0] hover:border-[#D4A853]/50 hover:text-[#D4A853]'
                }`}
              >
                <Cloud className="w-3.5 h-3.5 shrink-0 text-[#D4A853]" />
                <span>
                  Облако ({cloudTotalUsed}/{cloudMaxTotal})
                </span>
              </button>

              {!showCloudPanel && (
                <div
                  role="tooltip"
                  className="pointer-events-none absolute left-0 top-full mt-2 lg:left-auto lg:right-full lg:top-1/2 lg:-translate-y-1/2 lg:mt-0 lg:mr-3 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[#D4A853]/45 bg-[#14141C]/98 px-3 py-2 text-left text-[11.5px] leading-snug text-[#E8E6E0] shadow-[0_14px_34px_rgba(0,0,0,0.78)] opacity-0 transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100"
                >
                  <span className="block font-bold text-[#D4A853] mb-0.5">Облачные сохранения</span>
                  <span>Хранит твои слепки игры на сервере, а не только в этом браузере. Прогресс переживёт чистку кэша, смену ПК и порыв переустановить Windows.</span>
                </div>
              )}

              {showCloudPanel && (
                <RetroCloudSavesPanel
                  currentGameId={game.id}
                  currentGameTitle={game.title}
                  emulatorReady={loadState === 'ready'}
                  states={cloudStates}
                  totalUsed={cloudTotalUsed}
                  maxTotal={cloudMaxTotal}
                  isLoadingList={cloudLoadingList}
                  busyAction={cloudBusyAction}
                  feedback={cloudFeedback}
                  onRefresh={() => void refreshCloudStates()}
                  onSaveSlot={(slot) => void handleSaveCloudSlot(slot)}
                  onLoadSlot={(slot) => void handleLoadCloudSlot(slot)}
                  onDeleteSlot={(targetGameId, slot) =>
                    void handleDeleteCloudSlot(targetGameId, slot)
                  }
                  onClose={() => setShowCloudPanel(false)}
                />
              )}
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] lg:w-full rounded-lg border border-white/[0.08] bg-[#141419]/70 text-[11px] text-[#9A968E] whitespace-nowrap lg:whitespace-normal lg:leading-snug shrink-0">
              <Cloud className="w-3.5 h-3.5 shrink-0 text-[#78746C]" aria-hidden="true" />
              <span>Войдите для облачных сохранений</span>
            </div>
          )}

          {supportsMultiplayerRoom && !hostRoom && onCreateHostRoom && (
            <div className="relative group/tip lg:w-full">
              <button
                type="button"
                onClick={onCreateHostRoom}
                className="inline-flex items-center justify-center lg:justify-start gap-2 px-3.5 py-2 min-h-[40px] lg:w-full rounded-lg border border-emerald-400/40 bg-emerald-500/15 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                <span>Создать комнату</span>
              </button>
              <div
                role="tooltip"
                className="pointer-events-none absolute left-0 top-full mt-2 lg:left-auto lg:right-full lg:top-1/2 lg:-translate-y-1/2 lg:mt-0 lg:mr-3 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[#D4A853]/45 bg-[#14141C]/98 px-3 py-2 text-left text-[11.5px] leading-snug text-[#E8E6E0] shadow-[0_14px_34px_rgba(0,0,0,0.78)] opacity-0 transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100"
              >
                <span className="block font-bold text-[#D4A853] mb-0.5">Создать онлайн-комнату</span>
                <span>Превращает твой браузер в хост и выдаёт ссылку для друга по WebRTC. Можно играть вдвоём на расстоянии — без походов в гости и ссор за диван.</span>
              </div>
            </div>
          )}

          <div ref={guideAnchorRef} className="relative group/tip lg:w-full">
            <button
              type="button"
              onClick={() => {
                setShowCloudPanel(false);
                setShowMultiplayerGuide((prev) => !prev);
              }}
              aria-expanded={showMultiplayerGuide}
              aria-haspopup="dialog"
              className={`inline-flex items-center justify-center lg:justify-start gap-2 px-3.5 py-2 min-h-[40px] lg:w-full rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showMultiplayerGuide
                  ? 'border-[#D4A853]/60 bg-[#D4A853]/15 text-[#F5F3EE]'
                  : 'border-white/12 bg-[#141419] text-[#E8E6E0] hover:border-[#D4A853]/50 hover:text-[#D4A853]'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5 shrink-0 text-[#D4A853]" />
              <span>Как играть вдвоём?</span>
            </button>

            {!showMultiplayerGuide && (
              <div
                role="tooltip"
                className="pointer-events-none absolute left-0 top-full mt-2 lg:left-auto lg:right-full lg:top-1/2 lg:-translate-y-1/2 lg:mt-0 lg:mr-3 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[#D4A853]/45 bg-[#14141C]/98 px-3 py-2 text-left text-[11.5px] leading-snug text-[#E8E6E0] shadow-[0_14px_34px_rgba(0,0,0,0.78)] opacity-0 transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100"
              >
                <span className="block font-bold text-[#D4A853] mb-0.5">Гид по кооперативу</span>
                <span>Рассказывает, как устроить совместную катку: за одним компом с двумя геймпадами или по сети с другом. Даже если второй игрок жмёт всё подряд.</span>
              </div>
            )}

            {showMultiplayerGuide && (
              <div
                role="dialog"
                aria-label="Как играть вдвоём"
                className="absolute left-0 sm:left-auto sm:right-0 top-full mt-2 z-30 w-[min(92vw,380px)] rounded-2xl border border-[#D4A853]/35 bg-[#14141B] p-4 shadow-[0_24px_60px_rgba(0,0,0,0.75)] space-y-3.5 text-left"
              >
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#F5F3EE]">
                      Как играть вдвоём
                    </h2>
                    <p className="text-[11px] text-[#9A968E] mt-0.5">
                      {supportsMultiplayerRoom
                        ? `Эта игра поддерживает до ${game.maxPlayers ?? 2} игроков`
                        : 'В этой игре предусмотрен одиночный режим, но управление 2-го игрока настраивается в меню'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMultiplayerGuide(false)}
                    aria-label="Закрыть подсказку"
                    className="p-1 rounded-md text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-3 text-xs leading-relaxed text-[#D4D0C8]">
                  <div className="rounded-xl border border-white/[0.08] bg-[#0E0E14] p-3 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-[#F5F3EE]">
                      <Users className="w-3.5 h-3.5 text-[#D4A853] shrink-0" aria-hidden="true" />
                      <span>За одним ПК</span>
                    </div>
                    <p className="text-[#A7A39A]">
                      Подключите 2 геймпада или настройте клавиши{' '}
                      <span className="text-[#F5F3EE] font-medium">Player 1 / Player 2</span> в меню
                      управления эмулятора (иконка геймпада в нижней панели).
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/[0.08] bg-[#0E0E14] p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-semibold text-[#F5F3EE]">
                        <Globe className="w-3.5 h-3.5 text-[#34D399] shrink-0" aria-hidden="true" />
                        <span>По сети (P2P-комната)</span>
                      </div>
                      <span
                        className={`text-[10px] font-mono ${
                          supportsMultiplayerRoom ? 'text-[#34D399]' : 'text-[#9A968E]'
                        }`}
                      >
                        {supportsMultiplayerRoom ? `До ${game.maxPlayers ?? 2} игр.` : '1 игрок'}
                      </span>
                    </div>
                    {supportsMultiplayerRoom ? (
                      <p className="text-[#A7A39A]">
                        Нажмите <span className="text-[#F5F3EE] font-medium">«Создать комнату»</span>{' '}
                        и отправьте другу ссылку-приглашение (или он найдёт комнату в блоке «Активные
                        комнаты»). Видео, звук и кнопки передаются напрямую по WebRTC.
                      </p>
                    ) : (
                      <p className="text-[#A7A39A]">
                        Эта игра рассчитана на 1 игрока. Создание онлайн-комнаты доступно для игр на
                        2 и более игроков.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="relative group/tip lg:w-full">
            <button
              type="button"
              onClick={handleRestart}
              disabled={!romValidation.ok}
              className="inline-flex items-center justify-center lg:justify-start gap-2 px-3.5 py-2 min-h-[40px] lg:w-full rounded-lg border border-white/12 bg-[#141419] text-xs font-medium text-[#E8E6E0] hover:border-[#D4A853]/50 hover:text-[#D4A853] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Перезапустить</span>
            </button>
            <div
              role="tooltip"
              className="pointer-events-none absolute left-0 top-full mt-2 lg:left-auto lg:right-full lg:top-1/2 lg:-translate-y-1/2 lg:mt-0 lg:mr-3 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[#D4A853]/45 bg-[#14141C]/98 px-3 py-2 text-left text-[11.5px] leading-snug text-[#E8E6E0] shadow-[0_14px_34px_rgba(0,0,0,0.78)] opacity-0 transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100"
            >
              <span className="block font-bold text-[#D4A853] mb-0.5">Перезапустить плеер</span>
              <span>Полностью перезагружает окно эмулятора с чистого листа. Верный способ оживить зависшую картинку, но несохранённый прогресс при этом обнулится.</span>
            </div>
          </div>

          <div className="relative group/tip lg:w-full">
            <button
              type="button"
              onClick={handleToggleFullscreen}
              disabled={loadState === 'error'}
              className="inline-flex items-center justify-center lg:justify-start gap-2 px-4 py-2 min-h-[40px] lg:w-full rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{isFullscreen ? 'Свернуть экран' : 'На весь экран'}</span>
            </button>
            <div
              role="tooltip"
              className="pointer-events-none absolute right-0 top-full mt-2 lg:left-auto lg:right-full lg:top-1/2 lg:-translate-y-1/2 lg:mt-0 lg:mr-3 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[#D4A853]/45 bg-[#14141C]/98 px-3 py-2 text-left text-[11.5px] leading-snug text-[#E8E6E0] shadow-[0_14px_34px_rgba(0,0,0,0.78)] opacity-0 transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100"
            >
              <span className="block font-bold text-[#D4A853] mb-0.5">
                {isFullscreen ? 'Свернуть экран' : 'На весь экран'}
              </span>
              <span>
                {isFullscreen
                  ? 'Возвращает плеер обратно в уютную рамку на странице. Удобно, если вдруг захотелось подглядеть схему кнопок или облачные слоты.'
                  : 'Разворачивает весь плеер на максимум монитора, пряча всё лишнее. Остаются только ты, пиксели и чувство, что на дворе снова 1996-й.'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Per-game interactive Controls block with Keyboard / DualSense / Xbox Series diagrams & pause hotkey settings */}
      <RetroGameControlsCard
        game={game}
        gamepads={gamepads}
        mode="emulator"
        liveEmulatorControls={liveEmulatorControls}
        liveEmulatorGamepadControls={liveEmulatorGamepadControls}
        pressedControllerElements={pressedControllerElements}
        onActiveControlsTabChange={handleActiveControlsTabChange}
        isEmulatorPaused={isEmulatorPaused}
        storedPauseBindings={storedPauseBindings}
        captureTargetDeviceKey={captureTargetDeviceKey}
        capturePreviewButtons={capturePreviewButtons}
        onStartCapturePauseBinding={handleStartCapturePauseBinding}
        onCancelCapturePauseBinding={handleCancelCapturePauseBinding}
        onSavePauseBinding={handleSavePauseBinding}
        onClearPauseBinding={handleClearPauseBinding}
      />
    </div>
  );
};
