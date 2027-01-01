import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { isEmulatorIframeMessage } from '../src/features/retro/emulatorConfig';

process.env.NODE_ENV = 'test';

const tempDirsToCleanup: string[] = [];

function createTestEnv() {
  const db = createDatabase(':memory:');
  const saveStatesRootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emulator-states-test-'));
  tempDirsToCleanup.push(saveStatesRootDir);
  const app = createApiApp(db, { saveStatesRootDir });
  return { db, app, saveStatesRootDir };
}

async function registerAndAcceptTerms(app: ReturnType<typeof createApiApp>, username: string) {
  const agent = request.agent(app);
  const reg = await agent
    .post('/api/v1/auth/register')
    .send({ username, password: 'password123' })
    .expect(201);
  await agent
    .post('/api/v1/me/accept-terms')
    .set('X-Requested-With', 'WatchlistWheel')
    .send({})
    .expect(200);
  return { agent, userId: reg.body.id as number };
}

function binaryParser(
  res: request.Response,
  callback: (err: Error | null, body: Buffer) => void
) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer | string) => {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  });
  res.on('end', () => callback(null, Buffer.concat(chunks)));
  res.on('error', (err: Error) => callback(err, Buffer.alloc(0)));
}

afterEach(() => {
  while (tempDirsToCleanup.length > 0) {
    const dir = tempDirsToCleanup.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Emulator Cloud Save States API', () => {
  it('requires authentication on all /api/emulator/states endpoints', async () => {
    const { db, app } = createTestEnv();
    try {
      await request(app).get('/api/emulator/states').expect(401);
      await request(app).get('/api/emulator/states/nes-mario/1').expect(401);
      await request(app)
        .put('/api/emulator/states/nes-mario/1')
        .set('Content-Type', 'application/octet-stream')
        .set('X-Requested-With', 'WatchlistWheel')
        .send(Buffer.from('STATE_DATA_1'))
        .expect(401);
      await request(app)
        .delete('/api/emulator/states/nes-mario/1')
        .set('X-Requested-With', 'WatchlistWheel')
        .expect(401);
    } finally {
      db.close();
    }
  });

  it('saves to slot 1 & slot 2, compresses with gzip on disk, and loads back identical bytes', async () => {
    const { db, app, saveStatesRootDir } = createTestEnv();
    try {
      const { agent, userId } = await registerAndAcceptTerms(app, 'cloud_player');

      const payload1 = Buffer.concat([
        Buffer.from([0x00, 0x01, 0xfe, 0xff, 0x7f, 0x80]),
        Buffer.from('RETRO_STATE_SLOT_1_BINARY_PAYLOAD_'.repeat(64), 'utf8'),
      ]);
      const payload2 = Buffer.concat([
        Buffer.from([0xde, 0xad, 0xbe, 0xef]),
        Buffer.from('RETRO_STATE_SLOT_2_BINARY_PAYLOAD_'.repeat(48), 'utf8'),
      ]);

      // Save slot 1
      const put1 = await agent
        .put('/api/emulator/states/nes-super-mario/1')
        .set('Content-Type', 'application/octet-stream')
        .set('X-Requested-With', 'WatchlistWheel')
        .set('X-Game-Title', encodeURIComponent('Super Mario Bros.'))
        .set('X-Game-Platform', encodeURIComponent('NES'))
        .send(payload1)
        .expect(200);

      expect(put1.body.totalUsed).toBe(1);
      expect(put1.body.maxTotal).toBe(20);
      expect(put1.body.maxPerGame).toBe(2);
      expect(put1.body.state).toMatchObject({
        gameId: 'nes-super-mario',
        gameTitle: 'Super Mario Bros.',
        platform: 'NES',
        slot: 1,
      });
      expect(put1.body.state.sizeBytes).toBeGreaterThan(0);

      // Verify gzip file exists on disk under <saveStatesRootDir>/<userId>/<gameId>_slot1.<hex>.state.gz
      const userDir = path.join(saveStatesRootDir, String(userId));
      const slot1Files = fs
        .readdirSync(userDir)
        .filter((name) => /^nes-super-mario_slot1(\.[a-f0-9]+)?\.state\.gz$/.test(name));
      expect(slot1Files).toHaveLength(1);
      const diskPath1 = path.join(userDir, slot1Files[0]);
      const diskGzipBytes1 = fs.readFileSync(diskPath1);
      expect(zlib.gunzipSync(diskGzipBytes1).equals(payload1)).toBe(true);

      // Save slot 2
      const put2 = await agent
        .put('/api/emulator/states/nes-super-mario/2')
        .set('Content-Type', 'application/octet-stream')
        .set('X-Requested-With', 'WatchlistWheel')
        .set('X-Game-Title', encodeURIComponent('Super Mario Bros.'))
        .set('X-Game-Platform', encodeURIComponent('NES'))
        .send(payload2)
        .expect(200);

      expect(put2.body.totalUsed).toBe(2);

      // List all states and filtered by gameId
      const listAll = await agent.get('/api/emulator/states').expect(200);
      expect(listAll.body.totalUsed).toBe(2);
      expect(listAll.body.maxTotal).toBe(20);
      expect(listAll.body.maxPerGame).toBe(2);
      expect(listAll.body.states).toHaveLength(2);

      const listFiltered = await agent
        .get('/api/emulator/states?gameId=nes-super-mario')
        .expect(200);
      expect(listFiltered.body.totalUsed).toBe(2);
      expect(listFiltered.body.states).toHaveLength(2);

      const listOtherGame = await agent
        .get('/api/emulator/states?gameId=snes-zelda')
        .expect(200);
      expect(listOtherGame.body.totalUsed).toBe(2);
      expect(listOtherGame.body.states).toHaveLength(0);

      // Download both slots and confirm byte-for-byte identity
      const get1 = await agent
        .get('/api/emulator/states/nes-super-mario/1')
        .buffer(true)
        .parse(binaryParser)
        .expect(200);
      expect(get1.headers['content-type']).toContain('application/octet-stream');
      expect(Buffer.isBuffer(get1.body)).toBe(true);
      expect((get1.body as Buffer).equals(payload1)).toBe(true);

      const get2 = await agent
        .get('/api/emulator/states/nes-super-mario/2')
        .buffer(true)
        .parse(binaryParser)
        .expect(200);
      expect((get2.body as Buffer).equals(payload2)).toBe(true);
    } finally {
      db.close();
    }
  });

  it('rejects invalid slots (slot=3, slot=0), unsafe gameIds, and empty payloads with 400', async () => {
    const { db, app } = createTestEnv();
    try {
      const { agent } = await registerAndAcceptTerms(app, 'validator_user');

      // slot = 3 -> 400
      await agent
        .put('/api/emulator/states/nes-mario/3')
        .set('Content-Type', 'application/octet-stream')
        .set('X-Requested-With', 'WatchlistWheel')
        .send(Buffer.from('SOME_STATE'))
        .expect(400);

      // slot = 0 -> 400
      await agent
        .put('/api/emulator/states/nes-mario/0')
        .set('Content-Type', 'application/octet-stream')
        .set('X-Requested-With', 'WatchlistWheel')
        .send(Buffer.from('SOME_STATE'))
        .expect(400);

      // GET slot = 3 -> 400
      await agent.get('/api/emulator/states/nes-mario/3').expect(400);

      // Unsafe gameId with path traversal characters -> 400
      await agent
        .put('/api/emulator/states/..%2Fevil/1')
        .set('Content-Type', 'application/octet-stream')
        .set('X-Requested-With', 'WatchlistWheel')
        .send(Buffer.from('SOME_STATE'))
        .expect(400);

      // Empty body -> 400
      await agent
        .put('/api/emulator/states/nes-mario/1')
        .set('Content-Type', 'application/octet-stream')
        .set('X-Requested-With', 'WatchlistWheel')
        .send(Buffer.alloc(0))
        .expect(400);
    } finally {
      db.close();
    }
  });

  it('enforces the 20-slot limit across all games, allows overwriting at 20/20, and frees space on delete', async () => {
    const { db, app, saveStatesRootDir } = createTestEnv();
    try {
      const { agent, userId } = await registerAndAcceptTerms(app, 'limit_tester');

      // Fill 20 slots across 10 games (2 slots per game)
      for (let g = 1; g <= 10; g += 1) {
        for (const slot of [1, 2] as const) {
          const res = await agent
            .put(`/api/emulator/states/game-${g}/${slot}`)
            .set('Content-Type', 'application/octet-stream')
            .set('X-Requested-With', 'WatchlistWheel')
            .set('X-Game-Title', encodeURIComponent(`Retro Game #${g}`))
            .set('X-Game-Platform', encodeURIComponent('SNES'))
            .send(Buffer.from(`PAYLOAD_GAME_${g}_SLOT_${slot}`))
            .expect(200);
          const expectedCount = (g - 1) * 2 + slot;
          expect(res.body.totalUsed).toBe(expectedCount);
        }
      }

      // 21st slot -> 409 Conflict with exact Russian message
      const conflictRes = await agent
        .put('/api/emulator/states/game-11/1')
        .set('Content-Type', 'application/octet-stream')
        .set('X-Requested-With', 'WatchlistWheel')
        .set('X-Game-Title', encodeURIComponent('Retro Game #11'))
        .set('X-Game-Platform', encodeURIComponent('PS1'))
        .send(Buffer.from('OVER_LIMIT_PAYLOAD'))
        .expect(409);

      expect(conflictRes.body.error).toBe(
        'Достигнут лимит 20 облачных сохранений. Удалите один из старых слотов.'
      );

      // Verify 409 rollback cleaned up any newly written file for game-11
      const userDir = path.join(saveStatesRootDir, String(userId));
      const game11FilesAfterConflict = fs
        .readdirSync(userDir)
        .filter((name) => name.startsWith('game-11_slot1'));
      expect(game11FilesAfterConflict).toHaveLength(0);

      // Overwriting an existing slot at 20/20 MUST succeed, remove the old file, and keep totalUsed === 20
      const oldSlot1Files = fs
        .readdirSync(userDir)
        .filter((name) => /^game-1_slot1(\.[a-f0-9]+)?\.state\.gz$/.test(name));
      expect(oldSlot1Files).toHaveLength(1);

      const updatedPayload = Buffer.from('OVERWRITTEN_AT_20_SLOTS_PAYLOAD');
      const overwriteRes = await agent
        .put('/api/emulator/states/game-1/1')
        .set('Content-Type', 'application/octet-stream')
        .set('X-Requested-With', 'WatchlistWheel')
        .set('X-Game-Title', encodeURIComponent('Retro Game #1 (Updated)'))
        .set('X-Game-Platform', encodeURIComponent('SNES'))
        .send(updatedPayload)
        .expect(200);

      expect(overwriteRes.body.totalUsed).toBe(20);
      expect(overwriteRes.body.state.gameTitle).toBe('Retro Game #1 (Updated)');

      const newSlot1Files = fs
        .readdirSync(userDir)
        .filter((name) => /^game-1_slot1(\.[a-f0-9]+)?\.state\.gz$/.test(name));
      expect(newSlot1Files).toHaveLength(1);

      const loadedUpdated = await agent
        .get('/api/emulator/states/game-1/1')
        .buffer(true)
        .parse(binaryParser)
        .expect(200);
      expect((loadedUpdated.body as Buffer).equals(updatedPayload)).toBe(true);

      // Delete game-1 slot 1 -> removes file from disk and decrements totalUsed to 19
      const diskFile = path.join(userDir, newSlot1Files[0]);
      expect(fs.existsSync(diskFile)).toBe(true);

      const delRes = await agent
        .delete('/api/emulator/states/game-1/1')
        .set('X-Requested-With', 'WatchlistWheel')
        .expect(200);
      expect(delRes.body.ok).toBe(true);
      expect(delRes.body.totalUsed).toBe(19);
      expect(fs.existsSync(diskFile)).toBe(false);

      // Downloading deleted slot -> 404
      await agent.get('/api/emulator/states/game-1/1').expect(404);

      // Now creating game-11 slot 1 succeeds and brings totalUsed back to 20
      const newSlotRes = await agent
        .put('/api/emulator/states/game-11/1')
        .set('Content-Type', 'application/octet-stream')
        .set('X-Requested-With', 'WatchlistWheel')
        .set('X-Game-Title', encodeURIComponent('Retro Game #11'))
        .set('X-Game-Platform', encodeURIComponent('PS1'))
        .send(Buffer.from('NOW_ALLOWED_PAYLOAD'))
        .expect(200);
      expect(newSlotRes.body.totalUsed).toBe(20);
    } finally {
      db.close();
    }
  });

  it('strictly isolates cloud save states between different users', async () => {
    const { db, app } = createTestEnv();
    try {
      const { agent: userA } = await registerAndAcceptTerms(app, 'player_alpha');
      const { agent: userB } = await registerAndAcceptTerms(app, 'player_beta');

      const secretStateA = Buffer.from('PRIVATE_SAVE_STATE_FOR_USER_ALPHA');

      await userA
        .put('/api/emulator/states/ps1-sotn/1')
        .set('Content-Type', 'application/octet-stream')
        .set('X-Requested-With', 'WatchlistWheel')
        .set('X-Game-Title', encodeURIComponent('Castlevania: Symphony of the Night'))
        .set('X-Game-Platform', encodeURIComponent('PS1'))
        .send(secretStateA)
        .expect(200);

      // User B sees 0 saves in list
      const listB = await userB.get('/api/emulator/states').expect(200);
      expect(listB.body.totalUsed).toBe(0);
      expect(listB.body.states).toHaveLength(0);

      // User B cannot download User A's slot
      await userB.get('/api/emulator/states/ps1-sotn/1').expect(404);

      // User B cannot delete User A's slot
      await userB
        .delete('/api/emulator/states/ps1-sotn/1')
        .set('X-Requested-With', 'WatchlistWheel')
        .expect(404);

      // User A's slot is completely unaffected
      const loadedA = await userA
        .get('/api/emulator/states/ps1-sotn/1')
        .buffer(true)
        .parse(binaryParser)
        .expect(200);
      expect((loadedA.body as Buffer).equals(secretStateA)).toBe(true);
    } finally {
      db.close();
    }
  });

  it('validates iframe bridge state messages in isEmulatorIframeMessage', () => {
    expect(
      isEmulatorIframeMessage({
        type: 'EJS_STATE_DATA',
        requestId: 'req-1',
        buffer: new ArrayBuffer(16),
      })
    ).toBe(true);
    expect(
      isEmulatorIframeMessage({
        type: 'EJS_STATE_DATA',
        requestId: 'req-1',
        buffer: 'not-a-buffer',
      })
    ).toBe(false);
    expect(
      isEmulatorIframeMessage({
        type: 'EJS_STATE_LOADED',
        requestId: 'req-2',
        ok: true,
      })
    ).toBe(true);
    expect(
      isEmulatorIframeMessage({
        type: 'EJS_STATE_ERROR',
        requestId: 'req-3',
        error: 'Game not ready',
      })
    ).toBe(true);
  });
});
