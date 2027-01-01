import type { Request, Response } from 'express';
import { getCurrentAppVersion, type AppVersionInfo } from './versionService.ts';

export interface NotificationPushPayload {
  scope:
    | 'shop'
    | 'trades'
    | 'news_comments'
    | 'inventory_grants'
    | 'year_recap'
    | 'ny_quest'
    | 'retro_config'
    | 'all';
  action: 'published' | 'cleared' | 'created' | 'updated' | 'seen' | 'deleted';
  announcement_id?: number;
  trade_id?: number;
  post_id?: number;
  year?: number;
  is_revealed?: boolean;
}

interface SseClient {
  id: number;
  res: Response;
  userId: number | null;
  tokenHash: string | null;
  expiresAtMs: number | null;
  ip: string;
  connectedAtMs: number;
}

export interface SseClientSessionInfo {
  tokenHash?: string | null;
  expiresAtMs?: number | null;
}

const HEARTBEAT_INTERVAL_MS = 25_000;
const VERSION_WATCH_INTERVAL_MS = 5_000;
const MAX_CONNECTED_CLIENTS = 2000;
const MAX_CONNECTIONS_PER_IP = 20;
export const MAX_SSE_WRITABLE_BYTES = 64 * 1024;

/**
 * Lightweight Server-Sent Events (SSE) hub broadcasting deploy version changes
 * and real-time site notifications (shop announcements & incoming trades) to
 * all connected browser tabs without requiring manual page refreshes.
 */
export class RealtimeHub {
  private readonly clients = new Map<number, SseClient>();
  private nextClientId = 1;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private versionWatchTimer: ReturnType<typeof setInterval> | null = null;
  private lastKnownVersion: string | null = null;
  private readonly getVersion: () => AppVersionInfo;

  constructor(getVersion: () => AppVersionInfo = getCurrentAppVersion) {
    this.getVersion = getVersion;
  }

  public get clientCount(): number {
    return this.clients.size;
  }

  public getOnlineSummary(): {
    authenticatedUsers: Array<{
      userId: number;
      connectionsCount: number;
      earliestConnectedAtMs: number;
    }>;
    authenticatedConnections: number;
    guestConnections: number;
  } {
    const now = Date.now();
    const byUser = new Map<number, { count: number; earliest: number }>();
    let guestConnections = 0;
    let authenticatedConnections = 0;

    for (const client of Array.from(this.clients.values())) {
      if (client.res.writableEnded || client.res.destroyed) {
        this.clients.delete(client.id);
        continue;
      }
      if (client.expiresAtMs !== null && client.expiresAtMs <= now) {
        this.disconnectClient(client.id);
        continue;
      }
      if (client.userId === null) {
        guestConnections += 1;
        continue;
      }
      authenticatedConnections += 1;
      const prev = byUser.get(client.userId);
      if (!prev) {
        byUser.set(client.userId, { count: 1, earliest: client.connectedAtMs });
      } else {
        prev.count += 1;
        if (client.connectedAtMs < prev.earliest) {
          prev.earliest = client.connectedAtMs;
        }
      }
    }

    const authenticatedUsers = Array.from(byUser.entries()).map(([userId, info]) => ({
      userId,
      connectionsCount: info.count,
      earliestConnectedAtMs: info.earliest,
    }));

    return {
      authenticatedUsers,
      authenticatedConnections,
      guestConnections,
    };
  }

