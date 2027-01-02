import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildRoomsWsUrl,
  type RetroRoomDTO,
  type RoomsServerMessage,
} from './webrtcConfig';

type RoomSignalListener = (message: RoomsServerMessage) => void;

export interface SubscribeSignalOptions {
  replayRoomId?: string;
}

interface BufferedRoomSignals {
  offer?: RoomsServerMessage;
  candidates: RoomsServerMessage[];
  updatedAt: number;
  unobservedByAny: boolean;
}

const SIGNAL_BUFFER_TTL_MS = 12_000;
const MAX_BUFFERED_ICE_CANDIDATES = 64;

export interface UseRetroRoomsResult {
  rooms: RetroRoomDTO[];
  connected: boolean;
  sendSignal: (payload: Record<string, unknown>) => boolean;
  subscribe: (listener: RoomSignalListener, options?: SubscribeSignalOptions) => () => void;
  refreshRooms: () => Promise<void>;
  createRoom: (params: {
    gameId: string;
    gameTitle: string;
    platform: string;
    maxPlayers: number;
  }) => boolean;
  joinRoom: (roomId: string) => boolean;
  leaveRoom: (roomId?: string) => boolean;
}

export function useRetroRooms(enabled: boolean): UseRetroRoomsResult {
  const [rooms, setRooms] = useState<RetroRoomDTO[]>([]);
  const [connected, setConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const listenersRef = useRef<Set<RoomSignalListener>>(new Set());
  const roomSubscriberCountsRef = useRef<Map<string, number>>(new Map());
  const signalBufferRef = useRef<Map<string, BufferedRoomSignals>>(new Map());
  const pendingQueueRef = useRef<string[]>([]);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);

  const pruneExpiredBuffers = useCallback(() => {
    const now = Date.now();
    for (const [roomId, entry] of signalBufferRef.current.entries()) {
      if (now - entry.updatedAt > SIGNAL_BUFFER_TTL_MS) {
        signalBufferRef.current.delete(roomId);
      }
    }
  }, []);

  const refreshRooms = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await fetch('/api/rooms', {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { rooms?: RetroRoomDTO[] };
      if (Array.isArray(data.rooms)) {
        setRooms(data.rooms);
      }
    } catch {
      // Ignore transient network errors; WebSocket reconnect will resync
    }
  }, [enabled]);

  const sendSignal = useCallback((payload: Record<string, unknown>): boolean => {
    const serialized = JSON.stringify(payload);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(serialized);
        return true;
      } catch {
        return false;
      }
    }
    if (ws && ws.readyState === WebSocket.CONNECTING) {
      if (pendingQueueRef.current.length < 32) {
        pendingQueueRef.current.push(serialized);
      }
      return true;
    }
    return false;
  }, []);

  const subscribe = useCallback(
    (listener: RoomSignalListener, options?: SubscribeSignalOptions) => {
      pruneExpiredBuffers();
      listenersRef.current.add(listener);

      const replayRoomId = options?.replayRoomId?.trim() || '';
      if (replayRoomId) {
        roomSubscriberCountsRef.current.set(
          replayRoomId,
          (roomSubscriberCountsRef.current.get(replayRoomId) ?? 0) + 1
        );
        const buffered = signalBufferRef.current.get(replayRoomId);
        if (buffered) {
          signalBufferRef.current.delete(replayRoomId);
          if (buffered.offer) {
            try {
              listener(buffered.offer);
            } catch {
              // Isolate listener errors
            }
          }
          for (const cand of buffered.candidates) {
            try {
              listener(cand);
            } catch {
              // Isolate listener errors
            }
          }
        }
      } else {
        for (const [roomId, buffered] of Array.from(signalBufferRef.current.entries())) {
          if (!buffered.unobservedByAny) continue;
          signalBufferRef.current.delete(roomId);
          if (buffered.offer) {
            try {
              listener(buffered.offer);
            } catch {
              // Isolate listener errors
            }
          }
          for (const cand of buffered.candidates) {
            try {
              listener(cand);
            } catch {
              // Isolate listener errors
            }
          }
        }
      }

      return () => {
        listenersRef.current.delete(listener);
        if (replayRoomId) {
          const nextCount = (roomSubscriberCountsRef.current.get(replayRoomId) ?? 1) - 1;
          if (nextCount <= 0) {
            roomSubscriberCountsRef.current.delete(replayRoomId);
          } else {
            roomSubscriberCountsRef.current.set(replayRoomId, nextCount);
          }
        }
      };
    },
    [pruneExpiredBuffers]
  );

  const createRoom = useCallback(
    (params: { gameId: string; gameTitle: string; platform: string; maxPlayers: number }) =>
      sendSignal({
        type: 'create-room',
        gameId: params.gameId,
        gameTitle: params.gameTitle,
        platform: params.platform,
        maxPlayers: params.maxPlayers,
      }),
    [sendSignal]
  );

  const joinRoom = useCallback(
    (roomId: string) =>
      sendSignal({
        type: 'join-room',
        roomId,
      }),
    [sendSignal]
  );

  const leaveRoom = useCallback(
    (roomId?: string) => {
      if (roomId) {
        signalBufferRef.current.delete(roomId);
      } else {
        signalBufferRef.current.clear();
      }
      return sendSignal(roomId ? { type: 'leave-room', roomId } : { type: 'leave-room' });
    },
    [sendSignal]
  );

  useEffect(() => {
    if (!enabled) {
      setRooms([]);
      setConnected(false);
      signalBufferRef.current.clear();
      return;
    }

    let cancelled = false;
    void refreshRooms();

    const connect = () => {
      if (cancelled) return;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      let ws: WebSocket;
      try {
        ws = new WebSocket(buildRoomsWsUrl());
      } catch {
        scheduleReconnect();
        return;
      }

      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled || wsRef.current !== ws) {
          ws.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        setConnected(true);
        const queued = pendingQueueRef.current.splice(0);
        for (const msg of queued) {
          try {
            ws.send(msg);
          } catch {
            break;
          }
        }
      };

      ws.onmessage = (event) => {
        if (cancelled || typeof event.data !== 'string') return;
        let parsed: RoomsServerMessage;
        try {
          parsed = JSON.parse(event.data) as RoomsServerMessage;
        } catch {
          return;
        }
        if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') return;

        if (parsed.type === 'rooms-updated' && Array.isArray(parsed.rooms)) {
          setRooms(parsed.rooms);
        } else if (parsed.type === 'room-closed') {
          signalBufferRef.current.delete(parsed.roomId);
        } else if (parsed.type === 'offer') {
          pruneExpiredBuffers();
          const hasRoomSub = (roomSubscriberCountsRef.current.get(parsed.roomId) ?? 0) > 0;
          if (!hasRoomSub) {
            signalBufferRef.current.set(parsed.roomId, {
              offer: parsed,
              candidates: [],
              updatedAt: Date.now(),
              unobservedByAny: listenersRef.current.size === 0,
            });
          }
        } else if (parsed.type === 'ice-candidate' && parsed.from === 'host') {
          pruneExpiredBuffers();
          const hasRoomSub = (roomSubscriberCountsRef.current.get(parsed.roomId) ?? 0) > 0;
          if (!hasRoomSub) {
            const existing = signalBufferRef.current.get(parsed.roomId) ?? {
              candidates: [],
              updatedAt: Date.now(),
              unobservedByAny: listenersRef.current.size === 0,
            };
            if (existing.candidates.length < MAX_BUFFERED_ICE_CANDIDATES) {
              existing.candidates.push(parsed);
            }
            existing.updatedAt = Date.now();
            signalBufferRef.current.set(parsed.roomId, existing);
          }
        }

        for (const listener of listenersRef.current) {
          try {
            listener(parsed);
          } catch {
            // Isolate listener errors
          }
        }
      };

      ws.onerror = () => {
        // onclose handles cleanup and reconnect
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (cancelled) return;
        setConnected(false);
        scheduleReconnect();
      };
    };

    const scheduleReconnect = () => {
      if (cancelled) return;
      const attempt = reconnectAttemptRef.current;
      reconnectAttemptRef.current = Math.min(attempt + 1, 5);
      const delay = Math.min(10000, 1500 * Math.pow(1.6, attempt));
      reconnectTimerRef.current = window.setTimeout(connect, delay);
    };

    connect();

    return () => {
      cancelled = true;
      pendingQueueRef.current = [];
      signalBufferRef.current.clear();
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      setConnected(false);
    };
  }, [enabled, refreshRooms, pruneExpiredBuffers]);

  return {
    rooms,
    connected,
    sendSignal,
    subscribe,
    refreshRooms,
    createRoom,
    joinRoom,
    leaveRoom,
  };
}
