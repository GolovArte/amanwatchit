import { EventEmitter } from 'events';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Request, Response } from 'express';
import sharp from 'sharp';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiApp, resolveTrustProxySetting } from '../server/app.ts';
import { createLoginFailureGuard } from '../server/core/security.ts';
import { createDatabase, runMigrations, type AppDatabase } from '../server/db/database.ts';
import type { IgdbClient } from '../server/integrations/igdbClient.ts';
import type { TmdbClient } from '../server/integrations/tmdbClient.ts';
import { resolveFallbackOpusPath } from '../server/services/audioOptimizationService.ts';
import {
  startAudioOptimizationJob,
  waitForAudioOptimizationJob,
} from '../server/services/audioStorageMigrationService.ts';
import {
  getSessionContextByToken,
  isNonexistentUserAuthError,
  loginUser,
  registerUser,
} from '../server/services/authService.ts';
import { getTodayDateKey, grantDailyBonusIfEligible } from '../server/services/coinService.ts';
import {
  MAX_DEN_CUSTOM_IMAGES_PER_USER,
  addDenWallPlacement,
  removeDenWallPlacement,
  saveUploadedDenImage,
  updateDenWallPlacement,
} from '../server/services/denService.ts';
import {
  cleanupOrphanMediaBlobs,
  getImageStorageStats,
} from '../server/services/imageStorageMigrationService.ts';
import { MAX_SSE_WRITABLE_BYTES, RealtimeHub } from '../server/services/realtimeHub.ts';
import { runDailyMaintenanceCleanup } from '../server/tasks/dailyBonusScheduler.ts';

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

async function makeTinyPng(r: number, g: number, b: number): Promise<Buffer> {
  return sharp({
    create: { width: 16, height: 16, channels: 4, background: { r, g, b, alpha: 1 } },
  })
    .png()
    .toBuffer();
}

function createTestPcmWavBuffer(durationSec = 0.25, sampleRate = 44100): Buffer {
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 12000);
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

