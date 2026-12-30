import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import zlib from 'zlib';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import {
  EMULATOR_DATA_PATH,
  PLATFORM_META_BY_NAME,
  RETRO_PLATFORMS,
  buildEmulatorPlayerUrl,
  filterRetroGames,
  getExpectedRomExtension,
  isEmulatorIframeMessage,
  isSafeRelativeAssetPath,
  isValidEmulatorCore,
  validateGameRomPath,
} from '../src/features/retro/emulatorConfig';
import { RETRO_GAMES } from '../src/features/retro/games';
import {
  LIBRETRO_THUMBNAIL_REPOS,
  getCoverUrl,
  getCoverUrlCandidates,
  sanitizeLibretroName,
} from '../src/features/retro/coverArt';
import {
  pickRetroClickLine,
  pickRetroPlatformLine,
} from '../src/features/retro/retroMascotLogic';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import {
  buildSingleFileZipBuffer,
  createRetroGame,
  deleteRetroGame,
  listRetroGames,
  saveUploadedRetroRomStream,
} from '../server/services/retroGamesService.ts';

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

describe('Retro Emulator config and catalog', () => {
  it('maps all 6 supported platforms to exact EmulatorJS cores and extensions', () => {
    expect(PLATFORM_META_BY_NAME['NES'].core).toBe('nes');
    expect(PLATFORM_META_BY_NAME['SNES'].core).toBe('snes');
    expect(PLATFORM_META_BY_NAME['Sega Mega Drive'].core).toBe('segaMD');
    expect(PLATFORM_META_BY_NAME['Game Boy / Color'].core).toBe('gb');
    expect(PLATFORM_META_BY_NAME['GBA'].core).toBe('gba');
    expect(PLATFORM_META_BY_NAME['PS1'].core).toBe('psx');

    expect(getExpectedRomExtension('nes')).toBe('.zip');
    expect(getExpectedRomExtension('snes')).toBe('.zip');
    expect(getExpectedRomExtension('segaMD')).toBe('.zip');
    expect(getExpectedRomExtension('gb')).toBe('.zip');
    expect(getExpectedRomExtension('gba')).toBe('.zip');
    expect(getExpectedRomExtension('psx')).toBe('.chd');

    expect(isValidEmulatorCore('segaMD')).toBe(true);
    expect(isValidEmulatorCore('psx')).toBe(true);
    expect(isValidEmulatorCore('n64')).toBe(false);
    expect(isValidEmulatorCore('__proto__')).toBe(false);
  });

  it('enforces safe relative ROM paths and strict .zip vs .chd rules', () => {
    expect(isSafeRelativeAssetPath('/roms/nes/game.zip')).toBe(true);
    expect(isSafeRelativeAssetPath('https://evil.example/game.zip')).toBe(false);
    expect(isSafeRelativeAssetPath('//evil.example/game.zip')).toBe(false);
    expect(isSafeRelativeAssetPath('/roms/../etc/passwd.zip')).toBe(false);
    expect(isSafeRelativeAssetPath('javascript:alert(1)')).toBe(false);

    expect(validateGameRomPath('nes', '/roms/nes/mario.zip').ok).toBe(true);
    expect(validateGameRomPath('nes', '/roms/nes/mario.chd').ok).toBe(false);
    expect(validateGameRomPath('psx', '/roms/ps1/sotn.chd').ok).toBe(true);
    const ps1Zip = validateGameRomPath('psx', '/roms/ps1/sotn.zip');
    expect(ps1Zip.ok).toBe(false);
    if (!ps1Zip.ok) {
      expect(ps1Zip.reason).toContain('.chd');
    }
  });

  it('verifies every sample entry in RETRO_GAMES is valid and well-formed', () => {
    expect(RETRO_GAMES.length).toBeGreaterThanOrEqual(3);
    expect(EMULATOR_DATA_PATH).toBe('https://cdn.emulatorjs.org/stable/data/');

    const ids = new Set<string>();
    for (const game of RETRO_GAMES) {
      expect(ids.has(game.id)).toBe(false);
      ids.add(game.id);
      expect(PLATFORM_META_BY_NAME[game.platform].core).toBe(game.core);
      expect(validateGameRomPath(game.core, game.romPath).ok).toBe(true);
    }
  });

  it('builds isolated iframe player URLs with core, game, title, and session nonce', () => {
    const sample = RETRO_GAMES[0];
    const url = buildEmulatorPlayerUrl(sample, { sessionNonce: 3 });
    expect(url.startsWith('/emulator/player.html?')).toBe(true);
    const parsed = new URL(url, 'http://localhost:3000');
    expect(parsed.searchParams.get('core')).toBe(sample.core);
    expect(parsed.searchParams.get('game')).toBe(sample.romPath);
    expect(parsed.searchParams.get('title')).toBe(sample.title);
    expect(parsed.searchParams.get('dataPath')).toBe(EMULATOR_DATA_PATH);
    expect(parsed.searchParams.get('v')).toBe('3');
  });

  it('filters catalog games by platform and case-insensitive title search', () => {
    const ps1Only = filterRetroGames(RETRO_GAMES, 'PS1', '');
    expect(ps1Only.length).toBeGreaterThan(0);
    expect(ps1Only.every((g) => g.platform === 'PS1')).toBe(true);

    const byTitle = filterRetroGames(RETRO_GAMES, 'all', 'sonic');
    expect(byTitle.some((g) => g.core === 'segaMD')).toBe(true);

    const empty = filterRetroGames(RETRO_GAMES, 'GBA', 'nonexistent-game-xyz');
    expect(empty).toHaveLength(0);
  });

  it('validates postMessage payloads from the isolated emulator iframe', () => {
    expect(isEmulatorIframeMessage({ type: 'retro-emulator:status', status: 'ready' })).toBe(true);
    expect(
      isEmulatorIframeMessage({
        type: 'retro-emulator:error',
        code: 'rom_not_found',
        message: 'Файл не найден',
      })
    ).toBe(true);
    expect(isEmulatorIframeMessage({ type: 'retro-emulator:status', status: 'unknown' })).toBe(
      false
    );
    expect(isEmulatorIframeMessage(null)).toBe(false);
    expect(isEmulatorIframeMessage('raw-string')).toBe(false);
  });

  it('returns themed retro mascot lines for all platforms and gamepad connections', () => {
    for (const meta of RETRO_PLATFORMS) {
      expect(pickRetroPlatformLine('snezhok', meta.platform, 0.2).length).toBeGreaterThan(5);
      expect(pickRetroPlatformLine('ugolyok', meta.platform, 0.2).length).toBeGreaterThan(5);
    }
    expect(pickRetroClickLine('snezhok', 'NES', 1, 0.1)).toContain('геймпад');
    expect(pickRetroClickLine('ugolyok', 'PS1', 0, 0.2).length).toBeGreaterThan(5);
  });

  it('builds libretro-thumbnails cover URLs, sanitizes forbidden characters, and prioritizes custom cover', () => {
    expect(LIBRETRO_THUMBNAIL_REPOS.nes).toBe('Nintendo_-_Nintendo_Entertainment_System');
    expect(LIBRETRO_THUMBNAIL_REPOS.snes).toBe('Nintendo_-_Super_Nintendo_Entertainment_System');
    expect(LIBRETRO_THUMBNAIL_REPOS.segaMD).toBe('Sega_-_Mega_Drive_-_Genesis');
    expect(LIBRETRO_THUMBNAIL_REPOS.gb).toBe('Nintendo_-_Game_Boy');
    expect(LIBRETRO_THUMBNAIL_REPOS.gba).toBe('Nintendo_-_Game_Boy_Advance');
    expect(LIBRETRO_THUMBNAIL_REPOS.psx).toBe('Sony_-_PlayStation');

    expect(sanitizeLibretroName('Castlevania: Symphony & Night* / <?>\\|`')).toBe(
      'Castlevania_ Symphony _ Night_ _ ______'
    );

    expect(
      getCoverUrl({
        title: 'Castlevania: Symphony of the Night (USA)',
        core: 'psx',
      })
    ).toBe(
      'https://raw.githubusercontent.com/libretro-thumbnails/Sony_-_PlayStation/master/Named_Boxarts/Castlevania_%20Symphony%20of%20the%20Night%20(USA).png'
    );

    expect(
      getCoverUrl({
        title: 'Sonic the Hedgehog',
        core: 'segaMD',
        cover: '/covers/custom-sonic.png',
      })
    ).toBe('/covers/custom-sonic.png');

    const candidates = getCoverUrlCandidates({
      title: 'Super Mario Bros. (пример NES)',
      core: 'nes',
    });
    expect(candidates[0]).toContain('Nintendo_-_Nintendo_Entertainment_System');
    expect(candidates.some((u) => u.endsWith('Super%20Mario%20Bros.%20(USA).png'))).toBe(true);
    expect(candidates.some((u) => u.endsWith('Super%20Mario%20Bros.%20(World).png'))).toBe(true);
  });
});

