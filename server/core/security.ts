import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'ww_session';
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

/**
 * Hash a plaintext password using scrypt with a per-user 16-byte salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

/**
 * Constant-time password verification against stored scrypt hash.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}

/**
 * Generate a cryptographically secure random session token.
 */
export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Hash a session token with SHA-256 before storing in SQLite.
 */
export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function isRequestHttps(req?: Request): boolean {
  if (!req) return true;
  return Boolean(req.secure || req.protocol === 'https');
}

function isTestEnvironment(): boolean {
  return (
    process.env.NODE_ENV === 'test' ||
    (process.env.VITEST === 'true' && process.env.NODE_ENV !== 'production')
  );
}

function shouldUseSecureCookie(req?: Request): boolean {
  if (isTestEnvironment()) {
    return false;
  }
  const envFlag = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (envFlag === 'false' || envFlag === '0') {
    return false;
  }
  if (envFlag === 'true' || envFlag === '1') {
    return true;
  }
  return isRequestHttps(req);
}

/**
 * Set HttpOnly session cookie: uses iframe-safe Secure/SameSite=None/Partitioned on HTTPS
 * and SameSite=Lax on plain HTTP (e.g. local dev or VPS accessed directly by IP).
 */
export function setSessionCookie(res: Response, token: string, req?: Request): void {
  const maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000);
  if (!shouldUseSecureCookie(req)) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`
    );
    return;
  }
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSeconds}`
  );
}

/**
 * Clear session cookie matching the active HTTP/HTTPS transport attributes.
 */
export function clearSessionCookie(res: Response, req?: Request): void {
  if (!shouldUseSecureCookie(req)) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
    );
    return;
  }
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
}

export function isAllowedOriginUrl(rawUrl: string, req: Request): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }

    if (process.env.NODE_ENV !== 'production') {
      if (parsed.origin === 'http://localhost:3000' || parsed.origin === 'http://127.0.0.1:3000') {
        return true;
      }
    }

    const appUrl = process.env.APP_URL;
    if (appUrl) {
      try {
        const parsedAppUrl = new URL(appUrl);
        if (parsed.origin === parsedAppUrl.origin) {
          return true;
        }
      } catch {
        // ignore invalid APP_URL
      }
    }

    const host = req.headers.host?.trim();
    if (host && parsed.host === host) {
      const expectedProtocol = req.secure || req.protocol === 'https' ? 'https:' : 'http:';
      if (parsed.protocol === expectedProtocol) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Verify CSRF safety for state-changing requests:
 * - Always validates Origin (and Referer) when present, even if X-Requested-With is set.
 * - Rejects cookie-authenticated state-changing requests that omit both Origin and Referer
 *   (except in NODE_ENV === 'test').
 */
export function verifyCsrfProtection(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const origin = req.headers.origin;
  if (origin) {
    return isAllowedOriginUrl(origin, req);
  }

  const referer = req.headers.referer;
  if (referer) {
    return isAllowedOriginUrl(referer, req);
  }

  const hasSessionCookie = Boolean(req.cookies?.[SESSION_COOKIE_NAME]);
  if (hasSessionCookie) {
    return isTestEnvironment();
  }

  // Non-browser unauthenticated requests without Origin/Referer (e.g. login/register tools)
  return true;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
}

const MAX_RATE_LIMIT_BUCKETS = 2000;

function pruneExpiredBuckets<T extends { resetAt: number }>(
  buckets: Map<string, T>,
  now: number
): void {
  for (const [k, v] of buckets.entries()) {
    if (v.resetAt <= now) {
      buckets.delete(k);
    }
  }
}

/**
 * Lightweight bounded in-memory sliding-window rate limiter per client IP.
 * Prunes expired buckets before falling back to FIFO eviction.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const message = options.message ?? 'Слишком много запросов. Пожалуйста, подождите немного.';

  return (req: Request, res: Response, next: NextFunction) => {
    if (isTestEnvironment()) {
      next();
      return;
    }

    const now = Date.now();
    const key = options.keyGenerator
      ? options.keyGenerator(req)
      : req.ip || req.socket.remoteAddress || 'unknown';
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      if (buckets.size >= MAX_RATE_LIMIT_BUCKETS) {
        pruneExpiredBuckets(buckets, now);
      }
      if (buckets.size >= MAX_RATE_LIMIT_BUCKETS) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) {
          buckets.delete(oldestKey);
        }
      }
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    existing.count += 1;
    if (existing.count > options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ detail: message });
      return;
    }

    next();
  };
}

export interface LoginFailureGuard {
  checkLocked(username: string, clientIp?: string): { locked: boolean; retryAfterSec: number };
  recordFailure(username: string, clientIp?: string): void;
  reset(username: string, clientIp?: string): void;
  size(): number;
}

export function createLoginFailureGuard(options: {
  windowMs: number;
  maxFailures: number;
  bypassInTest?: boolean;
}): LoginFailureGuard {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const bypassInTest = options.bypassInTest !== false;

  const normalizeKey = (username: string, clientIp?: string): string => {
    const normalizedUser = username.trim().toLowerCase().slice(0, 64);
    if (!normalizedUser) return '';
    const normalizedIp = (clientIp ?? 'unknown').trim().toLowerCase().slice(0, 64) || 'unknown';
    return `${normalizedUser}\u0000${normalizedIp}`;
  };

  return {
    checkLocked(username: string, clientIp?: string) {
      if (bypassInTest && isTestEnvironment()) {
        return { locked: false, retryAfterSec: 0 };
      }
      const key = normalizeKey(username, clientIp);
      if (!key) return { locked: false, retryAfterSec: 0 };
      const now = Date.now();
      const entry = buckets.get(key);
      if (!entry || entry.resetAt <= now) {
        if (entry) buckets.delete(key);
        return { locked: false, retryAfterSec: 0 };
      }
      if (entry.count >= options.maxFailures) {
        return {
          locked: true,
          retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
        };
      }
      return { locked: false, retryAfterSec: 0 };
    },
    recordFailure(username: string, clientIp?: string) {
      if (bypassInTest && isTestEnvironment()) return;
      const key = normalizeKey(username, clientIp);
      if (!key) return;
      const now = Date.now();
      const entry = buckets.get(key);
      if (!entry || entry.resetAt <= now) {
        if (buckets.size >= MAX_RATE_LIMIT_BUCKETS) {
          pruneExpiredBuckets(buckets, now);
        }
        if (buckets.size >= MAX_RATE_LIMIT_BUCKETS) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey !== undefined) {
            buckets.delete(oldestKey);
          }
        }
        buckets.set(key, { count: 1, resetAt: now + options.windowMs });
        return;
      }
      entry.count += 1;
    },
    reset(username: string, clientIp?: string) {
      const key = normalizeKey(username, clientIp);
      if (key) {
        buckets.delete(key);
      }
    },
    size() {
      return buckets.size;
    },
  };
}
