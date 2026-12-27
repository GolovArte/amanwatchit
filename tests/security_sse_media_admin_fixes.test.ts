import { EventEmitter } from 'events';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Request, Response } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, type AppDatabase } from '../server/db/database.ts';
import type { IgdbClient } from '../server/integrations/igdbClient.ts';
import type { TmdbClient } from '../server/integrations/tmdbClient.ts';
import {
  getCachedFfmpegOpusAvailable,
  optimizeDiskAudioFileToOpus,
  resetFfmpegOpusAvailabilityCacheForTest,
} from '../server/services/audioOptimizationService.ts';
import {
  getAudioStorageStats,
  startAudioOptimizationJob,
  waitForAudioOptimizationJob,
} from '../server/services/audioStorageMigrationService.ts';
import { loginUser, registerUser } from '../server/services/authService.ts';
import { startImageOptimizationJob } from '../server/services/imageStorageMigrationService.ts';
import {
  releaseMediaMaintenanceLock,
  tryAcquireMediaMaintenanceLock,
} from '../server/services/mediaMaintenanceLock.ts';
import { RealtimeHub } from '../server/services/realtimeHub.ts';
import { formatUtcDate, formatUtcDateTime, parseUtcDate } from '../src/utils/dateFormat.ts';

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

function createMockSsePair() {
  const req = new EventEmitter() as unknown as Request;
  const chunks: string[] = [];
  let ended = false;
  const res = {
    writableEnded: false,
    status: () => res,
    setHeader: () => res,
    flushHeaders: () => {},
    write: (chunk: string) => {
      chunks.push(chunk);
      return true;
    },
    end: () => {
      ended = true;
      res.writableEnded = true;
      return res;
    },
  } as unknown as Response & { writableEnded: boolean };

  return {
    req,
    res,
    chunks,
    isEnded: () => ended,
  };
}

