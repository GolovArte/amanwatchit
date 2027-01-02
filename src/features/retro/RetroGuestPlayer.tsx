import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Gamepad2,
  Keyboard,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { PLATFORM_META_BY_NAME, type RetroGameEntry } from './emulatorConfig';
import {
  RETROPAD_BUTTONS,
  STANDARD_GAMEPAD_TO_RETROPAD,
  formatKeyboardCodeLabel,
  getDefaultGuestKeyMap,
  getRtcIceServers,
  loadGuestKeyMap,
  saveGuestKeyMap,
  type GuestKeyMap,
  type RetroRoomDTO,
  type RoomsServerMessage,
} from './webrtcConfig';
import { RetroGameControlsCard, type ControlsViewTab } from './RetroGameControlsCard';
import { useConnectedGamepads } from './useConnectedGamepads';
import {
  extractPressedControllerElements,
  type ControllerElementId,
} from './gamepadDiagramMapping';

interface RetroGuestPlayerProps {
  game: RetroGameEntry;
  room: RetroRoomDTO;
  slotIndex: number;
  sendSignal: (payload: Record<string, unknown>) => boolean;
  subscribeSignal: (listener: (msg: RoomsServerMessage) => void) => () => void;
  onStreamReady?: () => void;
  onStreamError?: (message: string) => void;
  onClose: () => void;
  hiddenDuringIntro?: boolean;
}

type GuestConnectionPhase = 'connecting' | 'streaming' | 'closed' | 'error';

