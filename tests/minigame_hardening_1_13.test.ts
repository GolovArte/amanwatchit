import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { hashPassword } from '../server/core/security.ts';
import { resetMiniGameRateLimitsForDb } from '../server/services/minigameService.ts';
import {
  MINIGAME_RATE_LIMITS,
  getMiniGameAntiCheatRule,
  validateDurationAndCaps,
  validateStackTelemetry,
} from '../server/services/minigameAntiCheat.ts';
import { GEM_COLORS, type GemColorId } from '../src/features/minigames/games/sector13/sector13Data.ts';
import {
  BOARD_SIZE,
  allocTileId,
  resolveMatchesOnBoard,
  type BoardGrid,
  type TileSpecial,
} from '../src/features/minigames/games/sector13/sector13Engine.ts';
import type { Sector13BonusId } from '../src/types/minigames.ts';

process.env.NODE_ENV = 'test';

const DEFAULT_BONUSES: Record<Sector13BonusId, number> = {
  hourglass: 1,
  bomb_mastery: 1,
  lightning_mastery: 1,
  reshuffle_magnet: 1,
};

function setupTestServer() {
  const db = createDatabase(':memory:');
  const app = createApiApp(db);

  const createUser = (username: string, role: 'user' | 'admin' = 'user') => {
    const res = db
      .prepare('INSERT INTO users (username, password_hash, role, coins_balance) VALUES (?, ?, ?, ?)')
      .run(username, hashPassword('Secret123!'), role, 0);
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

function makeNonMatchingBoard(): BoardGrid {
  const board: BoardGrid = [];
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    const row = [];
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      const color = GEM_COLORS[(r * 2 + c) % GEM_COLORS.length];
      row.push({
        row: r,
        col: c,
        playable: true,
        stoneHp: 0,
        locked: false,
        iceHp: 0,
        tile: {
          id: allocTileId(),
          color,
          special: 'none' as TileSpecial,
          hasCrystal: false,
          yOffset: 0,
          spawnScale: 1,
        },
      });
    }
    board.push(row);
  }
  return board;
}

function setTile(
  board: BoardGrid,
  row: number,
  col: number,
  color: GemColorId,
  special: TileSpecial = 'none',
  hasCrystal = false
) {
  board[row][col].tile = {
    id: allocTileId(),
    color,
    special,
    hasCrystal,
    yOffset: 0,
    spawnScale: 1,
  };
}

