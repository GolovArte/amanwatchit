import Database from 'better-sqlite3';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, runMigrations, type AppDatabase } from '../server/db/database.ts';
import { backfillAllWatchedReviewRewards } from '../server/services/watchedRewardService.ts';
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

async function setupAdminAndUser(app: ReturnType<typeof createApiApp>) {
  const adminAgent = request.agent(app);
  const setupRes = await adminAgent
    .post('/api/v1/auth/setup-admin')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: 'admin_rewards', password: 'Password123!' });
  expect(setupRes.status).toBe(201);

  const userAgent = request.agent(app);
  const regRes = await userAgent
    .post('/api/v1/auth/register')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: 'reviewer_user', password: 'Password123!' });
  await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
  expect(regRes.status).toBe(201);

  return { adminAgent, userAgent, user: regRes.body, admin: setupRes.body };
}

let nextSeedTmdbId = 500000;
function seedVerifiedTitle(
  db: AppDatabase,
  name: string,
  mediaType: 'movie' | 'tv' = 'movie'
): number {
  nextSeedTmdbId += 1;
  return Number(
    db
      .prepare(
        `INSERT INTO titles (tmdb_id, media_type, name, genres, raw_payload)
         VALUES (?, ?, ?, '[]', '{}')`
      )
      .run(nextSeedTmdbId, mediaType, name).lastInsertRowid
  );
}

