import type { EmulatorCore, RetroGameEntry } from './emulatorConfig';

/**
 * Основной репозиторий базы `libretro-thumbnails` для каждого ядра EmulatorJS.
 * Сохраняется для обратной совместимости; для полного поиска используется `LIBRETRO_THUMBNAIL_REPO_LISTS`.
 */
export const LIBRETRO_THUMBNAIL_REPOS: Record<EmulatorCore, string> = {
  nes: 'Nintendo_-_Nintendo_Entertainment_System',
  snes: 'Nintendo_-_Super_Nintendo_Entertainment_System',
  segaMD: 'Sega_-_Mega_Drive_-_Genesis',
  gb: 'Nintendo_-_Game_Boy',
  gba: 'Nintendo_-_Game_Boy_Advance',
  n64: 'Nintendo_-_Nintendo_64',
  psx: 'Sony_-_PlayStation',
  fbneo: 'SNK_-_Neo_Geo',
  segaSaturn: 'Sega_-_Saturn',
};

/**
 * Список репозиториев `libretro-thumbnails` для каждого ядра.
 * Для `gb` (Game Boy / Color) по умолчанию в приоритете оригинальный GB, затем GBC.
 */
export const LIBRETRO_THUMBNAIL_REPO_LISTS: Record<EmulatorCore, readonly string[]> = {
  nes: ['Nintendo_-_Nintendo_Entertainment_System'],
  snes: ['Nintendo_-_Super_Nintendo_Entertainment_System'],
  segaMD: ['Sega_-_Mega_Drive_-_Genesis'],
  gb: ['Nintendo_-_Game_Boy', 'Nintendo_-_Game_Boy_Color'],
  gba: ['Nintendo_-_Game_Boy_Advance'],
  n64: ['Nintendo_-_Nintendo_64'],
  psx: ['Sony_-_PlayStation'],
  fbneo: ['SNK_-_Neo_Geo'],
  segaSaturn: ['Sega_-_Saturn'],
};

const GBC_FIRST_REPOS: readonly string[] = [
  'Nintendo_-_Game_Boy_Color',
  'Nintendo_-_Game_Boy',
];

const GBC_INDICATOR_RE =
  /\b(GBC|DX|Color|Crystal|Gold|Silver|Shantae|Oracle\s+of\s+(Ages|Seasons))\b|\.gbc\b/i;

const LIBRETRO_BASE_URL = 'https://raw.githubusercontent.com/libretro-thumbnails';

const PRIMARY_REGION_TAGS = ['(USA)', '(USA, Europe)', '(World)'] as const;
const SECONDARY_REGION_TAGS = [
  '(Europe)',
  '(USA, Australia)',
  '(Japan, USA)',
  '(Japan)',
  '(USA) (Rev 1)',
] as const;

const EXISTING_REGION_TAG_RE =
  /\((USA|Europe|Japan|World|Australia|France|Germany|Spain|Italy|Korea|Brazil|Canada|Asia|USA,\s*Europe|USA,\s*Australia|Japan,\s*USA|Europe,\s*Australia)(?:,\s*[A-Za-z]+)*\)/i;

export const MAX_COVER_URL_CANDIDATES = 12;
export const NEGATIVE_COVER_CACHE_TTL_MS = 7 * 60 * 1000;

type CoverLookupGame = Pick<RetroGameEntry, 'title' | 'core' | 'cover' | 'coverName'> & {
  romPath?: string;
};

export interface CoverCacheEntry {
  url: string | null;
  expiresAt: number | null;
}

/**
 * Модульный кэш найденных URL обложек (`string` — успешный URL, `null` — временный негативный кэш с TTL),
 * общий для 3D-полки и 2D-сетки.
 */
export const resolvedCoverUrlCache = new Map<string, CoverCacheEntry>();

export function getCoverCacheKey(game: CoverLookupGame): string {
  return `${game.core}|${game.coverName ?? ''}|${game.title}|${game.cover ?? ''}`;
}

export function getCachedCoverUrl(
  game: CoverLookupGame,
  now: number = Date.now()
): string | null | undefined {
  const key = getCoverCacheKey(game);
  const entry = resolvedCoverUrlCache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt !== null && now >= entry.expiresAt) {
    resolvedCoverUrlCache.delete(key);
    return undefined;
  }
  return entry.url;
}

export function setCachedCoverUrl(
  game: CoverLookupGame,
  url: string | null,
  options?: { isTransientFailure?: boolean; now?: number }
): void {
  const key = getCoverCacheKey(game);
  if (url === null) {
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline || options?.isTransientFailure) {
      return;
    }
    const now = options?.now ?? Date.now();
    resolvedCoverUrlCache.set(key, {
      url: null,
      expiresAt: now + NEGATIVE_COVER_CACHE_TTL_MS,
    });
    return;
  }
  resolvedCoverUrlCache.set(key, { url, expiresAt: null });
}

