import express from 'express';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import type { ReadableStream as NodeWebReadableStream } from 'stream/web';
import type { AppDatabase } from './db/database.ts';
import { getSessionContextByToken } from './services/authService.ts';
import { canUserAccessRetro } from './services/retroRewardsService.ts';
import { createRateLimiter, SESSION_COOKIE_NAME } from './core/security.ts';

const PROTECTED_RETRO_PREFIXES = [
  '/roms',
  '/bios',
  '/emulator',
  '/static/emulatorjs',
] as const;

const EMULATOR_CDN_ORIGIN = 'https://cdn.emulatorjs.org';
const EMULATOR_CDN_UPSTREAM = `${EMULATOR_CDN_ORIGIN}/stable/data/`;
const EMULATOR_CDN_PATH_RE = /^[a-zA-Z0-9._/-]{1,200}$/;
const EMULATOR_CDN_ALLOWED_EXTS = new Set([
  '.js',
  '.css',
  '.json',
  '.data',
  '.wasm',
  '.txt',
  '.png',
  '.svg',
  '.woff',
  '.woff2',
  '.zip',
]);
export const MAX_EMULATOR_CDN_ASSET_BYTES = 25 * 1024 * 1024;
const MAX_EMULATOR_CDN_REDIRECTS = 2;

function matchesProtectedPrefix(normalizedLowerPath: string): string | null {
  for (const prefix of PROTECTED_RETRO_PREFIXES) {
    if (normalizedLowerPath === prefix || normalizedLowerPath.startsWith(`${prefix}/`)) {
      return prefix;
    }
  }
  return null;
}

/**
 * Decodes and normalizes `req.path` before any static middleware runs:
 * - Rejects malformed `%`-encoding or null bytes with HTTP 400.
 * - Blocks obfuscated/URL-encoded/traversal bypass paths targeting `/roms`, `/bios`,
 *   `/emulator`, or `/static/emulatorjs` (e.g. `/%72oms/...`, `/%65mulator/player.html`,
 *   `/ROMS/...`, `/x/../roms/...`) with HTTP 403 before Express static/SPA fallbacks.
 */
export function createRetroProtectedPathGuard(): express.RequestHandler {
  return (req, res, next) => {
    const rawPath = req.path || '/';
    let decodedOnce: string;
    try {
      decodedOnce = decodeURIComponent(rawPath);
    } catch {
      res.status(400).json({ detail: 'Некорректная кодировка URL.' });
      return;
    }

    if (decodedOnce.includes('\0') || rawPath.includes('\0')) {
      res.status(400).json({ detail: 'Некорректный путь запроса.' });
      return;
    }

    // Also inspect a second decode pass to block double-encoded bypasses
    let decodedTwice = decodedOnce;
    if (decodedOnce.includes('%')) {
      try {
        decodedTwice = decodeURIComponent(decodedOnce);
      } catch {
        res.status(400).json({ detail: 'Некорректная кодировка URL.' });
        return;
      }
    }

    const candidates = [decodedOnce, decodedTwice];
    for (const candidate of candidates) {
      const normalized = path.posix.normalize(candidate.replace(/\\/g, '/'));
      const lower = normalized.toLowerCase();
      const matchedPrefix = matchesProtectedPrefix(lower);
      if (!matchedPrefix) continue;

      // Raw path must canonically start with the exact lowercase protected prefix
      // and must not rely on traversal segments, backslashes, or double slashes.
      const isCanonicalRaw =
        (rawPath === matchedPrefix || rawPath.startsWith(`${matchedPrefix}/`)) &&
        !rawPath.includes('..') &&
        !rawPath.includes('\\') &&
        !rawPath.startsWith('//') &&
        !/%2e|%2f|%5c/i.test(rawPath);

      if (!isCanonicalRaw) {
        res.status(403).json({ detail: 'Доступ к защищённому ресурсу запрещён.' });
        return;
      }
    }

    next();
  };
}

function isAllowedEmulatorCdnUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname === 'cdn.emulatorjs.org';
  } catch {
    return false;
  }
}

export interface MountRetroStaticRoutesOptions {
  publicDir?: string;
  enableCoopCoep?: boolean;
  fetchFn?: typeof fetch;
  cdnProxyRateLimitMax?: number;
}

/**
 * Mounts the URL-encoding bypass guard and all admin-protected Retro Emulator static routes:
 * `/emulator`, `/emulator/cdn-proxy`, `/roms`, `/bios`, and `/static/emulatorjs/data`.
 */
