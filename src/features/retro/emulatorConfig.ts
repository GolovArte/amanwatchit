export type EmulatorCore =
  | 'nes'
  | 'snes'
  | 'segaMD'
  | 'gb'
  | 'gba'
  | 'n64'
  | 'psx'
  | 'fbneo'
  | 'segaSaturn';

export type Platform =
  | 'nes'
  | 'snes'
  | 'segaMD'
  | 'gb'
  | 'gba'
  | 'n64'
  | 'psx'
  | 'neogeo'
  | 'cps'
  | 'saturn';

export type RetroPlatform =
  | 'NES'
  | 'SNES'
  | 'Sega Mega Drive'
  | 'Game Boy / Color'
  | 'GBA'
  | 'Nintendo 64'
  | 'PS1'
  | 'Neo Geo'
  | 'Capcom Arcade'
  | 'Sega Saturn';

export interface RetroGameEntry {
  id: string;
  /** Уникальный числовой ID игры (обязателен для сопоставления комнат EmulatorJS Netplay). */
  gameId: number;
  title: string;
  platform: RetroPlatform;
  core: EmulatorCore;
  /**
   * Путь к ROM на вашем сервере (должен начинаться с `/`).
   * - Картриджные консоли (NES, SNES, Sega Mega Drive, GB/GBC, GBA): формат `.zip`
   * - Neo Geo (FBNeo): формат `.zip`, имя файла должно точно совпадать с `romSet` (например, `/roms/neogeo/mslug.zip`)
   * - CD-образы (PS1, Sega Saturn): предпочтительно формат `.chd` (не `.zip`, чтобы не распаковывать диск целиком в RAM)
   */
  romPath: string;
  /** Максимальное число игроков (по умолчанию 1; для локального/сетевого коопа и файтингов — 2+). */
  maxPlayers?: number;
  /**
   * Поддержка онлайн-мультиплеера EmulatorJS Netplay.
   * Включается только для лёгких 2D-платформ (`nes`, `snes`, `segaMD`, `fbneo`, `gba`, `gb`);
   * для тяжёлых 3D-платформ (`psx`, `segaSaturn`, `n64`) всегда `false`.
   */
  netplaySupported?: boolean;
  /**
   * Только для Neo Geo (`fbneo`): точное имя ROM-набора FBNeo (например, `'mslug'`, `'kof98'`, `'samsho2'`, `'garou'`).
   * Имя файла в `romPath` должно совпадать с `${romSet}.zip`.
   */
  romSet?: string;
  /**
   * Полное название игры для поиска обложки в базе `libretro-thumbnails`
   * (полезно для Neo Geo, где имя набора `mslug` отличается от названия обложки).
   */
  coverName?: string;
  /**
   * Необязательный путь к родительскому ROM-набору (передаётся в `EJS_gameParentUrl`)
   * для клонов игр Neo Geo / FBNeo.
   */
  gameParentUrl?: string;
  /** Необязательная обложка игры (например, `/roms/covers/mario.webp`). */
  cover?: string;
  /** Необязательный размер файла в мегабайтах для отображения на карточке. */
  sizeMB?: number;
  /**
   * Необязательный путь к BIOS на сервере (например, `/bios/neogeo.zip`, `/bios/saturn_bios.bin`).
   * Если не указан, для Neo Geo и Sega Saturn автоматически подставляется константа из `DEFAULT_BIOS_PATH_BY_CORE`.
   */
  biosPath?: string;
  /** Необязательный год релиза. */
  year?: number;
  /** Необязательное краткое описание. */
  description?: string;
  /**
   * Индивидуальные подписи действий кнопок управления (ключ: UP, DOWN, LEFT, RIGHT, A, B, X, Y, L, R, L2, R2, START, SELECT).
   */
  controls?: Record<string, string>;
}

export type Game = RetroGameEntry;

