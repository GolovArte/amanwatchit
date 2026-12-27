import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { hashPassword } from '../server/core/security.ts';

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

function buildHumanStackDrops(count: number, startOffsetMs = 1100): number[] {
  const timestamps: number[] = [];
  let t = startOffsetMs;
  for (let i = 0; i < count; i++) {
    // Realistic human cadence (~550-740ms with natural variance)
    const jitter = ((i * 73) % 190) - 90;
    t += 640 + jitter;
    timestamps.push(t);
  }
  return timestamps;
}

describe('Mini-game anti-cheat & admin moderation', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps anti-cheat thresholds out of client-bundled src/types/minigames.ts', () => {
    const clientCatalogPath = path.resolve(process.cwd(), 'src/types/minigames.ts');
    const source = fs.readFileSync(clientCatalogPath, 'utf8');
    expect(source).not.toContain('max_plausible_score_per_second');
    expect(source).not.toContain('plausible_score_grace');
    expect(source).not.toContain('min_duration_ms');
    expect(source).not.toContain('max_score_cap');
  });

  it('rejects instant 250ms fake runs exploiting legacy grace buffers and logs security events', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));

    const { db, createUser, loginAs } = setupTestServer();
    createUser('fastfarmer', 'user');
    const agent = await loginAs('fastfarmer');

    // Attempt 1: StackTower 250ms fake with score=10
    const s1 = await agent.post('/api/v1/minigames/stack/sessions').expect(201);
    expect(s1.body.session_seed).toBeTruthy();
    expect(s1.body.checkpoint_interval_ms).toBeGreaterThanOrEqual(4000);

    vi.advanceTimersByTime(250);
    const r1 = await agent.post('/api/v1/minigames/stack/runs').send({
      session_token: s1.body.session_token,
      score: 10,
      duration_ms: 250,
    });
    expect(r1.status).toBe(400);

    // Attempt 2: Zuma 300ms fake with score=400
    vi.advanceTimersByTime(2500);
    const s2 = await agent.post('/api/v1/minigames/zuma/sessions').expect(201);
    vi.advanceTimersByTime(300);
    const r2 = await agent.post('/api/v1/minigames/zuma/runs').send({
      session_token: s2.body.session_token,
      score: 400,
      duration_ms: 300,
    });
    expect(r2.status).toBe(400);

    // Attempt 3: Dino 280ms fake with score=180
    vi.advanceTimersByTime(2500);
    const s3 = await agent.post('/api/v1/minigames/dino/sessions').expect(201);
    vi.advanceTimersByTime(280);
    const r3 = await agent.post('/api/v1/minigames/dino/runs').send({
      session_token: s3.body.session_token,
      score: 180,
      duration_ms: 280,
    });
    expect(r3.status).toBe(400);

    const events = db
      .prepare('SELECT game_id, score, reason FROM minigame_security_events ORDER BY id ASC')
      .all() as Array<{ game_id: string; score: number; reason: string }>;
    expect(events).toHaveLength(3);
    expect(events.every((e) => e.reason.startsWith('duration_too_short'))).toBe(true);

    // Verify zero coins awarded & zero runs recorded
    const runsCount = db.prepare('SELECT COUNT(*) AS cnt FROM minigame_runs').get() as {
      cnt: number;
    };
    expect(runsCount.cnt).toBe(0);
    db.close();
  });

  it('blocks the sleep(250s) -> single submit attack without server checkpoints (Zuma & Stack)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));

    const { db, createUser, loginAs } = setupTestServer();
    createUser('sleeper', 'user');
    const agent = await loginAs('sleeper');

    // Attack 1: Zuma sleep(250s) -> submit score=50000 (exceeds cap & has no checkpoints)
    const zSession = await agent.post('/api/v1/minigames/zuma/sessions').expect(201);
    vi.advanceTimersByTime(250_000);
    const zRes = await agent.post('/api/v1/minigames/zuma/runs').send({
      session_token: zSession.body.session_token,
      score: 50000,
      duration_ms: 250_000,
    });
    expect(zRes.status).toBe(400);

    // Attack 2: Zuma sleep(120s) -> submit plausible-looking score=8000 with ZERO checkpoints
    vi.advanceTimersByTime(3_000);
    const zSession2 = await agent.post('/api/v1/minigames/zuma/sessions').expect(201);
    vi.advanceTimersByTime(120_000);
    const zRes2 = await agent.post('/api/v1/minigames/zuma/runs').send({
      session_token: zSession2.body.session_token,
      score: 8000,
      duration_ms: 120_000,
      telemetry: {
        kind: 'zuma',
        shots_fired: 140,
        matches_cleared: 80,
        max_combo: 3,
        waves_cleared: 4,
        milestone_timestamps_ms: Array.from({ length: 80 }, (_, i) => (i + 1) * 1400),
      },
    });
    expect(zRes2.status).toBe(400);

    // Attack 3: Stack sleep(100s) -> send 0-score checkpoints then dump score=100 at the end
    vi.advanceTimersByTime(3_000);
    const stSession = await agent.post('/api/v1/minigames/stack/sessions').expect(201);
    for (let i = 0; i < 6; i++) {
      vi.advanceTimersByTime(15_000);
      await agent
        .post(`/api/v1/minigames/stack/sessions/${stSession.body.session_token}/checkpoint`)
        .send({ score: 0, events_count: 0 })
        .expect(200);
    }
    vi.advanceTimersByTime(5_000);
    const stRes = await agent.post('/api/v1/minigames/stack/runs').send({
      session_token: stSession.body.session_token,
      score: 100,
      duration_ms: 95_000,
      telemetry: {
        kind: 'stack',
        drop_timestamps_ms: buildHumanStackDrops(100),
        floors_built: 100,
        perfect_drops: 20,
        max_combo: 4,
      },
    });
    expect(stRes.status).toBe(400);

    db.close();
  });

  it('rejects forged Stack and Zuma telemetry (missing, mismatched, robotic cadence, impossible shots)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));

    const { db, createUser, loginAs } = setupTestServer();
    createUser('botter', 'user');
    const agent = await loginAs('botter');

    // 1. Stack without telemetry
    const s1 = await agent.post('/api/v1/minigames/stack/sessions').expect(201);
    vi.advanceTimersByTime(8_000);
    const r1 = await agent.post('/api/v1/minigames/stack/runs').send({
      session_token: s1.body.session_token,
      score: 10,
      duration_ms: 8_000,
    });
    expect(r1.status).toBe(400);

    // 2. Stack with robotic constant 500ms intervals (stddev = 0)
    vi.advanceTimersByTime(3_000);
    const s2 = await agent.post('/api/v1/minigames/stack/sessions').expect(201);
    vi.advanceTimersByTime(6_000);
    await agent
      .post(`/api/v1/minigames/stack/sessions/${s2.body.session_token}/checkpoint`)
      .send({ score: 8, events_count: 8 })
      .expect(200);
    vi.advanceTimersByTime(5_000);
    const r2 = await agent.post('/api/v1/minigames/stack/runs').send({
      session_token: s2.body.session_token,
      score: 14,
      duration_ms: 11_000,
      telemetry: {
        kind: 'stack',
        drop_timestamps_ms: Array.from({ length: 14 }, (_, i) => 1000 + i * 500),
        floors_built: 14,
        perfect_drops: 5,
        max_combo: 2,
      },
    });
    expect(r2.status).toBe(400);

    // 3. Zuma with inconsistent score vs matches_cleared (only 2 matches yet claims 1500 pts)
    vi.advanceTimersByTime(3_000);
    const s3 = await agent.post('/api/v1/minigames/zuma/sessions').expect(201);
    vi.advanceTimersByTime(6_000);
    await agent
      .post(`/api/v1/minigames/zuma/sessions/${s3.body.session_token}/checkpoint`)
      .send({ score: 700, events_count: 1 })
      .expect(200);
    vi.advanceTimersByTime(6_000);
    const r3 = await agent.post('/api/v1/minigames/zuma/runs').send({
      session_token: s3.body.session_token,
      score: 1500,
      duration_ms: 12_000,
      telemetry: {
        kind: 'zuma',
        shots_fired: 5,
        matches_cleared: 2,
        max_combo: 1,
        waves_cleared: 0,
        milestone_timestamps_ms: [3200, 7900],
      },
    });
    expect(r3.status).toBe(400);

    db.close();
  });

  it('blocks rapid session spam, invalidates prior open sessions, prevents token replay, and enforces session TTL', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));

    const { db, createUser, loginAs } = setupTestServer();
    createUser('spammer', 'user');
    const agent = await loginAs('spammer');

    // Start session 1
    const s1 = await agent.post('/api/v1/minigames/dino/sessions').expect(201);

    // Rapid second start within 500ms -> 429 rate limit
    vi.advanceTimersByTime(500);
    const spamRes = await agent.post('/api/v1/minigames/dino/sessions');
    expect(spamRes.status).toBe(429);

    // After 2.5s -> session 2 succeeds and invalidates session 1
    vi.advanceTimersByTime(2_500);
    const s2 = await agent.post('/api/v1/minigames/dino/sessions').expect(201);

    // Submitting with invalidated session 1 fails with 409
    vi.advanceTimersByTime(6_000);
    const oldSessionRes = await agent.post('/api/v1/minigames/dino/runs').send({
      session_token: s1.body.session_token,
      score: 150,
      duration_ms: 6_000,
    });
    expect(oldSessionRes.status).toBe(409);

    // Session 2 valid run succeeds, replay fails with 409
    const validRes = await agent
      .post('/api/v1/minigames/dino/runs')
      .send({
        session_token: s2.body.session_token,
        score: 200,
        duration_ms: 6_000,
      })
      .expect(201);
    expect(validRes.body.coins_awarded).toBe(2);

    const replayRes = await agent.post('/api/v1/minigames/dino/runs').send({
      session_token: s2.body.session_token,
      score: 200,
      duration_ms: 6_000,
    });
    expect(replayRes.status).toBe(409);

    // Expired session TTL (> 30 min) is rejected
    vi.advanceTimersByTime(3_000);
    const s3 = await agent.post('/api/v1/minigames/dino/sessions').expect(201);
    vi.advanceTimersByTime(35 * 60_000);
    const expiredRes = await agent.post('/api/v1/minigames/dino/runs').send({
      session_token: s3.body.session_token,
      score: 100,
      duration_ms: 35 * 60_000,
    });
    expect(expiredRes.status).toBe(400);

    db.close();
  });

  it('triggers a 15-minute 429 cooldown after 5 anti-cheat rejections within 10 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));

    const { db, createUser, loginAs } = setupTestServer();
    createUser('repeatoffender', 'user');
    const agent = await loginAs('repeatoffender');

    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(2_500);
      const s = await agent.post('/api/v1/minigames/dino/sessions').expect(201);
      vi.advanceTimersByTime(250);
      await agent
        .post('/api/v1/minigames/dino/runs')
        .send({
          session_token: s.body.session_token,
          score: 300,
          duration_ms: 250,
        })
        .expect(400);
    }

    // 6th attempt -> blocked with 429 cooldown
    vi.advanceTimersByTime(3_000);
    const blockedStart = await agent.post('/api/v1/minigames/dino/sessions');
    expect(blockedStart.status).toBe(429);
    expect(String(blockedStart.body.detail)).toContain('ограничен');

    // After 16 minutes -> cooldown expires and session start works again
    vi.advanceTimersByTime(16 * 60_000);
    const unblockedStart = await agent.post('/api/v1/minigames/dino/sessions');
    expect(unblockedStart.status).toBe(201);

    db.close();
  });

  it('accepts legitimate Stack & Zuma runs with checkpoints and valid telemetry, and supports admin moderation', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));

    const { db, createUser, loginAs } = setupTestServer();
    const aliceId = createUser('alice_legit', 'user');
    createUser('boss_admin', 'admin');

    const alice = await loginAs('alice_legit');
    const admin = await loginAs('boss_admin');

    // 1. Legitimate Stack run: 18 floors over ~15 seconds with checkpoints & realistic drop timestamps
    const stackSession = await alice.post('/api/v1/minigames/stack/sessions').expect(201);
    const drops = buildHumanStackDrops(18, 900);
    const totalStackDuration = drops[drops.length - 1] + 550;

    vi.advanceTimersByTime(6_000);
    await alice
      .post(`/api/v1/minigames/stack/sessions/${stackSession.body.session_token}/checkpoint`)
      .send({ score: 8, events_count: 8 })
      .expect(200);

    vi.advanceTimersByTime(6_000);
    await alice
      .post(`/api/v1/minigames/stack/sessions/${stackSession.body.session_token}/checkpoint`)
      .send({ score: 15, events_count: 15 })
      .expect(200);

    vi.advanceTimersByTime(Math.max(1_000, totalStackDuration - 12_000));
    const stackRun = await alice
      .post('/api/v1/minigames/stack/runs')
      .send({
        session_token: stackSession.body.session_token,
        score: 18,
        duration_ms: totalStackDuration,
        telemetry: {
          kind: 'stack',
          drop_timestamps_ms: drops,
          floors_built: 18,
          perfect_drops: 6,
          max_combo: 3,
        },
      })
      .expect(201);

    expect(stackRun.body.score).toBe(18);
    expect(stackRun.body.coins_awarded).toBe(3); // 18 / 5 = 3 coins
    expect(stackRun.body.is_new_best).toBe(true);
    expect(stackRun.body.duration_ms).toBeGreaterThanOrEqual(12_000);

    // 2. Legitimate Zuma run: 1050 pts over 18 seconds with checkpoints & consistent telemetry
    vi.advanceTimersByTime(3_000);
    const zumaSession = await alice.post('/api/v1/minigames/zuma/sessions').expect(201);

    vi.advanceTimersByTime(6_000);
    await alice
      .post(`/api/v1/minigames/zuma/sessions/${zumaSession.body.session_token}/checkpoint`)
      .send({ score: 360, events_count: 6 })
      .expect(200);

    vi.advanceTimersByTime(6_000);
    await alice
      .post(`/api/v1/minigames/zuma/sessions/${zumaSession.body.session_token}/checkpoint`)
      .send({ score: 780, events_count: 12 })
      .expect(200);

    vi.advanceTimersByTime(6_000);
    const zumaRun = await alice
      .post('/api/v1/minigames/zuma/runs')
      .send({
        session_token: zumaSession.body.session_token,
        score: 1050,
        duration_ms: 18_000,
        telemetry: {
          kind: 'zuma',
          shots_fired: 22,
          matches_cleared: 15,
          max_combo: 2,
          waves_cleared: 1,
          milestone_timestamps_ms: [
            1800, 2900, 4100, 5200, 6100, 7400, 8600, 9900, 11000, 12100, 13400, 14600, 15500,
            16400, 17100, 17400,
          ],
        },
      })
      .expect(201);

    expect(zumaRun.body.score).toBe(1050);
    expect(zumaRun.body.coins_awarded).toBe(7); // 1050 / 150 = 7 coins

    // 3. Regular user cannot access admin moderation endpoints
    await alice.get('/api/v1/admin/minigames/security-events').expect(403);
    await alice.get('/api/v1/admin/minigames/stack/runs').expect(403);
    await alice.delete(`/api/v1/admin/minigames/stack/runs/${stackRun.body.run_id}`).expect(403);

    // 4. Admin can view runs and delete a specific run -> leaderboard recalculates immediately
    const runsList = await admin.get('/api/v1/admin/minigames/stack/runs').expect(200);
    expect(runsList.body.runs).toHaveLength(1);
    expect(runsList.body.leaderboard).toHaveLength(1);

    const delSingle = await admin
      .delete(`/api/v1/admin/minigames/stack/runs/${stackRun.body.run_id}`)
      .expect(200);
    expect(delSingle.body.deleted_count).toBe(1);
    expect(delSingle.body.leaderboard).toHaveLength(0);

    // 5. Admin can wipe all runs for a user in Zuma -> leaderboard recalculates
    const delUser = await admin
      .delete(`/api/v1/admin/minigames/zuma/users/${aliceId}`)
      .expect(200);
    expect(delUser.body.deleted_count).toBe(1);
    expect(delUser.body.leaderboard).toHaveLength(0);

    // 6. Trigger one failed attempt and verify admin sees it in security events
    vi.advanceTimersByTime(3_000);
    const badSess = await alice.post('/api/v1/minigames/zuma/sessions').expect(201);
    vi.advanceTimersByTime(200);
    await alice
      .post('/api/v1/minigames/zuma/runs')
      .send({ session_token: badSess.body.session_token, score: 500, duration_ms: 200 })
      .expect(400);

    const secEvents = await admin
      .get('/api/v1/admin/minigames/security-events?game_id=zuma')
      .expect(200);
    expect(secEvents.body.length).toBeGreaterThanOrEqual(1);
    expect(secEvents.body[0].username).toBe('alice_legit');
    expect(secEvents.body[0].game_id).toBe('zuma');

    db.close();
  });

  it('saves legitimate results across Sector 13 Match-3 and all other active mini-games without false rejections', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-02T12:00:00Z'));

    const { db, createUser, loginAs } = setupTestServer();
    createUser('allgames_player', 'user');
    const agent = await loginAs('allgames_player');

    const advanceGap = () => vi.advanceTimersByTime(3_000);

    // 1. Sector 13 Match-3: Gate 2 legit high-scoring Frenzy x5 + radius-4 bomb chain + timeBonus (+4,199) -> 75,229 pts in 45s
    const s13 = await agent.post('/api/v1/minigames/sector13_match3/sessions').expect(201);
    const s13Progress = [4_200, 12_800, 26_500, 48_900, 61_400, 71_030];
    for (const cpScore of s13Progress) {
      vi.advanceTimersByTime(6_500);
      await agent
        .post(`/api/v1/minigames/sector13_match3/sessions/${s13.body.session_token}/checkpoint`)
        .send({ score: cpScore, events_count: 1 })
        .expect(200);
    }
    vi.advanceTimersByTime(6_000);
    const s13Run = await agent
      .post('/api/v1/minigames/sector13_match3/runs')
      .send({
        session_token: s13.body.session_token,
        score: 75_229,
        duration_ms: 45_000,
      })
      .expect(201);
    expect(s13Run.body.score).toBe(75_229);
    expect(s13Run.body.best_score).toBe(75_229);
    expect(s13Run.body.coins_awarded).toBeGreaterThan(0);

    // Sector 13 cheat check: instant 250ms fake is still blocked
    advanceGap();
    const s13Fake = await agent.post('/api/v1/minigames/sector13_match3/sessions').expect(201);
    vi.advanceTimersByTime(250);
    await agent
      .post('/api/v1/minigames/sector13_match3/runs')
      .send({
        session_token: s13Fake.body.session_token,
        score: 12_000,
        duration_ms: 250,
      })
      .expect(400);

    // 2. Minesweeper: loss keeps 50% of previous score (600 -> 300) AND Expert victory with +1,200 bonus
    advanceGap();
    const msLoss = await agent.post('/api/v1/minigames/minesweeper/sessions').expect(201);
    vi.advanceTimersByTime(7_000);
    await agent
      .post(`/api/v1/minigames/minesweeper/sessions/${msLoss.body.session_token}/checkpoint`)
      .send({ score: 600, events_count: 12 })
      .expect(200);
    vi.advanceTimersByTime(6_000);
    const msLossRun = await agent
      .post('/api/v1/minigames/minesweeper/runs')
      .send({
        session_token: msLoss.body.session_token,
        score: 300,
        duration_ms: 13_000,
      })
      .expect(201);
    expect(msLossRun.body.score).toBe(300);

    advanceGap();
    const msWin = await agent.post('/api/v1/minigames/minesweeper/sessions').expect(201);
    for (const cpScore of [900, 1_900, 3_100, 4_200, 4_600]) {
      vi.advanceTimersByTime(6_000);
      await agent
        .post(`/api/v1/minigames/minesweeper/sessions/${msWin.body.session_token}/checkpoint`)
        .send({ score: cpScore, events_count: 40 })
        .expect(200);
    }
    vi.advanceTimersByTime(3_000);
    const msWinRun = await agent
      .post('/api/v1/minigames/minesweeper/runs')
      .send({
        session_token: msWin.body.session_token,
        score: 5_850,
        duration_ms: 33_000,
      })
      .expect(201);
    expect(msWinRun.body.score).toBe(5_850);

    // 3. Solitaire: multi-step Undo dip + Auto-Complete cascade (+2,300 in 3s with victory bonus)
    advanceGap();
    const sol = await agent.post('/api/v1/minigames/solitaire/sessions').expect(201);
    vi.advanceTimersByTime(8_000);
    await agent
      .post(`/api/v1/minigames/solitaire/sessions/${sol.body.session_token}/checkpoint`)
      .send({ score: 1_200, events_count: 25 })
      .expect(200);
    vi.advanceTimersByTime(8_000);
    await agent
      .post(`/api/v1/minigames/solitaire/sessions/${sol.body.session_token}/checkpoint`)
      .send({ score: 850, events_count: 30 })
      .expect(200);
    vi.advanceTimersByTime(8_000);
    await agent
      .post(`/api/v1/minigames/solitaire/sessions/${sol.body.session_token}/checkpoint`)
      .send({ score: 1_800, events_count: 48 })
      .expect(200);
    vi.advanceTimersByTime(3_000);
    const solRun = await agent
      .post('/api/v1/minigames/solitaire/runs')
      .send({
        session_token: sol.body.session_token,
        score: 4_100,
        duration_ms: 27_000,
      })
      .expect(201);
    expect(solRun.body.score).toBe(4_100);

    // 4. Dino Memory: Hard 6x4 fast clear with hint dip + final accuracy/speed bonus jump (+1,745)
    advanceGap();
    const mem = await agent.post('/api/v1/minigames/dino_memory/sessions').expect(201);
    vi.advanceTimersByTime(7_000);
    await agent
      .post(`/api/v1/minigames/dino_memory/sessions/${mem.body.session_token}/checkpoint`)
      .send({ score: 1_600, events_count: 6 })
      .expect(200);
    vi.advanceTimersByTime(7_000);
    await agent
      .post(`/api/v1/minigames/dino_memory/sessions/${mem.body.session_token}/checkpoint`)
      .send({ score: 4_400, events_count: 11 })
      .expect(200);
    vi.advanceTimersByTime(2_000);
    const memRun = await agent
      .post('/api/v1/minigames/dino_memory/runs')
      .send({
        session_token: mem.body.session_token,
        score: 6_145,
        duration_ms: 16_000,
      })
      .expect(201);
    expect(memRun.body.score).toBe(6_145);

    // 5. Tetris: Level 10 back-to-back Tetris burst (+8,000 in 2s)
    advanceGap();
    const tet = await agent.post('/api/v1/minigames/tetris/sessions').expect(201);
    vi.advanceTimersByTime(10_000);
    await agent
      .post(`/api/v1/minigames/tetris/sessions/${tet.body.session_token}/checkpoint`)
      .send({ score: 8_000, events_count: 10 })
      .expect(200);
    vi.advanceTimersByTime(10_000);
    await agent
      .post(`/api/v1/minigames/tetris/sessions/${tet.body.session_token}/checkpoint`)
      .send({ score: 18_500, events_count: 20 })
      .expect(200);
    vi.advanceTimersByTime(2_000);
    const tetRun = await agent
      .post('/api/v1/minigames/tetris/runs')
      .send({
        session_token: tet.body.session_token,
        score: 26_500,
        duration_ms: 22_000,
      })
      .expect(201);
    expect(tetRun.body.score).toBe(26_500);

    // 6. Flappy Dino: 12s READY wait + 10s flight with aligned clientDurationMs
    advanceGap();
    const flappy = await agent.post('/api/v1/minigames/flappy_dino/sessions').expect(201);
    vi.advanceTimersByTime(6_000);
    await agent
      .post(`/api/v1/minigames/flappy_dino/sessions/${flappy.body.session_token}/checkpoint`)
      .send({ score: 0, events_count: 0 })
      .expect(200);
    vi.advanceTimersByTime(6_000);
    await agent
      .post(`/api/v1/minigames/flappy_dino/sessions/${flappy.body.session_token}/checkpoint`)
      .send({ score: 0, events_count: 0 })
      .expect(200);
    vi.advanceTimersByTime(6_000);
    await agent
      .post(`/api/v1/minigames/flappy_dino/sessions/${flappy.body.session_token}/checkpoint`)
      .send({ score: 50, events_count: 0 })
      .expect(200);
    vi.advanceTimersByTime(4_000);
    const flappyRun = await agent
      .post('/api/v1/minigames/flappy_dino/runs')
      .send({
        session_token: flappy.body.session_token,
        score: 95,
        duration_ms: 22_000,
      })
      .expect(201);
    expect(flappyRun.body.score).toBe(95);

    // 7. Dino Runner (quick 2.4s early cactus crash) + Subway Dino + DOOM 1993
    advanceGap();
    const dino = await agent.post('/api/v1/minigames/dino/sessions').expect(201);
    vi.advanceTimersByTime(2_400);
    const dinoRun = await agent
      .post('/api/v1/minigames/dino/runs')
      .send({ session_token: dino.body.session_token, score: 35, duration_ms: 2_400 })
      .expect(201);
    expect(dinoRun.body.score).toBe(35);

    advanceGap();
    const subway = await agent.post('/api/v1/minigames/subway/sessions').expect(201);
    vi.advanceTimersByTime(6_000);
    await agent
      .post(`/api/v1/minigames/subway/sessions/${subway.body.session_token}/checkpoint`)
      .send({ score: 950, events_count: 0 })
      .expect(200);
    vi.advanceTimersByTime(6_000);
    const subwayRun = await agent
      .post('/api/v1/minigames/subway/runs')
      .send({ session_token: subway.body.session_token, score: 2_100, duration_ms: 12_000 })
      .expect(201);
    expect(subwayRun.body.score).toBe(2_100);

    advanceGap();
    const doom = await agent.post('/api/v1/minigames/doom/sessions').expect(201);
    vi.advanceTimersByTime(7_000);
    await agent
      .post(`/api/v1/minigames/doom/sessions/${doom.body.session_token}/checkpoint`)
      .send({ score: 850, events_count: 0 })
      .expect(200);
    vi.advanceTimersByTime(5_000);
    const doomRun = await agent
      .post('/api/v1/minigames/doom/runs')
      .send({ session_token: doom.body.session_token, score: 2_050, duration_ms: 12_000 })
      .expect(201);
    expect(doomRun.body.score).toBe(2_050);

    // Verify all submitted games persisted into minigame_runs and listMiniGames reflects best_score
    const listRes = await agent.get('/api/v1/minigames').expect(200);
    const byId = new Map(
      (listRes.body as Array<{ config: { game_id: string }; user_progress: { best_score: number } }>).map(
        (g) => [g.config.game_id, g.user_progress.best_score]
      )
    );
    expect(byId.get('sector13_match3')).toBe(75_229);
    expect(byId.get('minesweeper')).toBe(5_850);
    expect(byId.get('solitaire')).toBe(4_100);
    expect(byId.get('dino_memory')).toBe(6_145);
    expect(byId.get('tetris')).toBe(26_500);
    expect(byId.get('flappy_dino')).toBe(95);
    expect(byId.get('dino')).toBe(35);
    expect(byId.get('subway')).toBe(2_100);
    expect(byId.get('doom')).toBe(2_050);

    db.close();
  });

  it('allows legitimate Solitaire Undo series, Memory multi-hints, and background pauses while still blocking sleep+dump', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-03T12:00:00Z'));

    const { db, createUser, loginAs } = setupTestServer();
    createUser('pause_undo_user', 'user');
    const agent = await loginAs('pause_undo_user');

    // 1. Solitaire: large multi-step Undo dip (2100 -> 400 = -1700, within 2500 tolerance)
    const sol = await agent.post('/api/v1/minigames/solitaire/sessions').expect(201);
    vi.advanceTimersByTime(7_000);
    await agent
      .post(`/api/v1/minigames/solitaire/sessions/${sol.body.session_token}/checkpoint`)
      .send({ score: 2_100, events_count: 35 })
      .expect(200);
    vi.advanceTimersByTime(6_000);
    await agent
      .post(`/api/v1/minigames/solitaire/sessions/${sol.body.session_token}/checkpoint`)
      .send({ score: 400, events_count: 10 })
      .expect(200);
    vi.advanceTimersByTime(6_000);
    const solRes = await agent
      .post('/api/v1/minigames/solitaire/runs')
      .send({
        session_token: sol.body.session_token,
        score: 1_250,
        duration_ms: 19_000,
      })
      .expect(201);
    expect(solRes.body.score).toBe(1_250);

    // 2. Dino Memory: 5 hints deducting ~500 pts (1600 -> 1100, within 600 tolerance)
    vi.advanceTimersByTime(3_000);
    const mem = await agent.post('/api/v1/minigames/dino_memory/sessions').expect(201);
    vi.advanceTimersByTime(7_000);
    await agent
      .post(`/api/v1/minigames/dino_memory/sessions/${mem.body.session_token}/checkpoint`)
      .send({ score: 1_600, events_count: 8 })
      .expect(200);
    vi.advanceTimersByTime(6_000);
    await agent
      .post(`/api/v1/minigames/dino_memory/sessions/${mem.body.session_token}/checkpoint`)
      .send({ score: 1_100, events_count: 10 })
      .expect(200);
    vi.advanceTimersByTime(6_000);
    const memRes = await agent
      .post('/api/v1/minigames/dino_memory/runs')
      .send({
        session_token: mem.body.session_token,
        score: 2_200,
        duration_ms: 19_000,
      })
      .expect(201);
    expect(memRes.body.score).toBe(2_200);

    // 3. Pause / background tab with deltaScore === 0: 90s idle gap should NOT fail insufficient_checkpoints
    vi.advanceTimersByTime(3_000);
    const paused = await agent.post('/api/v1/minigames/tetris/sessions').expect(201);
    vi.advanceTimersByTime(6_000);
    await agent
      .post(`/api/v1/minigames/tetris/sessions/${paused.body.session_token}/checkpoint`)
      .send({ score: 400, events_count: 2 })
      .expect(200);
    // User switches tab for 90s, visibilitychange sends checkpoint with unchanged score=400
    vi.advanceTimersByTime(90_000);
    await agent
      .post(`/api/v1/minigames/tetris/sessions/${paused.body.session_token}/checkpoint`)
      .send({ score: 400, events_count: 2 })
      .expect(200);
    vi.advanceTimersByTime(6_000);
    const pausedRes = await agent
      .post('/api/v1/minigames/tetris/runs')
      .send({
        session_token: paused.body.session_token,
        score: 650,
        duration_ms: 102_000,
      })
      .expect(201);
    expect(pausedRes.body.score).toBe(650);

    // 4. Long idle gap WITH big score jump is still strictly blocked
    vi.advanceTimersByTime(3_000);
    const cheat = await agent.post('/api/v1/minigames/tetris/sessions').expect(201);
    vi.advanceTimersByTime(6_000);
    await agent
      .post(`/api/v1/minigames/tetris/sessions/${cheat.body.session_token}/checkpoint`)
      .send({ score: 0, events_count: 0 })
      .expect(200);
    vi.advanceTimersByTime(120_000);
    const cheatRes = await agent.post('/api/v1/minigames/tetris/runs').send({
      session_token: cheat.body.session_token,
      score: 40_000,
      duration_ms: 126_000,
    });
    expect(cheatRes.status).toBe(400);

    // 5. Solitaire huge non-monotonic drop (> 2500) is still rejected
    vi.advanceTimersByTime(3_000);
    const badSol = await agent.post('/api/v1/minigames/solitaire/sessions').expect(201);
    vi.advanceTimersByTime(10_000);
    await agent
      .post(`/api/v1/minigames/solitaire/sessions/${badSol.body.session_token}/checkpoint`)
      .send({ score: 3_000, events_count: 40 })
      .expect(200);
    vi.advanceTimersByTime(6_000);
    const badSolDrop = await agent
      .post(`/api/v1/minigames/solitaire/sessions/${badSol.body.session_token}/checkpoint`)
      .send({ score: 100, events_count: 1 });
    expect(badSolDrop.status).toBe(400);

    db.close();
  });

  it('soft-rejects low-score early losses in Subway Dino and Stack Tower without recording security strikes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-04T12:00:00Z'));

    const { db, createUser, loginAs } = setupTestServer();
    createUser('early_crasher', 'user');
    const agent = await loginAs('early_crasher');

    // Subway early crash: score=86, elapsed=1419ms (< 1500ms) -> 400 soft_reject, 0 strikes
    const sSub = await agent.post('/api/v1/minigames/subway/sessions').expect(201);
    vi.advanceTimersByTime(1419);
    const rSub = await agent.post('/api/v1/minigames/subway/runs').send({
      session_token: sSub.body.session_token,
      score: 86,
      duration_ms: 1419,
    });
    expect(rSub.status).toBe(400);
    expect(rSub.body.soft_reject).toBe(true);

    // Stack Tower early miss: score=3, elapsed=1200ms (< 1500ms) -> 400 soft_reject, 0 strikes
    vi.advanceTimersByTime(3_000);
    const sStack = await agent.post('/api/v1/minigames/stack/sessions').expect(201);
    vi.advanceTimersByTime(1200);
    const rStack = await agent.post('/api/v1/minigames/stack/runs').send({
      session_token: sStack.body.session_token,
      score: 3,
      duration_ms: 1200,
    });
    expect(rStack.status).toBe(400);
    expect(rStack.body.soft_reject).toBe(true);

    const eventsAfterSoft = db
      .prepare('SELECT COUNT(*) AS cnt FROM minigame_security_events')
      .get() as { cnt: number };
    expect(eventsAfterSoft.cnt).toBe(0);

    db.close();
  });
});
