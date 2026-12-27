import Database from 'better-sqlite3';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, runMigrations, type AppDatabase } from '../server/db/database.ts';
import type { IgdbClient } from '../server/integrations/igdbClient.ts';
import type { TmdbClient } from '../server/integrations/tmdbClient.ts';
import { resetMiniGameRateLimitsForDb } from '../server/services/minigameService.ts';
import { calculateMiniGameReward } from '../src/types/minigames.ts';

function simulateSessionProgress(
  db: AppDatabase,
  token: string,
  durationMs: number,
  finalScore: number
): void {
  const nowMs = Date.now();
  const startedAtMs = nowMs - durationMs;
  db.prepare('UPDATE minigame_sessions SET started_at_ms = ? WHERE token = ?').run(
    startedAtMs,
    token
  );
  const sess = db
    .prepare('SELECT user_id, game_id FROM minigame_sessions WHERE token = ?')
    .get(token) as { user_id: number; game_id: string };

  const stepMs = 6_000;
  const steps = Math.floor((durationMs - 2_000) / stepMs);
  for (let i = 1; i <= steps; i++) {
    const t = startedAtMs + i * stepMs;
    const progressRatio = (i * stepMs) / durationMs;
    const cpScore = Math.max(0, Math.min(finalScore, Math.floor(finalScore * progressRatio)));
    db.prepare(
      `INSERT INTO minigame_session_checkpoints (session_token, user_id, game_id, score, events_count, received_at_ms)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(token, sess.user_id, sess.game_id, cpScore, i * 4, t);
  }
  resetMiniGameRateLimitsForDb(db);
}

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

describe('Мини-игры и заработок е-баллов', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
  });

  it('корректно рассчитывает награду с учётом порога, шага, лимита за забег и дневного лимита', () => {
    const baseCfg = {
      enabled: true,
      score_per_coin: 100,
      coins_per_step: 2,
      min_score_for_reward: 100,
      max_coins_per_run: 10,
      daily_coins_limit: 15,
    };

    // Below minimum threshold
    expect(calculateMiniGameReward(95, baseCfg, 0)).toMatchObject({
      coins_awarded: 0,
      capped_by_run_limit: false,
      capped_by_daily_limit: false,
      remaining_today_after: 15,
    });

    // Normal run: 350 -> 3 steps * 2 = 6 coins
    expect(calculateMiniGameReward(350, baseCfg, 0)).toMatchObject({
      raw_coins: 6,
      coins_awarded: 6,
      capped_by_run_limit: false,
      capped_by_daily_limit: false,
      remaining_today_after: 9,
    });

    // Run cap hit: 900 -> 18 raw, capped to 10
    expect(calculateMiniGameReward(900, baseCfg, 0)).toMatchObject({
      raw_coins: 18,
      run_capped_coins: 10,
      coins_awarded: 10,
      capped_by_run_limit: true,
      capped_by_daily_limit: false,
      remaining_today_after: 5,
    });

    // Daily cap hit: already earned 12 of 15, run earns 10 -> awarded 3
    expect(calculateMiniGameReward(900, baseCfg, 12)).toMatchObject({
      coins_awarded: 3,
      capped_by_daily_limit: true,
      remaining_today_after: 0,
    });

    // Unlimited caps (0)
    expect(
      calculateMiniGameReward(
        1000,
        { ...baseCfg, max_coins_per_run: 0, daily_coins_limit: 0 },
        50
      )
    ).toMatchObject({
      coins_awarded: 20,
      capped_by_run_limit: false,
      capped_by_daily_limit: false,
      remaining_today_after: null,
    });

    // Disabled game yields 0
    expect(calculateMiniGameReward(500, { ...baseCfg, enabled: false }, 0)).toMatchObject({
      coins_awarded: 0,
    });
  });

  it('начисляет е-баллы за забег в Динозаврика, защищает от повтора/накрутки и применяет настройки админа', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const adminAgent = request.agent(app);
    const playerAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'ClubAdmin', password: 'password123' })
      .expect(201);

    const playerReg = await playerAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'DinoRunner', password: 'password123' })
      .expect(201);
    await playerAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const initialBalance: number = playerReg.body.coins_balance;

    // 1. List mini-games (11 active games including sector13_match3; archived dino_arkanoid hidden)
    const listRes = await playerAgent.get('/api/v1/minigames').expect(200);
    expect(listRes.body).toHaveLength(11);
    expect(listRes.body.map((g: { config: { game_id: string } }) => g.config.game_id)).toEqual([
      'dino',
      'stack',
      'zuma',
      'tetris',
      'subway',
      'doom',
      'minesweeper',
      'flappy_dino',
      'solitaire',
      'dino_memory',
      'sector13_match3',
    ]);
    expect(listRes.body[0].config.game_id).toBe('dino');
    expect(listRes.body[0].config.enabled).toBe(true);
    expect(listRes.body[0].user_progress.earned_today).toBe(0);

    // 2. Non-admin cannot change rewards
    await playerAgent
      .patch('/api/v1/admin/minigames/dino')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ coins_per_step: 50 })
      .expect(403);

    // 3. Start session and simulate a plausible 20-second run with score 450
    const session1 = await playerAgent
      .post('/api/v1/minigames/dino/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    // Backdate started_at_ms by 20s and record checkpoints to simulate real play duration
    simulateSessionProgress(db, session1.body.session_token, 20_000, 450);

    const run1 = await playerAgent
      .post('/api/v1/minigames/dino/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: session1.body.session_token,
        score: 450,
        duration_ms: 20_000,
      })
      .expect(201);

    // Default config: 1 coin per 100 points => 450 -> 4 coins
    expect(run1.body.coins_awarded).toBe(4);
    expect(run1.body.coins_balance).toBe(initialBalance + 4);
    expect(run1.body.is_new_best).toBe(true);
    expect(run1.body.best_score).toBe(450);

    // 4. Replaying the same session token is rejected (409)
    await playerAgent
      .post('/api/v1/minigames/dino/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: session1.body.session_token,
        score: 450,
        duration_ms: 20_000,
      })
      .expect(409);

    // 5. Implausibly huge score immediately after session start is rejected (400)
    const cheatSession = await playerAgent
      .post('/api/v1/minigames/dino/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    await playerAgent
      .post('/api/v1/minigames/dino/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: cheatSession.body.session_token,
        score: 99999,
        duration_ms: 100,
      })
      .expect(400);

    // 6. Transaction recorded with reason = 'minigame_reward' and specific game metadata
    const txRes = await playerAgent.get('/api/v1/me/transactions').expect(200);
    const mgTx = txRes.body.find((t: { reason: string }) => t.reason === 'minigame_reward');
    expect(mgTx).toBeDefined();
    expect(mgTx.amount).toBe(4);
    expect(mgTx.related_game_id).toBe('dino');
    expect(mgTx.related_game_title).toBe('Динозаврик');

    const adminTxRes = await adminAgent.get('/api/v1/admin/transactions').expect(200);
    const adminMgTx = adminTxRes.body.find((t: { reason: string }) => t.reason === 'minigame_reward');
    expect(adminMgTx).toBeDefined();
    expect(adminMgTx.related_game_id).toBe('dino');
    expect(adminMgTx.related_game_title).toBe('Динозаврик');

    // 7. Admin updates reward rules: +3 coins per 50 score, min 50, max 10/run, daily limit 12
    const adminUpdate = await adminAgent
      .patch('/api/v1/admin/minigames/dino')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        score_per_coin: 50,
        coins_per_step: 3,
        min_score_for_reward: 50,
        max_coins_per_run: 10,
        daily_coins_limit: 12,
      })
      .expect(200);

    expect(adminUpdate.body.coins_per_step).toBe(3);
    expect(adminUpdate.body.score_per_coin).toBe(50);
    expect(adminUpdate.body.daily_coins_limit).toBe(12);
    expect(adminUpdate.body.updated_by_username).toBe('ClubAdmin');

    resetMiniGameRateLimitsForDb(db);
    // 8. Next run uses new admin rules and respects remaining daily limit (12 - 4 = 8 remaining)
    const session2 = await playerAgent
      .post('/api/v1/minigames/dino/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    simulateSessionProgress(db, session2.body.session_token, 25_000, 250);

    const run2 = await playerAgent
      .post('/api/v1/minigames/dino/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: session2.body.session_token,
        score: 250, // 5 steps * 3 = 15 raw -> capped to 10/run -> capped to 8 remaining daily
        duration_ms: 25_000,
      })
      .expect(201);

    expect(run2.body.coins_awarded).toBe(8);
    expect(run2.body.capped_by_run_limit).toBe(true);
    expect(run2.body.capped_by_daily_limit).toBe(true);
    expect(run2.body.earned_today).toBe(12);
    expect(run2.body.remaining_today).toBe(0);
    expect(run2.body.coins_balance).toBe(initialBalance + 12);

    // 9. Legitimate high-score run (>2000 pts at Dino's max speed ~60.86 pts/sec) passes time validation
    const highScoreSession = await playerAgent
      .post('/api/v1/minigames/dino/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    // 55s real gameplay in DinoRunnerGame reaches ~2450-2500 pts
    simulateSessionProgress(db, highScoreSession.body.session_token, 55_000, 2500);

    const highScoreRun = await playerAgent
      .post('/api/v1/minigames/dino/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: highScoreSession.body.session_token,
        score: 2500,
        duration_ms: 55_000,
      })
      .expect(201);

    expect(highScoreRun.body.score).toBe(2500);
    expect(highScoreRun.body.is_new_best).toBe(true);
    expect(highScoreRun.body.best_score).toBe(2500);

    // 10. Leaderboard reflects player's new 2500 best score
    const afterList = await playerAgent.get('/api/v1/minigames').expect(200);
    expect(afterList.body[0].leaderboard).toHaveLength(1);
    expect(afterList.body[0].leaderboard[0].username).toBe('DinoRunner');
    expect(afterList.body[0].leaderboard[0].best_score).toBe(2500);

    // 11. Admin disables game -> starting new sessions fails with 409
    await adminAgent
      .patch('/api/v1/admin/minigames/dino')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ enabled: false })
      .expect(200);

    await playerAgent
      .post('/api/v1/minigames/dino/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(409);
  });

  it('поддерживает мини-игру Stack Tower с независимыми наградами, рекордами и настройками админа', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const adminAgent = request.agent(app);
    const playerAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'ClubAdmin', password: 'password123' })
      .expect(201);

    const playerReg = await playerAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'StackMaster', password: 'password123' })
      .expect(201);
    await playerAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const initialBalance: number = playerReg.body.coins_balance;

    // 1. Admin sees all ten active games in /api/v1/admin/minigames (archived dino_arkanoid hidden)
    const adminList = await adminAgent.get('/api/v1/admin/minigames').expect(200);
    expect(adminList.body.map((c: { game_id: string }) => c.game_id)).toEqual([
      'dino',
      'stack',
      'zuma',
      'tetris',
      'subway',
      'doom',
      'minesweeper',
      'flappy_dino',
      'solitaire',
      'dino_memory',
      'sector13_match3',
    ]);

    // 2. Plausible 25-floor run over 22 seconds earns 5 coins (default: +1 coin per 5 floors)
    const stackSession = await playerAgent
      .post('/api/v1/minigames/stack/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    simulateSessionProgress(db, stackSession.body.session_token, 22_000, 25);

    const stackDrops = Array.from({ length: 25 }, (_, i) => {
      const jitter = ((i * 53) % 140) - 70;
      return 1100 + i * 780 + jitter;
    });

    const stackRun = await playerAgent
      .post('/api/v1/minigames/stack/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: stackSession.body.session_token,
        score: 25,
        duration_ms: 22_000,
        telemetry: {
          kind: 'stack',
          drop_timestamps_ms: stackDrops,
          floors_built: 25,
          perfect_drops: 6,
          max_combo: 3,
        },
      })
      .expect(201);

    expect(stackRun.body.game_id).toBe('stack');
    expect(stackRun.body.coins_awarded).toBe(5);
    expect(stackRun.body.coins_balance).toBe(initialBalance + 5);
    expect(stackRun.body.is_new_best).toBe(true);
    expect(stackRun.body.best_score).toBe(25);

    // 3. Instant fake 500-floor submission is rejected by anti-cheat
    const fakeSession = await playerAgent
      .post('/api/v1/minigames/stack/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    await playerAgent
      .post('/api/v1/minigames/stack/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: fakeSession.body.session_token,
        score: 500,
        duration_ms: 100,
      })
      .expect(400);

    // 4. Admin customizes Stack Tower rewards independently of Dino
    await adminAgent
      .patch('/api/v1/admin/minigames/stack')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        score_per_coin: 10,
        coins_per_step: 4,
        min_score_for_reward: 10,
      })
      .expect(200);

    const afterGames = await playerAgent.get('/api/v1/minigames').expect(200);
    const dinoSummary = afterGames.body.find(
      (g: { config: { game_id: string } }) => g.config.game_id === 'dino'
    );
    const stackSummary = afterGames.body.find(
      (g: { config: { game_id: string } }) => g.config.game_id === 'stack'
    );
    expect(dinoSummary.config.coins_per_step).toBe(1);
    expect(stackSummary.config.coins_per_step).toBe(4);
    expect(stackSummary.config.score_per_coin).toBe(10);
    expect(stackSummary.leaderboard[0]).toMatchObject({
      username: 'StackMaster',
      best_score: 25,
    });
  });

  it('поддерживает мини-игру Зума (Zuma) с начислением наград, защитой от накрутки и настройкой в админке', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const adminAgent = request.agent(app);
    const playerAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'ClubAdmin', password: 'password123' })
      .expect(201);

    const playerReg = await playerAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'ZumaPro', password: 'password123' })
      .expect(201);
    await playerAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const initialBalance: number = playerReg.body.coins_balance;

    // 1. Plausible 750-point run over 35s earns 5 coins (default: +1 coin per 150 points)
    const zumaSession = await playerAgent
      .post('/api/v1/minigames/zuma/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    simulateSessionProgress(db, zumaSession.body.session_token, 35_000, 750);

    const zumaRun = await playerAgent
      .post('/api/v1/minigames/zuma/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: zumaSession.body.session_token,
        score: 750,
        duration_ms: 35_000,
        telemetry: {
          kind: 'zuma',
          shots_fired: 18,
          matches_cleared: 11,
          max_combo: 2,
          waves_cleared: 1,
          milestone_timestamps_ms: Array.from({ length: 12 }, (_, i) => 2200 + i * 2600),
        },
      })
      .expect(201);

    expect(zumaRun.body.game_id).toBe('zuma');
    expect(zumaRun.body.coins_awarded).toBe(5);
    expect(zumaRun.body.coins_balance).toBe(initialBalance + 5);
    expect(zumaRun.body.is_new_best).toBe(true);
    expect(zumaRun.body.best_score).toBe(750);

    // 2. Instant fake 50000-point submission rejected by anti-cheat
    const fakeSession = await playerAgent
      .post('/api/v1/minigames/zuma/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    await playerAgent
      .post('/api/v1/minigames/zuma/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: fakeSession.body.session_token,
        score: 50000,
        duration_ms: 100,
      })
      .expect(400);

    // 3. Admin customizes Zuma rewards independently
    await adminAgent
      .patch('/api/v1/admin/minigames/zuma')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        score_per_coin: 100,
        coins_per_step: 2,
        min_score_for_reward: 100,
      })
      .expect(200);

    const afterGames = await playerAgent.get('/api/v1/minigames').expect(200);
    const zumaSummary = afterGames.body.find(
      (g: { config: { game_id: string } }) => g.config.game_id === 'zuma'
    );
    expect(zumaSummary.config.coins_per_step).toBe(2);
    expect(zumaSummary.config.score_per_coin).toBe(100);
    expect(zumaSummary.leaderboard[0]).toMatchObject({
      username: 'ZumaPro',
      best_score: 750,
    });
  });

  it('поддерживает мини-игру Тетрис с начислением наград, защитой от накрутки и настройкой в админке', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const adminAgent = request.agent(app);
    const playerAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'ClubAdmin', password: 'password123' })
      .expect(201);

    const playerReg = await playerAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'TetrisAce', password: 'password123' })
      .expect(201);
    await playerAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const initialBalance: number = playerReg.body.coins_balance;

    // 1. Plausible 2400-point Tetris run over 60s earns 6 coins (default: +1 coin per 400 points)
    const tetrisSession = await playerAgent
      .post('/api/v1/minigames/tetris/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    simulateSessionProgress(db, tetrisSession.body.session_token, 60_000, 2400);

    const tetrisRun = await playerAgent
      .post('/api/v1/minigames/tetris/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: tetrisSession.body.session_token,
        score: 2400,
        duration_ms: 60_000,
      })
      .expect(201);

    expect(tetrisRun.body.game_id).toBe('tetris');
    expect(tetrisRun.body.coins_awarded).toBe(6);
    expect(tetrisRun.body.coins_balance).toBe(initialBalance + 6);
    expect(tetrisRun.body.is_new_best).toBe(true);
    expect(tetrisRun.body.best_score).toBe(2400);

    // Admin ledger includes specific game title for Tetris
    const adminTxRes = await adminAgent.get('/api/v1/admin/transactions').expect(200);
    const tetrisTx = adminTxRes.body.find((t: { reason: string }) => t.reason === 'minigame_reward');
    expect(tetrisTx).toMatchObject({
      reason: 'minigame_reward',
      amount: 6,
      related_game_id: 'tetris',
      related_game_title: 'Тетрис',
    });

    // 2. Instant fake 500000-point submission rejected by anti-cheat
    const fakeSession = await playerAgent
      .post('/api/v1/minigames/tetris/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    await playerAgent
      .post('/api/v1/minigames/tetris/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: fakeSession.body.session_token,
        score: 500000,
        duration_ms: 100,
      })
      .expect(400);

    // 3. Admin customizes Tetris rewards independently
    await adminAgent
      .patch('/api/v1/admin/minigames/tetris')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        score_per_coin: 250,
        coins_per_step: 2,
        min_score_for_reward: 250,
      })
      .expect(200);

    const afterGames = await playerAgent.get('/api/v1/minigames').expect(200);
    const tetrisSummary = afterGames.body.find(
      (g: { config: { game_id: string } }) => g.config.game_id === 'tetris'
    );
    expect(tetrisSummary.config.coins_per_step).toBe(2);
    expect(tetrisSummary.config.score_per_coin).toBe(250);
    expect(tetrisSummary.leaderboard[0]).toMatchObject({
      username: 'TetrisAce',
      best_score: 2400,
    });
  });

  it('поддерживает мини-игру Сабвей Дино с начислением наград, защитой от накрутки и отображением в журнале админа', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const adminAgent = request.agent(app);
    const playerAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'ClubAdmin', password: 'password123' })
      .expect(201);

    const playerReg = await playerAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'SubwayRunner', password: 'password123' })
      .expect(201);
    await playerAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const initialBalance: number = playerReg.body.coins_balance;

    // 1. Plausible 1800-point run over 45s earns 6 coins (default: +1 coin per 300 points)
    const subwaySession = await playerAgent
      .post('/api/v1/minigames/subway/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    simulateSessionProgress(db, subwaySession.body.session_token, 45_000, 1800);

    const subwayRun = await playerAgent
      .post('/api/v1/minigames/subway/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: subwaySession.body.session_token,
        score: 1800,
        duration_ms: 45_000,
      })
      .expect(201);

    expect(subwayRun.body.game_id).toBe('subway');
    expect(subwayRun.body.coins_awarded).toBe(6);
    expect(subwayRun.body.coins_balance).toBe(initialBalance + 6);
    expect(subwayRun.body.is_new_best).toBe(true);
    expect(subwayRun.body.best_score).toBe(1800);

    // 2. Admin transaction ledger records specific game title 'Сабвей Дино'
    const adminTxRes = await adminAgent.get('/api/v1/admin/transactions').expect(200);
    const subwayTx = adminTxRes.body.find((t: { reason: string }) => t.reason === 'minigame_reward');
    expect(subwayTx).toMatchObject({
      reason: 'minigame_reward',
      amount: 6,
      related_game_id: 'subway',
      related_game_title: 'Сабвей Дино',
    });

    // 3. Instant fake 200000-point submission rejected by anti-cheat
    const fakeSession = await playerAgent
      .post('/api/v1/minigames/subway/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    await playerAgent
      .post('/api/v1/minigames/subway/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: fakeSession.body.session_token,
        score: 200000,
        duration_ms: 100,
      })
      .expect(400);

    // 4. Admin customizes Subway Surfers rewards independently
    await adminAgent
      .patch('/api/v1/admin/minigames/subway')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        score_per_coin: 200,
        coins_per_step: 2,
        min_score_for_reward: 200,
      })
      .expect(200);

    const afterGames = await playerAgent.get('/api/v1/minigames').expect(200);
    const subwaySummary = afterGames.body.find(
      (g: { config: { game_id: string } }) => g.config.game_id === 'subway'
    );
    expect(subwaySummary.config.coins_per_step).toBe(2);
    expect(subwaySummary.config.score_per_coin).toBe(200);
    expect(subwaySummary.leaderboard[0]).toMatchObject({
      username: 'SubwayRunner',
      best_score: 1800,
    });
  });

  it('поддерживает мини-игру DOOM (1993) с начислением наград, защитой от накрутки и отображением в журнале админа', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const adminAgent = request.agent(app);
    const playerAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'ClubAdmin', password: 'password123' })
      .expect(201);

    const playerReg = await playerAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'DoomSlayer', password: 'password123' })
      .expect(201);
    await playerAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const initialBalance: number = playerReg.body.coins_balance;

    // 1. Plausible 2100-point E1M1 run over 55s earns 7 coins (default: +1 coin per 300 points)
    const doomSession = await playerAgent
      .post('/api/v1/minigames/doom/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    simulateSessionProgress(db, doomSession.body.session_token, 55_000, 2100);

    const doomRun = await playerAgent
      .post('/api/v1/minigames/doom/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: doomSession.body.session_token,
        score: 2100,
        duration_ms: 55_000,
      })
      .expect(201);

    expect(doomRun.body.game_id).toBe('doom');
    expect(doomRun.body.coins_awarded).toBe(7);
    expect(doomRun.body.coins_balance).toBe(initialBalance + 7);
    expect(doomRun.body.is_new_best).toBe(true);
    expect(doomRun.body.best_score).toBe(2100);

    // 2. Admin transaction ledger records specific game title 'DOOM (1993)'
    const adminTxRes = await adminAgent.get('/api/v1/admin/transactions').expect(200);
    const doomTx = adminTxRes.body.find((t: { reason: string }) => t.reason === 'minigame_reward');
    expect(doomTx).toMatchObject({
      reason: 'minigame_reward',
      amount: 7,
      related_game_id: 'doom',
      related_game_title: 'DOOM (1993)',
    });

    // 3. Instant fake 150000-point submission rejected by anti-cheat
    const fakeSession = await playerAgent
      .post('/api/v1/minigames/doom/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    await playerAgent
      .post('/api/v1/minigames/doom/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: fakeSession.body.session_token,
        score: 150000,
        duration_ms: 100,
      })
      .expect(400);

    // 4. Admin customizes DOOM (1993) rewards independently
    await adminAgent
      .patch('/api/v1/admin/minigames/doom')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        score_per_coin: 250,
        coins_per_step: 2,
        min_score_for_reward: 250,
      })
      .expect(200);

    const afterGames = await playerAgent.get('/api/v1/minigames').expect(200);
    const doomSummary = afterGames.body.find(
      (g: { config: { game_id: string } }) => g.config.game_id === 'doom'
    );
    expect(doomSummary.config.coins_per_step).toBe(2);
    expect(doomSummary.config.score_per_coin).toBe(250);
    expect(doomSummary.leaderboard[0]).toMatchObject({
      username: 'DoomSlayer',
      best_score: 2100,
    });
  });

  it('поддерживает мини-игры Флаппи Дино и Дино-Арканоид с наградами, античитом и настройками админа', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const adminAgent = request.agent(app);
    const playerAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'ClubAdmin', password: 'password123' })
      .expect(201);

    const playerReg = await playerAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'DinoAce', password: 'password123' })
      .expect(201);
    await playerAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    const initialBalance: number = playerReg.body.coins_balance;

    // 1. Flappy Dino: plausible 180-point run over 22s => 6 coins (default: 1 coin / 30 pts)
    const flappySession = await playerAgent
      .post('/api/v1/minigames/flappy_dino/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    simulateSessionProgress(db, flappySession.body.session_token, 22_000, 180);

    const flappyRun = await playerAgent
      .post('/api/v1/minigames/flappy_dino/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: flappySession.body.session_token,
        score: 180,
        duration_ms: 22_000,
      })
      .expect(201);

    expect(flappyRun.body.game_id).toBe('flappy_dino');
    expect(flappyRun.body.coins_awarded).toBe(6);
    expect(flappyRun.body.coins_balance).toBe(initialBalance + 6);
    expect(flappyRun.body.best_score).toBe(180);

    // Flappy Dino anti-cheat rejects instant fake score
    const flappyFake = await playerAgent
      .post('/api/v1/minigames/flappy_dino/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    await playerAgent
      .post('/api/v1/minigames/flappy_dino/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: flappyFake.body.session_token,
        score: 9999,
        duration_ms: 100,
      })
      .expect(400);

    // 2. Archived Dino Arkanoid is disabled on backend (409 Conflict) and hidden from UIs
    await playerAgent
      .post('/api/v1/minigames/dino_arkanoid/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(409);

    resetMiniGameRateLimitsForDb(db);
    // 3. Dino Solitaire: plausible 1250-point run over 45s => 5 coins (default: 1 coin / 250 pts)
    const solitaireSession = await playerAgent
      .post('/api/v1/minigames/solitaire/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    simulateSessionProgress(db, solitaireSession.body.session_token, 45_000, 1250);

    const solitaireRun = await playerAgent
      .post('/api/v1/minigames/solitaire/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: solitaireSession.body.session_token,
        score: 1250,
        duration_ms: 45_000,
      })
      .expect(201);

    expect(solitaireRun.body.game_id).toBe('solitaire');
    expect(solitaireRun.body.coins_awarded).toBe(5);
    expect(solitaireRun.body.coins_balance).toBe(initialBalance + 11);
    expect(solitaireRun.body.best_score).toBe(1250);

    // Solitaire anti-cheat rejects instant fake score
    const solitaireFake = await playerAgent
      .post('/api/v1/minigames/solitaire/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    await playerAgent
      .post('/api/v1/minigames/solitaire/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: solitaireFake.body.session_token,
        score: 500000,
        duration_ms: 100,
      })
      .expect(400);

    resetMiniGameRateLimitsForDb(db);
    // 3b. Plausible Dino Memory run (score 1750 over 35s -> 7 coins)
    const memorySession = await playerAgent
      .post('/api/v1/minigames/dino_memory/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    simulateSessionProgress(db, memorySession.body.session_token, 35_000, 1750);

    const memoryRun = await playerAgent
      .post('/api/v1/minigames/dino_memory/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: memorySession.body.session_token,
        score: 1750,
        duration_ms: 35_000,
      })
      .expect(201);

    expect(memoryRun.body.game_id).toBe('dino_memory');
    expect(memoryRun.body.coins_awarded).toBe(7);
    expect(memoryRun.body.coins_balance).toBe(initialBalance + 18);
    expect(memoryRun.body.best_score).toBe(1750);

    const memoryFake = await playerAgent
      .post('/api/v1/minigames/dino_memory/sessions')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(201);

    await playerAgent
      .post('/api/v1/minigames/dino_memory/runs')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        session_token: memoryFake.body.session_token,
        score: 500000,
        duration_ms: 100,
      })
      .expect(400);

    // 4. Transaction ledger records all Russian game titles accurately
    const adminTxRes = await adminAgent.get('/api/v1/admin/transactions').expect(200);
    const flappyTx = adminTxRes.body.find(
      (t: { related_game_id?: string }) => t.related_game_id === 'flappy_dino'
    );
    const solitaireTx = adminTxRes.body.find(
      (t: { related_game_id?: string }) => t.related_game_id === 'solitaire'
    );
    const memoryTx = adminTxRes.body.find(
      (t: { related_game_id?: string }) => t.related_game_id === 'dino_memory'
    );
    expect(flappyTx).toMatchObject({
      reason: 'minigame_reward',
      amount: 6,
      related_game_title: 'Флаппи Дино',
    });
    expect(solitaireTx).toMatchObject({
      reason: 'minigame_reward',
      amount: 5,
      related_game_title: 'Дино Пасьянс',
    });
    expect(memoryTx).toMatchObject({
      reason: 'minigame_reward',
      amount: 7,
      related_game_title: 'Найди пару',
    });
  });

  it('мигрирует старую таблицу coin_transactions без minigame_reward в CHECK constraint без потери данных', () => {
    const legacyDb = new Database(':memory:');
    try {
      legacyDb.exec(`
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','premium','admin')),
          coins_balance INTEGER NOT NULL DEFAULT 0,
          is_active INTEGER NOT NULL DEFAULT 1,
          terms_accepted INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO users (username, password_hash, role, coins_balance)
        VALUES ('LegacyUser', 'hash', 'user', 50);

        CREATE TABLE coin_transactions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          amount INTEGER NOT NULL,
          reason TEXT NOT NULL CHECK (reason IN ('daily_bonus', 'bet', 'refund', 'admin_grant')),
          related_lot_id INTEGER,
          related_catalog_item_id INTEGER,
          granted_date TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO coin_transactions (user_id, amount, reason, granted_date)
        VALUES (1, 50, 'daily_bonus', '2025-01-01');
      `);

      runMigrations(legacyDb);

      // Existing transaction preserved
      const countBefore = legacyDb
        .prepare('SELECT COUNT(*) AS cnt FROM coin_transactions')
        .get() as { cnt: number };
      expect(countBefore.cnt).toBe(1);

      // New minigame_reward reason with related_game_id now accepted
      expect(() =>
        legacyDb
          .prepare(
            `INSERT INTO coin_transactions (user_id, amount, reason, related_game_id, granted_date)
             VALUES (1, 5, 'minigame_reward', 'zuma', '2026-12-09')`
          )
          .run()
      ).not.toThrow();

      const countAfter = legacyDb
        .prepare('SELECT COUNT(*) AS cnt FROM coin_transactions')
        .get() as { cnt: number };
      expect(countAfter.cnt).toBe(2);

      // Historical minigame_reward rows without related_game_id get backfilled from minigame_runs
      legacyDb
        .prepare(
          `INSERT INTO minigame_runs (user_id, game_id, score, duration_ms, coins_awarded, played_date, created_at)
           VALUES (1, 'stack', 20, 15000, 4, '2026-12-09', '2026-12-09 12:00:00')`
        )
        .run();
      legacyDb
        .prepare(
          `INSERT INTO coin_transactions (user_id, amount, reason, related_game_id, granted_date, created_at)
           VALUES (1, 4, 'minigame_reward', NULL, '2026-12-09', '2026-12-09 12:00:00')`
        )
        .run();

      runMigrations(legacyDb);

      const backfilled = legacyDb
        .prepare(
          `SELECT related_game_id FROM coin_transactions WHERE amount = 4 AND reason = 'minigame_reward'`
        )
        .get() as { related_game_id: string | null };
      expect(backfilled.related_game_id).toBe('stack');
    } finally {
      legacyDb.close();
    }
  });
});