  public attachClient(
    req: Request,
    res: Response,
    userId: number | null,
    sessionInfo?: SseClientSessionInfo
  ): void {
    const clientIp = (req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
    const now = Date.now();

    // Prune closed or expired sockets and count open connections from this IP
    let sameIpCount = 0;
    for (const existing of Array.from(this.clients.values())) {
      if (existing.res.writableEnded || existing.res.destroyed) {
        this.clients.delete(existing.id);
        continue;
      }
      if (existing.expiresAtMs !== null && existing.expiresAtMs <= now) {
        this.disconnectClient(existing.id);
        continue;
      }
      if (existing.ip === clientIp) {
        sameIpCount += 1;
      }
    }

    if (sameIpCount >= MAX_CONNECTIONS_PER_IP) {
      res.status(429).json({
        detail: 'Превышен лимит одновременных подключений уведомлений с одного адреса.',
      });
      return;
    }

    // Enforce safe upper bound on open streams: always evict guests before authenticated users
    if (this.clients.size >= MAX_CONNECTED_CLIENTS) {
      let guestToEvictId: number | undefined;
      for (const existing of this.clients.values()) {
        if (existing.userId === null) {
          guestToEvictId = existing.id;
          break;
        }
      }

      if (guestToEvictId !== undefined) {
        this.disconnectClient(guestToEvictId);
      } else if (userId === null) {
        // Pool is full of authenticated users; never let a guest evict an authenticated user
        res.status(503).json({
          detail: 'Сервер live-уведомлений временно перегружен. Попробуйте позже.',
        });
        return;
      } else {
        const oldestId = this.clients.keys().next().value;
        if (oldestId !== undefined) {
          this.disconnectClient(oldestId);
        }
      }
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const id = this.nextClientId++;
    const tokenHash =
      userId !== null && typeof sessionInfo?.tokenHash === 'string' && sessionInfo.tokenHash
        ? sessionInfo.tokenHash
        : null;
    const expiresAtMs =
      userId !== null &&
      typeof sessionInfo?.expiresAtMs === 'number' &&
      Number.isFinite(sessionInfo.expiresAtMs)
        ? sessionInfo.expiresAtMs
        : null;
    const client: SseClient = {
      id,
      res,
      userId,
      tokenHash,
      expiresAtMs,
      ip: clientIp,
      connectedAtMs: now,
    };
    this.clients.set(id, client);

    res.on?.('error', () => {
      this.disconnectClient(id);
    });

    req.on('close', () => {
      this.clients.delete(id);
      if (this.clients.size === 0) {
        this.stopTimers();
      }
    });

    // Suggest quick auto-reconnect after deploy restarts
    this.safeWrite(client, 'retry: 2500\n\n');
    if (!this.clients.has(id)) {
      return;
    }

    const currentVersion = this.getVersion();
    if (this.lastKnownVersion !== null && this.lastKnownVersion !== currentVersion.version) {
      this.broadcastVersion(currentVersion);
    } else {
      this.lastKnownVersion = currentVersion.version;
      this.sendEventToClient(client, 'version', currentVersion);
    }

    if (this.clients.size > 0) {
      this.ensureTimersRunning();
    }
  }

  public disconnectSession(tokenHash: string): number {
    if (!tokenHash) return 0;
    let disconnected = 0;
    for (const client of Array.from(this.clients.values())) {
      if (client.tokenHash === tokenHash) {
        this.disconnectClient(client.id);
        disconnected += 1;
      }
    }
    return disconnected;
  }

  public disconnectUser(userId: number): number {
    let disconnected = 0;
    for (const client of Array.from(this.clients.values())) {
      if (client.userId === userId) {
        this.disconnectClient(client.id);
        disconnected += 1;
      }
    }
    return disconnected;
  }

  public pruneExpiredSessions(nowMs = Date.now()): number {
    let disconnected = 0;
    for (const client of Array.from(this.clients.values())) {
      if (client.expiresAtMs !== null && client.expiresAtMs <= nowMs) {
        this.disconnectClient(client.id);
        disconnected += 1;
      }
    }
    return disconnected;
  }

  public broadcastVersion(versionInfo: AppVersionInfo): void {
    this.lastKnownVersion = versionInfo.version;
    for (const client of this.clients.values()) {
      this.sendEventToClient(client, 'version', versionInfo);
    }
  }

  public notifyAllAuthenticated(payload: NotificationPushPayload): void {
    const now = Date.now();
    for (const client of Array.from(this.clients.values())) {
      if (client.expiresAtMs !== null && client.expiresAtMs <= now) {
        this.disconnectClient(client.id);
        continue;
      }
      if (client.userId !== null) {
        this.sendEventToClient(client, 'notifications:updated', payload);
      }
    }
  }

  public notifyUsers(userIds: number[], payload: NotificationPushPayload): void {
    if (userIds.length === 0) return;
    const now = Date.now();
    const targets = new Set(userIds);
    for (const client of Array.from(this.clients.values())) {
      if (client.expiresAtMs !== null && client.expiresAtMs <= now) {
        this.disconnectClient(client.id);
        continue;
      }
      if (client.userId !== null && targets.has(client.userId)) {
        this.sendEventToClient(client, 'notifications:updated', payload);
      }
    }
  }

  public closeAll(): void {
    this.stopTimers();
    for (const client of this.clients.values()) {
      try {
        client.res.end();
      } catch {
        // ignore already closed socket
      }
    }
    this.clients.clear();
  }

  private disconnectClient(id: number): void {
    const client = this.clients.get(id);
    if (!client) return;
    this.clients.delete(id);
    const overBackpressure =
      typeof client.res.writableLength === 'number' &&
      client.res.writableLength > MAX_SSE_WRITABLE_BYTES;
    try {
      client.res.end();
    } catch {
      // ignore
    }
    if (overBackpressure && typeof client.res.destroy === 'function') {
      try {
        client.res.destroy();
      } catch {
        // ignore
      }
    }
    if (this.clients.size === 0) {
      this.stopTimers();
    }
  }

  private safeWrite(client: SseClient, chunk: string): void {
    if (client.res.writableEnded || client.res.destroyed) {
      this.disconnectClient(client.id);
      return;
    }
    if (
      typeof client.res.writableLength === 'number' &&
      client.res.writableLength > MAX_SSE_WRITABLE_BYTES
    ) {
      this.disconnectClient(client.id);
      return;
    }
    try {
      const ok = client.res.write(chunk);
      if (
        ok === false ||
        (typeof client.res.writableLength === 'number' &&
          client.res.writableLength > MAX_SSE_WRITABLE_BYTES)
      ) {
        this.disconnectClient(client.id);
      }
    } catch {
      this.disconnectClient(client.id);
    }
  }

  private sendEventToClient(client: SseClient, eventName: string, data: unknown): void {
    const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    this.safeWrite(client, payload);
  }

  private ensureTimersRunning(): void {
    if (!this.heartbeatTimer) {
      this.heartbeatTimer = setInterval(() => {
        const now = Date.now();
        for (const client of Array.from(this.clients.values())) {
          if (client.expiresAtMs !== null && client.expiresAtMs <= now) {
            this.disconnectClient(client.id);
            continue;
          }
          this.safeWrite(client, ': keepalive\n\n');
        }
        if (this.clients.size === 0) {
          this.stopTimers();
        }
      }, HEARTBEAT_INTERVAL_MS);
      this.heartbeatTimer.unref?.();
    }

    if (!this.versionWatchTimer && process.env.NODE_ENV === 'production') {
      this.versionWatchTimer = setInterval(() => {
        const latest = this.getVersion();
        if (this.lastKnownVersion !== null && latest.version !== this.lastKnownVersion) {
          this.broadcastVersion(latest);
        } else {
          this.lastKnownVersion = latest.version;
        }
      }, VERSION_WATCH_INTERVAL_MS);
      this.versionWatchTimer.unref?.();
    }
  }

  private stopTimers(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.versionWatchTimer) {
      clearInterval(this.versionWatchTimer);
      this.versionWatchTimer = null;
    }
  }
}
