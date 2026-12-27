import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, type AppDatabase } from '../server/db/database.ts';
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
    isConfigured: () => true,
    searchGames: async () => [
      {
        igdb_id: 1942,
        media_type: 'game',
        name: 'The Witcher 3: Wild Hunt',
        original_name: null,
        overview: 'Action RPG',
        poster_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co1wyy.jpg',
        backdrop_url: 'https://images.igdb.com/igdb/image/upload/t_720p/sc6p00.jpg',
        release_date: '2015-05-19',
        igdb_rating: 9.3,
        genres: ['RPG'],
        platforms: ['PC', 'PS5'],
        igdb_url: 'https://www.igdb.com/games/the-witcher-3-wild-hunt',
        steam_url: 'https://store.steampowered.com/app/292030',
      },
    ],
    fetchGameDetails: async (igdbId: number) => ({
      igdb_id: igdbId,
      media_type: 'game',
      name: 'The Witcher 3: Wild Hunt',
      original_name: null,
      overview: 'Action RPG',
      poster_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co1wyy.jpg',
      backdrop_url: 'https://images.igdb.com/igdb/image/upload/t_720p/sc6p00.jpg',
      release_date: '2015-05-19',
      igdb_rating: 9.3,
      genres: ['RPG'],
      platforms: ['PC', 'PS5'],
      igdb_url: 'https://www.igdb.com/games/the-witcher-3-wild-hunt',
      steam_url: 'https://store.steampowered.com/app/292030',
    }),
  } as unknown as IgdbClient;
}