/**
 * Пути к системным BIOS на сервере.
 * ВАЖНО: сами файлы BIOS нужно положить на сервер вручную (в папку `public/bios/`):
 * - PlayStation 1 (PSX): `public/bios/scph5501.bin` (опционально, для совместимости).
 * - Neo Geo (FBNeo): `public/bios/neogeo.zip` — хранится и передаётся ЦЕЛИКОМ как `.zip`-архив (не распаковывать!).
 * - Capcom Arcade (FBNeo CPS-1 / CPS-2 QSound): `public/bios/qsound.zip` — опциональный архив BIOS (передаётся целиком как `.zip`, если присутствует на сервере).
 * - Sega Saturn (Yabause): `public/bios/saturn_bios.bin` (MD5: `af5828fdff51384f99b3c4926be27762`).
 */
export const PS1_BIOS_PATH = '/bios/scph5501.bin';
export const NEOGEO_BIOS_PATH = '/bios/neogeo.zip';
export const CPS_QSOUND_BIOS_PATH = '/bios/qsound.zip';
export const SATURN_BIOS_PATH = '/bios/saturn_bios.bin';

/** BIOS по умолчанию для платформ, которым он обязателен для запуска. */
export const DEFAULT_BIOS_PATH_BY_CORE: Partial<Record<EmulatorCore, string>> = {
  fbneo: NEOGEO_BIOS_PATH,
  segaSaturn: SATURN_BIOS_PATH,
};

/** BIOS по умолчанию по имени платформы (включая опциональный QSound BIOS для Capcom Arcade). */
export const DEFAULT_BIOS_PATH_BY_PLATFORM: Partial<Record<RetroPlatform, string>> = {
  'Neo Geo': NEOGEO_BIOS_PATH,
  'Capcom Arcade': CPS_QSOUND_BIOS_PATH,
  'Sega Saturn': SATURN_BIOS_PATH,
};

/**
 * Путь к данным EmulatorJS (`EJS_pathtodata`).
 *
 * Используется официальный CDN (`https://cdn.emulatorjs.org/stable/data/`), который отдаёт
 * актуальную стабильную ветку EmulatorJS (4.2.3+, с исправлением записи цельного архива BIOS
 * вроде `neogeo.zip` в виртуальную ФС без распаковки).
 *
 * Переключение на локальную папку для продакшена:
 * 1. Скачайте релиз EmulatorJS версии 4.2.3 или новее и распакуйте папку `data/` в `public/static/emulatorjs/data/`.
 * 2. Замените значение константы ниже на:
 *      export const EMULATOR_DATA_PATH = '/static/emulatorjs/data/';
 * 3. Заголовки COOP/COEP (`Cross-Origin-Opener-Policy: same-origin` и `Cross-Origin-Embedder-Policy: credentialless`)
 *    включены по умолчанию для поддержки `SharedArrayBuffer` / `EJS_threads` (подробнее в `server.ts` и `README.md`).
 */
export const EMULATOR_DATA_PATH = 'https://cdn.emulatorjs.org/stable/data/';

/** Изолированная HTML-страница плеера EmulatorJS, загружаемая внутрь <iframe>. */
export const EMULATOR_PLAYER_PATH = '/emulator/player.html';

export const ALLOWED_EMULATOR_CORES: readonly EmulatorCore[] = [
  'nes',
  'snes',
  'segaMD',
  'gb',
  'gba',
  'n64',
  'psx',
  'fbneo',
  'segaSaturn',
] as const;

export interface RetroPlatformMeta {
  id: Platform;
  platform: RetroPlatform;
  name: RetroPlatform;
  shortLabel: string;
  shortName: string;
  core: EmulatorCore;
  expectedExt: '.zip' | '.chd';
  mediaLabel: string;
  accentHex: string;
  aspectHint: '4:3' | '3:2' | '10:9';
  controlsSummary: string;
  netplaySupported: boolean;
  biosPath?: string;
  requiresBios?: boolean;
  performanceWarning?: string;
}

