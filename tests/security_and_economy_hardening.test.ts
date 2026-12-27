import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, type AppDatabase } from '../server/db/database.ts';
import {
  addAuctionLot,
  addCoinsToAuctionLot,
  createAuction,
  spinAuction,
  startAuction,
} from '../server/services/auctionService.ts';
import { detectAudioContentType } from '../server/services/audioOptimizationService.ts';
import {
  createSession,
  getUserBySessionToken,
  purgeExpiredSessions,
  syncEnvAdmin,
} from '../server/services/authService.ts';
import {
  resetMiniGameRateLimitsForDb,
  startMiniGameSession,
  submitMiniGameRun,
} from '../server/services/minigameService.ts';
import { MAX_DAILY_NEWS_LIKE_REWARD_COINS } from '../server/services/newsService.ts';
import { isPrivateOrReservedIp } from '../server/services/shopImageCacheService.ts';
import {
  acceptItemTrade,
  claimInventoryPassiveBonus,
  createItemTrade,
  createShopItemForAdmin,
  getInventoryPassiveBonusStatus,
  grantShopItemForAdmin,
  listInventoryUsers,
  purchaseShopItem,
  sellInventoryItem,
  updateShopItemForAdmin,
} from '../server/services/shopService.ts';
import {
  placeCatalogBet,
  refundCatalogItemBets,
  updateCatalogItem,
} from '../server/services/titleCatalogService.ts';
import { MAX_DAILY_WATCHED_REWARDED_TITLES } from '../server/services/watchedRewardService.ts';
import { updateWatchRecommendation } from '../server/services/watchRecommendationsService.ts';
import type { IgdbClient } from '../server/integrations/igdbClient.ts';
import type { TmdbClient } from '../server/integrations/tmdbClient.ts';

function createStubTmdbClient(): TmdbClient {
  return {
    isConfigured: () => false,
    searchMulti: async () => [],
    fetchTitleDetails: async () => {
      throw new Error('TMDB stub');
    },
  } as unknown as TmdbClient;
}

function createStubIgdbClient(): IgdbClient {
  return {
    isConfigured: () => false,
    searchGames: async () => [],
    fetchGameDetails: async () => {
      throw new Error('IGDB stub');
    },
  } as unknown as IgdbClient;
}

async function setupAdminAndUsers(app: ReturnType<typeof createApiApp>) {
  const adminAgent = request.agent(app);
  const setupRes = await adminAgent
    .post('/api/v1/auth/setup-admin')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: 'sec_admin', password: 'Password123!' });
  expect(setupRes.status).toBe(201);

  const aliceAgent = request.agent(app);
  const aliceRes = await aliceAgent
    .post('/api/v1/auth/register')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: 'sec_alice', password: 'Password123!' });
  await aliceAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
  expect(aliceRes.status).toBe(201);

  const bobAgent = request.agent(app);
  const bobRes = await bobAgent
    .post('/api/v1/auth/register')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ username: 'sec_bob', password: 'Password123!' });
  await bobAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
  expect(bobRes.status).toBe(201);

  return {
    adminAgent,
    aliceAgent,
    bobAgent,
    admin: setupRes.body,
    alice: aliceRes.body,
    bob: bobRes.body,
  };
}

let tmdbSeq = 900000;
function insertVerifiedTitle(db: AppDatabase, name: string): number {
  tmdbSeq += 1;
  return Number(
    db
      .prepare(
        `INSERT INTO titles (tmdb_id, media_type, name, genres, raw_payload)
         VALUES (?, 'movie', ?, '[]', '{}')`
      )
      .run(tmdbSeq, name).lastInsertRowid
  );
}