describe('Retro ROM upload service & Admin RBAC', () => {
  it('builds a valid PKZIP buffer with round-trip DEFLATE decompression', () => {
    const payload = Buffer.from('SEGA MEGA DRIVE SAMPLE ROM PAYLOAD '.repeat(32), 'utf8');
    const zipBuf = buildSingleFileZipBuffer('Comix Zone (USA).md', payload);

    // Local header signature PK\x03\x04
    expect(zipBuf.readUInt32LE(0)).toBe(0x04034b50);
    const nameLen = zipBuf.readUInt16LE(26);
    const compressedLen = zipBuf.readUInt32LE(18);
    const uncompressedLen = zipBuf.readUInt32LE(22);
    expect(uncompressedLen).toBe(payload.length);

    const entryName = zipBuf.subarray(30, 30 + nameLen).toString('utf8');
    expect(entryName).toBe('Comix Zone (USA).md');

    const compressedData = zipBuf.subarray(30 + nameLen, 30 + nameLen + compressedLen);
    const inflated = zlib.inflateRawSync(compressedData);
    expect(inflated.equals(payload)).toBe(true);
  });

  it('auto-zips raw cartridge ROMs, validates magic bytes for .zip/.chd, and cleans up files on delete', async () => {
    const tmpRomsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-roms-test-'));
    tempDirsToCleanup.push(tmpRomsRoot);
    const db = createDatabase(':memory:');

    try {
      // 1. Raw .md file is auto-packed into .zip
      const rawMd = Buffer.from('SEGA GENESIS TEST ROM DATA 0123456789'.repeat(8), 'utf8');
      const uploadedMd = await saveUploadedRetroRomStream(Readable.from([rawMd]), {
        core: 'segaMD',
        originalFilename: '../../Comix Zone (USA).md',
        romsRootDir: tmpRomsRoot,
      });
      expect(uploadedMd.auto_zipped).toBe(true);
      expect(uploadedMd.rom_path).toMatch(/^\/roms\/uploads\/sega-md\/comix-zone-usa-[a-f0-9]{8}\.zip$/);
      expect(uploadedMd.suggested_title).toBe('Comix Zone');

      const savedAbsPath = path.join(tmpRomsRoot, uploadedMd.rom_path.slice('/roms/'.length));
      expect(fs.existsSync(savedAbsPath)).toBe(true);
      const savedHeader = fs.readFileSync(savedAbsPath).subarray(0, 4);
      expect(savedHeader.readUInt32LE(0)).toBe(0x04034b50);

      // 2. Reject fake .zip without PK header
      await expect(
        saveUploadedRetroRomStream(Readable.from([Buffer.from('NOT_A_REAL_ZIP_ARCHIVE_DATA')]), {
          core: 'nes',
          originalFilename: 'fake.zip',
          romsRootDir: tmpRomsRoot,
        })
      ).rejects.toThrow(/ZIP/i);

      // 3. Reject .zip for PS1 and accept valid CHD magic header
      await expect(
        saveUploadedRetroRomStream(
          Readable.from([buildSingleFileZipBuffer('ps1.bin', Buffer.from('1234567890abcdef'))]),
          {
            core: 'psx',
            originalFilename: 'tekken3.zip',
            romsRootDir: tmpRomsRoot,
          }
        )
      ).rejects.toThrow(/\.chd/i);

      const fakeChd = Buffer.concat([Buffer.from('MComprHD', 'ascii'), Buffer.alloc(64, 0x42)]);
      const uploadedChd = await saveUploadedRetroRomStream(Readable.from([fakeChd]), {
        core: 'psx',
        originalFilename: 'Crash Bandicoot (USA).chd',
        romsRootDir: tmpRomsRoot,
      });
      expect(uploadedChd.auto_zipped).toBe(false);
      expect(uploadedChd.rom_path).toMatch(/^\/roms\/uploads\/psx\/crash-bandicoot-usa-[a-f0-9]{8}\.chd$/);

      // 4. Create & delete game record and verify uploaded ROM is removed from disk
      const userInsert = db
        .prepare(
          `INSERT INTO users (username, password_hash, role, is_active)
           VALUES ('unit_admin', 'hash', 'admin', 1)`
        )
        .run();
      const adminId = Number(userInsert.lastInsertRowid);

      const created = createRetroGame(
        db,
        adminId,
        {
          title: 'Comix Zone',
          platform: 'Sega Mega Drive',
          core: 'segaMD',
          romPath: uploadedMd.rom_path,
          year: 1995,
        },
        tmpRomsRoot
      );
      expect(created.file_exists).toBe(true);
      expect(created.source).toBe('admin');

      const catalog = listRetroGames(db, tmpRomsRoot);
      expect(catalog[0].id).toBe(created.id);

      const deleted = deleteRetroGame(db, created.id, tmpRomsRoot);
      expect(deleted.deleted_file).toBe(true);
      expect(fs.existsSync(savedAbsPath)).toBe(false);
    } finally {
      db.close();
    }
  });

  it('hides built-in RETRO_GAMES without ROM files on disk when includeMissingBuiltins is false, and includes them when true', () => {
    const tmpRomsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-builtins-test-'));
    tempDirsToCleanup.push(tmpRomsRoot);
    const db = createDatabase(':memory:');

    try {
      // With empty roms directory and includeMissingBuiltins = false (production):
      // no built-in stubs without files on disk are returned
      const prodEmpty = listRetroGames(db, tmpRomsRoot, false);
      expect(prodEmpty.filter((g) => g.source === 'builtin')).toHaveLength(0);

      // With includeMissingBuiltins = true (dev):
      // all built-in stubs are returned with file_exists: false
      const devList = listRetroGames(db, tmpRomsRoot, true);
      const devBuiltins = devList.filter((g) => g.source === 'builtin');
      expect(devBuiltins).toHaveLength(RETRO_GAMES.length);
      expect(devBuiltins.every((g) => g.file_exists === false)).toBe(true);

      // Create an actual ROM file on disk for the first built-in game
      const sampleBuiltin = RETRO_GAMES[0];
      const relPath = sampleBuiltin.romPath.replace(/^\/roms\//, '');
      const absPath = path.join(tmpRomsRoot, relPath);
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, buildSingleFileZipBuffer('sample.nes', Buffer.from('NES_DATA')));

      const prodWithOneFile = listRetroGames(db, tmpRomsRoot, false);
      expect(prodWithOneFile).toHaveLength(1);
      expect(prodWithOneFile[0].id).toBe(sampleBuiltin.id);
      expect(prodWithOneFile[0].source).toBe('builtin');
      expect(prodWithOneFile[0].file_exists).toBe(true);
    } finally {
      db.close();
    }
  });

  it('restricts all retro catalog and admin ROM endpoints strictly to admins and supports full CRUD', async () => {
    const db = createDatabase(':memory:');
    const app = createApiApp(db);

    const adminAgent = request.agent(app);
    await adminAgent
      .post('/api/v1/auth/setup-admin')
      .send({ username: 'retro_admin', password: 'password123' })
      .expect(201);

    const userAgent = request.agent(app);
    await userAgent
      .post('/api/v1/auth/register')
      .send({ username: 'retro_member', password: 'password123', accepted_terms: true })
      .expect(201);

    let createdGameId: string | null = null;
    let uploadedRomPath: string | null = null;
    try {
      // Unauthenticated -> 401
      await request(app).get('/api/v1/retro/games').expect(401);
      await request(app)
        .post('/api/v1/admin/retro/games')
        .set('X-Requested-With', 'WatchlistWheel')
        .send({ title: 'Test' })
        .expect(401);

      // Regular authenticated member -> 403
      await userAgent.get('/api/v1/retro/games').expect(403);
      await userAgent
        .post('/api/v1/admin/retro/roms/upload')
        .set('X-Requested-With', 'WatchlistWheel')
        .set('X-Rom-Core', 'nes')
        .set('X-Rom-Filename', 'mario.nes')
        .set('Content-Type', 'application/octet-stream')
        .send(Buffer.from('NES\x1aTEST_ROM_PAYLOAD_0123456789'))
        .expect(403);
      await userAgent
        .post('/api/v1/admin/retro/games')
        .set('X-Requested-With', 'WatchlistWheel')
        .send({
          title: 'Forbidden Game',
          platform: 'NES',
          core: 'nes',
          romPath: '/roms/nes/test.zip',
        })
        .expect(403);

      // Admin uploads raw NES ROM -> auto-zipped
      const uploadRes = await adminAgent
        .post('/api/v1/admin/retro/roms/upload')
        .set('X-Requested-With', 'WatchlistWheel')
        .set('X-Rom-Core', 'nes')
        .set('X-Rom-Filename', encodeURIComponent('Battle City (Japan).nes'))
        .set('Content-Type', 'application/octet-stream')
        .send(Buffer.from('NES\x1aTEST_BATTLE_CITY_ROM_PAYLOAD_0123456789'))
        .expect(201);

      uploadedRomPath = uploadRes.body.rom_path as string;
      expect(uploadRes.body.auto_zipped).toBe(true);
      expect(uploadedRomPath).toMatch(/^\/roms\/uploads\/nes\/battle-city-japan-[a-f0-9]{8}\.zip$/);

      // Admin creates game entry
      const createRes = await adminAgent
        .post('/api/v1/admin/retro/games')
        .set('X-Requested-With', 'WatchlistWheel')
        .send({
          title: 'Battle City',
          platform: 'NES',
          core: 'nes',
          romPath: uploadedRomPath,
          year: 1985,
          description: 'Классические танчики',
        })
        .expect(201);

      createdGameId = createRes.body.id as string;
      expect(createRes.body.file_exists).toBe(true);

      // Admin lists games and sees new game at the top
      const listRes = await adminAgent.get('/api/v1/retro/games').expect(200);
      expect(listRes.body[0].id).toBe(createdGameId);
      expect(listRes.body[0].title).toBe('Battle City');

      // Admin updates game title
      const patchRes = await adminAgent
        .patch(`/api/v1/admin/retro/games/${createdGameId}`)
        .set('X-Requested-With', 'WatchlistWheel')
        .send({ title: 'Battle City (1985)' })
        .expect(200);
      expect(patchRes.body.title).toBe('Battle City (1985)');

      // Admin deletes game -> also deletes uploaded file from public/roms/uploads/nes/
      const delRes = await adminAgent
        .delete(`/api/v1/admin/retro/games/${createdGameId}`)
        .set('X-Requested-With', 'WatchlistWheel')
        .expect(200);
      expect(delRes.body.deleted_file).toBe(true);
      createdGameId = null;
      uploadedRomPath = null;
    } finally {
      if (createdGameId) {
        try {
          deleteRetroGame(db, createdGameId);
        } catch {
          // ignore cleanup
        }
      }
      if (uploadedRomPath && uploadedRomPath.startsWith('/roms/uploads/')) {
        const abs = path.resolve(process.cwd(), 'public', uploadedRomPath.slice(1));
        if (fs.existsSync(abs)) {
          fs.unlinkSync(abs);
        }
      }
      db.close();
    }
  });
});

