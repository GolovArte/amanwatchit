import type { MangaDexSearchResultDTO } from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';

const MANGADEX_API_BASE = 'https://api.mangadex.org';
const MANGADEX_IMAGE_BASE = '/img/mangadex';
const MANGADEX_USER_AGENT = 'WatchlistWheelClub/1.0 (+https://watchlistwheel.local)';
const DEFAULT_CACHE_TTL_MS = 12 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 8000;
const MAX_RETRIES = 3;
const MAX_CACHE_ENTRIES = 200;

const MANGADEX_UUID_RE =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const SAFE_COVER_FILENAME_RE = /^[a-zA-Z0-9._-]{1,128}$/;

const MANGADEX_GENRE_RU_MAP: Record<string, string> = {
  Action: 'Экшен',
  Adventure: 'Приключения',
  Comedy: 'Комедия',
  Crime: 'Криминал',
  Drama: 'Драма',
  Fantasy: 'Фэнтези',
  Historical: 'История',
  Horror: 'Ужасы',
  Isekai: 'Исекай',
  Mecha: 'Меха',
  Medical: 'Медицина',
  Mystery: 'Детектив',
  Philosophical: 'Философия',
  Psychological: 'Психология',
  Romance: 'Романтика',
  'Sci-Fi': 'Фантастика',
  'Slice of Life': 'Повседневность',
  Sports: 'Спорт',
  Superhero: 'Супергероика',
  Thriller: 'Триллер',
  Tragedy: 'Трагедия',
  Supernatural: 'Мистика',
  MartialArts: 'Боевые искусства',
  'Martial Arts': 'Боевые искусства',
  'School Life': 'Школа',
  Demons: 'Демоны',
  Magic: 'Магия',
  Military: 'Военное',
  Music: 'Музыка',
  PostApocalyptic: 'Постапокалипсис',
  'Post-Apocalyptic': 'Постапокалипсис',
  Survival: 'Выживание',
  Vampires: 'Вампиры',
};

const MANGADEX_STATUS_RU_MAP: Record<string, string> = {
  ongoing: 'Выходит',
  completed: 'Завершена',
  hiatus: 'Пауза',
  cancelled: 'Отменена',
};

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface RawMangaDexRelationship {
  id?: string;
  type?: string;
  attributes?: {
    fileName?: string;
    name?: string;
  };
}

interface RawMangaDexTag {
  attributes?: {
    group?: string;
    name?: Record<string, string>;
  };
}

interface RawMangaDexManga {
  id?: string;
  attributes?: {
    title?: Record<string, string>;
    altTitles?: Array<Record<string, string>>;
    description?: Record<string, string>;
    year?: number | null;
    status?: string | null;
    contentRating?: string | null;
    lastVolume?: string | null;
    lastChapter?: string | null;
    tags?: RawMangaDexTag[];
  };
  relationships?: RawMangaDexRelationship[];
}

export interface MangaDexClientOptions {
  fetchFn?: typeof fetch;
  cacheTtlMs?: number;
  timeoutMs?: number;
  retryBaseDelayMs?: number;
  nowFn?: () => number;
}

function setBoundedCache<K, V>(cache: Map<K, CacheEntry<V>>, key: K, value: CacheEntry<V>): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, value);
}

