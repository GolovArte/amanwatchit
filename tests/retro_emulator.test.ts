import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import zlib from 'zlib';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CPS_QSOUND_BIOS_PATH,
  EMULATOR_DATA_PATH,
  NEOGEO_BIOS_PATH,
  PLATFORM_META_BY_NAME,
  PS1_BIOS_PATH,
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
  DEFAULT_PLATFORM_CONTROLS,
  GAME_CONTROLS_BY_ID,
  PLATFORM_CONTROL_SPECS,
  formatKeyBindingLabel,
  readCurrentKeyboardBindings,
  resolveGameControls,
} from '../src/data/gameControls';
import {
  GamepadBindingCaptureSession,
  GamepadPauseDetector,
  L3_R3_COMBO,
  MISSING_EXTRA_BUTTON_HINT,
  buildGamepadBindingKey,
  detectGamepadDeviceKind,
  formatGamepadComboLabel,
  resolveGamepadPauseProfile,
  selectFreshestGamepadSnapshot,
  type GamepadLike,
  type GamepadPauseBinding,
} from '../src/features/retro/gamepadPause';
import {
  buildControllerDiagramModel,
  extractPressedControllerElements,
  parseGamepadBindingTokenToElement,
  resolvePauseDiagramCallout,
} from '../src/features/retro/gamepadDiagramMapping';
import { pickInitialControlsTab } from '../src/features/retro/RetroGameControlsCard';
import type { ConnectedGamepadInfo } from '../src/features/retro/useConnectedGamepads';
import {
  LIBRETRO_THUMBNAIL_REPOS,
  LIBRETRO_THUMBNAIL_REPO_LISTS,
  MAX_COVER_URL_CANDIDATES,
  NEGATIVE_COVER_CACHE_TTL_MS,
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
import {
  PLATFORM_PLAQUE_STYLE,
  mapCoreToPlaqueKey,
} from '../src/features/retro/shelf3d/platformPlaques';
import {
  getMediaVisualKey,
  hasSpineCover,
} from '../src/features/retro/shelf3d/textures';
import { pickTierBandByLocalY } from '../src/features/retro/shelf3d/RetroCartridgeShelf3D';
import express from 'express';
import { createApiApp } from '../server/app.ts';
import { createDatabase } from '../server/db/database.ts';
import { mountRetroStaticRoutes } from '../server/retroStaticRoutes.ts';
import { saveUserSaveState } from '../server/services/emulatorSaveStateService.ts';
import { cleanupOrphanMediaBlobs } from '../server/services/imageStorageMigrationService.ts';
import {
  buildSingleFileZipBuffer,
  cleanupOrphanUploadedRoms,
  cleanupStaleTempRomUploads,
  createRetroGame,
  deleteRetroGame,
  listRetroGames,
  saveUploadedRetroCover,
  saveUploadedRetroRomStream,
  updateRetroGame,
} from '../server/services/retroGamesService.ts';
import {
  RetroRoomsHub,
  type RoomClientConnection,
} from '../server/services/retroRoomsHub.ts';
import {
  ANALOG_STICK_MAX_VALUE,
  DEFAULT_STUN_SERVER,
  encodeAnalogStickAxis,
  getRtcIceServers,
  supportsAnalogSticks,
} from '../src/features/retro/webrtcConfig';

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
  it('maps all 10 supported platforms to exact EmulatorJS cores, BIOS constants, and extensions', () => {
    expect(PLATFORM_META_BY_NAME['NES'].core).toBe('nes');
    expect(PLATFORM_META_BY_NAME['SNES'].core).toBe('snes');
    expect(PLATFORM_META_BY_NAME['Sega Mega Drive'].core).toBe('segaMD');
    expect(PLATFORM_META_BY_NAME['Game Boy / Color'].core).toBe('gb');
    expect(PLATFORM_META_BY_NAME['GBA'].core).toBe('gba');
    expect(PLATFORM_META_BY_NAME['Nintendo 64'].core).toBe('n64');
    expect(PLATFORM_META_BY_NAME['PS1'].core).toBe('psx');
    expect(PLATFORM_META_BY_NAME['Neo Geo'].core).toBe('fbneo');
    expect(PLATFORM_META_BY_NAME['Capcom Arcade'].core).toBe('fbneo');
    expect(PLATFORM_META_BY_NAME['Sega Saturn'].core).toBe('segaSaturn');

    expect(PLATFORM_META_BY_NAME['Capcom Arcade'].id).toBe('cps');
    expect(PLATFORM_META_BY_NAME['Capcom Arcade'].name).toBe('Capcom Arcade');
    expect(PLATFORM_META_BY_NAME['Capcom Arcade'].shortName).toBe('CPS');
    expect(PLATFORM_META_BY_NAME['Capcom Arcade'].netplaySupported).toBe(true);
    expect(PLATFORM_META_BY_NAME['Capcom Arcade'].requiresBios).toBe(false);
    expect(PLATFORM_META_BY_NAME['Capcom Arcade'].biosPath).toBe(CPS_QSOUND_BIOS_PATH);

    expect(PS1_BIOS_PATH).toBe('/bios/scph5501.bin');
    expect(NEOGEO_BIOS_PATH).toBe('/bios/neogeo.zip');
    expect(CPS_QSOUND_BIOS_PATH).toBe('/bios/qsound.zip');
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

    const neoGeoGames = RETRO_GAMES.filter((g) => g.platform === 'Neo Geo');
    expect(neoGeoGames.map((g) => g.romSet)).toEqual(['mslug', 'kof98', 'samsho2', 'garou']);
    expect(neoGeoGames.every((g) => resolveGameBiosPath(g) === NEOGEO_BIOS_PATH)).toBe(true);
    expect(neoGeoGames.every((g) => g.maxPlayers === 2 && g.netplaySupported === true)).toBe(true);

    const cpsGames = RETRO_GAMES.filter((g) => g.platform === 'Capcom Arcade');
    expect(cpsGames).toHaveLength(6);
    expect(cpsGames.map((g) => g.romSet)).toEqual([
      'dino',
      'avsp',
      'ddsom',
      'mvsc',
      'sfiii3',
      'jojoba',
    ]);
    expect(cpsGames.every((g) => g.core === 'fbneo')).toBe(true);
    expect(cpsGames.every((g) => resolveGameBiosPath(g) === CPS_QSOUND_BIOS_PATH)).toBe(true);
    expect(cpsGames.every((g) => g.maxPlayers === 2 && g.netplaySupported === true)).toBe(true);

    const saturnGames = RETRO_GAMES.filter((g) => g.core === 'segaSaturn');
    expect(saturnGames).toHaveLength(4);
    expect(saturnGames.every((g) => resolveGameBiosPath(g) === SATURN_BIOS_PATH)).toBe(true);
  });

  it('builds isolated iframe player URLs with core, game, title, bios, optional parent, and session nonce (without legacy Netplay params)', () => {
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
    expect(parsed.searchParams.get('netplay')).toBeNull();
    expect(parsed.searchParams.get('netplayUrl')).toBeNull();

    const neoGeoCloneUrl = buildEmulatorPlayerUrl({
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
    });
    const parsedClone = new URL(neoGeoCloneUrl, 'http://localhost:3000');
    expect(parsedClone.searchParams.get('core')).toBe('fbneo');
    expect(parsedClone.searchParams.get('game')).toBe('/roms/neogeo/kof98h.zip');
    expect(parsedClone.searchParams.get('gameId')).toBe('9098');
    expect(parsedClone.searchParams.get('netplay')).toBeNull();
    expect(parsedClone.searchParams.get('netplayUrl')).toBeNull();
    expect(parsedClone.searchParams.get('bios')).toBe(NEOGEO_BIOS_PATH);
    expect(parsedClone.searchParams.get('parent')).toBe('/roms/neogeo/kof98.zip');
    expect(parsedClone.searchParams.get('romSet')).toBe('kof98h');

    const saturnGame = RETRO_GAMES.find((g) => g.core === 'segaSaturn')!;
    const saturnUrl = new URL(buildEmulatorPlayerUrl(saturnGame), 'http://localhost:3000');
    expect(saturnUrl.searchParams.get('core')).toBe('segaSaturn');
    expect(saturnUrl.searchParams.get('bios')).toBe(SATURN_BIOS_PATH);
    expect(saturnUrl.searchParams.get('netplay')).toBeNull();

    const n64Game = RETRO_GAMES.find((g) => g.core === 'n64')!;
    const n64Url = new URL(buildEmulatorPlayerUrl(n64Game), 'http://localhost:3000');
    expect(n64Url.searchParams.get('core')).toBe('n64');
    expect(n64Url.searchParams.get('game')).toBe(n64Game.romPath);
    expect(n64Url.searchParams.get('bios')).toBeNull();

    // Capcom Arcade (CPS) uses fbneo with optional QSound BIOS (/bios/qsound.zip)
    const cpsGame = RETRO_GAMES.find((g) => g.platform === 'Capcom Arcade')!;
    const cpsUrl = new URL(buildEmulatorPlayerUrl(cpsGame), 'http://localhost:3000');
    expect(cpsUrl.searchParams.get('core')).toBe('fbneo');
    expect(cpsUrl.searchParams.get('platform')).toBe('cps');
    expect(cpsUrl.searchParams.get('game')).toBe(cpsGame.romPath);
    expect(cpsUrl.searchParams.get('bios')).toBe(CPS_QSOUND_BIOS_PATH);
    expect(cpsUrl.searchParams.get('netplay')).toBeNull();
  });

  it('filters catalog games by platform and case-insensitive title search', () => {
    const ps1Only = filterRetroGames(RETRO_GAMES, 'PS1', '');
    expect(ps1Only.length).toBeGreaterThan(0);
    expect(ps1Only.every((g) => g.platform === 'PS1')).toBe(true);

    const n64Only = filterRetroGames(RETRO_GAMES, 'Nintendo 64', '');
    expect(n64Only).toHaveLength(6);
    expect(n64Only.every((g) => g.core === 'n64')).toBe(true);

    const cpsOnly = filterRetroGames(RETRO_GAMES, 'Capcom Arcade', '');
    expect(cpsOnly).toHaveLength(6);
    expect(cpsOnly.every((g) => g.core === 'fbneo' && g.platform === 'Capcom Arcade')).toBe(true);

    const saturnOnly = filterRetroGames(RETRO_GAMES, 'Sega Saturn', '');
    expect(saturnOnly).toHaveLength(4);
    expect(saturnOnly.every((g) => g.core === 'segaSaturn')).toBe(true);

    const byTitle = filterRetroGames(RETRO_GAMES, 'all', 'metal slug');
    expect(byTitle.some((g) => g.core === 'fbneo')).toBe(true);

    const empty = filterRetroGames(RETRO_GAMES, 'GBA', 'nonexistent-game-xyz');
    expect(empty).toHaveLength(0);
  });

  it('configures Capcom Arcade 3D shelf plaque, spine end-label, and FBNeo/MAME cover repositories', () => {
    expect(mapCoreToPlaqueKey('fbneo', 'Capcom Arcade')).toBe('cps');
    expect(mapCoreToPlaqueKey('fbneo', 'Neo Geo')).toBe('neogeo');
    expect(PLATFORM_PLAQUE_STYLE.cps).toEqual({
      title: 'CAPCOM ARCADE',
      subtitle: 'CPS-1 / 2 / 3',
      accentColor: '#facc15',
    });

    expect(getMediaVisualKey({ core: 'fbneo', platform: 'Capcom Arcade' })).toBe('cps');
    expect(getMediaVisualKey({ core: 'fbneo', platform: 'Neo Geo' })).toBe('fbneo');
    expect(hasSpineCover('cps')).toBe(true);

    const cpsCover = getCoverUrl({
      title: 'Cadillacs and Dinosaurs',
      coverName: 'Cadillacs and Dinosaurs (World 930201)',
      core: 'fbneo',
      platform: 'Capcom Arcade',
    });
    expect(cpsCover).toBe(
      'https://raw.githubusercontent.com/libretro-thumbnails/FBNeo_-_Arcade_Games/master/Named_Boxarts/Cadillacs%20and%20Dinosaurs%20(World%20930201).png'
    );

    const cpsCandidates = getCoverUrlCandidates({
      title: 'Alien vs. Predator',
      core: 'fbneo',
      platform: 'Capcom Arcade',
    });
    expect(cpsCandidates[0]).toContain('/FBNeo_-_Arcade_Games/');
    expect(cpsCandidates.some((u) => u.includes('/MAME/'))).toBe(true);
    expect(cpsCandidates.some((u) => u.includes('/SNK_-_Neo_Geo/'))).toBe(false);
  });

  it('validates postMessage payloads from the isolated emulator iframe', () => {
    expect(isEmulatorIframeMessage({ type: 'retro-emulator:status', status: 'ui-mounted' })).toBe(
      true
    );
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

  it('generates GB/GBC repo priority, bounded No-Intro candidates without raw-colon 404s, and TTL negative cover cache', () => {
    expect(LIBRETRO_THUMBNAIL_REPO_LISTS.gb).toEqual([
      'Nintendo_-_Game_Boy',
      'Nintendo_-_Game_Boy_Color',
    ]);

    const maxGbCandidates = MAX_COVER_URL_CANDIDATES * LIBRETRO_THUMBNAIL_REPO_LISTS.gb.length;

    // Standard GB titles prioritize Nintendo_-_Game_Boy first, while GBC titles prioritize Game_Boy_Color
    const classicGb = getCoverUrlCandidates({ title: 'Tetris', core: 'gb' });
    expect(classicGb[0]).toContain('/Nintendo_-_Game_Boy/');
    expect(classicGb.length).toBeLessThanOrEqual(maxGbCandidates);
    expect(classicGb.some((u) => u.includes('/Nintendo_-_Game_Boy_Color/'))).toBe(true);
    expect(classicGb.some((u) => u.endsWith('Tetris%20(USA)%20(SGB%20Enhanced).png'))).toBe(true);
    expect(classicGb.some((u) => u.endsWith('Tetris%20(USA)%20(GB%20Compatible).png'))).toBe(true);
    expect(classicGb.some((u) => u.endsWith('Tetris%20(Japan).png'))).toBe(true);
    expect(classicGb.some((u) => u.endsWith('/Tetris.png'))).toBe(true);

    const gbcDx = getCoverUrlCandidates({
      title: "The Legend of Zelda: Link's Awakening DX",
      core: 'gb',
    });
    expect(gbcDx[0]).toContain('/Nintendo_-_Game_Boy_Color/');
    expect(gbcDx.length).toBeLessThanOrEqual(maxGbCandidates);
    expect(
      gbcDx.some(
        (u) =>
          u.includes('/Nintendo_-_Game_Boy_Color/') &&
          u.endsWith("Legend%20of%20Zelda%2C%20The%20-%20Link's%20Awakening%20DX%20(USA%2C%20Europe)%20(GB%20Compatible).png")
      )
    ).toBe(true);
    expect(
      gbcDx.some((u) =>
        u.endsWith("Legend%20of%20Zelda%2C%20The%20-%20Link's%20Awakening%20DX%20(Japan).png")
      )
    ).toBe(true);
    expect(
      gbcDx.some((u) =>
        u.endsWith("/Legend%20of%20Zelda%2C%20The%20-%20Link's%20Awakening%20DX.png")
      )
    ).toBe(true);

    // GBC / GB dual-repo lookup with scaled multi-repo candidate cap
    for (const title of ['Donkey Kong Country', 'Metal Gear Solid']) {
      const gbCandidates = getCoverUrlCandidates({ title, core: 'gb' });
      expect(gbCandidates.length).toBeLessThanOrEqual(maxGbCandidates);
      expect(gbCandidates.some((u) => u.includes('/Nintendo_-_Game_Boy_Color/'))).toBe(true);
      expect(gbCandidates.some((u) => u.includes('/Nintendo_-_Game_Boy/'))).toBe(true);
      expect(gbCandidates.some((u) => u.endsWith('(Japan).png'))).toBe(true);
    }

    // Colon -> ` - ` + `(USA, Australia)`, and NO redundant raw-colon `_ ` 404 fallback
    const fireEmblem = getCoverUrlCandidates({
      title: 'Fire Emblem: The Sacred Stones',
      core: 'gba',
    });
    expect(fireEmblem.length).toBeLessThanOrEqual(MAX_COVER_URL_CANDIDATES);
    expect(
      fireEmblem.some((u) =>
        u.endsWith('Fire%20Emblem%20-%20The%20Sacred%20Stones%20(USA%2C%20Australia).png')
      )
    ).toBe(true);
    expect(fireEmblem.some((u) => u.includes('Fire%20Emblem_%20'))).toBe(false);

    // Leading `The ` -> `, The` + `(World)`
    const lionKing = getCoverUrlCandidates({
      title: 'The Lion King',
      core: 'segaMD',
    });
    expect(lionKing.some((u) => u.endsWith('Lion%20King%2C%20The%20(World).png'))).toBe(true);

    // Mid-title lowercase `the` -> `The` for case-sensitive libretro-thumbnails filenames
    expect(buildNoIntroTitleVariants('Sonic the Hedgehog')).toContain('Sonic The Hedgehog');
    const sonic = getCoverUrlCandidates({
      title: 'Sonic the Hedgehog',
      core: 'segaMD',
    });
    expect(sonic.some((u) => u.endsWith('Sonic%20The%20Hedgehog%20(USA).png'))).toBe(true);

    // Leading `The ` before subtitle separator + `(USA, Europe)` + `(SGB Enhanced)` + `(Japan)` in GB repo
    const zelda = getCoverUrlCandidates({
      title: "The Legend of Zelda: Link's Awakening",
      core: 'gb',
    });
    expect(zelda.length).toBeLessThanOrEqual(maxGbCandidates);
    expect(
      zelda.some(
        (u) =>
          u.includes('/Nintendo_-_Game_Boy/') &&
          u.endsWith("Legend%20of%20Zelda%2C%20The%20-%20Link's%20Awakening%20(USA%2C%20Europe).png")
      )
    ).toBe(true);
    expect(
      zelda.some(
        (u) =>
          u.includes('/Nintendo_-_Game_Boy/') &&
          u.endsWith("Legend%20of%20Zelda%2C%20The%20-%20Link's%20Awakening%20(USA)%20(SGB%20Enhanced).png")
      )
    ).toBe(true);
    expect(
      zelda.some(
        (u) =>
          u.includes('/Nintendo_-_Game_Boy/') &&
          u.endsWith("Legend%20of%20Zelda%2C%20The%20-%20Link's%20Awakening%20(Japan).png")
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

    // Shared cover URL cache with negative TTL expiration & transient failure bypass
    resolvedCoverUrlCache.clear();
    const sampleGame = { title: 'The Lion King', core: 'segaMD' as const };
    const t0 = 1_000_000;
    expect(getCachedCoverUrl(sampleGame, t0)).toBeUndefined();
    setCachedCoverUrl(sampleGame, 'https://example.test/lion-king.png', { now: t0 });
    expect(getCachedCoverUrl(sampleGame, t0 + NEGATIVE_COVER_CACHE_TTL_MS * 10)).toBe(
      'https://example.test/lion-king.png'
    );

    // Transient failure must NOT be stored as negative null cache
    resolvedCoverUrlCache.clear();
    setCachedCoverUrl(sampleGame, null, { isTransientFailure: true, now: t0 });
    expect(getCachedCoverUrl(sampleGame, t0)).toBeUndefined();

    // Confirmed 404 negative cache expires after NEGATIVE_COVER_CACHE_TTL_MS
    setCachedCoverUrl(sampleGame, null, { now: t0 });
    expect(getCachedCoverUrl(sampleGame, t0 + 1000)).toBeNull();
    expect(getCachedCoverUrl(sampleGame, t0 + NEGATIVE_COVER_CACHE_TTL_MS + 1)).toBeUndefined();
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

      const createdCps = createRetroGame(
        db,
        adminId,
        {
          title: 'Cadillacs and Dinosaurs',
          platform: 'Capcom Arcade',
          core: 'fbneo',
          romPath: '/roms/cps/dino.zip',
          biosPath: CPS_QSOUND_BIOS_PATH,
          maxPlayers: 2,
          netplaySupported: true,
          year: 1993,
        },
        tmpRomsRoot
      );
      expect(createdCps.platform).toBe('Capcom Arcade');
      expect(createdCps.core).toBe('fbneo');
      expect(createdCps.romSet).toBe('dino');
      expect(createdCps.biosPath).toBe(CPS_QSOUND_BIOS_PATH);
      expect(createdCps.netplaySupported).toBe(true);

      const catalog = listRetroGames(db, tmpRomsRoot);
      expect(catalog.some((g) => g.id === created.id)).toBe(true);
      expect(catalog.some((g) => g.core === 'n64' && g.title === 'Super Mario 64')).toBe(true);
      expect(catalog.some((g) => g.core === 'fbneo' && g.romSet === 'mslug')).toBe(true);
      expect(catalog.some((g) => g.platform === 'Capcom Arcade' && g.romSet === 'dino')).toBe(true);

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

describe('Retro security, static routing, streaming validation & orphan cleanup', () => {
  it('blocks URL-encoded and traversal bypasses to /roms, /emulator, /bios, /static/emulatorjs/data without admin auth', async () => {
    const tmpPublicDir = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-static-sec-'));
    tempDirsToCleanup.push(tmpPublicDir);

    fs.mkdirSync(path.join(tmpPublicDir, 'assets'), { recursive: true });
    fs.mkdirSync(path.join(tmpPublicDir, 'emulator'), { recursive: true });
    fs.mkdirSync(path.join(tmpPublicDir, 'roms'), { recursive: true });
    fs.mkdirSync(path.join(tmpPublicDir, 'static', 'emulatorjs', 'data'), { recursive: true });
    fs.writeFileSync(path.join(tmpPublicDir, 'assets', 'public.txt'), 'PUBLIC_OK');
    fs.writeFileSync(path.join(tmpPublicDir, 'emulator', 'player.html'), '<html>PLAYER</html>');
    fs.writeFileSync(path.join(tmpPublicDir, 'roms', 'secret.zip'), 'SECRET_ROM');
    fs.writeFileSync(
      path.join(tmpPublicDir, 'static', 'emulatorjs', 'data', 'loader.js'),
      'console.log("ejs");'
    );

    const db = createDatabase(':memory:');
    try {
      const app = createApiApp(db);
      mountRetroStaticRoutes(app, db, { publicDir: tmpPublicDir, enableCoopCoep: false });
      // Production only mounts /assets explicitly, never the entire publicDir at root `/`
      app.use('/assets', express.static(path.join(tmpPublicDir, 'assets'), { index: false }));

      // Public /assets works without auth
      const pubRes = await request(app).get('/assets/public.txt').expect(200);
      expect(pubRes.text).toBe('PUBLIC_OK');

      // Malformed %-encoding returns 400
      await request(app).get('/%ZZroms/secret.zip').expect(400);

      // Direct and URL-encoded bypass attempts without admin session must NEVER return 200
      for (const bypassUrl of [
        '/roms/secret.zip',
        '/%72oms/secret.zip',
        '/%2572oms/secret.zip',
        '/ROMS/secret.zip',
        '/emulator/player.html',
        '/%65mulator/player.html',
        '/%62ios/neogeo.zip',
        '/%73tatic/emulatorjs/data/loader.js',
        '/assets/../roms/secret.zip',
      ]) {
        const res = await request(app).get(bypassUrl);
        expect([401, 403, 404]).toContain(res.status);
        expect(res.text).not.toContain('SECRET_ROM');
        expect(res.text).not.toContain('PLAYER');
      }

      // Authenticated admin can access /emulator/player.html and /roms/secret.zip
      const adminAgent = request.agent(app);
      await adminAgent
        .post('/api/v1/auth/setup-admin')
        .send({ username: 'sec_admin', password: 'password123' })
        .expect(201);

      const playerRes = await adminAgent.get('/emulator/player.html').expect(200);
      expect(playerRes.text).toContain('PLAYER');
      expect(playerRes.headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(playerRes.headers['content-security-policy']).toContain("frame-ancestors 'self'");
      expect(playerRes.headers['content-security-policy']).toContain("object-src 'none'");
      expect(playerRes.headers['content-security-policy']).toContain("'unsafe-eval'");
      expect(playerRes.headers['content-security-policy']).toContain(
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: data: https://cdn.emulatorjs.org"
      );
      expect(playerRes.headers['content-security-policy']).toContain("child-src 'self' blob:");
      // Explicit enableCoopCoep: false suppresses COOP/COEP on /emulator/*
      expect(playerRes.headers['cross-origin-opener-policy']).toBeUndefined();
      expect(playerRes.headers['cross-origin-embedder-policy']).toBeUndefined();

      // Dynamic /bios mount: directory did not exist at mount time, now add neogeo.zip & optional qsound.zip at runtime
      await adminAgent.get('/bios/neogeo.zip').expect(404);
      await adminAgent.head('/bios/qsound.zip').expect(404);
      fs.mkdirSync(path.join(tmpPublicDir, 'bios'), { recursive: true });
      fs.writeFileSync(path.join(tmpPublicDir, 'bios', 'neogeo.zip'), 'BIOS_BYTES');
      fs.writeFileSync(path.join(tmpPublicDir, 'bios', 'qsound.zip'), 'QSOUND_BIOS');
      const biosRes = await adminAgent
        .get('/bios/neogeo.zip')
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer | string) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect((biosRes.body as Buffer).toString('utf8')).toBe('BIOS_BYTES');
      await adminAgent.head('/bios/qsound.zip').expect(200);
    } finally {
      db.close();
    }
  });

  it('enables COOP same-origin + COEP credentialless by default for SharedArrayBuffer and hardens /emulator/cdn-proxy redirects & streaming', async () => {
    const tmpPublicDir = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-coop-proxy-'));
    tempDirsToCleanup.push(tmpPublicDir);
    fs.mkdirSync(path.join(tmpPublicDir, 'emulator'), { recursive: true });
    fs.writeFileSync(path.join(tmpPublicDir, 'emulator', 'player.html'), '<html>COOP</html>');

    const db = createDatabase(':memory:');
    try {
      const mockFetch: typeof fetch = async (input) => {
        const url = String(input);
        if (url.endsWith('evil-redirect.js')) {
          return new Response(null, {
            status: 302,
            headers: { location: 'https://evil.example/payload.js' },
          });
        }
        if (url.endsWith('ok-redirect.js')) {
          return new Response(null, {
            status: 302,
            headers: { location: 'https://cdn.emulatorjs.org/stable/data/loader.js' },
          });
        }
        return new Response('console.log("ok");', {
          status: 200,
          headers: { 'content-type': 'application/javascript' },
        });
      };

      const app = createApiApp(db);
      mountRetroStaticRoutes(app, db, {
        publicDir: tmpPublicDir,
        fetchFn: mockFetch,
      });

      const adminAgent = request.agent(app);
      await adminAgent
        .post('/api/v1/auth/setup-admin')
        .send({ username: 'coop_admin', password: 'password123' })
        .expect(201);

      const playerRes = await adminAgent.get('/emulator/player.html').expect(200);
      expect(playerRes.headers['cross-origin-opener-policy']).toBe('same-origin');
      expect(playerRes.headers['cross-origin-embedder-policy']).toBe('credentialless');

      // Redirect outside cdn.emulatorjs.org is blocked with 502
      await adminAgent.get('/emulator/cdn-proxy/evil-redirect.js').expect(502);

      // Valid redirect within cdn.emulatorjs.org succeeds with private Cache-Control
      const okRes = await adminAgent.get('/emulator/cdn-proxy/ok-redirect.js').expect(200);
      expect(okRes.text).toContain('console.log("ok")');
      expect(okRes.headers['cache-control']).toBe('private, max-age=86400');
    } finally {
      db.close();
    }
  });

  it('validates ZIP structure (traversal/empty/zip-bomb), raw ROM headers, FBNeo rules, and upload concurrency', async () => {
    const tmpRomsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-val-test-'));
    tempDirsToCleanup.push(tmpRomsRoot);

    // 1. Raw .nes without NES\x1a header -> rejected
    await expect(
      saveUploadedRetroRomStream(Readable.from([Buffer.from('BAD_NES_HEADER_0123456789')]), {
        core: 'nes',
        originalFilename: 'bad.nes',
        romsRootDir: tmpRomsRoot,
      })
    ).rejects.toThrow(/iNES/i);

    // 2. Raw .z64 with invalid magic -> rejected; valid big-endian magic -> accepted & auto-zipped
    await expect(
      saveUploadedRetroRomStream(Readable.from([Buffer.alloc(64, 0x00)]), {
        core: 'n64',
        originalFilename: 'bad.z64',
        romsRootDir: tmpRomsRoot,
      })
    ).rejects.toThrow(/Nintendo 64/i);

    const validZ64 = Buffer.concat([Buffer.from([0x80, 0x37, 0x12, 0x40]), Buffer.alloc(64, 0x11)]);
    const uploadedN64 = await saveUploadedRetroRomStream(Readable.from([validZ64]), {
      core: 'n64',
      originalFilename: 'Mario64.z64',
      romsRootDir: tmpRomsRoot,
    });
    expect(uploadedN64.auto_zipped).toBe(true);
    expect(uploadedN64.rom_path).toMatch(/^\/roms\/uploads\/n64\/mario64-[a-f0-9]{8}\.zip$/);

    // 3. Tiny .gba (< 192 bytes) -> rejected
    await expect(
      saveUploadedRetroRomStream(Readable.from([Buffer.alloc(64, 0xaa)]), {
        core: 'gba',
        originalFilename: 'tiny.gba',
        romsRootDir: tmpRomsRoot,
      })
    ).rejects.toThrow(/GBA/i);

    // 4. ZIP with path traversal entry (`../evil.nes`) -> rejected
    // (buildSingleFileZipBuffer strips directories, so patch the raw entry name bytes in the ZIP)
    const traversalZip = Buffer.from(
      buildSingleFileZipBuffer('xxxevil.nes', Buffer.from('NES\x1aPAYLOAD_1234567890'))
    );
    const localIdx = traversalZip.indexOf('xxxevil.nes');
    const cdIdx = traversalZip.lastIndexOf('xxxevil.nes');
    expect(localIdx).toBeGreaterThan(0);
    expect(cdIdx).toBeGreaterThan(localIdx);
    traversalZip.write('../evil.nes', localIdx, 'utf8');
    traversalZip.write('../evil.nes', cdIdx, 'utf8');
    await expect(
      saveUploadedRetroRomStream(Readable.from([traversalZip]), {
        core: 'nes',
        originalFilename: 'evil.zip',
        romsRootDir: tmpRomsRoot,
      })
    ).rejects.toThrow(/небезопасный путь/i);

    // 5. ZIP bomb (declared uncompressed size > 256MB in Central Directory) -> rejected
    const bombZip = Buffer.from(
      buildSingleFileZipBuffer('bomb.nes', Buffer.from('NES\x1a' + 'A'.repeat(256)))
    );
    const cdOffset = bombZip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    expect(cdOffset).toBeGreaterThan(0);
    bombZip.writeUInt32LE(300 * 1024 * 1024, cdOffset + 24);
    await expect(
      saveUploadedRetroRomStream(Readable.from([bombZip]), {
        core: 'nes',
        originalFilename: 'bomb.zip',
        romsRootDir: tmpRomsRoot,
      })
    ).rejects.toThrow(/лимит/i);

    // 6. FBNeo (Neo Geo / Capcom Arcade): forbids neogeo.zip & qsound.zip (400) and forbids silent overwrite (409)
    const validNeoZip = buildSingleFileZipBuffer('201-p1.bin', Buffer.from('NEOGEO_ROM_DATA_12345678'));
    await expect(
      saveUploadedRetroRomStream(Readable.from([validNeoZip]), {
        core: 'fbneo',
        originalFilename: 'neogeo.zip',
        romsRootDir: tmpRomsRoot,
      })
    ).rejects.toThrow(/neogeo\.zip/i);
    await expect(
      saveUploadedRetroRomStream(Readable.from([validNeoZip]), {
        core: 'fbneo',
        originalFilename: 'qsound.zip',
        romsRootDir: tmpRomsRoot,
      })
    ).rejects.toThrow(/qsound\.zip/i);

    const firstNeo = await saveUploadedRetroRomStream(Readable.from([validNeoZip]), {
      core: 'fbneo',
      originalFilename: 'mslug.zip',
      romsRootDir: tmpRomsRoot,
    });
    expect(firstNeo.rom_path).toBe('/roms/uploads/neogeo/mslug.zip');

    await expect(
      saveUploadedRetroRomStream(Readable.from([validNeoZip]), {
        core: 'fbneo',
        originalFilename: 'mslug.zip',
        romsRootDir: tmpRomsRoot,
      })
    ).rejects.toThrow(/уже (занят|существует)/i);

    // 7. Concurrency cap of 2 parallel ROM uploads -> 3rd returns 429
    const slowStream = () => {
      let pushed = false;
      return new Readable({
        read() {
          if (!pushed) {
            pushed = true;
            setTimeout(() => {
              this.push(Buffer.from('NES\x1aCONCURRENT_ROM_PAYLOAD_0123456789'));
              this.push(null);
            }, 80);
          }
        },
      });
    };

    const p1 = saveUploadedRetroRomStream(slowStream(), {
      core: 'nes',
      originalFilename: 'c1.nes',
      romsRootDir: tmpRomsRoot,
    });
    const p2 = saveUploadedRetroRomStream(slowStream(), {
      core: 'nes',
      originalFilename: 'c2.nes',
      romsRootDir: tmpRomsRoot,
    });
    await expect(
      saveUploadedRetroRomStream(Readable.from([Buffer.from('NES\x1aTHIRD_0123456789')]), {
        core: 'nes',
        originalFilename: 'c3.nes',
        romsRootDir: tmpRomsRoot,
      })
    ).rejects.toMatchObject({ statusCode: 429 });
    await Promise.all([p1, p2]);
  });

  it('rejects application/json Content-Type on ROM upload immediately and cleans up orphan covers, save states, and ROMs', async () => {
    const tmpRomsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-cleanup-roms-'));
    const tmpStatesRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-cleanup-states-'));
    tempDirsToCleanup.push(tmpRomsRoot, tmpStatesRoot);

    const db = createDatabase(':memory:');
    const app = createApiApp(db, { saveStatesRootDir: tmpStatesRoot });

    try {
      const adminAgent = request.agent(app);
      const adminRes = await adminAgent
        .post('/api/v1/auth/setup-admin')
        .send({ username: 'cleanup_admin', password: 'password123' })
        .expect(201);
      const adminId = adminRes.body.id as number;

      // Sending JSON Content-Type to binary ROM upload immediately returns 400 (does not hang)
      await adminAgent
        .post('/api/v1/admin/retro/roms/upload')
        .set('X-Requested-With', 'WatchlistWheel')
        .set('X-Rom-Core', 'nes')
        .set('X-Rom-Filename', 'test.nes')
        .set('Content-Type', 'application/json')
        .send({ hello: 'world' })
        .expect(400);

      // Create two uploaded covers (valid 1x1 PNG)
      const tinyPng = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64'
      );
      const cover1 = await saveUploadedRetroCover(db, adminId, tinyPng);
      const cover2 = await saveUploadedRetroCover(db, adminId, tinyPng);
      const orphanCover = await saveUploadedRetroCover(db, adminId, tinyPng);

      // Create game with extended fields (maxPlayers, netplaySupported, coverName, gameParentUrl)
      const created = createRetroGame(
        db,
        adminId,
        {
          title: 'Metal Slug X',
          platform: 'Neo Geo',
          core: 'fbneo',
          romPath: '/roms/uploads/neogeo/mslugx.zip',
          cover: cover1.cover_url,
          maxPlayers: 2,
          netplaySupported: true,
          coverName: 'Metal Slug X',
          gameParentUrl: '/roms/uploads/neogeo/mslug.zip',
        },
        tmpRomsRoot
      );
      expect(created.maxPlayers).toBe(2);
      expect(created.netplaySupported).toBe(true);
      expect(created.coverName).toBe('Metal Slug X');
      expect(created.gameParentUrl).toBe('/roms/uploads/neogeo/mslug.zip');
      expect(created.romSet).toBe('mslugx');

      // Netplay rejected for 3D core
      expect(() =>
        createRetroGame(
          db,
          adminId,
          {
            title: 'Mario 64 Netplay',
            platform: 'Nintendo 64',
            core: 'n64',
            romPath: '/roms/n64/sm64.zip',
            netplaySupported: true,
          },
          tmpRomsRoot
        )
      ).toThrow(/Netplay/i);

      // Update cover from cover1 to cover2 -> cover1 is deleted from retro_cover_images
      updateRetroGame(db, created.id, { cover: cover2.cover_url }, tmpRomsRoot);
      expect(
        db.prepare('SELECT 1 FROM retro_cover_images WHERE id = ?').get(cover1.id)
      ).toBeUndefined();
      expect(
        db.prepare('SELECT 1 FROM retro_cover_images WHERE id = ?').get(cover2.id)
      ).toBeTruthy();

      // Age orphanCover beyond 24h and verify cleanupOrphanMediaBlobs deletes it
      db.prepare(`UPDATE retro_cover_images SET created_at = datetime('now', '-48 hours') WHERE id = ?`).run(
        orphanCover.id
      );
      const mediaCleanup = cleanupOrphanMediaBlobs(db, { gracePeriodHours: 24 });
      expect(mediaCleanup.retro_covers_deleted).toBe(1);
      expect(
        db.prepare('SELECT 1 FROM retro_cover_images WHERE id = ?').get(orphanCover.id)
      ).toBeUndefined();

      // Attach a cloud save state to this game, then delete the game -> save state + cover2 are deleted
      await saveUserSaveState(db, {
        userId: adminId,
        gameId: created.id,
        slot: 1,
        gameTitle: created.title,
        platform: created.platform,
        rawBuffer: Buffer.from('GAME_STATE_BYTES'),
        saveStatesRootDir: tmpStatesRoot,
      });
      const delResult = deleteRetroGame(db, created.id, tmpRomsRoot, tmpStatesRoot);
      expect(delResult.deleted_save_states).toBe(1);
      expect(
        db.prepare('SELECT 1 FROM emulator_save_states WHERE game_id = ?').get(created.id)
      ).toBeUndefined();
      expect(
        db.prepare('SELECT 1 FROM retro_cover_images WHERE id = ?').get(cover2.id)
      ).toBeUndefined();

      // Stale .part temp upload cleanup + orphan ROM cleanup
      const tmpDir = path.join(tmpRomsRoot, 'uploads', '.tmp');
      const nesDir = path.join(tmpRomsRoot, 'uploads', 'nes');
      fs.mkdirSync(tmpDir, { recursive: true });
      fs.mkdirSync(nesDir, { recursive: true });
      const oldPart = path.join(tmpDir, 'stale.part');
      const oldOrphanRom = path.join(nesDir, 'unused-old.zip');
      fs.writeFileSync(oldPart, 'PARTIAL');
      fs.writeFileSync(oldOrphanRom, 'ORPHAN_ROM');
      const oldTime = new Date(Date.now() - 48 * 60 * 60 * 1000);
      fs.utimesSync(oldPart, oldTime, oldTime);
      fs.utimesSync(oldOrphanRom, oldTime, oldTime);

      const stalePartRes = cleanupStaleTempRomUploads(tmpRomsRoot, 60 * 60 * 1000);
      expect(stalePartRes.deleted).toBe(1);
      expect(fs.existsSync(oldPart)).toBe(false);

      const orphanRomRes = cleanupOrphanUploadedRoms(db, {
        romsRootDir: tmpRomsRoot,
        gracePeriodHours: 24,
      });
      expect(orphanRomRes.deleted_files).toBe(1);
      expect(fs.existsSync(oldOrphanRom)).toBe(false);
    } finally {
      db.close();
    }
  });

  it('preserves exact unhashed .zip filenames for CPS and Neo Geo arcade ROMs and normalizes legacy hashed uploads', async () => {
    const tmpRomsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-arcade-names-'));
    tempDirsToCleanup.push(tmpRomsRoot);

    const db = createDatabase(':memory:');
    const app = createApiApp(db);
    try {
      const adminAgent = request.agent(app);
      const adminRes = await adminAgent
        .post('/api/v1/auth/setup-admin')
        .send({ username: 'arcade_admin', password: 'password123' })
        .expect(201);
      const adminId = adminRes.body.id as number;

      const sampleArcadeZip = buildSingleFileZipBuffer(
        'rom_prog.bin',
        Buffer.from('FBNEO_ARCADE_ROMSET_DATA_0123456789')
      );

      // 1. Capcom Arcade (cps) preserves exact .zip filename without hash suffix in /roms/uploads/cps/
      const cpsJojo = await saveUploadedRetroRomStream(Readable.from([sampleArcadeZip]), {
        core: 'fbneo',
        platform: 'cps',
        originalFilename: 'jojoban.zip',
        romsRootDir: tmpRomsRoot,
        db,
      });
      expect(cpsJojo.rom_path).toBe('/roms/uploads/cps/jojoban.zip');
      expect(fs.existsSync(path.join(tmpRomsRoot, 'uploads', 'cps', 'jojoban.zip'))).toBe(true);

      const cpsAvsp = await saveUploadedRetroRomStream(Readable.from([sampleArcadeZip]), {
        core: 'fbneo',
        platform: 'Capcom Arcade',
        originalFilename: 'AVSP.ZIP',
        romsRootDir: tmpRomsRoot,
        db,
      });
      expect(cpsAvsp.rom_path).toBe('/roms/uploads/cps/avsp.zip');
      expect(fs.existsSync(path.join(tmpRomsRoot, 'uploads', 'cps', 'avsp.zip'))).toBe(true);

      // 2. Neo Geo (neogeo) preserves exact .zip filename without hash suffix in /roms/uploads/neogeo/
      const neoMslug = await saveUploadedRetroRomStream(Readable.from([sampleArcadeZip]), {
        core: 'fbneo',
        platform: 'neogeo',
        originalFilename: 'mslug.zip',
        romsRootDir: tmpRomsRoot,
        db,
      });
      expect(neoMslug.rom_path).toBe('/roms/uploads/neogeo/mslug.zip');
      expect(fs.existsSync(path.join(tmpRomsRoot, 'uploads', 'neogeo', 'mslug.zip'))).toBe(true);

      // 3. If a .zip was uploaded under another core (with an 8-hex hash suffix) before switching platform
      //    to Capcom Arcade, createRetroGame strips the hash suffix and moves it to /roms/uploads/cps/<romset>.zip
      const misfiledUpload = await saveUploadedRetroRomStream(Readable.from([sampleArcadeZip]), {
        core: 'nes',
        originalFilename: 'sfiii3nr1.zip',
        romsRootDir: tmpRomsRoot,
        db,
      });
      expect(misfiledUpload.rom_path).toMatch(/^\/roms\/uploads\/nes\/sfiii3nr1-[a-f0-9]{8}\.zip$/);

      const createdCps = createRetroGame(
        db,
        adminId,
        {
          title: 'Street Fighter III: 3rd Strike',
          platform: 'Capcom Arcade',
          core: 'fbneo',
          romPath: misfiledUpload.rom_path,
        },
        tmpRomsRoot
      );
      expect(createdCps.romPath).toBe('/roms/uploads/cps/sfiii3nr1.zip');
      expect(createdCps.romSet).toBe('sfiii3nr1');
      expect(fs.existsSync(path.join(tmpRomsRoot, 'uploads', 'cps', 'sfiii3nr1.zip'))).toBe(true);

      // 4. player.html passes exact FBNeo ROM-set name without hash suffix to window.EJS_gameName
      //    and enables crt-easymode.glslp shader by default for all consoles except Game Boy & GBA
      const playerHtml = fs.readFileSync(
        path.resolve(process.cwd(), 'public', 'emulator', 'player.html'),
        'utf8'
      );
      expect(playerHtml).toContain(
        "window.EJS_gameName = core === 'fbneo' && fbneoRomSetName ? fbneoRomSetName : gameTitle;"
      );
      expect(playerHtml).toContain('resolveFbneoRomSetName');
      expect(playerHtml).toContain("if (core !== 'gb' && core !== 'gba') {");
      expect(playerHtml).toContain("shader: 'crt-easymode.glslp',");
      expect(playerHtml).toContain('var fbneoBiosBinary = null;');
      expect(playerHtml).toContain("window.EJS_externalFiles['/' + fbneoBiosBinary.fileName] = fbneoBiosBinary.bytes;");
      expect(playerHtml).toContain("'/home/web_user/retroarch/userdata/system/' + fbneoBiosBinary.fileName");
    } finally {
      db.close();
    }
  });
});

describe('P2P WebRTC Rooms hub, /api/rooms auth, ICE config & player.html host bridge', () => {
  const createMockClient = (id: string, userId: number, username: string) => {
    const messages: Record<string, unknown>[] = [];
    const client: RoomClientConnection = {
      id,
      userId,
      username,
      sendJson(payload) {
        messages.push(payload as Record<string, unknown>);
      },
    };
    return { client, messages };
  };

  it('enforces exact slots.length === maxPlayers, routes WebRTC signaling strictly, and deletes room on host disconnect', () => {
    const hub = new RetroRoomsHub({ hostDisconnectGraceMs: 0 });
    const host = createMockClient('c-host', 1, 'host_admin');
    const guest1 = createMockClient('c-g1', 2, 'player_two');
    const guest2 = createMockClient('c-g2', 3, 'player_three');

    hub.registerClient(host.client);
    hub.registerClient(guest1.client);
    hub.registerClient(guest2.client);

    // Reject single-player room creation
    const invalidRoom = hub.createRoom(host.client, {
      gameId: 'solo-game',
      gameTitle: 'Solo Adventure',
      platform: 'NES',
      maxPlayers: 1,
    });
    expect(invalidRoom).toBeNull();

    // Create a 2-player room -> strictly 2 slots (indices 0 and 1 ONLY)
    const room = hub.createRoom(host.client, {
      gameId: 'cps-avsp',
      gameTitle: 'Alien vs. Predator',
      platform: 'Capcom Arcade',
      maxPlayers: 2,
    });
    expect(room).not.toBeNull();
    expect(room!.maxPlayers).toBe(2);
    expect(room!.slots).toHaveLength(2);
    expect(room!.slots[0]).toMatchObject({
      slotIndex: 0,
      role: 'host',
      occupied: true,
      username: 'host_admin',
    });
    expect(room!.slots[1]).toMatchObject({
      slotIndex: 1,
      role: 'guest',
      occupied: false,
      username: null,
    });

    // Guest 1 joins -> occupies slot 1
    const joined1 = hub.joinRoom(guest1.client, room!.roomId);
    expect(joined1).not.toBeNull();
    expect(joined1!.slotIndex).toBe(1);
    expect(joined1!.room.occupiedCount).toBe(2);
    expect(joined1!.room.slots).toHaveLength(2);

    // Guest 2 tries to join full 2-player room -> rejected with room_full
    const joined2 = hub.joinRoom(guest2.client, room!.roomId);
    expect(joined2).toBeNull();
    expect(guest2.messages.at(-1)).toMatchObject({
      type: 'room-error',
      code: 'room_full',
    });

    // Host sends offer to slot 1 -> routed to guest1
    hub.handleMessage(host.client, {
      type: 'offer',
      roomId: room!.roomId,
      slotIndex: 1,
      sdp: { type: 'offer', sdp: 'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF' },
    });
    expect(guest1.messages.at(-1)).toMatchObject({
      type: 'offer',
      roomId: room!.roomId,
      slotIndex: 1,
    });

    // Non-host guest2 cannot spoof offer
    const g1CountBefore = guest1.messages.length;
    hub.handleMessage(guest2.client, {
      type: 'offer',
      roomId: room!.roomId,
      slotIndex: 1,
      sdp: { type: 'offer', sdp: 'spoofed' },
    });
    expect(guest1.messages.length).toBe(g1CountBefore);

    // Guest 1 sends answer -> routed to host with verified slotIndex 1
    hub.handleMessage(guest1.client, {
      type: 'answer',
      roomId: room!.roomId,
      sdp: { type: 'answer', sdp: 'v=0\r\na=setup:active' },
    });
    expect(host.messages.at(-1)).toMatchObject({
      type: 'answer',
      roomId: room!.roomId,
      slotIndex: 1,
    });

    // Guest 1 sends guest-ready -> routed to host with verified slotIndex 1
    hub.handleMessage(guest1.client, {
      type: 'guest-ready',
      roomId: room!.roomId,
    });
    expect(host.messages.at(-1)).toMatchObject({
      type: 'guest-ready',
      roomId: room!.roomId,
      slotIndex: 1,
      guestName: 'player_two',
    });

    // Non-guest (guest2) cannot spoof guest-ready
    const hostCountBefore = host.messages.length;
    hub.handleMessage(guest2.client, {
      type: 'guest-ready',
      roomId: room!.roomId,
    });
    expect(host.messages.length).toBe(hostCountBefore);

    // Host disconnects -> room deleted (when grace is 0ms), guest1 notified room-closed, rooms-updated broadcast empty
    hub.unregisterClient(host.client.id);
    expect(hub.listRooms()).toHaveLength(0);
    expect(guest1.messages.some((m) => m.type === 'room-closed' && m.roomId === room!.roomId)).toBe(
      true
    );
    expect(guest2.messages.at(-1)).toEqual({ type: 'rooms-updated', rooms: [] });
  });

  it('protects GET /api/rooms with retro access auth and returns live rooms', async () => {
    const db = createDatabase(':memory:');
    const hub = new RetroRoomsHub();
    const app = createApiApp(db, { retroRoomsHub: hub });

    try {
      const adminAgent = request.agent(app);
      await adminAgent
        .post('/api/v1/auth/setup-admin')
        .send({ username: 'rooms_admin', password: 'password123' })
        .expect(201);

      const userAgent = request.agent(app);
      await userAgent
        .post('/api/v1/auth/register')
        .send({ username: 'rooms_member', password: 'password123', accepted_terms: true })
        .expect(201);

      // Unauthenticated -> 401
      await request(app).get('/api/rooms').expect(401);
      // Regular user without retro access -> 403
      await userAgent.get('/api/rooms').expect(403);

      // Host creates a 3-player room in memory
      const host = createMockClient('api-host', 1, 'rooms_admin');
      hub.registerClient(host.client);
      hub.createRoom(host.client, {
        gameId: 'nes-battle-city',
        gameTitle: 'Battle City',
        platform: 'NES',
        maxPlayers: 2,
      });

      const res = await adminAgent.get('/api/rooms').expect(200);
      expect(Array.isArray(res.body.rooms)).toBe(true);
      expect(res.body.rooms).toHaveLength(1);
      expect(res.body.rooms[0]).toMatchObject({
        gameId: 'nes-battle-city',
        gameTitle: 'Battle City',
        platform: 'NES',
        hostName: 'rooms_admin',
        maxPlayers: 2,
        occupiedCount: 1,
      });
      expect(res.body.rooms[0].slots).toHaveLength(2);
    } finally {
      hub.closeAll();
      db.close();
    }
  });

  it('builds WebRTC ICE config with default STUN and optional TURN env vars, and configures player.html host P2P capture', () => {
    const defaultIce = getRtcIceServers({});
    expect(defaultIce).toEqual([{ urls: DEFAULT_STUN_SERVER }]);

    const turnIce = getRtcIceServers({
      VITE_TURN_URL: 'turn:turn.example.com:3478',
      VITE_TURN_USER: 'club',
      VITE_TURN_PASS: 'secret',
    });
    expect(turnIce).toEqual([
      { urls: DEFAULT_STUN_SERVER },
      { urls: 'turn:turn.example.com:3478', username: 'club', credential: 'secret' },
    ]);

    const multiTurnIce = getRtcIceServers({
      VITE_TURN_URL: 'turn:turn1.example.com:3478?transport=udp, turns:turn2.example.com:5349?transport=tcp',
      VITE_TURN_USER: 'club',
      VITE_TURN_PASS: 'secret',
    });
    expect(multiTurnIce).toEqual([
      { urls: DEFAULT_STUN_SERVER },
      {
        urls: [
          'turn:turn1.example.com:3478?transport=udp',
          'turns:turn2.example.com:5349?transport=tcp',
        ],
        username: 'club',
        credential: 'secret',
      },
    ]);

    const playerHtml = fs.readFileSync(
      path.resolve(process.cwd(), 'public', 'emulator', 'player.html'),
      'utf8'
    );
    expect(playerHtml).not.toContain('window.EJS_netplayServer');
    expect(playerHtml).toContain('netplay: false');
    expect(playerHtml).toContain('canvas.captureStream(60)');
    expect(playerHtml).toContain('createMediaStreamDestination');
    expect(playerHtml).toContain('ordered: true');
    expect(playerHtml).not.toContain('maxRetransmits: 0');
    expect(playerHtml).toContain('needsAudioRenegotiate');
    expect(playerHtml).toContain('P2P_GUEST_READY');
    expect(playerHtml).toContain(":not([style*='display: none'])");
    expect(playerHtml).toContain("[data-btn='netplay']");
    expect(playerHtml).toContain('gm.simulateInput(slotIndex, button, clamped)');
    expect(playerHtml).toContain('EJS_CONTROLS_UPDATED');
  });

  it('keeps room alive during host disconnect grace period, rebinds reconnecting host, and closes immediately on explicit leave-room', () => {
    vi.useFakeTimers();
    const hub = new RetroRoomsHub({ hostDisconnectGraceMs: 9_000 });
    try {
      const host = createMockClient('host-1', 10, 'host_grace');
      const guest = createMockClient('guest-1', 20, 'guest_grace');
      hub.registerClient(host.client);
      hub.registerClient(guest.client);

      const room = hub.createRoom(host.client, {
        gameId: 'snes-contra',
        gameTitle: 'Contra III',
        platform: 'SNES',
        maxPlayers: 2,
      });
      expect(room).not.toBeNull();
      hub.joinRoom(guest.client, room!.roomId);

      // Temporary disconnect keeps room alive inside 9s window
      hub.unregisterClient(host.client.id);
      expect(hub.listRooms()).toHaveLength(1);

      vi.advanceTimersByTime(4_000);
      expect(hub.listRooms()).toHaveLength(1);

      // Reconnecting host with same userId cleanly rebinds
      const hostReconnected = createMockClient('host-2', 10, 'host_grace');
      hub.registerClient(hostReconnected.client);
      vi.advanceTimersByTime(10_000);
      expect(hub.listRooms()).toHaveLength(1);

      // Guest ready now reaches the rebound host socket
      hub.handleMessage(guest.client, { type: 'guest-ready', roomId: room!.roomId });
      expect(hostReconnected.messages.at(-1)).toMatchObject({
        type: 'guest-ready',
        roomId: room!.roomId,
        slotIndex: 1,
      });

      // Explicit leave-room closes immediately (no grace period)
      hub.handleMessage(hostReconnected.client, { type: 'leave-room', roomId: room!.roomId });
      expect(hub.listRooms()).toHaveLength(0);
      expect(guest.messages.some((m) => m.type === 'room-closed' && m.roomId === room!.roomId)).toBe(
        true
      );

      // Disconnect without reconnecting expires after grace period
      const room2 = hub.createRoom(hostReconnected.client, {
        gameId: 'snes-contra',
        gameTitle: 'Contra III',
        platform: 'SNES',
        maxPlayers: 2,
      });
      expect(room2).not.toBeNull();
      hub.unregisterClient(hostReconnected.client.id);
      expect(hub.listRooms()).toHaveLength(1);
      vi.advanceTimersByTime(9_001);
      expect(hub.listRooms()).toHaveLength(0);
    } finally {
      hub.closeAll();
      vi.useRealTimers();
    }
  });

  it('validates create-room against retro_games DB using authoritative title/platform/maxPlayers and enforces per-socket rate limiting', () => {
    const db = createDatabase(':memory:');
    try {
      db.prepare(
        `INSERT INTO retro_games (id, title, platform, core, rom_path, max_players, netplay_supported)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run('db-coop-6', 'Authoritative Co-op', 'SNES', 'snes', '/roms/snes/coop.zip', 6, 1);
      db.prepare(
        `INSERT INTO retro_games (id, title, platform, core, rom_path, max_players, netplay_supported)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run('db-solo-1', 'Solo Only DB', 'NES', 'nes', '/roms/nes/solo.zip', 1, 0);

      const hub = new RetroRoomsHub({
        db,
        includeBuiltinsInDbResolver: false,
        rateLimitWindowMs: 10_000,
        rateLimitMaxMessages: 3,
        rateLimitMaxIceMessages: 5,
      });
      const host = createMockClient('db-host', 1, 'db_admin');
      hub.registerClient(host.client);

      // Missing game rejected
      const missing = hub.createRoom(host.client, {
        gameId: 'non-existent-game',
        gameTitle: 'Spoofed Title',
        platform: 'NES',
        maxPlayers: 2,
      });
      expect(missing).toBeNull();
      expect(host.messages.at(-1)).toMatchObject({
        type: 'room-error',
        code: 'game_not_found',
      });

      // Solo game rejected even if client sends maxPlayers: 4
      const solo = hub.createRoom(host.client, {
        gameId: 'db-solo-1',
        gameTitle: 'Spoofed Coop',
        platform: 'SNES',
        maxPlayers: 4,
      });
      expect(solo).toBeNull();
      expect(host.messages.at(-1)).toMatchObject({
        type: 'room-error',
        code: 'invalid_max_players',
      });

      // Valid game uses DB metadata and clamps maxPlayers into 2..4
      const created = hub.createRoom(host.client, {
        gameId: 'db-coop-6',
        gameTitle: 'Client Spoofed Title',
        platform: 'Game Boy / Color',
        maxPlayers: 2,
      });
      expect(created).not.toBeNull();
      expect(created!.gameTitle).toBe('Authoritative Co-op');
      expect(created!.platform).toBe('SNES');
      expect(created!.maxPlayers).toBe(4);
      expect(created!.slots).toHaveLength(4);

      // Per-socket rate limit: 3 general messages allowed, 4th rejected with rate_limited
      hub.handleMessage(host.client, { type: 'leave-room', roomId: 'missing' });
      hub.handleMessage(host.client, { type: 'leave-room', roomId: 'missing' });
      hub.handleMessage(host.client, { type: 'leave-room', roomId: 'missing' });
      hub.handleMessage(host.client, { type: 'leave-room', roomId: 'missing' });
      expect(host.messages.at(-1)).toMatchObject({
        type: 'room-error',
        code: 'rate_limited',
      });

      // ICE candidates have a separate softer budget
      expect(hub.checkRateLimit(host.client.id, 'ice-candidate')).toBe(true);
      expect(hub.checkRateLimit(host.client.id, 'ice-candidate')).toBe(true);
      expect(hub.checkRateLimit(host.client.id, 'ice-candidate')).toBe(true);
      expect(hub.checkRateLimit(host.client.id, 'ice-candidate')).toBe(true);
      expect(hub.checkRateLimit(host.client.id, 'ice-candidate')).toBe(true);
      expect(hub.checkRateLimit(host.client.id, 'ice-candidate')).toBe(false);

      hub.closeAll();
    } finally {
      db.close();
    }
  });

  it('encodes analog stick axes with deadzone for 3D cores only', () => {
    expect(supportsAnalogSticks('n64')).toBe(true);
    expect(supportsAnalogSticks('psx')).toBe(true);
    expect(supportsAnalogSticks('segaSaturn')).toBe(true);
    expect(supportsAnalogSticks('nes')).toBe(false);
    expect(supportsAnalogSticks('snes')).toBe(false);

    expect(encodeAnalogStickAxis(0)).toEqual({ negative: 0, positive: 0 });
    expect(encodeAnalogStickAxis(0.1)).toEqual({ negative: 0, positive: 0 });
    expect(encodeAnalogStickAxis(-0.14)).toEqual({ negative: 0, positive: 0 });
    expect(encodeAnalogStickAxis(1)).toEqual({ negative: 0, positive: ANALOG_STICK_MAX_VALUE });
    expect(encodeAnalogStickAxis(-1)).toEqual({ negative: ANALOG_STICK_MAX_VALUE, positive: 0 });
    const mid = encodeAnalogStickAxis(0.575);
    expect(mid.negative).toBe(0);
    expect(mid.positive).toBeGreaterThan(15000);
    expect(mid.positive).toBeLessThan(18000);
  });
});

describe('Per-game Controls catalog, keybinding sync & DB persistence', () => {
  it('provides platform defaults for all 10 consoles with only console-relevant buttons', () => {
    const keys = Object.keys(DEFAULT_PLATFORM_CONTROLS);
    expect(keys.sort()).toEqual([
      'cps',
      'gb',
      'gba',
      'megadrive',
      'n64',
      'neogeo',
      'nes',
      'psx',
      'saturn',
      'snes',
    ]);

    const unknownNes = resolveGameControls({
      id: 'nes-unknown-game',
      platform: 'NES',
      core: 'nes',
      romPath: '/roms/nes/unknown.zip',
    });
    expect(unknownNes.platformKey).toBe('nes');
    expect(unknownNes.hasCustomDescriptions).toBe(false);
    expect(unknownNes.actions.map((a) => a.button)).toEqual(['B', 'A', 'SELECT', 'START']);

    const unknownGba = resolveGameControls({
      id: 'gba-unknown-game',
      platform: 'GBA',
      core: 'gba',
      romPath: '/roms/gba/unknown.zip',
    });
    expect(unknownGba.actions.map((a) => a.button)).toEqual([
      'B',
      'A',
      'L',
      'R',
      'SELECT',
      'START',
    ]);

    expect(PLATFORM_CONTROL_SPECS.neogeo.defaults.SELECT).toMatch(/Монета|Coin/i);
    expect(PLATFORM_CONTROL_SPECS.cps.defaults.SELECT).toMatch(/Монета|Coin/i);
  });

  it('resolves curated per-game controls for catalog games and prioritizes custom game.controls overrides', () => {
    const metalSlug = RETRO_GAMES.find((g) => g.id === 'neogeo-mslug');
    expect(metalSlug).toBeDefined();
    const resolvedMslug = resolveGameControls(metalSlug!);
    expect(resolvedMslug.hasCustomDescriptions).toBe(true);
    expect(resolvedMslug.actions.find((a) => a.button === 'B')?.action).toMatch(/Выстрел/i);
    expect(resolvedMslug.actions.find((a) => a.button === 'A')?.action).toMatch(/Прыжок/i);
    expect(resolvedMslug.actions.find((a) => a.button === 'Y')?.action).toMatch(/гранат/i);
    expect(resolvedMslug.actions.find((a) => a.button === 'SELECT')?.action).toMatch(/Монета|Coin/i);

    for (const game of RETRO_GAMES) {
      expect(GAME_CONTROLS_BY_ID[game.id]).toBeDefined();
      const res = resolveGameControls(game);
      expect(res.actions.length).toBeGreaterThanOrEqual(3);
    }

    const customOverride = resolveGameControls({
      id: 'neogeo-mslug',
      platform: 'Neo Geo',
      core: 'fbneo',
      romPath: '/roms/neogeo/mslug.zip',
      controls: { B: 'Лазерная пушка', A: 'Двойной прыжок' },
    });
    expect(customOverride.actions.find((a) => a.button === 'B')?.action).toBe('Лазерная пушка');
    expect(customOverride.actions.find((a) => a.button === 'A')?.action).toBe('Двойной прыжок');
  });

  it('formats KeyboardEvent.code, keyCode numbers, and EmulatorJS key names accurately', () => {
    expect(formatKeyBindingLabel('KeyZ')).toBe('Z');
    expect(formatKeyBindingLabel('ArrowUp')).toBe('↑');
    expect(formatKeyBindingLabel('ShiftRight')).toBe('Shift');
    expect(formatKeyBindingLabel('up arrow')).toBe('↑');
    expect(formatKeyBindingLabel(90)).toBe('Z');
    expect(formatKeyBindingLabel(13)).toBe('Enter');

    const guestBindings = readCurrentKeyboardBindings({
      mode: 'guest',
      guestKeyMapOverride: { 0: 'KeyJ', 8: 'KeyK', 4: 'KeyW' },
    });
    expect(guestBindings.B).toBe('J');
    expect(guestBindings.A).toBe('K');
    expect(guestBindings.UP).toBe('W');

    const liveEmuBindings = readCurrentKeyboardBindings({
      mode: 'emulator',
      core: 'nes',
      liveEmulatorControls: { B: 'KeyF', A: 'KeyG' },
    });
    expect(liveEmuBindings.B).toBe('F');
    expect(liveEmuBindings.A).toBe('G');
  });

  it('persists and updates optional per-game controls via admin CRUD in SQLite', () => {
    const db = createDatabase(':memory:');
    try {
      const insertedUser = db
        .prepare(
          `INSERT INTO users (username, password_hash, role) VALUES ('ctrl_admin', 'hash', 'admin')`
        )
        .run();
      const adminId = Number(insertedUser.lastInsertRowid);
      const created = createRetroGame(db, adminId, {
        title: 'Contra Custom',
        platform: 'NES',
        core: 'nes',
        romPath: '/roms/nes/contra.zip',
        controls: { B: 'Выстрел', A: 'Прыжок', START: 'Пауза' },
      });
      expect(created.controls).toEqual({
        B: 'Выстрел',
        A: 'Прыжок',
        START: 'Пауза',
      });

      const updated = updateRetroGame(db, created.id, {
        controls: { B: 'Турбо-выстрел', A: 'Прыжок' },
      });
      expect(updated.controls).toEqual({
        B: 'Турбо-выстрел',
        A: 'Прыжок',
      });

      const cleared = updateRetroGame(db, created.id, {
        controls: null,
      });
      expect(cleared.controls).toBeUndefined();
    } finally {
      db.close();
    }
  });
});

function makeMockPad(
  overrides: Partial<GamepadLike> & { buttonCount?: number; pressed?: number[] } = {}
): GamepadLike {
  const count = overrides.buttonCount ?? 18;
  const pressedSet = new Set(overrides.pressed ?? []);
  const buttons = Array.from({ length: count }, (_, idx) => ({
    pressed: pressedSet.has(idx),
    value: pressedSet.has(idx) ? 1 : 0,
  }));
  return {
    index: overrides.index ?? 0,
    id: overrides.id ?? 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    connected: overrides.connected ?? true,
    mapping: overrides.mapping ?? 'standard',
    buttons: overrides.buttons ?? buttons,
  };
}

describe('Gamepad pause/resume toggling for EmulatorJS', () => {
  it('resolves DualSense / Xbox Series extra button candidate without auto-assigning unknown button 17 on generic pads', () => {
    const dualSenseId = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
    const xboxSeriesId = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)';
    const genericId = '8BitDo Pro 2 Controller (STANDARD GAMEPAD Vendor: 2dc8 Product: 6003)';

    expect(detectGamepadDeviceKind(dualSenseId)).toBe('dualsense');
    expect(detectGamepadDeviceKind(xboxSeriesId)).toBe('xbox-series');
    expect(detectGamepadDeviceKind(genericId)).toBe('generic');

    // DualSense with 18 buttons: index 17 candidate + L3+R3 fallback
    const ds18 = resolveGamepadPauseProfile(
      { id: dualSenseId, mapping: 'standard', buttonCount: 18 },
      {}
    );
    expect(ds18.hasExtraButtonCandidate).toBe(true);
    expect(ds18.missingExtraButton).toBe(false);
    expect(ds18.primaryBinding).toEqual([17]);
    expect(ds18.activeTriggers).toEqual([[17], [10, 11]]);
    expect(formatGamepadComboLabel(ds18.primaryBinding, ds18.mapping, ds18.deviceKind)).toBe(
      'Тачпад (кн. 17)'
    );

    // DualSense with only 17 buttons (browser/OS does not expose Touchpad): falls back to L3 + R3 & shows hint
    const ds17 = resolveGamepadPauseProfile(
      { id: dualSenseId, mapping: 'standard', buttonCount: 17 },
      {}
    );
    expect(ds17.hasExtraButtonCandidate).toBe(false);
    expect(ds17.missingExtraButton).toBe(true);
    expect(ds17.primaryBinding).toEqual([...L3_R3_COMBO]);
    expect(ds17.activeTriggers).toEqual([[10, 11]]);

    // Xbox Series with 18 buttons: index 17 Share candidate + L3+R3 fallback
    const xbox18 = resolveGamepadPauseProfile(
      { id: xboxSeriesId, mapping: 'standard', buttonCount: 18 },
      {}
    );
    expect(xbox18.primaryBinding).toEqual([17]);
    expect(xbox18.activeTriggers).toEqual([[17], [10, 11]]);
    expect(formatGamepadComboLabel(xbox18.primaryBinding, xbox18.mapping, xbox18.deviceKind)).toBe(
      'Share (кн. 17)'
    );

    // Generic controller with 20 buttons: NEVER auto-assigns index 17, uses L3 + R3
    const generic20 = resolveGamepadPauseProfile(
      { id: genericId, mapping: 'standard', buttonCount: 20 },
      {}
    );
    expect(generic20.primaryBinding).toEqual([10, 11]);
    expect(generic20.activeTriggers).toEqual([[10, 11]]);

    // Custom user binding keyed strictly by gamepad.id + gamepad.mapping
    const key = buildGamepadBindingKey(genericId, 'standard');
    const stored: Record<string, GamepadPauseBinding> = {
      [key]: { buttons: [4, 5], source: 'user', updatedAt: 1000 },
    };
    const customGeneric = resolveGamepadPauseProfile(
      { id: genericId, mapping: 'standard', buttonCount: 20 },
      stored
    );
    expect(customGeneric.isCustomBinding).toBe(true);
    expect(customGeneric.primaryBinding).toEqual([4, 5]);
    expect(customGeneric.activeTriggers).toEqual([[4, 5]]);

    // Different mapping does NOT inherit the standard-mapping custom binding
    const nonStandardSameId = resolveGamepadPauseProfile(
      { id: genericId, mapping: '', buttonCount: 20 },
      stored
    );
    expect(nonStandardSameId.isCustomBinding).toBe(false);
    expect(nonStandardSameId.primaryBinding).toEqual([]);
    expect(MISSING_EXTRA_BUTTON_HINT).toBe(
      'Браузер или ОС не предоставляет эту кнопку. Назначьте другую кнопку или комбинацию'
    );
  });

  it('triggers strictly on rising edge, prevents hold repeat, and requires full combo release for L3 + R3', () => {
    const detector = new GamepadPauseDetector();

    // Baseline frame (no buttons pressed)
    expect(detector.poll([makeMockPad({ pressed: [] })], {}).triggered).toBe(false);

    // Single button (DualSense Touchpad index 17): rising edge fires once
    expect(detector.poll([makeMockPad({ pressed: [17] })], {}).triggered).toBe(true);
    // Holding button 17 does NOT repeat
    expect(detector.poll([makeMockPad({ pressed: [17] })], {}).triggered).toBe(false);
    expect(detector.poll([makeMockPad({ pressed: [17] })], {}).triggered).toBe(false);
    // Release and press again -> fires once more (e.g., resuming from pause)
    expect(detector.poll([makeMockPad({ pressed: [] })], {}).triggered).toBe(false);
    expect(detector.poll([makeMockPad({ pressed: [17] })], {}).triggered).toBe(true);
    expect(detector.poll([makeMockPad({ pressed: [] })], {}).triggered).toBe(false);

    // Combo L3 + R3 ([10, 11]): pressing only L3 does not trigger
    expect(detector.poll([makeMockPad({ pressed: [10] })], {}).triggered).toBe(false);
    // Pressing both L3 + R3 triggers once
    expect(detector.poll([makeMockPad({ pressed: [10, 11] })], {}).triggered).toBe(true);
    // Holding both does NOT repeat
    expect(detector.poll([makeMockPad({ pressed: [10, 11] })], {}).triggered).toBe(false);
    // Releasing ONLY R3 (11) while keeping L3 (10) held and re-pressing R3 MUST NOT re-trigger
    expect(detector.poll([makeMockPad({ pressed: [10] })], {}).triggered).toBe(false);
    expect(detector.poll([makeMockPad({ pressed: [10, 11] })], {}).triggered).toBe(false);
    // Releasing ALL buttons of the combo re-arms it
    expect(detector.poll([makeMockPad({ pressed: [] })], {}).triggered).toBe(false);
    expect(detector.poll([makeMockPad({ pressed: [10, 11] })], {}).triggered).toBe(true);
  });

  it('baselines held buttons on gamepad connect and focus return so no false pause fires', () => {
    const detector = new GamepadPauseDetector();

    // Gamepad connected while button 17 and L3+R3 are ALREADY pressed -> baseline ignores them
    expect(detector.poll([makeMockPad({ pressed: [17, 10, 11] })], {}).triggered).toBe(false);
    // Still held on next frames -> still no false trigger
    expect(detector.poll([makeMockPad({ pressed: [17, 10, 11] })], {}).triggered).toBe(false);
    // Release -> then fresh press triggers cleanly
    expect(detector.poll([makeMockPad({ pressed: [] })], {}).triggered).toBe(false);
    expect(detector.poll([makeMockPad({ pressed: [17] })], {}).triggered).toBe(true);
    expect(detector.poll([makeMockPad({ pressed: [] })], {}).triggered).toBe(false);

    // Focus lost & returned while button 17 is already held -> markNeedsRebaseline prevents false trigger
    detector.markNeedsRebaseline();
    expect(detector.poll([makeMockPad({ pressed: [17] })], {}).triggered).toBe(false);
    expect(detector.poll([makeMockPad({ pressed: [17] })], {}).triggered).toBe(false);
    // Release and press again works
    expect(detector.poll([makeMockPad({ pressed: [] })], {}).triggered).toBe(false);
    expect(detector.poll([makeMockPad({ pressed: [17] })], {}).triggered).toBe(true);

    // Disconnect and reconnect while held -> fresh baseline ignores held state
    expect(detector.poll([], {}).triggered).toBe(false);
    expect(detector.poll([makeMockPad({ pressed: [17] })], {}).triggered).toBe(false);
  });

  it('captures single button and multi-button combinations cleanly while ignoring already-held buttons', () => {
    const padId = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)';
    const key = buildGamepadBindingKey(padId, 'standard');

    // Capture a 2-button combo while button 0 is already held at capture start
    const session = new GamepadBindingCaptureSession(key);
    expect(
      session.poll([makeMockPad({ id: padId, pressed: [0] })])
    ).toEqual({ activePreview: [], completedCombo: null });

    // Press L1 (4) and R1 (5) while 0 is still held
    expect(
      session.poll([makeMockPad({ id: padId, pressed: [0, 4] })])
    ).toEqual({ activePreview: [4], completedCombo: null });
    expect(
      session.poll([makeMockPad({ id: padId, pressed: [0, 4, 5] })])
    ).toEqual({ activePreview: [4, 5], completedCombo: null });

    // Release 5 while 4 still held -> not complete yet
    expect(
      session.poll([makeMockPad({ id: padId, pressed: [0, 4] })])
    ).toEqual({ activePreview: [4, 5], completedCombo: null });

    // Release 4 -> completes with [4, 5] (baseline button 0 was ignored)
    expect(
      session.poll([makeMockPad({ id: padId, pressed: [0] })])
    ).toEqual({ activePreview: [4, 5], completedCombo: [4, 5] });
  });

  it('validates EJS_PAUSE_STATE bridge messages and keeps pause adapter isolated from guest mode', () => {
    expect(
      isEmulatorIframeMessage({ type: 'EJS_PAUSE_STATE', paused: true, source: 'gamepad' })
    ).toBe(true);
    expect(
      isEmulatorIframeMessage({ type: 'EJS_PAUSE_STATE', paused: false, source: 'ui' })
    ).toBe(true);
    expect(
      isEmulatorIframeMessage({ type: 'EJS_PAUSE_STATE', paused: 'yes', source: 'gamepad' })
    ).toBe(false);
    expect(
      isEmulatorIframeMessage({ type: 'EJS_PAUSE_STATE', paused: true, source: 'invalid' })
    ).toBe(false);

    const playerHtml = fs.readFileSync(
      path.join(process.cwd(), 'public/emulator/player.html'),
      'utf8'
    );
    expect(playerHtml).toContain("msgType === 'EJS_TOGGLE_PAUSE'");
    expect(playerHtml).toContain("type: 'EJS_PAUSE_STATE'");
    expect(playerHtml).toContain('isEmulatorControlMenuOpen');
    expect(playerHtml).toContain('togglePlaying');
    // Regression: must NEVER use unconditional querySelector('.ejs_popup_box') which matches hidden persistent popups
    expect(playerHtml).not.toMatch(
      /if\s*\(\s*gameRootEl\s*&&\s*gameRootEl\.querySelector\(\s*['"]\.ejs_popup_box['"]\s*\)\s*\)/
    );
    expect(playerHtml).toContain("querySelectorAll('.ejs_popup_box')");
    expect(playerHtml).toContain("closest('[hidden]')");
    expect(playerHtml).toContain('offsetParent !== null');
    expect(playerHtml).toContain('getComputedStyle');
    // Must not fake pause by suspending AudioContext
    expect(playerHtml).not.toContain('AudioContext.prototype.suspend');

    // Guest player must NEVER send EJS_TOGGLE_PAUSE or call local emulator pause methods
    const guestSource = fs.readFileSync(
      path.join(process.cwd(), 'src/features/retro/RetroGuestPlayer.tsx'),
      'utf8'
    );
    expect(guestSource).not.toContain('EJS_TOGGLE_PAUSE');
    expect(guestSource).not.toContain('EJS_PAUSE_STATE');
    expect(guestSource).not.toContain('togglePlaying');
  });

  it('selects the freshest gamepad snapshot between parent window and same-origin iframe accounting for timeOrigin', () => {
    const parentStale: GamepadLike = {
      index: 0,
      id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      connected: true,
      mapping: 'standard',
      timestamp: 3000,
      buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })),
    };

    const iframeFresh: GamepadLike = {
      index: 0,
      id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      connected: true,
      mapping: 'standard',
      // Smaller raw timestamp because iframe loaded 2000ms after parent, yet wall-clock time is 1000ms fresher!
      timestamp: 2000,
      buttons: Array.from({ length: 18 }, (_, idx) => ({
        pressed: idx === 17,
        value: idx === 17 ? 1 : 0,
      })),
    };

    // 1. When parent list is empty (focus inside iframe), picks iframe snapshot
    const fromEmptyParent = selectFreshestGamepadSnapshot([], [iframeFresh]);
    expect(fromEmptyParent[0]?.buttons[17]?.pressed).toBe(true);

    // 2. When iframe has newer wall-clock timestamp (timeOrigin + timestamp), picks iframe snapshot
    const mergedWithOrigin = selectFreshestGamepadSnapshot([parentStale], [iframeFresh], {
      parentTimeOrigin: 1_000_000,
      iframeTimeOrigin: 1_002_000,
    });
    expect(mergedWithOrigin[0]).toBe(iframeFresh);
    expect(mergedWithOrigin[0]?.buttons[17]?.pressed).toBe(true);

    // 3. When iframe has timestamp 0 (no input yet), keeps parent snapshot with positive timestamp
    const iframeZeroTs: GamepadLike = { ...iframeFresh, timestamp: 0 };
    const mergedWithZero = selectFreshestGamepadSnapshot([parentStale], [iframeZeroTs], {
      parentTimeOrigin: 1_000_000,
      iframeTimeOrigin: 1_005_000,
    });
    expect(mergedWithZero[0]).toBe(parentStale);
  });
});

describe('Interactive DualSense & Xbox Series controller diagrams', () => {
  const dualSensePadInfo: ConnectedGamepadInfo = {
    index: 0,
    id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    mapping: 'standard',
    buttonCount: 18,
  };

  const dualSenseNoTouchpadInfo: ConnectedGamepadInfo = {
    index: 0,
    id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    mapping: 'standard',
    buttonCount: 17,
  };

  const xboxSeriesPadInfo: ConnectedGamepadInfo = {
    index: 0,
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    mapping: 'standard',
    buttonCount: 18,
  };

  const nonStandardPadInfo: ConnectedGamepadInfo = {
    index: 0,
    id: 'DualSense Wireless Controller (Vendor: 054c Product: 0ce6)',
    mapping: '',
    buttonCount: 16,
  };

  it('shows source console button names (never invented actions) and omits unused buttons for games without individual descriptions', () => {
    const unknownNesGame = {
      id: 'nes-unknown-homebrew',
      platform: 'NES' as const,
      core: 'nes' as const,
      romPath: '/roms/nes/homebrew.zip',
    };

    const model = buildControllerDiagramModel({
      game: unknownNesGame,
      variant: 'dualsense',
      mode: 'emulator',
      gamepads: [dualSensePadInfo],
      storedPauseBindings: {},
    });

    expect(model.hasCustomGameDescriptions).toBe(false);

    // EmulatorJS default: RetroPad B (0) -> BUTTON_2 (face_right = ○), RetroPad A (8) -> BUTTON_1 (face_bottom = ×)
    const faceRight = model.callouts.find((c) => c.elementId === 'face_right');
    const faceBottom = model.callouts.find((c) => c.elementId === 'face_bottom');
    expect(faceRight?.physicalLabel).toBe('○');
    expect(faceRight?.actionText).toBe('Кнопка B (NES)');
    expect(faceBottom?.physicalLabel).toBe('×');
    expect(faceBottom?.actionText).toBe('Кнопка A (NES)');

    // Must never invent generic gameplay actions like "Удар" or "Прыжок"
    const allTexts = model.callouts.map((c) => c.actionText).join(' ');
    expect(allTexts).not.toMatch(/Прыжок|Удар|Выстрел/);

    // Unused NES buttons (X/Y/L/R/L2/R2/L3/R3/sticks) must NOT appear as assigned game actions
    const elementIds = new Set(model.callouts.map((c) => c.elementId));
    expect(elementIds.has('face_top')).toBe(false);
    expect(elementIds.has('face_left')).toBe(false);
    expect(elementIds.has('bumper_l')).toBe(false);
    expect(elementIds.has('bumper_r')).toBe(false);
    expect(elementIds.has('trigger_l')).toBe(false);
    expect(elementIds.has('trigger_r')).toBe(false);
    expect(elementIds.has('left_stick_move')).toBe(false);
    expect(elementIds.has('left_stick_press')).toBe(false);
    expect(elementIds.has('right_stick_press')).toBe(false);
  });

  it('traces Game Action -> RetroPad -> Actual Gamepad Binding -> Physical DualSense / Xbox element and reflects live remaps', () => {
    const metalSlug = RETRO_GAMES.find((g) => g.id === 'neogeo-mslug')!;
    expect(metalSlug).toBeDefined();

    // 1. Default EmulatorJS bindings on DualSense
    const dsModel = buildControllerDiagramModel({
      game: metalSlug,
      variant: 'dualsense',
      mode: 'emulator',
      gamepads: [dualSensePadInfo],
      storedPauseBindings: {},
    });
    expect(dsModel.hasCustomGameDescriptions).toBe(true);
    // RetroPad B ("Выстрел / Нож вблизи") -> EmulatorJS BUTTON_2 -> DualSense ○ (face_right)
    expect(dsModel.callouts.find((c) => c.elementId === 'face_right')?.actionText).toContain(
      'Выстрел'
    );
    // RetroPad A ("Прыжок") -> EmulatorJS BUTTON_1 -> DualSense × (face_bottom)
    expect(dsModel.callouts.find((c) => c.elementId === 'face_bottom')?.actionText).toContain(
      'Прыжок'
    );

    // 2. Same game on Xbox Series maps physical labels cleanly (A/B/X/Y, View/Menu)
    const xboxModel = buildControllerDiagramModel({
      game: metalSlug,
      variant: 'xbox-series',
      mode: 'emulator',
      gamepads: [xboxSeriesPadInfo],
      storedPauseBindings: {},
    });
    expect(xboxModel.callouts.find((c) => c.elementId === 'face_right')?.physicalLabel).toBe('B');
    expect(xboxModel.callouts.find((c) => c.elementId === 'face_bottom')?.physicalLabel).toBe('A');
    expect(xboxModel.callouts.find((c) => c.elementId === 'center_left')?.physicalLabel).toBe(
      'View'
    );
    expect(xboxModel.callouts.find((c) => c.elementId === 'center_right')?.physicalLabel).toBe(
      'Menu'
    );

    // 3. Live user remap via EJS_CONTROLS_UPDATED swaps A/B and binds Y ("Граната") to LEFT_STICK (L3 press)
    const remapped = buildControllerDiagramModel({
      game: metalSlug,
      variant: 'dualsense',
      mode: 'emulator',
      gamepads: [dualSensePadInfo],
      storedPauseBindings: {},
      liveEmulatorGamepadControls: {
        B: 'BUTTON_1',
        A: 'BUTTON_2',
        Y: 'LEFT_STICK',
      },
    });
    expect(remapped.mappingSource).toBe('live');
    expect(remapped.callouts.find((c) => c.elementId === 'face_bottom')?.actionText).toContain(
      'Выстрел'
    );
    expect(remapped.callouts.find((c) => c.elementId === 'face_right')?.actionText).toContain(
      'Прыжок'
    );
    // Stick press (L3) is strictly distinct from stick movement (left_stick_move)
    expect(remapped.callouts.find((c) => c.elementId === 'left_stick_press')?.actionText).toContain(
      'гранату'
    );
    expect(remapped.callouts.find((c) => c.elementId === 'left_stick_move')).toBeUndefined();
  });

  it('honestly represents disconnected gamepad state without pretending unconfirmed Touchpad or Share works', () => {
    const unknownSnes = {
      id: 'snes-unknown-test',
      platform: 'SNES' as const,
      core: 'snes' as const,
      romPath: '/roms/snes/test.zip',
    };

    const disconnectedDs = buildControllerDiagramModel({
      game: unknownSnes,
      variant: 'dualsense',
      mode: 'emulator',
      gamepads: [],
      storedPauseBindings: {},
    });
    expect(disconnectedDs.connectedMatchingGamepad).toBeNull();
    expect(disconnectedDs.sourceNotice).toContain('не подключён');
    expect(disconnectedDs.sourceNotice).toContain('ориентировочно');
    // Pause falls back to L3 + R3 rather than claiming unconfirmed Touchpad
    expect(disconnectedDs.pauseCallout.status).toBe('default-fallback');
    expect(disconnectedDs.pauseCallout.highlightedElements).toEqual([
      'left_stick_press',
      'right_stick_press',
    ]);
    expect(disconnectedDs.pauseCallout.highlightedElements).not.toContain('touchpad');
  });

  it('resolves emulator pause callouts strictly from gamepadPause rules across DualSense, Xbox Series, combos, and guest mode', () => {
    // 1. DualSense connected with button 17 -> highlights Touchpad
    const dsWithTouchpad = resolvePauseDiagramCallout({
      variant: 'dualsense',
      mode: 'emulator',
      gamepads: [dualSensePadInfo],
      storedPauseBindings: {},
    });
    expect(dsWithTouchpad.status).toBe('configured');
    expect(dsWithTouchpad.highlightedElements).toEqual(['touchpad']);
    expect(dsWithTouchpad.description).toBe('Нажатие тачпада — пауза / продолжить');

    // 2. DualSense connected WITHOUT button 17 -> falls back to L3 + R3 with hint
    const dsWithoutTouchpad = resolvePauseDiagramCallout({
      variant: 'dualsense',
      mode: 'emulator',
      gamepads: [dualSenseNoTouchpadInfo],
      storedPauseBindings: {},
    });
    expect(dsWithoutTouchpad.status).toBe('default-fallback');
    expect(dsWithoutTouchpad.highlightedElements).toEqual([
      'left_stick_press',
      'right_stick_press',
    ]);
    expect(dsWithoutTouchpad.description).toBe('Нажать оба стика — пауза / продолжить');
    expect(dsWithoutTouchpad.missingExtraButton).toBe(true);

    // 3. Xbox Series connected with 18 buttons WITHOUT explicit user Share assignment -> NEVER highlights Share
    const xboxDefault = resolvePauseDiagramCallout({
      variant: 'xbox-series',
      mode: 'emulator',
      gamepads: [xboxSeriesPadInfo],
      storedPauseBindings: {},
    });
    expect(xboxDefault.highlightedElements).toEqual(['left_stick_press', 'right_stick_press']);
    expect(xboxDefault.highlightedElements).not.toContain('share');

    // 4. Xbox Series WITH explicit user Share assignment ([17]) while browser exposes button 17 -> highlights Share
    const xboxKey = buildGamepadBindingKey(xboxSeriesPadInfo.id, xboxSeriesPadInfo.mapping);
    const xboxCustomShare = resolvePauseDiagramCallout({
      variant: 'xbox-series',
      mode: 'emulator',
      gamepads: [xboxSeriesPadInfo],
      storedPauseBindings: {
        [xboxKey]: {
          buttons: [17],
          source: 'user',
          updatedAt: Date.now(),
        },
      },
    });
    expect(xboxCustomShare.highlightedElements).toEqual(['share']);
    expect(xboxCustomShare.bindingBadge).toContain('Share');

    // 5. Custom single button ([5]) and custom combo ([4, 5])
    const dsKey = buildGamepadBindingKey(dualSensePadInfo.id, dualSensePadInfo.mapping);
    const customSingle = resolvePauseDiagramCallout({
      variant: 'dualsense',
      mode: 'emulator',
      gamepads: [dualSensePadInfo],
      storedPauseBindings: {
        [dsKey]: { buttons: [5], source: 'user', updatedAt: Date.now() },
      },
    });
    expect(customSingle.highlightedElements).toEqual(['bumper_r']);

    const customCombo = resolvePauseDiagramCallout({
      variant: 'dualsense',
      mode: 'emulator',
      gamepads: [dualSensePadInfo],
      storedPauseBindings: {
        [dsKey]: { buttons: [4, 5], source: 'user', updatedAt: Date.now() },
      },
    });
    expect(customCombo.highlightedElements).toEqual(['bumper_l', 'bumper_r']);

    // 6. Non-standard mapping with no custom binding -> explicitly unassigned
    const unassigned = resolvePauseDiagramCallout({
      variant: 'dualsense',
      mode: 'emulator',
      gamepads: [nonStandardPadInfo],
      storedPauseBindings: {},
    });
    expect(unassigned.status).toBe('unassigned');
    expect(unassigned.description).toBe('Пауза не назначена');
    expect(unassigned.highlightedElements).toEqual([]);

    // 7. Guest streaming mode -> always guest-managed, never highlights pause button
    const guestPause = resolvePauseDiagramCallout({
      variant: 'dualsense',
      mode: 'guest',
      gamepads: [dualSensePadInfo],
      storedPauseBindings: {},
    });
    expect(guestPause.status).toBe('guest-managed');
    expect(guestPause.description).toBe('Паузой игры управляет хост');
    expect(guestPause.highlightedElements).toEqual([]);
  });

  it('uses STANDARD_GAMEPAD_TO_RETROPAD and left stick mirroring in guest streaming mode', () => {
    const metalSlug = RETRO_GAMES.find((g) => g.id === 'neogeo-mslug')!;
    const guestModel = buildControllerDiagramModel({
      game: metalSlug,
      variant: 'dualsense',
      mode: 'guest',
      gamepads: [dualSensePadInfo],
      storedPauseBindings: {},
    });

    expect(guestModel.mappingSource).toBe('guest-standard');
    expect(guestModel.pauseCallout.status).toBe('guest-managed');
    // Guest WebRTC maps W3C 0 (× face_bottom) -> RetroPad 0 (B = Выстрел), W3C 1 (○ face_right) -> RetroPad 8 (A = Прыжок)
    expect(guestModel.callouts.find((c) => c.elementId === 'face_bottom')?.actionText).toContain(
      'Выстрел'
    );
    expect(guestModel.callouts.find((c) => c.elementId === 'face_right')?.actionText).toContain(
      'Прыжок'
    );
    // Guest mode mirrors D-Pad on left analog stick movement
    expect(guestModel.callouts.find((c) => c.elementId === 'left_stick_move')?.actionText).toContain(
      'крестовину'
    );
  });

  it('auto-selects initial tab for DualSense / Xbox Series and accurately extracts live pressed elements without misclassifying button 17 or stick press', () => {
    expect(pickInitialControlsTab([])).toBe('dualsense');
    expect(pickInitialControlsTab([dualSensePadInfo])).toBe('dualsense');
    expect(pickInitialControlsTab([xboxSeriesPadInfo])).toBe('xbox-series');
    expect(
      pickInitialControlsTab([
        { index: 0, id: 'Generic USB Controller', mapping: 'standard', buttonCount: 16 },
      ])
    ).toBe('dualsense');

    // Token parser distinguishes stick press from stick movement and ignores unconfirmed button 17
    expect(parseGamepadBindingTokenToElement('LEFT_STICK', 'dualsense', true)).toBe(
      'left_stick_press'
    );
    expect(parseGamepadBindingTokenToElement('LEFT_STICK_X:-1', 'dualsense', true)).toBe(
      'left_stick_move'
    );
    expect(parseGamepadBindingTokenToElement(17, 'dualsense', false)).toBeNull();
    expect(parseGamepadBindingTokenToElement(17, 'dualsense', true)).toBe('touchpad');
    expect(parseGamepadBindingTokenToElement(17, 'xbox-series', true)).toBe('share');

    // Live pressed extractor separates L3 press (button 10) from left stick movement (axes 0/1)
    const makeLivePad = (opts: {
      id: string;
      pressed?: number[];
      axes?: number[];
      buttonCount?: number;
    }) => {
      const pressedSet = new Set(opts.pressed ?? []);
      const count = opts.buttonCount ?? 18;
      return {
        index: 0,
        id: opts.id,
        connected: true,
        mapping: 'standard',
        buttons: Array.from({ length: count }, (_, idx) => ({
          pressed: pressedSet.has(idx),
          value: pressedSet.has(idx) ? 1 : 0,
        })),
        axes: opts.axes ?? [0, 0, 0, 0],
      };
    };

    const dsMovingStick = makeLivePad({
      id: dualSensePadInfo.id,
      pressed: [0, 17],
      axes: [0.9, 0, 0, 0],
    });
    expect(extractPressedControllerElements([dsMovingStick], 'dualsense')).toEqual([
      'face_bottom',
      'left_stick_move',
      'touchpad',
    ]);
    // On Xbox tab, a DualSense pressing button 17 must NOT light up Xbox Share
    expect(extractPressedControllerElements([dsMovingStick], 'xbox-series')).toEqual([
      'face_bottom',
      'left_stick_move',
    ]);

    const xboxPressingL3 = makeLivePad({
      id: xboxSeriesPadInfo.id,
      pressed: [10, 12],
      axes: [0, 0, 0, 0],
    });
    expect(extractPressedControllerElements([xboxPressingL3], 'xbox-series')).toEqual([
      'dpad',
      'dpad_up',
      'left_stick_press',
    ]);
  });

  it('keeps SVG components free of hardcoded game actions and extra Gamepad polling loops, and exposes gamepadControls from player.html', () => {
    const dualSenseSource = fs.readFileSync(
      path.join(process.cwd(), 'src/features/retro/controllers/DualSenseSvg.tsx'),
      'utf8'
    );
    const xboxSource = fs.readFileSync(
      path.join(process.cwd(), 'src/features/retro/controllers/XboxSeriesSvg.tsx'),
      'utf8'
    );
    const diagramViewSource = fs.readFileSync(
      path.join(process.cwd(), 'src/features/retro/controllers/GamepadDiagramView.tsx'),
      'utf8'
    );
    const playerHtml = fs.readFileSync(
      path.join(process.cwd(), 'public/emulator/player.html'),
      'utf8'
    );

    // Pure SVG controllers must have neither RAF nor Gamepad polling nor hardcoded game descriptions
    for (const src of [dualSenseSource, xboxSource]) {
      expect(src).not.toContain('requestAnimationFrame');
      expect(src).not.toContain('getGamepads');
      expect(src).not.toContain('Выстрел');
      expect(src).not.toContain('Граната');
      expect(src).not.toContain('Прыжок');
    }

    // Diagram view must NEVER poll navigator.getGamepads directly or hardcode game descriptions
    expect(diagramViewSource).not.toContain('getGamepads');
    expect(diagramViewSource).not.toContain('Выстрел');
    expect(diagramViewSource).not.toContain('Граната');
    expect(diagramViewSource).not.toContain('Прыжок');

    expect(playerHtml).toContain('gamepadControls');
    expect(playerHtml).toContain('gameflix_ejs_gamepad_v1:');
  });

  it('picks only the hovered 3D shelf tier band by localY and renders dedicated per-shelf scroll arrows', () => {
    const tiers = [
      { platform: 'NES', tierY: 0 },
      { platform: 'SNES', tierY: -2.68 },
      { platform: 'Sega Mega Drive', tierY: -5.36 },
    ];

    expect(pickTierBandByLocalY(tiers, 1.1)?.platform).toBe('NES');
    expect(pickTierBandByLocalY(tiers, -1.5)?.platform).toBe('SNES');
    expect(pickTierBandByLocalY(tiers, -4.2)?.platform).toBe('Sega Mega Drive');
    // Outside top/bottom bookcase bounds returns null (never scrolls an unrelated shelf)
    expect(pickTierBandByLocalY(tiers, 4.0)).toBeNull();
    expect(pickTierBandByLocalY(tiers, -8.0)).toBeNull();

    const shelfSource = fs.readFileSync(
      path.join(process.cwd(), 'src/features/retro/shelf3d/RetroCartridgeShelf3D.tsx'),
      'utf8'
    );
    expect(shelfSource).toContain('nudgeTierScrollX');
    expect(shelfSource).toContain('nudgeSingleTierScrollX');
    expect(shelfSource).toContain('syncTierArrows');
    expect(shelfSource).toContain('Прокрутить полку ${meta.platform} влево');
    expect(shelfSource).toContain('Прокрутить полку ${meta.platform} вправо');
    // Ensure old multi-shelf broadcast helper is gone
    expect(shelfSource).not.toContain('const nudgeScrollX =');
  });
});





