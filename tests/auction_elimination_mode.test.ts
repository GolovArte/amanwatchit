import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { getAuctionModeEngine, type ModeLotInput } from '../server/services/auctionModes.ts';
import {
  AUCTION_MODES,
  DEFAULT_AUCTION_TYPE,
  isValidAuctionType,
} from '../src/types/index.ts';

process.env.NODE_ENV = 'test';

function setupEnv() {
  const db = createDatabase(':memory:');
  const app = createApiApp(db);
  return { db, app };
}

describe('Типы аукциона и базовое колесо на выбывание', () => {
  it('регистрирует колесо на выбывание как базовый режим и валидирует доступные типы', () => {
    expect(DEFAULT_AUCTION_TYPE).toBe('elimination');
    expect(AUCTION_MODES.map((m) => m.id)).toContain('elimination');
    expect(AUCTION_MODES.map((m) => m.id)).toContain('classic');
    expect(isValidAuctionType('elimination')).toBe(true);
    expect(isValidAuctionType('classic')).toBe(true);
    expect(isValidAuctionType('unknown_wheel')).toBe(false);
  });

  it('по умолчанию создаёт шаблон и новые аукционы с типом elimination и разрешает переключение только в черновике', async () => {
    const { app } = setupEnv();
    const adminAgent = request.agent(app);
    const premiumAgent = request.agent(app);
    const userAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'mode_admin', password: 'password123' })
      .expect(201);
    const premReg = await premiumAgent
      .post('/api/v1/auth/register-premium')
      .send({ username: 'mode_prem', password: 'password123' })
      .expect(201);
    await premiumAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    expect(premReg.body.premium_active).toBe(false);
    await adminAgent
      .patch(`/api/v1/admin/users/${premReg.body.id}`)
      .send({ premium_active: true })
      .expect(200);
    await userAgent
      .post('/api/v1/auth/register')
      .send({ username: 'mode_user', password: 'password123' })
      .expect(201);
    await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    // Current draft template defaults to elimination
    const current = (await userAgent.get('/api/v1/auctions/current').expect(200)).body;
    expect(current.auction_type).toBe('elimination');

    // Regular user cannot switch auction_type
    await userAgent
      .patch(`/api/v1/auctions/${current.id}`)
      .send({ auction_type: 'classic' })
      .expect(403);

    // Invalid auction_type is rejected with 400
    await premiumAgent
      .patch(`/api/v1/auctions/${current.id}`)
      .send({ auction_type: 'battle_royale_v99' })
      .expect(400);

    // Premium user switches draft template to classic and back to elimination
    const switchedToClassic = (
      await premiumAgent
        .patch(`/api/v1/auctions/${current.id}`)
        .send({ auction_type: 'classic' })
        .expect(200)
    ).body;
    expect(switchedToClassic.auction_type).toBe('classic');

    const switchedBack = (
      await adminAgent
        .patch(`/api/v1/auctions/${current.id}`)
        .send({ auction_type: 'elimination' })
        .expect(200)
    ).body;
    expect(switchedBack.auction_type).toBe('elimination');

    // Direct POST /auctions without auction_type defaults to elimination
    const createdDefault = (
      await adminAgent
        .post('/api/v1/auctions')
        .send({ name: 'Аукцион по умолчанию', categories: ['movie'] })
        .expect(201)
    ).body;
    expect(createdDefault.auction_type).toBe('elimination');

    // Direct POST /auctions with explicit classic
    const createdClassic = (
      await adminAgent
        .post('/api/v1/auctions')
        .send({ name: 'Классический вечер', categories: ['movie'], auction_type: 'classic' })
        .expect(201)
    ).body;
    expect(createdClassic.auction_type).toBe('classic');
  });

  it('проводит многораундовый аукцион на выбывание для 4 лотов: выбывает по 1 лоту до последнего победителя и инвертирует веса', async () => {
    const { app } = setupEnv();
    const adminAgent = request.agent(app);
    const userAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'elim_admin', password: 'password123' })
      .expect(201);
    const regUser = (
      await userAgent
        .post('/api/v1/auth/register')
        .send({ username: 'elim_user', password: 'password123' })
        .expect(201)
    ).body;
      await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');
    await adminAgent
      .post('/api/v1/admin/grant-coins')
      .send({ user_id: regUser.id, amount: 200 })
      .expect(201);

    const createLot = async (name: string) => {
      const res = await adminAgent
        .post('/api/v1/catalog')
        .send({ name, category: 'movie', media_type: 'movie' })
        .expect(201);
      return res.body.catalog_item.id as number;
    };

    const idA = await createLot('Фильм А (100 Е)');
    const idB = await createLot('Фильм Б (50 Е)');
    const idC = await createLot('Фильм В (10 Е)');
    const idD = await createLot('Фильм Г (0 Е)');

    await userAgent.post(`/api/v1/catalog/${idA}/bet`).send({ amount: 100 }).expect(201);
    await userAgent.post(`/api/v1/catalog/${idB}/bet`).send({ amount: 50 }).expect(201);
    await userAgent.post(`/api/v1/catalog/${idC}/bet`).send({ amount: 10 }).expect(201);

    const tpl = (await adminAgent.get('/api/v1/auctions/current').expect(200)).body;
    expect(tpl.auction_type).toBe('elimination');

    for (const itemId of [idA, idB, idC, idD]) {
      await adminAgent
        .post(`/api/v1/auctions/${tpl.id}/lots`)
        .send({ catalog_item_id: itemId, admin_bonus_weight: 0 })
        .expect(201);
    }

    // Verify inverse wheel probabilities: higher coins => smaller elimination probability
    const beforeLaunch = (await adminAgent.get(`/api/v1/auctions/${tpl.id}`).expect(200)).body;
    const lotA = beforeLaunch.lots.find((l: { catalog_item_id: number }) => l.catalog_item_id === idA);
    const lotB = beforeLaunch.lots.find((l: { catalog_item_id: number }) => l.catalog_item_id === idB);
    const lotC = beforeLaunch.lots.find((l: { catalog_item_id: number }) => l.catalog_item_id === idC);
    const lotD = beforeLaunch.lots.find((l: { catalog_item_id: number }) => l.catalog_item_id === idD);

    expect(lotA.wheel_probability).toBeLessThan(lotB.wheel_probability);
    expect(lotB.wheel_probability).toBeLessThan(lotC.wheel_probability);
    expect(lotC.wheel_probability).toBeCloseTo(lotD.wheel_probability, 5); // both effective_weight 10

    const eliminatedCatalogIds: number[] = [];

    // Round 1: 4 -> 3 lots remaining (status stays active!)
    const round1 = (
      await adminAgent.post(`/api/v1/auctions/${tpl.id}/launch-and-spin`).expect(201)
    ).body;
    expect(round1.is_final).toBe(false);
    expect(round1.round_number).toBe(1);
    expect(round1.remaining_lots_count).toBe(3);
    expect(round1.eliminated_lot_id).toBeTypeOf('number');
    expect(round1.winner_lot_id).toBeNull();
    eliminatedCatalogIds.push(round1.result_payload.eliminated.catalog_item_id);

    // Switching auction_type while active is forbidden (409)
    await adminAgent
      .patch(`/api/v1/auctions/${tpl.id}`)
      .send({ auction_type: 'classic' })
      .expect(409);

    // Current template stays on the same active auction mid-elimination
    const mid1 = (await userAgent.get('/api/v1/auctions/current').expect(200)).body;
    expect(mid1.id).toBe(tpl.id);
    expect(mid1.status).toBe('active');
    expect(mid1.remaining_lots_count).toBe(3);
    expect(mid1.eliminated_lots_count).toBe(1);
    expect(mid1.rounds).toHaveLength(1);

    // Round 2: 3 -> 2 lots remaining (status stays active!)
    const round2 = (
      await adminAgent.post(`/api/v1/auctions/${tpl.id}/launch-and-spin`).expect(201)
    ).body;
    expect(round2.is_final).toBe(false);
    expect(round2.round_number).toBe(2);
    expect(round2.remaining_lots_count).toBe(2);
    expect(round2.eliminated_lot_id).toBeTypeOf('number');
    expect(round2.winner_lot_id).toBeNull();
    eliminatedCatalogIds.push(round2.result_payload.eliminated.catalog_item_id);

    // Round 3 (final): 2 -> 1 survivor automatically wins and completes the auction!
    const round3 = (
      await adminAgent.post(`/api/v1/auctions/${tpl.id}/launch-and-spin`).expect(201)
    ).body;
    expect(round3.is_final).toBe(true);
    expect(round3.round_number).toBe(3);
    expect(round3.remaining_lots_count).toBe(1);
    expect(round3.eliminated_lot_id).toBeTypeOf('number');
    expect(round3.winner_lot_id).toBeTypeOf('number');
    expect(round3.winner_lot_id).not.toBe(round3.eliminated_lot_id);
    eliminatedCatalogIds.push(round3.result_payload.eliminated.catalog_item_id);

    const winnerCatalogId = round3.result_payload.winner.catalog_item_id as number;
    expect(eliminatedCatalogIds).toHaveLength(3);
    expect(new Set(eliminatedCatalogIds).size).toBe(3);
    expect(eliminatedCatalogIds).not.toContain(winnerCatalogId);

    // Further spin is rejected (409)
    await adminAgent.post(`/api/v1/auctions/${tpl.id}/spin`).expect(409);

    // Completed auction has 3 persisted rounds and immutable final spin
    const completed = (await userAgent.get(`/api/v1/auctions/${tpl.id}`).expect(200)).body;
    expect(completed.status).toBe('completed');
    expect(completed.rounds).toHaveLength(3);
    expect(completed.spin.winner_lot_id).toBe(round3.winner_lot_id);

    // Winner is archived from catalog; all 3 eliminated lots remain active in catalog!
    const activeCatalog = (await userAgent.get('/api/v1/catalog').expect(200)).body;
    const activeIds = activeCatalog.map((i: { id: number }) => i.id);
    expect(activeIds).not.toContain(winnerCatalogId);
    for (const elimId of eliminatedCatalogIds) {
      expect(activeIds).toContain(elimId);
    }

    // Winner appears in /winners
    const winners = (await userAgent.get('/api/v1/winners').expect(200)).body;
    expect(winners.some((w: { catalog_item_id: number }) => w.catalog_item_id === winnerCatalogId)).toBe(true);

    // Next GET /auctions/current creates a brand-new empty elimination template
    const nextTemplate = (await userAgent.get('/api/v1/auctions/current').expect(200)).body;
    expect(nextTemplate.id).not.toBe(tpl.id);
    expect(nextTemplate.status).toBe('draft');
    expect(nextTemplate.auction_type).toBe('elimination');
    expect(nextTemplate.lots).toHaveLength(0);
  });

  it('корректно мигрирует старую SQLite БД без auction_type и elimination_order', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-legacy-db-'));
    const dbPath = path.join(tmpDir, 'legacy.db');
    try {
      const legacyDb = new Database(dbPath);
      legacyDb.pragma('foreign_keys = ON');
      legacyDb.exec(`
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT NOT NULL UNIQUE COLLATE NOCASE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'premium', 'admin')),
          premium_active INTEGER NOT NULL DEFAULT 1,
          coins_balance INTEGER NOT NULL DEFAULT 0,
          is_active INTEGER NOT NULL DEFAULT 1,
          terms_accepted_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE auctions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          categories TEXT NOT NULL DEFAULT '["movie"]',
          status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'completed')),
          created_by_admin_id INTEGER NOT NULL REFERENCES users(id),
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          completed_at TEXT
        );
        CREATE TABLE auction_lots (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          auction_id INTEGER NOT NULL REFERENCES auctions(id),
          catalog_item_id INTEGER NOT NULL,
          coins_total INTEGER NOT NULL DEFAULT 0,
          admin_bonus_weight INTEGER NOT NULL DEFAULT 0,
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO users (username, password_hash, role) VALUES ('legacy_admin', 'hash', 'admin');
        INSERT INTO auctions (name, categories, status, created_by_admin_id) VALUES ('Прошлый классический', '["movie"]', 'completed', 1);
        INSERT INTO auctions (name, categories, status, created_by_admin_id) VALUES ('Открытый черновик', '["movie"]', 'draft', 1);
      `);
      legacyDb.close();

      const migratedDb = createDatabase(dbPath);
      try {
        const rows = migratedDb
          .prepare('SELECT name, status, auction_type FROM auctions ORDER BY id ASC')
          .all() as Array<{ name: string; status: string; auction_type: string }>;

        expect(rows[0].auction_type).toBe('classic'); // historical completed auction preserved as classic
        expect(rows[1].auction_type).toBe('elimination'); // open draft upgraded to new default

        const lotCols = migratedDb
          .prepare('PRAGMA table_info(auction_lots)')
          .all() as Array<{ name: string }>;
        expect(lotCols.some((c) => c.name === 'elimination_order')).toBe(true);
        expect(lotCols.some((c) => c.name === 'eliminated_at')).toBe(true);

        const roundsTable = migratedDb
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'auction_spin_rounds'")
          .get();
        expect(roundsTable).toBeTruthy();
      } finally {
        migratedDb.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('гарантирует математически честный итоговый шанс победы w_i / sum(w) в многораундовом режиме на выбывание', () => {
    const engine = getAuctionModeEngine('elimination');

    const computeExactWinProbs = (weights: number[]): number[] => {
      const n = weights.length;
      if (n === 1) return [1];

      const lots: ModeLotInput[] = weights.map((w, idx) => ({
        lot_id: idx + 1,
        catalog_item_id: idx + 1,
        title_id: idx + 1,
        title_name: `Lot ${idx + 1}`,
        poster_url: null,
        category: 'movie',
        coins_total: w,
        admin_bonus_weight: 0,
        effective_weight: w,
      }));
      const wheelWeights = engine.computeWheelWeights(lots);
      const totalWheel = lots.reduce((sum, l) => sum + (wheelWeights.get(l.lot_id) ?? 0), 0);

      const totals = new Array<number>(n).fill(0);
      for (let elimIdx = 0; elimIdx < n; elimIdx += 1) {
        const pElim = (wheelWeights.get(elimIdx + 1) ?? 0) / totalWheel;
        const subWeights = weights.filter((_, i) => i !== elimIdx);
        const subProbs = computeExactWinProbs(subWeights);
        let subCursor = 0;
        for (let i = 0; i < n; i += 1) {
          if (i === elimIdx) continue;
          totals[i] += pElim * subProbs[subCursor];
          subCursor += 1;
        }
      }
      return totals;
    };

    for (const sample of [
      [100, 50, 30, 10, 10],
      [500, 200, 50, 10, 10, 10],
      [1000, 100, 25, 10],
    ]) {
      const sum = sample.reduce((a, b) => a + b, 0);
      const exactWinProbs = computeExactWinProbs(sample);
      sample.forEach((w, idx) => {
        expect(exactWinProbs[idx]).toBeCloseTo(w / sum, 10);
      });
    }
  });
});
