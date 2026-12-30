import type { EmulatorCore, RetroGameEntry } from './emulatorConfig';

/**
 * Соответствие ядер EmulatorJS названиям репозиториев базы `libretro-thumbnails` на GitHub.
 */
export const LIBRETRO_THUMBNAIL_REPOS: Record<EmulatorCore, string> = {
  nes: 'Nintendo_-_Nintendo_Entertainment_System',
  snes: 'Nintendo_-_Super_Nintendo_Entertainment_System',
  segaMD: 'Sega_-_Mega_Drive_-_Genesis',
  gb: 'Nintendo_-_Game_Boy',
  gba: 'Nintendo_-_Game_Boy_Advance',
  psx: 'Sony_-_PlayStation',
};

const LIBRETRO_BASE_URL = 'https://raw.githubusercontent.com/libretro-thumbnails';

/**
 * Заменяет запрещённые в именах файлов libretro-thumbnails спецсимволы на `_`.
 */
export function sanitizeLibretroName(rawTitle: string): string {
  return rawTitle.trim().replace(/[&*/:`<>?\\|]/g, '_');
}

/**
 * Строит URL обложки игры:
 * - если в конфиге игры указано своё поле `cover`, возвращает его в приоритете;
 * - иначе строит URL из базы `libretro-thumbnails` на GitHub:
 *   `https://raw.githubusercontent.com/libretro-thumbnails/{Repo}/master/Named_Boxarts/{SanitizedName}.png`
 */
export function getCoverUrl(
  game: Pick<RetroGameEntry, 'title' | 'core' | 'cover'>
): string {
  const customCover = typeof game.cover === 'string' ? game.cover.trim() : '';
  if (customCover) {
    return customCover;
  }
  const repo = LIBRETRO_THUMBNAIL_REPOS[game.core];
  const sanitized = sanitizeLibretroName(game.title);
  return `${LIBRETRO_BASE_URL}/${repo}/master/Named_Boxarts/${encodeURIComponent(sanitized)}.png`;
}

/**
 * Возвращает упорядоченный список URL-кандидатов для загрузки обложки:
 * 1) Пользовательское поле `cover` (если задано) или точный URL `getCoverUrl(game)`.
 * 2) Если в названии нет регионального тега `(USA)`/`(Europe)`/`(World)`/`(Japan)`,
 *    добавляет популярные региональные варианты (а также очищает пометку `(пример ...)`),
 *    чтобы база `libretro-thumbnails` находила обложку даже для коротких названий.
 */
export function getCoverUrlCandidates(
  game: Pick<RetroGameEntry, 'title' | 'core' | 'cover'>
): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const pushUnique = (url: string) => {
    if (url && !seen.has(url)) {
      seen.add(url);
      urls.push(url);
    }
  };

  const customCover = typeof game.cover === 'string' ? game.cover.trim() : '';
  if (customCover) {
    pushUnique(customCover);
  }

  const repo = LIBRETRO_THUMBNAIL_REPOS[game.core];
  const buildLibretroUrl = (name: string) =>
    `${LIBRETRO_BASE_URL}/${repo}/master/Named_Boxarts/${encodeURIComponent(sanitizeLibretroName(name))}.png`;

  const rawTitle = game.title.trim();
  if (rawTitle) {
    pushUnique(buildLibretroUrl(rawTitle));

    // Strip Russian demo hint like "(пример NES)" if present
    const withoutDemoHint = rawTitle.replace(/\s*\(пример[^)]*\)\s*/gi, '').trim();
    if (withoutDemoHint && withoutDemoHint !== rawTitle) {
      pushUnique(buildLibretroUrl(withoutDemoHint));
    }

    const baseTitle = withoutDemoHint || rawTitle;
    const hasRegionTag = /\((USA|Europe|Japan|World|USA,\s*Europe|Japan,\s*USA)\)/i.test(baseTitle);
    if (!hasRegionTag && baseTitle) {
      pushUnique(buildLibretroUrl(`${baseTitle} (USA)`));
      pushUnique(buildLibretroUrl(`${baseTitle} (World)`));
      pushUnique(buildLibretroUrl(`${baseTitle} (USA, Europe)`));
      pushUnique(buildLibretroUrl(`${baseTitle} (Japan, USA)`));
      pushUnique(buildLibretroUrl(`${baseTitle} (Europe)`));
      pushUnique(buildLibretroUrl(`${baseTitle} (Japan)`));
    }
  }

  return urls;
}
