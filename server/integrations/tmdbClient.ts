import type { TmdbSearchResultDTO } from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const TMDB_IMAGE_BASE = '/img/tmdb';
const DEFAULT_CACHE_TTL_MS = 12 * 60 * 1000; // 12 minutes
const DEFAULT_TIMEOUT_MS = 8000;
const MAX_RETRIES = 3;
const MAX_CACHE_ENTRIES = 200;
const MAX_QUERY_LENGTH = 100;
const TMDB_IMAGE_PATH_RE = /^\/[a-zA-Z0-9._-]{1,128}$/;

function sanitizeTmdbImagePath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return TMDB_IMAGE_PATH_RE.test(trimmed) ? trimmed : null;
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

const TMDB_GENRE_MAP: Record<number, string> = {
  28: 'Боевик',
  12: 'Приключения',
  16: 'Мультфильм',
  35: 'Комедия',
  80: 'Криминал',
  99: 'Документальный',
  18: 'Драма',
  10751: 'Семейный',
  14: 'Фэнтези',
  36: 'История',
  27: 'Ужасы',
  10402: 'Музыка',
  9648: 'Детектив',
  10749: 'Мелодрама',
  878: 'Фантастика',
  10770: 'Телефильм',
  53: 'Триллер',
  10752: 'Военный',
  37: 'Вестерн',
  10759: 'Боевик и приключения',
  10762: 'Детский',
  10763: 'Новости',
  10764: 'Реалити-шоу',
  10765: 'Фантастика и фэнтези',
  10766: 'Мыльная опера',
  10767: 'Ток-шоу',
  10768: 'Война и политика',
};

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface TmdbTitleDetailRecord {
  tmdb_id: number;
  media_type: 'movie' | 'tv';
  name: string;
  original_name: string | null;
  overview: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  release_date: string | null;
  tmdb_rating: number | null;
  imdb_id: string | null;
  genres: string[];
  raw_payload: Record<string, unknown>;
}

export interface TmdbClientOptions {
  apiToken?: string;
  apiKey?: string;
  fetchFn?: typeof fetch;
  cacheTtlMs?: number;
  timeoutMs?: number;
  retryBaseDelayMs?: number;
}

interface RawTmdbSearchItem {
  id?: number;
  media_type?: string;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  genre_ids?: number[];
}

interface RawTmdbDetailResponse {
  id?: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  imdb_id?: string | null;
  external_ids?: { imdb_id?: string | null };
  genres?: Array<{ id: number; name: string }>;
}

/**
 * Server-side TMDB REST client with timeout, exponential backoff retry (429/5xx),
 * and in-memory TTL caching (12 minutes default).
 */
export class TmdbClient {
  private readonly apiToken: string;
  private readonly apiKey: string;
  private readonly fetchFn: typeof fetch;
  private readonly cacheTtlMs: number;
  private readonly timeoutMs: number;
  private readonly retryBaseDelayMs: number;
  private readonly searchCache = new Map<string, CacheEntry<TmdbSearchResultDTO[]>>();
  private readonly detailCache = new Map<string, CacheEntry<TmdbTitleDetailRecord>>();

  constructor(options: TmdbClientOptions = {}) {
    this.apiToken = (options.apiToken ?? process.env.TMDB_API_TOKEN ?? '').trim();
    this.apiKey = (options.apiKey ?? process.env.TMDB_API_KEY ?? '').trim();
    this.fetchFn = options.fetchFn ?? fetch;
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 250;
  }

  public isConfigured(): boolean {
    return Boolean(this.apiToken || this.apiKey);
  }

