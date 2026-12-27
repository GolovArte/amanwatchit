import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import sharp from 'sharp';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, type AppDatabase } from '../server/db/database.ts';
import type { IgdbClient } from '../server/integrations/igdbClient.ts';
import type { TmdbClient } from '../server/integrations/tmdbClient.ts';
import { getImageStorageStats } from '../server/services/imageStorageMigrationService.ts';
import { isMp4VideoBuffer } from '../server/services/videoOptimizationService.ts';
import { isNewsVideoUrl } from '../src/features/news/newsFeedUtils.ts';

const execFileAsync = promisify(execFile);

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

async function generateAnimatedGifBuffer(): Promise<Buffer> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-gif-'));
  const gifPath = path.join(tmpDir, 'sample.gif');
  try {
    await execFileAsync('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc=duration=1.2:size=161x121:rate=10',
      '-f',
      'gif',
      gifPath,
    ]);
    return fs.readFileSync(gifPath);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function generateMp4WithAudioBuffer(): Promise<Buffer> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-mp4-audio-'));
  const mp4Path = path.join(tmpDir, 'with-audio.mp4');
  try {
    await execFileAsync('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc=duration=1.0:size=160x120:rate=12',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=1.0',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-shortest',
      mp4Path,
    ]);
    return fs.readFileSync(mp4Path);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function probeStreams(mp4Buffer: Buffer): Promise<Array<{ codec_type: string; codec_name: string }>> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-probe-'));
  const mp4Path = path.join(tmpDir, 'out.mp4');
  try {
    fs.writeFileSync(mp4Path, mp4Buffer);
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type,codec_name',
      '-of',
      'json',
      mp4Path,
    ]);
    const parsed = JSON.parse(stdout) as {
      streams?: Array<{ codec_type: string; codec_name: string }>;
    };
    return parsed.streams ?? [];
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function setupAdminAndUser(app: ReturnType<typeof createApiApp>) {
  const adminAgent = request.agent(app);
  const userAgent = request.agent(app);

  await adminAgent
    .post('/api/v1/auth/setup-admin')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: 'gif_admin', password: 'StrongPassword123!' })
    .expect(201);

  await userAgent
    .post('/api/v1/auth/register')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: 'gif_reader', password: 'ReaderPassword123!' })
    .expect(201);
  await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

  return { adminAgent, userAgent };
}

