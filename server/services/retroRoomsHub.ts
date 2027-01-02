import crypto from 'crypto';
import type http from 'http';
import type { Duplex } from 'stream';
import { WebSocket, WebSocketServer } from 'ws';
import type { AppDatabase } from '../db/database.ts';
import { SESSION_COOKIE_NAME } from '../core/security.ts';
import { getSessionContextByToken } from './authService.ts';
import { canUserAccessRetro } from './retroRewardsService.ts';

export interface RetroRoomSlotDTO {
  slotIndex: number;
  occupied: boolean;
  role: 'host' | 'guest';
  username: string | null;
  userId: number | null;
}

export interface RetroRoomDTO {
  roomId: string;
  gameId: string;
  gameTitle: string;
  platform: string;
  hostName: string;
  hostUserId: number;
  maxPlayers: number;
  occupiedCount: number;
  slots: RetroRoomSlotDTO[];
  createdAt: string;
}

export interface RoomClientConnection {
  id: string;
  userId: number;
  username: string;
  sendJson: (payload: unknown) => void;
  close?: () => void;
}

interface InternalSlot {
  slotIndex: number;
  role: 'host' | 'guest';
  client: RoomClientConnection | null;
}

interface InternalRoom {
  roomId: string;
  gameId: string;
  gameTitle: string;
  platform: string;
  hostClient: RoomClientConnection;
  maxPlayers: number;
  slots: InternalSlot[];
  createdAt: string;
}

const MAX_ACTIVE_ROOMS = 50;
const MAX_WS_PAYLOAD_BYTES = 64 * 1024;
const MAX_SDP_LENGTH = 32 * 1024;
const MAX_ICE_CANDIDATE_JSON_LENGTH = 4 * 1024;
const ROOM_ID_RE = /^[a-zA-Z0-9_-]{4,40}$/;

function sanitizeShortText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function generateRoomId(): string {
  return crypto.randomBytes(6).toString('base64url');
}

function isValidSdpPayload(raw: unknown, expectedType: 'offer' | 'answer'): raw is { type: string; sdp: string } {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Record<string, unknown>;
  if (candidate.type !== expectedType) return false;
  if (typeof candidate.sdp !== 'string') return false;
  if (candidate.sdp.length === 0 || candidate.sdp.length > MAX_SDP_LENGTH) return false;
  return true;
}

function isValidIceCandidatePayload(raw: unknown): raw is Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  try {
    const serialized = JSON.stringify(raw);
    return serialized.length > 0 && serialized.length <= MAX_ICE_CANDIDATE_JSON_LENGTH;
  } catch {
    return false;
  }
}

export class RetroRoomsHub {
  private readonly clients = new Map<string, RoomClientConnection>();
  private readonly rooms = new Map<string, InternalRoom>();

  registerClient(client: RoomClientConnection): void {
    this.clients.set(client.id, client);
    client.sendJson({
      type: 'rooms-updated',
      rooms: this.listRooms(),
    });
  }

  unregisterClient(clientId: string): void {
    const client = this.clients.get(clientId);
    this.clients.delete(clientId);
    if (!client) return;

    let changed = false;

    // 1. If this client hosted any room, close and delete it
    for (const [roomId, room] of Array.from(this.rooms.entries())) {
      if (room.hostClient.id === clientId) {
        this.deleteRoomInternal(roomId, 'Хост закрыл комнату или отключился.');
        changed = true;
      }
    }

    // 2. If this client occupied any guest slot, vacate it and notify the host
    for (const room of this.rooms.values()) {
      for (let i = 1; i < room.slots.length; i += 1) {
        const slot = room.slots[i];
        if (slot.client && slot.client.id === clientId) {
          const departingName = slot.client.username;
          slot.client = null;
          room.hostClient.sendJson({
            type: 'leave-room',
            roomId: room.roomId,
            slotIndex: i,
            guestName: departingName,
          });
          changed = true;
        }
      }
    }

    if (changed) {
      this.broadcastRoomsUpdated();
    }
  }

