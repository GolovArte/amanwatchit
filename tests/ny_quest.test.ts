import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { hashPassword } from '../server/core/security.ts';
import {
  awardEldoriaBigWinClueInTx,
  claimNyQuestClueSpawn,
  getNyQuestStateForUser,
  requestNyQuestClueSpawn,
} from '../server/services/nyQuestService.ts';
import {
  DEFAULT_MASCOT_HOME_PRESET,
  NY_MISSING_SNEZHOK_PRESET,
  NY_QUEST_BADGE_META,
  NY_QUEST_CORRECT_HYPOTHESIS_ID,
} from '../src/types/nyQuest.ts';

process.env.NODE_ENV = 'test';

function setupTestServer() {
  const db = createDatabase(':memory:');
  const app = createApiApp(db);

  const createUser = (username: string, role: 'user' | 'admin' = 'user', coins = 100) => {
    const res = db
      .prepare('INSERT INTO users (username, password_hash, role, coins_balance) VALUES (?, ?, ?, ?)')
      .run(username, hashPassword('Secret123!'), role, coins);
    return Number(res.lastInsertRowid);
  };

  const loginAs = async (username: string) => {
    const agent = request.agent(app);
    const res = await agent
      .post('/api/v1/auth/login')
      .send({ username, password: 'Secret123!' });
    expect(res.status).toBe(200);
    return agent;
  };

  return { db, app, createUser, loginAs };
}

