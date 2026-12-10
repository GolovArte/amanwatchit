import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './server/app.ts';
import { createDatabase } from './server/db/database.ts';
import { syncEnvAdmin } from './server/services/authService.ts';
import { backfillAllWatchedReviewRewards } from './server/services/watchedRewardService.ts';
import { startDailyBonusScheduler } from './server/tasks/dailyBonusScheduler.ts';

async function startServer() {
  const port = Number(process.env.PORT ?? 3000);
  const db = createDatabase();

  // Seed or sync admin if ADMIN_USERNAME & ADMIN_PASSWORD are provided via env
  syncEnvAdmin(db);

  // Retroactively credit previously written qualifying reviews (> 30 chars) once per (user, title)
  const backfill = backfillAllWatchedReviewRewards(db);
  if (backfill.awarded_reviews > 0) {
    console.log(
      `Зачтено ранее написанных отзывов: ${backfill.awarded_reviews} (+${backfill.total_coins_awarded} е-баллов)`
    );
  }

  // Start idempotent daily bonus scheduler
  startDailyBonusScheduler(db);

  const app = createApiApp(db);

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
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
    server.close(() => {
      try {
        db.close();
      } catch {
        // ignore already closed database
      }
      process.exit(0);
    });
    setTimeout(() => {
      try {
        db.close();
      } catch {
        // ignore
      }
      process.exit(0);
    }, 3000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('Критическая ошибка запуска сервера:', err);
  process.exit(1);
});
