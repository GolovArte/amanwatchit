import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import {
  listCatalogItemBets,
  listUserBets,
  placeCatalogBet,
} from '../server/services/titleCatalogService.ts';
import {
  LUCKY_MULTIPLIERS,
  LUCKY_MULTIPLIER_WEIGHTS,
  LUCKY_TOTAL_WEIGHT,
  pickWeightedLuckyMultiplier,
} from '../src/types/index.ts';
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

  it('использует нормальное распределение весов без множителя 0.25', () => {
    expect(LUCKY_MULTIPLIERS).toEqual([0, 0.5, 0.75, 1, 2, 3, 4]);
    expect(LUCKY_TOTAL_WEIGHT).toBe(100);

    const counts = new Map<number, number>();
    for (let roll = 0; roll < LUCKY_TOTAL_WEIGHT; roll += 1) {
      const m = pickWeightedLuckyMultiplier(roll);
      counts.set(m, (counts.get(m) ?? 0) + 1);
    }

    // ×1 чаще всего > ×0.75 и ×2 > ×0.5 и ×3 > ×0 и ×4
    expect(counts.get(1)!).toBeGreaterThan(counts.get(0.75)!);
    expect(counts.get(0.75)!).toBe(counts.get(2)!);
    expect(counts.get(0.75)!).toBeGreaterThan(counts.get(0.5)!);
    expect(counts.get(0.5)!).toBe(counts.get(3)!);
    expect(counts.get(0.5)!).toBeGreaterThan(counts.get(0)!);
    expect(counts.get(0)!).toBe(counts.get(4)!);
    expect(counts.get(0.25)).toBeUndefined();
  });

  it('корректно округляет ставки с удачей, не допускает дробный вес и сохраняет удачу в историю ставок', async () => {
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

    let expectedBalance = 500;
    let expectedTotal = 0;
    let ticketCursor = 0;

    for (const entry of LUCKY_MULTIPLIER_WEIGHTS) {
      const mult = entry.multiplier;
      const ticket = ticketCursor;
      ticketCursor += entry.weight;

      // Нечётная сумма 15 проверяет округление вниз для ×0.5 (7.5 -> 7) и ×0.75 (11.25 -> 11)
      const staked = 15;
      const expectedFinal = mult < 1 ? Math.floor(staked * mult) : Math.round(staked * mult);

      const res = placeCatalogBet(db, userRow.id, itemId, staked, {
        lucky: true,
        randomIntFn: () => ticket,
      });

      expectedBalance -= staked;
      expectedTotal += expectedFinal;

      expect(Number.isInteger(expectedFinal)).toBe(true);
      expect(Number.isInteger(res.catalog_item.coins_total)).toBe(true);
      expect(res.coins_balance).toBe(expectedBalance);
      expect(res.catalog_item.coins_total).toBe(expectedTotal);
      expect(res.bet).not.toBeNull();
      expect(res.bet?.amount).toBe(expectedFinal);
      expect(res.bet?.is_lucky).toBe(true);
      expect(res.bet?.staked_amount).toBe(staked);
      expect(res.bet?.luck_multiplier).toBe(mult);
      expect(res.lucky_roll).toEqual({
        lucky: true,
        staked_amount: staked,
        multiplier: mult,
        final_amount: expectedFinal,
      });
    }

    // Обычная ставка без удачи
    const normal = placeCatalogBet(db, userRow.id, itemId, 10);
    expect(normal.lucky_roll).toBeUndefined();
    expect(normal.bet?.amount).toBe(10);
    expect(normal.bet?.is_lucky).toBe(false);
    expect(normal.bet?.staked_amount).toBeNull();
    expect(normal.bet?.luck_multiplier).toBeNull();

    // История ставок по тайтлу и пользователя содержит все ставки с удачей (включая ×0) и обычную
    const itemBets = listCatalogItemBets(db, itemId);
    const userBets = listUserBets(db, userRow.id);
    expect(itemBets).toHaveLength(LUCKY_MULTIPLIER_WEIGHTS.length + 1);
    expect(userBets).toHaveLength(LUCKY_MULTIPLIER_WEIGHTS.length + 1);

    const burnedBet = itemBets.find((b) => b.is_lucky && b.luck_multiplier === 0);
    expect(burnedBet).toBeDefined();
    expect(burnedBet?.staked_amount).toBe(15);
    expect(burnedBet?.amount).toBe(0);

    const reduced75 = itemBets.find((b) => b.is_lucky && b.luck_multiplier === 0.75);
    expect(reduced75?.staked_amount).toBe(15);
    expect(reduced75?.amount).toBe(11); // Math.floor(15 * 0.75 = 11.25) = 11

    const reduced50 = itemBets.find((b) => b.is_lucky && b.luck_multiplier === 0.5);
    expect(reduced50?.staked_amount).toBe(15);
    expect(reduced50?.amount).toBe(7); // Math.floor(15 * 0.5 = 7.5) = 7

    // Ставки на 1 и 2 монеты с множителями ×0.5 и ×0.75 реально уменьшают вес (Math.floor)
    const ticketFor = (targetMult: number) => {
      let cursor = 0;
      for (const entry of LUCKY_MULTIPLIER_WEIGHTS) {
        if (entry.multiplier === targetMult) return cursor;
        cursor += entry.weight;
      }
      throw new Error(`Unknown multiplier ${targetMult}`);
    };
    const oneCoinHalf = placeCatalogBet(db, userRow.id, itemId, 1, {
      lucky: true,
      randomIntFn: () => ticketFor(0.5),
    });
    expect(oneCoinHalf.lucky_roll?.final_amount).toBe(0);
    const oneCoin75 = placeCatalogBet(db, userRow.id, itemId, 1, {
      lucky: true,
      randomIntFn: () => ticketFor(0.75),
    });
    expect(oneCoin75.lucky_roll?.final_amount).toBe(0);
    const twoCoins75 = placeCatalogBet(db, userRow.id, itemId, 2, {
      lucky: true,
      randomIntFn: () => ticketFor(0.75),
    });
    expect(twoCoins75.lucky_roll?.final_amount).toBe(1);
  });

  it('POST /api/v1/catalog/:itemId/bet с lucky: true возвращает lucky_roll из 7 множителей и сохраняет историю', async () => {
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
        .send({ amount: 11, lucky: true })
        .expect(201);

      expect(res.body.lucky_roll).toBeDefined();
      const mult = res.body.lucky_roll.multiplier as number;
      expect(LUCKY_MULTIPLIERS).toContain(mult);
      expect(mult).not.toBe(0.25);
      const expectedFinal = mult < 1 ? Math.floor(11 * mult) : Math.round(11 * mult);
      expect(res.body.lucky_roll.staked_amount).toBe(11);
      expect(res.body.lucky_roll.final_amount).toBe(expectedFinal);
      expect(Number.isInteger(res.body.catalog_item.coins_total)).toBe(true);

      runningBalance -= 11;
      runningTotal += expectedFinal;
      expect(res.body.coins_balance).toBe(runningBalance);
      expect(res.body.catalog_item.coins_total).toBe(runningTotal);
    }

    const historyRes = await agent.get(`/api/v1/catalog/${itemId}/bets`).expect(200);
    expect(historyRes.body).toHaveLength(12);
    for (const bet of historyRes.body as Array<{
      is_lucky: boolean;
      staked_amount: number;
      luck_multiplier: number;
      amount: number;
    }>) {
      expect(bet.is_lucky).toBe(true);
      expect(bet.staked_amount).toBe(11);
      expect(LUCKY_MULTIPLIERS).toContain(bet.luck_multiplier);
      const expectedBetFinal =
        bet.luck_multiplier < 1
          ? Math.floor(11 * bet.luck_multiplier)
          : Math.round(11 * bet.luck_multiplier);
      expect(bet.amount).toBe(expectedBetFinal);
    }
  });
});
