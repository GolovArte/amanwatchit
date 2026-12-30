import http from 'http';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { RealtimeHub } from '../server/services/realtimeHub.ts';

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
  await aliceAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

  const bobAgent = request.agent(app);
  await bobAgent
    .post('/api/v1/auth/register')
    .send({ username: 'bob_n', password: 'password123', accepted_terms: true })
    .expect(201);
  await bobAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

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

  it('отдаёт актуальную версию приложения с no-store и мгновенно пушит события версий и уведомлений по SSE', async () => {
    const db = createDatabase(':memory:');
    let currentVersion = { version: 'build-v1', built_at: '2026-12-13T10:00:00.000Z' };
    const realtimeHub = new RealtimeHub(() => currentVersion);
    const app = createApiApp(db, {
      realtimeHub,
      getVersion: () => currentVersion,
    });

    // 1. Version endpoint returns uncached authoritative version
    const versionRes = await request(app).get('/api/v1/version').expect(200);
    expect(versionRes.body).toEqual(currentVersion);
    expect(versionRes.headers['cache-control']).toContain('no-store');

    // Set up admin + Alice + Bob on real ephemeral HTTP server for live SSE stream testing
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      const adminAgent = request.agent(server);
      await adminAgent
        .post('/api/v1/auth/setup-admin')
        .send({ username: 'sse_admin', password: 'password123' })
        .expect(201);

      const bobAgent = request.agent(server);
      const bobReg = await bobAgent
        .post('/api/v1/auth/register')
        .send({ username: 'sse_bob', password: 'password123', accepted_terms: true })
        .expect(201);
      await bobAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
      const rawSetCookie = bobReg.headers['set-cookie'] as string | string[] | undefined;
      const firstCookie = Array.isArray(rawSetCookie) ? rawSetCookie[0] : rawSetCookie;
      const bobCookie = firstCookie?.split(';')[0] ?? '';
      expect(bobCookie).toContain('ww_session=');

      const receivedChunks: string[] = [];
      const sseConnected = new Promise<void>((resolve, reject) => {
        const req = http.get(
          `${baseUrl}/api/v1/events`,
          { headers: { Cookie: bobCookie } },
          (res) => {
            expect(res.statusCode).toBe(200);
            expect(res.headers['content-type']).toContain('text/event-stream');
            res.setEncoding('utf8');
            res.on('data', (chunk: string) => {
              receivedChunks.push(chunk);
              if (receivedChunks.join('').includes('build-v1')) {
                resolve();
              }
            });
          }
        );
        req.on('error', reject);
      });

      await sseConnected;

      // 2. Admin publishes a shop announcement -> Bob receives instant SSE push without manual refresh
      await adminAgent
        .post('/api/v1/admin/notifications/shop')
        .send({ message: 'Срочное обновление витрины!' })
        .expect(201);

      // 3. New deploy version arrives -> all connected SSE clients immediately receive `event: version`
      currentVersion = { version: 'build-v2', built_at: '2026-12-13T10:05:00.000Z' };
      realtimeHub.broadcastVersion(currentVersion);

      // Wait briefly for chunks to flush over loopback
      await new Promise((r) => setTimeout(r, 80));

      const fullStream = receivedChunks.join('');
      expect(fullStream).toContain('event: version');
      expect(fullStream).toContain('"version":"build-v1"');
      expect(fullStream).toContain('event: notifications:updated');
      expect(fullStream).toContain('"scope":"shop"');
      expect(fullStream).toContain('"action":"published"');
      expect(fullStream).toContain('"version":"build-v2"');
    } finally {
      realtimeHub.closeAll();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('показывает уведомление получателю при прямой выдаче предмета в инвентарь и скрывает после просмотра инвентаря', async () => {
    const { app, adminAgent, aliceAgent, bobAgent, bobId, itemId } = await setupUsersAndShopItem();

    await request(app).post('/api/v1/notifications/inventory-grants/seen').expect(401);

    const initialBob = await bobAgent.get('/api/v1/notifications').expect(200);
    expect(initialBob.body.inventory_grant_notification.active).toBe(false);
    expect(initialBob.body.inventory_grant_notification.unread_count).toBe(0);

    // Admin grants 2 units to Bob directly
    const grant1 = await adminAgent
      .post(`/api/v1/admin/shop/items/${itemId}/grant`)
      .send({ user_id: bobId, quantity: 2 })
      .expect(201);
    expect(grant1.body.notification_id).toBeGreaterThan(0);

    // Alice does not receive Bob's notification
    const aliceCheck = await aliceAgent.get('/api/v1/notifications').expect(200);
    expect(aliceCheck.body.inventory_grant_notification.active).toBe(false);

    // Bob sees single-grant notification message with quantity
    const bobSee1 = await bobAgent.get('/api/v1/notifications').expect(200);
    expect(bobSee1.body.inventory_grant_notification.active).toBe(true);
    expect(bobSee1.body.inventory_grant_notification.unread_count).toBe(1);
    expect(bobSee1.body.inventory_grant_notification.latest_item_id).toBe(itemId);
    expect(bobSee1.body.inventory_grant_notification.latest_quantity).toBe(2);
    expect(bobSee1.body.inventory_grant_notification.message).toContain('Коллекционный значок');
    expect(bobSee1.body.inventory_grant_notification.message).toContain('×2');

    // Second grant of same item summarizes total units
    await adminAgent
      .post(`/api/v1/admin/shop/items/${itemId}/grant`)
      .send({ user_id: bobId, quantity: 1 })
      .expect(201);
    const bobSee2 = await bobAgent.get('/api/v1/notifications').expect(200);
    expect(bobSee2.body.inventory_grant_notification.unread_count).toBe(2);
    expect(bobSee2.body.inventory_grant_notification.message).toContain('×3');

    // Bob opens inventory -> notification cleared
    const bobAfterSeen = await bobAgent
      .post('/api/v1/notifications/inventory-grants/seen')
      .expect(200);
    expect(bobAfterSeen.body.inventory_grant_notification.active).toBe(false);
    expect(bobAfterSeen.body.inventory_grant_notification.unread_count).toBe(0);
    expect(bobAfterSeen.body.inventory_grant_notification.message).toBe('');
  });

  it('показывает одноразовое полноэкранное уведомление при открытии итогов года каждому пользователю и скрывает после просмотра', async () => {
    const { app, adminAgent, aliceAgent, bobAgent } = await setupUsersAndShopItem();

    await request(app).post('/api/v1/notifications/year-recap-reveal/seen').expect(401);

    // Before reveal -> inactive for all users
    const aliceBefore = await aliceAgent.get('/api/v1/notifications').expect(200);
    expect(aliceBefore.body.year_recap_reveal_notification.active).toBe(false);
    expect(aliceBefore.body.year_recap_reveal_notification.year).toBeNull();

    // Create year 2026 & add one entry from Alice
    await adminAgent.post('/api/v1/admin/year-recap/years').send({ year: 2026 }).expect(201);
    await aliceAgent
      .put('/api/v1/year-recap/entry')
      .send({
        year: 2026,
        category: 'movie',
        rank: 1,
        title_name: 'Дюна: Часть вторая',
        release_year: 2024,
      })
      .expect(200);

    // Still closed -> inactive
    const bobBeforeReveal = await bobAgent.get('/api/v1/notifications').expect(200);
    expect(bobBeforeReveal.body.year_recap_reveal_notification.active).toBe(false);

    // Admin reveals 2026 -> active for Alice and Bob with real stats
    await adminAgent
      .patch('/api/v1/admin/year-recap/years/2026/reveal')
      .send({ is_revealed: true })
      .expect(200);

    const aliceRevealed = await aliceAgent.get('/api/v1/notifications').expect(200);
    expect(aliceRevealed.body.year_recap_reveal_notification.active).toBe(true);
    expect(aliceRevealed.body.year_recap_reveal_notification.year).toBe(2026);
    expect(aliceRevealed.body.year_recap_reveal_notification.participants_count).toBe(1);
    expect(aliceRevealed.body.year_recap_reveal_notification.entries_count).toBe(1);

    const bobRevealed = await bobAgent.get('/api/v1/notifications').expect(200);
    expect(bobRevealed.body.year_recap_reveal_notification.active).toBe(true);
    expect(bobRevealed.body.year_recap_reveal_notification.year).toBe(2026);

    // Alice dismisses / opens -> marked seen for Alice, still active for Bob
    const aliceAfterSeen = await aliceAgent
      .post('/api/v1/notifications/year-recap-reveal/seen')
      .send({ year: 2026 })
      .expect(200);
    expect(aliceAfterSeen.body.year_recap_reveal_notification.active).toBe(false);

    const aliceReload = await aliceAgent.get('/api/v1/notifications').expect(200);
    expect(aliceReload.body.year_recap_reveal_notification.active).toBe(false);

    const bobStillActive = await bobAgent.get('/api/v1/notifications').expect(200);
    expect(bobStillActive.body.year_recap_reveal_notification.active).toBe(true);

    // Closing hides it for Bob too
    await adminAgent
      .patch('/api/v1/admin/year-recap/years/2026/reveal')
      .send({ is_revealed: false })
      .expect(200);
    const bobAfterHide = await bobAgent.get('/api/v1/notifications').expect(200);
    expect(bobAfterHide.body.year_recap_reveal_notification.active).toBe(false);

    // Re-opening later produces a fresh reveal token so Alice sees it once again
    await new Promise((resolve) => setTimeout(resolve, 10));
    await adminAgent
      .patch('/api/v1/admin/year-recap/years/2026/reveal')
      .send({ is_revealed: true })
      .expect(200);
    const aliceReopened = await aliceAgent.get('/api/v1/notifications').expect(200);
    expect(aliceReopened.body.year_recap_reveal_notification.active).toBe(true);
  });
});

