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
  if (req.secure) return true;
  const xfProto = req.headers['x-forwarded-proto'];
  if (typeof xfProto === 'string' && xfProto.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.startsWith('https://')) {
    return true;
  }
  return false;
}

function shouldUseSecureCookie(req?: Request): boolean {
  if (process.env.NODE_ENV === 'test') {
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

function isAllowedHostUrl(rawUrl: string, req: Request): boolean {
  try {
    const parsed = new URL(rawUrl);
    const forwardedHost = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim();
    const host = forwardedHost || req.headers.host;
    if (host && parsed.host === host) {
      return true;
    }
    const appUrl = process.env.APP_URL;
    if (appUrl) {
      const parsedAppUrl = new URL(appUrl);
      if (parsed.host === parsedAppUrl.host) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Verify CSRF safety for state-changing cookie-authenticated requests:
 * accepts requests carrying X-Requested-With header or matching same-host Origin/Referer.
 */
export function verifyCsrfProtection(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const requestedWith = req.headers['x-requested-with'];
  if (typeof requestedWith === 'string' && requestedWith.length > 0) {
    return true;
  }
  const origin = req.headers.origin;
  if (origin) {
    return isAllowedHostUrl(origin, req);
  }
  const referer = req.headers.referer;
  if (referer) {
    return isAllowedHostUrl(referer, req);
  }
  // Non-browser clients / supertest without Origin or Referer header
  return true;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  message?: string;
}

const MAX_RATE_LIMIT_BUCKETS = 2000;

/**
 * Lightweight bounded in-memory sliding-window rate limiter per client IP.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const message = options.message ?? 'Слишком много запросов. Пожалуйста, подождите немного.';

  return (req: Request, res: Response, next: NextFunction) => {
    if (process.env.NODE_ENV === 'test') {
      next();
      return;
    }

    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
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