export const RETRO_PLATFORMS: readonly RetroPlatformMeta[] = [
  {
    id: 'nes',
    platform: 'NES',
    name: 'NES',
    shortLabel: 'NES',
    shortName: 'NES',
    core: 'nes',
    expectedExt: '.zip',
    mediaLabel: 'Картридж · ZIP',
    accentHex: '#E5BC6B',
    aspectHint: '4:3',
    controlsSummary: 'Крестовина, A / B, Start, Select',
    netplaySupported: true,
  },
  {
    id: 'snes',
    platform: 'SNES',
    name: 'SNES',
    shortLabel: 'SNES',
    shortName: 'SNES',
    core: 'snes',
    expectedExt: '.zip',
    mediaLabel: 'Картридж · ZIP',
    accentHex: '#A78BFA',
    aspectHint: '4:3',
    controlsSummary: 'Крестовина, A / B / X / Y, L / R, Start, Select',
    netplaySupported: true,
  },
  {
    id: 'segaMD',
    platform: 'Sega Mega Drive',
    name: 'Sega Mega Drive',
    shortLabel: 'Sega MD',
    shortName: 'Sega MD',
    core: 'segaMD',
    expectedExt: '.zip',
    mediaLabel: 'Картридж · ZIP',
    accentHex: '#60A5FA',
    aspectHint: '4:3',
    controlsSummary: 'Крестовина, A / B / C (X / Y / Z), Start',
    netplaySupported: true,
  },
  {
    id: 'gb',
    platform: 'Game Boy / Color',
    name: 'Game Boy / Color',
    shortLabel: 'GB / GBC',
    shortName: 'GB / GBC',
    core: 'gb',
    expectedExt: '.zip',
    mediaLabel: 'Картридж · ZIP',
    accentHex: '#34D399',
    aspectHint: '10:9',
    controlsSummary: 'Крестовина, A / B, Start, Select',
    netplaySupported: true,
  },
  {
    id: 'gba',
    platform: 'GBA',
    name: 'GBA',
    shortLabel: 'GBA',
    shortName: 'GBA',
    core: 'gba',
    expectedExt: '.zip',
    mediaLabel: 'Картридж · ZIP',
    accentHex: '#38BDF8',
    aspectHint: '3:2',
    controlsSummary: 'Крестовина, A / B, L / R, Start, Select',
    netplaySupported: true,
  },
  {
    id: 'n64',
    platform: 'Nintendo 64',
    name: 'Nintendo 64',
    shortLabel: 'N64',
    shortName: 'N64',
    core: 'n64',
    expectedExt: '.zip',
    mediaLabel: 'Картридж · ZIP / Z64',
    accentHex: '#22C55E',
    aspectHint: '4:3',
    controlsSummary: 'Аналоговый стик, три рукоятки, кнопки C (↑↓←→), Z-триггер, A / B, L / R, Start',
    netplaySupported: false,
    requiresBios: false,
    performanceWarning:
      'Nintendo 64 тяжелее 8/16-битных консолей: на слабых телефонах возможны просадки FPS. На мобильных устройствах автоматически включается виртуальный геймпад EmulatorJS.',
  },
  {
    id: 'psx',
    platform: 'PS1',
    name: 'PS1',
    shortLabel: 'PS1',
    shortName: 'PS1',
    core: 'psx',
    expectedExt: '.chd',
    mediaLabel: 'CD-образ · CHD',
    accentHex: '#FB7185',
    aspectHint: '4:3',
    controlsSummary: 'Крестовина / стики, ✕ ○ □ △, L1/L2/R1/R2, Start, Select',
    netplaySupported: false,
    biosPath: PS1_BIOS_PATH,
    requiresBios: false,
  },
  {
    id: 'neogeo',
    platform: 'Neo Geo',
    name: 'Neo Geo',
    shortLabel: 'Neo Geo',
    shortName: 'Neo Geo',
    core: 'fbneo',
    expectedExt: '.zip',
    mediaLabel: 'Картридж AES · ZIP',
    accentHex: '#F59E0B',
    aspectHint: '4:3',
    controlsSummary: 'Джойстик, A / B / C / D, Coin (Select), Start',
    netplaySupported: true,
    biosPath: NEOGEO_BIOS_PATH,
    requiresBios: true,
  },
  {
    id: 'cps',
    platform: 'Capcom Arcade',
    name: 'Capcom Arcade',
    shortLabel: 'CPS',
    shortName: 'CPS',
    core: 'fbneo',
    expectedExt: '.zip',
    mediaLabel: 'Плата CPS · ZIP',
    accentHex: '#FACC15',
    aspectHint: '4:3',
    controlsSummary: 'Джойстик, 6 кнопок удара (LP/MP/HP, LK/MK/HK), Coin (Select), Start',
    netplaySupported: true,
    biosPath: CPS_QSOUND_BIOS_PATH,
    requiresBios: false,
  },
  {
    id: 'saturn',
    platform: 'Sega Saturn',
    name: 'Sega Saturn',
    shortLabel: 'Saturn',
    shortName: 'Saturn',
    core: 'segaSaturn',
    expectedExt: '.chd',
    mediaLabel: 'CD-образ · CHD',
    accentHex: '#EF4444',
    aspectHint: '4:3',
    controlsSummary: 'Крестовина, A / B / C / X / Y / Z, L / R, Start',
    netplaySupported: false,
    biosPath: SATURN_BIOS_PATH,
    requiresBios: true,
    performanceWarning:
      'Sega Saturn (ядро Yabause) — ресурсоёмкая 32-битная платформа: на слабых и мобильных устройствах возможны просадки FPS. Рекомендуем запускать на десктопе.',
  },
] as const;

