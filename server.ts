import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './server/app.ts';
import {
  createDatabase,
  runAdminHeroMigrations,
} from './server/db/database.ts';
import { getSessionContextByToken, syncEnvAdmin } from './server/services/authService.ts';
import { SESSION_COOKIE_NAME } from './server/core/security.ts';
import { backfillAllWatchedReviewRewards } from './server/services/watchedRewardService.ts';
import { RealtimeHub } from './server/services/realtimeHub.ts';
import {
  cleanupOrphanMediaBlobs,
  getImageStorageStats,
  startImageOptimizationJob,
  waitForImageOptimizationJob,
} from './server/services/imageStorageMigrationService.ts';
import {
  checkFfmpegOpusAvailable,
  getFallbackAudioContentType,
  resolveFallbackOpusPath,
} from './server/services/audioOptimizationService.ts';
import {
  getAudioStorageStats,
  startAudioOptimizationJob,
  waitForAudioOptimizationJob,
} from './server/services/audioStorageMigrationService.ts';
import { startDailyBonusScheduler } from './server/tasks/dailyBonusScheduler.ts';

function resolvePort(): number {
  const portIdx = process.argv.findIndex((arg) => arg === '--port' || arg === '-p');
  if (portIdx !== -1 && process.argv[portIdx + 1]) {
    const parsed = Number(process.argv[portIdx + 1]);
    if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) {
      return parsed;
    }
  }
  const portEq = process.argv.find((arg) => arg.startsWith('--port='));
  if (portEq) {
    const parsed = Number(portEq.slice('--port='.length));
    if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) {
      return parsed;
    }
  }
  const envPort = Number(process.env.PORT);
  if (Number.isInteger(envPort) && envPort > 0 && envPort < 65536) {
    return envPort;
  }
  return 3000;
}