describe('New Year Quest: Missing Snezhok & Mascot Presets', () => {
  it('starts active immediately with ny_missing_snezhok and saves classic_duo_v1 as home preset', async () => {
    const { createUser, loginAs } = setupTestServer();
    createUser('alice', 'user', 100);
    const agent = await loginAs('alice');

    const res = await agent.get('/api/v1/ny-quest/state');
    expect(res.status).toBe(200);
    expect(res.body.config.active_preset).toBe(NY_MISSING_SNEZHOK_PRESET);
    expect(res.body.config.home_preset).toBe(DEFAULT_MASCOT_HOME_PRESET);
    expect(res.body.effective_preset).toBe(NY_MISSING_SNEZHOK_PRESET);
    expect(res.body.snezhok_missing).toBe(true);
    expect(res.body.ugolyok_crying).toBe(true);
    expect(res.body.collected_count).toBe(0);
    expect(res.body.required_clues).toBe(7);
    expect(res.body.can_access_rescue_page).toBe(false);
    expect(res.body.has_badge).toBe(false);
  });

  it('issues single-use clue tokens on pages/modals, rejects theft/replay/expiry, and unlocks finale', async () => {
    const { db, createUser, loginAs } = setupTestServer();
    const aliceId = createUser('alice', 'user', 100);
    const bobId = createUser('bob', 'user', 100);
    const adminId = createUser('boss', 'admin', 500);
    expect(adminId).toBeGreaterThan(0);

    const adminAgent = await loginAs('boss');
    const cfgRes = await adminAgent
      .patch('/api/v1/admin/ny-quest')
      .send({ required_clues: 3, reward_coins: 75 });
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.config.required_clues).toBe(3);
    expect(cfgRes.body.config.reward_coins).toBe(75);

    const aliceAgent = await loginAs('alice');
    const bobAgent = await loginAs('bob');

    // Clue 1: Page surface
    const t0 = 1_700_000_000_000;
    const spawn1 = requestNyQuestClueSpawn(
      db,
      aliceId,
      { surface_id: 'page:catalog', surface_label: 'Главная (Лоты)', source_type: 'page' },
      { nowMs: t0, randomFn: () => 0.1 }
    );
    expect(spawn1.spawned).toBe(true);
    expect(spawn1.clue_spawn?.token).toBeTruthy();

    // Bob cannot steal Alice's spawn token
    const stealRes = await bobAgent
      .post('/api/v1/ny-quest/claim')
      .send({ token: spawn1.clue_spawn!.token });
    expect(stealRes.status).toBe(404);

    // Alice claims Clue 1
    const claim1 = claimNyQuestClueSpawn(db, aliceId, spawn1.clue_spawn!.token, t0 + 500);
    expect(claim1.claimed).toBe(true);
    expect(claim1.state.collected_count).toBe(1);
    expect(claim1.state.can_access_rescue_page).toBe(false);

    // Replay rejected
    expect(() => claimNyQuestClueSpawn(db, aliceId, spawn1.clue_spawn!.token, t0 + 1000)).toThrow();

    // Immediate next spawn within cooldown is throttled
    const throttled = requestNyQuestClueSpawn(
      db,
      aliceId,
      { surface_id: 'modal:catalog-detail:1', surface_label: 'Карточка тайтла', source_type: 'modal' },
      { nowMs: t0 + 2_000, randomFn: () => 0.1, cooldownMs: 10_000 }
    );
    expect(throttled.spawned).toBe(false);
    expect(throttled.reason).toBe('cooldown');

    // Clue 2: Opened modal surface after cooldown
    const spawn2 = requestNyQuestClueSpawn(
      db,
      aliceId,
      { surface_id: 'modal:catalog-invest:1', surface_label: 'Окно инвестирования', source_type: 'modal' },
      { nowMs: t0 + 20_000, randomFn: () => 0.1, cooldownMs: 10_000 }
    );
    expect(spawn2.spawned).toBe(true);

    // Expired token rejected
    expect(() =>
      claimNyQuestClueSpawn(db, aliceId, spawn2.clue_spawn!.token, t0 + 20_000 + 6 * 60 * 1000)
    ).toThrow();

    const claim2 = claimNyQuestClueSpawn(db, aliceId, spawn2.clue_spawn!.token, t0 + 21_000);
    expect(claim2.state.collected_count).toBe(2);

    // Solving before collecting all 3 clues fails
    const earlySolve = await aliceAgent
      .post('/api/v1/ny-quest/solve')
      .send({ hypothesis_id: NY_QUEST_CORRECT_HYPOTHESIS_ID });
    expect(earlySolve.status).toBe(400);

    // Clue 3: Awarded by Eldoria castle game big win
    const eldoriaClue = awardEldoriaBigWinClueInTx(
      db,
      aliceId,
      'eldoria:blackjack',
      'Блэкджек с Угольком в Элдории',
      () => 0.2
    );
    expect(eldoriaClue).not.toBeNull();
    expect(eldoriaClue!.source_type).toBe('eldoria');

    // No 4th clue awarded once required_clues is reached
    const extraClue = awardEldoriaBigWinClueInTx(
      db,
      aliceId,
      'eldoria:slots',
      'Рунический автомат Уголька'
    );
    expect(extraClue).toBeNull();

    const readyState = getNyQuestStateForUser(db, aliceId);
    expect(readyState.collected_count).toBe(3);
    expect(readyState.can_access_rescue_page).toBe(true);

    // Wrong deduction returns clue hint and does not finish quest
    const wrongRes = await aliceAgent
      .post('/api/v1/ny-quest/solve')
      .send({ hypothesis_id: 'hypothesis_eldoria_dragon' });
    expect(wrongRes.status).toBe(200);
    expect(wrongRes.body.solved).toBe(false);
    expect(wrongRes.body.hint).toBeTruthy();
    expect(wrongRes.body.coins_awarded).toBe(0);

    // Correct deduction completes quest, credits 75 coins + badge, restores classic_duo_v1 for Alice ONLY
    const aliceBalanceBefore = (
      db.prepare('SELECT coins_balance FROM users WHERE id = ?').get(aliceId) as {
        coins_balance: number;
      }
    ).coins_balance;

    const solveRes = await aliceAgent
      .post('/api/v1/ny-quest/solve')
      .send({ hypothesis_id: NY_QUEST_CORRECT_HYPOTHESIS_ID });
    expect(solveRes.status).toBe(200);
    expect(solveRes.body.solved).toBe(true);
    expect(solveRes.body.already_completed).toBe(false);
    expect(solveRes.body.coins_awarded).toBe(75);
    expect(solveRes.body.coins_balance).toBe(aliceBalanceBefore + 75);
    expect(solveRes.body.state.effective_preset).toBe(DEFAULT_MASCOT_HOME_PRESET);
    expect(solveRes.body.state.snezhok_missing).toBe(false);
    expect(solveRes.body.state.ugolyok_crying).toBe(false);
    expect(solveRes.body.state.has_badge).toBe(true);

    // Replay solve must NOT double-credit coins
    const replaySolve = await aliceAgent
      .post('/api/v1/ny-quest/solve')
      .send({ hypothesis_id: NY_QUEST_CORRECT_HYPOTHESIS_ID });
    expect(replaySolve.status).toBe(200);
    expect(replaySolve.body.already_completed).toBe(true);

    const aliceBalance = (
      db.prepare('SELECT coins_balance FROM users WHERE id = ?').get(aliceId) as {
        coins_balance: number;
      }
    ).coins_balance;
    expect(aliceBalance).toBe(aliceBalanceBefore + 75);

    const txRow = db
      .prepare("SELECT amount, reason FROM coin_transactions WHERE user_id = ? AND reason = 'ny_quest_reward'")
      .get(aliceId) as { amount: number; reason: string } | undefined;
    expect(txRow).toEqual({ amount: 75, reason: 'ny_quest_reward' });

    // Badge must also be present in Alice's site inventory (quantity 1, never duplicated on replay)
    const aliceInvBadge = db
      .prepare('SELECT quantity FROM user_inventory WHERE user_id = ? AND item_id = ?')
      .get(aliceId, NY_QUEST_BADGE_META.id) as { quantity: number } | undefined;
    expect(aliceInvBadge).toEqual({ quantity: 1 });

    // Bob is still individually in the active quest!
    const bobState = getNyQuestStateForUser(db, bobId);
    expect(bobState.effective_preset).toBe(NY_MISSING_SNEZHOK_PRESET);
    expect(bobState.snezhok_missing).toBe(true);
    expect(bobState.ugolyok_crying).toBe(true);
    expect(bobState.has_badge).toBe(false);
    const bobInvBadge = db
      .prepare('SELECT quantity FROM user_inventory WHERE user_id = ? AND item_id = ?')
      .get(bobId, NY_QUEST_BADGE_META.id) as { quantity: number } | undefined;
    expect(bobInvBadge).toBeUndefined();
  });

  it('enforces admin-only access, preset switching, per-user reset, and new quest cycles', async () => {
    const { db, createUser, loginAs } = setupTestServer();
    const userId = createUser('player1', 'user', 10);
    createUser('admin1', 'admin', 10);

    const userAgent = await loginAs('player1');
    const adminAgent = await loginAs('admin1');

    // Non-admin rejected
    const forbidden = await userAgent.get('/api/v1/admin/ny-quest');
    expect(forbidden.status).toBe(403);

    // Admin switches preset to classic_duo_v1 -> user immediately sees classic_duo_v1
    const switchClassic = await adminAgent
      .patch('/api/v1/admin/ny-quest')
      .send({ active_preset: DEFAULT_MASCOT_HOME_PRESET, required_clues: 1, reward_coins: 20 });
    expect(switchClassic.status).toBe(200);
    expect(getNyQuestStateForUser(db, userId).effective_preset).toBe(DEFAULT_MASCOT_HOME_PRESET);
    expect(getNyQuestStateForUser(db, userId).snezhok_missing).toBe(false);

    // Admin switches back to ny_missing_snezhok
    const switchQuest = await adminAgent
      .patch('/api/v1/admin/ny-quest')
      .send({ active_preset: NY_MISSING_SNEZHOK_PRESET });
    expect(switchQuest.status).toBe(200);
    expect(getNyQuestStateForUser(db, userId).snezhok_missing).toBe(true);

    // User gets 1 clue and solves
    awardEldoriaBigWinClueInTx(db, userId, 'eldoria:dice_poker', 'Покер на костях с Угольком');
    const solve = await userAgent
      .post('/api/v1/ny-quest/solve')
      .send({ hypothesis_id: NY_QUEST_CORRECT_HYPOTHESIS_ID });
    expect(solve.status).toBe(200);
    expect(solve.body.solved).toBe(true);
    expect(getNyQuestStateForUser(db, userId).completed).toBe(true);

    // Admin resets user -> progress cleared, commemorative badge preserved
    const resetRes = await adminAgent.post(`/api/v1/admin/ny-quest/reset-user/${userId}`).send({});
    expect(resetRes.status).toBe(200);
    const afterReset = getNyQuestStateForUser(db, userId);
    expect(afterReset.completed).toBe(false);
    expect(afterReset.collected_count).toBe(0);
    expect(afterReset.snezhok_missing).toBe(true);
    expect(afterReset.has_badge).toBe(true);

    // Admin starts a new global cycle
    const cycleRes = await adminAgent.post('/api/v1/admin/ny-quest/new-cycle');
    expect(cycleRes.status).toBe(200);
    expect(cycleRes.body.config.cycle_version).toBe(2);
    expect(cycleRes.body.config.active_preset).toBe(NY_MISSING_SNEZHOK_PRESET);
  });

  it('enforces configurable daily_clue_limit across site spawns, claims, and Eldoria big wins', async () => {
    const { db, createUser, loginAs } = setupTestServer();
    const userId = createUser('daily_player', 'user', 50);
    createUser('daily_admin', 'admin', 50);
    const adminAgent = await loginAs('daily_admin');

    // Invalid daily_clue_limit rejected
    const badRes = await adminAgent
      .patch('/api/v1/admin/ny-quest')
      .send({ daily_clue_limit: 99 });
    expect(badRes.status).toBe(400);

    // Admin sets required_clues=5 and daily_clue_limit=2
    const cfgRes = await adminAgent
      .patch('/api/v1/admin/ny-quest')
      .send({ required_clues: 5, daily_clue_limit: 2 });
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.config.daily_clue_limit).toBe(2);

    const day1 = Date.UTC(2026, 11, 29, 10, 0, 0);

    // Clue 1 via page spawn + claim
    const s1 = requestNyQuestClueSpawn(
      db,
      userId,
      { surface_id: 'page:catalog', surface_label: 'Главная', source_type: 'page' },
      { nowMs: day1, randomFn: () => 0.1, cooldownMs: 1_000 }
    );
    expect(s1.spawned).toBe(true);
    claimNyQuestClueSpawn(db, userId, s1.clue_spawn!.token, day1 + 500);

    // Clue 2 via Eldoria big win
    const eldoria1 = awardEldoriaBigWinClueInTx(
      db,
      userId,
      'eldoria:blackjack',
      'Блэкджек',
      () => 0.2,
      day1 + 5_000
    );
    expect(eldoria1).not.toBeNull();

    // State reflects 2/2 found today
    const stateDay1 = getNyQuestStateForUser(db, userId, day1 + 10_000);
    expect(stateDay1.found_today_count).toBe(2);
    expect(stateDay1.daily_clue_limit).toBe(2);
    expect(stateDay1.daily_limit_reached).toBe(true);

    // 3rd spawn on Day 1 blocked with reason='daily_limit'
    const blockedSpawn = requestNyQuestClueSpawn(
      db,
      userId,
      { surface_id: 'page:news', surface_label: 'Новости', source_type: 'page' },
      { nowMs: day1 + 20_000, randomFn: () => 0.1, cooldownMs: 1_000 }
    );
    expect(blockedSpawn.spawned).toBe(false);
    expect(blockedSpawn.reason).toBe('daily_limit');

    // Eldoria big win on Day 1 also blocked by daily limit
    const blockedEldoria = awardEldoriaBigWinClueInTx(
      db,
      userId,
      'eldoria:slots',
      'Рунический автомат',
      () => 0.2,
      day1 + 30_000
    );
    expect(blockedEldoria).toBeNull();

    // Day 2 resets the daily counter and allows finding clues again
    const day2 = day1 + 24 * 60 * 60 * 1000;
    const stateDay2 = getNyQuestStateForUser(db, userId, day2);
    expect(stateDay2.found_today_count).toBe(0);
    expect(stateDay2.daily_limit_reached).toBe(false);

    const s3 = requestNyQuestClueSpawn(
      db,
      userId,
      { surface_id: 'page:news', surface_label: 'Новости', source_type: 'page' },
      { nowMs: day2, randomFn: () => 0.1, cooldownMs: 1_000 }
    );
    expect(s3.spawned).toBe(true);
  });
});
