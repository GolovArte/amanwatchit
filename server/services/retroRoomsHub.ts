import crypto from 'crypto';
import type http from 'http';
import type { Duplex } from 'stream';
import { WebSocket, WebSocketServer } from 'ws';
import type { AppDatabase } from '../db/database.ts';
import { SESSION_COOKIE_NAME } from '../core/security.ts';
import { getSessionContextByToken } from './authService.ts';
import { canUserAccessRetro } from './retroRewardsService.ts';
import { RETRO_GAMES } from '../../src/features/retro/games.ts';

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

export interface RetroRoomGameInfo {
  id: string;
  title: string;
  platform: string;
  maxPlayers: number;
}

export type RetroGameResolver = (gameId: string) => RetroRoomGameInfo | null;

export interface RetroRoomsHubOptions {
  db?: AppDatabase;
  gameResolver?: RetroGameResolver;
  includeBuiltinsInDbResolver?: boolean;
  hostDisconnectGraceMs?: number;
  rateLimitWindowMs?: number;
  rateLimitMaxMessages?: number;
  rateLimitMaxIceMessages?: number;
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
  hostDisconnectedAt: number | null;
  hostGraceTimer: ReturnType<typeof setTimeout> | null;
  maxPlayers: number;
  slots: InternalSlot[];
  createdAt: string;
}

interface SocketRateBucket {
  general: number[];
  ice: number[];
}

const MAX_ACTIVE_ROOMS = 50;
const MAX_WS_PAYLOAD_BYTES = 64 * 1024;
const MAX_SDP_LENGTH = 32 * 1024;
const MAX_ICE_CANDIDATE_JSON_LENGTH = 4 * 1024;
const DEFAULT_HOST_DISCONNECT_GRACE_MS = 9_000;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 10_000;
const DEFAULT_RATE_LIMIT_MAX_MESSAGES = 60;
const DEFAULT_RATE_LIMIT_MAX_ICE_MESSAGES = 240;
const ROOM_ID_RE = /^[a-zA-Z0-9_-]{4,40}$/;

const BUILTIN_RETRO_GAMES_BY_ID = new Map<string, RetroRoomGameInfo>(
  RETRO_GAMES.map((g) => [
    g.id,
    {
      id: g.id,
      title: g.title,
      platform: g.platform,
      maxPlayers: g.maxPlayers ?? 1,
    },
  ])
);

