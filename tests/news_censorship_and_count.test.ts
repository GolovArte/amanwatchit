import crypto from 'crypto';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, runMigrations, type AppDatabase } from '../server/db/database.ts';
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

function insertDummyImage(db: AppDatabase, userId: number): string {
  const id = crypto.randomBytes(16).toString('hex');
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  db.prepare(
    `INSERT INTO news_images (id, uploaded_by_user_id, content_type, data, size_bytes, created_at)
     VALUES (?, ?, 'image/png', ?, ?, datetime('now'))`
  ).run(id, userId, pngHeader, pngHeader.length);
  return `/api/v1/news/images/${id}`;
}

async function setupAdminAndUser(app: ReturnType<typeof createApiApp>) {
  const adminAgent = request.agent(app);
  const userAgent = request.agent(app);

  const adminReg = await adminAgent
    .post('/api/v1/auth/setup-admin')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: 'news_admin', password: 'StrongPassword123!' })
    .expect(201);

  const userReg = await userAgent
    .post('/api/v1/auth/register')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: 'news_reader', password: 'ReaderPassword123!' })
    .expect(201);
  await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

  const adminId = (adminReg.body.id ?? adminReg.body.user?.id) as number;
  const userId = (userReg.body.id ?? userReg.body.user?.id) as number;

  return { adminAgent, userAgent, adminId, userId };
}

describe('Новости: цензура отдельных картинок и точный счётчик публикаций', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
  });

  it('сохраняет, фильтрует, сохраняет при правке текста и валидирует censored_image_urls', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent, adminId } = await setupAdminAndUser(app);

    const img1 = insertDummyImage(db, adminId);
    const img2 = insertDummyImage(db, adminId);
    const foreignImg = insertDummyImage(db, adminId);

    // Невалидный тип поля должен отклоняться с 400
    await adminAgent
      .post('/api/v1/news')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title: 'Bad payload',
        body: 'Test',
        image_urls: [img1],
        censored_image_urls: img1,
      })
      .expect(400);

    // Создание поста с цензурой одной из двух картинок, дублем и чужой ссылкой
    const createdRes = await adminAgent
      .post('/api/v1/news')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title: 'Спойлер пост',
        body: 'Вторая картинка под спойлером',
        image_urls: [img1, img2],
        censored_image_urls: [img2, img2, foreignImg],
      })
      .expect(201);

    const postId = createdRes.body.id as number;
    expect(createdRes.body.image_urls).toEqual([img1, img2]);
    expect(createdRes.body.censored_image_urls).toEqual([img2]);

    // Обычный пользователь не может менять цензуру чужого поста
    await userAgent
      .patch(`/api/v1/news/${postId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title: 'Спойлер пост',
        body: 'Попытка взлома',
        image_urls: [img1, img2],
        censored_image_urls: [],
      })
      .expect(403);

    // Правка только текста без передачи censored_image_urls сохраняет прежнюю цензуру
    const editedTextRes = await adminAgent
      .patch(`/api/v1/news/${postId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title: 'Спойлер пост (ред.)',
        body: 'Обновлённый текст',
        image_urls: [img1, img2],
      })
      .expect(200);
    expect(editedTextRes.body.censored_image_urls).toEqual([img2]);

    // Удаление скрытой картинки из image_urls автоматически убирает её из censored_image_urls
    const removedImgRes = await adminAgent
      .patch(`/api/v1/news/${postId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title: 'Спойлер пост (ред.)',
        body: 'Осталась одна картинка',
        image_urls: [img1],
      })
      .expect(200);
    expect(removedImgRes.body.censored_image_urls).toEqual([]);

    // Явная установка цензуры на оставшуюся картинку и чтение через ленту
    await adminAgent
      .patch(`/api/v1/news/${postId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title: 'Спойлер пост (ред.)',
        body: 'Осталась одна картинка',
        image_urls: [img1],
        censored_image_urls: [img1],
      })
      .expect(200);

    const listRes = await userAgent.get('/api/v1/news?limit=20').expect(200);
    expect(listRes.body[0].censored_image_urls).toEqual([img1]);
  });

  it('возвращает точное количество публикаций больше 100 в /news/unread и X-Total-Count', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { userAgent, adminId } = await setupAdminAndUser(app);

    const insertStmt = db.prepare(
      `INSERT INTO news_posts (author_id, title, body, image_urls_json, censored_image_urls_json, is_pinned, created_at, updated_at)
       VALUES (?, ?, ?, '[]', '[]', 0, datetime('now', ?), datetime('now', ?))`
    );
    const totalSeeded = 105;
    for (let i = 1; i <= totalSeeded; i++) {
      const offset = `-${totalSeeded - i} minutes`;
      insertStmt.run(adminId, `Пост #${i}`, `Текст поста ${i}`, offset, offset);
    }

    const unreadRes = await userAgent.get('/api/v1/news/unread').expect(200);
    expect(unreadRes.body.total_posts_count).toBe(totalSeeded);
    expect(unreadRes.body.unread_count).toBe(totalSeeded);

    const page100Res = await userAgent.get('/api/v1/news?limit=100').expect(200);
    expect(page100Res.headers['x-total-count']).toBe(String(totalSeeded));
    expect(page100Res.body).toHaveLength(100);

    const page200Res = await userAgent.get('/api/v1/news?limit=200').expect(200);
    expect(page200Res.headers['x-total-count']).toBe(String(totalSeeded));
    expect(page200Res.body).toHaveLength(totalSeeded);
  });

  it('идемпотентно добавляет колонку censored_image_urls_json при миграции старой БД', () => {
    const legacyDb = createDatabase(':memory:');
    db = legacyDb;
    legacyDb.exec(`
      DROP TABLE news_posts;
      CREATE TABLE news_posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        author_id INTEGER NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '',
        image_urls_json TEXT NOT NULL DEFAULT '[]',
        is_pinned INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);

    const colsBefore = legacyDb
      .prepare('PRAGMA table_info(news_posts)')
      .all() as Array<{ name: string }>;
    expect(colsBefore.some((c) => c.name === 'censored_image_urls_json')).toBe(false);

    runMigrations(legacyDb);
    runMigrations(legacyDb);

    const colsAfter = legacyDb
      .prepare('PRAGMA table_info(news_posts)')
      .all() as Array<{ name: string }>;
    expect(colsAfter.some((c) => c.name === 'censored_image_urls_json')).toBe(true);
  });
});
