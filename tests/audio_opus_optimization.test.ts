import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase, type AppDatabase } from '../server/db/database.ts';
import type { IgdbClient } from '../server/integrations/igdbClient.ts';
import type { TmdbClient } from '../server/integrations/tmdbClient.ts';
import {
  AUDIO_MUSIC_BITRATE_KBPS,
  AUDIO_VOICE_BITRATE_KBPS,
  classifyAudioProfile,
  getBitrateKbpsForProfile,
  isOggOpusBuffer,
  optimizeAudioBufferToOpus,
  optimizeDiskAudioFileToOpus,
  resolveFallbackOpusPath,
} from '../server/services/audioOptimizationService.ts';
import {
  getAudioStorageStats,
  startAudioOptimizationJob,
  waitForAudioOptimizationJob,
} from '../server/services/audioStorageMigrationService.ts';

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

/** Generates a genuine uncompressed 16-bit PCM WAV buffer (~88 KB for 1 second @ 44.1 kHz mono). */
function createTestPcmWavBuffer(durationSec = 1, sampleRate = 44100): Buffer {
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 14000);
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

describe('Автоконвертация аудио в Opus (96k озвучка / 128k музыка), фолбэк и админ-API', () => {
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

  it('разделяет озвучку (96 кбит/с) и музыку (128 кбит/с), сжимает WAV в Opus и пропускает уже сжатый Opus', async () => {
    expect(AUDIO_VOICE_BITRATE_KBPS).toBe(96);
    expect(AUDIO_MUSIC_BITRATE_KBPS).toBe(128);

    expect(classifyAudioProfile('rooster_alley_01_hero.wav', 220_000, 'audio/wav')).toBe('voice');
    expect(getBitrateKbpsForProfile('voice')).toBe(96);

    expect(classifyAudioProfile('Golden_Bet_a7b79626.mp3', 2_000_000, 'audio/mpeg')).toBe('music');
    expect(classifyAudioProfile('skirmish_boss_theme.wav', 600_000, 'audio/wav')).toBe('music');
    expect(getBitrateKbpsForProfile('music')).toBe(128);

    const wavBuf = createTestPcmWavBuffer(1.2);
    const optimized = await optimizeAudioBufferToOpus(wavBuf, {
      originalName: 'npc_greeting.wav',
      contentTypeHint: 'audio/wav',
    });

    expect(optimized.converted).toBe(true);
    expect(optimized.contentType).toBe('audio/ogg');
    expect(optimized.bitrateKbps).toBe(96);
    expect(isOggOpusBuffer(optimized.data)).toBe(true);
    expect(optimized.sizeBytes).toBeLessThan(wavBuf.length * 0.35);

    // Re-running on already-Opus buffer skips re-encoding without generational loss
    const secondPass = await optimizeAudioBufferToOpus(optimized.data, {
      originalName: 'npc_greeting.ogg',
      contentTypeHint: 'audio/ogg',
    });
    expect(secondPass.converted).toBe(false);
    expect(secondPass.sizeBytes).toBe(optimized.sizeBytes);
  });

  it('атомарно конвертирует дисковый WAV в .ogg и безопасно разрешает фолбэк-пути без path traversal', async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-audio-test-'));
    const subDir = path.join(tmpDir, 'quests');
    fs.mkdirSync(subDir, { recursive: true });
    const wavPath = path.join(subDir, 'line_01.wav');
    fs.writeFileSync(wavPath, createTestPcmWavBuffer(1.0));

    const res = await optimizeDiskAudioFileToOpus(wavPath, {
      baseDir: tmpDir,
      removeSourceOnSuccess: true,
    });

    expect(res.converted).toBe(true);
    expect(fs.existsSync(wavPath)).toBe(false);
    expect(fs.existsSync(res.targetPath)).toBe(true);
    expect(res.targetPath.endsWith('.ogg')).toBe(true);
    expect(res.bytesAfter).toBeLessThan(res.bytesBefore);

    // Legacy .wav request transparently resolves to the sibling .ogg
    const resolved = resolveFallbackOpusPath(tmpDir, '/quests/line_01.wav');
    expect(resolved).toBe(res.targetPath);

    // Path traversal attempts are strictly blocked
    expect(resolveFallbackOpusPath(tmpDir, '/../../etc/passwd.wav')).toBeNull();
    expect(resolveFallbackOpusPath(tmpDir, '/quests/nonexistent.wav')).toBeNull();
  });

  it('автоматически сжимает загружаемое аудио Элдории в Opus и мигрирует старые WAV-записи через админ-API', async () => {
    db = createDatabase(':memory:');
    const app = createApiApp(db, {
      tmdbClient: createStubTmdbClient(),
      igdbClient: createStubIgdbClient(),
    });

    const adminAgent = request.agent(app);
    const userAgent = request.agent(app);

    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'audio_admin', password: 'StrongPassword123!' })
      .expect(201);

    await userAgent
      .post('/api/v1/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ username: 'audio_user', password: 'ReaderPassword123!' })
      .expect(201);
    await userAgent.post('/api/v1/me/accept-terms').set('X-Requested-With', 'XMLHttpRequest');

    // 1. Direct upload auto-converts WAV to Opus immediately
    const wavBuf = createTestPcmWavBuffer(1.2);
    const uploadRes = await adminAgent
      .post('/api/v1/admin/idle-rpg/audio')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Content-Type', 'audio/wav')
      .set('X-Audio-Filename', encodeURIComponent('aman_line.wav'))
      .send(wavBuf)
      .expect(201);

    expect(uploadRes.body.content_type).toBe('audio/ogg');
    expect(uploadRes.body.size_bytes).toBeLessThan(wavBuf.length * 0.35);

    const fetchRes = await userAgent.get(uploadRes.body.url).expect(200);
    expect(fetchRes.headers['content-type']).toContain('audio/ogg');
    expect(isOggOpusBuffer(fetchRes.body)).toBe(true);

    // 2. Non-admin cannot access storage stats or trigger optimization
    await userAgent.get('/api/v1/admin/storage/audio').expect(403);
    await userAgent
      .post('/api/v1/admin/storage/audio/optimize')
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(403);

    // 3. Insert a legacy unoptimized WAV row directly into SQLite and migrate via service
    const legacyId = 'aud_11112222333344445555666677778888';
    db.prepare(
      `INSERT INTO idle_rpg_audio (id, uploaded_by_user_id, content_type, original_name, data, size_bytes, is_optimized)
       VALUES (?, 1, 'audio/wav', 'legacy_voice.wav', ?, ?, 0)`
    ).run(legacyId, wavBuf, wavBuf.length);

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-audio-mig-'));
    const beforeStats = getAudioStorageStats(db, { diskAudioBaseDir: tmpDir });
    expect(beforeStats.pending_files).toBe(1);

    const started = startAudioOptimizationJob(db, {
      trigger: 'manual',
      delayMsBetweenFiles: 0,
      diskAudioBaseDir: tmpDir,
      includeDisk: false,
    });
    expect(started.started).toBe(true);

    const finalJob = await waitForAudioOptimizationJob(db);
    expect(finalJob.converted_count).toBe(1);
    expect(finalJob.saved_bytes).toBeGreaterThan(wavBuf.length * 0.5);

    const migratedRow = db
      .prepare('SELECT content_type, size_bytes, is_optimized, data FROM idle_rpg_audio WHERE id = ?')
      .get(legacyId) as { content_type: string; size_bytes: number; is_optimized: number; data: Buffer };

    expect(migratedRow.content_type).toBe('audio/ogg');
    expect(migratedRow.is_optimized).toBe(1);
    expect(migratedRow.size_bytes).toBeLessThan(wavBuf.length * 0.35);
    expect(isOggOpusBuffer(migratedRow.data)).toBe(true);
  });
});