async function startServer() {
  const port = resolvePort();
  const db = createDatabase();

  // Seed or sync admin if ADMIN_USERNAME & ADMIN_PASSWORD are provided via env
  syncEnvAdmin(db);
  runAdminHeroMigrations(db);

  // Retroactively credit previously written qualifying reviews (> 30 chars) once per (user, title)
  const backfill = backfillAllWatchedReviewRewards(db);
  if (backfill.awarded_reviews > 0) {
    console.log(
      `Зачтено ранее написанных отзывов: ${backfill.awarded_reviews} (+${backfill.total_coins_awarded} е-баллов)`
    );
  }

  // Start idempotent daily bonus scheduler (also periodically purges expired sessions)
  startDailyBonusScheduler(db);

  // Run startup image WebP optimization and audio Opus optimization sequentially so VACUUM never overlaps
  const startupOptimizeTimer = setTimeout(() => {
    void (async () => {
      if (!db.open) return;
      try {
        const cleanup = cleanupOrphanMediaBlobs(db);
        const totalDeleted =
          cleanup.news_deleted +
          cleanup.den_deleted +
          cleanup.shop_deleted +
          cleanup.year_recap_deleted;
        if (totalDeleted > 0) {
          const freedKb = (cleanup.freed_bytes / 1024).toFixed(1);
          console.log(
            `[ImageOptimizer] Удалено неиспользуемых медиафайлов старше 24ч: ${totalDeleted} (${freedKb} КБ).`
          );
        }

        const imgStats = getImageStorageStats(db);
        if (imgStats.pending_images > 0) {
          console.log(
            `[ImageOptimizer] Найдено ${imgStats.pending_images} неоптимизированных изображений — запускаем фоновую конвертацию в WebP...`
          );
          startImageOptimizationJob(db, { trigger: 'startup' });
          await waitForImageOptimizationJob(db);
        }
      } catch (err) {
        console.error('[ImageOptimizer] Ошибка запуска фоновой оптимизации:', err);
      }

      if (!db.open) return;
      try {
        const ffmpegReady = await checkFfmpegOpusAvailable();
        if (!ffmpegReady || !db.open) return;
        const audioStats = getAudioStorageStats(db);
        if (audioStats.pending_files > 0) {
          console.log(
            `[AudioOptimizer] Найдено ${audioStats.pending_files} неоптимизированных аудиофайлов — запускаем щадящую фоновую конвертацию в Opus...`
          );
          startAudioOptimizationJob(db, { trigger: 'startup' });
          await waitForAudioOptimizationJob(db);
        }
      } catch (err) {
        console.error('[AudioOptimizer] Ошибка запуска фоновой оптимизации аудио:', err);
      }
    })();
  }, 3000);
  startupOptimizeTimer.unref();

  const realtimeHub = new RealtimeHub();
  const app = createApiApp(db, { realtimeHub });

  // Isolated Retro Emulator static routes (shared across dev and production):
  // - `/emulator/*`: isolated iframe player (`/emulator/player.html`).
  //   COOP/COEP are enabled STRICTLY on `/emulator/` (never site-wide!) so SharedArrayBuffer
  //   multi-threading works for heavy cores like Nintendo 64 (n64), Sega Saturn (Yabause), and PlayStation 1.
  //   Set DISABLE_EMULATOR_COOP_COEP=true only if an intermediate proxy strips CORP headers.
  const requireAdminForRetroAssets: express.RequestHandler = (req, res, next) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const sessionCtx = getSessionContextByToken(db, token);
    if (!sessionCtx?.user) {
      res.status(401).json({ detail: 'Требуется авторизация.' });
      return;
    }
    if (sessionCtx.user.role !== 'admin') {
      res.status(403).json({ detail: 'Доступ к ретро-эмулятору открыт только администратору.' });
      return;
    }
    next();
  };

  const enableEmulatorCoopCoep =
    String(process.env.DISABLE_EMULATOR_COOP_COEP ?? '').toLowerCase() !== 'true';
  const publicEmulatorDir = path.resolve(process.cwd(), 'public', 'emulator');
  app.use('/emulator', requireAdminForRetroAssets, (req, res, next) => {
    if (enableEmulatorCoopCoep) {
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
      res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    }
    if (req.path.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    }
    next();
  });
  if (fs.existsSync(publicEmulatorDir)) {
    app.use('/emulator', express.static(publicEmulatorDir, { etag: true, dotfiles: 'deny' }));
  }

  // Strictly scoped read-only fallback proxy for EmulatorJS static assets when a client's ISP
  // blocks or throttles Cloudflare/cdn.emulatorjs.org. Never allows arbitrary URLs.
  const EMULATOR_CDN_UPSTREAM = 'https://cdn.emulatorjs.org/stable/data/';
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
  const MAX_EMULATOR_CDN_ASSET_BYTES = 25 * 1024 * 1024;

  app.use('/emulator/cdn-proxy', async (req, res) => {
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
    try {
      const upstream = await fetch(`${EMULATOR_CDN_UPSTREAM}${relPath}`, {
        method: req.method,
        redirect: 'follow',
        signal: controller.signal,
      });
      if (!upstream.ok) {
        res.status(upstream.status).end();
        return;
      }
      const declaredLen = Number(upstream.headers.get('content-length') ?? '0');
      if (Number.isFinite(declaredLen) && declaredLen > MAX_EMULATOR_CDN_ASSET_BYTES) {
        res.status(502).end();
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

      if (req.method === 'HEAD') {
        if (declaredLen > 0) {
          res.setHeader('Content-Length', String(declaredLen));
        }
        res.status(200).end();
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      if (arrayBuf.byteLength > MAX_EMULATOR_CDN_ASSET_BYTES) {
        res.status(502).end();
        return;
      }
      res.setHeader('Content-Length', String(arrayBuf.byteLength));
      res.status(200).send(Buffer.from(arrayBuf));
    } catch {
      res.status(502).json({ detail: 'Не удалось загрузить ресурс EmulatorJS с CDN.' });
    } finally {
      clearTimeout(timeoutId);
    }
  });
  app.use('/emulator', (_req, res) => {
    res.status(404).json({ detail: 'Ресурс эмулятора не найден.' });
  });

  // Serve server-hosted ROMs directly from `public/roms/` (admin-only) and return a clean HTTP 404
  // when a ROM is missing instead of falling through to the SPA `index.html`.
  const publicRomsDir = path.resolve(process.cwd(), 'public', 'roms');
  app.use('/roms', requireAdminForRetroAssets, (_req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    next();
  });
  if (fs.existsSync(publicRomsDir)) {
    app.use(
      '/roms',
      express.static(publicRomsDir, {
        etag: true,
        acceptRanges: true,
        dotfiles: 'deny',
        maxAge: '1d',
      })
    );
  }
  app.use('/roms', (_req, res) => {
    res.status(404).json({ detail: 'ROM-файл не найден на сервере.' });
  });

  // Serve console BIOS files from `public/bios/` (e.g. /bios/neogeo.zip, /bios/saturn_bios.bin).
  // Placed manually by the site owner; returns a real HTTP 404 when missing so HEAD checks work.
  const publicBiosDir = path.resolve(process.cwd(), 'public', 'bios');
  app.use('/bios', requireAdminForRetroAssets, (_req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    next();
  });
  if (fs.existsSync(publicBiosDir)) {
    app.use(
      '/bios',
      express.static(publicBiosDir, {
        etag: true,
        acceptRanges: true,
        dotfiles: 'deny',
        maxAge: '1d',
      })
    );
  }
  app.use('/bios', (_req, res) => {
    res.status(404).json({ detail: 'Файл BIOS не найден на сервере.' });
  });

  // Optional local production assets for EmulatorJS (`EJS_pathtodata = '/static/emulatorjs/data/'`)
  const localEmulatorDataDir = path.resolve(process.cwd(), 'public', 'static', 'emulatorjs', 'data');
  if (fs.existsSync(localEmulatorDataDir)) {
    app.use('/static/emulatorjs/data', requireAdminForRetroAssets, (_req, res, next) => {
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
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
  }

  const CONVERTIBLE_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg']);
  const resolveFallbackImageWebpPath = (
    baseDir: string,
    requestSubPath: string
  ): string | null => {
    let decoded: string;
    try {
      decoded = decodeURIComponent(requestSubPath);
    } catch {
      return null;
    }

    const normalizedRel = decoded.replace(/^\/+/, '');
    if (!normalizedRel || normalizedRel.includes('\0')) return null;

    const ext = path.extname(normalizedRel).toLowerCase();
    if (!CONVERTIBLE_IMAGE_EXTENSIONS.has(ext)) return null;

    const resolvedBase = path.resolve(baseDir);
    const resolvedRequested = path.resolve(resolvedBase, normalizedRel);
    if (!resolvedRequested.startsWith(resolvedBase + path.sep)) {
      return null;
    }

    if (fs.existsSync(resolvedRequested)) {
      return null;
    }

    const candidatePath = `${resolvedRequested.slice(0, resolvedRequested.length - ext.length)}.webp`;
    if (!candidatePath.startsWith(resolvedBase + path.sep) || !fs.existsSync(candidatePath)) {
      return null;
    }

    try {
      const realBase = fs.realpathSync(resolvedBase);
      const realCandidate = fs.realpathSync(candidatePath);
      if (!realCandidate.startsWith(realBase + path.sep)) {
        return null;
      }
      if (!fs.statSync(realCandidate).isFile()) {
        return null;
      }
      return realCandidate;
    } catch {
      return null;
    }
  };

  const isProd = process.env.NODE_ENV === 'production';
  let viteServer: Awaited<ReturnType<typeof createViteServer>> | null = null;

  if (!isProd) {
    // Cache raw static artwork in dev so browser reloads don't burst-fetch dozens of PNG/JPG files
    // through the preview reverse proxy, while still letting Vite handle ?import / ?url / ?raw queries.
    const hasViteTransformQuery = (query: Record<string, unknown>) =>
      'import' in query ||
      'url' in query ||
      'raw' in query ||
      'inline' in query ||
      'worker' in query ||
      'sharedworker' in query;

    const publicAssetsDir = path.resolve(process.cwd(), 'public', 'assets');
    if (fs.existsSync(publicAssetsDir)) {
      const publicStatic = express.static(publicAssetsDir, {
        maxAge: '1h',
        etag: true,
      });
      app.use('/assets', (req, res, next) => {
        if (hasViteTransformQuery(req.query as Record<string, unknown>)) {
          next();
          return;
        }
        publicStatic(req, res, () => {
          if (req.method === 'GET' || req.method === 'HEAD') {
            const fallbackAudio = resolveFallbackOpusPath(publicAssetsDir, req.path);
            if (fallbackAudio) {
              res.setHeader('Content-Type', getFallbackAudioContentType(fallbackAudio));
              res.setHeader('X-Content-Type-Options', 'nosniff');
              res.setHeader('Cache-Control', 'public, max-age=3600');
              res.sendFile(fallbackAudio);
              return;
            }
            const fallbackWebp = resolveFallbackImageWebpPath(publicAssetsDir, req.path);
            if (fallbackWebp) {
              res.setHeader('Content-Type', 'image/webp');
              res.setHeader('X-Content-Type-Options', 'nosniff');
              res.setHeader('Cache-Control', 'public, max-age=3600');
              res.sendFile(fallbackWebp);
              return;
            }
          }
          next();
        });
      });
    }
    const srcImagesDir = path.resolve(process.cwd(), 'src', 'assets', 'images');
    if (fs.existsSync(srcImagesDir)) {
      const srcImagesStatic = express.static(srcImagesDir, {
        maxAge: '1h',
        etag: true,
      });
      app.use('/src/assets/images', (req, res, next) => {
        if (hasViteTransformQuery(req.query as Record<string, unknown>)) {
          next();
          return;
        }
        srcImagesStatic(req, res, () => {
          if (req.method === 'GET' || req.method === 'HEAD') {
            const fallbackWebp = resolveFallbackImageWebpPath(srcImagesDir, req.path);
            if (fallbackWebp) {
              res.setHeader('Content-Type', 'image/webp');
              res.setHeader('X-Content-Type-Options', 'nosniff');
              res.setHeader('Cache-Control', 'public, max-age=3600');
              res.sendFile(fallbackWebp);
              return;
            }
          }
          next();
        });
      });
    }

    const disableHmr = process.env.DISABLE_HMR === 'true';
    viteServer = await createViteServer({
      server: {
        middlewareMode: true,
        ...(disableHmr ? { hmr: false, ws: false } : {}),
      },
      appType: 'spa',
    });
    app.use(viteServer.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          const normalized = filePath.replace(/\\/g, '/');
          if (normalized.endsWith('/index.html') || normalized.endsWith('/version.json')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (normalized.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );

    const publicDir = path.resolve(process.cwd(), 'public');
    if (fs.existsSync(publicDir)) {
      app.use(express.static(publicDir, { maxAge: '7d', etag: true }));

      const publicAssetsDir = path.join(publicDir, 'assets');
      if (fs.existsSync(publicAssetsDir)) {
        app.use('/assets', (req, res, next) => {
          if (req.method === 'GET' || req.method === 'HEAD') {
            const fallbackAudio = resolveFallbackOpusPath(publicAssetsDir, req.path);
            if (fallbackAudio) {
              res.setHeader('Content-Type', getFallbackAudioContentType(fallbackAudio));
              res.setHeader('X-Content-Type-Options', 'nosniff');
              res.setHeader('Cache-Control', 'public, max-age=604800');
              res.sendFile(fallbackAudio);
              return;
            }
            const fallbackWebp = resolveFallbackImageWebpPath(publicAssetsDir, req.path);
            if (fallbackWebp) {
              res.setHeader('Content-Type', 'image/webp');
              res.setHeader('X-Content-Type-Options', 'nosniff');
              res.setHeader('Cache-Control', 'public, max-age=604800');
              res.sendFile(fallbackWebp);
              return;
            }
          }
          next();
        });
      }
    }

    const srcAssetsDir = path.resolve(process.cwd(), 'src', 'assets');
    if (fs.existsSync(srcAssetsDir)) {
      const srcAssetsStatic = express.static(srcAssetsDir, { maxAge: '7d', etag: true });
      app.use('/src/assets', (req, res, next) => {
        srcAssetsStatic(req, res, () => {
          if (req.method === 'GET' || req.method === 'HEAD') {
            const fallbackWebp = resolveFallbackImageWebpPath(srcAssetsDir, req.path);
            if (fallbackWebp) {
              res.setHeader('Content-Type', 'image/webp');
              res.setHeader('X-Content-Type-Options', 'nosniff');
              res.setHeader('Cache-Control', 'public, max-age=604800');
              res.sendFile(fallbackWebp);
              return;
            }
          }
          next();
        });
      });
    }

    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.sendFile(indexPath);
      } else {
        res.status(404).json({ detail: 'Фронтенд не собран. Выполните npm run build.' });
      }
    });
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Watchlist Wheel сервер запущен на http://0.0.0.0:${port}`);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Получен сигнал ${signal}, завершаем работу сервера...`);
    realtimeHub.closeAll();
    const forceTimer = setTimeout(() => {
      try {
        db.close();
      } catch {
        // ignore
      }
      process.exit(0);
    }, 1500);
    forceTimer.unref();

    server.close(() => {
      Promise.resolve(viteServer?.close())
        .catch(() => {})
        .finally(() => {
          try {
            db.close();
          } catch {
            // ignore already closed database
          }
          process.exit(0);
        });
    });
    server.closeAllConnections?.();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('Критическая ошибка запуска сервера:', err);
  process.exit(1);
});