describe('Серверные фиксы безопасности, БД, медиа и админки (п. 63–72)', () => {
  let db: AppDatabase | null = null;
  let tmpDir: string | null = null;
  const savedEnv: Record<string, string | undefined> = {};

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
      delete savedEnv[k];
    }
  });

  function setTempEnv(key: string, value: string | undefined) {
    if (!(key in savedEnv)) {
      savedEnv[key] = process.env[key];
    }
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }

  it('[п. 63] loginFailureGuard привязан к паре (username, ip), а несуществующие логины помечаются без утечки клиенту', () => {
    const guard = createLoginFailureGuard({
      windowMs: 60_000,
      maxFailures: 3,
      bypassInTest: false,
    });

    guard.recordFailure('Admin', '203.0.113.10');
    guard.recordFailure('admin', '203.0.113.10');
    guard.recordFailure('ADMIN', '203.0.113.10');

    expect(guard.checkLocked('admin', '203.0.113.10').locked).toBe(true);
    // Different IP must NOT be locked out (prevents single-IP account DoS)
    expect(guard.checkLocked('admin', '198.51.100.42').locked).toBe(false);

    guard.reset('admin', '203.0.113.10');
    expect(guard.checkLocked('admin', '203.0.113.10').locked).toBe(false);

    // Nonexistent user auth error is internally tagged so /auth/login skips guard pollution
    db = createDatabase(':memory:');
    registerUser(db, 'real_account', 'StrongPass123!', 'user');

    let fakeErr: unknown;
    try {
      loginUser(db, 'definitely_missing_user_123', 'WrongPass123!');
    } catch (e) {
      fakeErr = e;
    }
    expect(isNonexistentUserAuthError(fakeErr)).toBe(true);

    let wrongPassErr: unknown;
    try {
      loginUser(db, 'real_account', 'WrongPass123!');
    } catch (e) {
      wrongPassErr = e;
    }
    expect(isNonexistentUserAuthError(wrongPassErr)).toBe(false);
  });

  it('[п. 64] resolveTrustProxySetting возвращает loopback по умолчанию и уважает TRUST_PROXY', () => {
    setTempEnv('TRUST_PROXY', undefined);
    expect(resolveTrustProxySetting()).toBe('loopback');

    setTempEnv('TRUST_PROXY', '1');
    expect(resolveTrustProxySetting()).toBe(1);

    setTempEnv('TRUST_PROXY', 'false');
    expect(resolveTrustProxySetting()).toBe(false);

    setTempEnv('TRUST_PROXY', '10.0.0.1');
    expect(resolveTrustProxySetting()).toBe('10.0.0.1');
  });

  it('[п. 65] миграция den_wall_placements сохраняет колонку и данные custom_image_url при снятии старого CHECK y_percent', () => {
    db = createDatabase(':memory:');
    const { user } = registerUser(db, 'mig_den_user', 'StrongPass123!', 'user');
    db.prepare(
      `INSERT INTO shop_items (id, name, description, price, category, icon_key, is_active, wall_mountable, custom_wall_image)
       VALUES ('shapeshifter_mig', 'Перевёртыш', 'Тест', 10, 'collectible', 'star', 1, 1, 1)`
    ).run();

    // Recreate den_wall_placements with legacy y_percent CHECK (5..95) + custom_image_url
    db.pragma('foreign_keys = OFF');
    db.exec(`
      DROP TABLE den_wall_placements;
      CREATE TABLE den_wall_placements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        item_id TEXT NOT NULL REFERENCES shop_items(id) ON DELETE CASCADE,
        x_percent REAL NOT NULL DEFAULT 50 CHECK (x_percent >= 2 AND x_percent <= 98),
        y_percent REAL NOT NULL DEFAULT 50 CHECK (y_percent >= 5 AND y_percent <= 95),
        width_percent REAL NOT NULL DEFAULT 22 CHECK (width_percent >= 8 AND width_percent <= 55),
        frame_style TEXT NOT NULL DEFAULT 'gold' CHECK (frame_style IN ('gold', 'wood', 'none')),
        z_index INTEGER NOT NULL DEFAULT 1,
        custom_image_url TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    db.pragma('foreign_keys = ON');

    const imgUrl = '/api/v1/den/images/' + 'a'.repeat(40);
    db.prepare(
      `INSERT INTO den_wall_placements (user_id, item_id, x_percent, y_percent, width_percent, frame_style, z_index, custom_image_url)
       VALUES (?, 'shapeshifter_mig', 40, 50, 22, 'gold', 1, ?)`
    ).run(user.id, imgUrl);

    runMigrations(db);

    const row = db
      .prepare('SELECT custom_image_url FROM den_wall_placements WHERE user_id = ?')
      .get(user.id) as { custom_image_url: string | null } | undefined;
    expect(row?.custom_image_url).toBe(imgUrl);

    const tableSql = (
      db
        .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'den_wall_placements'")
        .get() as { sql: string }
    ).sql;
    expect(tableSql).toContain('y_percent >= 0.5');
    expect(tableSql).toContain('custom_image_url');
  });

  it('[п. 66] runMigrations переводит FK news_images и den_custom_images с ON DELETE CASCADE на SET NULL без dev-флага', () => {
    setTempEnv('ENABLE_DEV_TESTLOH_SEED', undefined);
    db = createDatabase(':memory:');

    db.pragma('foreign_keys = OFF');
    db.exec(`
      DROP TABLE news_images;
      CREATE TABLE news_images (
        id TEXT PRIMARY KEY,
        uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        content_type TEXT NOT NULL,
        data BLOB NOT NULL,
        size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
        is_optimized INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      DROP TABLE den_custom_images;
      CREATE TABLE den_custom_images (
        id TEXT PRIMARY KEY,
        uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        content_type TEXT NOT NULL,
        data BLOB NOT NULL,
        size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
        is_optimized INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    db.pragma('foreign_keys = ON');

    runMigrations(db);

    const newsFks = db.pragma('foreign_key_list(news_images)') as Array<{
      from: string;
      on_delete: string;
    }>;
    const denFks = db.pragma('foreign_key_list(den_custom_images)') as Array<{
      from: string;
      on_delete: string;
    }>;

    expect(newsFks.find((f) => f.from === 'uploaded_by_user_id')?.on_delete.toUpperCase()).toBe(
      'SET NULL'
    );
    expect(denFks.find((f) => f.from === 'uploaded_by_user_id')?.on_delete.toUpperCase()).toBe(
      'SET NULL'
    );
  });

  it('[п. 67] year_recap_images учитывается в статистике и очистке сирот, а den_custom_images проверяет владельца, квоту и удаляет сирот', async () => {
    db = createDatabase(':memory:');
    const { user: alice } = registerUser(db, 'den_alice', 'StrongPass123!', 'user');
    const { user: bob } = registerUser(db, 'den_bob', 'StrongPass123!', 'user');

    // 1. year_recap_images stats & orphan cleanup
    const keepId = '1'.repeat(64);
    const orphanId = '2'.repeat(64);
    db.prepare('INSERT OR IGNORE INTO year_recap_years (year) VALUES (2026)').run();
    db.prepare(
      `INSERT INTO year_recap_images (id, uploaded_by_user_id, content_type, data, size_bytes, is_optimized, created_at)
       VALUES (?, ?, 'image/webp', ?, 4, 1, datetime('now', '-48 hours'))`
    ).run(keepId, alice.id, Buffer.from('keep'));
    db.prepare(
      `INSERT INTO year_recap_images (id, uploaded_by_user_id, content_type, data, size_bytes, is_optimized, created_at)
       VALUES (?, ?, 'image/webp', ?, 6, 1, datetime('now', '-48 hours'))`
    ).run(orphanId, alice.id, Buffer.from('orphan'));
    db.prepare(
      `INSERT INTO year_recap_entries (year, user_id, category, rank, title_name, normalized_title, cover_url)
       VALUES (2026, ?, 'movie', 1, 'Тест', 'тест', ?)`
    ).run(alice.id, `/api/v1/year-recap/images/${keepId}`);

    const statsBefore = getImageStorageStats(db);
    const yrSection = statsBefore.sections.find((s) => s.key === 'year_recap');
    expect(yrSection?.total_count).toBe(2);

    const cleanup = cleanupOrphanMediaBlobs(db, { gracePeriodHours: 24 });
    expect(cleanup.year_recap_deleted).toBe(1);
    expect(
      db.prepare('SELECT id FROM year_recap_images WHERE id = ?').get(keepId)
    ).toBeDefined();
    expect(
      db.prepare('SELECT id FROM year_recap_images WHERE id = ?').get(orphanId)
    ).toBeUndefined();

    // 2. Den ownership, immediate cleanup on replace/delete, and per-user quota
    db.prepare(
      `INSERT INTO shop_items (id, name, description, price, category, icon_key, is_active, wall_mountable, custom_wall_image)
       VALUES ('shapeshifter_test', 'Перевёртыш', 'Тест', 10, 'collectible', 'star', 1, 1, 1)`
    ).run();
    db.prepare(
      `INSERT INTO user_inventory (user_id, item_id, quantity) VALUES (?, 'shapeshifter_test', 2), (?, 'shapeshifter_test', 2)`
    ).run(alice.id, bob.id);

    const imgA = await saveUploadedDenImage(db, alice.id, await makeTinyPng(200, 10, 10));
    const imgB = await saveUploadedDenImage(db, alice.id, await makeTinyPng(10, 200, 10));

    // Bob cannot attach Alice's uploaded Den image URL
    expect(() =>
      addDenWallPlacement(db!, bob.id, {
        item_id: 'shapeshifter_test',
        custom_image_url: imgA.url,
      })
    ).toThrow(/другим пользователем/);

    // Alice attaches imgA, then replaces with imgB -> imgA is immediately deleted from DB
    const state1 = addDenWallPlacement(db, alice.id, {
      item_id: 'shapeshifter_test',
      custom_image_url: imgA.url,
    });
    const placementId = state1.placements[0].id;
    updateDenWallPlacement(db, alice.id, placementId, { custom_image_url: imgB.url });
    expect(
      db.prepare('SELECT id FROM den_custom_images WHERE id = ?').get(imgA.id)
    ).toBeUndefined();

    // Removing placement deletes imgB immediately so it cannot be reused by old URL
    removeDenWallPlacement(db, alice.id, placementId);
    expect(
      db.prepare('SELECT id FROM den_custom_images WHERE id = ?').get(imgB.id)
    ).toBeUndefined();

    // Per-user quota rejects when MAX_DEN_CUSTOM_IMAGES_PER_USER active referenced images already exist
    const insertFakeImg = db.prepare(
      `INSERT INTO den_custom_images (id, uploaded_by_user_id, content_type, data, size_bytes, is_optimized)
       VALUES (?, ?, 'image/webp', ?, 4, 1)`
    );
    const insertFakePlacement = db.prepare(
      `INSERT INTO den_wall_placements (user_id, item_id, x_percent, y_percent, width_percent, frame_style, z_index, custom_image_url)
       VALUES (?, 'shapeshifter_test', 50, 50, 20, 'gold', ?, ?)`
    );
    for (let i = 0; i < MAX_DEN_CUSTOM_IMAGES_PER_USER; i += 1) {
      const hexId = i.toString(16).padStart(40, 'a');
      insertFakeImg.run(hexId, alice.id, Buffer.from('webp'));
      insertFakePlacement.run(alice.id, i + 1, `/api/v1/den/images/${hexId}`);
    }
    await expect(
      saveUploadedDenImage(db, alice.id, await makeTinyPng(10, 10, 220))
    ).rejects.toThrow(/Достигнут лимит/);
  });

  it('[п. 68] grantDailyBonusIfEligible и getSessionContextByToken не берут write-lock, когда бонус уже начислен сегодня', () => {
    db = createDatabase(':memory:');
    const { user, token } = registerUser(db, 'read_only_bonus_user', 'StrongPass123!', 'user');
    const today = getTodayDateKey();

    // First call already happened on register; subsequent call must NOT open db.transaction
    const txSpy = vi.spyOn(db, 'transaction');
    const res = grantDailyBonusIfEligible(db, user.id, today, user.coins_balance);
    expect(res.granted).toBe(false);
    expect(res.claimed_today).toBe(true);
    expect(txSpy).not.toHaveBeenCalled();

    const sessionCtx = getSessionContextByToken(db, token);
    expect(sessionCtx?.user.daily_bonus_claimed_today).toBe(true);
    expect(txSpy).not.toHaveBeenCalled();
    txSpy.mockRestore();
  });

  it('[п. 69] стартовая оптимизация аудио пропускает блокирующий синхронный VACUUM', async () => {
    db = createDatabase(':memory:');
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-audio-startup-'));
    const { user } = registerUser(db, 'audio_startup_owner', 'StrongPass123!', 'user');
    const wav = createTestPcmWavBuffer(0.6);

    // Insert an unoptimized WAV into idle_rpg_audio
    db.prepare(
      `INSERT INTO idle_rpg_audio (id, uploaded_by_user_id, content_type, original_name, data, size_bytes, is_optimized)
       VALUES ('aud_startup_wav_test_000000000001', ?, 'audio/wav', 'test.wav', ?, ?, 0)`
    ).run(user.id, wav, wav.length);

    startAudioOptimizationJob(db, {
      trigger: 'startup',
      diskAudioBaseDir: tmpDir,
      delayMsBetweenFiles: 0,
    });
    const status = await waitForAudioOptimizationJob(db);
    expect(status.converted_count).toBe(1);
    expect(status.vacuum_ran).toBe(false);
  });

  it('[п. 70] RealtimeHub отключает зависших клиентов по backpressure и при ошибке стрима res error', () => {
    const hub = new RealtimeHub();

    // 1. Backpressure via writableLength > 64 KiB
    const req1 = new EventEmitter() as unknown as Request;
    const res1Emitter = new EventEmitter();
    let res1Ended = false;
    let res1Destroyed = false;
    const res1 = Object.assign(res1Emitter, {
      get writableEnded() {
        return res1Ended;
      },
      get destroyed() {
        return res1Destroyed;
      },
      writableLength: MAX_SSE_WRITABLE_BYTES + 1024,
      status: () => res1,
      setHeader: () => res1,
      flushHeaders: () => {},
      write: () => true,
      end: () => {
        res1Ended = true;
        return res1;
      },
      destroy: () => {
        res1Destroyed = true;
        return res1;
      },
    }) as unknown as Response;

    hub.attachClient(req1, res1, 101);
    expect(hub.clientCount).toBe(0);
    expect(res1Ended).toBe(true);
    expect(res1Destroyed).toBe(true);

    // 2. Backpressure via res.write() returning false
    const req2 = new EventEmitter() as unknown as Request;
    let res2Ended = false;
    const res2 = Object.assign(new EventEmitter(), {
      get writableEnded() {
        return res2Ended;
      },
      destroyed: false,
      writableLength: 0,
      status: () => res2,
      setHeader: () => res2,
      flushHeaders: () => {},
      write: () => false,
      end: () => {
        res2Ended = true;
        return res2;
      },
    }) as unknown as Response;

    hub.attachClient(req2, res2, 102);
    expect(hub.clientCount).toBe(0);
    expect(res2Ended).toBe(true);

    // 3. Stream error listener disconnects client cleanly
    const req3 = new EventEmitter() as unknown as Request;
    const res3Emitter = new EventEmitter();
    let res3Ended = false;
    const res3 = Object.assign(res3Emitter, {
      get writableEnded() {
        return res3Ended;
      },
      destroyed: false,
      writableLength: 0,
      status: () => res3,
      setHeader: () => res3,
      flushHeaders: () => {},
      write: () => true,
      end: () => {
        res3Ended = true;
        return res3;
      },
    }) as unknown as Response;

    hub.attachClient(req3, res3, 103);
    expect(hub.clientCount).toBe(1);
    res3Emitter.emit('error', new Error('EPIPE'));
    expect(hub.clientCount).toBe(0);
    expect(res3Ended).toBe(true);

    hub.closeAll();
  });

  it('[п. 71] созданы индексы coin_transactions/sessions и runDailyMaintenanceCleanup чистит старые записи', () => {
    db = createDatabase(':memory:');
    const indexNames = (
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
        .all() as Array<{ name: string }>
    ).map((r) => r.name);

    expect(indexNames).toContain('idx_coin_transactions_created_at');
    expect(indexNames).toContain('idx_coin_transactions_user_reason_created');
    expect(indexNames).toContain('idx_sessions_expires_at');

    const { user } = registerUser(db, 'cleanup_user', 'StrongPass123!', 'user');
    db.prepare(
      `INSERT INTO shop_items (id, name, description, price, category, icon_key, is_active)
       VALUES ('cd_item', 'Item', 'Desc', 5, 'collectible', 'star', 1)`
    ).run();

    const now = new Date('2026-07-20T12:00:00.000Z');
    const nowMs = now.getTime();
    const tenDaysAgoMs = nowMs - 10 * 24 * 60 * 60 * 1000;
    const twoDaysAgoMs = nowMs - 2 * 24 * 60 * 60 * 1000;
    const fortyDaysAgoMs = nowMs - 40 * 24 * 60 * 60 * 1000;

    // Trade cooldowns: yesterday (delete) vs today (keep)
    db.prepare(
      `INSERT INTO inventory_trade_passive_cooldown (user_id, item_id, date_key, locked_quantity)
       VALUES (?, 'cd_item', '2026-07-19', 1), (?, 'cd_item', '2026-07-20', 1)`
    ).run(user.id, user.id);

    // Minigame sessions + checkpoints: 10d old (delete) vs 2d old (keep)
    db.prepare(
      `INSERT INTO minigame_sessions (token, user_id, game_id, started_at_ms, completed_at)
       VALUES ('old_sess', ?, 'dino', ?, datetime('now', '-10 days')),
              ('new_sess', ?, 'dino', ?, datetime('now', '-2 days'))`
    ).run(user.id, tenDaysAgoMs, user.id, twoDaysAgoMs);
    db.prepare(
      `INSERT INTO minigame_session_checkpoints (session_token, user_id, game_id, score, events_count, received_at_ms)
       VALUES ('old_sess', ?, 'dino', 100, 1, ?), ('new_sess', ?, 'dino', 200, 2, ?)`
    ).run(user.id, tenDaysAgoMs, user.id, twoDaysAgoMs);

    // Security events: 40d old (delete) vs 2d old (keep)
    db.prepare(
      `INSERT INTO minigame_security_events (user_id, username, game_id, score, elapsed_ms, reason, created_at_ms)
       VALUES (?, 'cleanup_user', 'dino', 999, 100, 'old_evt', ?),
              (?, 'cleanup_user', 'dino', 500, 100, 'new_evt', ?)`
    ).run(user.id, fortyDaysAgoMs, user.id, twoDaysAgoMs);

    const res = runDailyMaintenanceCleanup(db, now);
    expect(res.expired_trade_cooldowns_deleted).toBe(1);
    expect(res.old_minigame_sessions_deleted).toBe(1);
    expect(res.old_minigame_security_events_deleted).toBe(1);

    expect(
      (
        db.prepare('SELECT COUNT(*) AS cnt FROM inventory_trade_passive_cooldown').get() as {
          cnt: number;
        }
      ).cnt
    ).toBe(1);
    expect(
      (db.prepare('SELECT COUNT(*) AS cnt FROM minigame_sessions').get() as { cnt: number }).cnt
    ).toBe(1);
    expect(
      (
        db.prepare('SELECT COUNT(*) AS cnt FROM minigame_session_checkpoints').get() as {
          cnt: number;
        }
      ).cnt
    ).toBe(1);
    expect(
      (
        db.prepare('SELECT COUNT(*) AS cnt FROM minigame_security_events').get() as {
          cnt: number;
        }
      ).cnt
    ).toBe(1);
  });

  it('[п. 72] is_active отзывает сессии и SSE, SSE не авторизует без terms_accepted, HSTS работает на HTTPS в prod, а symlink в resolveFallbackOpusPath блокируется', async () => {
    db = createDatabase(':memory:');
    const hub = new RealtimeHub();
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
      realtimeHub: hub,
    });

    const adminAgent = request.agent(app);
    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'sec72_admin', password: 'StrongPassword123!' })
      .expect(201);

    const userAgent = request.agent(app);
    const userRes = await userAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'sec72_user', password: 'UserPassword123!' })
      .expect(201);
    const targetUserId = userRes.body.id as number;

    // 1. SSE must NOT bind authenticated userId while terms_accepted === false
    const attachSpy = vi.spyOn(hub, 'attachClient').mockImplementation((_req, res) => {
      res.status(200).end();
    });
    await userAgent.get('/api/v1/events').expect(200);
    expect(attachSpy).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      null,
      expect.objectContaining({ tokenHash: null, expiresAtMs: null })
    );

    // After accepting terms, SSE binds authenticated userId
    await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest').expect(200);
    await userAgent.get('/api/v1/events').expect(200);
    expect(attachSpy).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      targetUserId,
      expect.objectContaining({ tokenHash: expect.any(String) })
    );
    attachSpy.mockRestore();

    // 2. PATCH /admin/users/:id with is_active: false revokes sessions & disconnects SSE
    const disconnectSpy = vi.spyOn(hub, 'disconnectUser');
    const deactivateRes = await adminAgent
      .patch(`/api/v1/admin/users/${targetUserId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ is_active: false })
      .expect(200);
    expect(deactivateRes.body.is_active).toBe(false);
    expect(disconnectSpy).toHaveBeenCalledWith(targetUserId);
    const sessionsLeft = db
      .prepare('SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ?')
      .get(targetUserId) as { cnt: number };
    expect(sessionsLeft.cnt).toBe(0);
    await userAgent.get('/api/v1/me').expect(401);

    // 3. Symlink escape blocked in resolveFallbackOpusPath
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-opus-symlink-'));
    const assetsDir = path.join(tmpDir, 'assets');
    const outsideDir = path.join(tmpDir, 'outside');
    fs.mkdirSync(assetsDir, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });
    const outsideSecret = path.join(outsideDir, 'secret.ogg');
    fs.writeFileSync(outsideSecret, Buffer.from('OggS-secret'));
    const symlinkInside = path.join(assetsDir, 'escaped.ogg');
    fs.symlinkSync(outsideSecret, symlinkInside);

    expect(resolveFallbackOpusPath(assetsDir, '/escaped.mp3')).toBeNull();

    // Legitimate non-symlink file inside assetsDir resolves normally
    const validOgg = path.join(assetsDir, 'valid.ogg');
    fs.writeFileSync(validOgg, Buffer.from('OggS-valid'));
    expect(resolveFallbackOpusPath(assetsDir, '/valid.mp3')).toBe(fs.realpathSync(validOgg));

    // 4. HSTS emitted in production on HTTPS (loopback X-Forwarded-Proto: https), absent on plain HTTP
    setTempEnv('NODE_ENV', 'production');
    const httpsRes = await request(app)
      .get('/api/v1/health')
      .set('X-Forwarded-Proto', 'https')
      .expect(200);
    expect(httpsRes.headers['strict-transport-security']).toContain('max-age=31536000');

    const httpRes = await request(app).get('/api/v1/health').expect(200);
    expect(httpRes.headers['strict-transport-security']).toBeUndefined();

    hub.closeAll();
  });
});