describe('Усиление безопасности, экономики и античита', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
  });

  it('блокирует фарм е-баллов на произвольных названиях в «Просмотрено», ограничивает 50 наград в день и очищает коллекции при смене статуса', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { aliceAgent, alice } = await setupAdminAndUsers(app);
    const initialCoins = alice.coins_balance as number;

    // 1. Arbitrary manual title (no external ID, not in catalog_items) -> saves cleanly but earns NO coins
    const manualRes = await aliceAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Выдуманный фильм для фарма 123',
        category: 'movie',
        watch_status: 'plan_to_watch',
        watched_date: '2026-06-01',
      });
    expect(manualRes.status).toBe(201);
    expect(manualRes.body.reward).toBeNull();

    // 2. Verified titles earn coins up to MAX_DAILY_WATCHED_REWARDED_TITLES (50/day), then stop
    let firstWatchedEntryId = 0;
    for (let i = 1; i <= MAX_DAILY_WATCHED_REWARDED_TITLES + 2; i += 1) {
      const titleId = insertVerifiedTitle(db, `Проверенный фильм #${i}`);
      const res = await aliceAgent
        .post('/api/v1/watched')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title_id: titleId,
          category: 'movie',
          watch_status: i === 1 ? 'watched' : 'plan_to_watch',
          watched_date: '2026-06-01',
          ...(i === 1
            ? {
                rating: 5,
                notes: 'Очень подробный отзыв на проверенный фильм для коллекции и награды.',
              }
            : {}),
        });
      expect(res.status).toBe(201);
      if (i === 1) firstWatchedEntryId = res.body.id;

      if (i <= MAX_DAILY_WATCHED_REWARDED_TITLES) {
        expect(res.body.reward).not.toBeNull();
        expect(res.body.reward.coins_awarded).toBeGreaterThanOrEqual(1);
      } else {
        expect(res.body.reward).toBeNull();
      }
    }

    const meAfter = await aliceAgent.get('/api/v1/me');
    expect(meAfter.body.coins_balance).toBe(initialCoins + MAX_DAILY_WATCHED_REWARDED_TITLES);

    // 3. Put firstWatchedEntryId into a collection, then move it out of 'watched' -> removed from collection
    const colRes = await aliceAgent
      .post('/api/v1/watched/collections')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Моя подборка',
        domain: 'video',
        entry_ids: [firstWatchedEntryId],
      });
    expect(colRes.status).toBe(201);
    const colId = colRes.body.id as number;

    const beforeMoveCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM watched_collection_items WHERE collection_id = ?')
      .get(colId) as { cnt: number };
    expect(beforeMoveCount.cnt).toBe(1);

    const moveRes = await aliceAgent
      .post('/api/v1/watched')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        title_id: (
          db
            .prepare('SELECT title_id FROM watched_entries WHERE id = ?')
            .get(firstWatchedEntryId) as { title_id: number }
        ).title_id,
        category: 'movie',
        watch_status: 'plan_to_watch',
        watched_date: '2026-06-02',
      });
    expect(moveRes.status).toBe(201);

    const afterMoveCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM watched_collection_items WHERE collection_id = ?')
      .get(colId) as { cnt: number };
    expect(afterMoveCount.cnt).toBe(0);
  });

  it('предотвращает круговой фарм пассивного дохода через обмены в один UTC-день', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { alice, bob } = await setupAdminAndUsers(app);

    const passiveItem = createShopItemForAdmin(db, {
      id: 'passive_orb_test',
      name: 'Сфера дохода',
      category: 'boost',
      price: 100,
      sell_price: 50,
      daily_passive_bonus: 15,
      tradable: true,
      is_active: true,
    });

    db.prepare('UPDATE users SET passive_bonus_require_prev_day_visit = 0 WHERE id IN (?, ?)').run(
      alice.id,
      bob.id
    );
    grantShopItemForAdmin(db, passiveItem.id, { user_id: alice.id, quantity: 1 });

    // Alice claims passive bonus today
    const aliceClaim = claimInventoryPassiveBonus(db, alice.id);
    expect(aliceClaim.granted).toBe(true);
    expect(aliceClaim.amount).toBe(15);

    // Alice trades the item to Bob on the same day
    const trade = createItemTrade(db, alice.id, {
      recipient_user_id: bob.id,
      offered_item_id: passiveItem.id,
      offered_quantity: 1,
    });
    acceptItemTrade(db, bob.id, trade.id);

    // Bob should see 0 eligible passive bonus today because that item was already claimed today
    const bobStatus = getInventoryPassiveBonusStatus(db, bob.id);
    expect(bobStatus.total_daily_bonus).toBe(0);
    expect(bobStatus.can_claim_today).toBe(false);
    const bobClaim = claimInventoryPassiveBonus(db, bob.id);
    expect(bobClaim.granted).toBe(false);
    expect(bobClaim.amount).toBe(0);
  });

  it('снимает блокировку пассивного дохода при обратной передаче или расходовании предмета, сохраняя доход со своей копии', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { alice, bob } = await setupAdminAndUsers(app);

    const pepegaItem = createShopItemForAdmin(db, {
      id: 'pepega_passive_test',
      name: 'Пепега',
      category: 'collectible',
      price: 100,
      sell_price: 50,
      daily_passive_bonus: 20,
      tradable: true,
      is_active: true,
    });

    db.prepare('UPDATE users SET passive_bonus_require_prev_day_visit = 0 WHERE id IN (?, ?)').run(
      alice.id,
      bob.id
    );
    grantShopItemForAdmin(db, pepegaItem.id, { user_id: alice.id, quantity: 1 });
    grantShopItemForAdmin(db, pepegaItem.id, { user_id: bob.id, quantity: 1 });

    // Alice sends 1 Pepega to Bob -> Bob holds 2 (1 locked, 1 own eligible)
    const sendTrade = createItemTrade(db, alice.id, {
      recipient_user_id: bob.id,
      offered_item_id: pepegaItem.id,
      offered_quantity: 1,
    });
    acceptItemTrade(db, bob.id, sendTrade.id);

    expect(getInventoryPassiveBonusStatus(db, bob.id).total_daily_bonus).toBe(20);
    expect(
      listInventoryUsers(db).find((u) => u.id === bob.id)?.total_daily_bonus
    ).toBe(20);

    // Bob returns 1 Pepega to Alice -> Bob's lock is released, leaving his own copy eligible
    const returnTrade = createItemTrade(db, bob.id, {
      recipient_user_id: alice.id,
      offered_item_id: pepegaItem.id,
      offered_quantity: 1,
    });
    acceptItemTrade(db, alice.id, returnTrade.id);

    const bobAfterReturn = getInventoryPassiveBonusStatus(db, bob.id);
    expect(bobAfterReturn.total_daily_bonus).toBe(20);
    expect(bobAfterReturn.can_claim_today).toBe(true);
    expect(
      listInventoryUsers(db).find((u) => u.id === bob.id)?.total_daily_bonus
    ).toBe(20);
    expect(
      listInventoryUsers(db).find((u) => u.id === alice.id)?.total_daily_bonus
    ).toBe(0);

    // Sending it back to Bob again keeps only Bob's own copy eligible (repeat copy stays locked)
    const repeatTrade = createItemTrade(db, alice.id, {
      recipient_user_id: bob.id,
      offered_item_id: pepegaItem.id,
      offered_quantity: 1,
    });
    acceptItemTrade(db, bob.id, repeatTrade.id);

    const bobAfterRepeat = getInventoryPassiveBonusStatus(db, bob.id);
    expect(bobAfterRepeat.total_daily_bonus).toBe(20);
    const bobClaim = claimInventoryPassiveBonus(db, bob.id);
    expect(bobClaim.granted).toBe(true);
    expect(bobClaim.amount).toBe(20);
  });

  it('резервирует монеты в активных исходящих обменах (эскроу) и запрещает sell_price > price в магазине', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { admin, alice, bob } = await setupAdminAndUsers(app);

    // Admin cannot create or update an item with sell_price > price
    expect(() =>
      createShopItemForAdmin(db!, {
        id: 'bad_price_item',
        name: 'Читерский предмет',
        category: 'cosmetic',
        price: 10,
        sell_price: 25,
      })
    ).toThrow(/Цена продажи не может превышать/);

    const validItem = createShopItemForAdmin(db, {
      id: 'escrow_test_item',
      name: 'Честный предмет',
      category: 'cosmetic',
      price: 15,
      sell_price: 10,
      tradable: true,
      is_active: true,
    });
    expect(() =>
      updateShopItemForAdmin(db!, validItem.id, { price: 15, sell_price: 20 })
    ).toThrow(/Цена продажи не может превышать/);

    // Give Alice 20 coins and Bob 1 item
    db.prepare('UPDATE users SET coins_balance = 20 WHERE id = ?').run(alice.id);
    grantShopItemForAdmin(db, validItem.id, { user_id: bob.id, quantity: 1 });

    // Alice offers 15 coins in an outgoing trade to Bob -> only 5 coins available
    createItemTrade(db, alice.id, {
      recipient_user_id: bob.id,
      offered_coins: 15,
      requested_item_id: validItem.id,
      requested_quantity: 1,
    });

    // Attempting to buy a 15-coin shop item must fail because 15 coins are locked in the pending trade
    expect(() => purchaseShopItem(db!, alice.id, validItem.id, 1)).toThrow(/обмен/i);

    // Attempting to bet 10 coins in catalog must also fail (only 5 free coins)
    const titleId = insertVerifiedTitle(db, 'Фильм для эскроу');
    const catalogId = Number(
      db
        .prepare(
          `INSERT INTO catalog_items (title_id, category, coins_total, status, added_by_user_id)
           VALUES (?, 'movie', 0, 'active', ?)`
        )
        .run(titleId, alice.id).lastInsertRowid
    );
    expect(() => placeCatalogBet(db!, alice.id, catalogId, 10)).toThrow(/обмен/i);

    // Attempting to bet 10 coins in an auction lot must also fail
    const auction = createAuction(db, admin.id, 'Аукцион эскроу', ['movie']);
    const withLot = addAuctionLot(db, auction.id, catalogId);
    const lotId = withLot.lots![0].id;
    expect(() => addCoinsToAuctionLot(db!, auction.id, lotId, alice.id, 10)).toThrow(/обмен/i);
  });

  it('не дедлочит spinAuction от внешней ставки, блокирует пересечение активных аукционов и честно возвращает staked_amount с пропорциональным лимитом', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { admin, alice, bob } = await setupAdminAndUsers(app);
    db.prepare('UPDATE users SET coins_balance = 500 WHERE id IN (?, ?)').run(alice.id, bob.id);

    const t1 = insertVerifiedTitle(db, 'Лот 1');
    const t2 = insertVerifiedTitle(db, 'Лот 2');
    const t3 = insertVerifiedTitle(db, 'Внешний лот 3');

    const insertCat = db.prepare(
      `INSERT INTO catalog_items (title_id, category, coins_total, status, added_by_user_id)
       VALUES (?, 'movie', 0, 'active', ?)`
    );
    const c1 = Number(insertCat.run(t1, alice.id).lastInsertRowid);
    const c2 = Number(insertCat.run(t2, alice.id).lastInsertRowid);
    const c3 = Number(insertCat.run(t3, alice.id).lastInsertRowid);

    const auc1 = createAuction(db, admin.id, 'Аукцион 1', ['movie']);
    addAuctionLot(db, auc1.id, c1);
    addAuctionLot(db, auc1.id, c2);
    startAuction(db, auc1.id);

    // Archiving a lot in an active auction is blocked
    expect(() => updateCatalogItem(db!, c1, { status: 'archived' })).toThrow(/запущенном аукционе/i);

    // Starting a second active auction with overlapping lot c1 is blocked (409)
    const auc2 = createAuction(db, admin.id, 'Аукцион 2', ['movie']);
    addAuctionLot(db, auc2.id, c1);
    addAuctionLot(db, auc2.id, c3);
    expect(() => startAuction(db!, auc2.id)).toThrow(/уже участвует в активном аукционе/i);

    // An external 1-coin catalog bet on c3 while auc1 is active must NOT deadlock spinAuction(auc1)
    placeCatalogBet(db, bob.id, c3, 1);
    const spinResult = spinAuction(db, auc1.id, admin.id);
    const winnerCatalogId = spinResult.result_payload.winner!.catalog_item_id;
    expect([c1, c2]).toContain(winnerCatalogId);

    // Refunding the winning lot must be rejected
    expect(() => refundCatalogItemBets(db!, winnerCatalogId)).toThrow(/победил в аукционе/i);

    // Test staked_amount vs lucky multiplier & proportional decay cap on a fresh lot
    const tRefund = insertVerifiedTitle(db, 'Лот для возврата');
    const cRefund = Number(insertCat.run(tRefund, alice.id).lastInsertRowid);
    // Alice staked 20 coins (lucky x4 => amount = 80, staked_amount = 20); Bob staked 20 (amount = 20, staked_amount = 20).
    // Suppose after 25% post-auction decay, coins_total is only 30 (less than total staked 40).
    db.prepare('UPDATE catalog_items SET coins_total = 30 WHERE id = ?').run(cRefund);
    db.prepare(
      `INSERT INTO lot_bets (catalog_item_id, user_id, amount, staked_amount)
       VALUES (?, ?, 80, 20), (?, ?, 20, 20)`
    ).run(cRefund, alice.id, cRefund, bob.id);

    const aliceBefore = (
      db.prepare('SELECT coins_balance FROM users WHERE id = ?').get(alice.id) as {
        coins_balance: number;
      }
    ).coins_balance;
    const bobBefore = (
      db.prepare('SELECT coins_balance FROM users WHERE id = ?').get(bob.id) as {
        coins_balance: number;
      }
    ).coins_balance;

    const refundSummary = refundCatalogItemBets(db, cRefund);
    // Total refunded cannot exceed item.coins_total (30), and Alice does not get 80!
    expect(refundSummary.refunded_total).toBe(30);
    const aliceAfter = (
      db.prepare('SELECT coins_balance FROM users WHERE id = ?').get(alice.id) as {
        coins_balance: number;
      }
    ).coins_balance;
    const bobAfter = (
      db.prepare('SELECT coins_balance FROM users WHERE id = ?').get(bob.id) as {
        coins_balance: number;
      }
    ).coins_balance;
    expect(aliceAfter - aliceBefore).toBe(15);
    expect(bobAfter - bobBefore).toBe(15);
  });

  it('ограничивает дневные е-баллы за лайки новостей, требует принятия правил новостей и сохраняет updated_at при закреплении', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, aliceAgent, bobAgent, alice, bob } = await setupAdminAndUsers(app);

    // Grant Alice news posting permission
    const grantPerm = await adminAgent
      .patch(`/api/v1/admin/users/${alice.id}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ can_post_news: true });
    expect(grantPerm.status).toBe(200);

    // Alice has NOT accepted news terms yet -> 403
    const blockedPost = await aliceAgent
      .post('/api/v1/news')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ title: 'Без согласия', body: 'Текст новости', images: [] });
    expect(blockedPost.status).toBe(403);

    // Accept news terms -> now 201
    const acceptTerms = await aliceAgent
      .post('/api/v1/me/accept-news-terms')
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(acceptTerms.status).toBe(200);

    const post1 = await aliceAgent
      .post('/api/v1/news')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ title: 'Новость 1', body: 'Текст 1', images: [] });
    expect(post1.status).toBe(201);
    const postId = post1.body.id as number;

    // Set an explicit historical updated_at and pin-only PATCH -> updated_at must NOT change
    db.prepare("UPDATE news_posts SET updated_at = '2026-01-01 00:00:00' WHERE id = ?").run(
      postId
    );
    const pinRes = await adminAgent
      .patch(`/api/v1/news/${postId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ is_pinned: true });
    expect(pinRes.status).toBe(200);
    expect(pinRes.body.is_pinned).toBe(true);
    expect(pinRes.body.updated_at).toBe('2026-01-01 00:00:00');

    // Existing post with 3 images can still have its text edited even if admin lowers max_images_per_post to 1
    const imgIds = ['a'.repeat(32), 'b'.repeat(32), 'c'.repeat(32)];
    for (const imgId of imgIds) {
      db.prepare(
        `INSERT INTO news_images (id, uploaded_by_user_id, content_type, data, size_bytes)
         VALUES (?, ?, 'image/webp', ?, 4)`
      ).run(imgId, alice.id, Buffer.from([1, 2, 3, 4]));
    }
    db.prepare('UPDATE news_posts SET image_urls_json = ? WHERE id = ?').run(
      JSON.stringify(imgIds.map((id) => `/api/v1/news/images/${id}`)),
      postId
    );
    const lowerLimit = await adminAgent
      .patch('/api/v1/admin/news/settings')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ max_images_per_post: 1, coins_per_like: 10 });
    expect(lowerLimit.status).toBe(200);

    const editTextRes = await aliceAgent
      .patch(`/api/v1/news/${postId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ title: 'Обновлённый заголовок' });
    expect(editTextRes.status).toBe(200);
    expect(editTextRes.body.image_urls).toHaveLength(3);

    // Daily like reward cap: like_reward_coins = 10, MAX_DAILY_NEWS_LIKE_REWARD_COINS = 30 ->
    // 4 posts liked by Bob award 10 + 10 + 10 + 0 = 30 coins total to Alice today
    const aliceStart = (
      db.prepare('SELECT coins_balance FROM users WHERE id = ?').get(alice.id) as {
        coins_balance: number;
      }
    ).coins_balance;

    const postIds = [postId];
    for (let i = 2; i <= 4; i += 1) {
      const p = await aliceAgent
        .post('/api/v1/news')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ title: `Новость ${i}`, body: `Текст ${i}`, images: [] });
      expect(p.status).toBe(201);
      postIds.push(p.body.id as number);
    }

    for (const id of postIds) {
      const likeRes = await bobAgent
        .post(`/api/v1/news/${id}/like`)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(likeRes.status).toBe(200);
    }
    expect(bob.id).toBeGreaterThan(0);

    const aliceEnd = (
      db.prepare('SELECT coins_balance FROM users WHERE id = ?').get(alice.id) as {
        coins_balance: number;
      }
    ).coins_balance;
    expect(aliceEnd - aliceStart).toBe(MAX_DAILY_NEWS_LIKE_REWARD_COINS);
  });

  it('поддерживает настраиваемый дневной лимит наград за лайки новостей и режим без лимита (0)', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { adminAgent, alice, aliceAgent, bobAgent } = await setupAdminAndUsers(app);

    db.prepare('UPDATE users SET can_post_news = 1 WHERE id = ?').run(alice.id);
    await aliceAgent
      .post('/api/v1/me/accept-news-terms')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(200);

    // Reject out-of-range values
    const badNegative = await adminAgent
      .patch('/api/v1/admin/news/settings')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ daily_like_reward_cap: -1 });
    expect(badNegative.status).toBe(400);

    const badTooHigh = await adminAgent
      .patch('/api/v1/admin/news/settings')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ daily_like_reward_cap: 10001 });
    expect(badTooHigh.status).toBe(400);

    // Custom cap = 15 with coins_per_like = 10 -> 10, then 5, then 0
    const customCapRes = await adminAgent
      .patch('/api/v1/admin/news/settings')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ coins_per_like: 10, daily_like_reward_cap: 15 });
    expect(customCapRes.status).toBe(200);
    expect(customCapRes.body.daily_like_reward_cap).toBe(15);

    const createPost = async (idx: number) => {
      const res = await aliceAgent
        .post('/api/v1/news')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ title: `Пост ${idx}`, body: `Контент ${idx}`, images: [] });
      expect(res.status).toBe(201);
      return res.body.id as number;
    };

    const post1 = await createPost(1);
    const post2 = await createPost(2);
    const post3 = await createPost(3);

    const like1 = await bobAgent
      .post(`/api/v1/news/${post1}/like`)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(like1.status).toBe(200);
    expect(like1.body.coins_awarded).toBe(10);

    const like2 = await bobAgent
      .post(`/api/v1/news/${post2}/like`)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(like2.status).toBe(200);
    expect(like2.body.coins_awarded).toBe(5);

    const like3 = await bobAgent
      .post(`/api/v1/news/${post3}/like`)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(like3.status).toBe(200);
    expect(like3.body.coins_awarded).toBe(0);

    // Now set daily_like_reward_cap = 0 (unlimited)
    const unlimitedRes = await adminAgent
      .patch('/api/v1/admin/news/settings')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ daily_like_reward_cap: 0 });
    expect(unlimitedRes.status).toBe(200);
    expect(unlimitedRes.body.daily_like_reward_cap).toBe(0);

    const balanceBeforeUnlimited = (
      db.prepare('SELECT coins_balance FROM users WHERE id = ?').get(alice.id) as {
        coins_balance: number;
      }
    ).coins_balance;

    const post4 = await createPost(4);
    const post5 = await createPost(5);
    const post6 = await createPost(6);
    const post7 = await createPost(7);

    for (const id of [post4, post5, post6, post7]) {
      const likeRes = await bobAgent
        .post(`/api/v1/news/${id}/like`)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(likeRes.status).toBe(200);
      expect(likeRes.body.coins_awarded).toBe(10);
    }

    // Unlike and re-like post4 must still not award duplicate coins
    await bobAgent
      .post(`/api/v1/news/${post4}/like`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(200);
    const reLike4 = await bobAgent
      .post(`/api/v1/news/${post4}/like`)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(reLike4.status).toBe(200);
    expect(reLike4.body.coins_awarded).toBe(0);

    const balanceAfterUnlimited = (
      db.prepare('SELECT coins_balance FROM users WHERE id = ?').get(alice.id) as {
        coins_balance: number;
      }
    ).coins_balance;
    expect(balanceAfterUnlimited - balanceBeforeUnlimited).toBe(40);
  });

  it('блокирует приватные/зарезервированные IPv6 (SSRF) и защищает прокси изображений от SVG и чужих редиректов', async () => {
    // Full 128-bit IPv6 SSRF checks
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('::')).toBe(true);
    expect(isPrivateOrReservedIp('::127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('64:ff9b::127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('64:ff9b:1::1')).toBe(true);
    expect(isPrivateOrReservedIp('100::1')).toBe(true);
    expect(isPrivateOrReservedIp('2001::1')).toBe(true);
    expect(isPrivateOrReservedIp('2001:db8::1')).toBe(true);
    expect(isPrivateOrReservedIp('2002:7f00:1::')).toBe(true);
    expect(isPrivateOrReservedIp('fc00::1')).toBe(true);
    expect(isPrivateOrReservedIp('fd12:3456::1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
    expect(isPrivateOrReservedIp('ff02::1')).toBe(true);
    // Legitimate public IPv6 & IPv4 are allowed
    expect(isPrivateOrReservedIp('2606:4700:4700::1111')).toBe(false);
    expect(isPrivateOrReservedIp('1.1.1.1')).toBe(false);

    // Test /api/v1/img/mangadex/* proxy hardening
    db = createDatabase(':memory:');
    let mode: 'svg' | 'bad_redirect' | 'png' = 'svg';
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const mockProxyFetch: typeof fetch = async () => {
      if (mode === 'svg') {
        return new Response('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', {
          status: 200,
          headers: { 'content-type': 'image/svg+xml' },
        });
      }
      if (mode === 'bad_redirect') {
        return new Response(null, {
          status: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
        });
      }
      return new Response(pngBytes, {
        status: 200,
        headers: { 'content-type': 'image/png' },
      });
    };

    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
      proxyFetchFn: mockProxyFetch,
    });

    const validMangaPath =
      '/img/mangadex/11111111-1111-1111-1111-111111111111/cover-file.png';

    mode = 'svg';
    const svgRes = await request(app).get(validMangaPath);
    expect(svgRes.status).toBe(404);

    mode = 'bad_redirect';
    const redirRes = await request(app).get(validMangaPath);
    expect(redirRes.status).toBe(404);

    mode = 'png';
    const okRes = await request(app).get(validMangaPath);
    expect(okRes.status).toBe(200);
    expect(okRes.headers['content-type']).toContain('image/png');
    expect(okRes.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
    expect(okRes.headers['x-content-type-options']).toBe('nosniff');
  });

  it('усиливает CORS/CSRF в production-режиме и требует авторизацию для /api/v1/metadata/*', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { aliceAgent } = await setupAdminAndUsers(app);

    // Unauthenticated metadata endpoints return 401
    expect((await request(app).get('/api/v1/metadata/search?q=matrix')).status).toBe(401);
    expect((await request(app).get('/api/v1/metadata/mangadex/search?q=naruto')).status).toBe(401);
    expect((await request(app).get('/api/v1/metadata/comicvine/search?q=batman')).status).toBe(401);

    const prevNodeEnv = process.env.NODE_ENV;
    const prevAppUrl = process.env.APP_URL;
    try {
      process.env.NODE_ENV = 'production';
      process.env.APP_URL = 'https://club.example.com';

      // localhost:3000 is rejected in production CORS & CSRF
      const corsLocalhost = await request(app)
        .options('/api/v1/me')
        .set('Origin', 'http://localhost:3000');
      expect(corsLocalhost.headers['access-control-allow-origin']).toBeUndefined();

      // Foreign Origin is rejected EVEN when X-Requested-With is present
      const evilCsrf = await aliceAgent
        .post('/api/v1/me/accept-news-terms')
        .set('Origin', 'https://evil.example.net')
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(evilCsrf.status).toBe(403);

      // Cookie-authenticated POST without Origin or Referer is rejected in production
      const missingOriginCsrf = await aliceAgent
        .post('/api/v1/me/accept-news-terms')
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(missingOriginCsrf.status).toBe(403);

      // Legitimate APP_URL origin is accepted
      const okCsrf = await aliceAgent
        .post('/api/v1/me/accept-news-terms')
        .set('Origin', 'https://club.example.com')
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(okCsrf.status).toBe(200);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevAppUrl === undefined) {
        delete process.env.APP_URL;
      } else {
        process.env.APP_URL = prevAppUrl;
      }
    }
  });

  it('отзывает старые сессии админа при смене ADMIN_PASSWORD, чистит истёкшие сессии и проверяет magic-байты аудио', () => {
    db = createDatabase(':memory:');
    const prevUser = process.env.ADMIN_USERNAME;
    const prevPass = process.env.ADMIN_PASSWORD;
    try {
      process.env.ADMIN_USERNAME = 'env_admin';
      process.env.ADMIN_PASSWORD = 'InitialPassword123!';
      syncEnvAdmin(db);

      const adminRow = db
        .prepare("SELECT id FROM users WHERE username = 'env_admin'")
        .get() as { id: number };
      const oldSession = createSession(db, adminRow.id);
      expect(getUserBySessionToken(db, oldSession)).not.toBeNull();

      // Rotate ADMIN_PASSWORD -> old sessions must be revoked
      process.env.ADMIN_PASSWORD = 'RotatedPassword456!';
      syncEnvAdmin(db);
      expect(getUserBySessionToken(db, oldSession)).toBeNull();

      // Insert an already-expired session and purge it
      db.prepare(
        `INSERT INTO sessions (token_hash, user_id, expires_at)
         VALUES ('expired_hash_123', ?, datetime('now', '-2 days'))`
      ).run(adminRow.id);
      const purged = purgeExpiredSessions(db);
      expect(purged).toBe(1);
    } finally {
      if (prevUser === undefined) delete process.env.ADMIN_USERNAME;
      else process.env.ADMIN_USERNAME = prevUser;
      if (prevPass === undefined) delete process.env.ADMIN_PASSWORD;
      else process.env.ADMIN_PASSWORD = prevPass;
    }

    // Spoofed audio header with HTML bytes must be rejected
    const htmlBuf = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');
    expect(detectAudioContentType(htmlBuf, 'audio/mpeg')).toBeNull();
    // Valid ID3/MP3 bytes accepted
    const mp3Buf = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    expect(detectAudioContentType(mp3Buf)).toBe('audio/mpeg');
  });

  it('не выдаёт страйк античита при быстром проигрыше в «Сапёре» с малым счётом, но фиксирует читерский высокий счёт', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { alice } = await setupAdminAndUsers(app);

    // 1. Legitimate quick mine hit (< 2000ms, score <= 300) -> 400, NO security event recorded
    const session1 = startMiniGameSession(db, alice.id, 'minesweeper');
    expect(() =>
      submitMiniGameRun(db!, alice.id, alice.username, 'minesweeper', {
        score: 120,
        session_token: session1.session_token,
      })
    ).toThrow(/слишком быстро/i);

    const strikesAfterQuickLoss = db
      .prepare('SELECT COUNT(*) AS cnt FROM minigame_security_events WHERE user_id = ?')
      .get(alice.id) as { cnt: number };
    expect(strikesAfterQuickLoss.cnt).toBe(0);

    // 2. Suspicious high score in < 2000ms -> 400 AND records a security event
    resetMiniGameRateLimitsForDb(db);
    const session2 = startMiniGameSession(db, alice.id, 'minesweeper');
    expect(() =>
      submitMiniGameRun(db!, alice.id, alice.username, 'minesweeper', {
        score: 1500,
        session_token: session2.session_token,
      })
    ).toThrow();

    const strikesAfterCheat = db
      .prepare('SELECT COUNT(*) AS cnt FROM minigame_security_events WHERE user_id = ?')
      .get(alice.id) as { cnt: number };
    expect(strikesAfterCheat.cnt).toBe(1);
  });

  it('убирает лишние декорации из «Берлоги» при продаже предмета и сбрасывает устаревшие метаданные при смене URL рекомендации', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const { alice } = await setupAdminAndUsers(app);

    const poster = createShopItemForAdmin(db, {
      id: 'den_wall_poster_test',
      name: 'Постер для берлоги',
      category: 'cosmetic',
      price: 20,
      sell_price: 10,
      is_active: true,
    });
    grantShopItemForAdmin(db, poster.id, { user_id: alice.id, quantity: 2 });

    // Place 2 copies on the user's Den wall
    db.prepare(
      `INSERT INTO den_wall_placements (user_id, item_id, x_percent, y_percent, width_percent, frame_style, z_index)
       VALUES (?, ?, 20, 20, 22, 'gold', 1), (?, ?, 60, 60, 22, 'gold', 2)`
    ).run(alice.id, poster.id, alice.id, poster.id);

    // Sell 1 copy -> remaining quantity is 1, so wall placements must be trimmed to 1
    sellInventoryItem(db, alice.id, poster.id, 1);
    const remainingWall1 = db
      .prepare('SELECT COUNT(*) AS cnt FROM den_wall_placements WHERE user_id = ? AND item_id = ?')
      .get(alice.id, poster.id) as { cnt: number };
    expect(remainingWall1.cnt).toBe(1);

    // Sell last copy -> wall placements trimmed to 0
    sellInventoryItem(db, alice.id, poster.id, 1);
    const remainingWall0 = db
      .prepare('SELECT COUNT(*) AS cnt FROM den_wall_placements WHERE user_id = ? AND item_id = ?')
      .get(alice.id, poster.id) as { cnt: number };
    expect(remainingWall0.cnt).toBe(0);

    // Seed a YouTube recommendation with duration_seconds / view_count / published_at, then change URL
    const recId = Number(
      db
        .prepare(
          `INSERT INTO watch_recommendations (
             kind, url, title, description, thumbnail_url, channel_name,
             youtube_video_id, duration_seconds, view_count, published_at, added_by_user_id
           ) VALUES (
             'youtube', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'Old Video',
             'Desc', NULL, 'Channel', 'dQw4w9WgXcQ', 213, 999999, '2025-01-01T00:00:00Z', ?
           )`
        )
        .run(alice.id).lastInsertRowid
    );

    const updatedRec = updateWatchRecommendation(db, recId, alice.id, 'user', {
      url: 'https://vimeo.com/123456789',
    });
    expect(updatedRec.url).toBe('https://vimeo.com/123456789');
    expect(updatedRec.youtube_video_id).toBeNull();
    expect(updatedRec.duration_seconds).toBeNull();
    expect(updatedRec.view_count).toBeNull();
    expect(updatedRec.published_at).toBeNull();
  });
});
