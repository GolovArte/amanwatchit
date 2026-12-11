import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { placeCatalogBet } from '../server/services/titleCatalogService.ts';
import { LUCKY_MULTIPLIERS } from '../src/types/index.ts';
import { computeDynamicBetPresets } from '../src/utils/betPresets.ts';

process.env.NODE_ENV = 'test';

describe('Динамические кнопки ставок и режим «Удача»', () => {
  it('подбирает удобные шаги кнопок для малых, средних и больших балансов', () => {
    expect(computeDynamicBetPresets(0)).toEqual([]);
    expect(computeDynamicBetPresets(1)).toEqual([1]);
    expect(computeDynamicBetPresets(7)).toEqual([1, 2, 5]);
    expect(computeDynamicBetPresets(25)).toEqual([1, 5, 10, 20]);
    expect(computeDynamicBetPresets(60)).toEqual([5, 10, 25, 50]);
    expect(computeDynamicBetPresets(150)).toEqual([10, 25, 50, 100]);
    expect(computeDynamicBetPresets(450)).toEqual([10, 25, 100, 250]);
    expect(computeDynamicBetPresets(1200)).toEqual([25, 100, 250, 500]);
    expect(computeDynamicBetPresets(3500)).toEqual([50, 250, 500, 1000]);
    expect(computeDynamicBetPresets(9000)).toEqual([100, 500, 1000, 2500]);

    const huge = computeDynamicBetPresets(25000);
    expect(huge.length).toBeGreaterThanOrEqual(3);
    expect(huge.length).toBeLessThanOrEqual(4);
    expect(huge.every((n) => n > 0 && n <= 25000)).toBe(true);
    expect([...huge].sort((a, b) => a - b)).toEqual(huge);
    expect(huge[0]).toBeGreaterThanOrEqual(250);
  });

  it('корректно обрабатывает все множители удачи (×0, ×0.25, ×0.5, ×0.75, ×1, ×2, ×3, ×4) в placeCatalogBet', async () => {
    const db = createDatabase(':memory:');
    const app = createApiApp(db);
    const adminAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'lucky_admin', password: 'password123' })
      .expect(201);

    const userRow = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get('lucky_admin') as { id: number };
    db.prepare('UPDATE users SET coins_balance = 500 WHERE id = ?').run(userRow.id);

    const created = await adminAgent
      .post('/api/v1/catalog')
      .send({ name: 'Lucky Test Movie', media_type: 'movie', category: 'movie' })
      .expect(201);
    const itemId = created.body.catalog_item.id as number;

    expect(LUCKY_MULTIPLIERS).toEqual([0, 0.25, 0.5, 0.75, 1, 2, 3, 4]);

    let expectedBalance = 500;
    let expectedTotal = 0;

    for (let idx = 0; idx < LUCKY_MULTIPLIERS.length; idx += 1) {
      const mult = LUCKY_MULTIPLIERS[idx];
      const staked = 20;
      const expectedFinal = Math.round(staked * mult);

      const res = placeCatalogBet(db, userRow.id, itemId, staked, {
        lucky: true,
        randomIntFn: () => idx,
      });

      expectedBalance -= staked;
      expectedTotal += expectedFinal;

      expect(res.coins_balance).toBe(expectedBalance);
      expect(res.catalog_item.coins_total).toBe(expectedTotal);
      if (expectedFinal === 0) {
        expect(res.bet).toBeNull();
      } else {
        expect(res.bet?.amount).toBe(expectedFinal);
      }
      expect(res.lucky_roll).toEqual({
        lucky: true,
        staked_amount: staked,
        multiplier: mult,
        final_amount: expectedFinal,
      });
    }

    // Граничный случай: ставка 1 × 0.25 округляется до 0 и не нарушает CHECK (amount > 0)
    const tiny = placeCatalogBet(db, userRow.id, itemId, 1, {
      lucky: true,
      randomIntFn: () => 1, // 0.25
    });
    expectedBalance -= 1;
    expect(tiny.coins_balance).toBe(expectedBalance);
    expect(tiny.catalog_item.coins_total).toBe(expectedTotal);
    expect(tiny.bet).toBeNull();
    expect(tiny.lucky_roll).toEqual({
      lucky: true,
      staked_amount: 1,
      multiplier: 0.25,
      final_amount: 0,
    });

    // Обычная ставка без удачи работает как раньше
    const normal = placeCatalogBet(db, userRow.id, itemId, 10);
    expect(normal.lucky_roll).toBeUndefined();
    expect(normal.bet?.amount).toBe(10);
    expect(normal.coins_balance).toBe(expectedBalance - 10);
    expect(normal.catalog_item.coins_total).toBe(expectedTotal + 10);
  });

  it('POST /api/v1/catalog/:itemId/bet с lucky: true возвращает корректный lucky_roll из 8 множителей', async () => {
    const db = createDatabase(':memory:');
    const app = createApiApp(db);
    const agent = request.agent(app);

    await agent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'lucky_http_admin', password: 'password123' })
      .expect(201);

    db.prepare('UPDATE users SET coins_balance = 300 WHERE username = ?').run('lucky_http_admin');

    const created = await agent
      .post('/api/v1/catalog')
      .send({ name: 'HTTP Lucky Movie', media_type: 'movie', category: 'movie' })
      .expect(201);
    const itemId = created.body.catalog_item.id as number;

    let runningBalance = 300;
    let runningTotal = 0;

    for (let i = 0; i < 12; i += 1) {
      const res = await agent
        .post(`/api/v1/catalog/${itemId}/bet`)
        .send({ amount: 12, lucky: true })
        .expect(201);

      expect(res.body.lucky_roll).toBeDefined();
      const mult = res.body.lucky_roll.multiplier as number;
      expect(LUCKY_MULTIPLIERS).toContain(mult);
      expect(res.body.lucky_roll.staked_amount).toBe(12);
      expect(res.body.lucky_roll.final_amount).toBe(Math.round(12 * mult));

      runningBalance -= 12;
      runningTotal += Math.round(12 * mult);
      expect(res.body.coins_balance).toBe(runningBalance);
      expect(res.body.catalog_item.coins_total).toBe(runningTotal);
    }
  });
});