export const PLATFORM_META_BY_NAME: Record<RetroPlatform, RetroPlatformMeta> =
  RETRO_PLATFORMS.reduce(
    (acc, item) => {
      acc[item.platform] = item;
      return acc;
    },
    {} as Record<RetroPlatform, RetroPlatformMeta>
  );

export function isValidEmulatorCore(value: string): value is EmulatorCore {
  return (ALLOWED_EMULATOR_CORES as readonly string[]).includes(value);
}

export function getExpectedRomExtension(core: EmulatorCore): '.zip' | '.chd' {
  return core === 'psx' || core === 'segaSaturn' ? '.chd' : '.zip';
}

export function isDiscCore(core: EmulatorCore): core is 'psx' | 'segaSaturn' {
  return core === 'psx' || core === 'segaSaturn';
}

/** Лёгкие 2D-ядра, на которых EmulatorJS Netplay работает стабильно. */
export const NETPLAY_CAPABLE_CORES: readonly EmulatorCore[] = [
  'nes',
  'snes',
  'segaMD',
  'fbneo',
  'gba',
  'gb',
] as const;

export function isNetplayCapableCore(core: EmulatorCore): boolean {
  return (NETPLAY_CAPABLE_CORES as readonly string[]).includes(core);
}

/** Детерминированный уникальный числовой ID для пользовательских записей из БД без явного gameId. */
export function deriveDeterministicGameId(slug: string): number {
  let hash = 2166136261;
  for (let i = 0; i < slug.length; i += 1) {
    hash ^= slug.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return 100000 + ((hash >>> 0) % 899999999);
}

/** Возвращает, поддерживает ли игра создание совместной P2P-комнаты (2+ игрока). */
export function isGameMultiplayerCapable(
  game: Pick<RetroGameEntry, 'maxPlayers'>
): boolean {
  return (game.maxPlayers ?? 1) >= 2;
}

/** @deprecated Встроенный Netplay EmulatorJS заменён на P2P WebRTC-комнаты. */
export function getConfiguredNetplayUrl(): string {
  return '';
}

/** @deprecated Встроенный Netplay EmulatorJS заменён на P2P WebRTC-комнаты. */
export function isGameNetplayActive(
  game: Pick<RetroGameEntry, 'core' | 'netplaySupported' | 'maxPlayers'>
): boolean {
  return Boolean((game.maxPlayers ?? 1) >= 2 || game.netplaySupported === true);
}

/**
 * Разрешает только безопасные относительные пути в пределах текущего сайта
 * (начинаются с `/`, без `//`, без `..`, без протоколов и управляющих символов).
 */
export function isSafeRelativeAssetPath(value: string): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return false;
  if (trimmed.includes('..') || trimmed.includes('\\')) return false;
  if (/[\u0000-\u001F\u007F<>'"`]/.test(trimmed)) return false;
  return true;
}

export function validateGameRomPath(
  core: EmulatorCore,
  romPath: string,
  romSet?: string
): { ok: true } | { ok: false; reason: string } {
  if (!isSafeRelativeAssetPath(romPath)) {
    return {
      ok: false,
      reason: 'Некорректный путь к файлу игры. Укажите локальный путь на сервере, начинающийся с «/».',
    };
  }
  const cleanPath = romPath.split(/[?#]/)[0].toLowerCase();

  if (core === 'segaSaturn') {
    if (cleanPath.endsWith('.zip')) {
      return {
        ok: false,
        reason:
          'Для Sega Saturn архивы .zip не используются (они распаковываются целиком в RAM). Используйте сжатый образ .chd (или .cue).',
      };
    }
    if (!cleanPath.endsWith('.chd') && !cleanPath.endsWith('.cue')) {
      return {
        ok: false,
        reason: 'Для Sega Saturn поддерживаются образы дисков .chd (предпочтительно) или .cue.',
      };
    }
    return { ok: true };
  }

  if (core === 'n64') {
    const validN64Exts = ['.zip', '.z64', '.n64', '.v64'];
    if (!validN64Exts.some((ext) => cleanPath.endsWith(ext))) {
      return {
        ok: false,
        reason:
          'Для Nintendo 64 поддерживаются файлы .zip (рекомендуется) или картриджи .z64 / .n64 / .v64.',
      };
    }
    return { ok: true };
  }

  const expectedExt = getExpectedRomExtension(core);
  if (!cleanPath.endsWith(expectedExt)) {
    if (core === 'psx') {
      return {
        ok: false,
        reason: 'Для PS1 (CD-образов) поддерживается только формат .chd (архивы .zip не допускаются).',
      };
    }
    return {
      ok: false,
      reason: `Для этой консоли ожидается архив формата ${expectedExt}.`,
    };
  }

  if (core === 'fbneo' && romSet) {
    const cleanRomSet = romSet.trim().toLowerCase();
    const fileName = cleanPath.slice(cleanPath.lastIndexOf('/') + 1);
    if (cleanRomSet && fileName !== `${cleanRomSet}.zip`) {
      return {
        ok: false,
        reason: `Для FBNeo (Neo Geo / Capcom Arcade) имя файла должно точно совпадать с именем ROM-набора: ${cleanRomSet}.zip.`,
      };
    }
  }

  return { ok: true };
}

/**
 * Возвращает эффективный путь к BIOS для игры (явно заданный `game.biosPath`,
 * путь по платформе — включая опциональный `/bios/qsound.zip` для Capcom Arcade —
 * или системный путь по умолчанию для Neo Geo / Sega Saturn).
 */
export function resolveGameBiosPath(
  game: Pick<RetroGameEntry, 'core' | 'biosPath'> & { platform?: RetroPlatform }
): string | undefined {
  const explicit = typeof game.biosPath === 'string' ? game.biosPath.trim() : '';
  if (explicit && isSafeRelativeAssetPath(explicit)) {
    return explicit;
  }
  if (game.platform) {
    const byPlatform = DEFAULT_BIOS_PATH_BY_PLATFORM[game.platform];
    if (byPlatform && isSafeRelativeAssetPath(byPlatform)) {
      return byPlatform;
    }
  }
  const fallback = DEFAULT_BIOS_PATH_BY_CORE[game.core];
  return fallback && isSafeRelativeAssetPath(fallback) ? fallback : undefined;
}

/**
 * Собирает безопасный URL изолированной страницы плеера для <iframe>.
 */
export function buildEmulatorPlayerUrl(
  game: RetroGameEntry,
  options?: { dataPath?: string; sessionNonce?: number }
): string {
  const params = new URLSearchParams();
  params.set('core', game.core);
  if (game.platform === 'Capcom Arcade') {
    params.set('platform', 'cps');
  }
  params.set('game', game.romPath);
  params.set('title', game.title);

  const numericGameId =
    typeof game.gameId === 'number' && Number.isFinite(game.gameId) && game.gameId > 0
      ? Math.trunc(game.gameId)
      : deriveDeterministicGameId(game.id);
  params.set('gameId', String(numericGameId));

  const effectiveBios = resolveGameBiosPath(game);
  if (effectiveBios) {
    params.set('bios', effectiveBios);
  }
  if (game.core === 'fbneo' && game.gameParentUrl && isSafeRelativeAssetPath(game.gameParentUrl)) {
    params.set('parent', game.gameParentUrl);
  }
  if (game.core === 'fbneo' && game.romSet && game.romSet.trim()) {
    params.set('romSet', game.romSet.trim());
  }

  const effectiveDataPath = options?.dataPath ?? EMULATOR_DATA_PATH;
  if (effectiveDataPath) {
    params.set('dataPath', effectiveDataPath);
  }
  if (typeof options?.sessionNonce === 'number' && options.sessionNonce > 0) {
    params.set('v', String(options.sessionNonce));
  }
  return `${EMULATOR_PLAYER_PATH}?${params.toString()}`;
}

export function filterRetroGames(
  games: readonly RetroGameEntry[],
  platform: RetroPlatform | 'all',
  searchQuery: string
): RetroGameEntry[] {
  const normalizedQuery = searchQuery.trim().toLowerCase();
  return games.filter((game) => {
    if (platform !== 'all' && game.platform !== platform) {
      return false;
    }
    if (!normalizedQuery) return true;
    const haystack = `${game.title} ${game.platform} ${game.romSet ?? ''} ${game.description ?? ''}`.toLowerCase();
    return haystack.includes(normalizedQuery);
  });
}

export type EmulatorIframeMessage =
  | {
      type: 'retro-emulator:status';
      status: 'checking' | 'loading' | 'ui-mounted' | 'ready';
      detail?: string;
    }
  | {
      type: 'retro-emulator:error';
      code:
        | 'invalid_params'
        | 'rom_not_found'
        | 'bios_not_found'
        | 'rom_invalid_type'
        | 'loader_failed'
        | 'runtime_error';
      message: string;
    }
  | {
      type: 'EJS_READY';
    }
  | {
      type: 'EJS_ERROR';
      code?: string;
      message?: string;
    }
  | {
      type: 'EJS_STATE_DATA';
      requestId: string;
      buffer: ArrayBuffer;
    }
  | {
      type: 'EJS_STATE_LOADED';
      requestId: string;
      ok: true;
    }
  | {
      type: 'EJS_STATE_ERROR';
      requestId: string;
      error: string;
    }
  | {
      type: 'EJS_ACTIVITY_SAMPLE';
      requestId: string;
      hasInputActivity: boolean;
      frameHash: string;
    }
  | {
      type: 'P2P_HOST_READY';
      roomId: string;
      hasVideo: boolean;
      hasAudio: boolean;
    }
  | {
      type: 'P2P_HOST_OFFER';
      roomId: string;
      slotIndex: number;
      sdp: { type: 'offer'; sdp: string };
    }
  | {
      type: 'P2P_HOST_ICE';
      roomId: string;
      slotIndex: number;
      candidate: RTCIceCandidateInit;
    }
  | {
      type: 'P2P_HOST_PEER_STATE';
      roomId: string;
      slotIndex: number;
      state: string;
    }
  | {
      type: 'P2P_HOST_ERROR';
      roomId: string;
      message: string;
    }
  | {
      type: 'EJS_CONTROLS_UPDATED';
      core: string;
      controls: Record<string, string | number>;
      gamepadControls?: Record<string, string | number>;
    }
  | {
      type: 'EJS_PAUSE_STATE';
      paused: boolean;
      source: 'gamepad' | 'ui' | 'sync';
    };

export function isEmulatorIframeMessage(data: unknown): data is EmulatorIframeMessage {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Record<string, unknown>;
  if (candidate.type === 'retro-emulator:status') {
    return (
      candidate.status === 'checking' ||
      candidate.status === 'loading' ||
      candidate.status === 'ui-mounted' ||
      candidate.status === 'ready'
    );
  }
  if (candidate.type === 'retro-emulator:error') {
    return typeof candidate.message === 'string' && typeof candidate.code === 'string';
  }
  if (candidate.type === 'EJS_READY') {
    return true;
  }
  if (candidate.type === 'EJS_ERROR') {
    return true;
  }
  if (candidate.type === 'EJS_STATE_DATA') {
    return typeof candidate.requestId === 'string' && candidate.buffer instanceof ArrayBuffer;
  }
  if (candidate.type === 'EJS_STATE_LOADED') {
    return typeof candidate.requestId === 'string' && candidate.ok === true;
  }
  if (candidate.type === 'EJS_STATE_ERROR') {
    return typeof candidate.requestId === 'string' && typeof candidate.error === 'string';
  }
  if (candidate.type === 'EJS_ACTIVITY_SAMPLE') {
    return (
      typeof candidate.requestId === 'string' &&
      typeof candidate.hasInputActivity === 'boolean' &&
      typeof candidate.frameHash === 'string'
    );
  }
  if (candidate.type === 'P2P_HOST_READY') {
    return (
      typeof candidate.roomId === 'string' &&
      typeof candidate.hasVideo === 'boolean' &&
      typeof candidate.hasAudio === 'boolean'
    );
  }
  if (candidate.type === 'P2P_HOST_OFFER') {
    return (
      typeof candidate.roomId === 'string' &&
      typeof candidate.slotIndex === 'number' &&
      typeof candidate.sdp === 'object' &&
      candidate.sdp !== null
    );
  }
  if (candidate.type === 'P2P_HOST_ICE') {
    return (
      typeof candidate.roomId === 'string' &&
      typeof candidate.slotIndex === 'number' &&
      typeof candidate.candidate === 'object' &&
      candidate.candidate !== null
    );
  }
  if (candidate.type === 'P2P_HOST_PEER_STATE') {
    return (
      typeof candidate.roomId === 'string' &&
      typeof candidate.slotIndex === 'number' &&
      typeof candidate.state === 'string'
    );
  }
  if (candidate.type === 'P2P_HOST_ERROR') {
    return typeof candidate.roomId === 'string' && typeof candidate.message === 'string';
  }
  if (candidate.type === 'EJS_CONTROLS_UPDATED') {
    return (
      typeof candidate.core === 'string' &&
      typeof candidate.controls === 'object' &&
      candidate.controls !== null
    );
  }
  if (candidate.type === 'EJS_PAUSE_STATE') {
    return (
      typeof candidate.paused === 'boolean' &&
      (candidate.source === 'gamepad' ||
        candidate.source === 'ui' ||
        candidate.source === 'sync')
    );
  }
  return false;
}
