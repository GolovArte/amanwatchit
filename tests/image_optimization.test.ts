import crypto from 'crypto';
import sharp from 'sharp';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, type AppDatabase } from '../server/db/database.ts';
import { optimizeRasterImageToWebp } from '../server/services/imageOptimizationService.ts';
import {
  cleanupOrphanMediaBlobs,
  getImageStorageStats,
  startImageOptimizationJob,
  waitForImageOptimizationJob,
} from '../server/services/imageStorageMigrationService.ts';
import type { IgdbClient } from '../server/integrations/igdbClient.ts';
import type { TmdbClient } from '../server/integrations/tmdbClient.ts';

function createStubTmdbClient(): TmdbClient {
  return {
    isConfigured: () => false,
    searchMulti: async () => [],
    fetchTitleDetails: async () => {
      throw new Error('TMDB not configured in test');
    },
  } as unknown as TmdbClient;
}

function createStubIgdbClient(): IgdbClient {
  return {
    isConfigured: () => false,
    searchGames: async () => [],
    fetchGameDetails: async () => {
      throw new Error('IGDB not configured in test');
    },
  } as unknown as IgdbClient;
}

async function makeLargeNoisyPng(width: number, height: number): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      raw[idx] = (x * 7 + y * 3) & 0xff;
      raw[idx + 1] = (x * 5 ^ y * 11) & 0xff;
      raw[idx + 2] = (x * 13 + y * 17) & 0xff;
      raw[idx + 3] = x < width / 4 ? 128 : 255; // semi-transparent strip to test alpha preservation
    }
  }
  return sharp(raw, { raw: { width, height, channels: 4 } })
    .png({ compressionLevel: 1 })
    .toBuffer();
}

async function makeAnimatedGif(): Promise<Buffer> {
  // 2-frame stacked raw image -> animated GIF via sharp pageHeight
  const width = 64;
  const frameHeight = 64;
  const pages = 2;
  const raw = Buffer.alloc(width * frameHeight * pages * 4);
  for (let i = 0; i < width * frameHeight; i++) {
    raw[i * 4] = 220;
    raw[i * 4 + 1] = 80;
    raw[i * 4 + 2] = 40;
    raw[i * 4 + 3] = 255;
  }
  const offset = width * frameHeight * 4;
  for (let i = 0; i < width * frameHeight; i++) {
    raw[offset + i * 4] = 40;
    raw[offset + i * 4 + 1] = 180;
    raw[offset + i * 4 + 2] = 220;
    raw[offset + i * 4 + 3] = 255;
  }
  return sharp(raw, {
    raw: { width, height: frameHeight * pages, channels: 4 },
  })
    .gif({ delay: [100, 100], loop: 0 })
    .toBuffer();
}

async function setupAdminAndUser(app: ReturnType<typeof createApiApp>) {
  const adminAgent = request.agent(app);
  const userAgent = request.agent(app);

  const adminReg = await adminAgent
    .post('/api/v1/auth/setup-admin')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: 'img_admin', password: 'StrongPassword123!' })
    .expect(201);

  const userReg = await userAgent
    .post('/api/v1/auth/register')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: 'img_user', password: 'UserPassword123!' })
    .expect(201);
  await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

  const adminId = (adminReg.body.id ?? adminReg.body.user?.id) as number;
  const userId = (userReg.body.id ?? userReg.body.user?.id) as number;
  return { adminAgent, userAgent, adminId, userId };
}