  listRooms(): RetroRoomDTO[] {
    return Array.from(this.rooms.values()).map((room) => this.toRoomDTO(room));
  }

  getRoom(roomId: string): RetroRoomDTO | null {
    const room = this.rooms.get(roomId);
    return room ? this.toRoomDTO(room) : null;
  }

  createRoom(
    hostClient: RoomClientConnection,
    params: {
      gameId: unknown;
      gameTitle: unknown;
      platform: unknown;
      maxPlayers: unknown;
    }
  ): RetroRoomDTO | null {
    const gameId = sanitizeShortText(params.gameId, 120);
    const gameTitle = sanitizeShortText(params.gameTitle, 160);
    const platform = sanitizeShortText(params.platform, 64);
    const maxPlayersRaw = Number(params.maxPlayers);

    if (!gameId || !gameTitle || !platform) {
      hostClient.sendJson({
        type: 'room-error',
        code: 'invalid_room_params',
        message: 'Некорректные данные игры для создания комнаты.',
      });
      return null;
    }

    if (!Number.isInteger(maxPlayersRaw) || maxPlayersRaw < 2 || maxPlayersRaw > 4) {
      hostClient.sendJson({
        type: 'room-error',
        code: 'invalid_max_players',
        message: 'Комната поддерживается только для игр от 2 до 4 игроков.',
      });
      return null;
    }

    // Close any previous room hosted by the exact same connection
    for (const [existingId, existingRoom] of Array.from(this.rooms.entries())) {
      if (existingRoom.hostClient.id === hostClient.id) {
        this.deleteRoomInternal(existingId, 'Хост создал новую комнату.');
      }
    }

    if (this.rooms.size >= MAX_ACTIVE_ROOMS) {
      hostClient.sendJson({
        type: 'room-error',
        code: 'rooms_limit_reached',
        message: 'Достигнут лимит активных комнат. Попробуйте чуть позже.',
      });
      return null;
    }

    let roomId = generateRoomId();
    while (this.rooms.has(roomId)) {
      roomId = generateRoomId();
    }

    // Strictly allocate EXACTLY `maxPlayers` slots (no extra slots 3/4 for 2-player games)
    const slots: InternalSlot[] = Array.from({ length: maxPlayersRaw }, (_, index) => ({
      slotIndex: index,
      role: index === 0 ? 'host' : 'guest',
      client: index === 0 ? hostClient : null,
    }));

    const room: InternalRoom = {
      roomId,
      gameId,
      gameTitle,
      platform,
      hostClient,
      maxPlayers: maxPlayersRaw,
      slots,
      createdAt: new Date().toISOString(),
    };

    this.rooms.set(roomId, room);
    const dto = this.toRoomDTO(room);

    hostClient.sendJson({
      type: 'room-created',
      room: dto,
    });
    this.broadcastRoomsUpdated();
    return dto;
  }