describe('Локальный SQLite бэкенд — соглашение, игры IGDB, календарь и тема', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
  });

  it('поддерживает terms_accepted, IGDB игры, YYYY-MM даты, аукционный календарь и настройки темы', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const adminAgent = request.agent(app);
    const userAgent = request.agent(app);

    // 1. Admin bootstrap starts with terms_accepted: true
    const adminRes = await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'LocalAdmin', password: 'password123' });
    expect(adminRes.status).toBe(201);
    expect(adminRes.body.terms_accepted).toBe(true);

    // 2. New regular user starts with terms_accepted: false until accepted
    const regRes = await userAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'RegularMember', password: 'password123' });
    expect(regRes.status).toBe(201);
    expect(regRes.body.terms_accepted).toBe(false);

    // Before accepting terms, business endpoints are blocked with 403 while /me and /site-settings remain accessible
    const blockedCatalogGet = await userAgent.get('/api/v1/catalog');
    expect(blockedCatalogGet.status).toBe(403);
    const blockedCatalogPost = await userAgent
      .post('/api/v1/catalog')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ igdb_id: 1942 });
    expect(blockedCatalogPost.status).toBe(403);
    const allowedMeBefore = await userAgent.get('/api/v1/me');
    expect(allowedMeBefore.status).toBe(200);
    expect(allowedMeBefore.body.terms_accepted).toBe(false);
    const allowedSettingsBefore = await userAgent.get('/api/v1/settings/appearance');
    expect(allowedSettingsBefore.status).toBe(200);

    const acceptRes = await userAgent
      .post('/api/v1/me/accept-terms')
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.terms_accepted).toBe(true);

    const meRes = await userAgent.get('/api/v1/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.terms_accepted).toBe(true);

    // 3. IGDB game added directly to catalog with full game metadata
    const catRes = await userAgent
      .post('/api/v1/catalog')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ igdb_id: 1942 });
    expect(catRes.status).toBe(201);
    expect(catRes.body.catalog_item.category).toBe('game');
    expect(catRes.body.catalog_item.title.igdb_id).toBe(1942);
    expect(catRes.body.catalog_item.title.platforms).toEqual(['PC', 'PS5']);
    expect(catRes.body.catalog_item.title.steam_url).toBe('https://store.steampowered.com/app/292030');

    // 4. Watched entry supports IGDB game + YYYY-MM month-only date
    const watchedRes = await userAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        igdb_id: 1942,
        watch_status: 'watched',
        watched_date: '2026-05',
        rating: 10,
      });
    expect(watchedRes.status).toBe(201);
    expect(watchedRes.body.category).toBe('game');
    expect(watchedRes.body.watched_date).toBe('2026-05');

    // 5. Calendar scopes: auction scope restricted to active premium/admin, personal allowed to all
    const forbiddenCal = await userAgent
      .post('/api/v1/calendar')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        calendar_scope: 'auction',
        source_kind: 'lot',
        event_date: '2026-12-20',
        igdb_id: 1942,
      });
    expect(forbiddenCal.status).toBe(403);

    const adminCal = await adminAgent
      .post('/api/v1/calendar')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        calendar_scope: 'auction',
        source_kind: 'lot',
        event_date: '2026-12-20',
        igdb_id: 1942,
      });
    expect(adminCal.status).toBe(201);
    expect(adminCal.body.calendar_scope).toBe('auction');
    expect(adminCal.body.source_kind).toBe('lot');
    expect(adminCal.body.linked_title?.igdb_id).toBe(1942);

    // 6. Site appearance settings persisted in SQLite, editable only by admin
    const initialAppearance = await userAgent.get('/api/v1/settings/appearance');
    expect(initialAppearance.status).toBe(200);
    expect(initialAppearance.body.new_year_theme_enabled).toBe(true);

    const forbiddenTheme = await userAgent
      .patch('/api/v1/settings/appearance')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ new_year_theme_enabled: false });
    expect(forbiddenTheme.status).toBe(403);

    const updatedTheme = await adminAgent
      .patch('/api/v1/settings/appearance')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ new_year_theme_enabled: false });
    expect(updatedTheme.status).toBe(200);
    expect(updatedTheme.body.new_year_theme_enabled).toBe(false);
    expect(updatedTheme.body.updated_by_username).toBe('LocalAdmin');

    const persistedTheme = await userAgent.get('/api/v1/settings/appearance');
    expect(persistedTheme.body.new_year_theme_enabled).toBe(false);
  });

  it('мигрирует старую таблицу watched_entries без категории game без потери записей', async () => {
    const Database = (await import('better-sqlite3')).default;
    const { runMigrations } = await import('../server/db/database.ts');
    db = new Database(':memory:');

    // Simulate legacy SQLite DB created before 'game' was added to watched_entries CHECK constraint
    db.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'premium', 'admin')),
        coins_balance INTEGER NOT NULL DEFAULT 0 CHECK (coins_balance >= 0),
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE titles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tmdb_id INTEGER UNIQUE,
        media_type TEXT NOT NULL DEFAULT 'movie',
        name TEXT NOT NULL,
        original_name TEXT,
        overview TEXT,
        poster_url TEXT,
        backdrop_url TEXT,
        release_date TEXT,
        tmdb_rating REAL,
        imdb_id TEXT,
        genres TEXT NOT NULL DEFAULT '[]',
        raw_payload TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE watched_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title_id INTEGER REFERENCES titles(id) ON DELETE SET NULL,
        custom_name TEXT,
        category TEXT NOT NULL DEFAULT 'movie' CHECK (category IN ('movie', 'series', 'cartoon', 'anime', 'other')),
        watched_date TEXT NOT NULL,
        rating INTEGER CHECK (rating IS NULL OR (rating >= 1 AND rating <= 10)),
        notes TEXT,
        added_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);

    runMigrations(db);

    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const agent = request.agent(app);

    const reg = await agent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'GamerOne', password: 'password123' });
    await agent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    expect(reg.status).toBe(201);

    const movieRes = await agent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Matrix', category: 'movie', watch_status: 'watched', watched_date: '2026-01', rating: 8 });
    expect(movieRes.status).toBe(201);

    const gameRes = await agent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        igdb_id: 1942,
        media_type: 'game',
        category: 'game',
        watch_status: 'plan_to_watch',
        watched_date: '2026-12',
      });
    expect(gameRes.status).toBe(201);
    expect(gameRes.body.category).toBe('game');
    expect(gameRes.body.title?.igdb_id).toBe(1942);
  });

  it('позволяет владельцу лота менять и очищать why_watch после добавления, запрещая это чужим пользователям', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const adminAgent = request.agent(app);
    const ownerAgent = request.agent(app);
    const otherAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'AdminOwnerTest', password: 'password123' })
      .expect(201);

    await ownerAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'LotOwner', password: 'password123' })
      .expect(201);
    await ownerAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    await otherAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'OtherMember', password: 'password123' })
      .expect(201);
    await otherAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const created = await ownerAgent
      .post('/api/v1/catalog')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Начало',
        media_type: 'movie',
        category: 'movie',
        why_watch: 'Первая версия',
      });
    expect(created.status).toBe(201);
    const itemId = created.body.catalog_item.id as number;
    expect(created.body.catalog_item.title.why_watch).toBe('Первая версия');

    // Owner updates why_watch after adding lot
    const updatedByOwner = await ownerAgent
      .patch(`/api/v1/catalog/${itemId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ why_watch: '  Обновлённый комментарий к лоту  ' });
    expect(updatedByOwner.status).toBe(200);
    expect(updatedByOwner.body.title.why_watch).toBe('Обновлённый комментарий к лоту');

    // Another user cannot edit why_watch on someone else's lot
    const forbiddenOther = await otherAgent
      .patch(`/api/v1/catalog/${itemId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ why_watch: 'Чужой текст' });
    expect(forbiddenOther.status).toBe(403);

    // Non-admin owner still cannot alter category or status
    const forbiddenCategory = await ownerAgent
      .patch(`/api/v1/catalog/${itemId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ category: 'series', why_watch: 'Должно отклоняться' });
    expect(forbiddenCategory.status).toBe(403);

    // Owner can clear why_watch to null
    const clearedByOwner = await ownerAgent
      .patch(`/api/v1/catalog/${itemId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ why_watch: '' });
    expect(clearedByOwner.status).toBe(200);
    expect(clearedByOwner.body.title.why_watch).toBeNull();

    // Admin can edit why_watch and category on any lot
    const updatedByAdmin = await adminAgent
      .patch(`/api/v1/catalog/${itemId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ why_watch: 'Комментарий админа', category: 'other' });
    expect(updatedByAdmin.status).toBe(200);
    expect(updatedByAdmin.body.title.why_watch).toBe('Комментарий админа');
    expect(updatedByAdmin.body.category).toBe('other');
  });
});
