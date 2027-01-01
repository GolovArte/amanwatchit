import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { mountRetroStaticRoutes } from '../server/retroStaticRoutes.ts';
import {
  DEFAULT_RETRO_REWARDS_SETTINGS,
  endRetroPlaySession,
  getRetroRewardsSettings,
  heartbeatRetroPlaySession,
  startRetroPlaySession,
  updateRetroRewardsSettings,
} from '../server/services/retroRewardsService.ts';
import { RETRO_GAMES } from '../src/features/retro/games.ts';

process.env.NODE_ENV = 'test';

const tempDirsToCleanup: string[] = [];

afterEach(() => {
  while (tempDirsToCleanup.length > 0) {
    const dir = tempDirsToCleanup.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Retro Playtime Rewards DB migration, Anti-AFK service, and Access Control', () => {
  it('migrates legacy coin_transactions without retro_playtime/retro_challenge preserving existing rows', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-rewards-mig-'));
    tempDirsToCleanup.push(tmpDir);
    const dbPath = path.join(tmpDir, 'legacy.sqlite');

    // Create a legacy database lacking 'retro_playtime' and 'retro_challenge' in CHECK constraint
    const raw = new Database(dbPath);
    raw.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        coins_balance INTEGER NOT NULL DEFAULT 10,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO users (id, username, password_hash, role, coins_balance)
      VALUES (1, 'legacy_user', 'hash', 'user', 25);

      CREATE TABLE coin_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id),
        amount INTEGER NOT NULL,
        reason TEXT NOT NULL CHECK (reason IN ('daily_bonus', 'bet', 'refund', 'admin_grant', 'minigame_reward')),
        related_title_id INTEGER,
        related_game_id TEXT,
        granted_date TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO coin_transactions (user_id, amount, reason, related_game_id, granted_date)
      VALUES (1, 10, 'minigame_reward', 'tetris', '2026-06-01');
    `);
    raw.close();

    // Re-open with createDatabase to trigger idempotent migrations
    const db = createDatabase(dbPath);
    try {
      const existing = db
        .prepare("SELECT reason, related_game_id, amount FROM coin_transactions WHERE reason = 'minigame_reward'")
        .get() as { reason: string; related_game_id: string; amount: number } | undefined;
      expect(existing).toEqual({ reason: 'minigame_reward', related_game_id: 'tetris', amount: 10 });

      // Both new reasons are now accepted by the updated CHECK constraint
      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason, related_game_id, granted_date)
         VALUES (1, 10, 'retro_playtime', ?, '2026-06-01')`
      ).run(RETRO_GAMES[0].id);
      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason, related_game_id, granted_date)
         VALUES (1, 15, 'retro_challenge', ?, '2026-06-01')`
      ).run(RETRO_GAMES[0].id);

      const rows = db
        .prepare(
          "SELECT reason, amount FROM coin_transactions WHERE reason IN ('retro_playtime', 'retro_challenge') ORDER BY reason ASC"
        )
        .all();
      expect(rows).toEqual([
        { reason: 'retro_challenge', amount: 15 },
        { reason: 'retro_playtime', amount: 10 },
      ]);

      // retro_play_sessions table exists with expected indexes
      const indexes = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'retro_play_sessions'")
        .all() as Array<{ name: string }>;
      const indexNames = indexes.map((i) => i.name);
      expect(indexNames).toContain('idx_retro_play_sessions_user_started');
      expect(indexNames).toContain('idx_retro_play_sessions_user_status');
    } finally {
      db.close();
    }
  });

  it('enforces anti-AFK checks, ping throttling (<20s), step clamping (>90s), interval awards, and daily cap', () => {
    const db = createDatabase(':memory:');
    try {
      const u1 = db
        .prepare(
          `INSERT INTO users (username, password_hash, role, coins_balance, is_active)
           VALUES ('player1', 'hash', 'user', 100, 1)`
        )
        .run();
      const userId = Number(u1.lastInsertRowid);

      const u2 = db
        .prepare(
          `INSERT INTO users (username, password_hash, role, coins_balance, is_active)
           VALUES ('player2', 'hash', 'user', 100, 1)`
        )
        .run();
      const otherUserId = Number(u2.lastInsertRowid);

      const adminRes = db
        .prepare(
          `INSERT INTO users (username, password_hash, role, coins_balance, is_active)
           VALUES ('cfg_admin', 'hash', 'admin', 100, 1)`
        )
        .run();
      const adminUser = { id: Number(adminRes.lastInsertRowid), username: 'cfg_admin' };

      // Configure fast test cadence: 2 minutes (120s) interval, 10 coins per interval, daily cap 15
      updateRetroRewardsSettings(db, adminUser, {
        publicAccessEnabled: true,
        playtimeRewardsEnabled: true,
        playtimeIntervalMinutes: 2,
        playtimeCoinsPerInterval: 10,
        playtimeDailyCapCoins: 15,
      });

      const gameId = RETRO_GAMES[0].id;
      const t0 = new Date('2026-08-10T12:00:00.000Z');

      // Unknown game -> 404
      expect(() => startRetroPlaySession(db, userId, 'non-existent-game', t0)).toThrow(/не найдена/i);

      // Start first session, then start second session -> first session is automatically ended
      const first = startRetroPlaySession(db, userId, gameId, t0);
      const second = startRetroPlaySession(db, userId, gameId, t0);
      expect(second.sessionId).not.toBe(first.sessionId);

      const firstStatus = db
        .prepare('SELECT status FROM retro_play_sessions WHERE id = ?')
        .get(first.sessionId) as { status: string };
      expect(firstStatus.status).toBe('ended');

      // Heartbeat on ended session -> 409
      expect(() =>
        heartbeatRetroPlaySession(
          db,
          userId,
          first.sessionId,
          { isFocused: true, hasInputActivity: true, frameHash: 'h1' },
          new Date(t0.getTime() + 30_000)
        )
      ).toThrow(/завершена/i);

      // Another user cannot heartbeat or end userId's session -> 403
      expect(() =>
        heartbeatRetroPlaySession(
          db,
          otherUserId,
          second.sessionId,
          { isFocused: true, hasInputActivity: true, frameHash: 'h1' },
          new Date(t0.getTime() + 30_000)
        )
      ).toThrow(/Нет доступа/i);
      expect(() => endRetroPlaySession(db, otherUserId, second.sessionId)).toThrow(/Нет доступа/i);

      // 1) Too frequent ping (< 20s): ignored without advancing last_heartbeat_at
      const tooFast = heartbeatRetroPlaySession(
        db,
        userId,
        second.sessionId,
        { isFocused: true, hasInputActivity: true, frameHash: 'frame-1' },
        new Date(t0.getTime() + 10_000)
      );
      expect(tooFast.activeSeconds).toBe(0);
      expect(tooFast.credited).toBe(false);
      expect(tooFast.coinsAwardedNow).toBe(0);

      // 2) Valid ping at t0 + 30s (since previous 10s ping didn't advance last_heartbeat_at) -> +30s
      const step1 = heartbeatRetroPlaySession(
        db,
        userId,
        second.sessionId,
        { isFocused: true, hasInputActivity: true, frameHash: 'frame-1' },
        new Date(t0.getTime() + 30_000)
      );
      expect(step1.credited).toBe(true);
      expect(step1.activeSeconds).toBe(30);
      expect(step1.coinsAwardedNow).toBe(0);
      expect(step1.nextRewardInSeconds).toBe(90);

      // 3) Anti-AFK: duplicate frameHash -> NOT credited
      const sameFrame = heartbeatRetroPlaySession(
        db,
        userId,
        second.sessionId,
        { isFocused: true, hasInputActivity: true, frameHash: 'frame-1' },
        new Date(t0.getTime() + 60_000)
      );
      expect(sameFrame.credited).toBe(false);
      expect(sameFrame.activeSeconds).toBe(30);

      // 4) Anti-AFK: no input activity -> NOT credited
      const noInput = heartbeatRetroPlaySession(
        db,
        userId,
        second.sessionId,
        { isFocused: true, hasInputActivity: false, frameHash: 'frame-2' },
        new Date(t0.getTime() + 90_000)
      );
      expect(noInput.credited).toBe(false);
      expect(noInput.activeSeconds).toBe(30);

      // 5) Anti-AFK: tab not focused -> NOT credited
      const unfocused = heartbeatRetroPlaySession(
        db,
        userId,
        second.sessionId,
        { isFocused: false, hasInputActivity: true, frameHash: 'frame-3' },
        new Date(t0.getTime() + 120_000)
      );
      expect(unfocused.credited).toBe(false);
      expect(unfocused.activeSeconds).toBe(30);

      // 6) Anti-AFK: empty frameHash -> NOT credited
      const emptyFrame = heartbeatRetroPlaySession(
        db,
        userId,
        second.sessionId,
        { isFocused: true, hasInputActivity: true, frameHash: '   ' },
        new Date(t0.getTime() + 150_000)
      );
      expect(emptyFrame.credited).toBe(false);
      expect(emptyFrame.activeSeconds).toBe(30);

      // 7) Huge gap (> 90s, e.g. 500s later) -> clamped to +90s -> activeSeconds = 30 + 90 = 120s -> awards 10 coins!
      const clampedAward = heartbeatRetroPlaySession(
        db,
        userId,
        second.sessionId,
        { isFocused: true, hasInputActivity: true, frameHash: 'frame-4' },
        new Date(t0.getTime() + 650_000)
      );
      expect(clampedAward.credited).toBe(true);
      expect(clampedAward.activeSeconds).toBe(120);
      expect(clampedAward.coinsAwardedNow).toBe(10);
      expect(clampedAward.sessionCoinsAwarded).toBe(10);
      expect(clampedAward.todayEarnedCoins).toBe(10);
      expect(clampedAward.dailyCapCoins).toBe(15);
      expect(clampedAward.coinsBalance).toBe(110);

      // 8) Accumulate another 120s (+60s + 60s) -> reaches 240s, daily cap is 15 -> awards only remaining 5 coins!
      heartbeatRetroPlaySession(
        db,
        userId,
        second.sessionId,
        { isFocused: true, hasInputActivity: true, frameHash: 'frame-5' },
        new Date(t0.getTime() + 710_000)
      );
      const capHit = heartbeatRetroPlaySession(
        db,
        userId,
        second.sessionId,
        { isFocused: true, hasInputActivity: true, frameHash: 'frame-6' },
        new Date(t0.getTime() + 770_000)
      );
      expect(capHit.activeSeconds).toBe(240);
      expect(capHit.coinsAwardedNow).toBe(5);
      expect(capHit.sessionCoinsAwarded).toBe(15);
      expect(capHit.todayEarnedCoins).toBe(15);
      expect(capHit.nextRewardInSeconds).toBe(0);
      expect(capHit.coinsBalance).toBe(115);

      // 9) Start a new session on the same day -> daily cap already reached, awards 0
      const third = startRetroPlaySession(db, userId, gameId, new Date(t0.getTime() + 800_000));
      expect(third.todayEarnedCoins).toBe(15);
      heartbeatRetroPlaySession(
        db,
        userId,
        third.sessionId,
        { isFocused: true, hasInputActivity: true, frameHash: 'frame-7' },
        new Date(t0.getTime() + 860_000)
      );
      const overCap = heartbeatRetroPlaySession(
        db,
        userId,
        third.sessionId,
        { isFocused: true, hasInputActivity: true, frameHash: 'frame-8' },
        new Date(t0.getTime() + 920_000)
      );
      expect(overCap.activeSeconds).toBe(120);
      expect(overCap.coinsAwardedNow).toBe(0);
      expect(overCap.todayEarnedCoins).toBe(15);

      // Verify coin_transactions rows and users.coins_balance match
      const userRow = db
        .prepare('SELECT coins_balance FROM users WHERE id = ?')
        .get(userId) as { coins_balance: number };
      expect(userRow.coins_balance).toBe(115);

      const txRows = db
        .prepare(
          `SELECT amount, reason, related_game_id, granted_date
           FROM coin_transactions
           WHERE user_id = ? AND reason = 'retro_playtime'
           ORDER BY id ASC`
        )
        .all(userId);
      expect(txRows).toEqual([
        { amount: 10, reason: 'retro_playtime', related_game_id: gameId, granted_date: '2026-08-10' },
        { amount: 5, reason: 'retro_playtime', related_game_id: gameId, granted_date: '2026-08-10' },
      ]);

      // 10) Disable playtime rewards -> next day does not award coins
      updateRetroRewardsSettings(db, adminUser, { playtimeRewardsEnabled: false });
      const nextDay = new Date('2026-08-11T12:00:00.000Z');
      const fourth = startRetroPlaySession(db, userId, gameId, nextDay);
      heartbeatRetroPlaySession(
        db,
        userId,
        fourth.sessionId,
        { isFocused: true, hasInputActivity: true, frameHash: 'd2-1' },
        new Date(nextDay.getTime() + 60_000)
      );
      const disabledStep = heartbeatRetroPlaySession(
        db,
        userId,
        fourth.sessionId,
        { isFocused: true, hasInputActivity: true, frameHash: 'd2-2' },
        new Date(nextDay.getTime() + 120_000)
      );
      expect(disabledStep.activeSeconds).toBe(120);
      expect(disabledStep.coinsAwardedNow).toBe(0);
      expect(disabledStep.nextRewardInSeconds).toBe(0);

      // End session
      const ended = endRetroPlaySession(db, userId, fourth.sessionId);
      expect(ended).toEqual({ ok: true, sessionId: fourth.sessionId, status: 'ended' });
    } finally {
      db.close();
    }
  });

  it('toggles public access to /retro API and static assets via admin settings while keeping /admin/retro admin-only', async () => {
    const tmpPublicDir = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-public-toggle-'));
    tempDirsToCleanup.push(tmpPublicDir);

    fs.mkdirSync(path.join(tmpPublicDir, 'emulator'), { recursive: true });
    fs.mkdirSync(path.join(tmpPublicDir, 'roms'), { recursive: true });
    fs.writeFileSync(path.join(tmpPublicDir, 'emulator', 'player.html'), '<html>RETRO_PLAYER</html>');
    fs.writeFileSync(path.join(tmpPublicDir, 'roms', 'sample.zip'), 'PK_SAMPLE_ROM');

    const db = createDatabase(':memory:');
    try {
      const app = createApiApp(db);
      mountRetroStaticRoutes(app, db, { publicDir: tmpPublicDir, enableCoopCoep: false });

      // Default settings have publicAccessEnabled = false
      expect(getRetroRewardsSettings(db)).toEqual(DEFAULT_RETRO_REWARDS_SETTINGS);

      const adminAgent = request.agent(app);
      await adminAgent
        .post('/api/v1/auth/setup-admin')
        .send({ username: 'retro_boss', password: 'password123' })
        .expect(201);

      const userAgent = request.agent(app);
      await userAgent
        .post('/api/v1/auth/register')
        .send({ username: 'retro_guest', password: 'password123', accepted_terms: true })
        .expect(201);
      await userAgent
        .post('/api/v1/me/accept-terms')
        .set('X-Requested-With', 'WatchlistWheel')
        .expect(200);

      // Unauthenticated -> 401
      await request(app).get('/api/v1/retro/config').expect(401);
      await request(app).get('/api/v1/retro/games').expect(401);
      await request(app)
        .post('/api/v1/retro/sessions/start')
        .set('X-Requested-With', 'WatchlistWheel')
        .send({ gameId: RETRO_GAMES[0].id })
        .expect(401);

      // With publicAccessEnabled = false: regular user gets config with false and 403 on retro routes & static assets
      const cfgBefore = await userAgent.get('/api/v1/retro/config').expect(200);
      expect(cfgBefore.body.retroPublicAccessEnabled).toBe(false);
      expect(cfgBefore.body.canAccessRetro).toBe(false);

      await userAgent.get('/api/v1/retro/games').expect(403);
      await userAgent
        .post('/api/v1/retro/sessions/start')
        .set('X-Requested-With', 'WatchlistWheel')
        .send({ gameId: RETRO_GAMES[0].id })
        .expect(403);
      await userAgent.get('/roms/sample.zip').expect(403);
      await userAgent.get('/emulator/player.html').expect(403);

      // Regular user cannot read or modify admin rewards settings
      await userAgent.get('/api/v1/admin/retro/rewards-settings').expect(403);
      await userAgent
        .put('/api/v1/admin/retro/rewards-settings')
        .set('X-Requested-With', 'WatchlistWheel')
        .send({ publicAccessEnabled: true })
        .expect(403);

      // Admin can access /retro and static assets even when publicAccessEnabled = false
      await adminAgent.get('/api/v1/retro/games').expect(200);
      const adminPlayerRes = await adminAgent.get('/emulator/player.html').expect(200);
      expect(adminPlayerRes.text).toContain('RETRO_PLAYER');

      // Admin settings validation rejects invalid ranges
      await adminAgent
        .put('/api/v1/admin/retro/rewards-settings')
        .set('X-Requested-With', 'WatchlistWheel')
        .send({ playtimeIntervalMinutes: 0 })
        .expect(400);
      await adminAgent
        .put('/api/v1/admin/retro/rewards-settings')
        .set('X-Requested-With', 'WatchlistWheel')
        .send({ playtimeCoinsPerInterval: 500 })
        .expect(400);
      await adminAgent
        .put('/api/v1/admin/retro/rewards-settings')
        .set('X-Requested-With', 'WatchlistWheel')
        .send({ playtimeDailyCapCoins: -5 })
        .expect(400);

      // Admin enables public access & configures reward settings
      const updatedCfg = await adminAgent
        .put('/api/v1/admin/retro/rewards-settings')
        .set('X-Requested-With', 'WatchlistWheel')
        .send({
          publicAccessEnabled: true,
          playtimeRewardsEnabled: true,
          playtimeIntervalMinutes: 1,
          playtimeCoinsPerInterval: 10,
          playtimeDailyCapCoins: 30,
        })
        .expect(200);
      expect(updatedCfg.body).toEqual({
        publicAccessEnabled: true,
        playtimeRewardsEnabled: true,
        playtimeIntervalMinutes: 1,
        playtimeCoinsPerInterval: 10,
        playtimeDailyCapCoins: 30,
      });

      // Regular user now sees retroPublicAccessEnabled: true and can access catalog, static assets, and sessions!
      const cfgAfter = await userAgent.get('/api/v1/retro/config').expect(200);
      expect(cfgAfter.body.retroPublicAccessEnabled).toBe(true);
      expect(cfgAfter.body.canAccessRetro).toBe(true);
      expect(cfgAfter.body.playtimeIntervalMinutes).toBe(1);

      await userAgent.get('/api/v1/retro/games').expect(200);
      const userPlayerRes = await userAgent.get('/emulator/player.html').expect(200);
      expect(userPlayerRes.text).toContain('RETRO_PLAYER');
      await userAgent.get('/roms/sample.zip').expect(200);

      const startRes = await userAgent
        .post('/api/v1/retro/sessions/start')
        .set('X-Requested-With', 'WatchlistWheel')
        .send({ gameId: RETRO_GAMES[0].id })
        .expect(201);
      expect(typeof startRes.body.sessionId).toBe('string');
      expect(startRes.body.dailyCapCoins).toBe(30);

      // Rewind last_heartbeat_at by 65 seconds in DB to verify full HTTP heartbeat -> coin award -> transactions history
      db.prepare(
        `UPDATE retro_play_sessions
         SET last_heartbeat_at = datetime('now', '-65 seconds')
         WHERE id = ?`
      ).run(startRes.body.sessionId);

      const hbRes = await userAgent
        .post(`/api/v1/retro/sessions/${startRes.body.sessionId}/heartbeat`)
        .set('X-Requested-With', 'WatchlistWheel')
        .send({
          isFocused: true,
          hasInputActivity: true,
          frameHash: 'http-frame-abc',
        })
        .expect(200);
      expect(hbRes.body.activeSeconds).toBeGreaterThanOrEqual(60);
      expect(hbRes.body.coinsAwardedNow).toBe(10);
      expect(hbRes.body.todayEarnedCoins).toBe(10);

      // Transaction appears in user's history and admin ledger with resolved retro game title
      const myTxRes = await userAgent.get('/api/v1/me/transactions').expect(200);
      const myRetroTx = myTxRes.body.find((t: { reason: string }) => t.reason === 'retro_playtime');
      expect(myRetroTx).toBeDefined();
      expect(myRetroTx.amount).toBe(10);
      expect(myRetroTx.related_game_id).toBe(RETRO_GAMES[0].id);
      expect(myRetroTx.related_game_title).toBe(RETRO_GAMES[0].title);

      const adminTxRes = await adminAgent.get('/api/v1/admin/transactions').expect(200);
      const adminRetroTx = adminTxRes.body.find(
        (t: { reason: string }) => t.reason === 'retro_playtime'
      );
      expect(adminRetroTx).toBeDefined();
      expect(adminRetroTx.related_game_title).toBe(RETRO_GAMES[0].title);

      // End session via HTTP
      const endRes = await userAgent
        .post(`/api/v1/retro/sessions/${startRes.body.sessionId}/end`)
        .set('X-Requested-With', 'WatchlistWheel')
        .expect(200);
      expect(endRes.body.status).toBe('ended');

      // Admin-only retro endpoints remain strictly 403 for regular user even when publicAccessEnabled = true!
      await userAgent.get('/api/v1/admin/retro/rewards-settings').expect(403);
      await userAgent
        .post('/api/v1/admin/retro/games')
        .set('X-Requested-With', 'WatchlistWheel')
        .send({
          title: 'Unauthorized',
          platform: 'NES',
          core: 'nes',
          romPath: '/roms/nes/test.zip',
        })
        .expect(403);
    } finally {
      db.close();
    }
  });
});