function getReposForGame(game: CoverLookupGame): readonly string[] {
  if (game.core === 'gb') {
    const probeText = `${game.coverName ?? ''} ${game.title} ${game.romPath ?? ''}`;
    if (GBC_INDICATOR_RE.test(probeText)) {
      return GBC_FIRST_REPOS;
    }
  }
  return LIBRETRO_THUMBNAIL_REPO_LISTS[game.core];
}

/**
 * Заменяет запрещённые в именах файлов libretro-thumbnails спецсимволы на `_`.
 */
export function sanitizeLibretroName(rawTitle: string): string {
  return rawTitle.trim().replace(/[&*/:`<>?\\|]/g, '_');
}

function buildLibretroBoxartUrl(repo: string, name: string): string {
  return `${LIBRETRO_BASE_URL}/${repo}/master/Named_Boxarts/${encodeURIComponent(
    sanitizeLibretroName(name)
  )}.png`;
}

function moveLeadingArticleThe(title: string): string {
  if (!/^The\s+/i.test(title)) {
    return title;
  }
  const rest = title.replace(/^The\s+/i, '').trim();
  if (!rest) return title;

  const dashIdx = rest.indexOf(' - ');
  if (dashIdx > 0) {
    return `${rest.slice(0, dashIdx)}, The${rest.slice(dashIdx)}`;
  }

  const colonIdx = rest.indexOf(':');
  if (colonIdx > 0) {
    return `${rest.slice(0, colonIdx).trim()}, The - ${rest.slice(colonIdx + 1).trim()}`;
  }

  return `${rest}, The`;
}

function normalizeSpecialTokens(title: string): string {
  return title
    .replace(/\bvs\.\s*/gi, 'vs ')
    .replace(/\s*\/\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function replaceAmpersandWithDash(title: string): string {
  return title
    .replace(/\s*&\s*/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Генерирует упорядоченный список No-Intro вариантов названия игры (без дубликатов и без сырого `:`):
 * 1. Замена `:` на ` - ` и перенос начального артикля `The ` -> `, The` (перед разделителем или в конец).
 * 2. Нормализация `vs.` -> `vs`, ` / ` -> ` `, ` & ` -> ` - `.
 * 3. Вариант без переноса `The ` (если применимо).
 */
export function buildNoIntroTitleVariants(baseTitle: string): string[] {
  const trimmed = baseTitle.trim().replace(/\s+/g, ' ');
  if (!trimmed) return [];

  const variants: string[] = [];
  const seen = new Set<string>();
  const push = (value: string) => {
    const normalized = value.trim().replace(/\s+/g, ' ');
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      variants.push(normalized);
    }
  };

  const colonToDash = trimmed.replace(/\s*:\s*/g, ' - ').replace(/\s+/g, ' ').trim();
  const withTheMoved = moveLeadingArticleThe(colonToDash);

  // 1. Most likely No-Intro canonical form: `, The` + ` - ` + normalized `vs`/`/`
  push(normalizeSpecialTokens(withTheMoved));
  push(withTheMoved);

  // 2. Ampersand-as-dash variant (e.g. `Spider-Man & Venom: Maximum Carnage` -> `Spider-Man - Venom - Maximum Carnage`)
  if (withTheMoved.includes('&')) {
    push(normalizeSpecialTokens(replaceAmpersandWithDash(withTheMoved)));
    push(replaceAmpersandWithDash(withTheMoved));
  }

  // 3. Variant keeping leading `The ` if present, with `:` -> ` - `
  push(normalizeSpecialTokens(colonToDash));
  push(colonToDash);
  if (colonToDash.includes('&')) {
    push(normalizeSpecialTokens(replaceAmpersandWithDash(colonToDash)));
  }

  // Do NOT push raw `trimmed` when it contains `:` (libretro-thumbnails uses ` - `, never `_ ` from raw `:`)
  if (!trimmed.includes(':')) {
    push(trimmed);
  }

  return variants;
}

/**
 * Строит базовый URL обложки игры:
 * - если в конфиге игры указано своё поле `cover`, возвращает его в приоритете;
 * - иначе использует `coverName` (если задано — например, для Neo Geo) или `title`
 *   и строит URL из базы `libretro-thumbnails` на GitHub:
 *   `https://raw.githubusercontent.com/libretro-thumbnails/{Repo}/master/Named_Boxarts/{SanitizedName}.png`
 */
export function getCoverUrl(game: CoverLookupGame): string {
  const customCover = typeof game.cover === 'string' ? game.cover.trim() : '';
  if (customCover) {
    return customCover;
  }
  const repo = LIBRETRO_THUMBNAIL_REPOS[game.core];
  const lookupName =
    typeof game.coverName === 'string' && game.coverName.trim()
      ? game.coverName.trim()
      : game.title;
  return buildLibretroBoxartUrl(repo, lookupName);
}

/**
 * Возвращает упорядоченный и ограниченный по длине список URL-кандидатов для загрузки обложки:
 * 1) Пользовательское поле `cover` (если задано).
 * 2) Приоритетные No-Intro / Redump / FBNeo варианты по `coverName` и `title`
 *    с дедупликацией и лимитом кандидатов для предотвращения шторма 404.
 */
export function getCoverUrlCandidates(game: CoverLookupGame): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const pushUnique = (url: string): boolean => {
    if (urls.length >= MAX_COVER_URL_CANDIDATES) return false;
    if (url && !seen.has(url)) {
      seen.add(url);
      urls.push(url);
    }
    return urls.length < MAX_COVER_URL_CANDIDATES;
  };

  const customCover = typeof game.cover === 'string' ? game.cover.trim() : '';
  if (customCover) {
    pushUnique(customCover);
  }

  const repos = getReposForGame(game);
  const lookupSeeds: string[] = [];
  const pushSeed = (value: string | undefined) => {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (trimmed && !lookupSeeds.includes(trimmed)) {
      lookupSeeds.push(trimmed);
    }
  };

  // Prioritize explicit `coverName` (e.g. full Neo Geo / Saturn title) before display `title`
  pushSeed(game.coverName);
  pushSeed(game.title);

  if (lookupSeeds.length === 0) {
    return urls;
  }

  // Neo Geo (`SNK_-_Neo_Geo`) often stores boxarts without regional tags or with `(World)` / `(Japan)`
  const preferUntaggedFirst = game.core === 'fbneo';

  for (const rawSeed of lookupSeeds) {
    if (urls.length >= MAX_COVER_URL_CANDIDATES) break;

    // Strip Russian demo hint like "(пример NES)" if present
    const cleanTitle = rawSeed.replace(/\s*\(пример[^)]*\)\s*/gi, '').trim() || rawSeed;
    const regionMatch = EXISTING_REGION_TAG_RE.exec(cleanTitle);

    if (regionMatch && typeof regionMatch.index === 'number') {
      const titlePart = cleanTitle.slice(0, regionMatch.index).trim();
      const suffixPart = cleanTitle.slice(regionMatch.index).trim();
      const titleVariants = titlePart ? buildNoIntroTitleVariants(titlePart) : [];

      for (const variant of titleVariants) {
        const combined = `${variant} ${suffixPart}`;
        for (const repo of repos) {
          if (!pushUnique(buildLibretroBoxartUrl(repo, combined))) return urls;
        }
      }
      if (!cleanTitle.includes(':') || titleVariants.length === 0) {
        for (const repo of repos) {
          if (!pushUnique(buildLibretroBoxartUrl(repo, cleanTitle))) return urls;
        }
      }
    } else {
      const titleVariants = buildNoIntroTitleVariants(cleanTitle);
      const topVariants = titleVariants.slice(0, 2);
      const primaryVariant = titleVariants[0];

      if (preferUntaggedFirst) {
        for (const variant of topVariants) {
          for (const repo of repos) {
            if (!pushUnique(buildLibretroBoxartUrl(repo, variant))) return urls;
          }
        }
      }

      // 1. Primary regional tags across top canonical variants (highest hit rate in No-Intro / Redump)
      for (const variant of topVariants) {
        for (const tag of PRIMARY_REGION_TAGS) {
          const tagged = `${variant} ${tag}`;
          for (const repo of repos) {
            if (!pushUnique(buildLibretroBoxartUrl(repo, tagged))) return urls;
          }
        }
      }

      // 2. Secondary regional tags strictly for the top canonical variant
      if (primaryVariant) {
        for (const tag of SECONDARY_REGION_TAGS) {
          const tagged = `${primaryVariant} ${tag}`;
          for (const repo of repos) {
            if (!pushUnique(buildLibretroBoxartUrl(repo, tagged))) return urls;
          }
        }
      }

      // 3. Fallback without regional tag for top canonical variant
      if (!preferUntaggedFirst && primaryVariant) {
        for (const repo of repos) {
          if (!pushUnique(buildLibretroBoxartUrl(repo, primaryVariant))) return urls;
        }
      }
    }
  }

  return urls;
}