describe('Mini-game anti-cheat hardening & bug fixes (items 1-13)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('[item 1] blocks idle sleep + single large score jump in checkpoint and enforces min_checkpoint_gap_ms unconditionally', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-01T12:00:00Z'));

    const { db, createUser, loginAs } = setupTestServer();
    createUser('sleep_jumper', 'user');
    const agent = await loginAs('sleep_jumper');

    // 1. Sleep 120s with 0 checkpoints, then attempt to jump straight to 40,000 in Tetris -> blocked
    const s1 = await agent.post('/api/v1/minigames/tetris/sessions').expect(201);
    vi.advanceTimersByTime(120_000);
    const jumpCp = await agent
      .post(`/api/v1/minigames/tetris/sessions/${s1.body.session_token}/checkpoint`)
      .send({ score: 40_000, events_count: 10 });
    expect(jumpCp.status).toBe(400);

    // 2. min_checkpoint_gap_ms throttles DB inserts even when score changes rapidly
    vi.advanceTimersByTime(3_000);
    const s2 = await agent.post('/api/v1/minigames/dino/sessions').expect(201);
    vi.advanceTimersByTime(4_000);
    await agent
      .post(`/api/v1/minigames/dino/sessions/${s2.body.session_token}/checkpoint`)
      .send({ score: 60, events_count: 1 })
      .expect(200);

    // 400ms later with a different score -> still accepted 200 (throttled) without inserting a 2nd row
    vi.advanceTimersByTime(400);
    const fastCp = await agent
      .post(`/api/v1/minigames/dino/sessions/${s2.body.session_token}/checkpoint`)
      .send({ score: 75, events_count: 2 })
      .expect(200);
    expect(fastCp.body.accepted).toBe(true);
    expect(fastCp.body.checkpoint_count).toBe(1);

    const cpCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM minigame_session_checkpoints WHERE session_token = ?')
      .get(s2.body.session_token) as { cnt: number };
    expect(cpCount.cnt).toBe(1);

    // 3. Bunched checkpoints all in the same time bucket on a 50s run fail cadence bucket check
    vi.advanceTimersByTime(3_000);
    const s3 = await agent.post('/api/v1/minigames/dino/sessions').expect(201);
    const startedAt = Date.now();
    const userRow = db.prepare('SELECT id FROM users WHERE username = ?').get('sleep_jumper') as {
      id: number;
    };
    // Insert 4 checkpoints clustered in the final 4 seconds of a 50s run (all in 1 time bucket)
    for (let i = 0; i < 4; i += 1) {
      db.prepare(
        `INSERT INTO minigame_session_checkpoints (session_token, user_id, game_id, score, events_count, received_at_ms)
         VALUES (?, ?, 'dino', ?, ?, ?)`
      ).run(s3.body.session_token, userRow.id, (i + 1) * 150, i + 1, startedAt + 46_000 + i * 500);
    }
    vi.advanceTimersByTime(50_000);
    const bunchedRun = await agent.post('/api/v1/minigames/dino/runs').send({
      session_token: s3.body.session_token,
      score: 700,
      duration_ms: 50_000,
    });
    expect(bunchedRun.status).toBe(400);

    db.close();
  });

  it('[item 2] blocks 3-6s max-coin farming without checkpoints in sector13_match3, tetris, minesweeper, dino_memory', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-02T12:00:00Z'));

    const { db, createUser, loginAs } = setupTestServer();
    createUser('quick_farmer', 'user');
    const agent = await loginAs('quick_farmer');

    const attempts: Array<{ gameId: string; elapsedMs: number; score: number }> = [
      { gameId: 'sector13_match3', elapsedMs: 5_500, score: 20_000 },
      { gameId: 'tetris', elapsedMs: 4_200, score: 18_000 },
      { gameId: 'minesweeper', elapsedMs: 4_500, score: 4_000 },
      { gameId: 'dino_memory', elapsedMs: 4_500, score: 4_000 },
    ];

    for (const attempt of attempts) {
      resetMiniGameRateLimitsForDb(db);
      const sess = await agent.post(`/api/v1/minigames/${attempt.gameId}/sessions`).expect(201);
      vi.advanceTimersByTime(attempt.elapsedMs);
      const runRes = await agent.post(`/api/v1/minigames/${attempt.gameId}/runs`).send({
        session_token: sess.body.session_token,
        score: attempt.score,
        duration_ms: attempt.elapsedMs,
      });
      expect(runRes.status).toBe(400);
      vi.advanceTimersByTime(3_000);
    }

    const runsCount = db.prepare('SELECT COUNT(*) AS cnt FROM minigame_runs').get() as {
      cnt: number;
    };
    expect(runsCount.cnt).toBe(0);
    db.close();
  });

  it('[item 3] does not trigger false 15-min ban from expired-session heartbeats or repeated errors on one session token', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-03T12:00:00Z'));

    const { db, createUser, loginAs } = setupTestServer();
    createUser('tab_leaver', 'user');
    const agent = await loginAs('tab_leaver');

    // 1. Start session, leave tab open past 30min TTL, send 6 heartbeats -> 0 strikes, no cooldown
    const expiredSess = await agent.post('/api/v1/minigames/dino/sessions').expect(201);
    vi.advanceTimersByTime(35 * 60_000);

    for (let i = 0; i < 6; i += 1) {
      const res = await agent
        .post(`/api/v1/minigames/dino/sessions/${expiredSess.body.session_token}/checkpoint`)
        .send({ score: 100, events_count: 1 });
      expect(res.status).toBe(400);
      vi.advanceTimersByTime(5_000);
    }

    const strikesAfterExpired = db
      .prepare('SELECT COUNT(*) AS cnt FROM minigame_security_events')
      .get() as { cnt: number };
    expect(strikesAfterExpired.cnt).toBe(0);

    // User can immediately start a new session without 429 cooldown
    const freshSess = await agent.post('/api/v1/minigames/dino/sessions').expect(201);

    // 2. Repeated identical violations on the SAME session token are deduplicated to 1 strike
    for (let i = 0; i < 6; i += 1) {
      vi.advanceTimersByTime(4_000);
      const res = await agent
        .post(`/api/v1/minigames/dino/sessions/${freshSess.body.session_token}/checkpoint`)
        .send({ score: 99_999, events_count: 1 });
      expect(res.status).toBe(400);
    }

    const dedupStrikes = db
      .prepare('SELECT COUNT(*) AS cnt FROM minigame_security_events')
      .get() as { cnt: number };
    expect(dedupStrikes.cnt).toBe(1);

    // Still NOT banned (only 1 deduplicated strike < 5)
    vi.advanceTimersByTime(3_000);
    await agent.post('/api/v1/minigames/dino/sessions').expect(201);

    db.close();
  });

  it('[item 8] hardens Sector 13 campaign endpoints with cooldown, security logging, and bidirectional score binding', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-04T12:00:00Z'));

    const { db, createUser, loginAs } = setupTestServer();
    createUser('s13_cheater', 'user');
    const agent = await loginAs('s13_cheater');

    const createProgressedS13Session = async (score: number, elapsedMs = 45_000) => {
      resetMiniGameRateLimitsForDb(db);
      const s = await agent.post('/api/v1/minigames/sector13_match3/sessions').expect(201);
      const token = s.body.session_token as string;
      const startedAt = Date.now();
      const userRow = db
        .prepare('SELECT user_id FROM minigame_sessions WHERE token = ?')
        .get(token) as { user_id: number };
      for (const [fracTime, fracScore] of [
        [0.25, 0.3],
        [0.55, 0.62],
        [0.85, 0.88],
      ] as const) {
        db.prepare(
          `INSERT INTO minigame_session_checkpoints (session_token, user_id, game_id, score, events_count, received_at_ms)
           VALUES (?, ?, 'sector13_match3', ?, ?, ?)`
        ).run(
          token,
          userRow.user_id,
          Math.floor(score * fracScore),
          10,
          startedAt + Math.floor(elapsedMs * fracTime)
        );
      }
      vi.advanceTimersByTime(elapsedMs);
      return token;
    };

    // Reverse order bidirectional binding: /gate-result first with 12,000 -> /runs with 20,000 MUST be rejected
    const tokReverse = await createProgressedS13Session(12_000, 45_000);
    const gateOk = await agent.post('/api/v1/minigames/sector13/gate-result').send({
      session_token: tokReverse,
      gate_id: 1,
      victory: true,
      stars: 3,
      score: 12_000,
    });
    expect(gateOk.status).toBe(200);

    const mismatchedRun = await agent.post('/api/v1/minigames/sector13_match3/runs').send({
      session_token: tokReverse,
      score: 20_000,
      duration_ms: 45_000,
    });
    expect(mismatchedRun.status).toBe(400);

    // On a clean session, matching /gate-result -> /runs with the exact same score succeeds
    const tokReverseValid = await createProgressedS13Session(12_000, 45_000);
    const gateOk2 = await agent.post('/api/v1/minigames/sector13/gate-result').send({
      session_token: tokReverseValid,
      gate_id: 1,
      victory: true,
      stars: 3,
      score: 12_000,
    });
    expect(gateOk2.status).toBe(200);

    const matchedRun = await agent.post('/api/v1/minigames/sector13_match3/runs').send({
      session_token: tokReverseValid,
      score: 12_000,
      duration_ms: 45_000,
    });
    expect(matchedRun.status).toBe(201);

    // Trigger 4 more distinct strikes via /gate-result (locked gate 8) -> reaches 5 total strikes -> 429 cooldown
    for (let i = 0; i < 4; i += 1) {
      const badTok = await createProgressedS13Session(10_000, 20_000);
      const lockedRes = await agent.post('/api/v1/minigames/sector13/gate-result').send({
        session_token: badTok,
        gate_id: 8,
        victory: true,
        stars: 3,
        score: 10_000,
      });
      expect(lockedRes.status).toBe(403);
    }

    // Now BOTH /gate-result and /endless-result must enforce 429 cooldown!
    const blockedGate = await agent.post('/api/v1/minigames/sector13/gate-result').send({
      session_token: tokReverse,
      gate_id: 1,
      victory: true,
      stars: 3,
      score: 12_000,
    });
    expect(blockedGate.status).toBe(429);

    const blockedEndless = await agent.post('/api/v1/minigames/sector13/endless-result').send({
      session_token: tokReverse,
      wave: 2,
      score: 12_000,
    });
    expect(blockedEndless.status).toBe(429);

    db.close();
  });

  it('[item 9] pushes locked cell with embedded crystal into clearedCells only ONCE when blasted by a bomb', () => {
    const board = makeNonMatchingBoard();
    // Place red 3-match with a Bomb at (4,4)
    setTile(board, 4, 3, 'red');
    setTile(board, 4, 4, 'red', 'bomb');
    setTile(board, 4, 5, 'red');

    // Place a LOCKED cell with an embedded crystal at (4,2) (Manhattan distance 2 from bomb at 4,4)
    setTile(board, 4, 2, 'emerald', 'none', true);
    board[4][2].locked = true;

    const res = resolveMatchesOnBoard(board, [], DEFAULT_BONUSES, 1);
    expect(res.triggeredBomb).toBe(true);
    expect(board[4][2].locked).toBe(false);
    expect(board[4][2].tile).toBeNull();

    const hitsAt42 = res.clearedCells.filter((c) => c.row === 4 && c.col === 2);
    expect(hitsAt42).toHaveLength(1);
    expect(hitsAt42[0].hadCrystal).toBe(true);
    expect(res.crystalsCollected).toBe(1);
  });

  it('[items 12 & 13] uses earliest best-score timestamp for leaderboard achieved_at, rejects non-number scores, and soft-rejects fast Beginner Minesweeper wins', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-05T12:00:00Z'));

    const { db, createUser, loginAs } = setupTestServer();
    createUser('lb_tester', 'user');
    const agent = await loginAs('lb_tester');

    // 1. Non-number score rejected with 400
    const sBad = await agent.post('/api/v1/minigames/dino/sessions').expect(201);
    vi.advanceTimersByTime(5_000);
    const strScoreRun = await agent.post('/api/v1/minigames/dino/runs').send({
      session_token: sBad.body.session_token,
      score: '200',
      duration_ms: 5_000,
    });
    expect(strScoreRun.status).toBe(400);

    const nullScoreCp = await agent
      .post(`/api/v1/minigames/dino/sessions/${sBad.body.session_token}/checkpoint`)
      .send({ score: null, events_count: 1 });
    expect(nullScoreCp.status).toBe(400);

    // 2. Fast Beginner Minesweeper win (<1.5s, <=900 pts) -> soft_reject with 0 strikes
    vi.advanceTimersByTime(3_000);
    const sMine = await agent.post('/api/v1/minigames/minesweeper/sessions').expect(201);
    vi.advanceTimersByTime(1_200);
    const fastMine = await agent.post('/api/v1/minigames/minesweeper/runs').send({
      session_token: sMine.body.session_token,
      score: 850,
      duration_ms: 1_200,
    });
    expect(fastMine.status).toBe(400);
    expect(fastMine.body.soft_reject).toBe(true);

    const mineStrikes = db
      .prepare("SELECT COUNT(*) AS cnt FROM minigame_security_events WHERE game_id = 'minesweeper'")
      .get() as { cnt: number };
    expect(mineStrikes.cnt).toBe(0);

    // 3. Leaderboard achieved_at uses earliest timestamp of best_score (not a later lower-score run)
    vi.advanceTimersByTime(3_000);
    const sBest = await agent.post('/api/v1/minigames/dino/sessions').expect(201);
    vi.advanceTimersByTime(12_000);
    await agent
      .post(`/api/v1/minigames/dino/sessions/${sBest.body.session_token}/checkpoint`)
      .send({ score: 250, events_count: 1 })
      .expect(200);
    vi.advanceTimersByTime(6_000);
    const bestRun = await agent
      .post('/api/v1/minigames/dino/runs')
      .send({
        session_token: sBest.body.session_token,
        score: 400,
        duration_ms: 18_000,
      })
      .expect(201);
    const bestRunRow = db
      .prepare('SELECT created_at FROM minigame_runs WHERE id = ?')
      .get(bestRun.body.run_id) as { created_at: string };

    // Wait 5 minutes and submit a LOWER score (150)
    vi.advanceTimersByTime(5 * 60_000);
    const sLower = await agent.post('/api/v1/minigames/dino/sessions').expect(201);
    vi.advanceTimersByTime(6_000);
    await agent
      .post('/api/v1/minigames/dino/runs')
      .send({
        session_token: sLower.body.session_token,
        score: 150,
        duration_ms: 6_000,
      })
      .expect(201);

    const listRes = await agent.get('/api/v1/minigames').expect(200);
    const dinoItem = (
      listRes.body as Array<{
        config: { game_id: string };
        leaderboard: Array<{ best_score: number; achieved_at: string }>;
      }>
    ).find((g) => g.config.game_id === 'dino');
    expect(dinoItem).toBeDefined();
    expect(dinoItem!.leaderboard).toHaveLength(1);
    expect(dinoItem!.leaderboard[0].best_score).toBe(400);
    expect(dinoItem!.leaderboard[0].achieved_at).toBe(bestRunRow.created_at);

    db.close();
  });

  it('accepts legitimate sector13_match3 Endless Rift runs above 1_000_000 and rejects scores above rule.max_score_cap (20_000_001)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-06T12:00:00Z'));

    const { db, createUser, loginAs } = setupTestServer();
    createUser('rift_champion', 'user');
    const agent = await loginAs('rift_champion');

    // 1. Legitimate 12-wave Endless Rift run scoring 1_267_475 over 6 minutes with real checkpoints
    const sessRes = await agent.post('/api/v1/minigames/sector13_match3/sessions').expect(201);
    const token = sessRes.body.session_token as string;

    // Opening checkpoint within first 5s
    vi.advanceTimersByTime(5_000);
    await agent
      .post(`/api/v1/minigames/sector13_match3/sessions/${token}/checkpoint`)
      .send({ score: 4_000, events_count: 8 })
      .expect(200);

    // 23 more checkpoints every 15s (total 350s elapsed), climbing smoothly above 1_000_000
    let lastScore = 4_000;
    for (let i = 1; i <= 23; i += 1) {
      vi.advanceTimersByTime(15_000);
      lastScore = Math.min(1_240_000, 4_000 + i * 54_000);
      const cpRes = await agent
        .post(`/api/v1/minigames/sector13_match3/sessions/${token}/checkpoint`)
        .send({ score: lastScore, events_count: 8 + i * 12 });
      expect(cpRes.status).toBe(200);
      expect(cpRes.body.accepted).toBe(true);
    }
    expect(lastScore).toBeGreaterThan(1_000_000);

    // Final 10s -> total 360s, final score 1_267_475
    vi.advanceTimersByTime(10_000);
    const runRes = await agent.post('/api/v1/minigames/sector13_match3/runs').send({
      session_token: token,
      score: 1_267_475,
      duration_ms: 360_000,
    });
    expect(runRes.status).toBe(201);
    expect(runRes.body.best_score).toBe(1_267_475);

    const endlessRes = await agent.post('/api/v1/minigames/sector13/endless-result').send({
      session_token: token,
      wave: 12,
      score: 1_267_475,
    });
    expect(endlessRes.status).toBe(200);
    expect(endlessRes.body.endless_best_wave).toBe(12);
    expect(endlessRes.body.endless_best_score).toBe(1_267_475);

    // 2. Scores above rule.max_score_cap (20_000_001) are still rejected with HTTP 400 everywhere
    resetMiniGameRateLimitsForDb(db);
    vi.advanceTimersByTime(3_000);
    const overCapSess = await agent.post('/api/v1/minigames/sector13_match3/sessions').expect(201);
    const overCapToken = overCapSess.body.session_token as string;
    vi.advanceTimersByTime(10_000);

    const overCapCp = await agent
      .post(`/api/v1/minigames/sector13_match3/sessions/${overCapToken}/checkpoint`)
      .send({ score: 20_000_001, events_count: 50 });
    expect(overCapCp.status).toBe(400);

    const overCapRun = await agent.post('/api/v1/minigames/sector13_match3/runs').send({
      session_token: overCapToken,
      score: 20_000_001,
      duration_ms: 10_000,
    });
    expect(overCapRun.status).toBe(400);

    const overCapEndless = await agent.post('/api/v1/minigames/sector13/endless-result').send({
      session_token: overCapToken,
      wave: 12,
      score: 20_000_001,
    });
    expect(overCapEndless.status).toBe(400);

    db.close();
  });

  it('accepts fast legitimate Minesweeper & Dino Memory wins, >450 checkpoint long sessions, high Tetris/Dino scores, and rejects over-cap scores', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-07T12:00:00Z'));

    // 1. validateDurationAndCaps: fast legitimate wins pass, instant 15-coin farms without checkpoints fail
    const mineRule = getMiniGameAntiCheatRule('minesweeper');
    const memRule = getMiniGameAntiCheatRule('dino_memory');

    expect(
      validateDurationAndCaps({
        gameId: 'minesweeper',
        rule: mineRule,
        score: 850,
        serverElapsedMs: 2_500,
        clientDurationMs: 2_500,
        hasCheckpoints: false,
      }).ok
    ).toBe(true);
    expect(
      validateDurationAndCaps({
        gameId: 'minesweeper',
        rule: mineRule,
        score: 1_800,
        serverElapsedMs: 4_500,
        clientDurationMs: 4_500,
        hasCheckpoints: false,
      }).ok
    ).toBe(false);

    expect(
      validateDurationAndCaps({
        gameId: 'dino_memory',
        rule: memRule,
        score: 1_505,
        serverElapsedMs: 4_000,
        clientDurationMs: 4_000,
        hasCheckpoints: false,
      }).ok
    ).toBe(true);
    expect(
      validateDurationAndCaps({
        gameId: 'dino_memory',
        rule: memRule,
        score: 3_750,
        serverElapsedMs: 4_500,
        clientDurationMs: 4_500,
        hasCheckpoints: false,
      }).ok
    ).toBe(false);

    // Also verify Stack telemetry accepts >300 drops up to new cap (500/600)
    const stackDrops = Array.from({ length: 320 }, (_, i) => 1000 + i * 620 + ((i * 37) % 80));
    expect(
      validateStackTelemetry({
        score: 320,
        serverElapsedMs: stackDrops[stackDrops.length - 1] + 500,
        telemetry: {
          kind: 'stack',
          floors_built: 320,
          perfect_drops: 50,
          max_combo: 5,
          drop_timestamps_ms: stackDrops,
        },
      }).ok
    ).toBe(true);
    expect(MINIGAME_RATE_LIMITS.max_checkpoints_per_session).toBe(1_600);

    const { db, createUser, loginAs } = setupTestServer();
    const userId = createUser('marathon_player', 'user');
    const agent = await loginAs('marathon_player');

    // 2. Long session (> 450 checkpoints, ~41.5 minutes) does not drop checkpoints or fail final_checkpoint_gap_too_large
    const longSess = await agent.post('/api/v1/minigames/minesweeper/sessions').expect(201);
    const longToken = longSess.body.session_token as string;
    const longStart = Date.now();
    const insertCp = db.prepare(
      `INSERT INTO minigame_session_checkpoints (session_token, user_id, game_id, score, events_count, received_at_ms)
       VALUES (?, ?, ?, ?, ?, ?)`
    );

    // Seed 540 checkpoints spaced 4.5s apart (40.5 min elapsed)
    const seedLongCps = db.transaction(() => {
      for (let i = 1; i <= 540; i += 1) {
        insertCp.run(longToken, userId, 'minesweeper', i * 10, i, longStart + i * 4_500);
      }
    });
    seedLongCps();

    vi.advanceTimersByTime(540 * 4_500 + 5_000);
    const cp541 = await agent
      .post(`/api/v1/minigames/minesweeper/sessions/${longToken}/checkpoint`)
      .send({ score: 5_420, events_count: 541 })
      .expect(200);
    expect(cp541.body.checkpoint_count).toBe(541);

    vi.advanceTimersByTime(5_000);
    const longRun = await agent
      .post('/api/v1/minigames/minesweeper/runs')
      .send({
        session_token: longToken,
        score: 5_450,
        duration_ms: 540 * 4_500 + 10_000,
      })
      .expect(201);
    expect(longRun.body.score).toBe(5_450);

    // 3. Tetris > 1_000_000 (1_250_000) succeeds with valid duration & checkpoints; 2_000_001 is rejected with 400
    resetMiniGameRateLimitsForDb(db);
    vi.advanceTimersByTime(3_000);
    const tetSess = await agent.post('/api/v1/minigames/tetris/sessions').expect(201);
    const tetToken = tetSess.body.session_token as string;
    const tetStart = Date.now();
    const tetDuration = 1_000 * 1_000; // 1000s (~16.7 min), avg 1250 pts/s < 1600
    const tetSteps = 100;
    const seedTetCps = db.transaction(() => {
      for (let i = 1; i <= tetSteps; i += 1) {
        const t = Math.floor((i * tetDuration) / (tetSteps + 1));
        const sc = Math.floor((i * 1_240_000) / tetSteps);
        insertCp.run(tetToken, userId, 'tetris', sc, i * 5, tetStart + t);
      }
    });
    seedTetCps();
    vi.advanceTimersByTime(tetDuration);
    const tetOk = await agent
      .post('/api/v1/minigames/tetris/runs')
      .send({
        session_token: tetToken,
        score: 1_250_000,
        duration_ms: tetDuration,
      })
      .expect(201);
    expect(tetOk.body.score).toBe(1_250_000);

    resetMiniGameRateLimitsForDb(db);
    vi.advanceTimersByTime(3_000);
    const tetOverSess = await agent.post('/api/v1/minigames/tetris/sessions').expect(201);
    vi.advanceTimersByTime(10_000);
    const tetOver = await agent.post('/api/v1/minigames/tetris/runs').send({
      session_token: tetOverSess.body.session_token,
      score: 2_000_001,
      duration_ms: 10_000,
    });
    expect(tetOver.status).toBe(400);

    // 4. Dino > 30_000 (45_000) succeeds with valid duration & checkpoints; 150_001 is rejected with 400
    resetMiniGameRateLimitsForDb(db);
    vi.advanceTimersByTime(3_000);
    const dinoSess = await agent.post('/api/v1/minigames/dino/sessions').expect(201);
    const dinoToken = dinoSess.body.session_token as string;
    const dinoStart = Date.now();
    const dinoDuration = 1_000 * 1_000; // 1000s (~16.7 min), avg 45 pts/s < 75
    const dinoSteps = 80;
    const seedDinoCps = db.transaction(() => {
      for (let i = 1; i <= dinoSteps; i += 1) {
        const t = Math.floor((i * dinoDuration) / (dinoSteps + 1));
        const sc = Math.floor((i * 44_800) / dinoSteps);
        insertCp.run(dinoToken, userId, 'dino', sc, i, dinoStart + t);
      }
    });
    seedDinoCps();
    vi.advanceTimersByTime(dinoDuration);
    const dinoOk = await agent
      .post('/api/v1/minigames/dino/runs')
      .send({
        session_token: dinoToken,
        score: 45_000,
        duration_ms: dinoDuration,
      })
      .expect(201);
    expect(dinoOk.body.score).toBe(45_000);

    resetMiniGameRateLimitsForDb(db);
    vi.advanceTimersByTime(3_000);
    const dinoOverSess = await agent.post('/api/v1/minigames/dino/sessions').expect(201);
    vi.advanceTimersByTime(10_000);
    const dinoOver = await agent.post('/api/v1/minigames/dino/runs').send({
      session_token: dinoOverSess.body.session_token,
      score: 150_001,
      duration_ms: 10_000,
    });
    expect(dinoOver.status).toBe(400);

    db.close();
  });
});
