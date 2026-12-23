import type { Request, Response } from 'express';
import { getCurrentAppVersion, type AppVersionInfo } from './versionService.ts';

export interface NotificationPushPayload {
  scope: 'shop' | 'trades' | 'news_comments' | 'inventory_grants' | 'all';
  action: 'published' | 'cleared' | 'created' | 'updated' | 'seen';
  announcement_id?: number;
  trade_id?: number;
  post_id?: number;
}

interface SseClient {
  id: number;
  res: Response;
  userId: number | null;
  connectedAtMs: number;
}

const HEARTBEAT_INTERVAL_MS = 25_000;
const VERSION_WATCH_INTERVAL_MS = 5_000;
const MAX_CONNECTED_CLIENTS = 2000;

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
    const byUser = new Map<number, { count: number; earliest: number }>();
    let guestConnections = 0;
    let authenticatedConnections = 0;

    for (const client of this.clients.values()) {
      if (client.res.writableEnded || client.res.destroyed) {
        this.clients.delete(client.id);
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

  public attachClient(req: Request, res: Response, userId: number | null): void {
    // Enforce safe upper bound on open streams
    if (this.clients.size >= MAX_CONNECTED_CLIENTS) {
      const oldestId = this.clients.keys().next().value;
      if (oldestId !== undefined) {
        this.disconnectClient(oldestId);
      }
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const id = this.nextClientId++;
    const client: SseClient = { id, res, userId, connectedAtMs: Date.now() };
    this.clients.set(id, client);

    // Suggest quick auto-reconnect after deploy restarts
    this.safeWrite(client, 'retry: 2500\n\n');

    const currentVersion = this.getVersion();
    this.lastKnownVersion = currentVersion.version;
    this.sendEventToClient(client, 'version', currentVersion);

    this.ensureTimersRunning();

    req.on('close', () => {
      this.clients.delete(id);
      if (this.clients.size === 0) {
        this.stopTimers();
      }
    });
  }

  public broadcastVersion(versionInfo: AppVersionInfo): void {
    this.lastKnownVersion = versionInfo.version;
    for (const client of this.clients.values()) {
      this.sendEventToClient(client, 'version', versionInfo);
    }
  }

  public notifyAllAuthenticated(payload: NotificationPushPayload): void {
    for (const client of this.clients.values()) {
      if (client.userId !== null) {
        this.sendEventToClient(client, 'notifications:updated', payload);
      }
    }
  }

  public notifyUsers(userIds: number[], payload: NotificationPushPayload): void {
    if (userIds.length === 0) return;
    const targets = new Set(userIds);
    for (const client of this.clients.values()) {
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
    try {
      client.res.end();
    } catch {
      // ignore
    }
    if (this.clients.size === 0) {
      this.stopTimers();
    }
  }

  private safeWrite(client: SseClient, chunk: string): void {
    if (client.res.writableEnded || client.res.destroyed) {
      this.clients.delete(client.id);
      return;
    }
    try {
      client.res.write(chunk);
    } catch {
      this.clients.delete(client.id);
    }
  }

  private sendEventToClient(client: SseClient, eventName: string, data: unknown): void {
    const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    this.safeWrite(client, payload);
  }

  private ensureTimersRunning(): void {
    if (!this.heartbeatTimer) {
      this.heartbeatTimer = setInterval(() => {
        for (const client of this.clients.values()) {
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
