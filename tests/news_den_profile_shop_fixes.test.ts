import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { calculateInventoryPassiveBonus } from '../server/services/shopPassiveIncome.ts';
import {
  addDenWallPlacement,
  removeDenWallPlacement,
  updateDenWallPlacement,
} from '../server/services/denService.ts';
import {
  createCraftRecipeForAdmin,
  createItemTrade,
  createShopItemForAdmin,
  purchaseShopItem,
  updateCraftRecipeForAdmin,
  updateShopItemForAdmin,
  acceptItemTrade,
} from '../server/services/shopService.ts';
import {
  createNewsPost,
  createNewsPostComment,
  deleteNewsPost,
  deleteNewsPostComment,
  listNewsPosts,
  toggleNewsPostLike,
  updateNewsSettings,
} from '../server/services/newsService.ts';
import { getUserTotalCatalogStaked } from '../server/services/titleCatalogService.ts';

process.env.NODE_ENV = 'test';

async function setupAdminAndUsers() {
  const db = createDatabase(':memory:');
  const app = createApiApp(db);

  const adminAgent = request.agent(app);
  const setupRes = await adminAgent
    .post('/api/v1/auth/setup-admin')
    .send({ username: 'admin_tester', password: 'password123' });
  expect(setupRes.status).toBe(201);

  const aliceAgent = request.agent(app);
  const aliceRes = await aliceAgent
    .post('/api/v1/auth/register')
    .send({ username: 'alice_tester', password: 'password123' });
  expect(aliceRes.status).toBe(201);
  await aliceAgent.post('/api/v1/me/accept-terms').send({});

  const bobAgent = request.agent(app);
  const bobRes = await bobAgent
    .post('/api/v1/auth/register')
    .send({ username: 'bob_tester', password: 'password123' });
  expect(bobRes.status).toBe(201);
  await bobAgent.post('/api/v1/me/accept-terms').send({});

  return {
    db,
    app,
    adminAgent,
    aliceAgent,
    bobAgent,
    adminUser: setupRes.body,
    aliceUser: aliceRes.body,
    bobUser: bobRes.body,
  };
}

