import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import zlib from 'zlib';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import {
  EMULATOR_DATA_PATH,
  NEOGEO_BIOS_PATH,
  PLATFORM_META_BY_NAME,
  RETRO_PLATFORMS,
  SATURN_BIOS_PATH,
  buildEmulatorPlayerUrl,
  filterRetroGames,
  getExpectedRomExtension,
  isEmulatorIframeMessage,
  isSafeRelativeAssetPath,
  isValidEmulatorCore,
  resolveGameBiosPath,
  validateGameRomPath,
} from '../src/features/retro/emulatorConfig';
import { RETRO_GAMES } from '../src/features/retro/games';
import {
  LIBRETRO_THUMBNAIL_REPOS,
  LIBRETRO_THUMBNAIL_REPO_LISTS,
  buildNoIntroTitleVariants,
  getCachedCoverUrl,
  getCoverUrl,
  getCoverUrlCandidates,
  resolvedCoverUrlCache,
  sanitizeLibretroName,
  setCachedCoverUrl,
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
  it('maps all 9 supported platforms to exact EmulatorJS cores, BIOS constants, and extensions', () => {
    expect(PLATFORM_META_BY_NAME['NES'].core).toBe('nes');
    expect(PLATFORM_META_BY_NAME['SNES'].core).toBe('snes');
    expect(PLATFORM_META_BY_NAME['Sega Mega Drive'].core).toBe('segaMD');
    expect(PLATFORM_META_BY_NAME['Game Boy / Color'].core).toBe('gb');
    expect(PLATFORM_META_BY_NAME['GBA'].core).toBe('gba');
    expect(PLATFORM_META_BY_NAME['Nintendo 64'].core).toBe('n64');
    expect(PLATFORM_META_BY_NAME['PS1'].core).toBe('psx');
    expect(PLATFORM_META_BY_NAME['Neo Geo'].core).toBe('fbneo');
    expect(PLATFORM_META_BY_NAME['Sega Saturn'].core).toBe('segaSaturn');

    expect(NEOGEO_BIOS_PATH).toBe('/bios/neogeo.zip');
    expect(SATURN_BIOS_PATH).toBe('/bios/saturn_bios.bin');
    expect(PLATFORM_META_BY_NAME['Nintendo 64'].requiresBios).toBe(false);
    expect(PLATFORM_META_BY_NAME['Nintendo 64'].performanceWarning).toBeTruthy();
    expect(PLATFORM_META_BY_NAME['Sega Saturn'].performanceWarning).toBeTruthy();

    expect(getExpectedRomExtension('nes')).toBe('.zip');
    expect(getExpectedRomExtension('snes')).toBe('.zip');
    expect(getExpectedRomExtension('segaMD')).toBe('.zip');
    expect(getExpectedRomExtension('gb')).toBe('.zip');
    expect(getExpectedRomExtension('gba')).toBe('.zip');
    expect(getExpectedRomExtension('n64')).toBe('.zip');
    expect(getExpectedRomExtension('psx')).toBe('.chd');
    expect(getExpectedRomExtension('fbneo')).toBe('.zip');
    expect(getExpectedRomExtension('segaSaturn')).toBe('.chd');

    expect(isValidEmulatorCore('segaMD')).toBe(true);
    expect(isValidEmulatorCore('n64')).toBe(true);
    expect(isValidEmulatorCore('psx')).toBe(true);
    expect(isValidEmulatorCore('fbneo')).toBe(true);
    expect(isValidEmulatorCore('segaSaturn')).toBe(true);
    expect(isValidEmulatorCore('dreamcast')).toBe(false);
    expect(isValidEmulatorCore('__proto__')).toBe(false);
  });

  it('enforces safe relative ROM paths and strict .zip / .chd / FBNeo romSet rules', () => {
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

    // Neo Geo (FBNeo): filename must match exact romSet.zip
    expect(validateGameRomPath('fbneo', '/roms/neogeo/mslug.zip', 'mslug').ok).toBe(true);
    const wrongNeoGeoName = validateGameRomPath('fbneo', '/roms/neogeo/metal-slug.zip', 'mslug');
    expect(wrongNeoGeoName.ok).toBe(false);

    // Nintendo 64: accepts .zip (recommended) and .z64 / .n64 / .v64, rejects .chd
    expect(validateGameRomPath('n64', '/roms/n64/super-mario-64.zip').ok).toBe(true);
    expect(validateGameRomPath('n64', '/roms/n64/super-mario-64.z64').ok).toBe(true);
    expect(validateGameRomPath('n64', '/roms/n64/mario-kart-64.n64').ok).toBe(true);
    expect(validateGameRomPath('n64', '/roms/n64/goldeneye-007.v64').ok).toBe(true);
    expect(validateGameRomPath('n64', '/roms/n64/super-mario-64.chd').ok).toBe(false);

    // Sega Saturn: accepts .chd and .cue, explicitly rejects .zip
    expect(validateGameRomPath('segaSaturn', '/roms/saturn/nights-into-dreams.chd').ok).toBe(true);
    expect(validateGameRomPath('segaSaturn', '/roms/saturn/virtua-fighter-2.cue').ok).toBe(true);
    const saturnZip = validateGameRomPath('segaSaturn', '/roms/saturn/nights.zip');
    expect(saturnZip.ok).toBe(false);
    if (!saturnZip.ok) {
      expect(saturnZip.reason).toContain('.chd');
    }
  });

  it('verifies every sample entry in RETRO_GAMES is valid and includes N64, Neo Geo & Sega Saturn sets', () => {
    expect(RETRO_GAMES.length).toBeGreaterThanOrEqual(16);
    expect(EMULATOR_DATA_PATH).toBe('https://cdn.emulatorjs.org/stable/data/');

    const ids = new Set<string>();
    const numericGameIds = new Set<number>();
    for (const game of RETRO_GAMES) {
      expect(ids.has(game.id)).toBe(false);
      ids.add(game.id);
      expect(Number.isInteger(game.gameId) && game.gameId > 0).toBe(true);
      expect(numericGameIds.has(game.gameId)).toBe(false);
      numericGameIds.add(game.gameId);
      if (game.core === 'psx' || game.core === 'segaSaturn' || game.core === 'n64') {
        expect(game.netplaySupported).toBe(false);
      }
      expect(PLATFORM_META_BY_NAME[game.platform].core).toBe(game.core);
      expect(validateGameRomPath(game.core, game.romPath, game.romSet).ok).toBe(true);
    }

    const n64Games = RETRO_GAMES.filter((g) => g.core === 'n64');
    expect(n64Games).toHaveLength(6);
    expect(n64Games.map((g) => g.title)).toEqual([
      'Super Mario 64',
      'Mario Kart 64',
      'GoldenEye 007',
      'The Legend of Zelda: Ocarina of Time',
      'Super Smash Bros.',
      'Banjo-Kazooie',
    ]);
    expect(n64Games.every((g) => resolveGameBiosPath(g) === undefined)).toBe(true);

    const neoGeoGames = RETRO_GAMES.filter((g) => g.core === 'fbneo');
    expect(neoGeoGames.map((g) => g.romSet)).toEqual(['mslug', 'kof98', 'samsho2', 'garou']);
    expect(neoGeoGames.every((g) => resolveGameBiosPath(g) === NEOGEO_BIOS_PATH)).toBe(true);
    expect(neoGeoGames.every((g) => g.maxPlayers === 2 && g.netplaySupported === true)).toBe(true);

    const saturnGames = RETRO_GAMES.filter((g) => g.core === 'segaSaturn');
    expect(saturnGames).toHaveLength(4);
    expect(saturnGames.every((g) => resolveGameBiosPath(g) === SATURN_BIOS_PATH)).toBe(true);
  });

  it('builds isolated iframe player URLs with core, game, title, bios, netplay, optional parent, and session nonce', () => {
    const sample = RETRO_GAMES[0];
    const url = buildEmulatorPlayerUrl(sample, { sessionNonce: 3 });
    expect(url.startsWith('/emulator/player.html?')).toBe(true);
    const parsed = new URL(url, 'http://localhost:3000');
    expect(parsed.searchParams.get('core')).toBe(sample.core);
    expect(parsed.searchParams.get('game')).toBe(sample.romPath);
    expect(parsed.searchParams.get('title')).toBe(sample.title);
    expect(parsed.searchParams.get('gameId')).toBe(String(sample.gameId));
    expect(parsed.searchParams.get('dataPath')).toBe(EMULATOR_DATA_PATH);
    expect(parsed.searchParams.get('v')).toBe('3');

    const neoGeoCloneUrl = buildEmulatorPlayerUrl(
      {
        id: 'neogeo-kof98h',
        gameId: 9098,
        title: "The King of Fighters '98 (Clone)",
        platform: 'Neo Geo',
        core: 'fbneo',
        romPath: '/roms/neogeo/kof98h.zip',
        romSet: 'kof98h',
        gameParentUrl: '/roms/neogeo/kof98.zip',
        maxPlayers: 2,
        netplaySupported: true,
      },
      { netplayUrl: 'https://netplay.example.com' }
    );
    const parsedClone = new URL(neoGeoCloneUrl, 'http://localhost:3000');
    expect(parsedClone.searchParams.get('core')).toBe('fbneo');
    expect(parsedClone.searchParams.get('game')).toBe('/roms/neogeo/kof98h.zip');
    expect(parsedClone.searchParams.get('gameId')).toBe('9098');
    expect(parsedClone.searchParams.get('netplay')).toBe('1');
    expect(parsedClone.searchParams.get('netplayUrl')).toBe('https://netplay.example.com');
    expect(parsedClone.searchParams.get('bios')).toBe(NEOGEO_BIOS_PATH);
    expect(parsedClone.searchParams.get('parent')).toBe('/roms/neogeo/kof98.zip');
    expect(parsedClone.searchParams.get('romSet')).toBe('kof98h');

    const saturnGame = RETRO_GAMES.find((g) => g.core === 'segaSaturn')!;
    const saturnUrl = new URL(
      buildEmulatorPlayerUrl(saturnGame, { netplayUrl: 'https://netplay.example.com' }),
      'http://localhost:3000'
    );
    expect(saturnUrl.searchParams.get('core')).toBe('segaSaturn');
    expect(saturnUrl.searchParams.get('bios')).toBe(SATURN_BIOS_PATH);
    expect(saturnUrl.searchParams.get('netplay')).toBe('0');
    expect(saturnUrl.searchParams.get('netplayUrl')).toBeNull();

    const n64Game = RETRO_GAMES.find((g) => g.core === 'n64')!;
    const n64Url = new URL(
      buildEmulatorPlayerUrl(n64Game, { netplayUrl: 'https://netplay.example.com' }),
      'http://localhost:3000'
    );
    expect(n64Url.searchParams.get('core')).toBe('n64');
    expect(n64Url.searchParams.get('game')).toBe(n64Game.romPath);
    expect(n64Url.searchParams.get('bios')).toBeNull();
    expect(n64Url.searchParams.get('netplay')).toBe('0');
    expect(n64Url.searchParams.get('netplayUrl')).toBeNull();
  });

  it('filters catalog games by platform and case-insensitive title search', () => {
    const ps1Only = filterRetroGames(RETRO_GAMES, 'PS1', '');
    expect(ps1Only.length).toBeGreaterThan(0);
    expect(ps1Only.every((g) => g.platform === 'PS1')).toBe(true);

    const n64Only = filterRetroGames(RETRO_GAMES, 'Nintendo 64', '');
    expect(n64Only).toHaveLength(6);
    expect(n64Only.every((g) => g.core === 'n64')).toBe(true);

    const saturnOnly = filterRetroGames(RETRO_GAMES, 'Sega Saturn', '');
    expect(saturnOnly).toHaveLength(4);
    expect(saturnOnly.every((g) => g.core === 'segaSaturn')).toBe(true);

    const byTitle = filterRetroGames(RETRO_GAMES, 'all', 'metal slug');
    expect(byTitle.some((g) => g.core === 'fbneo')).toBe(true);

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
    expect(
      isEmulatorIframeMessage({
        type: 'retro-emulator:error',
        code: 'bios_not_found',
        message: 'BIOS не найден',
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
    expect(LIBRETRO_THUMBNAIL_REPOS.n64).toBe('Nintendo_-_Nintendo_64');
    expect(LIBRETRO_THUMBNAIL_REPOS.psx).toBe('Sony_-_PlayStation');
    expect(LIBRETRO_THUMBNAIL_REPOS.fbneo).toBe('SNK_-_Neo_Geo');
    expect(LIBRETRO_THUMBNAIL_REPOS.segaSaturn).toBe('Sega_-_Saturn');

    expect(
      getCoverUrl({
        title: 'The Legend of Zelda: Ocarina of Time (USA)',
        core: 'n64',
      })
    ).toBe(
      'https://raw.githubusercontent.com/libretro-thumbnails/Nintendo_-_Nintendo_64/master/Named_Boxarts/The%20Legend%20of%20Zelda_%20Ocarina%20of%20Time%20(USA).png'
    );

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

    // Neo Geo & Sega Saturn prioritize coverName for exact libretro boxarts
    const kof98Cover = getCoverUrl({
      title: "The King of Fighters '98",
      coverName: "The King of Fighters '98 - The Slugfest",
      core: 'fbneo',
    });
    expect(kof98Cover).toBe(
      "https://raw.githubusercontent.com/libretro-thumbnails/SNK_-_Neo_Geo/master/Named_Boxarts/The%20King%20of%20Fighters%20'98%20-%20The%20Slugfest.png"
    );

    const saturnCover = getCoverUrl({
      title: 'NiGHTS into Dreams...',
      coverName: 'NiGHTS into Dreams... (USA)',
      core: 'segaSaturn',
    });
    expect(saturnCover).toBe(
      'https://raw.githubusercontent.com/libretro-thumbnails/Sega_-_Saturn/master/Named_Boxarts/NiGHTS%20into%20Dreams...%20(USA).png'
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

  it('generates GBC+GB multi-repo URLs, No-Intro title variants, extended regional tags, and caches resolved covers', () => {
    expect(LIBRETRO_THUMBNAIL_REPO_LISTS.gb).toEqual([
      'Nintendo_-_Game_Boy_Color',
      'Nintendo_-_Game_Boy',
    ]);

    // GBC / GB dual-repo lookup
    for (const title of ['Donkey Kong Country', 'Metal Gear Solid']) {
      const gbCandidates = getCoverUrlCandidates({ title, core: 'gb' });
      expect(gbCandidates.some((u) => u.includes('/Nintendo_-_Game_Boy_Color/'))).toBe(true);
      expect(gbCandidates.some((u) => u.includes('/Nintendo_-_Game_Boy/'))).toBe(true);
    }

    // Colon -> ` - ` + `(USA, Australia)`
    const fireEmblem = getCoverUrlCandidates({
      title: 'Fire Emblem: The Sacred Stones',
      core: 'gba',
    });
    expect(
      fireEmblem.some((u) =>
        u.endsWith('Fire%20Emblem%20-%20The%20Sacred%20Stones%20(USA%2C%20Australia).png')
      )
    ).toBe(true);

    // Leading `The ` -> `, The` + `(World)`
    const lionKing = getCoverUrlCandidates({
      title: 'The Lion King',
      core: 'segaMD',
    });
    expect(lionKing.some((u) => u.endsWith('Lion%20King%2C%20The%20(World).png'))).toBe(true);

    // Leading `The ` before subtitle separator + `(USA, Europe)` across both GBC and GB repos
    const zelda = getCoverUrlCandidates({
      title: "The Legend of Zelda: Link's Awakening",
      core: 'gb',
    });
    expect(
      zelda.some(
        (u) =>
          u.includes('/Nintendo_-_Game_Boy/') &&
          u.endsWith("Legend%20of%20Zelda%2C%20The%20-%20Link's%20Awakening%20(USA%2C%20Europe).png")
      )
    ).toBe(true);

    // ` & ` -> ` - ` + colon -> ` - `
    const spiderMan = getCoverUrlCandidates({
      title: 'Spider-Man & Venom: Maximum Carnage',
      core: 'snes',
    });
    expect(
      spiderMan.some((u) =>
        u.endsWith('Spider-Man%20-%20Venom%20-%20Maximum%20Carnage%20(USA).png')
      )
    ).toBe(true);

    // `vs.` and ` / ` normalization
    expect(buildNoIntroTitleVariants('Alien vs. Predator: The Last of His Clan')).toContain(
      'Alien vs Predator - The Last of His Clan'
    );
    expect(buildNoIntroTitleVariants('Iron Man / X-O Manowar in Heavy Metal')).toContain(
      'Iron Man X-O Manowar in Heavy Metal'
    );

    // Shared cover URL cache
    resolvedCoverUrlCache.clear();
    const sampleGame = { title: 'The Lion King', core: 'segaMD' as const };
    expect(getCachedCoverUrl(sampleGame)).toBeUndefined();
    setCachedCoverUrl(sampleGame, 'https://example.test/lion-king.png');
    expect(getCachedCoverUrl(sampleGame)).toBe('https://example.test/lion-king.png');
    setCachedCoverUrl(sampleGame, null);
    expect(getCachedCoverUrl(sampleGame)).toBeNull();
    resolvedCoverUrlCache.clear();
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

      // 5. Verify Neo Geo & Sega Saturn records persist with /bios/ paths
      const createdNeoGeo = createRetroGame(
        db,
        adminId,
        {
          title: 'Metal Slug',
          platform: 'Neo Geo',
          core: 'fbneo',
          romPath: '/roms/neogeo/mslug.zip',
          biosPath: NEOGEO_BIOS_PATH,
          year: 1996,
        },
        tmpRomsRoot
      );
      expect(createdNeoGeo.core).toBe('fbneo');
      expect(createdNeoGeo.biosPath).toBe(NEOGEO_BIOS_PATH);

      const createdSaturn = createRetroGame(
        db,
        adminId,
        {
          title: 'Radiant Silvergun',
          platform: 'Sega Saturn',
          core: 'segaSaturn',
          romPath: '/roms/saturn/radiant-silvergun.chd',
          biosPath: SATURN_BIOS_PATH,
          year: 1998,
        },
        tmpRomsRoot
      );
      expect(createdSaturn.core).toBe('segaSaturn');
      expect(createdSaturn.biosPath).toBe(SATURN_BIOS_PATH);

      const createdN64 = createRetroGame(
        db,
        adminId,
        {
          title: 'Super Mario 64',
          platform: 'Nintendo 64',
          core: 'n64',
          romPath: '/roms/n64/super-mario-64.zip',
          year: 1996,
        },
        tmpRomsRoot
      );
      expect(createdN64.core).toBe('n64');
      expect(createdN64.biosPath).toBeUndefined();

      const catalog = listRetroGames(db, tmpRomsRoot);
      expect(catalog.some((g) => g.id === created.id)).toBe(true);
      expect(catalog.some((g) => g.core === 'n64' && g.title === 'Super Mario 64')).toBe(true);
      expect(catalog.some((g) => g.core === 'fbneo' && g.romSet === 'mslug')).toBe(true);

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