export const RetroGuestPlayer: React.FC<RetroGuestPlayerProps> = ({
  game,
  room,
  slotIndex,
  sendSignal,
  subscribeSignal,
  onStreamReady,
  onStreamError,
  onClose,
  hiddenDuringIntro = false,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const gamepadsInfo = useConnectedGamepads();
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
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const heldButtonsRef = useRef<Map<number, number>>(new Map());
  const streamReadyNotifiedRef = useRef(false);
  const onStreamReadyRef = useRef(onStreamReady);
  const onStreamErrorRef = useRef(onStreamError);
  onStreamReadyRef.current = onStreamReady;
  onStreamErrorRef.current = onStreamError;

  const [phase, setPhase] = useState<GuestConnectionPhase>('connecting');
  const [statusMessage, setStatusMessage] = useState<string>(
    `Подключаемся к комнате ${room.hostName}…`
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [volume, setVolume] = useState<number>(0.85);
  const [muted, setMuted] = useState<boolean>(false);
  const [autoplayMutedHint, setAutoplayMutedHint] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [connectedGamepads, setConnectedGamepads] = useState<number>(0);

  // Keyboard remapping state (persisted in localStorage)
  const [keyMap, setKeyMap] = useState<GuestKeyMap>(() => loadGuestKeyMap());
  const [isControlsModalOpen, setIsControlsModalOpen] = useState<boolean>(false);
  const [listeningButtonIndex, setListeningButtonIndex] = useState<number | null>(null);
  const keyMapRef = useRef<GuestKeyMap>(keyMap);
  keyMapRef.current = keyMap;

  const platformMeta = PLATFORM_META_BY_NAME[game.platform];
  const playerNumber = slotIndex + 1;

  const sendInputPacket = useCallback((button: number, value: number) => {
    const dc = dcRef.current;
    if (!dc || dc.readyState !== 'open') return;
    const prev = heldButtonsRef.current.get(button) ?? 0;
    if (prev === value) return;
    if (value === 0) {
      heldButtonsRef.current.delete(button);
    } else {
      heldButtonsRef.current.set(button, value);
    }
    try {
      dc.send(JSON.stringify({ button, value }));
    } catch {
      // Ignore transient DataChannel send errors
    }
  }, []);

  const releaseAllHeldButtons = useCallback(() => {
    const dc = dcRef.current;
    if (dc && dc.readyState === 'open') {
      for (const btn of heldButtonsRef.current.keys()) {
        try {
          dc.send(JSON.stringify({ button: btn, value: 0 }));
        } catch {
          // ignore
        }
      }
    }
    heldButtonsRef.current.clear();
  }, []);

  // Sync local volume & mute state directly on <video>
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = Math.max(0, Math.min(1, volume));
    video.muted = muted;
  }, [volume, muted]);

  // Track fullscreen state
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // WebRTC PeerConnection & signaling lifecycle
  useEffect(() => {
    let active = true;
    streamReadyNotifiedRef.current = false;
    pendingIceRef.current = [];

    const remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;

    let pc: RTCPeerConnection;
    try {
      pc = new RTCPeerConnection({ iceServers: getRtcIceServers() });
    } catch (err) {
      const msg =
        err instanceof Error
          ? `WebRTC недоступен: ${err.message}`
          : 'WebRTC недоступен в этом браузере.';
      setPhase('error');
      setErrorMessage(msg);
      onStreamErrorRef.current?.(msg);
      return;
    }
    pcRef.current = pc;

    let pingTimer: number | null = null;
    const connectionTimeout = window.setTimeout(() => {
      if (!active || streamReadyNotifiedRef.current) return;
      const timeoutMsg =
        'Не удалось получить видеопоток от хоста. Проверьте соединение или настройки TURN-сервера.';
      setPhase('error');
      setErrorMessage(timeoutMsg);
      onStreamErrorRef.current?.(timeoutMsg);
    }, 20000);

    const notifyStreamReadyOnce = () => {
      if (!active || streamReadyNotifiedRef.current) return;
      streamReadyNotifiedRef.current = true;
      window.clearTimeout(connectionTimeout);
      setPhase('streaming');
      setErrorMessage(null);
      onStreamReadyRef.current?.();
    };

    const attachVideoStream = (stream: MediaStream) => {
      const video = videoRef.current;
      if (!video) return;
      if (video.srcObject !== stream) {
        video.srcObject = stream;
      }
      video.volume = Math.max(0, Math.min(1, volume));
      video.muted = muted;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          if (!active || !videoRef.current) return;
          // Autoplay policy blocked unmuted playback -> start muted & offer 1-click unmute
          videoRef.current.muted = true;
          setMuted(true);
          setAutoplayMutedHint(true);
          videoRef.current.play().catch(() => {});
        });
      }
    };

    pc.ontrack = (event) => {
      if (!active) return;

      // Minimize jitter buffer latency when browser supports playoutDelayHint
      try {
        const receiverWithHint = event.receiver as RTCRtpReceiver & {
          playoutDelayHint?: number;
        };
        if (receiverWithHint && 'playoutDelayHint' in receiverWithHint) {
          receiverWithHint.playoutDelayHint = 0;
        }
      } catch {
        // Unsupported in this browser
      }

      const incomingStream = event.streams?.[0];
      if (incomingStream) {
        for (const track of incomingStream.getTracks()) {
          if (!remoteStream.getTracks().includes(track)) {
            remoteStream.addTrack(track);
          }
        }
      } else if (event.track && !remoteStream.getTracks().includes(event.track)) {
        remoteStream.addTrack(event.track);
      }

      attachVideoStream(remoteStream);
      if (event.track.kind === 'video') {
        setStatusMessage('Видеопоток получен, запускаем экран…');
        // Resolve intro quickly once video track is live or first frame decodes
        event.track.onunmute = () => {
          notifyStreamReadyOnce();
        };
      }
    };

    pc.ondatachannel = (event) => {
      if (!active) return;
      const dc = event.channel;
      dcRef.current = dc;

      dc.onopen = () => {
        if (!active) return;
        const sendPing = () => {
          if (dc.readyState === 'open') {
            try {
              dc.send(JSON.stringify({ t: 'ping', ts: Math.round(performance.now()) }));
            } catch {
              // ignore
            }
          }
        };
        sendPing();
        if (pingTimer !== null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(sendPing, 2000);
      };

      dc.onmessage = (msgEv) => {
        if (!active || typeof msgEv.data !== 'string') return;
        try {
          const parsed = JSON.parse(msgEv.data) as { t?: string; ts?: number };
          if (parsed.t === 'pong' && typeof parsed.ts === 'number') {
            const rtt = Math.max(1, Math.round(performance.now() - parsed.ts));
            setPingMs(rtt);
          }
        } catch {
          // ignore malformed control message
        }
      };

      dc.onclose = () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        heldButtonsRef.current.clear();
      };
    };

    pc.onicecandidate = (event) => {
      if (!active || !event.candidate) return;
      sendSignal({
        type: 'ice-candidate',
        roomId: room.roomId,
        slotIndex,
        candidate: event.candidate.toJSON(),
      });
    };

    pc.onconnectionstatechange = () => {
      if (!active) return;
      const state = pc.connectionState;
      if (state === 'connected') {
        setStatusMessage('Подключено к хосту');
      } else if (state === 'failed') {
        const msg = 'Потеряно P2P-соединение с хостом. Попробуйте подключиться снова.';
        setPhase('error');
        setErrorMessage(msg);
        onStreamErrorRef.current?.(msg);
      } else if (state === 'disconnected') {
        setStatusMessage('Соединение нестабильно, ждём восстановления…');
      }
    };

    const unsubscribe = subscribeSignal((msg) => {
      if (!active) return;

      if (msg.type === 'room-closed' && msg.roomId === room.roomId) {
        window.clearTimeout(connectionTimeout);
        setPhase('closed');
        setErrorMessage(msg.reason || 'Хост закрыл комнату.');
        onStreamErrorRef.current?.(msg.reason || 'Хост закрыл комнату.');
        return;
      }

      if (msg.type === 'room-error') {
        window.clearTimeout(connectionTimeout);
        setPhase('error');
        setErrorMessage(msg.message);
        onStreamErrorRef.current?.(msg.message);
        return;
      }

      if (msg.type === 'offer' && msg.roomId === room.roomId) {
        setStatusMessage('Получен сигнал от хоста, устанавливаем P2P-канал…');
        void (async () => {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            const queued = pendingIceRef.current.splice(0);
            for (const cand of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendSignal({
              type: 'answer',
              roomId: room.roomId,
              slotIndex,
              sdp: { type: answer.type, sdp: answer.sdp ?? '' },
            });
          } catch (err) {
            if (!active) return;
            const errText =
              err instanceof Error ? err.message : 'Ошибка согласования WebRTC.';
            setPhase('error');
            setErrorMessage(errText);
            onStreamErrorRef.current?.(errText);
          }
        })();
        return;
      }

      if (msg.type === 'ice-candidate' && msg.roomId === room.roomId && msg.from === 'host') {
        if (pc.remoteDescription && pc.remoteDescription.type) {
          void pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        } else {
          pendingIceRef.current.push(msg.candidate);
        }
      }
    });

    return () => {
      active = false;
      window.clearTimeout(connectionTimeout);
      if (pingTimer !== null) {
        window.clearInterval(pingTimer);
      }
      unsubscribe();
      releaseAllHeldButtons();
      try {
        dcRef.current?.close();
      } catch {
        // ignore
      }
      dcRef.current = null;
      try {
        pc.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };
    // Intentionally scoped to roomId & slotIndex so volume/mute changes don't tear down WebRTC
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.roomId, slotIndex, sendSignal, subscribeSignal, releaseAllHeldButtons]);

  // Reverse lookup: KeyboardEvent.code -> RetroPad button index
  const codeToButtonIndex = useMemo(() => {
    const lookup = new Map<string, number>();
    for (const [btnIdxStr, code] of Object.entries(keyMap)) {
      const idx = Number(btnIdxStr);
      if (Number.isInteger(idx) && code) {
        lookup.set(code, idx);
      }
    }
    return lookup;
  }, [keyMap]);

  // Keyboard listener (either remapping capture or gameplay input forwarding)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (listeningButtonIndex !== null) {
        e.preventDefault();
        e.stopPropagation();
        if (e.code === 'Escape') {
          setListeningButtonIndex(null);
          return;
        }
        setKeyMap((prev) => {
          const next: GuestKeyMap = { ...prev };
          // Prevent duplicate bindings: swap or clear conflicting code
          for (const [k, existingCode] of Object.entries(next)) {
            if (existingCode === e.code && Number(k) !== listeningButtonIndex) {
              next[Number(k)] = prev[listeningButtonIndex] ?? '';
            }
          }
          next[listeningButtonIndex] = e.code;
          saveGuestKeyMap(next);
          return next;
        });
        setListeningButtonIndex(null);
        return;
      }

      if (isControlsModalOpen || hiddenDuringIntro) return;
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

      const btnIndex = codeToButtonIndex.get(e.code);
      if (btnIndex !== undefined) {
        e.preventDefault();
        if (!e.repeat) {
          sendInputPacket(btnIndex, 1);
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (listeningButtonIndex !== null || isControlsModalOpen) return;
      const btnIndex = codeToButtonIndex.get(e.code);
      if (btnIndex !== undefined) {
        e.preventDefault();
        sendInputPacket(btnIndex, 0);
      }
    };

    const handleWindowBlur = () => {
      releaseAllHeldButtons();
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('keyup', handleKeyUp, { capture: true });
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('keyup', handleKeyUp, { capture: true });
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [
    listeningButtonIndex,
    isControlsModalOpen,
    hiddenDuringIntro,
    codeToButtonIndex,
    sendInputPacket,
    releaseAllHeldButtons,
  ]);

  // Automatic Gamepad API polling loop
  useEffect(() => {
    let rafId = 0;
    const prevGamepadButtons = new Map<number, number>();
    let lastCount = -1;

    const poll = () => {
      rafId = window.requestAnimationFrame(poll);
      if (hiddenDuringIntro || isControlsModalOpen) return;
      if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;

      const pads = navigator.getGamepads();
      let activePad: Gamepad | null = null;
      let count = 0;
      const padsList: Array<Gamepad | null> = [];
      for (let i = 0; i < pads.length; i += 1) {
        const p = pads[i];
        padsList.push(p ?? null);
        if (p && p.connected) {
          count += 1;
          if (!activePad) activePad = p;
        }
      }
      if (count !== lastCount) {
        lastCount = count;
        setConnectedGamepads(count);
      }

      // Live pressed-button highlight for active gamepad diagram tab (reuses this single RAF loop)
      const currentTab = activeControlsTabRef.current;
      if (currentTab === 'dualsense' || currentTab === 'xbox-series') {
        const pressedNow = extractPressedControllerElements(padsList, currentTab);
        const pressedKey = pressedNow.join(',');
        if (pressedKey !== lastPressedElementsKeyRef.current) {
          lastPressedElementsKeyRef.current = pressedKey;
          setPressedControllerElements(pressedNow);
        }
      } else if (lastPressedElementsKeyRef.current !== '') {
        lastPressedElementsKeyRef.current = '';
        setPressedControllerElements([]);
      }

      if (!activePad) return;

      const nextState = new Map<number, number>();

      for (const [gpIdx, retroIdx] of STANDARD_GAMEPAD_TO_RETROPAD) {
        const btn = activePad.buttons[gpIdx];
        const pressed = Boolean(btn && (btn.pressed || btn.value > 0.35));
        nextState.set(retroIdx, pressed ? 1 : 0);
      }

      // Map Left Stick (axes 0/1) to D-Pad directions when past deadzone
      const axX = activePad.axes[0] ?? 0;
      const axY = activePad.axes[1] ?? 0;
      if (axX < -0.35) nextState.set(6, 1);
      if (axX > 0.35) nextState.set(7, 1);
      if (axY < -0.35) nextState.set(4, 1);
      if (axY > 0.35) nextState.set(5, 1);

      for (const [retroIdx, value] of nextState.entries()) {
        const prevVal = prevGamepadButtons.get(retroIdx) ?? 0;
        if (prevVal !== value) {
          prevGamepadButtons.set(retroIdx, value);
          sendInputPacket(retroIdx, value);
        }
      }
    };

    rafId = window.requestAnimationFrame(poll);
    return () => {
      window.cancelAnimationFrame(rafId);
      for (const [retroIdx, prevVal] of prevGamepadButtons.entries()) {
        if (prevVal !== 0) {
          sendInputPacket(retroIdx, 0);
        }
      }
    };
  }, [hiddenDuringIntro, isControlsModalOpen, sendInputPacket]);

  const handleToggleFullscreen = useCallback(async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  }, []);

  const handleResetKeyMap = useCallback(() => {
    const defaults = getDefaultGuestKeyMap();
    setKeyMap(defaults);
    saveGuestKeyMap(defaults);
    setListeningButtonIndex(null);
  }, []);

  const handleUnmuteFromBanner = useCallback(() => {
    setMuted(false);
    setAutoplayMutedHint(false);
    if (videoRef.current) {
      videoRef.current.muted = false;
      videoRef.current.volume = Math.max(0.1, volume);
      videoRef.current.play().catch(() => {});
    }
  }, [volume]);

  const pingToneClass =
    pingMs === null
      ? 'text-[#9A968E] border-white/10 bg-[#1B1B24]'
      : pingMs < 60
        ? 'text-emerald-300 border-emerald-500/35 bg-emerald-500/10'
        : pingMs < 140
          ? 'text-amber-300 border-amber-500/35 bg-amber-500/10'
          : 'text-rose-300 border-rose-500/35 bg-rose-500/10';

  return (
    <div
      className={
        hiddenDuringIntro
          ? 'fixed inset-0 z-0 opacity-0 pointer-events-none overflow-hidden bg-[#0B0B0E]'
          : 'flex flex-col gap-3'
      }
      aria-hidden={hiddenDuringIntro ? true : undefined}
    >
      {/* Top Toolbar — matches RetroEmulatorPlayer chrome */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#141419]/95 px-4 py-3 shadow-lg">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider"
            style={{
              borderColor: `${platformMeta?.accentHex ?? '#D4A853'}55`,
              color: platformMeta?.accentHex ?? '#D4A853',
              backgroundColor: `${platformMeta?.accentHex ?? '#D4A853'}14`,
            }}
          >
            {platformMeta?.shortLabel ?? game.platform}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-[#F5F3EE] sm:text-base">
              {game.title}
            </h2>
            <p className="flex items-center gap-2 text-xs text-[#9A968E]">
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <Users className="h-3.5 w-3.5" />
                Комната хоста {room.hostName}
              </span>
              <span>·</span>
              <span>
                {room.occupiedCount} / {room.maxPlayers} игр.
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/12 px-2.5 py-1.5 text-xs font-semibold text-amber-200">
            <Gamepad2 className="h-3.5 w-3.5" />
            Игрок {playerNumber}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-mono ${pingToneClass}`}
            title="Задержка управления до хоста"
          >
            <Activity className="h-3.5 w-3.5" />
            {pingMs !== null ? `${pingMs} мс` : '— мс'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#F5F3EE] transition-colors hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
            <span>Выйти</span>
          </button>
        </div>
      </div>

      {/* Main Stage (4:3 video + docked emulator-style control bar) */}
      <div
        ref={stageRef}
        className="relative flex w-full flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0B0B0E] shadow-2xl"
      >
        <div className="relative flex aspect-[4/3] max-h-[74vh] w-full items-center justify-center bg-[#060608]">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            onLoadedData={() => {
              if (!streamReadyNotifiedRef.current) {
                streamReadyNotifiedRef.current = true;
                setPhase('streaming');
                setErrorMessage(null);
                onStreamReadyRef.current?.();
              }
            }}
            onPlaying={() => {
              if (!streamReadyNotifiedRef.current) {
                streamReadyNotifiedRef.current = true;
                setPhase('streaming');
                setErrorMessage(null);
                onStreamReadyRef.current?.();
              }
            }}
            className="h-full w-full object-contain bg-black select-none"
          />

          {/* Autoplay muted fallback prompt */}
          {autoplayMutedHint && phase === 'streaming' && (
            <button
              type="button"
              onClick={handleUnmuteFromBanner}
              className="absolute top-4 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-2 rounded-full border border-amber-400/50 bg-[#141419]/95 px-4 py-2 text-xs font-semibold text-amber-200 shadow-xl backdrop-blur hover:bg-amber-500/20 cursor-pointer"
            >
              <VolumeX className="h-4 w-4 text-amber-300" />
              Нажмите, чтобы включить звук трансляции
            </button>
          )}

          {/* Connecting overlay */}
          {phase === 'connecting' && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#0B0B0E]/90 p-6 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-[#D4A853]" />
              <p className="text-sm font-semibold text-[#F5F3EE]">{statusMessage}</p>
              <p className="max-w-sm text-xs text-[#9A968E]">
                Устанавливаем прямое P2P-соединение для передачи видео, звука и кнопок контроллера.
              </p>
            </div>
          )}

          {/* Closed / Error overlay */}
          {(phase === 'closed' || phase === 'error') && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#0B0B0E]/95 p-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full border border-rose-500/35 bg-rose-500/10 text-rose-300">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold text-[#F5F3EE]">
                {phase === 'closed' ? 'Комната закрыта' : 'Ошибка подключения'}
              </h3>
              <p className="max-w-md text-xs leading-relaxed text-[#9A968E]">
                {errorMessage || 'Сеанс совместной игры завершён.'}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-1 inline-flex items-center gap-2 rounded-lg bg-[#D4A853] px-4 py-2 text-xs font-semibold text-[#0B0B0E] hover:bg-[#e1b967] cursor-pointer"
              >
                Вернуться к полке
              </button>
            </div>
          )}
        </div>

        {/* Docked Emulator-style Bottom Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#13131A] px-3 py-2 text-xs text-[#D4D0C8]">
          {/* Left: Local Audio Controls */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setAutoplayMutedHint(false);
                setMuted((prev) => !prev);
              }}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-[#F5F3EE] transition-colors hover:border-[#D4A853]/45 hover:bg-[#D4A853]/15 cursor-pointer"
              title={muted ? 'Включить звук' : 'Выключить звук'}
              aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            >
              {muted || volume === 0 ? (
                <VolumeX className="h-4 w-4 text-rose-300" />
              ) : (
                <Volume2 className="h-4 w-4 text-[#D4A853]" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={muted ? 0 : Math.round(volume * 100)}
              onChange={(e) => {
                const nextVol = Number(e.target.value) / 100;
                setVolume(nextVol);
                setAutoplayMutedHint(false);
                if (nextVol > 0 && muted) {
                  setMuted(false);
                }
              }}
              aria-label="Громкость трансляции"
              className="h-1.5 w-24 cursor-pointer accent-[#D4A853] sm:w-28"
            />
            <span className="hidden font-mono text-[11px] text-[#9A968E] sm:inline">
              {muted ? '0%' : `${Math.round(volume * 100)}%`}
            </span>
          </div>

          {/* Center: Controls & Gamepad indicator */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                releaseAllHeldButtons();
                setIsControlsModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#F5F3EE] transition-colors hover:border-[#D4A853]/45 hover:bg-[#D4A853]/15 cursor-pointer"
            >
              <Keyboard className="h-3.5 w-3.5 text-[#D4A853]" />
              <span>Управление</span>
            </button>

            {connectedGamepads > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300">
                <Gamepad2 className="h-3.5 w-3.5" />
                Геймпад подключён
              </span>
            )}
          </div>

          {/* Right: Fullscreen */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-[#F5F3EE] transition-colors hover:border-[#D4A853]/45 hover:bg-[#D4A853]/15 cursor-pointer"
              title={isFullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'}
              aria-label={isFullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'}
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Per-game Controls block synced with guest keyMap & connected gamepad (guest mode never controls host pause) */}
      <RetroGameControlsCard
        game={game}
        gamepads={gamepadsInfo}
        mode="guest"
        guestKeyMapOverride={keyMap}
        connectedGamepadCount={Math.max(connectedGamepads, gamepadsInfo.length)}
        pressedControllerElements={pressedControllerElements}
        onActiveControlsTabChange={handleActiveControlsTabChange}
        onOpenRemap={() => {
          releaseAllHeldButtons();
          setIsControlsModalOpen(true);
        }}
      />

      {/* Keyboard Remapping Modal */}
      {isControlsModalOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Настройка управления гостя"
        >
          <div className="w-full max-w-lg rounded-2xl border border-white/12 bg-[#14141B] p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#F5F3EE]">
                  Управление — Игрок {playerNumber}
                </h3>
                <p className="mt-0.5 text-xs text-[#9A968E]">
                  Нажмите на клавишу, чтобы переназначить. USB/Bluetooth-геймпад работает автоматически.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setListeningButtonIndex(null);
                  setIsControlsModalOpen(false);
                }}
                className="rounded-lg border border-white/10 p-1.5 text-[#9A968E] hover:bg-white/10 hover:text-[#F5F3EE] cursor-pointer"
                aria-label="Закрыть настройки управления"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid max-h-[55vh] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {RETROPAD_BUTTONS.map((btn) => {
                const isListening = listeningButtonIndex === btn.index;
                const assignedCode = keyMap[btn.index] ?? btn.defaultCode;
                return (
                  <div
                    key={btn.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#0E0E14] px-3 py-2"
                  >
                    <span className="text-xs text-[#D4D0C8]">{btn.label}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setListeningButtonIndex(isListening ? null : btn.index)
                      }
                      className={`min-w-[82px] rounded-md border px-2.5 py-1 text-center font-mono text-xs font-semibold transition-colors cursor-pointer ${
                        isListening
                          ? 'border-[#D4A853] bg-[#D4A853]/20 text-[#F5F3EE] animate-pulse'
                          : 'border-white/15 bg-white/5 text-[#D4A853] hover:border-[#D4A853]/50'
                      }`}
                    >
                      {isListening ? 'Нажмите…' : formatKeyboardCodeLabel(assignedCode)}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={handleResetKeyMap}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-[#D4D0C8] hover:bg-white/10 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                По умолчанию
              </button>
              <button
                type="button"
                onClick={() => {
                  setListeningButtonIndex(null);
                  setIsControlsModalOpen(false);
                }}
                className="rounded-lg bg-[#D4A853] px-4 py-1.5 text-xs font-semibold text-[#0B0B0E] hover:bg-[#e1b967] cursor-pointer"
              >
                Готово
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
