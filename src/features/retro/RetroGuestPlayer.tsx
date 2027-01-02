import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Coins,
  Gamepad2,
  Keyboard,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import type { RetroRewardsSettingsDTO } from '../../types';
import { PLATFORM_META_BY_NAME, type RetroGameEntry } from './emulatorConfig';
import {
  ANALOG_STICK_DEADZONE,
  ANALOG_STICK_MAX_VALUE,
  RETROPAD_BUTTONS,
  STANDARD_GAMEPAD_TO_RETROPAD,
  encodeAnalogStickAxis,
  formatKeyboardCodeLabel,
  getDefaultGuestKeyMap,
  getRtcIceServers,
  loadGuestKeyMap,
  saveGuestKeyMap,
  supportsAnalogSticks,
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
  subscribeSignal: (
    listener: (msg: RoomsServerMessage) => void,
    options?: { replayRoomId?: string }
  ) => () => void;
  onStreamReady?: () => void;
  onStreamError?: (message: string) => void;
  onClose: () => void;
  hiddenDuringIntro?: boolean;
}

type GuestConnectionPhase = 'connecting' | 'streaming' | 'closed' | 'error';

const HEARTBEAT_INTERVAL_MS = 30_000;
const GUEST_OFFER_STATUS_DELAY_MS = 4_000;
const GUEST_READY_RETRY_INTERVAL_MS = 8_000;
const GUEST_MEDIA_TIMEOUT_MS = 25_000;
const GUEST_DISCONNECT_RECOVER_MS = 3_500;
const ANALOG_AXIS_DELTA_THRESHOLD = 512;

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

function extractSdpOriginSessionId(sdp: string | undefined): string | null {
  if (!sdp) return null;
  const match = /^o=\S+\s+(\S+)/m.exec(sdp);
  return match ? match[1] : null;
}