describe('Исправления Новостей, Берлоги, Профиля и Магазина (п. 53–62)', () => {
  it('курсорная пагинация новостей, антиабуз лайков после удаления и уведомления при удалении постов/комментариев', async () => {
    const { db, adminAgent, adminUser, aliceUser, bobUser } = await setupAdminAndUsers();

    // Disable daily cap to prove delete-repost anti-abuse works even with daily_like_reward_cap = 0
    updateNewsSettings(db, adminUser.id, adminUser.username, {
      coins_per_like: 5,
      daily_like_reward_cap: 0,
    });

    // Create 5 posts (1 pinned + 4 regular)
    const p1 = createNewsPost(db, adminUser, { title: 'P1', body: 'Post 1' });
    const p2 = createNewsPost(db, adminUser, { title: 'P2', body: 'Post 2' });
    const p3 = createNewsPost(db, adminUser, { title: 'P3', body: 'Post 3' });
    const p4 = createNewsPost(db, adminUser, { title: 'P4', body: 'Post 4', is_pinned: true });
    const p5 = createNewsPost(db, adminUser, { title: 'P5', body: 'Post 5' });

    // Page 1 (limit 2): pinned p4 + newest regular p5
    const page1 = listNewsPosts(db, 2, aliceUser.id);
    expect(page1.map((p) => p.id)).toEqual([p4.id, p5.id]);

    // Page 2 with before_id = p5.id: p3, p2 (no pinned repeat)
    const page2Res = await adminAgent.get(`/api/v1/news?limit=2&before_id=${p5.id}`);
    expect(page2Res.status).toBe(200);
    expect(page2Res.body.map((p: { id: number }) => p.id)).toEqual([p3.id, p2.id]);

    // Page 3 with before_id = p2.id: p1
    const page3 = listNewsPosts(db, 2, aliceUser.id, p2.id);
    expect(page3.map((p) => p.id)).toEqual([p1.id]);

    // Like p1 -> awards 5 coins to adminUser and includes alice in liker_usernames
    const like1 = toggleNewsPostLike(db, aliceUser, p1.id);
    expect(like1.coins_awarded).toBe(5);
    expect(like1.post.liker_usernames).toEqual([aliceUser.username]);

    // Add comment + reply on p1 so unread notifications exist for adminUser and aliceUser
    const c1 = createNewsPostComment(db, aliceUser, p1.id, { body: 'Top comment' });
    expect(c1.notified_user_ids).toEqual([adminUser.id]);
    const c2 = createNewsPostComment(db, bobUser, p1.id, {
      body: 'Reply to alice',
      parent_comment_id: c1.comment.id,
    });
    expect(c2.notified_user_ids.sort()).toEqual([adminUser.id, aliceUser.id].sort());

    // Delete parent comment c1 -> must collect unread recipients from c1 AND cascaded child c2
    const delComment = deleteNewsPostComment(db, adminUser, p1.id, c1.comment.id);
    expect(delComment.deleted).toBe(true);
    expect(delComment.comments_count).toBe(0);
    expect(delComment.notified_user_ids.sort()).toEqual([adminUser.id, aliceUser.id].sort());

    // Create another comment on p1, then delete p1 -> notifies adminUser and keeps like reward row with post_id = NULL
    createNewsPostComment(db, bobUser, p1.id, { body: 'Before post delete' });
    const delPost = deleteNewsPost(db, adminUser, p1.id);
    expect(delPost.deleted).toBe(true);
    expect(delPost.notified_user_ids).toContain(adminUser.id);

    const preservedRow = db
      .prepare('SELECT post_id, author_id, liker_user_id FROM news_post_like_rewards WHERE liker_user_id = ?')
      .get(aliceUser.id) as { post_id: number | null; author_id: number; liker_user_id: number } | undefined;
    expect(preservedRow).toBeDefined();
    expect(preservedRow?.post_id).toBeNull();

    // Now alice likes a new post by adminUser on the same day -> blocked (0 coins) due to deleted rewarded post
    const like2 = toggleNewsPostLike(db, aliceUser, p2.id);
    expect(like2.coins_awarded).toBe(0);
    expect(like2.post.liker_usernames).toEqual([aliceUser.username]);

    // Bob (different liker) still awards coins normally and both likers appear in feed listing
    const bobLike = toggleNewsPostLike(db, bobUser, p2.id);
    expect(bobLike.coins_awarded).toBe(5);
    expect(bobLike.post.liker_usernames).toEqual([aliceUser.username, bobUser.username]);

    const feedAfterLikes = listNewsPosts(db, 10, adminUser.id);
    const p2InFeed = feedAfterLikes.find((p) => p.id === p2.id);
    expect(p2InFeed?.liker_usernames).toEqual([aliceUser.username, bobUser.username]);
  });

  it('компактирует z_index в Берлоге в 1..N при поднятии наверх и удалении', async () => {
    const { db, aliceUser } = await setupAdminAndUsers();

    const item = createShopItemForAdmin(db, {
      id: 'wall_art_compact',
      name: 'Картина',
      category: 'collectible',
      price: 10,
      wall_mountable: true,
    });
    db.prepare(
      `INSERT INTO user_inventory (user_id, item_id, quantity) VALUES (?, ?, ?)`
    ).run(aliceUser.id, item.id, 3);

    let state = addDenWallPlacement(db, aliceUser.id, { item_id: item.id });
    state = addDenWallPlacement(db, aliceUser.id, { item_id: item.id });
    state = addDenWallPlacement(db, aliceUser.id, { item_id: item.id });
    expect(state.placements.map((p) => p.z_index)).toEqual([1, 2, 3]);

    const firstId = state.placements[0].id;
    // Repeatedly bring first placement to front; z_index must stay compact 1..3
    for (let i = 0; i < 10; i += 1) {
      state = updateDenWallPlacement(db, aliceUser.id, firstId, { bring_to_front: true });
    }
    expect(state.placements.map((p) => p.z_index)).toEqual([1, 2, 3]);
    expect(state.placements[state.placements.length - 1].id).toBe(firstId);

    // Remove middle placement -> remaining z_indices compact to [1, 2]
    state = removeDenWallPlacement(db, aliceUser.id, state.placements[1].id);
    expect(state.placements.map((p) => p.z_index)).toEqual([1, 2]);
  });

  it('возвращает daily_coins_amount в /me и сумму staked_amount по всей истории в /me/bets?include_summary=1', async () => {
    const { db, aliceAgent, aliceUser } = await setupAdminAndUsers();

    const meRes = await aliceAgent.get('/api/v1/me');
    expect(meRes.status).toBe(200);
    expect(typeof meRes.body.daily_coins_amount).toBe('number');
    expect(meRes.body.daily_coins_amount).toBeGreaterThan(0);

    // Insert a catalog title and 105 bets (some lucky where amount != staked_amount)
    const titleId = Number(
      db
        .prepare("INSERT INTO titles (name, media_type) VALUES ('Test Movie', 'movie')")
        .run().lastInsertRowid
    );
    const catalogItemId = Number(
      db
        .prepare(
          "INSERT INTO catalog_items (title_id, category, status, coins_total, added_by_user_id) VALUES (?, 'movie', 'active', 0, ?)"
        )
        .run(titleId, aliceUser.id).lastInsertRowid
    );

    const insertBet = db.prepare(
      `INSERT INTO lot_bets (catalog_item_id, user_id, amount, staked_amount, is_lucky, luck_multiplier)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    // 100 regular bets of 10 staked/amount = 1000
    for (let i = 0; i < 100; i += 1) {
      insertBet.run(catalogItemId, aliceUser.id, 10, 10, 0, null);
    }
    // 5 lucky bets: staked 20 each (total +100), effective amount 60 each (3x multiplier)
    for (let i = 0; i < 5; i += 1) {
      insertBet.run(catalogItemId, aliceUser.id, 60, 20, 1, 3);
    }

    expect(getUserTotalCatalogStaked(db, aliceUser.id)).toBe(1100);

    const summaryRes = await aliceAgent.get('/api/v1/me/bets?include_summary=1');
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.bets.length).toBe(100);
    expect(summaryRes.body.total_staked).toBe(1100);
  });

  it('проверяет циклы пассивного дохода, ограничения обменов, доступный баланс при покупке и валидацию рецептов крафта', async () => {
    const { db, aliceUser, bobUser } = await setupAdminAndUsers();

    // 1. Order-independent cycle evaluation in shopPassiveIncome
    const itemA = {
      item_id: 'pepe_a',
      item_name: 'Pepe A',
      category: 'pepega' as const,
      quantity: 1,
      daily_passive_bonus: 10,
      effect_type: 'passive_copy_item_income' as const,
      effect_payload: { target_item_id: 'pepe_b' },
    };
    const itemB = {
      item_id: 'pepe_b',
      item_name: 'Pepe B',
      category: 'pepega' as const,
      quantity: 1,
      daily_passive_bonus: 5,
      effect_type: 'passive_copy_item_income' as const,
      effect_payload: { target_item_id: 'pepe_a' },
    };
    const resAB = calculateInventoryPassiveBonus([itemA, itemB]);
    const resBA = calculateInventoryPassiveBonus([itemB, itemA]);
    expect(resAB.total_daily_bonus).toBe(resBA.total_daily_bonus);

    // 2. Admin cycle rejection when configuring passive_copy_item_income
    createShopItemForAdmin(db, {
      id: 'pepe_chain_1',
      name: 'Chain 1',
      category: 'pepega',
      price: 10,
      daily_passive_bonus: 5,
    });
    createShopItemForAdmin(db, {
      id: 'pepe_chain_2',
      name: 'Chain 2',
      category: 'pepega',
      price: 10,
      daily_passive_bonus: 5,
      effect_type: 'passive_copy_item_income',
      effect_payload: { target_item_id: 'pepe_chain_1' },
    });
    expect(() =>
      updateShopItemForAdmin(db, 'pepe_chain_1', {
        effect_type: 'passive_copy_item_income',
        effect_payload: { target_item_id: 'pepe_chain_2' },
      })
    ).toThrow(/циклическ/i);

    // 3. Trade coin rule (offeredCoins > 0 without requestedItemId forbidden even when offering an item)
    const tradableItem = createShopItemForAdmin(db, {
      id: 'tradable_card',
      name: 'Карточка',
      category: 'collectible',
      price: 50,
      tradable: true,
    });
    db.prepare('UPDATE users SET coins_balance = 100 WHERE id = ?').run(aliceUser.id);
    db.prepare(
      `INSERT INTO user_inventory (user_id, item_id, quantity) VALUES (?, ?, ?)`
    ).run(aliceUser.id, tradableItem.id, 1);
    db.prepare(
      `INSERT INTO user_inventory (user_id, item_id, quantity) VALUES (?, ?, ?)`
    ).run(bobUser.id, tradableItem.id, 1);

    expect(() =>
      createItemTrade(db, aliceUser.id, {
        recipient_user_id: bobUser.id,
        offered_item_id: tradableItem.id,
        offered_quantity: 1,
        offered_coins: 10,
      })
    ).toThrow(/выберите предмет участника/i);

    // 4. Purchase DTO reflects available balance minus locked outgoing trade coins
    const validTrade = createItemTrade(db, aliceUser.id, {
      recipient_user_id: bobUser.id,
      offered_coins: 40,
      requested_item_id: tradableItem.id,
      requested_quantity: 1,
    });
    // Alice has 100 balance, 40 locked -> 60 available. Buying 50 leaves 50 balance, 10 available -> can_purchase = false!
    const purchase = purchaseShopItem(db, aliceUser.id, tradableItem.id, 1);
    expect(purchase.coins_balance).toBe(50);
    expect(purchase.item.can_purchase).toBe(false);

    // 5. Deactivated sender cannot have their trade accepted
    db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(aliceUser.id);
    expect(() => acceptItemTrade(db, bobUser.id, validTrade.id)).toThrow(/деактивирован/i);
    db.prepare('UPDATE users SET is_active = 1 WHERE id = ?').run(aliceUser.id);

    // 6. Craft recipe activation re-validates collectible category of existing ingredients
    const matA = createShopItemForAdmin(db, {
      id: 'craft_mat_a',
      name: 'Материал A',
      category: 'collectible',
      price: 10,
    });
    const matB = createShopItemForAdmin(db, {
      id: 'craft_mat_b',
      name: 'Материал B',
      category: 'collectible',
      price: 10,
    });
    const recipe = createCraftRecipeForAdmin(db, {
      result_item_id: tradableItem.id,
      result_quantity: 1,
      ingredients: [
        { item_id: matA.id, quantity: 1 },
        { item_id: matB.id, quantity: 1 },
      ],
      is_active: false,
    });
    // Change matA category away from collectible
    updateShopItemForAdmin(db, matA.id, { category: 'pepega' });
    expect(() =>
      updateCraftRecipeForAdmin(db, recipe.id, { is_active: true })
    ).toThrow(/коллекционных/i);
  });
});