  private assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new AppError(
        503,
        'Поиск через TMDB не настроен: добавьте TMDB_API_TOKEN или TMDB_API_KEY в переменные окружения сервера. Вы можете создать заявку вручную.'
      );
    }
  }

  private async requestJson<T>(endpoint: string, params: Record<string, string> = {}): Promise<T> {
    this.assertConfigured();

    const url = new URL(`${TMDB_BASE_URL}${endpoint}`);
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
    };

    if (this.apiToken) {
      headers.Authorization = `Bearer ${this.apiToken}`;
    } else if (this.apiKey) {
      url.searchParams.set('api_key', this.apiKey);
    }

    let lastError: unknown;

    for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const response = await this.fetchFn(url.toString(), {
          method: 'GET',
          headers,
          signal: controller.signal,
        });

        if (response.ok) {
          return (await response.json()) as T;
        }

        if (response.status === 401) {
          throw new AppError(502, 'TMDB отклонил токен доступа. Проверьте TMDB_API_TOKEN / TMDB_API_KEY.');
        }

        if (response.status === 404) {
          throw new AppError(404, 'Тайтл не найден в базе TMDB.');
        }

        if (response.status === 429 || response.status >= 500) {
          lastError = new AppError(502, `Временная ошибка TMDB (HTTP ${response.status}). Повторите позже.`);
          if (attempt < MAX_RETRIES - 1) {
            const delay = this.retryBaseDelayMs * Math.pow(2, attempt);
            await new Promise((resolve) => setTimeout(resolve, delay));
            continue;
          }
          throw lastError;
        }

        throw new AppError(502, `Ошибка запроса к TMDB (HTTP ${response.status}).`);
      } catch (err: unknown) {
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
        throw new AppError(504, 'Не удалось связаться с TMDB по таймауту. Попробуйте позже или введите тайтл вручную.');
      } finally {
        clearTimeout(timeoutId);
      }
    }

    throw lastError instanceof AppError
      ? lastError
      : new AppError(502, 'Не удалось получить данные от TMDB.');
  }

  private async searchEndpoint(
    query: string,
    endpoint: '/search/multi' | '/search/movie' | '/search/tv',
    forcedMediaType: 'movie' | 'tv' | null
  ): Promise<TmdbSearchResultDTO[]> {
    const cleanQuery = query.trim().slice(0, MAX_QUERY_LENGTH);
    if (cleanQuery.length < 2) {
      throw new AppError(400, 'Введите минимум 2 символа для поиска.');
    }

    const cacheKey = `${endpoint}:${cleanQuery.toLowerCase()}`;
    const cached = this.searchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const firstPage = await this.requestJson<{
      results?: RawTmdbSearchItem[];
      total_pages?: number;
    }>(endpoint, {
      query: cleanQuery,
      language: 'ru-RU',
      include_adult: 'false',
      page: '1',
    });

    const totalPages =
      typeof firstPage.total_pages === 'number' && firstPage.total_pages > 1
        ? Math.min(firstPage.total_pages, 3)
        : 1;

    const rawResults: RawTmdbSearchItem[] = [...(firstPage.results ?? [])];

    if (totalPages > 1) {
      const extraPages = await Promise.allSettled(
        Array.from({ length: totalPages - 1 }, (_, idx) =>
          this.requestJson<{ results?: RawTmdbSearchItem[] }>(endpoint, {
            query: cleanQuery,
            language: 'ru-RU',
            include_adult: 'false',
            page: String(idx + 2),
          })
        )
      );
      for (const settled of extraPages) {
        if (settled.status === 'fulfilled' && Array.isArray(settled.value.results)) {
          rawResults.push(...settled.value.results);
        }
      }
    }

    const seenKeys = new Set<string>();
    const items: TmdbSearchResultDTO[] = [];
    for (const item of rawResults) {
      if (typeof item.id !== 'number') continue;
      const resolvedMediaType =
        forcedMediaType ??
        (item.media_type === 'movie' || item.media_type === 'tv' ? item.media_type : null);
      if (!resolvedMediaType) continue;

      const key = `${resolvedMediaType}:${item.id}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const genreIds = Array.isArray(item.genre_ids) ? item.genre_ids : [];
      const posterPath = sanitizeTmdbImagePath(item.poster_path);
      const backdropPath = sanitizeTmdbImagePath(item.backdrop_path);
      items.push({
        tmdb_id: item.id,
        media_type: resolvedMediaType,
        name: item.title ?? item.name ?? item.original_title ?? item.original_name ?? 'Без названия',
        original_name: item.original_title ?? item.original_name ?? null,
        overview: item.overview ? item.overview.trim() : null,
        poster_url: posterPath ? `${TMDB_IMAGE_BASE}/w500${posterPath}` : null,
        backdrop_url: backdropPath ? `${TMDB_IMAGE_BASE}/w1280${backdropPath}` : null,
        release_date: item.release_date ?? item.first_air_date ?? null,
        tmdb_rating: typeof item.vote_average === 'number' ? Number(item.vote_average.toFixed(1)) : null,
        genre_ids: genreIds,
        genres: genreIds.map((id) => TMDB_GENRE_MAP[id]).filter((g): g is string => Boolean(g)),
      });

      if (items.length >= 50) break;
    }

    setBoundedCache(this.searchCache, cacheKey, {
      value: items,
      expiresAt: Date.now() + this.cacheTtlMs,
    });

    return items;
  }

  public async searchMulti(query: string): Promise<TmdbSearchResultDTO[]> {
    return this.searchEndpoint(query, '/search/multi', null);
  }

  public async searchMovies(query: string): Promise<TmdbSearchResultDTO[]> {
    return this.searchEndpoint(query, '/search/movie', 'movie');
  }

  public async searchTv(query: string): Promise<TmdbSearchResultDTO[]> {
    return this.searchEndpoint(query, '/search/tv', 'tv');
  }

  public async fetchTitleDetails(
    tmdbId: number,
    mediaType: 'movie' | 'tv'
  ): Promise<TmdbTitleDetailRecord> {
    const cacheKey = `${mediaType}:${tmdbId}`;
    const cached = this.detailCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const endpoint = mediaType === 'tv' ? `/tv/${tmdbId}` : `/movie/${tmdbId}`;
    const raw = await this.requestJson<RawTmdbDetailResponse>(endpoint, {
      language: 'ru-RU',
      append_to_response: 'external_ids',
    });

    const posterPath = sanitizeTmdbImagePath(raw.poster_path);
    const backdropPath = sanitizeTmdbImagePath(raw.backdrop_path);
    const record: TmdbTitleDetailRecord = {
      tmdb_id: tmdbId,
      media_type: mediaType,
      name: raw.title ?? raw.name ?? raw.original_title ?? raw.original_name ?? `TMDB #${tmdbId}`,
      original_name: raw.original_title ?? raw.original_name ?? null,
      overview: raw.overview ? raw.overview.trim() : null,
      poster_url: posterPath ? `${TMDB_IMAGE_BASE}/w500${posterPath}` : null,
      backdrop_url: backdropPath ? `${TMDB_IMAGE_BASE}/w1280${backdropPath}` : null,
      release_date: raw.release_date ?? raw.first_air_date ?? null,
      tmdb_rating: typeof raw.vote_average === 'number' ? Number(raw.vote_average.toFixed(1)) : null,
      imdb_id: raw.imdb_id ?? raw.external_ids?.imdb_id ?? null,
      genres: Array.isArray(raw.genres) ? raw.genres.map((g) => g.name).filter(Boolean) : [],
      raw_payload: raw as unknown as Record<string, unknown>,
    };

    setBoundedCache(this.detailCache, cacheKey, {
      value: record,
      expiresAt: Date.now() + this.cacheTtlMs,
    });

    return record;
  }
}