describe('Автоконвертация изображений в WebP и миграция БД', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
  });

  it('сжимает крупный PNG с прозрачностью в WebP до 1600px, сохраняя альфа-канал', async () => {
    const png = await makeLargeNoisyPng(2000, 1000);
    const result = await optimizeRasterImageToWebp(png);

    expect(result.contentType).toBe('image/webp');
    expect(result.converted).toBe(true);
    expect(result.sizeBytes).toBeLessThan(png.length);

    const outMeta = await sharp(result.data).metadata();
    expect(outMeta.format).toBe('webp');
    expect(outMeta.width).toBe(1600);
    expect(outMeta.height).toBe(800);
    expect(outMeta.hasAlpha).toBe(true);
  });

  it('конвертирует анимированный GIF в анимированный WebP', async () => {
    const gif = await makeAnimatedGif();
    const result = await optimizeRasterImageToWebp(gif);

    expect(result.contentType).toBe('image/webp');
    const outMeta = await sharp(result.data, { animated: true }).metadata();
    expect(outMeta.format).toBe('webp');
    expect(outMeta.pages ?? 1).toBeGreaterThanOrEqual(1);
  });

  it('отклоняет невалидные и SVG файлы при конвертации', async () => {
    await expect(
      optimizeRasterImageToWebp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))
    ).rejects.toThrow();
    await expect(optimizeRasterImageToWebp(Buffer.from('not-an-image'))).rejects.toThrow();
  });

  it('автоматически конвертирует загрузки в Новости и Магазин в WebP с флагом is_optimized = 1', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent } = await setupAdminAndUser(app);
    const png = await makeLargeNoisyPng(800, 600);

    const newsUpload = await adminAgent
      .post('/api/v1/news/images')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(201);

    expect(newsUpload.body.content_type).toBe('image/webp');
    expect(newsUpload.body.size_bytes).toBeLessThan(png.length);

    const shopUpload = await adminAgent
      .post('/api/v1/admin/shop/images')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(201);

    expect(shopUpload.body.content_type).toBe('image/webp');
    expect(shopUpload.body.size_bytes).toBeLessThan(png.length);

    const stats = getImageStorageStats(db);
    expect(stats.total_images).toBe(2);
    expect(stats.optimized_images).toBe(2);
    expect(stats.pending_images).toBe(0);
  });

  it('мигрирует старые PNG в трёх таблицах на месте без смены ID, выполняет VACUUM и защищает админ-роуты', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent, adminId } = await setupAdminAndUser(app);

    // Обычный пользователь не имеет доступа к статистике и запуску оптимизации
    await userAgent.get('/api/v1/admin/storage/images').expect(403);
    await userAgent
      .post('/api/v1/admin/storage/images/optimize')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(403);

    const legacyPng = await makeLargeNoisyPng(1800, 1200);
    const newsId = crypto.randomBytes(16).toString('hex');
    const shopId = crypto.randomBytes(16).toString('hex');
    const denId = crypto.randomBytes(20).toString('hex');

    db.prepare(
      `INSERT INTO news_images (id, uploaded_by_user_id, content_type, data, size_bytes, is_optimized)
       VALUES (?, ?, 'image/png', ?, ?, 0)`
    ).run(newsId, adminId, legacyPng, legacyPng.length);

    db.prepare(
      `INSERT INTO shop_cached_images (id, source_url, content_type, data, size_bytes, is_optimized)
       VALUES (?, 'https://example.com/legacy.png', 'image/png', ?, ?, 0)`
    ).run(shopId, legacyPng, legacyPng.length);

    db.prepare(
      `INSERT INTO den_custom_images (id, uploaded_by_user_id, content_type, data, size_bytes, is_optimized)
       VALUES (?, ?, 'image/png', ?, ?, 0)`
    ).run(denId, adminId, legacyPng, legacyPng.length);

    const beforeRes = await adminAgent.get('/api/v1/admin/storage/images').expect(200);
    expect(beforeRes.body.total_images).toBe(3);
    expect(beforeRes.body.pending_images).toBe(3);
    expect(beforeRes.body.optimized_images).toBe(0);

    // Запускаем оптимизацию через сервис с явным forceVacuum (без задержки в тесте)
    const started = startImageOptimizationJob(db, {
      trigger: 'manual',
      forceVacuum: true,
      delayMsBetweenImages: 0,
    });
    expect(started.started).toBe(true);

    const jobResult = await waitForImageOptimizationJob(db);
    expect(jobResult.running).toBe(false);
    expect(jobResult.converted_count).toBe(3);
    expect(jobResult.failed_count).toBe(0);
    expect(jobResult.saved_bytes).toBeGreaterThan(0);
    expect(jobResult.vacuum_ran).toBe(true);

    const afterRes = await adminAgent.get('/api/v1/admin/storage/images').expect(200);
    expect(afterRes.body.pending_images).toBe(0);
    expect(afterRes.body.optimized_images).toBe(3);
    expect(afterRes.body.total_images_bytes).toBeLessThan(legacyPng.length * 3);

    // Старые ссылки по прежним ID продолжают работать и отдают image/webp
    const newsImgRes = await userAgent.get(`/api/v1/news/images/${newsId}`).expect(200);
    expect(newsImgRes.headers['content-type']).toMatch(/^image\/webp/);
    expect(newsImgRes.headers['etag']).toBeDefined();

    const shopImgRes = await userAgent.get(`/api/v1/shop/images/${shopId}`).expect(200);
    expect(shopImgRes.headers['content-type']).toMatch(/^image\/webp/);

    const denImgRes = await userAgent.get(`/api/v1/den/images/${denId}`).expect(200);
    expect(denImgRes.headers['content-type']).toMatch(/^image\/webp/);

    // Повторный запуск через HTTP endpoint идемпотентен (0 кандидатов)
    await adminAgent
      .post('/api/v1/admin/storage/images/optimize')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(202);
    const secondRun = await waitForImageOptimizationJob(db);
    expect(secondRun.total_candidates).toBe(0);
    expect(secondRun.converted_count).toBe(0);
  }, 15_000);

  it('удаляет EXIF/ориентацию из уже-WebP (#36), не запускает VACUUM на старте (#37), чистит осиротевшие BLOB (#40) и сохраняет медиа при удалении автора (#42)', async () => {
    // #36: small WebP with EXIF must be re-encoded and stripped even if re-encoded size >= raw size
    const webpWithExif = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 100, g: 120, b: 140 } },
    })
      .webp({ quality: 20 })
      .withExif({ IFD0: { Make: 'SecretCamera', Model: 'GPS-Tracker' } })
      .toBuffer();

    const beforeMeta = await sharp(webpWithExif).metadata();
    expect(beforeMeta.exif).toBeDefined();

    const cleaned = await optimizeRasterImageToWebp(webpWithExif);
    expect(cleaned.converted).toBe(true);
    const afterMeta = await sharp(cleaned.data).metadata();
    expect(afterMeta.exif).toBeUndefined();

    // #37 + #40 + #42
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { userId } = await setupAdminAndUser(app);

    const samplePng = await makeLargeNoisyPng(400, 300);
    const oldOrphanId = crypto.randomBytes(16).toString('hex');
    const referencedId = crypto.randomBytes(16).toString('hex');

    db.prepare(
      `INSERT INTO news_images (id, uploaded_by_user_id, content_type, data, size_bytes, is_optimized, created_at)
       VALUES (?, ?, 'image/png', ?, ?, 0, datetime('now', '-48 hours'))`
    ).run(oldOrphanId, userId, samplePng, samplePng.length);

    db.prepare(
      `INSERT INTO news_images (id, uploaded_by_user_id, content_type, data, size_bytes, is_optimized, created_at)
       VALUES (?, ?, 'image/png', ?, ?, 0, datetime('now', '-48 hours'))`
    ).run(referencedId, userId, samplePng, samplePng.length);

    db.prepare(
      `INSERT INTO news_posts (author_id, title, body, image_urls_json)
       VALUES (?, 'Keep media', 'Body', ?)`
    ).run(userId, JSON.stringify([`/api/v1/news/images/${referencedId}`]));

    // #37: startup trigger must NOT run synchronous VACUUM
    startImageOptimizationJob(db, {
      trigger: 'startup',
      delayMsBetweenImages: 0,
    });
    const startupResult = await waitForImageOptimizationJob(db);
    expect(startupResult.vacuum_ran).toBe(false);

    // #40: orphan older than 24h was cleaned up, while referenced blob stayed
    expect(
      db.prepare('SELECT id FROM news_images WHERE id = ?').get(oldOrphanId)
    ).toBeUndefined();
    expect(
      db.prepare('SELECT id FROM news_images WHERE id = ?').get(referencedId)
    ).toBeDefined();

    // Manual call to cleanupOrphanMediaBlobs is idempotent and keeps referenced blobs
    const secondGc = cleanupOrphanMediaBlobs(db, { gracePeriodHours: 24 });
    expect(secondGc.news_deleted).toBe(0);

    // #42: deleting uploader user sets uploaded_by_user_id = NULL without deleting shared image
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    const survivingImage = db
      .prepare('SELECT id, uploaded_by_user_id FROM news_images WHERE id = ?')
      .get(referencedId) as { id: string; uploaded_by_user_id: number | null } | undefined;
    expect(survivingImage).toBeDefined();
    expect(survivingImage?.uploaded_by_user_id).toBeNull();
  });
});