  joinRoom(guestClient: RoomClientConnection, roomIdRaw: unknown): { room: RetroRoomDTO; slotIndex: number } | null {
    const roomId = typeof roomIdRaw === 'string' ? roomIdRaw.trim() : '';
    if (!ROOM_ID_RE.test(roomId)) {
      guestClient.sendJson({
        type: 'room-error',
        code: 'room_not_found',
        message: 'Комната не найдена или уже закрыта.',
      });
      return null;
    }

    const room = this.rooms.get(roomId);
    if (!room) {
      guestClient.sendJson({
        type: 'room-error',
        code: 'room_not_found',
        message: 'Комната не найдена или уже закрыта.',
      });
      return null;
    }

    if (room.hostClient.id === guestClient.id) {
      guestClient.sendJson({
        type: 'room-error',
        code: 'cannot_join_own_room',
        message: 'Вы уже являетесь хостом этой комнаты.',
      });
      return null;
    }

    // Leave any other room where this connection is currently a guest
    this.removeGuestFromOtherRooms(guestClient.id, roomId);

    // Check if already occupying a slot in this room
    const existingSlot = room.slots.find((s, idx) => idx > 0 && s.client?.id === guestClient.id);
    if (existingSlot) {
      const dto = this.toRoomDTO(room);
      guestClient.sendJson({
        type: 'room-joined',
        room: dto,
        slotIndex: existingSlot.slotIndex,
      });
      return { room: dto, slotIndex: existingSlot.slotIndex };
    }

    // Find first free guest slot strictly in range [1 .. maxPlayers - 1]
    const freeSlot = room.slots.find((s, idx) => idx >= 1 && s.client === null);
    if (!freeSlot) {
      guestClient.sendJson({
        type: 'room-error',
        code: 'room_full',
        message: 'В комнате нет свободных мест.',
      });
      return null;
    }

    freeSlot.client = guestClient;
    const dto = this.toRoomDTO(room);

    guestClient.sendJson({
      type: 'room-joined',
      room: dto,
      slotIndex: freeSlot.slotIndex,
    });

    room.hostClient.sendJson({
      type: 'join-room',
      roomId: room.roomId,
      slotIndex: freeSlot.slotIndex,
      guestName: guestClient.username,
      guestUserId: guestClient.userId,
    });

    this.broadcastRoomsUpdated();
    return { room: dto, slotIndex: freeSlot.slotIndex };
  }

  leaveRoom(client: RoomClientConnection, roomIdRaw?: unknown): void {
    const requestedRoomId = typeof roomIdRaw === 'string' ? roomIdRaw.trim() : '';
    let changed = false;

    for (const [roomId, room] of Array.from(this.rooms.entries())) {
      if (requestedRoomId && roomId !== requestedRoomId) continue;

      if (room.hostClient.id === client.id) {
        this.deleteRoomInternal(roomId, 'Хост закрыл комнату.');
        changed = true;
        continue;
      }

      for (let i = 1; i < room.slots.length; i += 1) {
        const slot = room.slots[i];
        if (slot.client && slot.client.id === client.id) {
          const guestName = slot.client.username;
          slot.client = null;
          room.hostClient.sendJson({
            type: 'leave-room',
            roomId: room.roomId,
            slotIndex: i,
            guestName,
          });
          changed = true;
        }
      }
    }

    if (changed) {
      this.broadcastRoomsUpdated();
    }
  }

