import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildRoomsWsUrl,
  type RetroRoomDTO,
  type RoomsServerMessage,
} from './webrtcConfig';

type RoomSignalListener = (message: RoomsServerMessage) => void;

export interface UseRetroRoomsResult {
  rooms: RetroRoomDTO[];
  connected: boolean;
  sendSignal: (payload: Record<string, unknown>) => boolean;
  subscribe: (listener: RoomSignalListener) => () => void;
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
  const pendingQueueRef = useRef<string[]>([]);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);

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

  const subscribe = useCallback((listener: RoomSignalListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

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
    (roomId?: string) =>
      sendSignal(roomId ? { type: 'leave-room', roomId } : { type: 'leave-room' }),
    [sendSignal]
  );

  useEffect(() => {
    if (!enabled) {
      setRooms([]);
      setConnected(false);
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
  }, [enabled, refreshRooms]);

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