describe('Новости: загрузка GIF в зацикленный MP4 без звука, Range-стриминг и посты', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
  });

  it('корректно распознаёт URL MP4-гифок через isNewsVideoUrl', () => {
    expect(isNewsVideoUrl('/api/v1/news/images/0123456789abcdef0123456789abcdef.mp4')).toBe(true);
    expect(isNewsVideoUrl('/api/v1/news/images/0123456789abcdef0123456789abcdef.MP4?v=1')).toBe(true);
    expect(isNewsVideoUrl('/api/v1/news/images/0123456789abcdef0123456789abcdef')).toBe(false);
    expect(isNewsVideoUrl('')).toBe(false);
  });

  it('конвертирует GIF (даже с нечётными размерами) в компактный H.264 MP4 без звука, отдаёт 200/206 Range и сохраняет в посте с цензурой', async () => {
    db = createDatabase(':memory:');
    const gifBuffer = await generateAnimatedGifBuffer();
    const pngBuffer = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 212, g: 168, b: 83 } },
    })
      .png()
      .toBuffer();

    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
      shopImageFetcher: async () => ({
        data: gifBuffer,
        contentType: 'image/gif',
      }),
    });

    const { adminAgent, userAgent } = await setupAdminAndUser(app);

    // Обычный пользователь без прав публикации получает 403 при загрузке GIF
    await userAgent
      .post('/api/v1/news/images')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Content-Type', 'image/gif')
      .send(gifBuffer)
      .expect(403);

    // Загрузка GIF -> конвертация в компактный silent MP4
    const uploadGifRes = await adminAgent
      .post('/api/v1/news/images')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Content-Type', 'image/gif')
      .send(gifBuffer)
      .expect(201);

    expect(uploadGifRes.body.content_type).toBe('video/mp4');
    expect(uploadGifRes.body.url).toMatch(/^\/api\/v1\/news\/images\/[a-f0-9]{64}\.mp4$/);
    expect(uploadGifRes.body.size_bytes).toBeGreaterThan(0);

    // Загрузка GIF по ссылке тоже конвертирует в MP4 и дедуплицирует тот же хеш
    const uploadUrlRes = await adminAgent
      .post('/api/v1/news/images/from-url')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ url: 'https://example.com/funny.gif' })
      .expect(201);
    expect(uploadUrlRes.body.content_type).toBe('video/mp4');
    expect(uploadUrlRes.body.url).toMatch(/\.mp4$/);

    // Загрузка обычного PNG по-прежнему конвертируется в WebP без .mp4 суффикса
    const uploadPngRes = await adminAgent
      .post('/api/v1/news/images')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Content-Type', 'image/png')
      .send(pngBuffer)
      .expect(201);
    expect(uploadPngRes.body.content_type).toBe('image/webp');
    expect(uploadPngRes.body.url).toMatch(/^\/api\/v1\/news\/images\/[a-f0-9]{64}$/);

    // Проверка самого MP4: валидный H.264 видеопоток и 0 аудиодорожек
    const fullGet = await userAgent
      .get(uploadGifRes.body.url)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);

    expect(fullGet.headers['content-type']).toContain('video/mp4');
    expect(fullGet.headers['accept-ranges']).toBe('bytes');
    expect(fullGet.headers['x-content-type-options']).toBe('nosniff');
    const mp4Buf = fullGet.body as Buffer;
    expect(isMp4VideoBuffer(mp4Buf)).toBe(true);

    const streams = await probeStreams(mp4Buf);
    expect(streams.some((s) => s.codec_type === 'video' && s.codec_name === 'h264')).toBe(true);
    expect(streams.some((s) => s.codec_type === 'audio')).toBe(false);

    // Проверка HTTP Range 206 Partial Content для Safari/iOS и браузерных плееров
    const rangeRes = await userAgent
      .get(uploadGifRes.body.url)
      .set('Range', 'bytes=0-255')
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(206);

    expect(rangeRes.headers['content-range']).toBe(`bytes 0-255/${mp4Buf.length}`);
    expect((rangeRes.body as Buffer).equals(mp4Buf.subarray(0, 256))).toBe(true);

    // Некорректный Range отклоняется 416
    await userAgent
      .get(uploadGifRes.body.url)
      .set('Range', `bytes=${mp4Buf.length + 100}-${mp4Buf.length + 200}`)
      .expect(416);

    // Без авторизации файл недоступен
    await request(app).get(uploadGifRes.body.url).expect(401);

    // Создание смешанного поста (фото + GIF MP4) с цензурой на GIF
    const postRes = await adminAgent
      .post('/api/v1/news')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title: 'Пост с гифкой',
        body: 'Тестовый пост с фото и зацикленной GIF',
        image_urls: [uploadPngRes.body.url, uploadGifRes.body.url],
        censored_image_urls: [uploadGifRes.body.url],
      })
      .expect(201);

    expect(postRes.body.image_urls).toEqual([uploadPngRes.body.url, uploadGifRes.body.url]);
    expect(postRes.body.censored_image_urls).toEqual([uploadGifRes.body.url]);

    // WebP-оптимизатор изображений не считает video/mp4 неоптимизированным изображением
    const imgStats = getImageStorageStats(db);
    expect(imgStats.pending_images).toBe(0);
    const newsSection = imgStats.sections.find((s) => s.key === 'news');
    expect(newsSection?.total_count).toBe(1); // Только PNG->WebP, без MP4
  }, 30_000);

  it('удаляет аудиодорожку при прямой загрузке MP4 со звуком', async () => {
    db = createDatabase(':memory:');
    const mp4WithAudio = await generateMp4WithAudioBuffer();
    const inputStreams = await probeStreams(mp4WithAudio);
    expect(inputStreams.some((s) => s.codec_type === 'audio')).toBe(true);

    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent } = await setupAdminAndUser(app);

    const uploadRes = await adminAgent
      .post('/api/v1/news/images')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Content-Type', 'video/mp4')
      .send(mp4WithAudio)
      .expect(201);

    expect(uploadRes.body.content_type).toBe('video/mp4');
    expect(uploadRes.body.url).toMatch(/\.mp4$/);

    const fetched = await adminAgent
      .get(uploadRes.body.url)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);

    const outputStreams = await probeStreams(fetched.body as Buffer);
    expect(outputStreams.some((s) => s.codec_type === 'video' && s.codec_name === 'h264')).toBe(true);
    expect(outputStreams.some((s) => s.codec_type === 'audio')).toBe(false);
  }, 30_000);

  it('отправляет статичный 1-кадровый GIF в WebP (#39) и поддерживает GET /news/:postId + POST /news/views/all (#41)', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent } = await setupAdminAndUser(app);

    // 1-frame static GIF with alpha must be routed to WebP (no .mp4 suffix)
    const staticGif = await sharp({
      create: { width: 48, height: 48, channels: 4, background: { r: 200, g: 120, b: 40, alpha: 0.5 } },
    })
      .gif()
      .toBuffer();

    const gifUpload = await adminAgent
      .post('/api/v1/news/images')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Content-Type', 'image/gif')
      .send(staticGif)
      .expect(201);

    expect(gifUpload.body.content_type).toBe('image/webp');
    expect(gifUpload.body.url).not.toMatch(/\.mp4$/);

    // Create 2 posts as admin so userAgent has unread posts
    const p1 = await adminAgent
      .post('/api/v1/news')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ title: 'Старый пост', body: 'Текст 1' })
      .expect(201);
    await adminAgent
      .post('/api/v1/news')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ title: 'Новый пост', body: 'Текст 2' })
      .expect(201);

    // Deep-link single post fetch works
    const singlePost = await userAgent.get(`/api/v1/news/${p1.body.id}`).expect(200);
    expect(singlePost.body.id).toBe(p1.body.id);
    expect(singlePost.body.title).toBe('Старый пост');

    // Unread count starts at 2, POST /news/views/all clears it to 0 in one call
    const unreadBefore = await userAgent.get('/api/v1/news/unread').expect(200);
    expect(unreadBefore.body.unread_count).toBe(2);

    const markAll = await userAgent
      .post('/api/v1/news/views/all')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(200);
    expect(markAll.body.unread_count).toBe(0);
    expect(markAll.body.has_unread).toBe(false);

    const unreadAfter = await userAgent.get('/api/v1/news/unread').expect(200);
    expect(unreadAfter.body.unread_count).toBe(0);
  });
});

