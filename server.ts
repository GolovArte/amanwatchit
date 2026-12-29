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
import { syncEnvAdmin } from './server/services/authService.ts';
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
        srcImagesStatic(req, res, next);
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
          }
          next();
        });
      }
    }

    const srcAssetsDir = path.resolve(process.cwd(), 'src', 'assets');
    if (fs.existsSync(srcAssetsDir)) {
      app.use('/src/assets', express.static(srcAssetsDir, { maxAge: '7d', etag: true }));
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
