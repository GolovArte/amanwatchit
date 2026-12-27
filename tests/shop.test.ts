import Database from 'better-sqlite3';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, runMigrations, type AppDatabase } from '../server/db/database.ts';
import { getTodayDateKey } from '../server/services/coinService.ts';
import { grantInventoryPassiveBonusToAllActiveUsers } from '../server/services/shopService.ts';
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
  await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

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

    // Inserting shop_sell and inventory_passive_bonus also succeeds after migration
    db.prepare(
      `INSERT INTO coin_transactions (user_id, amount, reason, related_shop_item_id)
       VALUES (1, 5, 'shop_sell', 'pepega')`
    ).run();
    db.prepare(
      `INSERT INTO coin_transactions (user_id, amount, reason, granted_date)
       VALUES (1, 2, 'inventory_passive_bonus', '2026-12-11')`
    ).run();
  });

  it('поддерживает продажу предметов из инвентаря и регулирование продажи/цены через админку', async () => {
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

    // Buy 2 Pepega (10 each)
    await userAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'pepega', quantity: 2 })
      .expect(201);

    // Admin updates sell_price to 7
    const adminUpdate = await adminAgent
      .patch('/api/v1/admin/shop/items/pepega')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ sellable: true, sell_price: 7 })
      .expect(200);
    expect(adminUpdate.body).toMatchObject({
      id: 'pepega',
      sellable: true,
      sell_price: 7,
      admin_customized: true,
    });

    // Sell 1 Pepega -> +7 coins, 1 remaining
    const sellRes = await userAgent
      .post('/api/v1/shop/inventory/pepega/sell')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quantity: 1 })
      .expect(200);
    expect(sellRes.body).toMatchObject({
      item_id: 'pepega',
      sold_quantity: 1,
      unit_sell_price: 7,
      earned_coins: 7,
      remaining_quantity: 1,
    });

    // Transaction log records shop_sell
    const txRes = await userAgent.get('/api/v1/me/transactions').expect(200);
    expect(txRes.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reason: 'shop_sell',
          amount: 7,
          related_shop_item_id: 'pepega',
          related_shop_item_name: 'Пепега',
        }),
      ])
    );

    // Admin disables selling -> selling remaining item is rejected with 400
    await adminAgent
      .patch('/api/v1/admin/shop/items/pepega')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ sellable: false })
      .expect(200);

    await userAgent
      .post('/api/v1/shop/inventory/pepega/sell')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quantity: 1 })
      .expect(400);

    // Settings survive sync/migration
    runMigrations(db);
    const adminList = await adminAgent.get('/api/v1/admin/shop/items').expect(200);
    expect(adminList.body[0]).toMatchObject({
      id: 'pepega',
      sellable: false,
      sell_price: 7,
    });
  });

  it('начисляет пассивный ежедневный бонус за предметы в инвентаре (идемпотентно) и позволяет регулировать его в админке', async () => {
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

    // Admin sets Pepega passive daily bonus to 3 per unit
    await adminAgent
      .patch('/api/v1/admin/shop/items/pepega')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ daily_passive_bonus: 3 })
      .expect(200);

    // Buy 2 Pepega -> expected passive bonus = 6 / day
    const buyRes = await userAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'pepega', quantity: 2 })
      .expect(201);
    const balanceBeforeClaim = buyRes.body.coins_balance as number;

    // Seed previous-day visit so the user is eligible for today's passive bonus
    const yesterdayKey = getTodayDateKey(new Date(Date.now() - 86_400_000));
    db.prepare(
      `INSERT INTO user_daily_visits (user_id, date_key, first_seen_at, last_seen_at, hits_count)
       VALUES (?, ?, '2026-01-01 12:00:00', '2026-01-01 12:00:00', 1)`
    ).run(userId, yesterdayKey);

    const statusBefore = await userAgent.get('/api/v1/shop/inventory/passive-bonus').expect(200);
    expect(statusBefore.body).toMatchObject({
      total_daily_bonus: 6,
      claimed_today: false,
      claimed_amount_today: 0,
      require_previous_day_visit: true,
      visited_previous_day: true,
      can_claim_today: true,
    });

    // First claim grants +6
    const claim1 = await userAgent
      .post('/api/v1/shop/inventory/claim-passive-bonus')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);
    expect(claim1.body).toMatchObject({
      granted: true,
      amount: 6,
      coins_balance: balanceBeforeClaim + 6,
    });
    expect(claim1.body.status.claimed_today).toBe(true);

    // Second claim on same day is idempotent and grants 0
    const claim2 = await userAgent
      .post('/api/v1/shop/inventory/claim-passive-bonus')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);
    expect(claim2.body).toMatchObject({
      granted: false,
      amount: 0,
      coins_balance: balanceBeforeClaim + 6,
    });

    // Transaction recorded
    const txRes = await userAgent.get('/api/v1/me/transactions').expect(200);
    const passiveTxs = txRes.body.filter(
      (t: { reason: string }) => t.reason === 'inventory_passive_bonus'
    );
    expect(passiveTxs).toHaveLength(1);
    expect(passiveTxs[0].amount).toBe(6);
  });

  it('начисляет пассивный бонус только при заходе вчера и позволяет админу включать/выключать правило для отдельных пользователей', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent: aliceAgent, userId: aliceId } = await setupUserAndAdmin(app);

    const bobAgent = request.agent(app);
    const bobReg = await bobAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'passive_bob', password: 'BobPassword123!' })
      .expect(201);
    await bobAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    const bobId = (bobReg.body.id ?? bobReg.body.user?.id) as number;

    const adminMe = await adminAgent.get('/api/v1/me').expect(200);
    const adminId = adminMe.body.id as number;

    // Configure Pepega passive bonus = 5 / day and give both users coins + 1 Pepega each
    await adminAgent
      .patch('/api/v1/admin/shop/items/pepega')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ daily_passive_bonus: 5 })
      .expect(200);

    for (const uid of [aliceId, bobId]) {
      await adminAgent
        .post('/api/v1/admin/grant-coins')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ user_id: uid, amount: 50 })
        .expect(201);
    }

    await aliceAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'pepega', quantity: 1 })
      .expect(201);
    await bobAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'pepega', quantity: 1 })
      .expect(201);

    // Neither user visited yesterday -> both are blocked by default
    const aliceStatusBlocked = await aliceAgent
      .get('/api/v1/shop/inventory/passive-bonus')
      .expect(200);
    expect(aliceStatusBlocked.body).toMatchObject({
      total_daily_bonus: 5,
      claimed_today: false,
      require_previous_day_visit: true,
      visited_previous_day: false,
      can_claim_today: false,
    });

    const blockedClaim = await aliceAgent
      .post('/api/v1/shop/inventory/claim-passive-bonus')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);
    expect(blockedClaim.body.granted).toBe(false);
    expect(blockedClaim.body.amount).toBe(0);

    // Background scheduler for a date without previous-day visits grants to 0 users
    const schedBlocked = grantInventoryPassiveBonusToAllActiveUsers(db, '2026-11-20');
    expect(schedBlocked.grantedCount).toBe(0);

    // Non-admin cannot change the setting
    await aliceAgent
      .patch(`/api/v1/admin/users/${aliceId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ passive_bonus_require_prev_day_visit: false })
      .expect(403);

    // Invalid payload type rejected with 400
    await adminAgent
      .patch(`/api/v1/admin/users/${aliceId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ passive_bonus_require_prev_day_visit: 'no' })
      .expect(400);

    // Admin can toggle the setting even for their own admin account without touching role
    const adminToggleRes = await adminAgent
      .patch(`/api/v1/admin/users/${adminId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ passive_bonus_require_prev_day_visit: false })
      .expect(200);
    expect(adminToggleRes.body.passive_bonus_require_prev_day_visit).toBe(false);

    // Admin disables previous-day visit requirement for Alice only (Bob keeps it enabled)
    const disableForAlice = await adminAgent
      .patch(`/api/v1/admin/users/${aliceId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ passive_bonus_require_prev_day_visit: false })
      .expect(200);
    expect(disableForAlice.body.passive_bonus_require_prev_day_visit).toBe(false);

    // Scheduler for 2026-11-20 now grants ONLY to Alice (Bob is still blocked)
    const schedOnlyAlice = grantInventoryPassiveBonusToAllActiveUsers(db, '2026-11-20');
    expect(schedOnlyAlice.grantedCount).toBe(1);

    // Today's manual claim succeeds for Alice without yesterday's visit, while Bob is still blocked
    const aliceClaimOk = await aliceAgent
      .post('/api/v1/shop/inventory/claim-passive-bonus')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);
    expect(aliceClaimOk.body.granted).toBe(true);
    expect(aliceClaimOk.body.amount).toBe(5);
    expect(aliceClaimOk.body.status.require_previous_day_visit).toBe(false);

    const bobClaimBlocked = await bobAgent
      .post('/api/v1/shop/inventory/claim-passive-bonus')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);
    expect(bobClaimBlocked.body.granted).toBe(false);
    expect(bobClaimBlocked.body.status.require_previous_day_visit).toBe(true);
    expect(bobClaimBlocked.body.status.visited_previous_day).toBe(false);

    // Once Bob has a recorded visit yesterday, Bob can claim today's bonus
    const yesterdayKey = getTodayDateKey(new Date(Date.now() - 86_400_000));
    db.prepare(
      `INSERT INTO user_daily_visits (user_id, date_key, first_seen_at, last_seen_at, hits_count)
       VALUES (?, ?, '2026-01-01 12:00:00', '2026-01-01 12:00:00', 1)`
    ).run(bobId, yesterdayKey);

    const bobClaimOk = await bobAgent
      .post('/api/v1/shop/inventory/claim-passive-bonus')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);
    expect(bobClaimOk.body.granted).toBe(true);
    expect(bobClaimOk.body.amount).toBe(5);
    expect(bobClaimOk.body.status.visited_previous_day).toBe(true);
  });

  it('поддерживает обмен предметами между игроками, блокировку зарезервированных предметов, проверку прав и запрет обмена в админке', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent: aliceAgent, userId: aliceId } = await setupUserAndAdmin(app);

    const bobAgent = request.agent(app);
    const bobReg = await bobAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'shop_bob', password: 'BobPassword123!' })
      .expect(201);
    await bobAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    const bobId = (bobReg.body.id ?? bobReg.body.user?.id) as number;

    // Add a second tradable item directly so Alice and Bob can do a real mutual swap
    db.prepare(
      `INSERT INTO shop_items (
         id, name, description, price, category, icon_key, stackable, max_per_user,
         effect_type, usable, is_active, sellable, sell_price, daily_passive_bonus, tradable, sort_order
       ) VALUES ('cinema_ticket', 'Билет в кино', '', 10, 'collectible', 'cinema_ticket', 1, 3, 'none', 0, 1, 1, 5, 1, 1, 20)`
    ).run();

    await adminAgent
      .post('/api/v1/admin/grant-coins')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ user_id: aliceId, amount: 50 })
      .expect(201);
    await adminAgent
      .post('/api/v1/admin/grant-coins')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ user_id: bobId, amount: 50 })
      .expect(201);

    // Alice buys 1 Pepega, Bob buys 1 cinema_ticket
    await aliceAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'pepega', quantity: 1 })
      .expect(201);
    await bobAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'cinema_ticket', quantity: 1 })
      .expect(201);

    // Alice lists trade partners and sees Bob with cinema_ticket
    const partnersRes = await aliceAgent.get('/api/v1/shop/trade-partners').expect(200);
    const bobPartner = partnersRes.body.find((p: { id: number }) => p.id === bobId);
    expect(bobPartner).toBeDefined();
    expect(bobPartner.tradable_items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ item_id: 'cinema_ticket', available_quantity: 1 }),
      ])
    );

    // Alice proposes swapping 1 Pepega for Bob's 1 cinema_ticket
    const tradeRes = await aliceAgent
      .post('/api/v1/shop/trades')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        recipient_user_id: bobId,
        offered_item_id: 'pepega',
        offered_quantity: 1,
        requested_item_id: 'cinema_ticket',
        requested_quantity: 1,
        note: 'Меняемся!',
      })
      .expect(201);
    const tradeId = tradeRes.body.id as number;
    expect(tradeRes.body.status).toBe('pending');

    // While pending, Alice's Pepega is locked and cannot be sold
    await aliceAgent
      .post('/api/v1/shop/inventory/pepega/sell')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ quantity: 1 })
      .expect(400);

    // Alice cannot accept her own outgoing trade; Bob cannot cancel Alice's trade
    await aliceAgent
      .post(`/api/v1/shop/trades/${tradeId}/accept`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(403);
    await bobAgent
      .post(`/api/v1/shop/trades/${tradeId}/cancel`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(403);

    // If admin temporarily disables tradable on pepega, Bob cannot accept
    await adminAgent
      .patch('/api/v1/admin/shop/items/pepega')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ tradable: false })
      .expect(200);

    await bobAgent
      .post(`/api/v1/shop/trades/${tradeId}/accept`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(400);

    // Admin re-enables tradable -> Bob accepts trade
    await adminAgent
      .patch('/api/v1/admin/shop/items/pepega')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ tradable: true })
      .expect(200);

    const accepted = await bobAgent
      .post(`/api/v1/shop/trades/${tradeId}/accept`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);
    expect(accepted.body.status).toBe('accepted');

    // Verify swapped inventories atomically
    const aliceInv = await aliceAgent.get('/api/v1/shop/inventory').expect(200);
    const bobInv = await bobAgent.get('/api/v1/shop/inventory').expect(200);
    expect(aliceInv.body).toHaveLength(1);
    expect(aliceInv.body[0]).toMatchObject({ item_id: 'cinema_ticket', quantity: 1 });
    expect(bobInv.body).toHaveLength(1);
    expect(bobInv.body[0]).toMatchObject({ item_id: 'pepega', quantity: 1 });

    // Second accept attempt rejected
    await bobAgent
      .post(`/api/v1/shop/trades/${tradeId}/accept`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(400);
  });

  it('администратор может создавать новые предметы и редактировать описание, название и иконку любого предмета', async () => {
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

    // Non-admin cannot create items
    await userAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Хакерский артефакт', price: 1 })
      .expect(403);

    // Unsafe image URLs are rejected
    await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Опасная ссылка', price: 5, icon_url: 'javascript:alert(1)' })
      .expect(400);

    await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Data URL', price: 5, icon_url: 'data:text/html,<script>alert(1)</script>' })
      .expect(400);

    // Admin creates a new item with auto-generated ID from Russian name
    const createRes = await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Золотой билет',
        description: 'Особый коллекционный предмет клуба.',
        category: 'cosmetic',
        icon_url: '/assets/aistudio/ticket.png',
        price: 15,
        sell_price: 8,
        daily_passive_bonus: 2,
        max_per_user: 2,
        is_active: true,
        sellable: true,
        tradable: true,
      })
      .expect(201);

    expect(createRes.body).toMatchObject({
      id: 'zolotoy_bilet',
      name: 'Золотой билет',
      description: 'Особый коллекционный предмет клуба.',
      category: 'cosmetic',
      icon_url: '/assets/aistudio/ticket.png',
      price: 15,
      sell_price: 8,
      daily_passive_bonus: 2,
      max_per_user: 2,
      is_active: true,
      sellable: true,
      tradable: true,
      admin_customized: true,
    });

    // Explicit duplicate ID returns 409
    await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ id: 'zolotoy_bilet', name: 'Дубликат', price: 10 })
      .expect(409);

    // Admin edits description & metadata of built-in item «Пепега»
    const editPepega = await adminAgent
      .patch('/api/v1/admin/shop/items/pepega')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        description: 'Легендарный талисман киноклуба.',
      })
      .expect(200);
    expect(editPepega.body).toMatchObject({
      id: 'pepega',
      name: 'Пепега',
      description: 'Легендарный талисман киноклуба.',
      admin_customized: true,
    });

    // Re-running migrations/sync preserves edited description of built-in item and custom item
    runMigrations(db);

    const shopList = await userAgent.get('/api/v1/shop/items').expect(200);
    const pepega = shopList.body.find((i: { id: string }) => i.id === 'pepega');
    const ticket = shopList.body.find((i: { id: string }) => i.id === 'zolotoy_bilet');
    expect(pepega?.description).toBe('Легендарный талисман киноклуба.');
    expect(ticket).toMatchObject({
      id: 'zolotoy_bilet',
      name: 'Золотой билет',
      description: 'Особый коллекционный предмет клуба.',
      price: 15,
      daily_passive_bonus: 2,
    });

    // User can buy the newly created item
    const buyCreated = await userAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'zolotoy_bilet', quantity: 1 })
      .expect(201);
    expect(buyCreated.body.spent_coins).toBe(15);
    expect(buyCreated.body.inventory_item.item_id).toBe('zolotoy_bilet');
  });

  it('поддерживает выбор раскрасок Пепеги и кэширует внешние картинки на сервере с защитой от SSRF и небезопасных файлов', async () => {
    db = createDatabase(':memory:');

    // Minimal valid 1x1 PNG binary payload
    const SAMPLE_PNG = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );
    const fetchedUrls: string[] = [];

    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
      shopImageFetcher: async (url) => {
        fetchedUrls.push(url);
        if (url.includes('svg')) {
          return {
            data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
            contentType: 'image/svg+xml',
          };
        }
        return { data: SAMPLE_PNG, contentType: 'image/png' };
      },
    });
    const { adminAgent, userAgent } = await setupUserAndAdmin(app);

    // 1. Selecting a Pepega recolor preset (pepega_gold) saves icon_key and survives sync
    const goldItem = await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Золотая Пепега',
        icon_key: 'pepega_gold',
        price: 50,
      })
      .expect(201);
    expect(goldItem.body.icon_key).toBe('pepega_gold');
    expect(goldItem.body.icon_url).toBeNull();

    // Admin switches built-in pepega to pepega_frost -> survives runMigrations
    await adminAgent
      .patch('/api/v1/admin/shop/items/pepega')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ icon_key: 'pepega_frost' })
      .expect(200);
    runMigrations(db);
    const itemsAfterSync = await userAgent.get('/api/v1/shop/items').expect(200);
    expect(itemsAfterSync.body.find((i: { id: string }) => i.id === 'pepega')?.icon_key).toBe(
      'pepega_frost'
    );

    // 2. SSRF protection blocks loopback, private, and cloud metadata addresses before fetching
    const blockedUrls = [
      'http://127.0.0.1/secret.png',
      'http://localhost:3000/secret.png',
      'http://169.254.169.254/latest/meta-data/',
      'http://192.168.1.10/icon.png',
      'http://[::1]/icon.png',
    ];
    for (const badUrl of blockedUrls) {
      await adminAgent
        .post('/api/v1/admin/shop/items')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ name: 'Плохая ссылка', price: 10, icon_url: badUrl })
        .expect(400);
    }
    expect(fetchedUrls).toHaveLength(0);

    // 3. Non-raster SVG payload is rejected by magic-byte verification
    await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'SVG предмет',
        price: 10,
        icon_url: 'https://cdn.example.com/vector.svg',
      })
      .expect(400);

    // 4. Valid external PNG URL is cached on the server and rewritten to /api/v1/shop/images/<hash>
    const cachedItemRes = await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Кэшированный предмет',
        price: 20,
        icon_url: 'https://cdn.example.com/custom-pepega.png',
      })
      .expect(201);

    const cachedPath = cachedItemRes.body.icon_url as string;
    expect(cachedPath).toMatch(/^\/api\/v1\/shop\/images\/[a-f0-9]{32}$/);

    // Reusing the same external URL hits SQLite cache without calling fetcher again
    const fetchCountBeforeReuse = fetchedUrls.length;
    await adminAgent
      .patch(`/api/v1/admin/shop/items/${goldItem.body.id}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ icon_url: 'https://cdn.example.com/custom-pepega.png' })
      .expect(200);
    expect(fetchedUrls.length).toBe(fetchCountBeforeReuse);

    // Unauthenticated request to cached image is blocked
    await request(app).get(cachedPath).expect(401);

    // Authenticated user receives the auto-optimized WebP directly from our server with strict headers
    const imgRes = await userAgent.get(cachedPath).expect(200);
    expect(imgRes.headers['content-type']).toMatch(/^image\/webp/);
    expect(imgRes.headers['x-content-type-options']).toBe('nosniff');
    expect(imgRes.headers['content-security-policy']).toContain("default-src 'none'");
    const bodyBuf = imgRes.body as Buffer;
    expect(bodyBuf.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(bodyBuf.subarray(8, 12).toString('ascii')).toBe('WEBP');
  });

  it('поддерживает общий лимит количества товара в магазине без ограничений на игрока и оставляет карточку «Распродано» после выкупа', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent: aliceAgent, userId: aliceId } = await setupUserAndAdmin(app);

    const bobAgent = request.agent(app);
    const bobReg = await bobAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'stock_bob', password: 'BobPassword123!' })
      .expect(201);
    await bobAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    const bobId = (bobReg.body.id ?? bobReg.body.user?.id) as number;

    const charlieAgent = request.agent(app);
    const charlieReg = await charlieAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'stock_charlie', password: 'CharliePassword123!' })
      .expect(201);
    await charlieAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    const charlieId = (charlieReg.body.id ?? charlieReg.body.user?.id) as number;

    for (const uid of [aliceId, bobId, charlieId]) {
      await adminAgent
        .post('/api/v1/admin/grant-coins')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ user_id: uid, amount: 100 })
        .expect(201);
    }

    // Invalid stock_remaining rejected
    await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Неверный лимит', price: 10, stock_remaining: -1 })
      .expect(400);

    // Create item with unlimited max_per_user (null) and global shop stock of 3
    const createdRes = await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Лимитированная Пепега',
        price: 10,
        max_per_user: null,
        stock_remaining: 3,
      })
      .expect(201);

    const itemId = createdRes.body.id as string;
    expect(createdRes.body).toMatchObject({
      id: itemId,
      max_per_user: null,
      stock_remaining: 3,
      is_active: true,
    });

    // Alice buys 2 units at once -> 1 left in shop
    const aliceBuy = await aliceAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: itemId, quantity: 2 })
      .expect(201);
    expect(aliceBuy.body.item).toMatchObject({
      id: itemId,
      owned_quantity: 2,
      max_per_user: null,
      max_reached: false,
      stock_remaining: 1,
      stock_sold_out: false,
      can_purchase: true,
    });

    // Bob cannot buy 2 units when only 1 remains
    await bobAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: itemId, quantity: 2 })
      .expect(400);

    // Bob buys the final 1 unit -> stock_remaining hits 0
    const bobBuy = await bobAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: itemId, quantity: 1 })
      .expect(201);
    expect(bobBuy.body.item).toMatchObject({
      id: itemId,
      stock_remaining: 0,
      stock_sold_out: true,
      max_reached: false,
      can_purchase: false,
    });

    // Item remains visible in shop catalog for all users, marked sold out
    const charlieCatalog = await charlieAgent.get('/api/v1/shop/items').expect(200);
    const charlieItem = charlieCatalog.body.find((i: { id: string }) => i.id === itemId);
    expect(charlieItem).toMatchObject({
      id: itemId,
      is_active: true,
      owned_quantity: 0,
      max_per_user: null,
      max_reached: false,
      stock_remaining: 0,
      stock_sold_out: true,
      can_purchase: false,
    });

    // Further purchases blocked for everyone
    await charlieAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: itemId, quantity: 1 })
      .expect(400);

    // State survives migrations/sync
    runMigrations(db);
    const adminListAfter = await adminAgent.get('/api/v1/admin/shop/items').expect(200);
    expect(adminListAfter.body.find((i: { id: string }) => i.id === itemId)).toMatchObject({
      stock_remaining: 0,
      is_active: true,
    });

    // Admin can configure stock_remaining on built-in pepega without max_per_user and then clear it
    await adminAgent
      .patch('/api/v1/admin/shop/items/pepega')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ max_per_user: null, stock_remaining: 5 })
      .expect(200);
    runMigrations(db);
    const pepegaCheck = await charlieAgent.get('/api/v1/shop/items').expect(200);
    expect(pepegaCheck.body.find((i: { id: string }) => i.id === 'pepega')).toMatchObject({
      max_per_user: null,
      stock_remaining: 5,
      stock_sold_out: false,
    });
  });

  it('поддерживает крафт коллекционных предметов: создание рецептов админом, валидацию, блокировку обменом и атомарное объединение', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent: aliceAgent, userId: aliceId } = await setupUserAndAdmin(app);

    const bobAgent = request.agent(app);
    const bobReg = await bobAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'craft_bob', password: 'BobPassword123!' })
      .expect(201);
    await bobAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    const bobId = (bobReg.body.id ?? bobReg.body.user?.id) as number;

    await adminAgent
      .post('/api/v1/admin/grant-coins')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ user_id: aliceId, amount: 200 })
      .expect(201);

    // Create 3 collectible items: 2 materials in shop + 1 craft-exclusive result hidden from shop
    const gemA = await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Осколок Зари',
        category: 'collectible',
        price: 10,
        is_active: true,
        tradable: true,
      })
      .expect(201);

    const gemB = await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Осколок Заката',
        category: 'collectible',
        price: 10,
        is_active: true,
        tradable: true,
      })
      .expect(201);

    const relicResult = await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Амулет Затмения',
        description: 'Редкий артефакт, созданный объединением трёх осколков.',
        category: 'collectible',
        price: 0,
        max_per_user: 1,
        is_active: false,
        tradable: true,
      })
      .expect(201);

    // Non-admin cannot create recipes
    await aliceAgent
      .post('/api/v1/admin/shop/craft-recipes')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        result_item_id: relicResult.body.id,
        ingredients: [
          { item_id: gemA.body.id, quantity: 1 },
          { item_id: gemB.body.id, quantity: 1 },
        ],
      })
      .expect(403);

    // Non-collectible ingredient (pepega) is rejected
    await adminAgent
      .post('/api/v1/admin/shop/craft-recipes')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        result_item_id: relicResult.body.id,
        ingredients: [
          { item_id: 'pepega', quantity: 1 },
          { item_id: gemA.body.id, quantity: 1 },
        ],
      })
      .expect(400);

    // Admin creates 3-slot recipe: 2x gemA + 1x gemB -> relicResult
    const recipeRes = await adminAgent
      .post('/api/v1/admin/shop/craft-recipes')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        result_item_id: relicResult.body.id,
        result_quantity: 1,
        ingredients: [
          { item_id: gemA.body.id, quantity: 2 },
          { item_id: gemB.body.id, quantity: 1 },
        ],
      })
      .expect(201);

    const recipeId = recipeRes.body.id as number;
    expect(recipeRes.body).toMatchObject({
      result_item_id: relicResult.body.id,
      total_slots: 3,
      is_active: true,
    });

    // Duplicate ingredient multiset returns 409
    await adminAgent
      .post('/api/v1/admin/shop/craft-recipes')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        result_item_id: relicResult.body.id,
        ingredients: [
          { item_id: gemB.body.id, quantity: 1 },
          { item_id: gemA.body.id, quantity: 2 },
        ],
      })
      .expect(409);

    // User sees active recipe (including hidden craft-only result item)
    const userRecipes = await aliceAgent.get('/api/v1/shop/craft-recipes').expect(200);
    expect(userRecipes.body).toHaveLength(1);
    expect(userRecipes.body[0].result_item.description).toBe(
      'Редкий артефакт, созданный объединением трёх осколков.'
    );

    // Alice buys materials: 2x gemA and 1x gemB
    await aliceAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: gemA.body.id, quantity: 2 })
      .expect(201);
    await aliceAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: gemB.body.id, quantity: 1 })
      .expect(201);

    // Alice locks 1x gemA in a pending outgoing trade -> crafting must fail
    const tradeRes = await aliceAgent
      .post('/api/v1/shop/trades')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        recipient_user_id: bobId,
        offered_item_id: gemA.body.id,
        offered_quantity: 1,
        requested_coins: 1,
      })
      .expect(201);

    await aliceAgent
      .post('/api/v1/shop/craft')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ recipe_id: recipeId })
      .expect(409);

    // Cancel trade -> materials unlocked -> craft succeeds atomically!
    await aliceAgent
      .post(`/api/v1/shop/trades/${tradeRes.body.id}/cancel`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
      .expect(200);

    const craftRes = await aliceAgent
      .post('/api/v1/shop/craft')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ recipe_id: recipeId })
      .expect(200);

    expect(craftRes.body).toMatchObject({
      recipe_id: recipeId,
      crafted_quantity: 1,
      new_owned_quantity: 1,
      crafted_item: {
        id: relicResult.body.id,
        name: 'Амулет Затмения',
        description: 'Редкий артефакт, созданный объединением трёх осколков.',
      },
    });

    // Inventory now contains only the crafted relic
    const aliceInv = await aliceAgent.get('/api/v1/shop/inventory').expect(200);
    expect(aliceInv.body).toHaveLength(1);
    expect(aliceInv.body[0]).toMatchObject({
      item_id: relicResult.body.id,
      quantity: 1,
    });

    // Even if Alice buys materials again, max_per_user = 1 prevents crafting a 2nd relic
    await aliceAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: gemA.body.id, quantity: 2 })
      .expect(201);
    await aliceAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: gemB.body.id, quantity: 1 })
      .expect(201);

    await aliceAgent
      .post('/api/v1/shop/craft')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ recipe_id: recipeId })
      .expect(409);

    // Admin can deactivate and delete the recipe
    await adminAgent
      .patch(`/api/v1/admin/shop/craft-recipes/${recipeId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ is_active: false })
      .expect(200);
    const hiddenCheck = await aliceAgent.get('/api/v1/shop/craft-recipes').expect(200);
    expect(hiddenCheck.body).toHaveLength(0);

    await adminAgent
      .delete(`/api/v1/admin/shop/craft-recipes/${recipeId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(200);
    const adminRecipesAfterDelete = await adminAgent
      .get('/api/v1/admin/shop/craft-recipes')
      .expect(200);
    expect(adminRecipesAfterDelete.body).toHaveLength(0);
  });

  it('сохраняет картины на стене Берлоги при обмене и крафте с тем же item_id (#24)', async () => {
    db = createDatabase(':memory:');
    runMigrations(db);
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent: aliceAgent, userId: aliceId } = await setupUserAndAdmin(app);
    const bobAgent = request.agent(app);
    const bobReg = await bobAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'den_trade_bob', password: 'BobPassword123!' })
      .expect(201);
    await bobAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    const bobId = (bobReg.body.id ?? bobReg.body.user?.id) as number;

    await adminAgent
      .post('/api/v1/admin/grant-coins')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ user_id: aliceId, amount: 500 })
      .expect(201);
    await adminAgent
      .post('/api/v1/admin/grant-coins')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ user_id: bobId, amount: 500 })
      .expect(201);

    await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        id: 'wall_frame_same_item',
        name: 'Рамка-перевёртыш',
        category: 'collectible',
        price: 10,
        tradable: true,
        wall_mountable: true,
      })
      .expect(201);

    // Alice buys 2 copies, Bob buys 1 copy
    await aliceAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'wall_frame_same_item', quantity: 2 })
      .expect(201);
    await bobAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'wall_frame_same_item', quantity: 1 })
      .expect(201);

    // Alice hangs 1 copy with custom coordinates and frame
    const hung = await aliceAgent
      .post('/api/v1/den/wall')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        item_id: 'wall_frame_same_item',
        x_percent: 33.5,
        y_percent: 42.25,
        width_percent: 29,
        frame_style: 'wood',
      })
      .expect(201);
    const placementId = hung.body.placements[0].id as number;

    // Trade: Alice gives 2 copies of wall_frame_same_item, Bob gives 1 copy of wall_frame_same_item back
    const tradeRes = await aliceAgent
      .post('/api/v1/shop/trades')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        recipient_user_id: bobId,
        offered_item_id: 'wall_frame_same_item',
        offered_quantity: 2,
        requested_item_id: 'wall_frame_same_item',
        requested_quantity: 1,
      })
      .expect(201);

    await bobAgent
      .post(`/api/v1/shop/trades/${tradeRes.body.id}/accept`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(200);

    // Alice still owns 1 copy -> her mounted painting must remain intact with same id/frame/coords!
    const denAfterTrade = await aliceAgent.get('/api/v1/den').expect(200);
    expect(denAfterTrade.body.placements).toHaveLength(1);
    expect(denAfterTrade.body.placements[0]).toMatchObject({
      id: placementId,
      item_id: 'wall_frame_same_item',
      x_percent: 33.5,
      y_percent: 42.25,
      width_percent: 29,
      frame_style: 'wood',
    });

    // Now test self-referential craft: 2 copies -> 1 copy of the same wall_frame_same_item
    await aliceAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'wall_frame_same_item', quantity: 1 })
      .expect(201);

    const recipeRes = await adminAgent
      .post('/api/v1/admin/shop/craft-recipes')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        result_item_id: 'wall_frame_same_item',
        result_quantity: 1,
        ingredients: [{ item_id: 'wall_frame_same_item', quantity: 2 }],
      })
      .expect(201);

    await aliceAgent
      .post('/api/v1/shop/craft')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ recipe_id: recipeRes.body.id })
      .expect(200);

    // Alice still owns 1 copy after crafting 2 -> 1, so her painting must STILL remain intact
    const denAfterCraft = await aliceAgent.get('/api/v1/den').expect(200);
    expect(denAfterCraft.body.placements).toHaveLength(1);
    expect(denAfterCraft.body.placements[0]).toMatchObject({
      id: placementId,
      frame_style: 'wood',
      x_percent: 33.5,
      y_percent: 42.25,
    });
  });

  it('учитывает lockedOutgoingCoins в списке товаров магазина (#27) и защищает рецепты при смене категории (#28)', async () => {
    db = createDatabase(':memory:');
    runMigrations(db);
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, userAgent: aliceAgent, userId: aliceId } = await setupUserAndAdmin(app);
    const bobAgent = request.agent(app);
    const bobReg = await bobAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'lock_bob', password: 'BobPassword123!' })
      .expect(201);
    await bobAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    const bobId = (bobReg.body.id ?? bobReg.body.user?.id) as number;

    await adminAgent
      .post('/api/v1/admin/grant-coins')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ user_id: aliceId, amount: 25 })
      .expect(201);
    await adminAgent
      .post('/api/v1/admin/grant-coins')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ user_id: bobId, amount: 20 })
      .expect(201);
    await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        id: 'trade_target_token',
        name: 'Жетон обмена',
        category: 'collectible',
        price: 5,
        tradable: true,
      })
      .expect(201);
    await bobAgent
      .post('/api/v1/shop/purchase')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ item_id: 'trade_target_token', quantity: 1 })
      .expect(201);

    // Read Alice's actual balance (welcome bonus + grant) and lock all but 5 coins
    const aliceBalanceRow = db
      .prepare('SELECT coins_balance FROM users WHERE id = ?')
      .get(aliceId) as { coins_balance: number };
    const coinsToLock = aliceBalanceRow.coins_balance - 5;

    await aliceAgent
      .post('/api/v1/shop/trades')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        recipient_user_id: bobId,
        offered_coins: coinsToLock,
        requested_item_id: 'trade_target_token',
        requested_quantity: 1,
      })
      .expect(201);

    // Pepega costs 10 coins -> with only 5 free coins, can_purchase must be false
    const itemsRes = await aliceAgent.get('/api/v1/shop/items').expect(200);
    const pepega = (itemsRes.body as Array<{ id: string; can_purchase: boolean }>).find(
      (i) => i.id === 'pepega'
    );
    expect(pepega?.can_purchase).toBe(false);

    // #28: create collectible used in active craft recipe -> changing category must be blocked with 409
    await adminAgent
      .post('/api/v1/admin/shop/items')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        id: 'craft_ing_guard',
        name: 'Кристалл для крафта',
        category: 'collectible',
        price: 5,
      })
      .expect(201);
    await adminAgent
      .post('/api/v1/admin/shop/craft-recipes')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        result_item_id: 'pepega',
        result_quantity: 1,
        ingredients: [{ item_id: 'craft_ing_guard', quantity: 2 }],
      })
      .expect(201);

    await adminAgent
      .patch('/api/v1/admin/shop/items/craft_ing_guard')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ category: 'boost' })
      .expect(409);
  });
});