function createTestPcmWavBuffer(durationSec = 0.5, sampleRate = 44100): Buffer {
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

describe('Исправления безопасности, SSE, пассивного бонуса, медиа-локов и админ-даты', () => {
  let db: AppDatabase | null = null;
  let tmpDir: string | null = null;

  afterEach(() => {
    if (db) {
      db.close();
      db = null;
    }
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it('(#57) RealtimeHub отключает SSE-соединения по токену сессии, по userId и по истечении expiresAtMs', () => {
    const hub = new RealtimeHub();
    const now = Date.now();
    const c1 = createMockSsePair();
    const c2 = createMockSsePair();
    const c3 = createMockSsePair();

    hub.attachClient(c1.req, c1.res, 10, { tokenHash: 'hash_a', expiresAtMs: now + 60_000 });
    hub.attachClient(c2.req, c2.res, 10, { tokenHash: 'hash_b', expiresAtMs: now + 60_000 });
    hub.attachClient(c3.req, c3.res, 20, { tokenHash: 'hash_c', expiresAtMs: now - 1_000 });

    // Expired client c3 is pruned immediately when querying or running pruneExpiredSessions
    const pruned = hub.pruneExpiredSessions(now);
    expect(pruned).toBe(1);
    expect(c3.isEnded()).toBe(true);
    expect(c1.isEnded()).toBe(false);
    expect(c2.isEnded()).toBe(false);

    // Revoking a single session closes only that session
    const revokedSingle = hub.disconnectSession('hash_a');
    expect(revokedSingle).toBe(1);
    expect(c1.isEnded()).toBe(true);
    expect(c2.isEnded()).toBe(false);

    // Disconnecting a user closes all remaining sessions of that user
    const revokedUser = hub.disconnectUser(10);
    expect(revokedUser).toBe(1);
    expect(c2.isEnded()).toBe(true);

    hub.closeAll();
  });

  it('(#62) loginUser начисляет пассивный бонус инвентаря при первом входе в новый UTC-день', () => {
    db = createDatabase(':memory:');
    const { user } = registerUser(db, 'passive_login_user', 'StrongPass123!', 'user');

    // Create an active shop item that grants +7 passive coins/day and assign it to the user
    db.prepare(
      `INSERT INTO shop_items (
         id, name, description, price, category, icon_key, is_active,
         daily_passive_bonus, created_at
       )
       VALUES ('test_passive_charm', 'Талисман дохода', 'Пассивный бонус', 100, 'collectible', 'star', 1, 7, CURRENT_TIMESTAMP)`
    ).run();
    db.prepare(
      `INSERT INTO user_inventory (user_id, item_id, quantity) VALUES (?, 'test_passive_charm', 1)`
    ).run(user.id);

    // Disable prev-day visit gate for this user and set a clean starting balance
    db.prepare(
      `UPDATE users
       SET passive_bonus_require_prev_day_visit = 0,
           coins_balance = 50
       WHERE id = ?`
    ).run(user.id);

    const loginRes = loginUser(db, 'passive_login_user', 'StrongPass123!');
    // +7 passive inventory bonus auto-claimed on login = 57
    expect(loginRes.user.coins_balance).toBe(57);
  });

  it('(#60) общий медиа-лок возвращает 409 при попытке запустить оптимизацию аудио и изображений одновременно', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });
    const adminAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'lock_admin', password: 'StrongPassword123!' })
      .expect(201);

    // Hold 'image' lock -> manual audio optimization returns 409
    expect(tryAcquireMediaMaintenanceLock(db, 'image')).toBe(true);
    try {
      const audioRes = await adminAgent
        .post('/api/v1/admin/storage/audio/optimize')
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(audioRes.status).toBe(409);
      expect(() =>
        startAudioOptimizationJob(db!, { trigger: 'manual', includeDisk: false })
      ).toThrow(/изображений/);
    } finally {
      releaseMediaMaintenanceLock(db, 'image');
    }

    // Hold 'audio' lock -> manual image optimization returns 409
    expect(tryAcquireMediaMaintenanceLock(db, 'audio')).toBe(true);
    try {
      const imageRes = await adminAgent
        .post('/api/v1/admin/storage/images/optimize')
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(imageRes.status).toBe(409);
      expect(() =>
        startImageOptimizationJob(db!, { trigger: 'manual' })
      ).toThrow(/аудио/);
    } finally {
      releaseMediaMaintenanceLock(db, 'audio');
    }
  });

  it('(#61, #67, #69) не затирает существующий .ogg при коллизии имён, не зацикливает пропущенные файлы и безопасно инициализирует кэш ffmpeg', async () => {
    resetFfmpegOpusAvailabilityCacheForTest();
    expect(getCachedFfmpegOpusAvailable()).toBe(false);

    db = createDatabase(':memory:');
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-audio-collision-'));
    const wavPath = path.join(tmpDir, 'theme.wav');
    const existingOggPath = path.join(tmpDir, 'theme.ogg');
    const sentinelOggContent = Buffer.from('OggS_SENTINEL_EXISTING_OGG_FILE_DO_NOT_OVERWRITE_OpusHead_123456');

    fs.writeFileSync(wavPath, createTestPcmWavBuffer(0.5));
    fs.writeFileSync(existingOggPath, sentinelOggContent);

    const directRes = await optimizeDiskAudioFileToOpus(wavPath, {
      baseDir: tmpDir,
      removeSourceOnSuccess: true,
    });
    expect(directRes.converted).toBe(false);
    expect(directRes.skipped).toBe(true);
    expect(directRes.reason).toBe('target_exists');
    expect(fs.existsSync(wavPath)).toBe(true);
    expect(fs.readFileSync(existingOggPath).equals(sentinelOggContent)).toBe(true);

    // Run audio migration job: colliding file should be recorded in site_settings so it won't stay pending forever
    const started = startAudioOptimizationJob(db, {
      trigger: 'manual',
      delayMsBetweenFiles: 0,
      diskAudioBaseDir: tmpDir,
      includeDisk: true,
    });
    expect(started.started).toBe(true);
    const job = await waitForAudioOptimizationJob(db);
    expect(job.skipped_count).toBeGreaterThanOrEqual(1);
    expect(fs.readFileSync(existingOggPath).equals(sentinelOggContent)).toBe(true);

    const statsAfter = getAudioStorageStats(db, {
      diskAudioBaseDir: tmpDir,
      forceRefresh: true,
    });
    expect(statsAfter.pending_files).toBe(0);
  });

  it('(#64) parseUtcDate/formatUtcDate/formatUtcDateTime корректно парсят SQLite UTC и ISO-даты без Invalid Date', () => {
    const sqliteDate = parseUtcDate('2026-05-14 18:30:00');
    expect(sqliteDate).not.toBeNull();
    expect(sqliteDate!.toISOString()).toBe('2026-05-14T18:30:00.000Z');

    const isoZ = parseUtcDate('2026-05-14T18:30:00Z');
    expect(isoZ).not.toBeNull();
    expect(isoZ!.toISOString()).toBe('2026-05-14T18:30:00.000Z');

    const isoOffset = parseUtcDate('2026-05-14T21:30:00+03:00');
    expect(isoOffset).not.toBeNull();
    expect(isoOffset!.toISOString()).toBe('2026-05-14T18:30:00.000Z');

    expect(formatUtcDateTime('2026-05-14 18:30:00')).not.toContain('Invalid');
    expect(formatUtcDate('2026-05-14 18:30:00')).not.toContain('Invalid');
    expect(formatUtcDateTime('')).toBe('—');
    expect(formatUtcDate(null)).toBe('—');
  });
});