  handleMessage(client: RoomClientConnection, rawData: unknown): void {
    if (!rawData || typeof rawData !== 'object') return;
    const msg = rawData as Record<string, unknown>;
    const type = typeof msg.type === 'string' ? msg.type : '';

    if (type === 'create-room') {
      this.createRoom(client, {
        gameId: msg.gameId,
        gameTitle: msg.gameTitle,
        platform: msg.platform,
        maxPlayers: msg.maxPlayers,
      });
      return;
    }

    if (type === 'join-room') {
      this.joinRoom(client, msg.roomId);
      return;
    }

    if (type === 'leave-room') {
      this.leaveRoom(client, msg.roomId);
      return;
    }

    if (type === 'offer') {
      const roomId = typeof msg.roomId === 'string' ? msg.roomId.trim() : '';
      const slotIndex = Number(msg.slotIndex);
      const room = this.rooms.get(roomId);
      if (!room || room.hostClient.id !== client.id) return;
      if (!Number.isInteger(slotIndex) || slotIndex < 1 || slotIndex >= room.slots.length) return;
      if (!isValidSdpPayload(msg.sdp, 'offer')) return;

      const targetGuest = room.slots[slotIndex]?.client;
      if (!targetGuest) return;
      targetGuest.sendJson({
        type: 'offer',
        roomId: room.roomId,
        slotIndex,
        sdp: msg.sdp,
      });
      return;
    }

    if (type === 'answer') {
      const roomId = typeof msg.roomId === 'string' ? msg.roomId.trim() : '';
      const room = this.rooms.get(roomId);
      if (!room) return;
      if (!isValidSdpPayload(msg.sdp, 'answer')) return;

      const guestSlot = room.slots.find((s, idx) => idx >= 1 && s.client?.id === client.id);
      if (!guestSlot) return;

      room.hostClient.sendJson({
        type: 'answer',
        roomId: room.roomId,
        slotIndex: guestSlot.slotIndex,
        sdp: msg.sdp,
      });
      return;
    }

    if (type === 'ice-candidate') {
      const roomId = typeof msg.roomId === 'string' ? msg.roomId.trim() : '';
      const room = this.rooms.get(roomId);
      if (!room) return;
      if (!isValidIceCandidatePayload(msg.candidate)) return;

      if (room.hostClient.id === client.id) {
        const targetSlot = Number(msg.slotIndex);
        if (!Number.isInteger(targetSlot) || targetSlot < 1 || targetSlot >= room.slots.length) {
          return;
        }
        const targetGuest = room.slots[targetSlot]?.client;
        if (!targetGuest) return;
        targetGuest.sendJson({
          type: 'ice-candidate',
          roomId: room.roomId,
          slotIndex: targetSlot,
          from: 'host',
          candidate: msg.candidate,
        });
        return;
      }

      const guestSlot = room.slots.find((s, idx) => idx >= 1 && s.client?.id === client.id);
      if (!guestSlot) return;
      room.hostClient.sendJson({
        type: 'ice-candidate',
        roomId: room.roomId,
        slotIndex: guestSlot.slotIndex,
        from: 'guest',
        candidate: msg.candidate,
      });
    }
  }

  closeAll(): void {
    for (const [roomId] of Array.from(this.rooms.entries())) {
      this.deleteRoomInternal(roomId, 'Сервер перезапускается.');
    }
    for (const client of this.clients.values()) {
      try {
        client.close?.();
      } catch {
        // ignore close errors
      }
    }
    this.clients.clear();
  }

  private removeGuestFromOtherRooms(clientId: string, keepRoomId: string): void {
    let changed = false;
    for (const room of this.rooms.values()) {
      if (room.roomId === keepRoomId) continue;
      for (let i = 1; i < room.slots.length; i += 1) {
        const slot = room.slots[i];
        if (slot.client && slot.client.id === clientId) {
          const guestName = slot.client.username;
          slot.client = null;
          room.hostClient.sendJson({
            type: 'leave-room',
            roomId: room.roomId,
            slotIndex: i,
            guestName,
          });
          changed = true;
        }
      }
    }
    if (changed) {
      this.broadcastRoomsUpdated();
    }
  }

  private deleteRoomInternal(roomId: string, reason: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    this.rooms.delete(roomId);
    for (let i = 1; i < room.slots.length; i += 1) {
      const guest = room.slots[i].client;
      if (guest) {
        guest.sendJson({
          type: 'room-closed',
          roomId,
          reason,
        });
      }
    }
  }

  private broadcastRoomsUpdated(): void {
    const payload = {
      type: 'rooms-updated',
      rooms: this.listRooms(),
    };
    for (const client of this.clients.values()) {
      client.sendJson(payload);
    }
  }

  private toRoomDTO(room: InternalRoom): RetroRoomDTO {
    const slots: RetroRoomSlotDTO[] = room.slots.map((slot) => ({
      slotIndex: slot.slotIndex,
      occupied: Boolean(slot.client),
      role: slot.role,
      username: slot.client?.username ?? null,
      userId: slot.client?.userId ?? null,
    }));
    const occupiedCount = slots.reduce((sum, s) => sum + (s.occupied ? 1 : 0), 0);
    return {
      roomId: room.roomId,
      gameId: room.gameId,
      gameTitle: room.gameTitle,
      platform: room.platform,
      hostName: room.hostClient.username,
      hostUserId: room.hostClient.userId,
      maxPlayers: room.maxPlayers,
      occupiedCount,
      slots,
      createdAt: room.createdAt,
    };
  }
}

