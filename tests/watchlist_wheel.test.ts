import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, type AppDatabase } from '../server/db/database.ts';
import { TmdbClient } from '../server/integrations/tmdbClient.ts';
import { grantDailyBonusIfEligible } from '../server/services/coinService.ts';
import { computeTargetRotation } from '../src/components/WheelCanvas.tsx';

process.env.NODE_ENV = 'test';

function setupTestEnv(tmdbClient?: TmdbClient) {
  const db: AppDatabase = createDatabase(':memory:');
  const app = createApiApp(db, { tmdbClient });
  return { db, app };
}

describe('Watchlist Wheel — полный цикл MVP', () => {
  beforeEach(() => {
    delete process.env.ADMIN_USERNAME;
    delete process.env.ADMIN_PASSWORD;
    delete process.env.TMDB_API_TOKEN;
    delete process.env.TMDB_API_KEY;
  });

  it('возвращает 200 на /api/v1/health и защищает admin-only маршруты', async () => {
    const { app } = setupTestEnv();

    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');
    expect(health.body.daily_coins_amount).toBe(10);

    // First-run admin setup
    const adminAgent = request.agent(app);
    const setupRes = await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'boss', password: 'secretpassword' });
    expect(setupRes.status).toBe(201);
    expect(setupRes.body.role).toBe('admin');
    expect(setupRes.body.coins_balance).toBe(10);
    expect(setupRes.body.password_hash).toBeUndefined();

    // Second bootstrap must fail (locked)
    const secondSetup = await request(app)
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'boss2', password: 'secretpassword' });
    expect(secondSetup.status).toBe(409);

    // Regular user registration & RBAC check
    const userAgent = request.agent(app);
    const regRes = await userAgent
      .post('/api/v1/auth/register')
      .send({ username: 'viewer1', password: 'password123' });
    await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    expect(regRes.status).toBe(201);
    expect(regRes.body.role).toBe('user');
    expect(regRes.body.coins_balance).toBe(10);

    const forbiddenAuction = await userAgent
      .post('/api/v1/auctions')
      .send({ name: 'Незаконный аукцион', categories: ['movie'] });
    expect(forbiddenAuction.status).toBe(403);
    expect(forbiddenAuction.body.detail).toBeTruthy();
  });

  it('гарантирует идемпотентность ежедневного начисления монет', async () => {
    const { db, app } = setupTestEnv();

    const userAgent = request.agent(app);
    const reg = await userAgent
      .post('/api/v1/auth/register')
      .send({ username: 'daily_tester', password: 'password123' });
    await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    const userId = reg.body.id as number;
    expect(reg.body.coins_balance).toBe(10);

    // Same day retry must not double-grant
    const second = grantDailyBonusIfEligible(db, userId);
    expect(second.granted).toBe(false);
    expect(second.coins_balance).toBe(10);

    // Next calendar day must grant +10
    const nextDay = grantDailyBonusIfEligible(db, userId, '2099-01-01');
    expect(nextDay.granted).toBe(true);
    expect(nextDay.coins_balance).toBe(20);

    // Repeat on 2099-01-01 must not double-grant
    const nextDayRepeat = grantDailyBonusIfEligible(db, userId, '2099-01-01');
    expect(nextDayRepeat.granted).toBe(false);
    expect(nextDayRepeat.coins_balance).toBe(20);
  });

  it('корректно обрабатывает отсутствие токена TMDB, а с mock fetch кэширует поиск и ретраит 429', async () => {
    // 1. Missing token -> 503 with friendly message
    const envNoToken = setupTestEnv(new TmdbClient({ apiToken: '', apiKey: '' }));
    const agent1 = request.agent(envNoToken.app);
    await agent1
      .post('/api/v1/auth/register')
      .send({ username: 'user_notmdb', password: 'password123' });
    await agent1.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const noTokenRes = await agent1.get('/api/v1/metadata/search?q=Дюна');
    expect(noTokenRes.status).toBe(503);
    expect(noTokenRes.body.detail).toContain('TMDB');

    // 2. Mocked fetch with 429 retry + caching + Title persistence
    let callCount = 0;
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      callCount += 1;
      if (callCount === 1) {
        return new Response(JSON.stringify({ status_message: 'Rate limited' }), { status: 429 });
      }
      if (url.includes('/search/multi')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 438631,
                media_type: 'movie',
                title: 'Дюна',
                original_title: 'Dune',
                overview: 'История Пола Атрейдеса.',
                poster_path: '/dune.jpg',
                release_date: '2021-09-15',
                vote_average: 7.8,
                genre_ids: [878, 12],
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          id: 438631,
          title: 'Дюна',
          original_title: 'Dune',
          overview: 'История Пола Атрейдеса.',
          poster_path: '/dune.jpg',
          backdrop_path: '/dune_bg.jpg',
          release_date: '2021-09-15',
          vote_average: 7.8,
          imdb_id: 'tt1160419',
          genres: [{ id: 878, name: 'Фантастика' }],
        }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const tmdbClient = new TmdbClient({
      apiToken: 'mock-token',
      fetchFn: mockFetch,
      retryBaseDelayMs: 5,
    });
    const envWithMock = setupTestEnv(tmdbClient);
    const agent2 = request.agent(envWithMock.app);
    await agent2
      .post('/api/v1/auth/register')
      .send({ username: 'user_tmdb', password: 'password123' });
    await agent2.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const search1 = await agent2.get('/api/v1/metadata/search?q=Дюна');
    expect(search1.status).toBe(200);
    expect(search1.body.results).toHaveLength(1);
    expect(search1.body.results[0].tmdb_id).toBe(438631);
    expect(callCount).toBe(2); // 1st failed 429, 2nd succeeded

    // Second identical search hits cache (no extra fetch!)
    const search2 = await agent2.get('/api/v1/metadata/search?q=Дюна');
    expect(search2.status).toBe(200);
    expect(callCount).toBe(2);

    // Create request from TMDB -> saves single Title with imdb_id
    const reqRes = await agent2
      .post('/api/v1/requests')
      .send({ tmdb_id: 438631, media_type: 'movie' });
    expect(reqRes.status).toBe(201);
    expect(reqRes.body.title.imdb_id).toBe('tt1160419');
    expect(reqRes.body.title.genres).toContain('Фантастика');
  });

  it('атомарно списывает ставки, не допускает отрицательного баланса и поддерживает возврат', async () => {
    const { db, app } = setupTestEnv();
    const adminAgent = request.agent(app);
    const userAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'admin', password: 'password123' });
    await userAgent
      .post('/api/v1/auth/register')
      .send({ username: 'bettor', password: 'password123' });
    await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const createdReq = await userAgent
      .post('/api/v1/requests')
      .send({
        name: 'Интерстеллар',
        media_type: 'movie',
        why_watch: 'Невероятный саундтрек и визуал космоса',
      });
    expect(createdReq.status).toBe(201);
    expect(createdReq.body.title.why_watch).toBe('Невероятный саундтрек и визуал космоса');

    // Regular user cannot approve
    const userApprove = await userAgent
      .post(`/api/v1/requests/${createdReq.body.id}/approve`)
      .send({ category: 'movie' });
    expect(userApprove.status).toBe(403);

    // Admin approves -> same title_id and preserves why_watch
    const approved = await adminAgent
      .post(`/api/v1/requests/${createdReq.body.id}/approve`)
      .send({ category: 'movie' });
    expect(approved.status).toBe(200);
    expect(approved.body.catalog_item.title_id).toBe(createdReq.body.title_id);
    expect(approved.body.catalog_item.title.why_watch).toBe(
      'Невероятный саундтрек и визуал космоса'
    );
    const itemId = approved.body.catalog_item.id as number;

    // Exceeding balance fails
    const tooMuch = await userAgent
      .post(`/api/v1/catalog/${itemId}/bet`)
      .send({ amount: 15 });
    expect(tooMuch.status).toBe(400);

    // Concurrent bets of 6 + 6 against 10 balance: only ONE succeeds!
    const [b1, b2] = await Promise.all([
      userAgent.post(`/api/v1/catalog/${itemId}/bet`).send({ amount: 6 }),
      userAgent.post(`/api/v1/catalog/${itemId}/bet`).send({ amount: 6 }),
    ]);
    const statuses = [b1.status, b2.status].sort();
    expect(statuses).toEqual([201, 400]);

    const meAfter = await userAgent.get('/api/v1/me');
    expect(meAfter.body.coins_balance).toBe(4);

    // Sum of lot_bets matches catalog_items.coins_total
    const sumRow = db
      .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM lot_bets WHERE catalog_item_id = ?')
      .get(itemId) as { total: number };
    const itemRow = db
      .prepare('SELECT coins_total FROM catalog_items WHERE id = ?')
      .get(itemId) as { coins_total: number };
    expect(sumRow.total).toBe(6);
    expect(itemRow.coins_total).toBe(6);

    // Admin refund restores balance and writes audit transaction
    const refundRes = await adminAgent.post(`/api/v1/catalog/${itemId}/refund`);
    expect(refundRes.status).toBe(200);
    expect(refundRes.body.refunded_total).toBe(6);

    const meRefunded = await userAgent.get('/api/v1/me');
    expect(meRefunded.body.coins_balance).toBe(10);
  });

  it('требует обязательного включения лотов с инвестициями (>0 монет), делает лоты без монет необязательными, блокирует ставки и фиксирует spin', async () => {
    const { app } = setupTestEnv();
    const adminAgent = request.agent(app);
    const userAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'admin_wheel', password: 'password123' });
    const regPlayer = await userAgent
      .post('/api/v1/auth/register')
      .send({ username: 'player_wheel', password: 'password123' });
    await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    await adminAgent
      .post('/api/v1/admin/grant-coins')
      .send({ user_id: regPlayer.body.id, amount: 90 });

    // Create 4 movie lots:
    // Movie A = 0 coins (optional)
    // Movie B = 0 coins (optional)
    // Movie C = 70 coins (mandatory)
    // Movie D = 10 coins (mandatory)
    const makeItem = async (name: string) => {
      const r = await userAgent.post('/api/v1/requests').send({ name, media_type: 'movie' });
      const a = await adminAgent
        .post(`/api/v1/requests/${r.body.id}/approve`)
        .send({ category: 'movie' });
      return a.body.catalog_item.id as number;
    };

    const itemA = await makeItem('Фильм А (0 монет)');
    const itemB = await makeItem('Фильм Б (0 монет)');
    const itemC = await makeItem('Фильм В (70 монет)');
    const itemD = await makeItem('Фильм Г (10 монет)');

    await userAgent.post(`/api/v1/catalog/${itemC}/bet`).send({ amount: 70 });
    await userAgent.post(`/api/v1/catalog/${itemD}/bet`).send({ amount: 10 });

    // 1. Auction with only Movie C & Movie A FAILS to start because Movie D (10 coins) is missing
    const aucRes = await adminAgent
      .post('/api/v1/auctions')
      .send({ name: 'Вечерний кинопоказ', categories: ['movie'], auction_type: 'classic' });
    expect(aucRes.status).toBe(201);
    const auctionId = aucRes.body.id as number;

    await adminAgent
      .post(`/api/v1/auctions/${auctionId}/lots`)
      .send({ catalog_item_id: itemC, admin_bonus_weight: 0 });
    await adminAgent
      .post(`/api/v1/auctions/${auctionId}/lots`)
      .send({ catalog_item_id: itemA, admin_bonus_weight: 0 });

    const startFailMissingInvested = await adminAgent.post(`/api/v1/auctions/${auctionId}/start`);
    expect(startFailMissingInvested.status).toBe(400);

    // 2. Adding all mandatory invested lots adds ONLY Movie D (not 0-coin Movie B!)
    const addedMandatory = await adminAgent.post(`/api/v1/auctions/${auctionId}/lots/mandatory`);
    expect(addedMandatory.status).toBe(200);
    const lotCatalogIds = addedMandatory.body.lots.map(
      (l: { catalog_item_id: number }) => l.catalog_item_id
    );
    expect(lotCatalogIds).toContain(itemC);
    expect(lotCatalogIds).toContain(itemD);
    expect(lotCatalogIds).toContain(itemA); // added manually earlier
    expect(lotCatalogIds).not.toContain(itemB); // 0 coins -> optional, NOT forced!
    expect(addedMandatory.body.mandatory_missing_catalog_item_ids).toHaveLength(0);

    // 3. Separate auction with ONLY invested lots (C & D, zero 0-coin lots) CAN start without A or B!
    const investedOnlyAuc = await adminAgent
      .post('/api/v1/auctions')
      .send({ name: 'Только с инвестициями', categories: ['movie'] });
    const fillInvested = await adminAgent.post(
      `/api/v1/auctions/${investedOnlyAuc.body.id}/lots/mandatory`
    );
    expect(fillInvested.status).toBe(200);
    expect(fillInvested.body.lots).toHaveLength(2);
    expect(fillInvested.body.total_effective_weight).toBe(80); // 70 + 10

    // Back to main auction: A (0 coins -> base weight 10), C (70), D (10) -> total 90
    const detail = await adminAgent.get(`/api/v1/auctions/${auctionId}`);
    expect(detail.body.total_effective_weight).toBe(90);
    const lotA = detail.body.lots.find((l: { catalog_item_id: number }) => l.catalog_item_id === itemA);
    const lotC = detail.body.lots.find((l: { catalog_item_id: number }) => l.catalog_item_id === itemC);
    const lotD = detail.body.lots.find((l: { catalog_item_id: number }) => l.catalog_item_id === itemD);
    expect(lotA.effective_weight).toBe(10);
    expect(lotC.effective_weight).toBe(70);
    expect(lotD.effective_weight).toBe(10);
    expect(lotA.is_mandatory_min).toBe(false);
    expect(lotC.is_mandatory_min).toBe(true);
    expect(lotD.is_mandatory_min).toBe(true);
    expect(lotC.probability).toBeCloseTo(70 / 90, 5);

    // Start auction -> locks bets (succeeds even though 0-coin Movie B is not included!)
    const started = await adminAgent.post(`/api/v1/auctions/${auctionId}/start`);
    expect(started.status).toBe(200);
    expect(started.body.status).toBe('active');

    const blockedBet = await userAgent
      .post(`/api/v1/catalog/${itemC}/bet`)
      .send({ amount: 10 });
    expect(blockedBet.status).toBe(409);

    // Spin wheel -> server picks winner with total_weight 90
    const spin1 = await adminAgent.post(`/api/v1/auctions/${auctionId}/spin`);
    expect(spin1.status).toBe(201);
    expect(spin1.body.total_weight).toBe(90);
    expect(spin1.body.seed_hash).toHaveLength(64);

    // Second spin is rejected (immutability)
    const spin2 = await adminAgent.post(`/api/v1/auctions/${auctionId}/spin`);
    expect(spin2.status).toBe(409);

    // Result endpoint returns the exact immutable winner
    const resultRes = await userAgent.get(`/api/v1/auctions/${auctionId}/result`);
    expect(resultRes.status).toBe(200);
    expect(resultRes.body.winner_lot_id).toBe(spin1.body.winner_lot_id);
    expect(resultRes.body.seed_hash).toBe(spin1.body.seed_hash);
  });

  it('сохраняет шаблон нового аукциона между сессиями и обнуляет его только после прокрутки', async () => {
    const { app } = setupTestEnv();
    const adminAgent = request.agent(app);
    const userAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'tpl_admin', password: 'password123' });
    await userAgent
      .post('/api/v1/auth/register')
      .send({ username: 'tpl_user', password: 'password123' });
    await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    // Create 2 movies in catalog and bet on both
    const r1 = await userAgent.post('/api/v1/requests').send({ name: 'Начало', media_type: 'movie' });
    const c1 = await adminAgent.post(`/api/v1/requests/${r1.body.id}/approve`).send({ category: 'movie' });
    const r2 = await userAgent.post('/api/v1/requests').send({ name: 'Матрица', media_type: 'movie' });
    const c2 = await adminAgent.post(`/api/v1/requests/${r2.body.id}/approve`).send({ category: 'movie' });

    await userAgent.post(`/api/v1/catalog/${c1.body.catalog_item.id}/bet`).send({ amount: 4 });
    await userAgent.post(`/api/v1/catalog/${c2.body.catalog_item.id}/bet`).send({ amount: 6 });

    // 1. Always-active empty template exists
    const tpl1 = await userAgent.get('/api/v1/auctions/current');
    expect(tpl1.status).toBe(200);
    expect(tpl1.body.status).toBe('draft');
    expect(tpl1.body.lots).toHaveLength(0);
    const firstTemplateId = tpl1.body.id as number;

    // 2. Admin adds lots -> visible to regular user across sessions
    await adminAgent
      .post(`/api/v1/auctions/${firstTemplateId}/lots`)
      .send({ catalog_item_id: c1.body.catalog_item.id, admin_bonus_weight: 0 });
    await adminAgent
      .post(`/api/v1/auctions/${firstTemplateId}/lots`)
      .send({ catalog_item_id: c2.body.catalog_item.id, admin_bonus_weight: 0 });

    const tplForUser = await userAgent.get('/api/v1/auctions/current');
    expect(tplForUser.status).toBe(200);
    expect(tplForUser.body.id).toBe(firstTemplateId);
    expect(tplForUser.body.lots).toHaveLength(2);

    // 3. One-click launch-and-spin completes the template and records immutable spin
    const spinRes = await adminAgent.post(`/api/v1/auctions/${firstTemplateId}/launch-and-spin`);
    expect(spinRes.status).toBe(201);
    expect(spinRes.body.auction_id).toBe(firstTemplateId);
    expect(spinRes.body.total_weight).toBe(20);

    // 4. Subsequent GET /auctions/current returns a brand-new empty template, while old one is completed
    const tpl2 = await userAgent.get('/api/v1/auctions/current');
    expect(tpl2.status).toBe(200);
    expect(tpl2.body.id).not.toBe(firstTemplateId);
    expect(tpl2.body.status).toBe('draft');
    expect(tpl2.body.lots).toHaveLength(0);

    const oldAuction = await userAgent.get(`/api/v1/auctions/${firstTemplateId}`);
    expect(oldAuction.body.status).toBe('completed');
    expect(oldAuction.body.spin.winner_lot_id).toBe(spinRes.body.winner_lot_id);
  });

  it('удаляет победителя из каталога, блокирует старый выигравший лот, показывает в /winners, разрешает возврат как новый лот и повторное участие проигравшим', async () => {
    const { app } = setupTestEnv();
    const adminAgent = request.agent(app);
    const userAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'win_admin', password: 'password123' });
    await userAgent
      .post('/api/v1/auth/register')
      .send({ username: 'win_user', password: 'password123' });
    await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    // Create 2 catalog items: Alpha (50 coins) and Beta (50 coins)
    const rAlpha = await userAgent.post('/api/v1/requests').send({ name: 'Альфа', media_type: 'movie' });
    const cAlpha = await adminAgent
      .post(`/api/v1/requests/${rAlpha.body.id}/approve`)
      .send({ category: 'movie' });
    const rBeta = await userAgent.post('/api/v1/requests').send({ name: 'Бета', media_type: 'movie' });
    const cBeta = await adminAgent
      .post(`/api/v1/requests/${rBeta.body.id}/approve`)
      .send({ category: 'movie' });

    const alphaId = cAlpha.body.catalog_item.id as number;
    const betaId = cBeta.body.catalog_item.id as number;

    await userAgent.post(`/api/v1/catalog/${alphaId}/bet`).send({ amount: 5 });
    await userAgent.post(`/api/v1/catalog/${betaId}/bet`).send({ amount: 5 });

    // Add both to current template and launch-and-spin
    const tpl1 = await userAgent.get('/api/v1/auctions/current');
    await adminAgent
      .post(`/api/v1/auctions/${tpl1.body.id}/lots`)
      .send({ catalog_item_id: alphaId, admin_bonus_weight: 0 });
    await adminAgent
      .post(`/api/v1/auctions/${tpl1.body.id}/lots`)
      .send({ catalog_item_id: betaId, admin_bonus_weight: 0 });

    const spinRes = await adminAgent.post(`/api/v1/auctions/${tpl1.body.id}/launch-and-spin`);
    expect(spinRes.status).toBe(201);

    const winnerCatalogItemId = spinRes.body.result_payload.winner.catalog_item_id as number;
    const loserCatalogItemId = winnerCatalogItemId === alphaId ? betaId : alphaId;
    const winnerName = spinRes.body.winner_title_name as string;

    // 1. Winner is gone from active catalog, loser remains active
    const catalogAfter = await userAgent.get('/api/v1/catalog');
    expect(catalogAfter.status).toBe(200);
    const catalogIds = catalogAfter.body.map((i: { id: number }) => i.id);
    expect(catalogIds).not.toContain(winnerCatalogItemId);
    expect(catalogIds).toContain(loserCatalogItemId);

    // 2. Winner appears in GET /api/v1/winners
    const winnersRes = await userAgent.get('/api/v1/winners');
    expect(winnersRes.status).toBe(200);
    expect(winnersRes.body).toHaveLength(1);
    expect(winnersRes.body[0].catalog_item_id).toBe(winnerCatalogItemId);
    expect(winnersRes.body[0].title.name).toBe(winnerName);
    expect(winnersRes.body[0].auction_id).toBe(tpl1.body.id);

    // 3. Old won catalog_item CANNOT be added to the next auction template, reactivated, or bet on
    const tpl2 = await userAgent.get('/api/v1/auctions/current');
    expect(tpl2.body.id).not.toBe(tpl1.body.id);

    const addWinnerAgain = await adminAgent
      .post(`/api/v1/auctions/${tpl2.body.id}/lots`)
      .send({ catalog_item_id: winnerCatalogItemId, admin_bonus_weight: 10 });
    expect(addWinnerAgain.status).toBe(400);

    const reactivateWinner = await adminAgent
      .patch(`/api/v1/catalog/${winnerCatalogItemId}`)
      .send({ status: 'active' });
    expect(reactivateWinner.status).toBe(409);

    const betOnWinner = await adminAgent
      .post(`/api/v1/catalog/${winnerCatalogItemId}/bet`)
      .send({ amount: 10 });
    expect(betOnWinner.status).toBe(409);

    // Re-proposing the title creates a fresh pending request (not blocked forever anymore)
    const proposeWinnerAgain = await userAgent
      .post('/api/v1/requests')
      .send({ name: winnerName, media_type: 'movie' });
    expect(proposeWinnerAgain.status).toBe(201);

    // 4. Losing title CAN be bet on again and added to the next auction and spun!
    const betOnLoser = await adminAgent
      .post(`/api/v1/catalog/${loserCatalogItemId}/bet`)
      .send({ amount: 5 });
    expect(betOnLoser.status).toBe(201);

    const addLoserToNext = await adminAgent
      .post(`/api/v1/auctions/${tpl2.body.id}/lots`)
      .send({ catalog_item_id: loserCatalogItemId, admin_bonus_weight: 0 });
    expect(addLoserToNext.status).toBe(201);
    expect(addLoserToNext.body.lots).toHaveLength(1);

    const spin2 = await adminAgent.post(`/api/v1/auctions/${tpl2.body.id}/launch-and-spin`);
    expect(spin2.status).toBe(201);
    expect(spin2.body.result_payload.winner.catalog_item_id).toBe(loserCatalogItemId);

    const winnersAfter2 = await userAgent.get('/api/v1/winners');
    expect(winnersAfter2.body).toHaveLength(2);
  });

  it('поддерживает роль премиум: отдельная регистрация, добавление в каталог для всех, управление аукционом только для премиум и админа', async () => {
    const { app } = setupTestEnv();
    const adminAgent = request.agent(app);
    const userAgent = request.agent(app);
    const premiumAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'prem_admin', password: 'password123' });

    const regUser = await userAgent
      .post('/api/v1/auth/register')
      .send({ username: 'regular_u', password: 'password123' });
    await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    expect(regUser.status).toBe(201);
    expect(regUser.body.role).toBe('user');
    expect(regUser.body.coins_balance).toBe(10);

    const regPremium = await premiumAgent
      .post('/api/v1/auth/register-premium')
      .send({ username: 'premium_u', password: 'password123' });
    await premiumAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    expect(regPremium.status).toBe(201);
    expect(regPremium.body.role).toBe('premium');
    expect(regPremium.body.premium_active).toBe(false);
    expect(regPremium.body.coins_balance).toBe(10);

    // Admin activates premium privileges for the newly registered premium user
    await adminAgent
      .patch(`/api/v1/admin/users/${regPremium.body.id}`)
      .send({ premium_active: true })
      .expect(200);

    // Every user (including regular user) can add titles directly to catalog
    const addByUser = await userAgent.post('/api/v1/catalog').send({
      name: 'Тайтл от обычного участника',
      media_type: 'movie',
      category: 'movie',
      why_watch: 'Отличный сюжет',
    });
    expect(addByUser.status).toBe(201);
    expect(addByUser.body.catalog_item.status).toBe('active');
    expect(addByUser.body.catalog_item.title.why_watch).toBe('Отличный сюжет');
    const userItemId = addByUser.body.catalog_item.id as number;

    const addByPremium = await premiumAgent.post('/api/v1/catalog').send({
      name: 'Тайтл от премиума',
      media_type: 'anime',
      category: 'anime',
    });
    expect(addByPremium.status).toBe(201);
    const premItemId = addByPremium.body.catalog_item.id as number;

    await userAgent.post(`/api/v1/catalog/${userItemId}/bet`).send({ amount: 3 });
    await premiumAgent.post(`/api/v1/catalog/${premItemId}/bet`).send({ amount: 5 });

    const tpl = await userAgent.get('/api/v1/auctions/current');
    expect(tpl.status).toBe(200);
    const templateId = tpl.body.id as number;

    // Regular user CANNOT add lots to auction or launch it
    const userAddLot = await userAgent
      .post(`/api/v1/auctions/${templateId}/lots`)
      .send({ catalog_item_id: userItemId, admin_bonus_weight: 0 });
    expect(userAddLot.status).toBe(403);

    const userLaunch = await userAgent.post(`/api/v1/auctions/${templateId}/launch-and-spin`);
    expect(userLaunch.status).toBe(403);

    // Premium user CAN add lots and launch the auction wheel
    const premAdd1 = await premiumAgent
      .post(`/api/v1/auctions/${templateId}/lots`)
      .send({ catalog_item_id: userItemId, admin_bonus_weight: 0 });
    expect(premAdd1.status).toBe(201);

    const premAdd2 = await premiumAgent
      .post(`/api/v1/auctions/${templateId}/lots`)
      .send({ catalog_item_id: premItemId, admin_bonus_weight: 0 });
    expect(premAdd2.status).toBe(201);

    const premLaunch = await premiumAgent.post(`/api/v1/auctions/${templateId}/launch-and-spin`);
    expect(premLaunch.status).toBe(201);
    expect(premLaunch.body.total_weight).toBe(20);

    // Premium user still CANNOT access admin-only endpoints
    const premAdminUsers = await premiumAgent.get('/api/v1/admin/users');
    expect(premAdminUsers.status).toBe(403);
  });

  it('позволяет администратору менять статус пользователей и отключать активность привилегий Премиум без смены статуса', async () => {
    const { app } = setupTestEnv();
    const adminAgent = request.agent(app);
    const userAgent = request.agent(app);
    const premiumAgent = request.agent(app);

    const adminSetup = await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'users_admin', password: 'password123' });
    const adminId = adminSetup.body.id as number;

    const regUser = await userAgent
      .post('/api/v1/auth/register')
      .send({ username: 'plain_member', password: 'password123' });
    await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    const plainUserId = regUser.body.id as number;
    expect(regUser.body.role).toBe('user');
    expect(regUser.body.premium_active).toBe(false);

    const regPremium = await premiumAgent
      .post('/api/v1/auth/register-premium')
      .send({ username: 'vip_member', password: 'password123' });
    await premiumAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    const vipUserId = regPremium.body.id as number;
    expect(regPremium.body.role).toBe('premium');
    expect(regPremium.body.premium_active).toBe(false);

    // Prepare catalog item with coins and current template
    const addedItem = await userAgent.post('/api/v1/catalog').send({
      name: 'Проверка привилегий',
      media_type: 'movie',
      category: 'movie',
    });
    const itemId = addedItem.body.catalog_item.id as number;
    await userAgent.post(`/api/v1/catalog/${itemId}/bet`).send({ amount: 5 });

    const tplRes = await userAgent.get('/api/v1/auctions/current');
    const templateId = tplRes.body.id as number;

    // Non-admin cannot patch users
    const forbiddenPatch = await premiumAgent
      .patch(`/api/v1/admin/users/${plainUserId}`)
      .send({ role: 'premium' });
    expect(forbiddenPatch.status).toBe(403);

    // Admin cannot elevate to admin or alter admin account
    const badRole = await adminAgent
      .patch(`/api/v1/admin/users/${plainUserId}`)
      .send({ role: 'admin' });
    expect(badRole.status).toBe(400);

    const selfDemote = await adminAgent
      .patch(`/api/v1/admin/users/${adminId}`)
      .send({ role: 'user' });
    expect(selfDemote.status).toBe(400);

    // Newly registered Premium user sees role = 'premium' on /me, can add to catalog,
    // but CANNOT add lots to auction or launch wheel until admin checks the box
    const vipMe = await premiumAgent.get('/api/v1/me');
    expect(vipMe.body.role).toBe('premium');
    expect(vipMe.body.premium_active).toBe(false);

    const vipAddLotBlocked = await premiumAgent
      .post(`/api/v1/auctions/${templateId}/lots`)
      .send({ catalog_item_id: itemId, admin_bonus_weight: 0 });
    expect(vipAddLotBlocked.status).toBe(403);

    const vipLaunchBlocked = await premiumAgent.post(
      `/api/v1/auctions/${templateId}/launch-and-spin`
    );
    expect(vipLaunchBlocked.status).toBe(403);

    // Admin promotes plain_member to premium -> privileges remain OFF until admin explicitly activates
    const promotePlain = await adminAgent
      .patch(`/api/v1/admin/users/${plainUserId}`)
      .send({ role: 'premium' });
    expect(promotePlain.status).toBe(200);
    expect(promotePlain.body.role).toBe('premium');
    expect(promotePlain.body.premium_active).toBe(false);

    // Admin explicitly activates plain_member's premium privileges -> immediately gains auction permissions
    const activatePlain = await adminAgent
      .patch(`/api/v1/admin/users/${plainUserId}`)
      .send({ premium_active: true });
    expect(activatePlain.status).toBe(200);
    expect(activatePlain.body.premium_active).toBe(true);

    const plainNowAddsLot = await userAgent
      .post(`/api/v1/auctions/${templateId}/lots`)
      .send({ catalog_item_id: itemId, admin_bonus_weight: 0 });
    expect(plainNowAddsLot.status).toBe(201);

    // Activating vip_member's premium_active restores wheel launch immediately
    const enablePrem = await adminAgent
      .patch(`/api/v1/admin/users/${vipUserId}`)
      .send({ premium_active: true });
    expect(enablePrem.status).toBe(200);
    expect(enablePrem.body.role).toBe('premium');
    expect(enablePrem.body.premium_active).toBe(true);

    const vipLaunchOk = await premiumAgent.post(`/api/v1/auctions/${templateId}/launch-and-spin`);
    expect(vipLaunchOk.status).toBe(201);
  });

  it('сохраняет минимальный базовый вес 10 при 0–9 монетах, использует сумму монет от 10+ и ограничивает премиум-пользователя его балансом', async () => {
    const { app } = setupTestEnv();
    const adminAgent = request.agent(app);
    const premiumAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'weight_admin', password: 'password123' });

    const regPrem = await premiumAgent
      .post('/api/v1/auth/register-premium')
      .send({ username: 'weight_prem', password: 'password123' });
    await premiumAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    const premUserId = regPrem.body.id as number;
    expect(regPrem.body.coins_balance).toBe(10);
    await adminAgent
      .patch(`/api/v1/admin/users/${premUserId}`)
      .send({ premium_active: true })
      .expect(200);

    // Create 2 catalog items with 0 coins each
    const item1Res = await premiumAgent.post('/api/v1/catalog').send({
      name: 'Лот без монет 1',
      media_type: 'movie',
      category: 'movie',
    });
    const item2Res = await premiumAgent.post('/api/v1/catalog').send({
      name: 'Лот без монет 2',
      media_type: 'movie',
      category: 'movie',
    });
    const item1Id = item1Res.body.catalog_item.id as number;
    const item2Id = item2Res.body.catalog_item.id as number;

    const tpl = await premiumAgent.get('/api/v1/auctions/current');
    const auctionId = tpl.body.id as number;

    // Premium user CANNOT add free admin_bonus_weight
    const freeBonusBlocked = await premiumAgent
      .post(`/api/v1/auctions/${auctionId}/lots`)
      .send({ catalog_item_id: item1Id, admin_bonus_weight: 50 });
    expect(freeBonusBlocked.status).toBe(403);

    // Add both 0-coin lots -> each has base weight 10, total 20 (50% / 50%)
    await premiumAgent
      .post(`/api/v1/auctions/${auctionId}/lots`)
      .send({ catalog_item_id: item1Id, admin_bonus_weight: 0 });
    const added2 = await premiumAgent
      .post(`/api/v1/auctions/${auctionId}/lots`)
      .send({ catalog_item_id: item2Id, admin_bonus_weight: 0 });
    expect(added2.status).toBe(201);
    expect(added2.body.total_effective_weight).toBe(20);
    const lot1 = added2.body.lots.find((l: { catalog_item_id: number }) => l.catalog_item_id === item1Id);
    const lot2 = added2.body.lots.find((l: { catalog_item_id: number }) => l.catalog_item_id === item2Id);
    expect(lot1.effective_weight).toBe(10);
    expect(lot2.effective_weight).toBe(10);

    // Premium user CANNOT add more coins than available on balance (10)
    const tooManyCoins = await premiumAgent
      .post(`/api/v1/auctions/${auctionId}/lots/${lot1.id}/coins`)
      .send({ amount: 15 });
    expect(tooManyCoins.status).toBe(400);

    // Adding 3 coins to lot1 keeps minimum base weight 10 (never penalized below 10!)
    const add3 = await premiumAgent
      .post(`/api/v1/auctions/${auctionId}/lots/${lot1.id}/coins`)
      .send({ amount: 3 });
    expect(add3.status).toBe(201);
    expect(add3.body.coins_balance).toBe(7);
    const lot1After3 = add3.body.auction.lots.find((l: { id: number }) => l.id === lot1.id);
    const lot2After3 = add3.body.auction.lots.find((l: { id: number }) => l.id === lot2.id);
    expect(lot1After3.coins_total).toBe(3);
    expect(lot1After3.effective_weight).toBe(10);
    expect(lot2After3.coins_total).toBe(0);
    expect(lot2After3.effective_weight).toBe(10);
    expect(add3.body.auction.total_effective_weight).toBe(20);

    // Admin grants +250 coins to premium user -> new balance 257
    const grantRes = await adminAgent
      .post('/api/v1/admin/grant-coins')
      .send({ user_id: premUserId, amount: 250 });
    expect(grantRes.status).toBe(201);
    expect(grantRes.body.coins_balance).toBe(257);

    // Premium user can now invest 250 coins into lot2 -> weight becomes 250
    const add250 = await premiumAgent
      .post(`/api/v1/auctions/${auctionId}/lots/${lot2.id}/coins`)
      .send({ amount: 250 });
    expect(add250.status).toBe(201);
    expect(add250.body.coins_balance).toBe(7);
    expect(add250.body.auction.total_effective_weight).toBe(260);

    // Regular user CAN also add coins from their own balance to a draft auction lot (but cannot exceed balance or launch)
    const regularAgent = request.agent(app);
    const regRegular = await regularAgent
      .post('/api/v1/auth/register')
      .send({ username: 'weight_regular', password: 'password123' });
    await regularAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    expect(regRegular.status).toBe(201);
    expect(regRegular.body.coins_balance).toBe(10);

    const regularOverBalance = await regularAgent
      .post(`/api/v1/auctions/${auctionId}/lots/${lot1.id}/coins`)
      .send({ amount: 15 });
    expect(regularOverBalance.status).toBe(400);

    const regularAdd10 = await regularAgent
      .post(`/api/v1/auctions/${auctionId}/lots/${lot1.id}/coins`)
      .send({ amount: 10 });
    expect(regularAdd10.status).toBe(201);
    expect(regularAdd10.body.coins_balance).toBe(0);
    expect(regularAdd10.body.auction.total_effective_weight).toBe(263);

    const regularLaunchBlocked = await regularAgent.post(
      `/api/v1/auctions/${auctionId}/launch-and-spin`
    );
    expect(regularLaunchBlocked.status).toBe(403);

    // Launch and spin uses exact weight 263 (13 + 250)
    const spinRes = await premiumAgent.post(`/api/v1/auctions/${auctionId}/launch-and-spin`);
    expect(spinRes.status).toBe(201);
    expect(spinRes.body.total_weight).toBe(263);
  });

  it('поддерживает личные списки «Просмотрено», отзывы нескольких пользователей на один тайтл и «Календарь» с проверкой прав на удаление', async () => {
    const { app } = setupTestEnv();
    const adminAgent = request.agent(app);
    const user1Agent = request.agent(app);
    const user2Agent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'sched_admin', password: 'password123' });
    const regU1 = await user1Agent
      .post('/api/v1/auth/register')
      .send({ username: 'sched_u1', password: 'password123' });
    await user1Agent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    const regU2 = await user2Agent
      .post('/api/v1/auth/register')
      .send({ username: 'sched_u2', password: 'password123' });
    await user2Agent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    const user1Id = regU1.body.id as number;
    const user2Id = regU2.body.id as number;

    // Create a catalog title so we can link it in Watched and Calendar
    const catItem = await user1Agent.post('/api/v1/catalog').send({
      name: 'Бегущий по лезвию',
      media_type: 'movie',
      category: 'movie',
    });
    const titleId = catItem.body.catalog_item.title_id as number;

    // 1. Per-user Watched CRUD, multi-user reviews on the same title & ownership
    const createdWatchedU1 = await user1Agent.post('/api/v1/watched').send({
      title_id: titleId,
      watched_date: '2026-12-06',
      rating: 9,
      notes: 'Отличный атмосферный киберпанк',
    });
    expect(createdWatchedU1.status).toBe(201);
    expect(createdWatchedU1.body.name).toBe('Бегущий по лезвию');
    expect(createdWatchedU1.body.rating).toBe(9);
    const watchedIdU1 = createdWatchedU1.body.id as number;

    // Same user cannot add the same title twice
    const duplicateOwn = await user1Agent.post('/api/v1/watched').send({
      title_id: titleId,
      watched_date: '2026-12-07',
      rating: 8,
    });
    expect(duplicateOwn.status).toBe(409);

    // Another user CAN add the exact same title to their own watched list with their own review
    const createdWatchedU2 = await user2Agent.post('/api/v1/watched').send({
      title_id: titleId,
      watched_date: '2026-12-08',
      rating: 10,
      notes: 'Шедевр визуала и музыки',
    });
    expect(createdWatchedU2.status).toBe(201);
    expect(createdWatchedU2.body.reviews_count).toBe(2);

    // GET /api/v1/watched/users returns public-safe user summaries with watched_count
    const watchedUsers = await user2Agent.get('/api/v1/watched/users');
    expect(watchedUsers.status).toBe(200);
    const u1Summary = watchedUsers.body.find((u: { id: number }) => u.id === user1Id);
    const u2Summary = watchedUsers.body.find((u: { id: number }) => u.id === user2Id);
    expect(u1Summary.watched_count).toBe(1);
    expect(u2Summary.watched_count).toBe(1);
    expect(u1Summary.password_hash).toBeUndefined();

    // Per-user filtering via ?user_id=
    const listU1 = await user2Agent.get(`/api/v1/watched?user_id=${user1Id}`);
    expect(listU1.status).toBe(200);
    expect(listU1.body).toHaveLength(1);
    expect(listU1.body[0].added_by_user_id).toBe(user1Id);
    expect(listU1.body[0].reviews_count).toBe(2);

    const listU2 = await user1Agent.get(`/api/v1/watched?user_id=${user2Id}`);
    expect(listU2.status).toBe(200);
    expect(listU2.body).toHaveLength(1);
    expect(listU2.body[0].added_by_user_id).toBe(user2Id);

    // GET /api/v1/watched/:entryId/reviews returns BOTH users' reviews for that title
    const reviewsRes = await user1Agent.get(`/api/v1/watched/${watchedIdU1}/reviews`);
    expect(reviewsRes.status).toBe(200);
    expect(reviewsRes.body).toHaveLength(2);
    const reviewers = reviewsRes.body.map((r: { added_by_username: string }) => r.added_by_username);
    expect(reviewers).toContain('sched_u1');
    expect(reviewers).toContain('sched_u2');

    // Another regular user cannot delete user1's watched entry
    const forbiddenDelWatched = await user2Agent.delete(`/api/v1/watched/${watchedIdU1}`);
    expect(forbiddenDelWatched.status).toBe(403);

    // Admin can delete it
    const adminDelWatched = await adminAgent.delete(`/api/v1/watched/${watchedIdU1}`);
    expect(adminDelWatched.status).toBe(200);

    // 1b. Watched creation via TMDB vs plain unlinked custom title
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: 990123,
          title: 'Интерстеллар',
          original_title: 'Interstellar',
          overview: 'Путешествие сквозь кротовую нору.',
          poster_path: '/interstellar.jpg',
          backdrop_path: '/interstellar_bg.jpg',
          release_date: '2014-11-05',
          vote_average: 8.4,
          imdb_id: 'tt0816692',
          genres: [{ id: 878, name: 'Фантастика' }],
        }),
        { status: 200 }
      )
    ) as unknown as typeof fetch;
    const tmdbEnv = setupTestEnv(
      new TmdbClient({ apiToken: 'mock-token', fetchFn: mockFetch, retryBaseDelayMs: 5 })
    );
    const tmdbUser = request.agent(tmdbEnv.app);
    await tmdbUser
      .post('/api/v1/auth/register')
      .send({ username: 'tmdb_watcher', password: 'password123' });
    await tmdbUser.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const watchedTmdb = await tmdbUser.post('/api/v1/watched').send({
      tmdb_id: 990123,
      media_type: 'movie',
      watched_date: '2026-12-06',
      rating: 10,
      notes: 'Космическая классика',
    });
    expect(watchedTmdb.status).toBe(201);
    expect(watchedTmdb.body.name).toBe('Интерстеллар');
    expect(watchedTmdb.body.title_id).toBeTypeOf('number');
    expect(watchedTmdb.body.title.tmdb_id).toBe(990123);
    expect(watchedTmdb.body.title.overview).toContain('кротовую нору');

    const watchedPlain = await tmdbUser.post('/api/v1/watched').send({
      name: 'Домашняя короткометражка без TMDB',
      category: 'other',
      watched_date: '2026-12-06',
      rating: 8,
      notes: 'Без привязки к базе фильмов',
    });
    expect(watchedPlain.status).toBe(201);
    expect(watchedPlain.body.name).toBe('Домашняя короткометражка без TMDB');
    // Persisted in shared `titles` catalog without TMDB link, not yet in active lots
    expect(watchedPlain.body.title_id).toBeTypeOf('number');
    expect(watchedPlain.body.title.tmdb_id).toBeNull();
    expect(watchedPlain.body.lot_status).toBe('none');

    // Quick-add from Watched to active Lots
    const promoted = await tmdbUser.post(`/api/v1/watched/${watchedPlain.body.id}/add-lot`);
    expect(promoted.status).toBe(201);
    expect(promoted.body.entry.lot_status).toBe('in_lots');
    expect(promoted.body.catalog_item.title.name).toBe('Домашняя короткометражка без TMDB');

    // Cannot promote again while already in lots
    const promoteAgain = await tmdbUser.post(`/api/v1/watched/${watchedPlain.body.id}/add-lot`);
    expect(promoteAgain.status).toBe(409);

    // After winning an auction, lot_status becomes 'winner' and can be returned as a fresh 0-coin lot
    const tmdbAdmin = request.agent(tmdbEnv.app);
    await tmdbAdmin
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'tmdb_admin', password: 'password123' });
    const tpl = await tmdbAdmin.get('/api/v1/auctions/current');
    await tmdbAdmin
      .post(`/api/v1/auctions/${tpl.body.id}/lots`)
      .send({ catalog_item_id: promoted.body.catalog_item.id, admin_bonus_weight: 0 });
    const winSpin = await tmdbAdmin.post(`/api/v1/auctions/${tpl.body.id}/launch-and-spin`);
    expect(winSpin.status).toBe(201);

    const watchedAfterWin = await tmdbUser.get('/api/v1/watched');
    const wonEntry = watchedAfterWin.body.find(
      (e: { id: number }) => e.id === watchedPlain.body.id
    );
    expect(wonEntry.lot_status).toBe('winner');

    const promoteWinnerReturned = await tmdbUser.post(
      `/api/v1/watched/${watchedPlain.body.id}/add-lot`
    );
    expect(promoteWinnerReturned.status).toBe(201);
    expect(promoteWinnerReturned.body.entry.lot_status).toBe('in_lots');
    expect(promoteWinnerReturned.body.catalog_item.id).not.toBe(promoted.body.catalog_item.id);
    expect(promoteWinnerReturned.body.catalog_item.coins_total).toBe(0);

    // Duplicate promotion while active is still blocked
    const promoteWinnerDuplicate = await tmdbUser.post(
      `/api/v1/watched/${watchedPlain.body.id}/add-lot`
    );
    expect(promoteWinnerDuplicate.status).toBe(409);

    // 2. Calendar CRUD & ownership
    const createdEvent = await user1Agent.post('/api/v1/calendar').send({
      event_date: '2026-12-12',
      event_time: '20:30',
      title: 'Пятничный просмотр',
      title_id: titleId,
      description: 'Собираемся в Discord',
    });
    expect(createdEvent.status).toBe(201);
    expect(createdEvent.body.event_date).toBe('2026-12-12');
    expect(createdEvent.body.event_time).toBe('20:30');
    expect(createdEvent.body.linked_title.name).toBe('Бегущий по лезвию');
    const eventId = createdEvent.body.id as number;

    const listCal = await user2Agent.get('/api/v1/calendar');
    expect(listCal.status).toBe(200);
    expect(listCal.body).toHaveLength(1);

    const forbiddenDelCal = await user2Agent.delete(`/api/v1/calendar/${eventId}`);
    expect(forbiddenDelCal.status).toBe(403);

    const ownerDelCal = await user1Agent.delete(`/api/v1/calendar/${eventId}`);
    expect(ownerDelCal.status).toBe(200);
  });

  it('точно выравнивает угол остановки колеса под верхний указатель (270°)', () => {
    const targetAngle = 45;
    const finalRot = computeTargetRotation(targetAngle, 0, 7);
    expect((targetAngle + finalRot) % 360).toBe(270);

    const targetAngle2 = 312.5;
    const finalRot2 = computeTargetRotation(targetAngle2, 130, 5);
    expect((targetAngle2 + finalRot2) % 360).toBeCloseTo(270, 5);
  });

  it('возвращает добавленные лоты и просмотренные тайтлы в общем каталоге GET /api/v1/titles с кириллическим поиском', async () => {
    const { app } = setupTestEnv();
    const user1 = request.agent(app);
    const user2 = request.agent(app);

    await user1
      .post('/api/v1/auth/register')
      .send({ username: 'cat_u1', password: 'password123' });
    await user1.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    await user2
      .post('/api/v1/auth/register')
      .send({ username: 'cat_u2', password: 'password123' });
    await user2.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    // User 1 adds a lot via "Добавить лот"
    const addedLot = await user1.post('/api/v1/catalog').send({
      name: 'Космическая Одиссея',
      media_type: 'movie',
      category: 'movie',
      why_watch: 'Классика научной фантастики',
    });
    expect(addedLot.status).toBe(201);
    const lotTitleId = addedLot.body.catalog_item.title_id as number;

    // User 1 adds another title via "Просмотрено"
    const addedWatched = await user1.post('/api/v1/watched').send({
      name: 'Акира',
      category: 'anime',
      watched_date: '2026-12-06',
      rating: 10,
    });
    expect(addedWatched.status).toBe(201);

    // Full site catalog lists active lots first, then other catalog titles
    const allTitles = await user2.get('/api/v1/titles');
    expect(allTitles.status).toBe(200);
    expect(allTitles.body).toHaveLength(2);
    expect(allTitles.body[0].id).toBe(lotTitleId);
    expect(allTitles.body[0].lot_status).toBe('in_lots');
    expect(allTitles.body[0].title.why_watch).toBe('Классика научной фантастики');
    expect(allTitles.body[1].title.name).toBe('Акира');
    expect(allTitles.body[1].lot_status).toBe('none');
    expect(allTitles.body[1].category).toBe('anime');

    // Cyrillic case-insensitive search
    const searchRes = await user2.get('/api/v1/titles?q=' + encodeURIComponent('одиссея'));
    expect(searchRes.status).toBe(200);
    expect(searchRes.body).toHaveLength(1);
    expect(searchRes.body[0].id).toBe(lotTitleId);

    // User 2 picks the lot title from site catalog when adding to "Просмотрено"
    const watchedFromCatalog = await user2.post('/api/v1/watched').send({
      title_id: lotTitleId,
      category: 'movie',
      watched_date: '2026-12-06',
      rating: 9,
      notes: 'Отличный фильм!',
    });
    expect(watchedFromCatalog.status).toBe(201);
    expect(watchedFromCatalog.body.title_id).toBe(lotTitleId);
    expect(watchedFromCatalog.body.lot_status).toBe('in_lots');
    expect(watchedFromCatalog.body.title.why_watch).toBe('Классика научной фантастики');

    // User 2 adds "Акира" (from site catalog via title_id) as a lot on "Добавить лот"
    const akiraTitleId = addedWatched.body.title_id as number;
    const akiraLot = await user2.post('/api/v1/catalog').send({
      title_id: akiraTitleId,
      category: 'anime',
      why_watch: 'Культовый киберпанк',
    });
    expect(akiraLot.status).toBe(201);
    expect(akiraLot.body.catalog_item.title_id).toBe(akiraTitleId);
    expect(akiraLot.body.catalog_item.title.why_watch).toBe('Культовый киберпанк');

    // Re-adding an already active lot by title_id or Cyrillic case-variant manual name is blocked (409)
    const dupById = await user1.post('/api/v1/catalog').send({
      title_id: akiraTitleId,
      category: 'anime',
    });
    expect(dupById.status).toBe(409);

    const dupByManualCyrillic = await user1.post('/api/v1/catalog').send({
      name: 'акира',
      category: 'anime',
    });
    expect(dupByManualCyrillic.status).toBe(409);
  });

  it('поддерживает статусы «Список на просмотр», «Смотрю» и «Просмотрено» с переносом тайтлов и проверкой прав', async () => {
    const { app } = setupTestEnv();
    const user1 = request.agent(app);
    const user2 = request.agent(app);

    const reg1 = await user1
      .post('/api/v1/auth/register')
      .send({ username: 'status_u1', password: 'password123' });
    await user1.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    await user2
      .post('/api/v1/auth/register')
      .send({ username: 'status_u2', password: 'password123' });
    await user2.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    const user1Id = reg1.body.id as number;

    // Add a title to "Список на просмотр"
    const planned = await user1.post('/api/v1/watched').send({
      name: 'Дюна: Часть вторая',
      category: 'movie',
      watch_status: 'plan_to_watch',
      notes: 'Хочу посмотреть на выходных',
    });
    expect(planned.status).toBe(201);
    expect(planned.body.watch_status).toBe('plan_to_watch');
    const entryId = planned.body.id as number;

    // Duplicate in the same status is blocked (409)
    const dupSameStatus = await user1.post('/api/v1/watched').send({
      title_id: planned.body.title_id,
      category: 'movie',
      watch_status: 'plan_to_watch',
    });
    expect(dupSameStatus.status).toBe(409);

    // Filter by status returns entry only in plan_to_watch
    const listPlan = await user1.get('/api/v1/watched?status=plan_to_watch');
    expect(listPlan.status).toBe(200);
    expect(listPlan.body).toHaveLength(1);
    expect(listPlan.body[0].id).toBe(entryId);

    const listWatchingEmpty = await user1.get('/api/v1/watched?status=watching');
    expect(listWatchingEmpty.status).toBe(200);
    expect(listWatchingEmpty.body).toHaveLength(0);

    // User counts reflect 1 plan_to_watch, 0 watching, 0 watched
    const users1 = await user1.get('/api/v1/watched/users');
    const u1Counts1 = users1.body.find((u: { id: number }) => u.id === user1Id);
    expect(u1Counts1.plan_to_watch_count).toBe(1);
    expect(u1Counts1.watching_count).toBe(0);
    expect(u1Counts1.watched_count).toBe(0);

    // Non-owner cannot transfer someone else's entry (403)
    const forbiddenMove = await user2
      .patch(`/api/v1/watched/${entryId}`)
      .send({ watch_status: 'watching' });
    expect(forbiddenMove.status).toBe(403);

    // Owner transfers plan_to_watch -> watching
    const movedToWatching = await user1
      .patch(`/api/v1/watched/${entryId}`)
      .send({ watch_status: 'watching' });
    expect(movedToWatching.status).toBe(200);
    expect(movedToWatching.body.watch_status).toBe('watching');

    const listWatchingAfter = await user1.get('/api/v1/watched?status=watching');
    expect(listWatchingAfter.body).toHaveLength(1);
    expect(listWatchingAfter.body[0].id).toBe(entryId);

    // Reviews endpoint only counts watched entries (0 so far)
    const reviewsBeforeWatched = await user1.get(`/api/v1/watched/${entryId}/reviews`);
    expect(reviewsBeforeWatched.status).toBe(200);
    expect(reviewsBeforeWatched.body).toHaveLength(0);

    // Owner transfers watching -> watched with rating, watched_date, and review notes
    const movedToWatched = await user1.patch(`/api/v1/watched/${entryId}`).send({
      watch_status: 'watched',
      watched_date: '2026-12-06',
      rating: 9,
      notes: 'Масштабный звук и картинка',
    });
    expect(movedToWatched.status).toBe(200);
    expect(movedToWatched.body.watch_status).toBe('watched');
    expect(movedToWatched.body.rating).toBe(9);
    expect(movedToWatched.body.notes).toBe('Масштабный звук и картинка');

    const users2 = await user1.get('/api/v1/watched/users');
    const u1Counts2 = users2.body.find((u: { id: number }) => u.id === user1Id);
    expect(u1Counts2.plan_to_watch_count).toBe(0);
    expect(u1Counts2.watching_count).toBe(0);
    expect(u1Counts2.watched_count).toBe(1);

    const reviewsAfterWatched = await user1.get(`/api/v1/watched/${entryId}/reviews`);
    expect(reviewsAfterWatched.status).toBe(200);
    expect(reviewsAfterWatched.body).toHaveLength(1);
    expect(reviewsAfterWatched.body[0].rating).toBe(9);
  });

  it('извлекает сезоны и эпизоды из TMDB/ручного ввода и сохраняет прогресс просмотра по эпизодам с проверкой прав', async () => {
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: 55100,
          name: 'Во все тяжкие',
          original_name: 'Breaking Bad',
          overview: 'История школьного учителя химии.',
          poster_path: '/bb.jpg',
          backdrop_path: '/bb_bg.jpg',
          first_air_date: '2008-01-20',
          vote_average: 8.9,
          number_of_seasons: 2,
          number_of_episodes: 20,
          seasons: [
            { season_number: 0, name: 'Спецвыпуски', episode_count: 5 },
            { season_number: 1, name: 'Сезон 1', episode_count: 7 },
            { season_number: 2, name: 'Сезон 2', episode_count: 13 },
          ],
          genres: [{ id: 18, name: 'Драма' }],
        }),
        { status: 200 }
      )
    ) as unknown as typeof fetch;

    const { app } = setupTestEnv(
      new TmdbClient({ apiToken: 'mock-token', fetchFn: mockFetch, retryBaseDelayMs: 5 })
    );
    const owner = request.agent(app);
    const other = request.agent(app);

    await owner
      .post('/api/v1/auth/register')
      .send({ username: 'ep_owner', password: 'password123' });
    await owner.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    await other
      .post('/api/v1/auth/register')
      .send({ username: 'ep_other', password: 'password123' });
    await other.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    // Add TMDB TV show to "Список на просмотр"
    const created = await owner.post('/api/v1/watched').send({
      tmdb_id: 55100,
      media_type: 'tv',
      category: 'series',
      watch_status: 'plan_to_watch',
    });
    expect(created.status).toBe(201);
    expect(created.body.watched_season).toBe(0);
    expect(created.body.watched_episode).toBe(0);
    // Season 0 specials excluded; seasons 1 and 2 preserved in order
    expect(created.body.title.seasons).toEqual([
      { season_number: 1, name: 'Сезон 1', episode_count: 7 },
      { season_number: 2, name: 'Сезон 2', episode_count: 13 },
    ]);
    const entryId = created.body.id as number;

    // Non-owner cannot change episode progress (403)
    const forbidden = await other
      .patch(`/api/v1/watched/${entryId}`)
      .send({ watched_season: 1, watched_episode: 3 });
    expect(forbidden.status).toBe(403);

    // Invalid negative episode returns 400
    const invalid = await owner
      .patch(`/api/v1/watched/${entryId}`)
      .send({ watched_season: 1, watched_episode: -2 });
    expect(invalid.status).toBe(400);

    // Owner marks stopped at Season 2, Episode 4
    const updated = await owner
      .patch(`/api/v1/watched/${entryId}`)
      .send({ watched_season: 2, watched_episode: 4 });
    expect(updated.status).toBe(200);
    expect(updated.body.watched_season).toBe(2);
    expect(updated.body.watched_episode).toBe(4);

    // Resetting to 0, 0 clears progress cleanly
    const reset = await owner
      .patch(`/api/v1/watched/${entryId}`)
      .send({ watched_season: 0, watched_episode: 0 });
    expect(reset.status).toBe(200);
    expect(reset.body.watched_season).toBe(0);
    expect(reset.body.watched_episode).toBe(0);

    // Manual anime entry with explicit seasons persists seasons array
    const manualAnime = await owner.post('/api/v1/watched').send({
      name: 'Твоё имя: мини-сериал',
      category: 'anime',
      watch_status: 'watching',
      seasons: [{ season_number: 1, episode_count: 12 }],
    });
    expect(manualAnime.status).toBe(201);
    expect(manualAnime.body.title.seasons).toEqual([
      { season_number: 1, name: 'Сезон 1', episode_count: 12 },
    ]);
  });

  it('добавляет тайтлы из вкладок «Смотрю» и «Список на просмотр» в каталог сайта и сохраняет их на диске после перезапуска БД', async () => {
    const fs = await import('fs');
    const os = await import('os');
    const path = await import('path');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-persist-'));
    const dbPath = path.join(tmpDir, 'test_watchlist.db');

    try {
      const mockFetch = vi.fn(async () =>
        new Response(
          JSON.stringify({
            id: 77421,
            name: 'Разделение',
            original_name: 'Severance',
            overview: 'Сотрудники проходят процедуру разделения памяти.',
            poster_path: '/severance.jpg',
            backdrop_path: '/severance_bg.jpg',
            first_air_date: '2022-02-18',
            vote_average: 8.4,
            seasons: [{ season_number: 1, name: 'Сезон 1', episode_count: 9 }],
            genres: [{ id: 18, name: 'Драма' }],
          }),
          { status: 200 }
        )
      ) as unknown as typeof fetch;

      // Boot #1: add titles to "Смотрю" and "Список на просмотр"
      const db1 = createDatabase(dbPath);
      const app1 = createApiApp(db1, {
        tmdbClient: new TmdbClient({ apiToken: 'mock-token', fetchFn: mockFetch, retryBaseDelayMs: 5 }),
      });
      const agent1 = request.agent(app1);

      await agent1
        .post('/api/v1/auth/register')
        .send({ username: 'persist_user', password: 'password123' });
      await agent1.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

      const addedWatching = await agent1.post('/api/v1/watched').send({
        tmdb_id: 77421,
        media_type: 'tv',
        category: 'series',
        watch_status: 'watching',
        notes: 'Отличный первый сезон',
      });
      expect(addedWatching.status).toBe(201);
      expect(addedWatching.body.title_id).toBeTypeOf('number');

      const addedPlan = await agent1.post('/api/v1/watched').send({
        name: 'Прибытие (ручной план)',
        category: 'movie',
        watch_status: 'plan_to_watch',
      });
      expect(addedPlan.status).toBe(201);
      expect(addedPlan.body.title_id).toBeTypeOf('number');

      // Both must immediately appear in site catalog GET /api/v1/titles
      const catalogBeforeRestart = await agent1.get('/api/v1/titles');
      expect(catalogBeforeRestart.status).toBe(200);
      const catalogNamesBefore = catalogBeforeRestart.body.map(
        (t: { title: { name: string } }) => t.title.name
      );
      expect(catalogNamesBefore).toContain('Разделение');
      expect(catalogNamesBefore).toContain('Прибытие (ручной план)');

      // Verify DELETE journal mode flushed directly into main .db file (no uncheckpointed WAL)
      expect(String(db1.pragma('journal_mode', { simple: true })).toLowerCase()).toBe('delete');
      expect(fs.existsSync(`${dbPath}-wal`)).toBe(false);
      expect(fs.existsSync(`${dbPath}-shm`)).toBe(false);

      // Simulate server restart: close DB #1 and open fresh DB #2 + Express app #2
      db1.close();

      const db2 = createDatabase(dbPath);
      const app2 = createApiApp(db2);
      const agent2 = request.agent(app2);

      const loginRes = await agent2
        .post('/api/v1/auth/login')
        .send({ username: 'persist_user', password: 'password123' });
      expect(loginRes.status).toBe(200);

      const watchingAfterRestart = await agent2.get('/api/v1/watched?status=watching');
      expect(watchingAfterRestart.status).toBe(200);
      expect(watchingAfterRestart.body).toHaveLength(1);
      expect(watchingAfterRestart.body[0].name).toBe('Разделение');

      const planAfterRestart = await agent2.get('/api/v1/watched?status=plan_to_watch');
      expect(planAfterRestart.status).toBe(200);
      expect(planAfterRestart.body).toHaveLength(1);
      expect(planAfterRestart.body[0].name).toBe('Прибытие (ручной план)');

      const catalogAfterRestart = await agent2.get('/api/v1/titles');
      expect(catalogAfterRestart.status).toBe(200);
      const catalogNamesAfter = catalogAfterRestart.body.map(
        (t: { title: { name: string } }) => t.title.name
      );
      expect(catalogNamesAfter).toContain('Разделение');
      expect(catalogNamesAfter).toContain('Прибытие (ручной план)');

      db2.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

