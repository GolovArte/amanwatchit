import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';

process.env.NODE_ENV = 'test';

async function setupUsersAndShopItem() {
  const db = createDatabase(':memory:');
  const app = createApiApp(db);

  const adminAgent = request.agent(app);
  await adminAgent
    .post('/api/v1/auth/setup-admin')
    .send({ username: 'notif_admin', password: 'password123' })
    .expect(201);

  const aliceAgent = request.agent(app);
  await aliceAgent
    .post('/api/v1/auth/register')
    .send({ username: 'alice_n', password: 'password123', accepted_terms: true })
    .expect(201);

  const bobAgent = request.agent(app);
  await bobAgent
    .post('/api/v1/auth/register')
    .send({ username: 'bob_n', password: 'password123', accepted_terms: true })
    .expect(201);

  const aliceRow = db
    .prepare('SELECT id FROM users WHERE username = ?')
    .get('alice_n') as { id: number };
  const bobRow = db
    .prepare('SELECT id FROM users WHERE username = ?')
    .get('bob_n') as { id: number };

  db.prepare('UPDATE users SET coins_balance = 500 WHERE id IN (?, ?)').run(aliceRow.id, bobRow.id);

  const itemRes = await adminAgent
    .post('/api/v1/admin/shop/items')
    .send({
      name: 'Коллекционный значок',
      description: 'Тестовый предмет для обмена',
      category: 'collectible',
      price: 50,
      tradable: true,
      is_active: true,
    })
    .expect(201);

  const itemId = itemRes.body.id as string;

  // Give Alice 2 items so she can send multiple trades
  await aliceAgent
    .post('/api/v1/shop/purchase')
    .send({ item_id: itemId, quantity: 2 })
    .expect(201);

  return { db, app, adminAgent, aliceAgent, bobAgent, aliceId: aliceRow.id, bobId: bobRow.id, itemId };
}

