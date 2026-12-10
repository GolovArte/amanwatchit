import Database from 'better-sqlite3';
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

async function setupUserAndAdmin(app: ReturnType<typeof createApiApp>) {
  const adminAgent = request.agent(app);
  const userAgent = request.agent(app);

  await adminAgent
    .post('/api/v1/auth/setup-admin')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: 'shop_admin', password: 'StrongPassword123!' })
    .expect(201);

  const userReg = await userAgent
    .post('/api/v1/auth/register')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: 'shop_buyer', password: 'BuyerPassword123!' })
    .expect(201);

  const userId = (userReg.body.id ?? userReg.body.user?.id) as number;
  expect(typeof userId).toBe('number');

  return { adminAgent, userAgent, userId };
}

describe('Магазин и инвентарь пользователей', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
  });

  it('автоматически содержит предмет «Пепега» за 10 баллов с пустым описанием и без эффекта', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { userAgent } = await setupUserAndAdmin(app);

    // Unauthenticated access must be rejected
    await request(app).get('/api/v1/shop/items').expect(401);

    const itemsRes = await userAgent.get('/api/v1/shop/items').expect(200);
    expect(itemsRes.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'pepega',
          name: 'Пепега',
          description: '',
          price: 10,
          icon_key: 'pepega',
          max_per_user: 3,
          effect_type: 'none',
          usable: false,
          owned_quantity: 0,
          max_reached: false,
        }),
      ])
    );

    const invRes = await userAgent.get('/api/v1/shop/inventory').expect(200);
    expect(invRes.body).toEqual([]);
  });

  it('ограничивает покупку «Пепеги» 3 штуками на пользователя и помечает предмет как распроданный (max_reached)', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent, userId } = await setupUserAndAdmin(app);

    // Grant plenty of coins so limit (not balance) triggers on the 4th buy
    await adminAgent
      .post('/api/v1/admin/grant-coins')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ user_id: userId, amount: 100 })
      .expect(201);

    for (let i = 1; i <= 3; i++) {
      const res = await userAgent
        .post('/api/v1/shop/purchase')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ item_id: 'pepega' })
        .expect(201);
      expect(res.body.inventory_item.quantity).toBe(i);
      expect(res.body.item.max_reached).toBe(i === 3);
      expect(res.body.item.can_purchase).toBe(i < 3);
    }

    // 4th purchase is rejected by the 3-per-user limit
    await userAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'pepega' })
      .expect(400);

    const shopList = await userAgent.get('/api/v1/shop/items').expect(200);
    const pepega = shopList.body.find((i: { id: string }) => i.id === 'pepega');
    expect(pepega).toMatchObject({
      owned_quantity: 3,
      max_per_user: 3,
      max_reached: true,
      can_purchase: false,
    });
  });

  it('покупка «Пепеги» атомарно списывает 10 е-баллов, добавляет предмет в инвентарь и пишет транзакцию', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent, userId } = await setupUserAndAdmin(app);

    // Give user +15 coins on top of starting daily bonus (total 25)
    const grantRes = await adminAgent
      .post('/api/v1/admin/grant-coins')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ user_id: userId, amount: 15 })
      .expect(201);
    const startingBalance = grantRes.body.coins_balance as number;

    // First purchase
    const buy1 = await userAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'pepega' })
      .expect(201);
    expect(buy1.body.spent_coins).toBe(10);
    expect(buy1.body.coins_balance).toBe(startingBalance - 10);
    expect(buy1.body.inventory_item).toMatchObject({
      item_id: 'pepega',
      quantity: 1,
      item: {
        id: 'pepega',
        name: 'Пепега',
        description: '',
        price: 10,
      },
    });

    // Second purchase stacks quantity to 2
    const buy2 = await userAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'pepega' })
      .expect(201);
    expect(buy2.body.coins_balance).toBe(startingBalance - 20);
    expect(buy2.body.inventory_item.quantity).toBe(2);

    // Third purchase fails with insufficient coins (remaining < 10)
    await userAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'pepega' })
      .expect(400);

    // Inventory remains at quantity 2
    const invRes = await userAgent.get('/api/v1/shop/inventory').expect(200);
    expect(invRes.body).toHaveLength(1);
    expect(invRes.body[0]).toMatchObject({
      item_id: 'pepega',
      quantity: 2,
    });

    // Attempting to use an item with effect_type='none' returns 400 and preserves inventory
    await userAgent
      .post('/api/v1/shop/inventory/pepega/use')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(400);

    const invAfterUse = await userAgent.get('/api/v1/shop/inventory').expect(200);
    expect(invAfterUse.body[0].quantity).toBe(2);

    // Transactions show shop_purchase with item name for both user and admin
    const myTxRes = await userAgent.get('/api/v1/me/transactions').expect(200);
    const shopTxs = myTxRes.body.filter((t: { reason: string }) => t.reason === 'shop_purchase');
    expect(shopTxs).toHaveLength(2);
    expect(shopTxs[0]).toMatchObject({
      amount: -10,
      reason: 'shop_purchase',
      related_shop_item_id: 'pepega',
      related_shop_item_name: 'Пепега',
    });

    const adminTxRes = await adminAgent.get('/api/v1/admin/transactions').expect(200);
    expect(adminTxRes.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reason: 'shop_purchase',
          amount: -10,
          related_shop_item_name: 'Пепега',
        }),
      ])
    );
  });

  it('администратор может менять наличие, цену и лимит предметов, и настройки сохраняются после повторной синхронизации', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent, userId } = await setupUserAndAdmin(app);

    await adminAgent
      .post('/api/v1/admin/grant-coins')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ user_id: userId, amount: 100 })
      .expect(201);

    // Regular user cannot access admin shop routes
    await userAgent.get('/api/v1/admin/shop/items').expect(403);
    await userAgent
      .patch('/api/v1/admin/shop/items/pepega')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ price: 1 })
      .expect(403);

    // Admin updates price to 25 and disables availability
    const patchHide = await adminAgent
      .patch('/api/v1/admin/shop/items/pepega')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ price: 25, is_active: false })
      .expect(200);
    expect(patchHide.body).toMatchObject({
      id: 'pepega',
      price: 25,
      is_active: false,
      admin_customized: true,
    });

    // Disabled item disappears from user shop and cannot be purchased
    const hiddenShop = await userAgent.get('/api/v1/shop/items').expect(200);
    expect(hiddenShop.body.find((i: { id: string }) => i.id === 'pepega')).toBeUndefined();

    await userAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'pepega' })
      .expect(404);

    // Re-running migrations/sync does NOT overwrite admin's customized price or availability
    runMigrations(db);
    const adminListAfterSync = await adminAgent.get('/api/v1/admin/shop/items').expect(200);
    expect(adminListAfterSync.body[0]).toMatchObject({
      id: 'pepega',
      price: 25,
      is_active: false,
    });

    // Admin re-enables item; purchase now deducts updated price of 25
    await adminAgent
      .patch('/api/v1/admin/shop/items/pepega')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ is_active: true })
      .expect(200);

    const buyUpdated = await userAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'pepega' })
      .expect(201);
    expect(buyUpdated.body.spent_coins).toBe(25);
  });

  it('поддерживает добавление новых уникальных предметов с ограничением max_per_user', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent, userId } = await setupUserAndAdmin(app);

    await adminAgent
      .post('/api/v1/admin/grant-coins')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ user_id: userId, amount: 50 })
      .expect(201);

    // Insert a future non-stackable item directly into shop_items to verify extensibility
    db.prepare(
      `INSERT INTO shop_items (
         id, name, description, price, category, icon_key, stackable, max_per_user, effect_type, usable, is_active, sort_order
       ) VALUES ('golden_ticket', 'Золотой билет', 'Редкий значок клуба', 15, 'cosmetic', 'golden_ticket', 0, 1, 'none', 0, 1, 20)`
    ).run();

    const buyFirst = await userAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'golden_ticket' })
      .expect(201);
    expect(buyFirst.body.item.max_reached).toBe(true);
    expect(buyFirst.body.item.can_purchase).toBe(false);

    // Second purchase blocked by non-stackable/max_per_user=1 rule
    await userAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'golden_ticket' })
      .expect(400);
  });

  it('миграция coin_transactions для shop_purchase сохраняет существующие поля и транзакции', () => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        premium_active INTEGER NOT NULL DEFAULT 0,
        coins_balance INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        terms_accepted INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE titles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tmdb_id INTEGER,
        media_type TEXT NOT NULL,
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
      CREATE TABLE coin_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        amount INTEGER NOT NULL,
        reason TEXT NOT NULL CHECK (reason IN (
          'daily_bonus', 'bet', 'refund', 'admin_grant',
          'minigame_reward', 'watched_review_reward', 'watched_milestone_bonus'
        )),
        related_lot_id INTEGER,
        related_catalog_item_id INTEGER,
        related_title_id INTEGER,
        related_game_id TEXT,
        granted_date TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO users (id, username, password_hash, coins_balance) VALUES (1, 'legacy_user', 'hash', 50);
      INSERT INTO titles (id, media_type, name) VALUES (7, 'movie', 'Dune');
      INSERT INTO coin_transactions (user_id, amount, reason, related_title_id, related_game_id)
      VALUES (1, 1, 'watched_review_reward', 7, NULL),
             (1, 5, 'minigame_reward', NULL, 'movie_quiz');
    `);

    runMigrations(db);

    const preserved = db
      .prepare('SELECT reason, related_title_id, related_game_id FROM coin_transactions ORDER BY id ASC')
      .all() as Array<{ reason: string; related_title_id: number | null; related_game_id: string | null }>;

    expect(preserved).toEqual([
      { reason: 'watched_review_reward', related_title_id: 7, related_game_id: null },
      { reason: 'minigame_reward', related_title_id: null, related_game_id: 'movie_quiz' },
    ]);

    // Inserting a shop_purchase row succeeds after migration
    db.prepare(
      `INSERT INTO coin_transactions (user_id, amount, reason, related_shop_item_id)
       VALUES (1, -10, 'shop_purchase', 'pepega')`
    ).run();

    const shopTx = db
      .prepare("SELECT amount, related_shop_item_id FROM coin_transactions WHERE reason = 'shop_purchase'")
      .get() as { amount: number; related_shop_item_id: string };
    expect(shopTx).toEqual({ amount: -10, related_shop_item_id: 'pepega' });
  });
});