export function mountRetroStaticRoutes(
  app: express.Express,
  db: AppDatabase,
  options: MountRetroStaticRoutesOptions = {}
): void {
  const publicDir = path.resolve(options.publicDir ?? path.resolve(process.cwd(), 'public'));
  const fetchFn = options.fetchFn ?? fetch;
  const enableEmulatorCoopCoep =
    options.enableCoopCoep ??
    String(process.env.ENABLE_EMULATOR_COOP_COEP ?? 'true').toLowerCase() !== 'false';

  // First line of defense: decode req.path and block any encoded/obfuscated bypasses
  app.use(createRetroProtectedPathGuard());

  const requireAdminForRetroAssets: express.RequestHandler = (req, res, next) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const sessionCtx = getSessionContextByToken(db, token);
    if (!sessionCtx?.user) {
      res.status(401).json({ detail: 'Требуется авторизация.' });
      return;
    }
    if (!canUserAccessRetro(db, sessionCtx.user)) {
      res.status(403).json({ detail: 'Доступ к ретро-эмулятору открыт только администратору.' });
      return;
    }
    next();
  };

  const cdnProxyRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: options.cdnProxyRateLimitMax ?? 240,
    message: 'Слишком много запросов к прокси EmulatorJS. Подождите немного.',
  });

  // `/emulator/*`: isolated iframe player (`/emulator/player.html`).
  // COOP (same-origin) + COEP (credentialless) are enabled by default so browsers grant
  // SharedArrayBuffer (window.crossOriginIsolated === true) for multithreaded EmulatorJS cores
  // without blocking cdn.emulatorjs.org or external images.
  const EMULATOR_PLAYER_CSP = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: data: https://cdn.emulatorjs.org",
    "style-src 'self' 'unsafe-inline' https://cdn.emulatorjs.org",
    "img-src 'self' blob: data: https://cdn.emulatorjs.org",
    "font-src 'self' data: https://cdn.emulatorjs.org",
    "media-src 'self' blob: data:",
    "connect-src 'self' blob: data: https://cdn.emulatorjs.org https: wss:",
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
  ].join('; ');

  const publicEmulatorDir = path.resolve(publicDir, 'emulator');
  app.use('/emulator', requireAdminForRetroAssets, (req, res, next) => {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Content-Security-Policy', EMULATOR_PLAYER_CSP);
    if (enableEmulatorCoopCoep) {
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
      res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    } else {
      res.removeHeader('Cross-Origin-Opener-Policy');
      res.removeHeader('Cross-Origin-Embedder-Policy');
    }
    if (req.path.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    }
    next();
  });
  app.use('/emulator', express.static(publicEmulatorDir, { etag: true, dotfiles: 'deny' }));

  // Strictly scoped read-only fallback proxy for EmulatorJS static assets when a client's ISP
  // blocks or throttles Cloudflare/cdn.emulatorjs.org. Never allows arbitrary URLs or redirects.
  app.use('/emulator/cdn-proxy', cdnProxyRateLimiter, async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(405).end();
      return;
    }
    const relPath = req.path.replace(/^\/+/, '');
    if (
      !relPath ||
      relPath.includes('..') ||
      relPath.includes('//') ||
      !EMULATOR_CDN_PATH_RE.test(relPath)
    ) {
      res.status(400).json({ detail: 'Некорректный путь к ресурсу EmulatorJS.' });
      return;
    }
    const ext = path.extname(relPath).toLowerCase();
    if (!EMULATOR_CDN_ALLOWED_EXTS.has(ext)) {
      res.status(403).json({ detail: 'Недопустимый тип ресурса EmulatorJS.' });
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    const onClientClose = () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    };
    req.on('close', onClientClose);

    try {
      let currentUrl = `${EMULATOR_CDN_UPSTREAM}${relPath}`;
      let upstream: globalThis.Response | null = null;

      for (let hop = 0; hop <= MAX_EMULATOR_CDN_REDIRECTS; hop += 1) {
        const response = await fetchFn(currentUrl, {
          method: req.method,
          redirect: 'manual',
          signal: controller.signal,
        });

        if (
          response.status === 301 ||
          response.status === 302 ||
          response.status === 303 ||
          response.status === 307 ||
          response.status === 308
        ) {
          void response.body?.cancel?.().catch(() => {});
          const location = response.headers.get('location');
          if (!location || hop === MAX_EMULATOR_CDN_REDIRECTS) {
            res.status(502).json({ detail: 'Недопустимый редирект CDN EmulatorJS.' });
            return;
          }
          let nextUrl: string;
          try {
            nextUrl = new URL(location, currentUrl).toString();
          } catch {
            res.status(502).json({ detail: 'Некорректный редирект CDN EmulatorJS.' });
            return;
          }
          if (!isAllowedEmulatorCdnUrl(nextUrl)) {
            res.status(502).json({ detail: 'Редирект за пределы cdn.emulatorjs.org заблокирован.' });
            return;
          }
          currentUrl = nextUrl;
          continue;
        }

        upstream = response;
        break;
      }

      if (!upstream) {
        res.status(502).json({ detail: 'Не удалось загрузить ресурс EmulatorJS с CDN.' });
        return;
      }

      if (!upstream.ok) {
        void upstream.body?.cancel?.().catch(() => {});
        res.status(upstream.status).end();
        return;
      }

      const declaredLen = Number(upstream.headers.get('content-length') ?? '0');
      if (Number.isFinite(declaredLen) && declaredLen > MAX_EMULATOR_CDN_ASSET_BYTES) {
        void upstream.body?.cancel?.().catch(() => {});
        res.status(502).end();
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

      if (req.method === 'HEAD') {
        void upstream.body?.cancel?.().catch(() => {});
        if (Number.isFinite(declaredLen) && declaredLen > 0) {
          res.setHeader('Content-Length', String(declaredLen));
        }
        res.status(200).end();
        return;
      }

      if (!upstream.body) {
        res.status(200).end();
        return;
      }

      if (Number.isFinite(declaredLen) && declaredLen > 0) {
        res.setHeader('Content-Length', String(declaredLen));
      }
      res.status(200);

      const nodeStream = Readable.fromWeb(
        upstream.body as unknown as NodeWebReadableStream<Uint8Array>
      );
      let streamedBytes = 0;

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const finish = (err?: Error) => {
          if (settled) return;
          settled = true;
          if (err) reject(err);
          else resolve();
        };

        nodeStream.on('data', (chunk: Buffer | Uint8Array) => {
          streamedBytes += chunk.byteLength;
          if (streamedBytes > MAX_EMULATOR_CDN_ASSET_BYTES) {
            controller.abort();
            nodeStream.destroy();
            if (!res.writableEnded) {
              res.destroy();
            }
            finish();
            return;
          }
          if (!res.write(chunk)) {
            nodeStream.pause();
            res.once('drain', () => {
              if (!nodeStream.destroyed) {
                nodeStream.resume();
              }
            });
          }
        });

        nodeStream.on('end', () => {
          if (!res.writableEnded) {
            res.end();
          }
          finish();
        });

        nodeStream.on('error', (err) => {
          if (!res.headersSent) {
            finish(err);
          } else {
            if (!res.writableEnded) {
              res.destroy();
            }
            finish();
          }
        });

        res.on('error', () => {
          controller.abort();
          nodeStream.destroy();
          finish();
        });
      });
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ detail: 'Не удалось загрузить ресурс EmulatorJS с CDN.' });
      } else if (!res.writableEnded) {
        res.destroy();
      }
    } finally {
      clearTimeout(timeoutId);
      req.off('close', onClientClose);
    }
  });
  app.use('/emulator', (_req, res) => {
    res.status(404).json({ detail: 'Ресурс эмулятора не найден.' });
  });

  // Dynamically mount `public/roms/` and `public/bios/` unconditionally (without startup fs.existsSync gates)
  // so files placed on disk at runtime (e.g. neogeo.zip, qsound.zip, scph5501.bin, saturn_bios.bin) work immediately without restart.
  const publicRomsDir = path.resolve(publicDir, 'roms');
  try {
    fs.mkdirSync(publicRomsDir, { recursive: true });
  } catch {
    // Non-fatal on read-only filesystems; express.static still mounts dynamically
  }
  app.use('/roms', requireAdminForRetroAssets, (_req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    next();
  });
  app.use(
    '/roms',
    express.static(publicRomsDir, {
      etag: true,
      acceptRanges: true,
      dotfiles: 'deny',
      maxAge: '1d',
    })
  );
  app.use('/roms', (_req, res) => {
    res.status(404).json({ detail: 'ROM-файл не найден на сервере.' });
  });

  const publicBiosDir = path.resolve(publicDir, 'bios');
  try {
    fs.mkdirSync(publicBiosDir, { recursive: true });
  } catch {
    // Non-fatal on read-only filesystems
  }
  app.use('/bios', requireAdminForRetroAssets, (_req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    next();
  });
  app.use(
    '/bios',
    express.static(publicBiosDir, {
      etag: true,
      acceptRanges: true,
      dotfiles: 'deny',
      maxAge: '1d',
    })
  );
  app.use('/bios', (_req, res) => {
    res.status(404).json({ detail: 'Файл BIOS не найден на сервере.' });
  });

  // Optional local production assets for EmulatorJS (`EJS_pathtodata = '/static/emulatorjs/data/'`),
  // mounted unconditionally so deploying local EmulatorJS assets works without restarting.
  const localEmulatorDataDir = path.resolve(publicDir, 'static', 'emulatorjs', 'data');
  app.use('/static/emulatorjs', requireAdminForRetroAssets, (_req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.use(
    '/static/emulatorjs/data',
    express.static(localEmulatorDataDir, {
      etag: true,
      dotfiles: 'deny',
      maxAge: '7d',
    })
  );
  app.use('/static/emulatorjs', (_req, res) => {
    res.status(404).json({ detail: 'Локальный ресурс EmulatorJS не найден.' });
  });
}