function sanitizeQuery(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

function cleanDescription(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned ? cleaned.slice(0, 3000) : null;
}

function pickLocalizedValue(
  map: Record<string, string> | undefined,
  preferredKeys: string[]
): string | null {
  if (!map || typeof map !== 'object') return null;
  for (const key of preferredKeys) {
    const val = map[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  for (const val of Object.values(map)) {
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return null;
}

function pickAltTitle(
  altTitles: Array<Record<string, string>> | undefined,
  keys: string[]
): string | null {
  if (!Array.isArray(altTitles)) return null;
  for (const key of keys) {
    for (const entry of altTitles) {
      const val = entry?.[key];
      if (typeof val === 'string' && val.trim()) {
        return val.trim();
      }
    }
  }
  return null;
}

function mapRawMangaDex(raw: RawMangaDexManga): MangaDexSearchResultDTO | null {
  const id = typeof raw.id === 'string' ? raw.id.trim().toLowerCase() : '';
  if (!MANGADEX_UUID_RE.test(id)) return null;

  const attrs = raw.attributes ?? {};
  const ruPrimary =
    (typeof attrs.title?.ru === 'string' && attrs.title.ru.trim()) ||
    pickAltTitle(attrs.altTitles, ['ru']) ||
    null;
  const enOrFallback =
    pickLocalizedValue(attrs.title, ['en', 'ja-ro', 'ja']) ||
    pickAltTitle(attrs.altTitles, ['en', 'ja-ro', 'ja']) ||
    `MangaDex #${id.slice(0, 8)}`;

  const name = (ruPrimary || enOrFallback).slice(0, 200);
  const originalCandidate =
    pickLocalizedValue(attrs.title, ['en', 'ja-ro', 'ja']) ||
    pickAltTitle(attrs.altTitles, ['ja-ro', 'en', 'ja']);
  const originalName =
    originalCandidate && originalCandidate.toLowerCase() !== name.toLowerCase()
      ? originalCandidate.slice(0, 200)
      : null;

  const overview = cleanDescription(
    pickLocalizedValue(attrs.description, ['ru', 'en'])
  );

  const relationships = Array.isArray(raw.relationships) ? raw.relationships : [];
  const coverRel = relationships.find(
    (rel) =>
      rel?.type === 'cover_art' &&
      typeof rel.attributes?.fileName === 'string' &&
      SAFE_COVER_FILENAME_RE.test(rel.attributes.fileName.trim()) &&
      !rel.attributes.fileName.includes('..')
  );
  const coverFileName = coverRel?.attributes?.fileName?.trim() ?? null;
  const posterUrl = coverFileName
    ? `${MANGADEX_IMAGE_BASE}/${id}/${coverFileName}.512.jpg`
    : null;

  const authors = Array.from(
    new Set(
      relationships
        .filter((rel) => rel?.type === 'author' || rel?.type === 'artist')
        .map((rel) => (typeof rel.attributes?.name === 'string' ? rel.attributes.name.trim() : ''))
        .filter(Boolean)
    )
  ).slice(0, 8);

  const genres = Array.isArray(attrs.tags)
    ? Array.from(
        new Set(
          attrs.tags
            .filter((tag) => tag?.attributes?.group === 'genre' || tag?.attributes?.group === 'theme')
            .map((tag) => {
              const ru = tag.attributes?.name?.ru?.trim();
              if (ru) return ru;
              const en = tag.attributes?.name?.en?.trim();
              if (!en) return '';
              return MANGADEX_GENRE_RU_MAP[en] ?? en;
            })
            .filter(Boolean)
        )
      ).slice(0, 10)
    : [];

  const year =
    typeof attrs.year === 'number' && Number.isInteger(attrs.year) && attrs.year >= 1900 && attrs.year <= 2100
      ? attrs.year
      : null;

  const statusKey = typeof attrs.status === 'string' ? attrs.status.trim().toLowerCase() : '';
  const publicationStatus = statusKey ? MANGADEX_STATUS_RU_MAP[statusKey] ?? statusKey : null;

  const lastVolume =
    typeof attrs.lastVolume === 'string' && attrs.lastVolume.trim()
      ? attrs.lastVolume.trim().slice(0, 20)
      : null;
  const lastChapter =
    typeof attrs.lastChapter === 'string' && attrs.lastChapter.trim()
      ? attrs.lastChapter.trim().slice(0, 20)
      : null;

  return {
    mangadex_id: id,
    media_type: 'manga',
    name,
    original_name: originalName,
    overview,
    poster_url: posterUrl,
    backdrop_url: posterUrl,
    release_date: year ? `${year}-01-01` : null,
    genres,
    authors,
    publication_status: publicationStatus,
    content_rating: typeof attrs.contentRating === 'string' ? attrs.contentRating : null,
    last_volume: lastVolume,
    last_chapter: lastChapter,
    mangadex_url: `https://mangadex.org/title/${id}`,
  };
}

export class MangaDexClient {
  private readonly fetchFn: typeof fetch;
  private readonly cacheTtlMs: number;
  private readonly timeoutMs: number;
  private readonly retryBaseDelayMs: number;
  private readonly nowFn: () => number;
  private readonly searchCache = new Map<string, CacheEntry<MangaDexSearchResultDTO[]>>();
  private readonly detailCache = new Map<string, CacheEntry<MangaDexSearchResultDTO>>();

  constructor(options: MangaDexClientOptions = {}) {
    this.fetchFn = options.fetchFn ?? fetch;
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 300;
    this.nowFn = options.nowFn ?? (() => Date.now());
  }

  public isConfigured(): boolean {
    return true;
  }

  private async requestJson<T>(url: string): Promise<T> {
    let lastError: unknown;

    for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const response = await this.fetchFn(url, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'User-Agent': MANGADEX_USER_AGENT,
          },
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (response.ok) {
          return (await response.json()) as T;
        }

        if (response.status === 404) {
          throw new AppError(404, 'Манга не найдена в базе MangaDex.');
        }

        if (response.status === 429 || response.status >= 500) {
          lastError = new AppError(
            502,
            `Временная ошибка MangaDex (HTTP ${response.status}). Повторите позже.`
          );
          if (attempt < MAX_RETRIES - 1) {
            const delay = this.retryBaseDelayMs * Math.pow(2, attempt);
            await new Promise((resolve) => setTimeout(resolve, delay));
            continue;
          }
          throw lastError;
        }

        throw new AppError(502, `Ошибка запроса к MangaDex (HTTP ${response.status}).`);
      } catch (err: unknown) {
        clearTimeout(timeoutId);
        if (err instanceof AppError) {
          if (err.statusCode === 502 && attempt < MAX_RETRIES - 1 && err === lastError) {
            continue;
          }
          throw err;
        }
        lastError = err;
        if (attempt < MAX_RETRIES - 1) {
          const delay = this.retryBaseDelayMs * Math.pow(2, attempt);
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }
        throw new AppError(
          504,
          'Не удалось связаться с MangaDex по таймауту. Попробуйте позже или введите тайтл вручную.'
        );
      }
    }

    throw lastError instanceof AppError
      ? lastError
      : new AppError(502, 'Не удалось получить данные от MangaDex.');
  }

  public async searchManga(query: string): Promise<MangaDexSearchResultDTO[]> {
    const cleanQuery = sanitizeQuery(query);
    if (cleanQuery.length < 2) {
      throw new AppError(400, 'Введите минимум 2 символа для поиска манги.');
    }

    const cacheKey = cleanQuery.toLowerCase();
    const cached = this.searchCache.get(cacheKey);
    if (cached && cached.expiresAt > this.nowFn()) {
      return cached.value;
    }

    const params = new URLSearchParams();
    params.set('title', cleanQuery);
    params.set('limit', '30');
    params.append('includes[]', 'cover_art');
    params.append('includes[]', 'author');
    params.append('includes[]', 'artist');
    params.append('contentRating[]', 'safe');
    params.append('contentRating[]', 'suggestive');
    params.append('contentRating[]', 'erotica');
    params.append('contentRating[]', 'pornographic');
    params.set('order[relevance]', 'desc');

    const payload = await this.requestJson<{ data?: RawMangaDexManga[] }>(
      `${MANGADEX_API_BASE}/manga?${params.toString()}`
    );

    const items = Array.isArray(payload.data)
      ? payload.data
          .map(mapRawMangaDex)
          .filter((item): item is MangaDexSearchResultDTO => item !== null)
      : [];

    setBoundedCache(this.searchCache, cacheKey, {
      value: items,
      expiresAt: this.nowFn() + this.cacheTtlMs,
    });

    return items;
  }

  public async fetchMangaDetails(mangadexId: string): Promise<MangaDexSearchResultDTO> {
    const cleanId = typeof mangadexId === 'string' ? mangadexId.trim().toLowerCase() : '';
    if (!MANGADEX_UUID_RE.test(cleanId)) {
      throw new AppError(400, 'Некорректный идентификатор MangaDex.');
    }

    const cached = this.detailCache.get(cleanId);
    if (cached && cached.expiresAt > this.nowFn()) {
      return cached.value;
    }

    const params = new URLSearchParams();
    params.append('includes[]', 'cover_art');
    params.append('includes[]', 'author');
    params.append('includes[]', 'artist');

    const payload = await this.requestJson<{ data?: RawMangaDexManga }>(
      `${MANGADEX_API_BASE}/manga/${cleanId}?${params.toString()}`
    );

    const mapped = payload.data ? mapRawMangaDex(payload.data) : null;
    if (!mapped) {
      throw new AppError(404, 'Манга не найдена в базе MangaDex.');
    }

    setBoundedCache(this.detailCache, cleanId, {
      value: mapped,
      expiresAt: this.nowFn() + this.cacheTtlMs,
    });

    return mapped;
  }
}