function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isAllowedWsOrigin(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  const isTest = process.env.NODE_ENV === 'test' || process.env.VITEST === 'true';

  if (!origin) {
    return isTest;
  }

  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }

    if (process.env.NODE_ENV !== 'production') {
      if (
        parsed.origin === 'http://localhost:3000' ||
        parsed.origin === 'http://127.0.0.1:3000'
      ) {
        return true;
      }
    }

    const appUrl = process.env.APP_URL;
    if (appUrl) {
      try {
        if (parsed.origin === new URL(appUrl).origin) {
          return true;
        }
      } catch {
        // ignore invalid APP_URL
      }
    }

    const host = req.headers.host?.trim();
    if (host && parsed.host === host) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

function rejectUpgrade(socket: Duplex, statusCode: number, statusText: string): void {
  try {
    socket.write(
      `HTTP/1.1 ${statusCode} ${statusText}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`
    );
  } catch {
    // ignore write error on closed socket
  }
  socket.destroy();
}

export function attachRetroRoomsWebSocket(
  httpServer: http.Server,
  db: AppDatabase,
  hub: RetroRoomsHub
): WebSocketServer {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  const aliveMap = new WeakMap<WebSocket, boolean>();

  const heartbeatInterval = setInterval(() => {
    for (const ws of wss.clients) {
      if (aliveMap.get(ws) === false) {
        ws.terminate();
        continue;
      }
      aliveMap.set(ws, false);
      try {
        ws.ping();
      } catch {
        ws.terminate();
      }
    }
  }, 30_000);
  heartbeatInterval.unref();

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  httpServer.on('upgrade', (req, socket, head) => {
    const rawUrl = req.url ?? '/';
    let pathname = '/';
    try {
      pathname = new URL(rawUrl, 'http://localhost').pathname;
    } catch {
      rejectUpgrade(socket, 400, 'Bad Request');
      return;
    }

    if (pathname !== '/ws/rooms') {
      return;
    }

    if (!isAllowedWsOrigin(req)) {
      rejectUpgrade(socket, 403, 'Forbidden');
      return;
    }

    const cookies = parseCookieHeader(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    const sessionCtx = getSessionContextByToken(db, token);

    if (!sessionCtx?.user) {
      rejectUpgrade(socket, 401, 'Unauthorized');
      return;
    }
    if (sessionCtx.user.terms_accepted === false) {
      rejectUpgrade(socket, 403, 'Forbidden');
      return;
    }
    if (!canUserAccessRetro(db, sessionCtx.user)) {
      rejectUpgrade(socket, 403, 'Forbidden');
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const clientId = crypto.randomUUID();
      aliveMap.set(ws, true);

      ws.on('pong', () => {
        aliveMap.set(ws, true);
      });

      const connection: RoomClientConnection = {
        id: clientId,
        userId: sessionCtx.user.id,
        username: sessionCtx.user.username,
        sendJson(payload: unknown) {
          if (ws.readyState !== WebSocket.OPEN) return;
          try {
            ws.send(JSON.stringify(payload));
          } catch {
            // ignore broken pipe; close event will clean up
          }
        },
        close() {
          try {
            ws.close();
          } catch {
            // ignore
          }
        },
      };

      hub.registerClient(connection);

      ws.on('message', (data) => {
        try {
          const text = typeof data === 'string' ? data : data.toString('utf8');
          const parsed: unknown = JSON.parse(text);
          hub.handleMessage(connection, parsed);
        } catch {
          connection.sendJson({
            type: 'room-error',
            code: 'invalid_json',
            message: 'Некорректный формат сообщения.',
          });
        }
      });

      ws.on('close', () => {
        hub.unregisterClient(clientId);
      });

      ws.on('error', () => {
        hub.unregisterClient(clientId);
      });
    });
  });

  return wss;
}
