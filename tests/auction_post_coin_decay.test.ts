import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, type AppDatabase } from '../server/db/database.ts';
import type { IgdbClient } from '../server/integrations/igdbClient.ts';
import type { TmdbClient } from '../server/integrations/tmdbClient.ts';
import { computePostAuctionDecayedCoins } from '../server/services/auctionService.ts';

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

describe('Уменьшение монет (-25%, округление вверх) у невыигравших лотов после аукциона', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
  });

  it('корректно вычисляет остаток монет (-25% с округлением вверх) и не трогает 0', () => {
    expect(computePostAuctionDecayedCoins(0)).toBe(0);
    expect(computePostAuctionDecayedCoins(1)).toBe(1);
    expect(computePostAuctionDecayedCoins(3)).toBe(3);
    expect(computePostAuctionDecayedCoins(4)).toBe(3);
    expect(computePostAuctionDecayedCoins(5)).toBe(4);
    expect(computePostAuctionDecayedCoins(10)).toBe(8);
    expect(computePostAuctionDecayedCoins(15)).toBe(12);
    expect(computePostAuctionDecayedCoins(20)).toBe(15);
    expect(computePostAuctionDecayedCoins(25)).toBe(19);
    expect(computePostAuctionDecayedCoins(100)).toBe(75);
  });

  it('уменьшает монеты только у проигравших лотов-участников с монетами после финала выбывания, не трогая 0-монетные и неучаствующие тайтлы', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const adminAgent = request.agent(app);

    const adminRes = await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'DecayAdmin', password: 'password123' })
      .expect(201);

    // Grant plenty of coins for deterministic test bets
    await adminAgent
      .post('/api/v1/admin/grant-coins')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ user_id: adminRes.body.id, amount: 500 })
      .expect(201);

    // Create 3 participating movie catalog items + 1 non-participating game item
    const movieA = await adminAgent
      .post('/api/v1/catalog')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Movie A (10 coins)', category: 'movie' })
      .expect(201);
    const movieB = await adminAgent
      .post('/api/v1/catalog')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Movie B (25 coins)', category: 'movie' })
      .expect(201);
    const movieC = await adminAgent
      .post('/api/v1/catalog')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Movie C (0 coins)', category: 'movie' })
      .expect(201);
    const gameOutside = await adminAgent
      .post('/api/v1/catalog')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Game Outside (40 coins)', category: 'game', media_type: 'game' })
      .expect(201);

    const idA: number = movieA.body.catalog_item.id;
    const idB: number = movieB.body.catalog_item.id;
    const idC: number = movieC.body.catalog_item.id;
    const idGame: number = gameOutside.body.catalog_item.id;

    // Place bets: A=10, B=25, C=0, GameOutside=40
    await adminAgent
      .post(`/api/v1/catalog/${idA}/bet`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ amount: 10 })
      .expect(201);
    await adminAgent
      .post(`/api/v1/catalog/${idB}/bet`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ amount: 25 })
      .expect(201);
    await adminAgent
      .post(`/api/v1/catalog/${idGame}/bet`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ amount: 40 })
      .expect(201);

    // Create a video-only elimination auction with A, B, C (GameOutside does NOT participate)
    const createdAuction = await adminAgent
      .post('/api/v1/auctions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Киноаукцион на выбывание',
        categories: ['movie', 'series', 'cartoon', 'anime'],
        auction_type: 'elimination',
      })
      .expect(201);
    const auctionId: number = createdAuction.body.id;

    for (const itemId of [idA, idB, idC]) {
      await adminAgent
        .post(`/api/v1/auctions/${auctionId}/lots`)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ catalog_item_id: itemId })
        .expect(201);
    }

    await adminAgent
      .post(`/api/v1/auctions/${auctionId}/start`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(200);

    // Round 1 (not final): coins must NOT decay yet
    const round1 = await adminAgent
      .post(`/api/v1/auctions/${auctionId}/spin`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);
    expect(round1.body.is_final).toBe(false);

    const midCatalog = await adminAgent.get('/api/v1/catalog?include_archived=true').expect(200);
    const midById = new Map<number, { coins_total: number; status: string }>(
      midCatalog.body.map((c: { id: number; coins_total: number; status: string }) => [c.id, c])
    );
    expect(midById.get(idA)?.coins_total).toBe(10);
    expect(midById.get(idB)?.coins_total).toBe(25);
    expect(midById.get(idC)?.coins_total).toBe(0);
    expect(midById.get(idGame)?.coins_total).toBe(40);

    // Round 2 (final): auction completes and applies -25% (ceil) to losing participating lots with coins
    const round2 = await adminAgent
      .post(`/api/v1/auctions/${auctionId}/spin`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);
    expect(round2.body.is_final).toBe(true);

    const winnerCatalogItemId: number = round2.body.result_payload.winner.catalog_item_id;

    const finalCatalog = await adminAgent.get('/api/v1/catalog?include_archived=true').expect(200);
    const finalById = new Map<number, { coins_total: number; status: string }>(
      finalCatalog.body.map((c: { id: number; coins_total: number; status: string }) => [c.id, c])
    );

    // Winner keeps original coins & is archived; losing lots with coins are decayed (-25% ceil)
    if (winnerCatalogItemId === idA) {
      expect(finalById.get(idA)).toMatchObject({ status: 'archived', coins_total: 10 });
      expect(finalById.get(idB)).toMatchObject({ status: 'active', coins_total: 19 });
      expect(finalById.get(idC)).toMatchObject({ status: 'active', coins_total: 0 });
    } else if (winnerCatalogItemId === idB) {
      expect(finalById.get(idA)).toMatchObject({ status: 'active', coins_total: 8 });
      expect(finalById.get(idB)).toMatchObject({ status: 'archived', coins_total: 25 });
      expect(finalById.get(idC)).toMatchObject({ status: 'active', coins_total: 0 });
    } else {
      expect(winnerCatalogItemId).toBe(idC);
      expect(finalById.get(idA)).toMatchObject({ status: 'active', coins_total: 8 });
      expect(finalById.get(idB)).toMatchObject({ status: 'active', coins_total: 19 });
      expect(finalById.get(idC)).toMatchObject({ status: 'archived', coins_total: 0 });
    }

    // Non-participating game title with 40 coins is completely untouched
    expect(finalById.get(idGame)).toMatchObject({ status: 'active', coins_total: 40 });

    // Historical completed auction snapshot still shows original coins_total (10, 25, 0)
    const completedAuction = await adminAgent.get(`/api/v1/auctions/${auctionId}`).expect(200);
    const histByCatalogId = new Map<number, number>(
      completedAuction.body.lots.map((l: { catalog_item_id: number; coins_total: number }) => [
        l.catalog_item_id,
        l.coins_total,
      ])
    );
    expect(histByCatalogId.get(idA)).toBe(10);
    expect(histByCatalogId.get(idB)).toBe(25);
    expect(histByCatalogId.get(idC)).toBe(0);
  });
});