export function createRetroGameResolverFromDb(
  db: AppDatabase,
  options?: { includeBuiltins?: boolean }
): RetroGameResolver {
  const includeBuiltins = options?.includeBuiltins ?? true;
  return (gameId: string): RetroRoomGameInfo | null => {
    const row = db
      .prepare('SELECT id, title, platform, max_players FROM retro_games WHERE id = ? LIMIT 1')
      .get(gameId) as
      | { id: string; title: string; platform: string; max_players: number }
      | undefined;

    if (row) {
      return {
        id: row.id,
        title: row.title,
        platform: row.platform,
        maxPlayers: Number(row.max_players ?? 1),
      };
    }

    if (includeBuiltins) {
      return BUILTIN_RETRO_GAMES_BY_ID.get(gameId) ?? null;
    }

    return null;
  };
}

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
  private readonly rateBuckets = new Map<string, SocketRateBucket>();
  private gameResolver: RetroGameResolver | null;
  private readonly hostDisconnectGraceMs: number;
  private readonly rateLimitWindowMs: number;
  private readonly rateLimitMaxMessages: number;
  private readonly rateLimitMaxIceMessages: number;

  constructor(options: RetroRoomsHubOptions = {}) {
    if (options.gameResolver) {
      this.gameResolver = options.gameResolver;
    } else if (options.db) {
      this.gameResolver = createRetroGameResolverFromDb(options.db, {
        includeBuiltins: options.includeBuiltinsInDbResolver ?? true,
      });
    } else {
      this.gameResolver = null;
    }
    this.hostDisconnectGraceMs =
      typeof options.hostDisconnectGraceMs === 'number' && options.hostDisconnectGraceMs >= 0
        ? options.hostDisconnectGraceMs
        : DEFAULT_HOST_DISCONNECT_GRACE_MS;
    this.rateLimitWindowMs =
      typeof options.rateLimitWindowMs === 'number' && options.rateLimitWindowMs > 0
        ? options.rateLimitWindowMs
        : DEFAULT_RATE_LIMIT_WINDOW_MS;
    this.rateLimitMaxMessages =
      typeof options.rateLimitMaxMessages === 'number' && options.rateLimitMaxMessages > 0
        ? options.rateLimitMaxMessages
        : DEFAULT_RATE_LIMIT_MAX_MESSAGES;
    this.rateLimitMaxIceMessages =
      typeof options.rateLimitMaxIceMessages === 'number' && options.rateLimitMaxIceMessages > 0
        ? options.rateLimitMaxIceMessages
        : DEFAULT_RATE_LIMIT_MAX_ICE_MESSAGES;
  }

  attachDatabaseIfUnset(db: AppDatabase): void {
    if (!this.gameResolver) {
      this.gameResolver = createRetroGameResolverFromDb(db, { includeBuiltins: true });
    }
  }

  checkRateLimit(clientId: string, messageType: string, now = Date.now()): boolean {
    let bucket = this.rateBuckets.get(clientId);
    if (!bucket) {
      bucket = { general: [], ice: [] };
      this.rateBuckets.set(clientId, bucket);
    }

    const cutoff = now - this.rateLimitWindowMs;
    const isIce = messageType === 'ice-candidate';
    const list = isIce ? bucket.ice : bucket.general;
    const maxCount = isIce ? this.rateLimitMaxIceMessages : this.rateLimitMaxMessages;

    while (list.length > 0 && list[0] <= cutoff) {
      list.shift();
    }

    if (list.length >= maxCount) {
      return false;
    }

    list.push(now);
    return true;
  }

  registerClient(client: RoomClientConnection): void {
    this.clients.set(client.id, client);

    // If this user had a room inside the host disconnect grace period, cleanly reattach them as host
    let restoredAny = false;
    for (const room of this.rooms.values()) {
      if (room.hostClient.userId === client.userId && room.hostDisconnectedAt !== null) {
        if (room.hostGraceTimer) {
          clearTimeout(room.hostGraceTimer);
          room.hostGraceTimer = null;
        }
        room.hostDisconnectedAt = null;
        room.hostClient = client;
        if (room.slots[0]) {
          room.slots[0].client = client;
        }
        restoredAny = true;
      }
    }

    client.sendJson({
      type: 'rooms-updated',
      rooms: this.listRooms(),
    });

    if (restoredAny) {
      this.broadcastRoomsUpdated();
    }
  }

  unregisterClient(clientId: string): void {
    const client = this.clients.get(clientId);
    this.clients.delete(clientId);
    this.rateBuckets.delete(clientId);
    if (!client) return;

    let changed = false;

    // 1. If this client hosted any room, apply short grace-period (or delete immediately if 0ms)
    for (const [roomId, room] of Array.from(this.rooms.entries())) {
      if (room.hostClient.id === clientId) {
        if (this.hostDisconnectGraceMs <= 0) {
          this.deleteRoomInternal(roomId, 'Хост закрыл комнату или отключился.');
          changed = true;
        } else {
          if (room.hostGraceTimer) {
            clearTimeout(room.hostGraceTimer);
            room.hostGraceTimer = null;
          }
          room.hostDisconnectedAt = Date.now();
          const timer = setTimeout(() => {
            const current = this.rooms.get(roomId);
            if (!current || current !== room || current.hostDisconnectedAt === null) {
              return;
            }
            current.hostGraceTimer = null;
            this.deleteRoomInternal(roomId, 'Хост закрыл комнату или отключился.');
            this.broadcastRoomsUpdated();
          }, this.hostDisconnectGraceMs);
          if (typeof timer.unref === 'function') {
            timer.unref();
          }
          room.hostGraceTimer = timer;
        }
      }
    }

    // 2. If this client occupied any guest slot, vacate it and notify the host
    for (const room of this.rooms.values()) {
      for (let i = 1; i < room.slots.length; i += 1) {
        const slot = room.slots[i];
        if (slot.client && slot.client.id === clientId) {
          const departingName = slot.client.username;
          slot.client = null;
          if (room.hostDisconnectedAt === null) {
            room.hostClient.sendJson({
              type: 'leave-room',
              roomId: room.roomId,
              slotIndex: i,
              guestName: departingName,
            });
          }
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
      gameTitle?: unknown;
      platform?: unknown;
      maxPlayers?: unknown;
    }
  ): RetroRoomDTO | null {
    const gameId = sanitizeShortText(params.gameId, 120);
    if (!gameId) {
      hostClient.sendJson({
        type: 'room-error',
        code: 'invalid_room_params',
        message: 'Некорректные данные игры для создания комнаты.',
      });
      return null;
    }

    let gameTitle: string;
    let platform: string;
    let maxPlayers: number;

    if (this.gameResolver) {
      const resolved = this.gameResolver(gameId);
      if (!resolved) {
        hostClient.sendJson({
          type: 'room-error',
          code: 'game_not_found',
          message: 'Игра не найдена в каталоге.',
        });
        return null;
      }
      if (!Number.isInteger(resolved.maxPlayers) || resolved.maxPlayers < 2) {
        hostClient.sendJson({
          type: 'room-error',
          code: 'invalid_max_players',
          message: 'Комната поддерживается только для игр от 2 до 4 игроков.',
        });
        return null;
      }
      gameTitle = sanitizeShortText(resolved.title, 160);
      platform = sanitizeShortText(resolved.platform, 64);
      maxPlayers = Math.min(4, Math.max(2, Math.trunc(resolved.maxPlayers)));
      if (!gameTitle || !platform) {
        hostClient.sendJson({
          type: 'room-error',
          code: 'invalid_room_params',
          message: 'Некорректные данные игры для создания комнаты.',
        });
        return null;
      }
    } else {
      gameTitle = sanitizeShortText(params.gameTitle, 160);
      platform = sanitizeShortText(params.platform, 64);
      const maxPlayersRaw = Number(params.maxPlayers);

      if (!gameTitle || !platform) {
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
      maxPlayers = maxPlayersRaw;
    }

    // Close any previous room hosted by the exact same connection or pending grace-period room for this user
    for (const [existingId, existingRoom] of Array.from(this.rooms.entries())) {
      if (
        existingRoom.hostClient.id === hostClient.id ||
        (existingRoom.hostClient.userId === hostClient.userId &&
          existingRoom.hostDisconnectedAt !== null)
      ) {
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
    const slots: InternalSlot[] = Array.from({ length: maxPlayers }, (_, index) => ({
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
      hostDisconnectedAt: null,
      hostGraceTimer: null,
      maxPlayers,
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

    if (room.hostDisconnectedAt === null) {
      room.hostClient.sendJson({
        type: 'join-room',
        roomId: room.roomId,
        slotIndex: freeSlot.slotIndex,
        guestName: guestClient.username,
        guestUserId: guestClient.userId,
      });
    }

    this.broadcastRoomsUpdated();
    return { room: dto, slotIndex: freeSlot.slotIndex };
  }

  leaveRoom(client: RoomClientConnection, roomIdRaw?: unknown): void {
    const requestedRoomId = typeof roomIdRaw === 'string' ? roomIdRaw.trim() : '';
    let changed = false;

    for (const [roomId, room] of Array.from(this.rooms.entries())) {
      if (requestedRoomId && roomId !== requestedRoomId) continue;

      if (room.hostClient.id === client.id) {
        // Explicit leave-room closes the room immediately (no grace period)
        this.deleteRoomInternal(roomId, 'Хост закрыл комнату.');
        changed = true;
        continue;
      }

      for (let i = 1; i < room.slots.length; i += 1) {
        const slot = room.slots[i];
        if (slot.client && slot.client.id === client.id) {
          const guestName = slot.client.username;
          slot.client = null;
          if (room.hostDisconnectedAt === null) {
            room.hostClient.sendJson({
              type: 'leave-room',
              roomId: room.roomId,
              slotIndex: i,
              guestName,
            });
          }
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

    if (!this.checkRateLimit(client.id, type)) {
      client.sendJson({
        type: 'room-error',
        code: 'rate_limited',
        message: 'Слишком много запросов. Подождите несколько секунд.',
      });
      return;
    }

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

    if (type === 'guest-ready') {
      const roomId = typeof msg.roomId === 'string' ? msg.roomId.trim() : '';
      const room = this.rooms.get(roomId);
      if (!room || room.hostDisconnectedAt !== null) return;
      const guestSlot = room.slots.find((s, idx) => idx >= 1 && s.client?.id === client.id);
      if (!guestSlot) return;

      room.hostClient.sendJson({
        type: 'guest-ready',
        roomId: room.roomId,
        slotIndex: guestSlot.slotIndex,
        guestName: client.username,
      });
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
      if (!room || room.hostDisconnectedAt !== null) return;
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

      if (room.hostDisconnectedAt !== null) return;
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
    this.rateBuckets.clear();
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
          if (room.hostDisconnectedAt === null) {
            room.hostClient.sendJson({
              type: 'leave-room',
              roomId: room.roomId,
              slotIndex: i,
              guestName,
            });
          }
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
    if (room.hostGraceTimer) {
      clearTimeout(room.hostGraceTimer);
      room.hostGraceTimer = null;
    }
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
  hub.attachDatabaseIfUnset(db);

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
          if (!hub.checkRateLimit(clientId, 'invalid')) {
            connection.sendJson({
              type: 'room-error',
              code: 'rate_limited',
              message: 'Слишком много запросов. Подождите несколько секунд.',
            });
            return;
          }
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
