export type EmulatorCore = 'nes' | 'snes' | 'segaMD' | 'gb' | 'gba' | 'psx';

export type RetroPlatform =
  | 'NES'
  | 'SNES'
  | 'Sega Mega Drive'
  | 'Game Boy / Color'
  | 'GBA'
  | 'PS1';

export interface RetroGameEntry {
  id: string;
  title: string;
  platform: RetroPlatform;
  core: EmulatorCore;
  /**
   * Путь к ROM на вашем сервере (должен начинаться с `/`).
   * - Картриджные консоли (NES, SNES, Sega Mega Drive, GB/GBC, GBA): формат `.zip`
   * - CD-образы (PS1): строго формат `.chd` (не `.zip`)
   */
  romPath: string;
  /** Необязательная обложка игры (например, `/roms/covers/mario.webp`). */
  cover?: string;
  /** Необязательный размер файла в мегабайтах для отображения на карточке. */
  sizeMB?: number;
  /** Необязательный путь к BIOS на сервере (например, `/roms/bios/scph5501.bin` для PS1). */
  biosPath?: string;
  /** Необязательный год релиза. */
  year?: number;
  /** Необязательное краткое описание. */
  description?: string;
}

/**
 * Путь к данным EmulatorJS (EJS_pathtodata).
 *
 * Для превью используется официальный CDN:
 *   'https://cdn.emulatorjs.org/stable/data/'
 *
 * Переключение на локальную папку для продакшена:
 * 1. Разместите распакованную папку `data/` из релиза EmulatorJS в `public/static/emulatorjs/data/`.
 * 2. Замените значение константы ниже на:
 *      export const EMULATOR_DATA_PATH = '/static/emulatorjs/data/';
 * 3. Для тяжёлых ядер (PS1 / N64) включите заголовки:
 *      Cross-Origin-Opener-Policy: same-origin
 *      Cross-Origin-Embedder-Policy: require-corp
 *    ТОЛЬКО для маршрута `/emulator/` (подробная инструкция в README.md и server.ts).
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
  'psx',
] as const;

export interface RetroPlatformMeta {
  platform: RetroPlatform;
  shortLabel: string;
  core: EmulatorCore;
  expectedExt: '.zip' | '.chd';
  mediaLabel: string;
  accentHex: string;
  aspectHint: '4:3' | '3:2' | '10:9';
  controlsSummary: string;
}

export const RETRO_PLATFORMS: readonly RetroPlatformMeta[] = [
  {
    platform: 'NES',
    shortLabel: 'NES',
    core: 'nes',
    expectedExt: '.zip',
    mediaLabel: 'Картридж · ZIP',
    accentHex: '#E5BC6B',
    aspectHint: '4:3',
    controlsSummary: 'Крестовина, A / B, Start, Select',
  },
  {
    platform: 'SNES',
    shortLabel: 'SNES',
    core: 'snes',
    expectedExt: '.zip',
    mediaLabel: 'Картридж · ZIP',
    accentHex: '#A78BFA',
    aspectHint: '4:3',
    controlsSummary: 'Крестовина, A / B / X / Y, L / R, Start, Select',
  },
  {
    platform: 'Sega Mega Drive',
    shortLabel: 'Sega MD',
    core: 'segaMD',
    expectedExt: '.zip',
    mediaLabel: 'Картридж · ZIP',
    accentHex: '#60A5FA',
    aspectHint: '4:3',
    controlsSummary: 'Крестовина, A / B / C (X / Y / Z), Start',
  },
  {
    platform: 'Game Boy / Color',
    shortLabel: 'GB / GBC',
    core: 'gb',
    expectedExt: '.zip',
    mediaLabel: 'Картридж · ZIP',
    accentHex: '#34D399',
    aspectHint: '10:9',
    controlsSummary: 'Крестовина, A / B, Start, Select',
  },
  {
    platform: 'GBA',
    shortLabel: 'GBA',
    core: 'gba',
    expectedExt: '.zip',
    mediaLabel: 'Картридж · ZIP',
    accentHex: '#38BDF8',
    aspectHint: '3:2',
    controlsSummary: 'Крестовина, A / B, L / R, Start, Select',
  },
  {
    platform: 'PS1',
    shortLabel: 'PS1',
    core: 'psx',
    expectedExt: '.chd',
    mediaLabel: 'CD-образ · CHD',
    accentHex: '#FB7185',
    aspectHint: '4:3',
    controlsSummary: 'Крестовина / стики, ✕ ○ □ △, L1/L2/R1/R2, Start, Select',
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
  return core === 'psx' ? '.chd' : '.zip';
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
  romPath: string
): { ok: true } | { ok: false; reason: string } {
  if (!isSafeRelativeAssetPath(romPath)) {
    return {
      ok: false,
      reason: 'Некорректный путь к файлу игры. Укажите локальный путь на сервере, начинающийся с «/».',
    };
  }
  const cleanPath = romPath.split(/[?#]/)[0].toLowerCase();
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
  return { ok: true };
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
  params.set('game', game.romPath);
  params.set('title', game.title);
  if (game.biosPath && isSafeRelativeAssetPath(game.biosPath)) {
    params.set('bios', game.biosPath);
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
    const haystack = `${game.title} ${game.platform} ${game.description ?? ''}`.toLowerCase();
    return haystack.includes(normalizedQuery);
  });
}

export type EmulatorIframeMessage =
  | {
      type: 'retro-emulator:status';
      status: 'checking' | 'loading' | 'ready';
      detail?: string;
    }
  | {
      type: 'retro-emulator:error';
      code: 'invalid_params' | 'rom_not_found' | 'rom_invalid_type' | 'loader_failed' | 'runtime_error';
      message: string;
    };

export function isEmulatorIframeMessage(data: unknown): data is EmulatorIframeMessage {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Record<string, unknown>;
  if (candidate.type === 'retro-emulator:status') {
    return (
      candidate.status === 'checking' ||
      candidate.status === 'loading' ||
      candidate.status === 'ready'
    );
  }
  if (candidate.type === 'retro-emulator:error') {
    return typeof candidate.message === 'string' && typeof candidate.code === 'string';
  }
  return false;
}