function computeVideoFrameHash(
  video: HTMLVideoElement | null,
  canvasRef: React.MutableRefObject<HTMLCanvasElement | null>
): string {
  if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return 'fallback';
  }
  try {
    let canvas = canvasRef.current;
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      canvasRef.current = canvas;
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return 'fallback';
    ctx.drawImage(video, 0, 0, 16, 16);
    const data = ctx.getImageData(0, 0, 16, 16).data;
    if (!data || data.length === 0) return 'fallback';

    let hash = 2166136261;
    let firstR = data[0];
    let firstG = data[1];
    let firstB = data[2];
    let allSame = true;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (r !== firstR || g !== firstG || b !== firstB) {
        allSame = false;
      }
      hash ^= r;
      hash = Math.imul(hash, 16777619);
      hash ^= g;
      hash = Math.imul(hash, 16777619);
      hash ^= b;
      hash = Math.imul(hash, 16777619);
    }
    if (allSame) return 'fallback';
    return 'px:' + (hash >>> 0).toString(16);
  } catch {
    return 'fallback';
  }
}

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
  const { user, updateBalanceLocal } = useAuth();
  const queryClient = useQueryClient();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const frameSampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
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
  const guestInputActivityRef = useRef<boolean>(false);
  const streamReadyNotifiedRef = useRef(false);
  const markStreamingRef = useRef<(() => void) | null>(null);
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
  const volumeRef = useRef(volume);
  const mutedRef = useRef(muted);
  volumeRef.current = volume;
  mutedRef.current = muted;
  const [autoplayMutedHint, setAutoplayMutedHint] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [connectedGamepads, setConnectedGamepads] = useState<number>(0);

  // Guest active playtime rewards state
  const [playtimeTracker, setPlaytimeTracker] = useState<PlaytimeRewardTrackerState | null>(null);
  const [rewardToast, setRewardToast] = useState<{ id: number; amount: number } | null>(null);
  const activePlaySessionIdRef = useRef<string | null>(null);
  const rewardToastTimerRef = useRef<number | null>(null);

  // Keyboard remapping state (persisted in localStorage)
  const [keyMap, setKeyMap] = useState<GuestKeyMap>(() => loadGuestKeyMap());
  const [isControlsModalOpen, setIsControlsModalOpen] = useState<boolean>(false);
  const [listeningButtonIndex, setListeningButtonIndex] = useState<number | null>(null);
  const keyMapRef = useRef<GuestKeyMap>(keyMap);
  keyMapRef.current = keyMap;

  const platformMeta = PLATFORM_META_BY_NAME[game.platform];
  const playerNumber = slotIndex + 1;
  const analogSticksEnabled = useMemo(() => supportsAnalogSticks(game.core), [game.core]);

  const endActivePlaySession = useCallback((keepalive = false) => {
    const sid = activePlaySessionIdRef.current;
    if (!sid) return;
    activePlaySessionIdRef.current = null;
    void api.endRetroSession(sid, keepalive).catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (rewardToastTimerRef.current !== null) {
        window.clearTimeout(rewardToastTimerRef.current);
        rewardToastTimerRef.current = null;
      }
    };
  }, []);

  const handleClose = useCallback(() => {
    endActivePlaySession(true);
    onClose();
  }, [endActivePlaySession, onClose]);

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
      guestInputActivityRef.current = true;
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

  // WebRTC PeerConnection & signaling lifecycle (supports guest-ready handshake, late audio tracks, and host restarts)
  useEffect(() => {
    let active = true;
    let roomClosed = false;
    let hasReceivedOffer = false;
    let currentOfferSessionId: string | null = null;
    let streamingNow = false;
    let mediaTimeoutRetries = 0;

    streamReadyNotifiedRef.current = false;
    pendingIceRef.current = [];

    let remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;

    let pingTimer: number | null = null;
    let waitingHostStatusTimer: number | null = null;
    let readyRetryTimer: number | null = null;
    let mediaDeliveryTimer: number | null = null;
    let disconnectRecoverTimer: number | null = null;

    const clearTimer = (id: number | null): null => {
      if (id !== null) window.clearTimeout(id);
      return null;
    };

    const clearIntervalTimer = (id: number | null): null => {
      if (id !== null) window.clearInterval(id);
      return null;
    };

    const sendGuestReadySignal = () => {
      if (!active || roomClosed) return;
      sendSignal({ type: 'guest-ready', roomId: room.roomId });
    };

    const markStreamingActive = () => {
      if (!active || roomClosed) return;
      streamingNow = true;
      mediaTimeoutRetries = 0;
      mediaDeliveryTimer = clearTimer(mediaDeliveryTimer);
      waitingHostStatusTimer = clearTimer(waitingHostStatusTimer);
      readyRetryTimer = clearIntervalTimer(readyRetryTimer);
      disconnectRecoverTimer = clearTimer(disconnectRecoverTimer);
      setPhase('streaming');
      setErrorMessage(null);
      if (!streamReadyNotifiedRef.current) {
        streamReadyNotifiedRef.current = true;
        onStreamReadyRef.current?.();
      }
    };
    markStreamingRef.current = markStreamingActive;

    const attachVideoStream = (stream: MediaStream) => {
      const video = videoRef.current;
      if (!video) return;
      if (video.srcObject !== stream) {
        video.srcObject = stream;
      }
      video.volume = Math.max(0, Math.min(1, volumeRef.current));
      video.muted = mutedRef.current;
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

    const scheduleWaitingForHost = (message?: string) => {
      if (!active || roomClosed) return;
      streamingNow = false;
      mediaDeliveryTimer = clearTimer(mediaDeliveryTimer);
      waitingHostStatusTimer = clearTimer(waitingHostStatusTimer);
      if (message) {
        setStatusMessage(message);
      } else {
        waitingHostStatusTimer = window.setTimeout(() => {
          if (!active || roomClosed || hasReceivedOffer || streamingNow) return;
          setStatusMessage('Ожидаем запуск игры у хоста…');
        }, GUEST_OFFER_STATUS_DELAY_MS);
      }
      if (readyRetryTimer === null) {
        readyRetryTimer = window.setInterval(() => {
          if (!active || roomClosed || streamingNow || hasReceivedOffer) {
            readyRetryTimer = clearIntervalTimer(readyRetryTimer);
            return;
          }
          sendGuestReadySignal();
        }, GUEST_READY_RETRY_INTERVAL_MS);
      }
    };

    const teardownPeerConnection = () => {
      pingTimer = clearIntervalTimer(pingTimer);
      disconnectRecoverTimer = clearTimer(disconnectRecoverTimer);
      releaseAllHeldButtons();
      try {
        dcRef.current?.close();
      } catch {
        // ignore
      }
      dcRef.current = null;
      const oldPc = pcRef.current;
      pcRef.current = null;
      if (oldPc) {
        oldPc.ontrack = null;
        oldPc.ondatachannel = null;
        oldPc.onicecandidate = null;
        oldPc.onconnectionstatechange = null;
        try {
          oldPc.close();
        } catch {
          // ignore
        }
      }
      pendingIceRef.current = [];
      setPingMs(null);
    };

    const createPeerConnection = (): RTCPeerConnection | null => {
      teardownPeerConnection();
      remoteStream = new MediaStream();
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
        return null;
      }
      pcRef.current = pc;

      pc.ontrack = (event) => {
        if (!active || pcRef.current !== pc) return;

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

        const incomingTracks =
          event.streams && event.streams[0]
            ? event.streams[0].getTracks()
            : event.track
              ? [event.track]
              : [];

        for (const track of incomingTracks) {
          // Remove ended or replaced tracks of the same kind before adding the new one
          for (const existing of remoteStream.getTracks()) {
            if (
              existing.kind === track.kind &&
              (existing.readyState === 'ended' || existing.id !== track.id)
            ) {
              try {
                remoteStream.removeTrack(existing);
              } catch {
                // ignore
              }
            }
          }
          if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
            remoteStream.addTrack(track);
          }
        }

        attachVideoStream(remoteStream);
        if (event.track.kind === 'video') {
          setStatusMessage('Видеопоток получен, запускаем экран…');
          event.track.onunmute = () => {
            if (pcRef.current === pc) {
              markStreamingActive();
            }
          };
          if (event.track.readyState === 'live' && !event.track.muted) {
            markStreamingActive();
          }
        }
      };

      pc.ondatachannel = (event) => {
        if (!active || pcRef.current !== pc) return;
        const dc = event.channel;
        dcRef.current = dc;

        dc.onopen = () => {
          if (!active || dcRef.current !== dc) return;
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
          pingTimer = clearIntervalTimer(pingTimer);
          pingTimer = window.setInterval(sendPing, 2000);
        };

        dc.onmessage = (msgEv) => {
          if (!active || dcRef.current !== dc || typeof msgEv.data !== 'string') return;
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
          if (dcRef.current !== dc) return;
          pingTimer = clearIntervalTimer(pingTimer);
          heldButtonsRef.current.clear();
        };
      };

      pc.onicecandidate = (event) => {
        if (!active || pcRef.current !== pc || !event.candidate) return;
        sendSignal({
          type: 'ice-candidate',
          roomId: room.roomId,
          slotIndex,
          candidate: event.candidate.toJSON(),
        });
      };

      pc.onconnectionstatechange = () => {
        if (!active || roomClosed || pcRef.current !== pc) return;
        const state = pc.connectionState;
        if (state === 'connected') {
          disconnectRecoverTimer = clearTimer(disconnectRecoverTimer);
          setStatusMessage('Подключено к хосту');
        } else if (state === 'disconnected') {
          setStatusMessage('Соединение с хостом прервалось, ждём переподключения…');
          disconnectRecoverTimer = clearTimer(disconnectRecoverTimer);
          disconnectRecoverTimer = window.setTimeout(() => {
            if (!active || roomClosed || pcRef.current !== pc) return;
            if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
              hasReceivedOffer = false;
              currentOfferSessionId = null;
              setPhase('connecting');
              setErrorMessage(null);
              createPeerConnection();
              scheduleWaitingForHost('Ожидаем запуск игры у хоста…');
              sendGuestReadySignal();
            }
          }, GUEST_DISCONNECT_RECOVER_MS);
        } else if (state === 'failed') {
          // Host likely restarted the game or network hiccupped -> recover cleanly instead of showing error screen
          hasReceivedOffer = false;
          currentOfferSessionId = null;
          setPhase('connecting');
          setErrorMessage(null);
          createPeerConnection();
          scheduleWaitingForHost('Ожидаем запуск игры у хоста…');
          sendGuestReadySignal();
        }
      };

      return pc;
    };

    const armMediaDeliveryTimeout = () => {
      mediaDeliveryTimer = clearTimer(mediaDeliveryTimer);
      mediaDeliveryTimer = window.setTimeout(() => {
        if (!active || roomClosed || streamingNow) return;
        if (mediaTimeoutRetries < 1) {
          mediaTimeoutRetries += 1;
          hasReceivedOffer = false;
          currentOfferSessionId = null;
          setPhase('connecting');
          setErrorMessage(null);
          createPeerConnection();
          scheduleWaitingForHost('Переподключаемся к хосту…');
          sendGuestReadySignal();
          return;
        }
        const timeoutMsg =
          'Не удалось получить видеопоток от хоста. Проверьте соединение или настройки TURN-сервера.';
        setPhase('error');
        setErrorMessage(timeoutMsg);
        onStreamErrorRef.current?.(timeoutMsg);
      }, GUEST_MEDIA_TIMEOUT_MS);
    };

    if (!createPeerConnection()) {
      return;
    }

    const handleOffer = async (offerSdp: RTCSessionDescriptionInit) => {
      if (!active || roomClosed) return;
      hasReceivedOffer = true;
      waitingHostStatusTimer = clearTimer(waitingHostStatusTimer);
      readyRetryTimer = clearIntervalTimer(readyRetryTimer);
      disconnectRecoverTimer = clearTimer(disconnectRecoverTimer);

      const incomingSessionId = extractSdpOriginSessionId(offerSdp.sdp);
      let pc = pcRef.current;
      const isHostRestartOffer =
        currentOfferSessionId !== null &&
        incomingSessionId !== null &&
        incomingSessionId !== currentOfferSessionId;
      const isPeerUnhealthy =
        !pc ||
        pc.signalingState === 'closed' ||
        pc.connectionState === 'failed' ||
        pc.connectionState === 'disconnected' ||
        pc.connectionState === 'closed';

      if (isHostRestartOffer || isPeerUnhealthy) {
        streamingNow = false;
        setPhase('connecting');
        setErrorMessage(null);
        setStatusMessage(
          isHostRestartOffer
            ? 'Хост перезапустил игру, переподключаемся…'
            : 'Получен сигнал от хоста, устанавливаем P2P-канал…'
        );
        pc = createPeerConnection();
        if (!pc) return;
      } else if (!streamingNow) {
        setStatusMessage('Получен сигнал от хоста, устанавливаем P2P-канал…');
      }
      if (!pc) return;

      currentOfferSessionId = incomingSessionId;
      if (!streamingNow) {
        armMediaDeliveryTimeout();
      }

      const applyOfferToPeer = async (targetPc: RTCPeerConnection) => {
        await targetPc.setRemoteDescription(new RTCSessionDescription(offerSdp));
        const queued = pendingIceRef.current.splice(0);
        for (const cand of queued) {
          await targetPc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
        const answer = await targetPc.createAnswer();
        await targetPc.setLocalDescription(answer);
        sendSignal({
          type: 'answer',
          roomId: room.roomId,
          slotIndex,
          sdp: { type: answer.type, sdp: answer.sdp ?? '' },
        });
      };

      try {
        await applyOfferToPeer(pc);
      } catch (firstErr) {
        if (!active || roomClosed) return;
        // Retry once on a brand-new RTCPeerConnection (recovers from signaling-state collision on restart)
        streamingNow = false;
        setPhase('connecting');
        setErrorMessage(null);
        setStatusMessage('Переподключаемся к хосту…');
        const freshPc = createPeerConnection();
        if (!freshPc) return;
        try {
          await applyOfferToPeer(freshPc);
        } catch (err) {
          if (!active || roomClosed) return;
          const errText =
            err instanceof Error
              ? err.message
              : firstErr instanceof Error
                ? firstErr.message
                : 'Ошибка согласования WebRTC.';
          setPhase('error');
          setErrorMessage(errText);
          onStreamErrorRef.current?.(errText);
        }
      }
    };

    const unsubscribe = subscribeSignal(
      (msg) => {
        if (!active) return;

        if (msg.type === 'room-closed' && msg.roomId === room.roomId) {
          roomClosed = true;
          mediaDeliveryTimer = clearTimer(mediaDeliveryTimer);
          waitingHostStatusTimer = clearTimer(waitingHostStatusTimer);
          readyRetryTimer = clearIntervalTimer(readyRetryTimer);
          disconnectRecoverTimer = clearTimer(disconnectRecoverTimer);
          setPhase('closed');
          setErrorMessage(msg.reason || 'Хост закрыл комнату.');
          onStreamErrorRef.current?.(msg.reason || 'Хост закрыл комнату.');
          return;
        }

        if (msg.type === 'room-error') {
          if (msg.code === 'rate_limited') return;
          mediaDeliveryTimer = clearTimer(mediaDeliveryTimer);
          waitingHostStatusTimer = clearTimer(waitingHostStatusTimer);
          readyRetryTimer = clearIntervalTimer(readyRetryTimer);
          disconnectRecoverTimer = clearTimer(disconnectRecoverTimer);
          setPhase('error');
          setErrorMessage(msg.message);
          onStreamErrorRef.current?.(msg.message);
          return;
        }

        if (msg.type === 'offer' && msg.roomId === room.roomId) {
          void handleOffer(msg.sdp);
          return;
        }

        if (msg.type === 'ice-candidate' && msg.roomId === room.roomId && msg.from === 'host') {
          const currentPc = pcRef.current;
          if (currentPc && currentPc.remoteDescription && currentPc.remoteDescription.type) {
            void currentPc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
          } else {
            pendingIceRef.current.push(msg.candidate);
          }
        }
      },
      { replayRoomId: room.roomId }
    );

    // Notify host that RetroGuestPlayer is mounted and ready to receive offer (unless buffered offer already replayed)
    if (!hasReceivedOffer) {
      scheduleWaitingForHost();
      sendGuestReadySignal();
    }

    return () => {
      active = false;
      markStreamingRef.current = null;
      mediaDeliveryTimer = clearTimer(mediaDeliveryTimer);
      waitingHostStatusTimer = clearTimer(waitingHostStatusTimer);
      readyRetryTimer = clearIntervalTimer(readyRetryTimer);
      disconnectRecoverTimer = clearTimer(disconnectRecoverTimer);
      unsubscribe();
      teardownPeerConnection();
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };
    // Intentionally scoped to roomId & slotIndex so volume/mute changes don't tear down WebRTC
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.roomId, slotIndex, sendSignal, subscribeSignal, releaseAllHeldButtons]);

  // Active playtime rewards session for authenticated guests while streaming
  useEffect(() => {
    if (!user || phase !== 'streaming') {
      endActivePlaySession(true);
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
        const hasInputActivity = guestInputActivityRef.current;
        guestInputActivityRef.current = false;
        const frameHash = computeVideoFrameHash(videoRef.current, frameSampleCanvasRef);
        const isFocused =
          typeof document !== 'undefined' &&
          document.visibilityState === 'visible' &&
          !document.hidden;

        const res = await api.heartbeatRetroSession(sessionId, {
          hasInputActivity,
          frameHash,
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
        // Non-fatal: guest stream works normally even if reward session could not start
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
  }, [user?.id, phase, game.id, endActivePlaySession, updateBalanceLocal, queryClient]);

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

  // Automatic Gamepad API polling loop (with true analog axes 16..23 for N64 / PSX / Sega Saturn)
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

      const axX = activePad.axes[0] ?? 0;
      const axY = activePad.axes[1] ?? 0;

      if (analogSticksEnabled) {
        // True RetroPad analog axes (16..23) in range 0..32767 for 3D consoles (N64, PSX, Sega Saturn)
        const leftX = encodeAnalogStickAxis(axX, ANALOG_STICK_DEADZONE);
        const leftY = encodeAnalogStickAxis(axY, ANALOG_STICK_DEADZONE);
        const rightX = encodeAnalogStickAxis(activePad.axes[2] ?? 0, ANALOG_STICK_DEADZONE);
        const rightY = encodeAnalogStickAxis(activePad.axes[3] ?? 0, ANALOG_STICK_DEADZONE);

        nextState.set(16, leftX.positive); // Left Stick Right
        nextState.set(17, leftX.negative); // Left Stick Left
        nextState.set(18, leftY.positive); // Left Stick Down
        nextState.set(19, leftY.negative); // Left Stick Up
        nextState.set(20, rightX.positive); // Right Stick Right
        nextState.set(21, rightX.negative); // Right Stick Left
        nextState.set(22, rightY.positive); // Right Stick Down
        nextState.set(23, rightY.negative); // Right Stick Up
      } else {
        // 2D consoles: map Left Stick (axes 0/1) to D-Pad directions when past deadzone
        if (axX < -0.35) nextState.set(6, 1);
        if (axX > 0.35) nextState.set(7, 1);
        if (axY < -0.35) nextState.set(4, 1);
        if (axY > 0.35) nextState.set(5, 1);
      }

      for (const [retroIdx, value] of nextState.entries()) {
        const prevVal = prevGamepadButtons.get(retroIdx) ?? 0;
        const isAnalogIndex = retroIdx >= 16 && retroIdx <= 23;
        if (isAnalogIndex) {
          const hitBoundary = value === 0 || value === ANALOG_STICK_MAX_VALUE;
          if (
            prevVal !== value &&
            (hitBoundary || Math.abs(value - prevVal) >= ANALOG_AXIS_DELTA_THRESHOLD)
          ) {
            prevGamepadButtons.set(retroIdx, value);
            sendInputPacket(retroIdx, value);
          }
        } else if (prevVal !== value) {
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
  }, [hiddenDuringIntro, isControlsModalOpen, analogSticksEnabled, sendInputPacket]);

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

  const rewardIntervalSeconds = playtimeTracker
    ? playtimeTracker.settings.playtimeIntervalMinutes * 60
    : 0;
  const rewardCapReached = Boolean(
    playtimeTracker &&
      (playtimeTracker.dailyCapCoins <= 0 ||
        playtimeTracker.todayEarnedCoins >= playtimeTracker.dailyCapCoins)
  );
  const rewardProgressPct =
    playtimeTracker && rewardIntervalSeconds > 0 && !rewardCapReached
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(
              ((rewardIntervalSeconds - playtimeTracker.nextRewardInSeconds) /
                rewardIntervalSeconds) *
                100
            )
          )
        )
      : 0;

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
      <div className="flex flex-col gap-2.5 rounded-xl border border-white/10 bg-[#141419]/95 px-4 py-3 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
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
              onClick={handleClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#F5F3EE] transition-colors hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
              <span>Выйти</span>
            </button>
          </div>
        </div>

        {/* Active Playtime Reward Progress Strip (authenticated guests during live stream) */}
        {user &&
          phase === 'streaming' &&
          playtimeTracker &&
          playtimeTracker.settings.playtimeRewardsEnabled && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-white/[0.07] pt-2 text-xs text-[#D4D0C8]">
              <div className="inline-flex items-center gap-2">
                <Coins className="w-3.5 h-3.5 text-[#D4A853] shrink-0" aria-hidden="true" />
                {rewardCapReached ? (
                  <span className="text-[#86EFAC] font-medium">Дневной лимит достигнут</span>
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
              markStreamingRef.current?.();
            }}
            onPlaying={() => {
              markStreamingRef.current?.();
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
                onClick={handleClose}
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
          <div className="flex flex-1 min-w-0 max-w-full sm:max-w-[520px] items-center gap-2.5">
            <div className="relative group/tip shrink-0">
              <button
                type="button"
                onClick={() => {
                  setAutoplayMutedHint(false);
                  setMuted((prev) => !prev);
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-[#F5F3EE] transition-colors hover:border-[#D4A853]/45 hover:bg-[#D4A853]/15 cursor-pointer"
                aria-label={muted ? 'Включить звук' : 'Выключить звук'}
              >
                {muted || volume === 0 ? (
                  <VolumeX className="h-4 w-4 text-rose-300" />
                ) : (
                  <Volume2 className="h-4 w-4 text-[#D4A853]" />
                )}
              </button>
              <div
                role="tooltip"
                className="pointer-events-none absolute left-0 bottom-full mb-2.5 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[#D4A853]/45 bg-[#14141C]/98 px-3 py-2 text-left text-[11.5px] leading-snug text-[#E8E6E0] shadow-[0_14px_34px_rgba(0,0,0,0.78)] opacity-0 translate-y-1 transition-all duration-150 group-hover/tip:opacity-100 group-hover/tip:translate-y-0 group-focus-within/tip:opacity-100 group-focus-within/tip:translate-y-0"
              >
                <span className="block font-bold text-[#D4A853] mb-0.5">
                  {muted ? 'Включить звук' : 'Выключить звук'}
                </span>
                <span>
                  {muted
                    ? 'Возвращает легендарные писки и бит-рок трансляции обратно в динамики. Осторожно: соседи поймают флешбэки из 90-х.'
                    : 'Мгновенно врубает режим ниндзя и глушит звук трансляции. Незаменимо, если рядом кто-то спит.'}
                </span>
              </div>
            </div>
            <div className="relative group/tip flex-1 min-w-[160px] max-w-[448px]">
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
                className="h-2 w-full cursor-pointer accent-[#D4A853]"
              />
              <div
                role="tooltip"
                className="pointer-events-none absolute left-0 bottom-full mb-2.5 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[#D4A853]/45 bg-[#14141C]/98 px-3 py-2 text-left text-[11.5px] leading-snug text-[#E8E6E0] shadow-[0_14px_34px_rgba(0,0,0,0.78)] opacity-0 translate-y-1 transition-all duration-150 group-hover/tip:opacity-100 group-hover/tip:translate-y-0 group-focus-within/tip:opacity-100 group-focus-within/tip:translate-y-0"
              >
                <span className="block font-bold text-[#D4A853] mb-0.5">Громкость трансляции</span>
                <span>Тяни этот царский ползунок от ночного шёпота до вибрации стола — теперь в 4 раза больше места для точной настройки!</span>
              </div>
            </div>
            <span className="hidden shrink-0 font-mono text-[11px] text-[#9A968E] sm:inline">
              {muted ? '0%' : `${Math.round(volume * 100)}%`}
            </span>
          </div>

          {/* Center: Controls & Gamepad indicator */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative group/tip">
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
              <div
                role="tooltip"
                className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-full mb-2.5 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[#D4A853]/45 bg-[#14141C]/98 px-3 py-2 text-left text-[11.5px] leading-snug text-[#E8E6E0] shadow-[0_14px_34px_rgba(0,0,0,0.78)] opacity-0 translate-y-1 transition-all duration-150 group-hover/tip:opacity-100 group-hover/tip:translate-y-0 group-focus-within/tip:opacity-100 group-focus-within/tip:translate-y-0"
              >
                <span className="block font-bold text-[#D4A853] mb-0.5">Настройка управления</span>
                <span>Позволяет переназначить твои клавиши для игры у хоста. Если снова проиграешь — виноваты будут пальцы, а не раскладка.</span>
              </div>
            </div>

            {connectedGamepads > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300">
                <Gamepad2 className="h-3.5 w-3.5" />
                Геймпад подключён
              </span>
            )}
          </div>

          {/* Right: Fullscreen */}
          <div className="relative group/tip flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-[#F5F3EE] transition-colors hover:border-[#D4A853]/45 hover:bg-[#D4A853]/15 cursor-pointer"
              aria-label={isFullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'}
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
            <div
              role="tooltip"
              className="pointer-events-none absolute right-0 bottom-full mb-2.5 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[#D4A853]/45 bg-[#14141C]/98 px-3 py-2 text-left text-[11.5px] leading-snug text-[#E8E6E0] shadow-[0_14px_34px_rgba(0,0,0,0.78)] opacity-0 translate-y-1 transition-all duration-150 group-hover/tip:opacity-100 group-hover/tip:translate-y-0 group-focus-within/tip:opacity-100 group-focus-within/tip:translate-y-0"
            >
              <span className="block font-bold text-[#D4A853] mb-0.5">
                {isFullscreen ? 'Выйти из полного экрана' : 'На весь экран'}
              </span>
              <span>
                {isFullscreen
                  ? 'Возвращает стрим в обычное окно и напоминает, что вокруг ещё существует реальный мир.'
                  : 'Растягивает игру друга на весь монитор, чтобы исчезли вкладки, чаты и лишние отвлечения.'}
              </span>
            </div>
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
