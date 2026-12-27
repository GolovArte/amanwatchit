import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import {
  ALL_AUCTION_CATEGORIES,
  GAME_AUCTION_CATEGORIES,
  VIDEO_AUCTION_CATEGORIES,
  buildAuctionCategoriesFromFlags,
  getAuctionContentFlags,
  isCategoryAllowedInAuction,
} from '../src/types/index.ts';

process.env.NODE_ENV = 'test';

describe('Аукцион: чекбоксы «Видео» и «Игры» и правила участия', () => {
  it('корректно вычисляет допуск категорий для режимов Видео, Игры и Видео+Игры', () => {
    const videoOnly = buildAuctionCategoriesFromFlags(true, false);
    expect(videoOnly).toEqual(VIDEO_AUCTION_CATEGORIES);
    expect(getAuctionContentFlags(videoOnly)).toEqual({ video: true, games: false, reading: false });
    expect(isCategoryAllowedInAuction('movie', videoOnly)).toBe(true);
    expect(isCategoryAllowedInAuction('series', videoOnly)).toBe(true);
    expect(isCategoryAllowedInAuction('cartoon', videoOnly)).toBe(true);
    expect(isCategoryAllowedInAuction('anime', videoOnly)).toBe(true);
    expect(isCategoryAllowedInAuction('game', videoOnly)).toBe(false);

    const gamesOnly = buildAuctionCategoriesFromFlags(false, true);
    expect(gamesOnly).toEqual(GAME_AUCTION_CATEGORIES);
    expect(getAuctionContentFlags(gamesOnly)).toEqual({ video: false, games: true, reading: false });
    expect(isCategoryAllowedInAuction('game', gamesOnly)).toBe(true);
    expect(isCategoryAllowedInAuction('movie', gamesOnly)).toBe(false);
    expect(isCategoryAllowedInAuction('series', gamesOnly)).toBe(false);
    expect(isCategoryAllowedInAuction('cartoon', gamesOnly)).toBe(false);
    expect(isCategoryAllowedInAuction('anime', gamesOnly)).toBe(false);

    const both = buildAuctionCategoriesFromFlags(true, true, true);
    expect(both).toEqual(ALL_AUCTION_CATEGORIES);
    expect(getAuctionContentFlags(both)).toEqual({ video: true, games: true, reading: true });
    expect(isCategoryAllowedInAuction('movie', both)).toBe(true);
    expect(isCategoryAllowedInAuction('game', both)).toBe(true);
    expect(isCategoryAllowedInAuction('other', both)).toBe(true);
  });

  it('разрешает управление чекбоксами премиуму, фильтрует лоты, сохраняет базовый вес 10 и обязательность лотов с монетами', async () => {
    const db = createDatabase(':memory:');
    const app = createApiApp(db);

    // Bootstrap admin, premium user, and regular user
    const adminAgent = request.agent(app);
    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'admin_auc', password: 'password123' })
      .expect(201);

    const premiumAgent = request.agent(app);
    const premReg = await premiumAgent
      .post('/api/v1/auth/register-premium')
      .send({ username: 'prem_auc', password: 'password123' })
      .expect(201);
    await premiumAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    expect(premReg.body.premium_active).toBe(false);
    await adminAgent
      .patch(`/api/v1/admin/users/${premReg.body.id}`)
      .send({ premium_active: true })
      .expect(200);

    const regularAgent = request.agent(app);
    await regularAgent
      .post('/api/v1/auth/register')
      .send({ username: 'user_auc', password: 'password123' })
      .expect(201);
    await regularAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    // Create 2 video lots (1 invested, 1 with 0 coins) and 2 game lots (1 invested, 1 with 0 coins)
    const movieInvested = (
      await adminAgent
        .post('/api/v1/catalog')
        .send({ name: 'Интерстеллар', category: 'movie', media_type: 'movie' })
        .expect(201)
    ).body.catalog_item;
    const animeZero = (
      await adminAgent
        .post('/api/v1/catalog')
        .send({ name: 'Стальной алхимик', category: 'anime', media_type: 'tv' })
        .expect(201)
    ).body.catalog_item;
    const gameInvested = (
      await adminAgent
        .post('/api/v1/catalog')
        .send({ name: 'Elden Ring', category: 'game', media_type: 'game' })
        .expect(201)
    ).body.catalog_item;
    const gameZero = (
      await adminAgent
        .post('/api/v1/catalog')
        .send({ name: 'Hollow Knight', category: 'game', media_type: 'game' })
        .expect(201)
    ).body.catalog_item;

    // Invest coins into one movie lot and one game lot
    await regularAgent.post(`/api/v1/catalog/${movieInvested.id}/bet`).send({ amount: 5 }).expect(201);
    await regularAgent.post(`/api/v1/catalog/${gameInvested.id}/bet`).send({ amount: 4 }).expect(201);

    // Get current draft template — defaults to both Video + Games
    const initial = (await premiumAgent.get('/api/v1/auctions/current').expect(200)).body;
    expect(getAuctionContentFlags(initial.categories)).toEqual({ video: true, games: true, reading: true });
    // Both invested lots (video + game) are mandatory when both checkboxes are enabled
    expect(initial.mandatory_missing_catalog_item_ids.sort()).toEqual(
      [movieInvested.id, gameInvested.id].sort()
    );

    // Regular user cannot toggle checkboxes (403)
    await regularAgent
      .patch(`/api/v1/auctions/${initial.id}`)
      .send({ categories: GAME_AUCTION_CATEGORIES })
      .expect(403);

    // Cannot disable both checkboxes (400)
    await premiumAgent
      .patch(`/api/v1/auctions/${initial.id}`)
      .send({ categories: [] })
      .expect(400);

    // 1) Enable ONLY "Видео" (uncheck "Игры")
    const videoOnlyRes = (
      await premiumAgent
        .patch(`/api/v1/auctions/${initial.id}`)
        .send({ categories: VIDEO_AUCTION_CATEGORIES })
        .expect(200)
    ).body;
    expect(getAuctionContentFlags(videoOnlyRes.categories)).toEqual({ video: true, games: false, reading: false });
    // Only the invested movie lot is mandatory; game invested lot is NOT mandatory
    expect(videoOnlyRes.mandatory_missing_catalog_item_ids).toEqual([movieInvested.id]);

    // Adding a game lot must be rejected in Video-only mode
    await premiumAgent
      .post(`/api/v1/auctions/${initial.id}/lots`)
      .send({ catalog_item_id: gameZero.id })
      .expect(400);

    // Adding a 0-coin anime lot succeeds with base weight 10
    const withAnime = (
      await premiumAgent
        .post(`/api/v1/auctions/${initial.id}/lots`)
        .send({ catalog_item_id: animeZero.id })
        .expect(201)
    ).body;
    expect(withAnime.lots).toHaveLength(1);
    expect(withAnime.lots[0].effective_weight).toBe(10);

    // Launching fails while invested movie lot is missing
    await premiumAgent.post(`/api/v1/auctions/${initial.id}/start`).expect(400);

    // Add mandatory video lot
    await premiumAgent.post(`/api/v1/auctions/${initial.id}/lots/mandatory`).expect(200);

    // 2) Switch to ONLY "Игры" — previously added video lots must be pruned automatically!
    const gamesOnlyRes = (
      await premiumAgent
        .patch(`/api/v1/auctions/${initial.id}`)
        .send({ categories: GAME_AUCTION_CATEGORIES })
        .expect(200)
    ).body;
    expect(getAuctionContentFlags(gamesOnlyRes.categories)).toEqual({ video: false, games: true, reading: false });
    expect(gamesOnlyRes.lots).toHaveLength(0);
    // Only the invested game lot is mandatory now
    expect(gamesOnlyRes.mandatory_missing_catalog_item_ids).toEqual([gameInvested.id]);

    // Adding a movie lot must be rejected in Games-only mode
    await premiumAgent
      .post(`/api/v1/auctions/${initial.id}/lots`)
      .send({ catalog_item_id: movieInvested.id })
      .expect(400);

    // Adding 0-coin game lot gets base weight 10
    const withGameZero = (
      await premiumAgent
        .post(`/api/v1/auctions/${initial.id}/lots`)
        .send({ catalog_item_id: gameZero.id })
        .expect(201)
    ).body;
    expect(withGameZero.lots[0].effective_weight).toBe(10);

    // Launching fails while invested game lot is missing
    await premiumAgent.post(`/api/v1/auctions/${initial.id}/start`).expect(400);

    // Add mandatory game lot (4 coins -> min base weight 10) + 0-coin game (base weight 10) => total weight 20
    const readyGamesAuction = (
      await premiumAgent.post(`/api/v1/auctions/${initial.id}/lots/mandatory`).expect(200)
    ).body;
    expect(readyGamesAuction.mandatory_missing_catalog_item_ids).toEqual([]);
    expect(readyGamesAuction.total_effective_weight).toBe(20);

    // Launch & spin Games-only auction succeeds and winner is a game!
    const spin = (
      await premiumAgent.post(`/api/v1/auctions/${initial.id}/launch-and-spin`).expect(201)
    ).body;
    expect(spin.winner_category).toBe('game');
  });
});
