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
 * Для `gb` (Game Boy / Color) ищем в обоих репозиториях: GBC и оригинальном GB.
 */
export const LIBRETRO_THUMBNAIL_REPO_LISTS: Record<EmulatorCore, readonly string[]> = {
  nes: ['Nintendo_-_Nintendo_Entertainment_System'],
  snes: ['Nintendo_-_Super_Nintendo_Entertainment_System'],
  segaMD: ['Sega_-_Mega_Drive_-_Genesis'],
  gb: ['Nintendo_-_Game_Boy_Color', 'Nintendo_-_Game_Boy'],
  gba: ['Nintendo_-_Game_Boy_Advance'],
  n64: ['Nintendo_-_Nintendo_64'],
  psx: ['Sony_-_PlayStation'],
  fbneo: ['SNK_-_Neo_Geo'],
  segaSaturn: ['Sega_-_Saturn'],
};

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

type CoverLookupGame = Pick<RetroGameEntry, 'title' | 'core' | 'cover' | 'coverName'>;

/**
 * Модульный кэш найденных URL обложек (`string` — успешный URL, `null` — обложка не найдена),
 * общий для 3D-полки и 2D-сетки.
 */
export const resolvedCoverUrlCache = new Map<string, string | null>();

export function getCoverCacheKey(game: CoverLookupGame): string {
  return `${game.core}|${game.coverName ?? ''}|${game.title}|${game.cover ?? ''}`;
}

export function getCachedCoverUrl(game: CoverLookupGame): string | null | undefined {
  return resolvedCoverUrlCache.get(getCoverCacheKey(game));
}

export function setCachedCoverUrl(game: CoverLookupGame, url: string | null): void {
  resolvedCoverUrlCache.set(getCoverCacheKey(game), url);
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
 * Генерирует упорядоченный список No-Intro вариантов названия игры (без дубликатов):
 * 1. Замена `:` на ` - ` и перенос начального артикля `The ` -> `, The` (перед разделителем или в конец).
 * 2. Нормализация `vs.` -> `vs`, ` / ` -> ` `, ` & ` -> ` - `.
 * 3. Исходное название (fallback через `sanitizeLibretroName`).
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

  // 4. Raw original title fallback (e.g. sanitized via `_`)
  push(trimmed);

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
 * Возвращает упорядоченный список URL-кандидатов для загрузки обложки:
 * 1) Пользовательское поле `cover` (если задано).
 * 2) No-Intro / Redump / FBNeo варианты по `coverName` (если задано) и `title`
 *    по всем репозиториям ядра (`gb` -> GBC + GB, `fbneo` -> `SNK_-_Neo_Geo`, `segaSaturn` -> `Sega_-_Saturn`).
 */
export function getCoverUrlCandidates(game: CoverLookupGame): string[] {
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

  const repos = LIBRETRO_THUMBNAIL_REPO_LISTS[game.core];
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
          pushUnique(buildLibretroBoxartUrl(repo, combined));
        }
      }
      for (const repo of repos) {
        pushUnique(buildLibretroBoxartUrl(repo, cleanTitle));
      }
    } else {
      const titleVariants = buildNoIntroTitleVariants(cleanTitle);

      if (preferUntaggedFirst) {
        for (const variant of titleVariants) {
          for (const repo of repos) {
            pushUnique(buildLibretroBoxartUrl(repo, variant));
          }
        }
      }

      // 1. Primary regional tags first (highest hit rate in No-Intro / Redump)
      for (const variant of titleVariants) {
        for (const tag of PRIMARY_REGION_TAGS) {
          const tagged = `${variant} ${tag}`;
          for (const repo of repos) {
            pushUnique(buildLibretroBoxartUrl(repo, tagged));
          }
        }
      }

      // 2. Secondary regional tags (important for Japan-only Saturn titles like Radiant Silvergun)
      for (const variant of titleVariants) {
        for (const tag of SECONDARY_REGION_TAGS) {
          const tagged = `${variant} ${tag}`;
          for (const repo of repos) {
            pushUnique(buildLibretroBoxartUrl(repo, tagged));
          }
        }
      }

      // 3. Fallback without regional tag
      if (!preferUntaggedFirst) {
        for (const variant of titleVariants) {
          for (const repo of repos) {
            pushUnique(buildLibretroBoxartUrl(repo, variant));
          }
        }
      }
    }

    if (rawSeed !== cleanTitle) {
      for (const repo of repos) {
        pushUnique(buildLibretroBoxartUrl(repo, rawSeed));
      }
    }
  }

  return urls;
}
