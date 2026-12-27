import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { GAME_AUCTION_CATEGORIES, VIDEO_AUCTION_CATEGORIES } from '../src/types/index.ts';

process.env.NODE_ENV = 'test';

describe('Повторное участие победителей аукциона', () => {
  it('позволяет обычному пользователю вернуть победителя из /winners и из «Добавить лот» с 0 монет, сохраняя историю прошлых ставок и побед', async () => {
    const db = createDatabase(':memory:');
    const app = createApiApp(db);

    const adminAgent = request.agent(app);
    const userAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'wr_admin', password: 'password123' })
      .expect(201);
    await userAgent
      .post('/api/v1/auth/register')
      .send({ username: 'wr_user', password: 'password123' })
      .expect(201);
    await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    // 1. Add a series and a game, invest coins in the series, and let it win Auction #1
    const addSeries = await userAgent.post('/api/v1/catalog').send({
      name: 'Во все тяжкие',
      media_type: 'series',
      category: 'series',
    });
    expect(addSeries.status).toBe(201);
    const round1CatalogItemId = addSeries.body.catalog_item.id as number;
    const seriesTitleId = addSeries.body.catalog_item.title.id as number;

    const addGame = await userAgent.post('/api/v1/catalog').send({
      name: 'Hades II',
      media_type: 'game',
      category: 'game',
    });
    expect(addGame.status).toBe(201);
    const gameRound1Id = addGame.body.catalog_item.id as number;
    const gameTitleId = addGame.body.catalog_item.title.id as number;

    const bet1 = await userAgent
      .post(`/api/v1/catalog/${round1CatalogItemId}/bet`)
      .send({ amount: 7 });
    expect(bet1.status).toBe(201);
    expect(bet1.body.catalog_item.coins_total).toBe(7);

    // Auction #1: video only -> series wins
    const tpl1 = await adminAgent.get('/api/v1/auctions/current');
    await adminAgent
      .patch(`/api/v1/auctions/${tpl1.body.id}`)
      .send({ categories: VIDEO_AUCTION_CATEGORIES })
      .expect(200);
    await adminAgent
      .post(`/api/v1/auctions/${tpl1.body.id}/lots`)
      .send({ catalog_item_id: round1CatalogItemId, admin_bonus_weight: 0 })
      .expect(201);
    const spin1 = await adminAgent.post(`/api/v1/auctions/${tpl1.body.id}/launch-and-spin`);
    expect(spin1.status).toBe(201);
    expect(spin1.body.result_payload.winner.catalog_item_id).toBe(round1CatalogItemId);

    // Auction #2: games only -> game wins
    const tplGame = await adminAgent.get('/api/v1/auctions/current');
    await adminAgent
      .patch(`/api/v1/auctions/${tplGame.body.id}`)
      .send({ categories: GAME_AUCTION_CATEGORIES })
      .expect(200);
    await adminAgent
      .post(`/api/v1/auctions/${tplGame.body.id}/lots`)
      .send({ catalog_item_id: gameRound1Id, admin_bonus_weight: 0 })
      .expect(201);
    const spinGame = await adminAgent.post(`/api/v1/auctions/${tplGame.body.id}/launch-and-spin`);
    expect(spinGame.status).toBe(201);
    expect(spinGame.body.result_payload.winner.catalog_item_id).toBe(gameRound1Id);

    // Check /winners before returning
    const winnersBefore = await userAgent.get('/api/v1/winners');
    expect(winnersBefore.status).toBe(200);
    expect(winnersBefore.body).toHaveLength(2);
    const seriesWinBefore = winnersBefore.body.find(
      (w: { title: { id: number } }) => w.title.id === seriesTitleId
    );
    expect(seriesWinBefore.is_currently_in_lots).toBe(false);
    expect(seriesWinBefore.active_catalog_item_id).toBeNull();
    expect(seriesWinBefore.title_win_count).toBe(1);
    expect(seriesWinBefore.effective_weight).toBe(10);

    // Check /titles shows lot_status = 'winner' and win_count = 1
    const siteTitlesBefore = await userAgent.get('/api/v1/titles');
    const seriesSiteBefore = siteTitlesBefore.body.find(
      (t: { id: number }) => t.id === seriesTitleId
    );
    expect(seriesSiteBefore.lot_status).toBe('winner');
    expect(seriesSiteBefore.win_count).toBe(1);

    // 2. Regular user returns series via POST /api/v1/winners/:titleId/return
    const returnedSeries = await userAgent
      .post(`/api/v1/winners/${seriesTitleId}/return`)
      .send({ category: 'series' });
    expect(returnedSeries.status).toBe(201);
    const round2CatalogItemId = returnedSeries.body.catalog_item.id as number;
    expect(round2CatalogItemId).not.toBe(round1CatalogItemId);
    expect(returnedSeries.body.catalog_item.coins_total).toBe(0);
    expect(returnedSeries.body.catalog_item.status).toBe('active');
    expect(returnedSeries.body.catalog_item.has_won).toBe(false);
    expect(returnedSeries.body.catalog_item.win_count).toBe(1);

    // 3. Regular user returns game via POST /api/v1/catalog (Add Lot flow)
    const returnedGame = await userAgent.post('/api/v1/catalog').send({
      title_id: gameTitleId,
      category: 'game',
    });
    expect(returnedGame.status).toBe(201);
    expect(returnedGame.body.catalog_item.id).not.toBe(gameRound1Id);
    expect(returnedGame.body.catalog_item.coins_total).toBe(0);
    expect(returnedGame.body.catalog_item.win_count).toBe(1);

    // 4. Duplicate return / add while active is blocked with 409
    const dupReturn = await userAgent
      .post(`/api/v1/winners/${seriesTitleId}/return`)
      .send({ category: 'series' });
    expect(dupReturn.status).toBe(409);

    const dupAddCatalog = await userAgent.post('/api/v1/catalog').send({
      title_id: seriesTitleId,
      category: 'series',
    });
    expect(dupAddCatalog.status).toBe(409);

    // 5. While active, /winners reflects is_currently_in_lots: true and /titles shows in_lots
    const winnersWhileActive = await userAgent.get('/api/v1/winners');
    const seriesWinActive = winnersWhileActive.body.find(
      (w: { title: { id: number } }) => w.title.id === seriesTitleId
    );
    expect(seriesWinActive.is_currently_in_lots).toBe(true);
    expect(seriesWinActive.active_catalog_item_id).toBe(round2CatalogItemId);

    const siteTitlesWhileActive = await userAgent.get('/api/v1/titles');
    const seriesSiteActive = siteTitlesWhileActive.body.find(
      (t: { id: number }) => t.id === seriesTitleId
    );
    expect(seriesSiteActive.lot_status).toBe('in_lots');
    expect(seriesSiteActive.win_count).toBe(1);
    expect(seriesSiteActive.coins_total).toBe(0);

    // 6. Historical round #1 bets are preserved and isolated from round #2 bets
    const round1Bets = await userAgent.get(`/api/v1/catalog/${round1CatalogItemId}/bets`);
    expect(round1Bets.status).toBe(200);
    expect(round1Bets.body).toHaveLength(1);
    expect(round1Bets.body[0].amount).toBe(7);

    const round2Bets = await userAgent.get(`/api/v1/catalog/${round2CatalogItemId}/bets`);
    expect(round2Bets.status).toBe(200);
    expect(round2Bets.body).toHaveLength(0);

    // 7. Returned series participates at 0 coins (base weight 10) and wins a 2nd time!
    const tpl2 = await adminAgent.get('/api/v1/auctions/current');
    await adminAgent
      .patch(`/api/v1/auctions/${tpl2.body.id}`)
      .send({ categories: VIDEO_AUCTION_CATEGORIES })
      .expect(200);
    const addRound2ToAuction = await adminAgent
      .post(`/api/v1/auctions/${tpl2.body.id}/lots`)
      .send({ catalog_item_id: round2CatalogItemId, admin_bonus_weight: 0 });
    expect(addRound2ToAuction.status).toBe(201);
    expect(addRound2ToAuction.body.lots[0].effective_weight).toBe(10);

    const spin2 = await adminAgent.post(`/api/v1/auctions/${tpl2.body.id}/launch-and-spin`);
    expect(spin2.status).toBe(201);
    expect(spin2.body.result_payload.winner.catalog_item_id).toBe(round2CatalogItemId);

    // 8. Both wins are recorded in /winners with title_win_count === 2 and distinct auction/catalog IDs
    const winnersFinal = await userAgent.get('/api/v1/winners');
    const seriesWins = winnersFinal.body.filter(
      (w: { title: { id: number } }) => w.title.id === seriesTitleId
    );
    expect(seriesWins).toHaveLength(2);
    expect(seriesWins[0].title_win_count).toBe(2);
    expect(seriesWins[1].title_win_count).toBe(2);
    expect(seriesWins[0].is_currently_in_lots).toBe(false);
    expect(seriesWins[1].is_currently_in_lots).toBe(false);
    const wonCatalogIds = new Set(
      seriesWins.map((w: { catalog_item_id: number }) => w.catalog_item_id)
    );
    expect(wonCatalogIds.has(round1CatalogItemId)).toBe(true);
    expect(wonCatalogIds.has(round2CatalogItemId)).toBe(true);

    const siteTitlesFinal = await userAgent.get('/api/v1/titles');
    const seriesSiteFinal = siteTitlesFinal.body.find(
      (t: { id: number }) => t.id === seriesTitleId
    );
    expect(seriesSiteFinal.lot_status).toBe('winner');
    expect(seriesSiteFinal.win_count).toBe(2);

    db.close();
  });
});