describe('Награды за отзывы на странице «Просмотр»', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
  });

  it('начисляет +1 е-балл за отзыв строго длиннее 30 символов и защищает от повторного начисления при редактировании и передобавлении', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { userAgent, user } = await setupAdminAndUser(app);
    const startBalance: number = user.coins_balance;

    const verifiedTitleId = seedVerifiedTitle(db, 'Фильм с коротким отзывом');

    // 1. Exactly 30 chars => no reward ("больше 30 символов")
    const exact30 = 'а'.repeat(30);
    const shortRes = await userAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title_id: verifiedTitleId,
        category: 'movie',
        watch_status: 'watched',
        watched_date: '2026-05-01',
        rating: 4,
        notes: exact30,
      });
    expect(shortRes.status).toBe(201);
    expect(shortRes.body.reward).toBeNull();

    // 2. Edit the same entry to 31 chars => awards +1 coin
    const over30 = 'б'.repeat(31);
    const editRes = await userAgent
      .patch(`/api/v1/watched/${shortRes.body.id}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ notes: over30 });
    expect(editRes.status).toBe(200);
    expect(editRes.body.reward).toMatchObject({
      coins_awarded: 1,
      review_coins: 1,
      milestone_bonus_coins: 0,
      milestone_reached: null,
      rewarded_reviews_count: 1,
      next_milestone_at: 10,
      coins_balance: startBalance + 1,
    });

    // 3. Edit again => no second reward
    const editAgainRes = await userAgent
      .patch(`/api/v1/watched/${shortRes.body.id}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ notes: `${over30} ещё текст` });
    expect(editAgainRes.status).toBe(200);
    expect(editAgainRes.body.reward).toBeNull();

    // 4. Delete and re-add the exact same title => anti-abuse blocks duplicate reward
    const delRes = await userAgent
      .delete(`/api/v1/watched/${shortRes.body.id}`)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(delRes.status).toBe(200);

    const readdRes = await userAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title_id: verifiedTitleId,
        category: 'movie',
        watch_status: 'watched',
        watched_date: '2026-05-02',
        rating: 5,
        notes: 'Повторно добавил тот же самый фильм с очень длинным отзывом для проверки защиты.',
      });
    expect(readdRes.status).toBe(201);
    expect(readdRes.body.reward).toBeNull();

    // Confirm balance only increased by +1
    const meRes = await userAgent.get('/api/v1/me');
    expect(meRes.body.coins_balance).toBe(startBalance + 1);
  });

  it('начисляет +1 балл в «Запланировано» и «Смотрю» без требования к длине и без зачёта в серию, а при переносе в «Просмотрено» с отзывом >30 засчитывает в серию без повторного +1', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { userAgent, user } = await setupAdminAndUser(app);
    const startBalance: number = user.coins_balance;

    const plannedTitleId = seedVerifiedTitle(db, 'Запланированный шедевр', 'movie');
    const watchingTitleId = seedVerifiedTitle(db, 'Сериал в процессе', 'tv');

    // 1. Add in plan_to_watch WITHOUT notes => awards +1 immediately, milestone count remains 0
    const plannedRes = await userAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title_id: plannedTitleId,
        category: 'movie',
        watch_status: 'plan_to_watch',
        watched_date: '2026-05-01',
      });
    expect(plannedRes.status).toBe(201);
    expect(plannedRes.body.reward).toMatchObject({
      coins_awarded: 1,
      review_coins: 1,
      milestone_bonus_coins: 0,
      rewarded_reviews_count: 0,
      coins_balance: startBalance + 1,
      watch_status: 'plan_to_watch',
    });

    // 2. Add in watching with a short note => awards +1 immediately, milestone count still 0
    const watchingRes = await userAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title_id: watchingTitleId,
        category: 'series',
        watch_status: 'watching',
        watched_date: '2026-05-02',
        notes: 'Норм',
      });
    expect(watchingRes.status).toBe(201);
    expect(watchingRes.body.reward).toMatchObject({
      coins_awarded: 1,
      review_coins: 1,
      milestone_bonus_coins: 0,
      rewarded_reviews_count: 0,
      coins_balance: startBalance + 2,
      watch_status: 'watching',
    });

    // 3. Move plannedRes to watched WITHOUT a >30 char review => no coins, still not in milestone
    const moveShortRes = await userAgent
      .patch(`/api/v1/watched/${plannedRes.body.id}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        watch_status: 'watched',
        watched_date: '2026-05-03',
        rating: 4,
        notes: 'Короткий отзыв',
      });
    expect(moveShortRes.status).toBe(200);
    expect(moveShortRes.body.reward).toBeNull();

    let statusRes = await userAgent.get('/api/v1/watched/reward-status');
    expect(statusRes.body.rewarded_reviews_count).toBe(0);

    // 4. Expand review on moved entry in watched to >30 chars => no duplicate +1, but counts toward milestone (1/10)!
    const expandInWatched = await userAgent
      .patch(`/api/v1/watched/${plannedRes.body.id}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        notes: 'Отличный фильм, пересмотрел на одном дыхании — постановка и музыка на высшем уровне!',
      });
    expect(expandInWatched.status).toBe(200);
    expect(expandInWatched.body.reward).toBeNull();

    statusRes = await userAgent.get('/api/v1/watched/reward-status');
    expect(statusRes.body.rewarded_reviews_count).toBe(1);
    expect(statusRes.body.coins_balance).toBe(startBalance + 2);
  });

  it('начисляет бонус за серию (+5 Е за 10) только во вкладке «Просмотрено», включая тайтлы, ранее добавленные в «Запланировано»', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent, user } = await setupAdminAndUser(app);
    const startBalance: number = user.coins_balance;

    // Add 3 titles to plan_to_watch/watching first (+3 coins, 0 milestone progress)
    let plannedToPromoteId = 0;
    for (let j = 1; j <= 3; j += 1) {
      const tId = seedVerifiedTitle(db, `Непросмотренный тайтл #${j}`);
      const res = await userAgent
        .post('/api/v1/watched')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title_id: tId,
          category: 'movie',
          watch_status: j === 1 ? 'plan_to_watch' : 'watching',
          watched_date: '2026-05-01',
        });
      expect(res.status).toBe(201);
      expect(res.body.reward.coins_awarded).toBe(1);
      expect(res.body.reward.milestone_bonus_coins).toBe(0);
      if (j === 1) plannedToPromoteId = res.body.id;
    }

    // Add 9 titles directly in watched with >30-char reviews (+9 coins, milestone progress 9/10)
    for (let i = 1; i <= 9; i += 1) {
      const tId = seedVerifiedTitle(db, `Тайтл для отзыва #${i}`);
      const res = await userAgent
        .post('/api/v1/watched')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title_id: tId,
          category: 'movie',
          watch_status: 'watched',
          watched_date: '2026-05-01',
          rating: 5,
          notes: `Подробный и честный отзыв на тайтл номер ${i}, в котором точно больше тридцати символов.`,
        });
      expect(res.status).toBe(201);
      expect(res.body.reward).toMatchObject({
        coins_awarded: 1,
        review_coins: 1,
        milestone_bonus_coins: 0,
        milestone_reached: null,
        rewarded_reviews_count: i,
        next_milestone_at: 10,
        coins_balance: startBalance + 3 + i,
      });
    }

    // Now move the previously planned title #1 to watched WITH a >30-char review =>
    // 10th watched review! No duplicate +1 base coin, but awards +5 milestone bonus!
    const tenthRes = await userAgent
      .patch(`/api/v1/watched/${plannedToPromoteId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        watch_status: 'watched',
        watched_date: '2026-05-05',
        rating: 5,
        notes: 'Наконец-то посмотрел этот запланированный фильм — превзошёл все ожидания!',
      });
    expect(tenthRes.status).toBe(200);
    expect(tenthRes.body.reward).toMatchObject({
      coins_awarded: 5,
      review_coins: 0,
      milestone_bonus_coins: 5,
      milestone_reached: 10,
      rewarded_reviews_count: 10,
      next_milestone_at: 20,
      coins_balance: startBalance + 3 + 9 + 5,
    });

    // Check reward status endpoint
    const statusRes = await userAgent.get('/api/v1/watched/reward-status');
    expect(statusRes.status).toBe(200);
    expect(statusRes.body).toMatchObject({
      rewarded_reviews_count: 10,
      current_milestone_progress: 0,
      reviews_until_milestone: 10,
      next_milestone_at: 20,
      total_coins_earned: 17,
    });
    expect(statusRes.body.rewarded_title_ids).toHaveLength(12);
    expect(statusRes.body.milestone_title_ids).toHaveLength(10);

    // Check user & admin transaction ledgers contain both reasons with title name
    const myTxRes = await userAgent.get('/api/v1/me/transactions');
    expect(myTxRes.status).toBe(200);
    const reviewTxs = myTxRes.body.filter(
      (t: { reason: string }) => t.reason === 'watched_review_reward'
    );
    const milestoneTxs = myTxRes.body.filter(
      (t: { reason: string }) => t.reason === 'watched_milestone_bonus'
    );
    expect(reviewTxs).toHaveLength(12);
    expect(milestoneTxs).toHaveLength(1);
    expect(milestoneTxs[0]).toMatchObject({
      amount: 5,
      related_title_name: 'Непросмотренный тайтл #1',
    });

    const adminTxRes = await adminAgent.get('/api/v1/admin/transactions');
    expect(adminTxRes.status).toBe(200);
    expect(
      adminTxRes.body.some(
        (t: { reason: string; related_title_name: string }) =>
          t.reason === 'watched_milestone_bonus' &&
          t.related_title_name === 'Непросмотренный тайтл #1'
      )
    ).toBe(true);
  });

  it('позволяет только администратору менять расценки награды и мгновенно применяет новые параметры', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent, user } = await setupAdminAndUser(app);
    const startBalance: number = user.coins_balance;

    // Non-admin blocked with 403
    const forbiddenGet = await userAgent.get('/api/v1/admin/watched-rewards');
    expect(forbiddenGet.status).toBe(403);
    const forbiddenPatch = await userAgent
      .patch('/api/v1/admin/watched-rewards')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ coins_per_review: 99 });
    expect(forbiddenPatch.status).toBe(403);

    // Invalid bounds rejected with 400
    const badPatch = await adminAgent
      .patch('/api/v1/admin/watched-rewards')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ coins_per_review: -5 });
    expect(badPatch.status).toBe(400);

    // Admin sets custom rates: > 10 chars, +3 per review, +15 bonus every 2 titles
    const updateRes = await adminAgent
      .patch('/api/v1/admin/watched-rewards')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        enabled: true,
        min_review_length: 10,
        coins_per_review: 3,
        milestone_every: 2,
        milestone_bonus_coins: 15,
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body).toMatchObject({
      enabled: true,
      min_review_length: 10,
      coins_per_review: 3,
      milestone_every: 2,
      milestone_bonus_coins: 15,
      updated_by_username: 'admin_rewards',
    });

    const custom1Id = seedVerifiedTitle(db, 'Кастомный фильм 1');
    const custom2Id = seedVerifiedTitle(db, 'Кастомный фильм 2');
    const custom3Id = seedVerifiedTitle(db, 'Кастомный фильм 3');

    // Review #1 (12 chars > 10) => +3 coins
    const r1 = await userAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title_id: custom1Id,
        category: 'movie',
        watch_status: 'watched',
        watched_date: '2026-05-01',
        rating: 4,
        notes: 'Отличный фильм!',
      });
    expect(r1.status).toBe(201);
    expect(r1.body.reward).toMatchObject({
      coins_awarded: 3,
      review_coins: 3,
      milestone_bonus_coins: 0,
      coins_balance: startBalance + 3,
    });

    // Review #2 => +3 review + 15 milestone = +18 coins
    const r2 = await userAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title_id: custom2Id,
        category: 'movie',
        watch_status: 'watched',
        watched_date: '2026-05-01',
        rating: 5,
        notes: 'Второй отличный фильм!',
      });
    expect(r2.status).toBe(201);
    expect(r2.body.reward).toMatchObject({
      coins_awarded: 18,
      review_coins: 3,
      milestone_bonus_coins: 15,
      milestone_reached: 2,
      coins_balance: startBalance + 21,
    });

    // Admin disables rewards => Review #3 earns nothing
    const disableRes = await adminAgent
      .patch('/api/v1/admin/watched-rewards')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ enabled: false });
    expect(disableRes.status).toBe(200);
    expect(disableRes.body.enabled).toBe(false);

    const r3 = await userAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title_id: custom3Id,
        category: 'movie',
        watch_status: 'watched',
        watched_date: '2026-05-01',
        rating: 5,
        notes: 'Награды выключены, но отзыв всё равно сохранится отлично.',
      });
    expect(r3.status).toBe(201);
    expect(r3.body.reward).toBeNull();
  });

  it('не начисляет награду, если администратор редактирует чужую запись', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent, user } = await setupAdminAndUser(app);
    const startBalance: number = user.coins_balance;
    const verifiedTitleId = seedVerifiedTitle(db, 'Фильм без отзыва');

    const created = await userAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title_id: verifiedTitleId,
        category: 'movie',
        watch_status: 'watched',
        watched_date: '2026-05-01',
        rating: 4,
      });
    expect(created.status).toBe(201);
    expect(created.body.reward).toBeNull();

    const adminEdit = await adminAgent
      .patch(`/api/v1/watched/${created.body.id}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        notes: 'Администратор дописал очень длинный комментарий к чужой записи в просмотре.',
      });
    expect(adminEdit.status).toBe(200);
    expect(adminEdit.body.reward).toBeNull();

    const meRes = await userAgent.get('/api/v1/me');
    expect(meRes.body.coins_balance).toBe(startBalance);
  });

  it('безопасно мигрирует существующую БД с coin_transactions (minigame_reward) без потери related_game_id', () => {
    const legacyDb = new Database(':memory:');
    db = legacyDb;
    legacyDb.pragma('foreign_keys = ON');
    legacyDb.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        coins_balance INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE titles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tmdb_id INTEGER,
        media_type TEXT NOT NULL DEFAULT 'movie',
        name TEXT NOT NULL,
        original_name TEXT,
        overview TEXT,
        why_watch TEXT,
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
      CREATE TABLE catalog_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title_id INTEGER NOT NULL REFERENCES titles(id),
        category TEXT NOT NULL,
        coins_total INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        added_by_user_id INTEGER NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE auction_lots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        auction_id INTEGER NOT NULL,
        catalog_item_id INTEGER NOT NULL REFERENCES catalog_items(id),
        coins_total INTEGER NOT NULL DEFAULT 0,
        admin_bonus_weight INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE coin_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        amount INTEGER NOT NULL,
        reason TEXT NOT NULL CHECK (reason IN ('daily_bonus', 'bet', 'refund', 'admin_grant', 'minigame_reward')),
        related_lot_id INTEGER REFERENCES auction_lots(id) ON DELETE SET NULL,
        related_catalog_item_id INTEGER REFERENCES catalog_items(id) ON DELETE SET NULL,
        related_game_id TEXT,
        granted_date TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO users (username, password_hash, role, coins_balance) VALUES ('tester', 'hash', 'user', 20);
      INSERT INTO titles (name) VALUES ('Интерстеллар');
      INSERT INTO coin_transactions (user_id, amount, reason, related_game_id, granted_date)
      VALUES (1, 5, 'minigame_reward', 'doom_1993', '2026-05-01');
    `);

    runMigrations(legacyDb);

    // Existing minigame_reward row preserved related_game_id
    const preserved = legacyDb
      .prepare("SELECT related_game_id FROM coin_transactions WHERE reason = 'minigame_reward'")
      .get() as { related_game_id: string | null };
    expect(preserved.related_game_id).toBe('doom_1993');

    // New watched review reward reasons & related_title_id work cleanly
    expect(() =>
      legacyDb
        .prepare(
          `INSERT INTO coin_transactions (user_id, amount, reason, related_title_id)
           VALUES (1, 1, 'watched_review_reward', 1)`
        )
        .run()
    ).not.toThrow();

    expect(() =>
      legacyDb
        .prepare(
          `INSERT INTO coin_transactions (user_id, amount, reason, related_title_id)
           VALUES (1, 10, 'watched_milestone_bonus', 1)`
        )
        .run()
    ).not.toThrow();
  });

  it('фильтрует журнал транзакций администратора по выбранному дню с учётом часового пояса', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, user } = await setupAdminAndUser(app);

    // Insert transactions on two different UTC timestamps:
    // 2026-05-09 22:30:00 UTC is 2026-05-10 01:30:00 in UTC+3 (tz_offset = -180)
    db.prepare(
      `INSERT INTO coin_transactions (user_id, amount, reason, created_at)
       VALUES (?, 5, 'admin_grant', '2026-05-08 12:00:00'),
              (?, 7, 'admin_grant', '2026-05-09 22:30:00'),
              (?, 9, 'admin_grant', '2026-05-10 10:00:00')`
    ).run(user.id, user.id, user.id);

    // UTC day 2026-05-10 (tz_offset = 0) -> only the 9-coin transaction
    const utcDayRes = await adminAgent.get('/api/v1/admin/transactions?date=2026-05-10&tz_offset=0');
    expect(utcDayRes.status).toBe(200);
    expect(utcDayRes.body.map((t: { amount: number }) => t.amount)).toEqual([9]);

    // UTC+3 day 2026-05-10 (tz_offset = -180) -> both 9 and 7 coin transactions
    const mskDayRes = await adminAgent.get(
      '/api/v1/admin/transactions?date=2026-05-10&tz_offset=-180'
    );
    expect(mskDayRes.status).toBe(200);
    expect(mskDayRes.body.map((t: { amount: number }) => t.amount)).toEqual([9, 7]);

    // Invalid date returns 400
    const badDateRes = await adminAgent.get('/api/v1/admin/transactions?date=2026-02-31');
    expect(badDateRes.status).toBe(400);
  });

  it('автоматически засчитывает ранее написанные отзывы (> 30 симв.) с бонусом за 10, а короткие награждает после редактирования', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { userAgent, user } = await setupAdminAndUser(app);
    const startBalance: number = user.coins_balance;

    // Seed pre-existing watched entries directly in DB (simulating reviews written before rewards existed)
    const insertWatched = db.prepare(
      `INSERT INTO watched_entries (
         title_id, custom_name, category, watch_status, watched_date, rating, notes, added_by_user_id
       ) VALUES (?, NULL, 'movie', ?, '2026-04-01', ?, ?, ?)`
    );

    // 10 qualifying historical watched reviews (> 30 chars) => +10 base + 5 milestone bonus = +15
    for (let i = 1; i <= 10; i += 1) {
      const tId = seedVerifiedTitle(db, `Старый фильм #${i}`);
      insertWatched.run(
        tId,
        'watched',
        4,
        `Этот отзыв был написан давно для фильма #${i}, в нём больше тридцати символов.`,
        user.id
      );
    }

    // 1 historical watching entry WITHOUT notes => +1 base coin (no milestone credit)
    const watchingTitleId = seedVerifiedTitle(db, 'Старый сериал в процессе', 'tv');
    insertWatched.run(watchingTitleId, 'watching', null, null, user.id);

    // 1 historical plan_to_watch entry with short note => +1 base coin (no milestone credit)
    const plannedTitleId = seedVerifiedTitle(db, 'Старый фильм в планах');
    insertWatched.run(plannedTitleId, 'plan_to_watch', null, 'Потом', user.id);

    // 1 historical watched entry with a short review (<= 30 chars) => skipped until expanded
    const shortTitleId = seedVerifiedTitle(db, 'Старый фильм с коротким отзывом');
    const shortEntryId = Number(
      insertWatched.run(shortTitleId, 'watched', 4, 'Неплохой фильм', user.id).lastInsertRowid
    );

    // Run startup backfill -> 10 watched (+10 + 5 bonus) + 2 watching/planned (+2) = 12 entries, +17 coins
    const firstBackfill = backfillAllWatchedReviewRewards(db);
    expect(firstBackfill).toEqual({
      awarded_reviews: 12,
      total_coins_awarded: 17,
    });

    // Running backfill again is completely idempotent (0 additional coins)
    const secondBackfill = backfillAllWatchedReviewRewards(db);
    expect(secondBackfill).toEqual({
      awarded_reviews: 0,
      total_coins_awarded: 0,
    });

    const statusAfterBackfill = await userAgent.get('/api/v1/watched/reward-status');
    expect(statusAfterBackfill.status).toBe(200);
    expect(statusAfterBackfill.body).toMatchObject({
      rewarded_reviews_count: 10,
      total_coins_earned: 17,
      coins_balance: startBalance + 17,
      newly_awarded_coins: 0,
    });
    expect(statusAfterBackfill.body.rewarded_title_ids).toContain(watchingTitleId);
    expect(statusAfterBackfill.body.rewarded_title_ids).toContain(plannedTitleId);
    expect(statusAfterBackfill.body.milestone_title_ids).not.toContain(watchingTitleId);
    expect(statusAfterBackfill.body.milestone_title_ids).not.toContain(plannedTitleId);
    expect(statusAfterBackfill.body.rewarded_title_ids).not.toContain(shortTitleId);

    // Now the user expands their old short review in watched to > 30 chars -> immediately earns +1 coin & increments milestone to 11
    const expandRes = await userAgent
      .patch(`/api/v1/watched/${shortEntryId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        notes: 'Дополнил старый отзыв подробностями о сюжете, музыке и актёрской игре — теперь длиннее 30 символов!',
      });
    expect(expandRes.status).toBe(200);
    expect(expandRes.body.reward).toMatchObject({
      coins_awarded: 1,
      review_coins: 1,
      milestone_bonus_coins: 0,
      rewarded_reviews_count: 11,
      coins_balance: startBalance + 18,
    });
  });

  it('дозачисляет ранее написанные отзывы при обращении к /watched/reward-status и возвращает newly_awarded_coins', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { userAgent, user } = await setupAdminAndUser(app);
    const startBalance: number = user.coins_balance;

    const titleId = seedVerifiedTitle(db, 'Фильм до запуска наград');
    db.prepare(
      `INSERT INTO watched_entries (
         title_id, custom_name, category, watch_status, watched_date, rating, notes, added_by_user_id
       ) VALUES (?, NULL, 'movie', 'watched', '2026-04-10', 5, ?, ?)`
    ).run(
      titleId,
      'Отличный фильм с прекрасной атмосферой и глубоким смыслом, очень рекомендую.',
      user.id
    );

    const firstStatus = await userAgent.get('/api/v1/watched/reward-status');
    expect(firstStatus.status).toBe(200);
    expect(firstStatus.body).toMatchObject({
      rewarded_reviews_count: 1,
      newly_awarded_reviews: 1,
      newly_awarded_coins: 1,
      coins_balance: startBalance + 1,
    });

    const secondStatus = await userAgent.get('/api/v1/watched/reward-status');
    expect(secondStatus.status).toBe(200);
    expect(secondStatus.body).toMatchObject({
      rewarded_reviews_count: 1,
      newly_awarded_reviews: 0,
      newly_awarded_coins: 0,
      coins_balance: startBalance + 1,
    });
  });
});
