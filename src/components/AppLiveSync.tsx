import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

interface VersionPayload {
  version?: string;
  built_at?: string;
}

interface NotificationEventPayload {
  scope?:
    | 'shop'
    | 'trades'
    | 'news_comments'
    | 'inventory_grants'
    | 'year_recap'
    | 'ny_quest'
    | 'retro_config'
    | 'all';
  action?: 'published' | 'cleared' | 'created' | 'updated' | 'seen' | 'deleted';
  announcement_id?: number;
  trade_id?: number;
  post_id?: number;
  year?: number;
  is_revealed?: boolean;
}

const CLIENT_BUILD_VERSION =
  typeof __APP_BUILD_VERSION__ !== 'undefined' ? __APP_BUILD_VERSION__ : 'dev';

const RELOAD_GUARD_STORAGE_KEY = 'ww_auto_reload_guard';
const RELOAD_GUARD_WINDOW_MS = 30_000;
const AUTO_RELOAD_COUNTDOWN_SEC = 3;
const FALLBACK_POLL_INTERVAL_MS = 30_000;
const FOCUS_CHECK_THROTTLE_MS = 5_000;

function wasRecentlyReloadedFor(version: string): boolean {
  try {
    const raw = window.sessionStorage.getItem(RELOAD_GUARD_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { version?: string; ts?: number };
    return (
      parsed.version === version &&
      typeof parsed.ts === 'number' &&
      Date.now() - parsed.ts < RELOAD_GUARD_WINDOW_MS
    );
  } catch {
    return false;
  }
}

function markReloadAttempted(version: string): void {
  try {
    window.sessionStorage.setItem(
      RELOAD_GUARD_STORAGE_KEY,
      JSON.stringify({ version, ts: Date.now() })
    );
  } catch {
    // ignore private browsing / storage quota errors
  }
}

function clearReloadGuard(): void {
  try {
    window.sessionStorage.removeItem(RELOAD_GUARD_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function hasPotentialUnsavedFormWork(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    // Any open modal/dialog, active wheel/roulette spin, or contenteditable editor with text
    if (
      document.querySelector(
        '[role="dialog"], [aria-modal="true"], [data-mascot-anchor="roulette-track"], [data-wheel-spinning="true"]'
      )
    ) {
      return true;
    }
    const editables = document.querySelectorAll<HTMLElement>('[contenteditable="true"]');
    for (const el of editables) {
      if ((el.textContent ?? '').trim().length > 0) return true;
    }
    const textareas = document.querySelectorAll<HTMLTextAreaElement>('textarea');
    for (const ta of textareas) {
      if (ta.value !== ta.defaultValue || ta.value.trim().length > 0) return true;
    }
    const inputs = document.querySelectorAll<HTMLInputElement>(
      'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"])'
    );
    for (const input of inputs) {
      if (input.value !== input.defaultValue) return true;
    }
  } catch {
    return true;
  }
  return false;
}

/**
 * Keeps every open browser tab synchronized with the server in real time:
 * 1. Connects to `/api/v1/events` (SSE) with resilient fallback polling of `/api/v1/version`
 *    and `/version.json`. As soon as a new build/version is deployed on the server, displays
 *    a brief update notice and automatically reloads the page (immediately for hidden tabs).
 * 2. Listens for server-pushed `notifications:updated` events (new shop announcements,
 *    incoming/updated trades) and immediately refreshes notification queries without requiring
 *    a manual page refresh.
 */
export function AppLiveSync() {
  const { user, refreshUser } = useAuth();
  const queryClient = useQueryClient();
  const refreshUserRef = useRef(refreshUser);
  refreshUserRef.current = refreshUser;

  const [pendingVersion, setPendingVersion] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number>(AUTO_RELOAD_COUNTDOWN_SEC);
  const [autoReloadPaused, setAutoReloadPaused] = useState<boolean>(false);
  const [dismissedBanner, setDismissedBanner] = useState<boolean>(false);

  const baselineVersionRef = useRef<string | null>(
    CLIENT_BUILD_VERSION !== 'dev' ? CLIENT_BUILD_VERSION : null
  );
  const triggeredVersionRef = useRef<string | null>(null);
  const lastCheckMsRef = useRef<number>(0);

  const performReload = useCallback((version: string) => {
    markReloadAttempted(version);
    window.location.reload();
  }, []);

  const handleDetectedVersion = useCallback(
    (incomingRaw: unknown) => {
      if (typeof incomingRaw !== 'string') return;
      const serverVersion = incomingRaw.trim();
      if (!serverVersion) return;

      // Never auto-reload in dev mode — server restarts during editing would trigger
      // full unbundled Vite reload bursts through the preview proxy.
      if (CLIENT_BUILD_VERSION === 'dev') {
        return;
      }

      if (baselineVersionRef.current === null) {
        baselineVersionRef.current = serverVersion;
        return;
      }

      if (serverVersion === baselineVersionRef.current) {
        clearReloadGuard();
        return;
      }

      if (triggeredVersionRef.current === serverVersion) {
        return;
      }
      triggeredVersionRef.current = serverVersion;

      // Guard against reload loops if an upstream proxy serves stale HTML temporarily
      if (wasRecentlyReloadedFor(serverVersion)) {
        setAutoReloadPaused(true);
        setDismissedBanner(false);
        setPendingVersion(serverVersion);
        return;
      }

      const hasUnsavedWork = hasPotentialUnsavedFormWork();

      // Background tabs refresh immediately only when no unsaved forms/editors/modals/spins are open
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        if (hasUnsavedWork) {
          setAutoReloadPaused(true);
          setDismissedBanner(false);
          setPendingVersion(serverVersion);
          return;
        }
        performReload(serverVersion);
        return;
      }

      if (hasUnsavedWork) {
        setAutoReloadPaused(true);
        setDismissedBanner(false);
        setPendingVersion(serverVersion);
        return;
      }

      setAutoReloadPaused(false);
      setDismissedBanner(false);
      setCountdown(AUTO_RELOAD_COUNTDOWN_SEC);
      setPendingVersion(serverVersion);
    },
    [performReload]
  );

  // Automatic countdown & reload once a new deploy is detected on an active tab
  useEffect(() => {
    if (!pendingVersion || autoReloadPaused) return;

    if (countdown <= 0) {
      if (hasPotentialUnsavedFormWork()) {
        setAutoReloadPaused(true);
        setDismissedBanner(false);
        return;
      }
      performReload(pendingVersion);
      return;
    }

    const timer = window.setTimeout(() => {
      setCountdown((prev) => prev - 1);
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [pendingVersion, autoReloadPaused, countdown, performReload]);

  // Fallback version check (API endpoint first, then static /version.json)
  const checkServerVersion = useCallback(
    async (force = false) => {
      const now = Date.now();
      if (!force && now - lastCheckMsRef.current < FOCUS_CHECK_THROTTLE_MS) {
        return;
      }
      lastCheckMsRef.current = now;

      const endpoints = [`/api/v1/version?t=${now}`, `/version.json?t=${now}`];
      for (const url of endpoints) {
        try {
          const res = await fetch(url, {
            method: 'GET',
            cache: 'no-store',
            credentials: 'include',
            headers: { Accept: 'application/json' },
          });
          if (!res.ok) continue;
          const contentType = res.headers.get('content-type') ?? '';
          if (!contentType.includes('application/json')) continue;
          const data = (await res.json()) as VersionPayload;
          if (typeof data?.version === 'string' && data.version.trim()) {
            handleDetectedVersion(data.version);
            return;
          }
        } catch {
          // Try next fallback endpoint silently
        }
      }
    },
    [handleDetectedVersion]
  );

  // Live SSE connection for instant deploy detection & real-time notification push
  useEffect(() => {
    if (
      CLIENT_BUILD_VERSION === 'dev' ||
      typeof window === 'undefined' ||
      typeof EventSource === 'undefined'
    ) {
      return;
    }

    const RECONNECT_DELAYS_MS = [2_000, 4_000, 8_000, 16_000, 30_000];
    let disposed = false;
    let hasOpenedBefore = false;
    let consecutiveErrors = 0;
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;

    const clearReconnectTimer = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const teardownSource = () => {
      if (!source) return;
      source.removeEventListener('open', onOpen);
      source.removeEventListener('error', onError);
      source.removeEventListener('version', onVersion as EventListener);
      source.removeEventListener('notifications:updated', onNotificationsUpdated as EventListener);
      source.close();
      source = null;
    };

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer !== null) return;
      const delayIdx = Math.min(Math.max(0, consecutiveErrors - 1), RECONNECT_DELAYS_MS.length - 1);
      const delayMs = RECONNECT_DELAYS_MS[delayIdx];
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        if (!disposed) {
          connect();
        }
      }, delayMs);
    };

    const onOpen = () => {
      if (disposed) return;
      consecutiveErrors = 0;
      clearReconnectTimer();
      if (hasOpenedBefore && user) {
        // Re-sync notifications after any reconnect so nothing pushed during downtime is missed
        void queryClient.invalidateQueries({ queryKey: ['site-notifications'] });
      }
      hasOpenedBefore = true;
    };

    const onError = () => {
      if (disposed) return;
      consecutiveErrors += 1;
      teardownSource();
      scheduleReconnect();
    };

    const onVersion = (event: MessageEvent) => {
      if (disposed) return;
      try {
        const parsed = JSON.parse(String(event.data ?? '{}')) as VersionPayload;
        if (typeof parsed?.version === 'string' && parsed.version.trim()) {
          consecutiveErrors = 0;
        }
        handleDetectedVersion(parsed.version);
      } catch {
        // ignore malformed event
      }
    };

    const onNotificationsUpdated = (event: MessageEvent) => {
      if (disposed) return;
      let payload: NotificationEventPayload = {};
      try {
        payload = JSON.parse(String(event.data ?? '{}')) as NotificationEventPayload;
        consecutiveErrors = 0;
      } catch {
        payload = {};
      }

      void queryClient.invalidateQueries({ queryKey: ['site-notifications'] });
      if (payload.scope === 'shop' || payload.scope === 'all') {
        void queryClient.invalidateQueries({ queryKey: ['admin-shop-announcement'] });
      }
      if (payload.scope === 'trades' || payload.scope === 'all') {
        void queryClient.invalidateQueries({ queryKey: ['shop-trades'] });
        void queryClient.invalidateQueries({ queryKey: ['shop-inventory'] });
        void queryClient.invalidateQueries({ queryKey: ['shop-passive-bonus'] });
        void queryClient.invalidateQueries({ queryKey: ['shop-items'] });
        void queryClient.invalidateQueries({ queryKey: ['shop-trade-partners'] });
        void queryClient.invalidateQueries({ queryKey: ['minigame-cosmetics'] });
        void queryClient.invalidateQueries({ queryKey: ['den-state'] });
        void queryClient.invalidateQueries({ queryKey: ['den-players'] });
        if (payload.scope === 'trades' && payload.action === 'updated') {
          void refreshUserRef.current();
        }
      }
      if (payload.scope === 'news_comments' || payload.scope === 'all') {
        void queryClient.invalidateQueries({ queryKey: ['news-posts'] });
        if (typeof payload.post_id === 'number') {
          void queryClient.invalidateQueries({ queryKey: ['news-post', payload.post_id] });
          void queryClient.invalidateQueries({ queryKey: ['news-post-comments', payload.post_id] });
        }
      }
      if (payload.scope === 'inventory_grants' || payload.scope === 'all') {
        void queryClient.invalidateQueries({ queryKey: ['shop-inventory'] });
        void queryClient.invalidateQueries({ queryKey: ['shop-passive-bonus'] });
        void queryClient.invalidateQueries({ queryKey: ['shop-items'] });
        void queryClient.invalidateQueries({ queryKey: ['shop-user-inventory'] });
        void queryClient.invalidateQueries({ queryKey: ['den-state'] });
      }
      if (payload.scope === 'year_recap' || payload.scope === 'all') {
        void queryClient.invalidateQueries({ queryKey: ['year-recap'] });
        if (typeof window !== 'undefined' && payload.scope === 'year_recap') {
          window.dispatchEvent(
            new CustomEvent('year-recap:status-changed', {
              detail: {
                year: payload.year,
                is_revealed: payload.is_revealed,
                action: payload.action,
              },
            })
          );
        }
      }
      if (payload.scope === 'ny_quest' || payload.scope === 'all') {
        void queryClient.invalidateQueries({ queryKey: ['ny-quest-state'] });
        void queryClient.invalidateQueries({ queryKey: ['admin-ny-quest'] });
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('ny-quest:updated'));
        }
      }
      if (payload.scope === 'retro_config' || payload.scope === 'all') {
        void queryClient.invalidateQueries({ queryKey: ['retro-config'] });
        void queryClient.invalidateQueries({ queryKey: ['admin-retro-rewards-settings'] });
      }
    };

    const connect = () => {
      if (disposed) return;
      clearReconnectTimer();
      teardownSource();
      const next = new EventSource('/api/v1/events', { withCredentials: true });
      source = next;
      next.addEventListener('open', onOpen);
      next.addEventListener('error', onError);
      next.addEventListener('version', onVersion as EventListener);
      next.addEventListener('notifications:updated', onNotificationsUpdated as EventListener);
    };

    const reconnectIfNeeded = () => {
      if (disposed) return;
      if (
        source &&
        (source.readyState === EventSource.OPEN || source.readyState === EventSource.CONNECTING)
      ) {
        return;
      }
      consecutiveErrors = 0;
      connect();
    };

    const onOnline = () => {
      reconnectIfNeeded();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        reconnectIfNeeded();
      }
    };

    connect();
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      disposed = true;
      clearReconnectTimer();
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      teardownSource();
    };
  }, [user?.id, queryClient, handleDetectedVersion]);

  const loggedInUserId = user?.id ?? null;

  // Fallback version checks on visibility/focus/online, periodic safety check, and stale-chunk recovery
  useEffect(() => {
    if (CLIENT_BUILD_VERSION === 'dev') {
      return;
    }

    void checkServerVersion(true);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkServerVersion(false);
        if (loggedInUserId !== null) {
          void queryClient.invalidateQueries({ queryKey: ['site-notifications'] });
        }
      }
    };

    const onFocusOrOnline = () => {
      void checkServerVersion(false);
    };

    const onPreloadError = () => {
      // Dynamic JS chunk disappeared after a new deploy -> verify version & reload
      void checkServerVersion(true);
    };

    const pollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkServerVersion(true);
      }
    }, FALLBACK_POLL_INTERVAL_MS);

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);
    window.addEventListener('vite:preloadError', onPreloadError);

    return () => {
      window.clearInterval(pollId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onFocusOrOnline);
      window.removeEventListener('online', onFocusOrOnline);
      window.removeEventListener('vite:preloadError', onPreloadError);
    };
  }, [checkServerVersion, queryClient, loggedInUserId]);

  if (!pendingVersion || dismissedBanner) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="assertive"
      className="fixed top-4 right-4 z-[70] max-w-sm w-[calc(100vw-2rem)] rounded-xl border border-[#D4A853]/45 bg-[#14141A]/95 backdrop-blur-xl px-4 py-3.5 shadow-2xl text-[#F5F3EE]"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 w-8 h-8 rounded-lg border border-[#D4A853]/35 bg-[#D4A853]/12 text-[#D4A853] flex items-center justify-center shrink-0">
          <RefreshCw className={`w-4 h-4 ${autoReloadPaused ? '' : 'animate-spin'}`} />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="text-sm font-semibold text-[#F5F3EE] leading-snug">
              Вышла новая версия сайта
            </p>
            <p className="mt-0.5 text-xs text-[#9A968E] leading-relaxed">
              {autoReloadPaused
                ? 'Нажмите «Обновить сейчас», когда закончите текущее действие.'
                : `Страница автоматически обновится через ${Math.max(1, countdown)} сек…`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => performReload(pendingVersion)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Обновить сейчас</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAutoReloadPaused(true);
                setDismissedBanner(true);
              }}
              className="inline-flex items-center px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] text-[#D4D0C8] hover:text-[#F5F3EE] text-xs font-medium transition-colors cursor-pointer"
            >
              Позже
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