describe('Система уведомлений сайта (обмены и новый ассортимент магазина)', () => {
  it('защищает маршруты уведомлений авторизацией и правами администратора', async () => {
    const { app, aliceAgent } = await setupUsersAndShopItem();

    await request(app).get('/api/v1/notifications').expect(401);
    await request(app).post('/api/v1/notifications/trades/seen').expect(401);
    await request(app).post('/api/v1/notifications/shop/seen').expect(401);
    await request(app).get('/api/v1/admin/notifications/shop').expect(401);

    await aliceAgent.get('/api/v1/admin/notifications/shop').expect(403);
    await aliceAgent
      .post('/api/v1/admin/notifications/shop')
      .send({ message: 'Несанкционированное уведомление' })
      .expect(403);
    await aliceAgent.delete('/api/v1/admin/notifications/shop').expect(403);
  });

  it('показывает уведомление о новом ассортименте магазина всем пользователям и скрывает его после первого открытия магазина', async () => {
    const { adminAgent, aliceAgent, bobAgent } = await setupUsersAndShopItem();

    // Validation checks
    await adminAgent.post('/api/v1/admin/notifications/shop').send({ message: '   ' }).expect(400);
    await adminAgent
      .post('/api/v1/admin/notifications/shop')
      .send({ message: 'a'.repeat(281) })
      .expect(400);

    // Initially no shop notification
    const initialAlice = await aliceAgent.get('/api/v1/notifications').expect(200);
    expect(initialAlice.body.shop_notification.active).toBe(false);
    expect(initialAlice.body.shop_notification.announcement).toBeNull();

    // Admin launches announcement #1
    const published1 = await adminAgent
      .post('/api/v1/admin/notifications/shop')
      .send({ message: '  Завезли новые редкие предметы!\nЗаходите в магазин  ' })
      .expect(201);
    expect(published1.body.announcement.message).toBe(
      'Завезли новые редкие предметы! Заходите в магазин'
    );

    // Both Alice and Bob see it
    const aliceSee1 = await aliceAgent.get('/api/v1/notifications').expect(200);
    expect(aliceSee1.body.shop_notification.active).toBe(true);
    expect(aliceSee1.body.shop_notification.announcement.message).toBe(
      'Завезли новые редкие предметы! Заходите в магазин'
    );

    const bobSee1 = await bobAgent.get('/api/v1/notifications').expect(200);
    expect(bobSee1.body.shop_notification.active).toBe(true);

    // Alice opens the shop -> hidden only for Alice
    const aliceAfterShop = await aliceAgent.post('/api/v1/notifications/shop/seen').expect(200);
    expect(aliceAfterShop.body.shop_notification.active).toBe(false);

    const bobStillSees = await bobAgent.get('/api/v1/notifications').expect(200);
    expect(bobStillSees.body.shop_notification.active).toBe(true);

    // Admin launches announcement #2 -> reappears for Alice too!
    await adminAgent
      .post('/api/v1/admin/notifications/shop')
      .send({ message: 'Вторая волна новинок уже в магазине!' })
      .expect(201);

    const aliceSee2 = await aliceAgent.get('/api/v1/notifications').expect(200);
    expect(aliceSee2.body.shop_notification.active).toBe(true);
    expect(aliceSee2.body.shop_notification.announcement.message).toBe(
      'Вторая волна новинок уже в магазине!'
    );

    // Admin stops announcement -> hidden for everyone
    await adminAgent.delete('/api/v1/admin/notifications/shop').expect(200);
    const bobAfterStop = await bobAgent.get('/api/v1/notifications').expect(200);
    expect(bobAfterStop.body.shop_notification.active).toBe(false);
  });

  it('держит уведомление об обмене до визита на вкладку «Обмены», снова показывает при новом обмене и убирает при отмене', async () => {
    const { aliceAgent, bobAgent, bobId, itemId } = await setupUsersAndShopItem();

    // Initially no trade notifications
    const bobInitial = await bobAgent.get('/api/v1/notifications').expect(200);
    expect(bobInitial.body.trade_notification.active).toBe(false);

    // Alice sends trade #1 to Bob
    const trade1 = await aliceAgent
      .post('/api/v1/shop/trades')
      .send({
        recipient_user_id: bobId,
        offered_item_id: itemId,
        offered_quantity: 1,
      })
      .expect(201);

    // Sender does NOT get notified about own outgoing trade
    const aliceCheck = await aliceAgent.get('/api/v1/notifications').expect(200);
    expect(aliceCheck.body.trade_notification.active).toBe(false);

    // Recipient Bob sees active trade notification
    const bobNotif1 = await bobAgent.get('/api/v1/notifications').expect(200);
    expect(bobNotif1.body.trade_notification.active).toBe(true);
    expect(bobNotif1.body.trade_notification.pending_count).toBe(1);
    expect(bobNotif1.body.trade_notification.sender_usernames).toEqual(['alice_n']);
    expect(bobNotif1.body.trade_notification.message).toContain('alice_n');

    // Bob visits Trades tab -> notification disappears
    const bobSeen = await bobAgent.post('/api/v1/notifications/trades/seen').expect(200);
    expect(bobSeen.body.trade_notification.active).toBe(false);

    // Alice sends trade #2 to Bob -> notification reappears!
    const trade2 = await aliceAgent
      .post('/api/v1/shop/trades')
      .send({
        recipient_user_id: bobId,
        offered_item_id: itemId,
        offered_quantity: 1,
      })
      .expect(201);

    const bobNotif2 = await bobAgent.get('/api/v1/notifications').expect(200);
    expect(bobNotif2.body.trade_notification.active).toBe(true);
    expect(bobNotif2.body.trade_notification.pending_count).toBe(2);

    // If Alice cancels both pending trades before Bob opens Trades, notification hides automatically
    await aliceAgent.post(`/api/v1/shop/trades/${trade1.body.id}/cancel`).expect(200);
    await aliceAgent.post(`/api/v1/shop/trades/${trade2.body.id}/cancel`).expect(200);

    const bobAfterCancel = await bobAgent.get('/api/v1/notifications').expect(200);
    expect(bobAfterCancel.body.trade_notification.active).toBe(false);
    expect(bobAfterCancel.body.trade_notification.pending_count).toBe(0);
  });
});
