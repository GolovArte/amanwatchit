import type { ComicVineSearchResultDTO } from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';

const COMICVINE_API_BASE = 'https://comicvine.gamespot.com/api';
const COMICVINE_UPLOADS_PREFIX = 'https://comicvine.gamespot.com/a/uploads/';
const COMICVINE_IMAGE_BASE = '/img/comicvine';
const COMICVINE_USER_AGENT = 'WatchlistWheelClub/1.0 (+https://watchlistwheel.local)';
const DEFAULT_CACHE_TTL_MS = 12 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 9000;
const MAX_RETRIES = 3;
const MAX_CACHE_ENTRIES = 200;

const SAFE_COMICVINE_PATH_RE = /^[a-zA-Z0-9._/-]{1,256}$/;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface RawComicVineVolume {
  id?: number;
  name?: string;
  start_year?: string | number | null;
  count_of_issues?: number | null;
  publisher?: {
    id?: number;
    name?: string;
  } | null;
  image?: {
    super_url?: string;
    medium_url?: string;
    screen_url?: string;
    small_url?: string;
    original_url?: string;
  } | null;
  deck?: string | null;
  description?: string | null;
  site_detail_url?: string | null;
}

interface RawComicVineResponse<T> {
  status_code?: number;
  error?: string;
  results?: T;
}

export interface ComicVineClientOptions {
  apiKey?: string;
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

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&hellip;/gi, '…')
    .replace(/&#(\d+);/g, (_match, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : ' ';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : ' ';
    });
}

function stripHtmlToPlainText(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const withoutScripts = raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const decoded = decodeHtmlEntities(withoutScripts)
    .replace(/\s+/g, ' ')
    .trim();
  return decoded ? decoded.slice(0, 3000) : null;
}

function rewriteComicVineImageUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith(COMICVINE_UPLOADS_PREFIX)) return null;
  const relative = trimmed.slice(COMICVINE_UPLOADS_PREFIX.length).split('?')[0];
  if (!relative || relative.includes('..') || !SAFE_COMICVINE_PATH_RE.test(relative)) {
    return null;
  }
  return `${COMICVINE_IMAGE_BASE}/${relative}`;
}

function sanitizeComicVineUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'comicvine.gamespot.com') return null;
    return parsed.toString().slice(0, 500);
  } catch {
    return null;
  }
}

function mapRawComicVineVolume(raw: RawComicVineVolume): ComicVineSearchResultDTO | null {
  if (typeof raw.id !== 'number' || !Number.isInteger(raw.id) || raw.id <= 0) {
    return null;
  }

  const name =
    typeof raw.name === 'string' && raw.name.trim()
      ? raw.name.trim().slice(0, 200)
      : `Comic Vine #${raw.id}`;

  const yearStr =
    typeof raw.start_year === 'number'
      ? String(raw.start_year)
      : typeof raw.start_year === 'string'
        ? raw.start_year.trim()
        : '';
  const releaseDate = /^\d{4}$/.test(yearStr) ? `${yearStr}-01-01` : null;

  const totalIssues =
    typeof raw.count_of_issues === 'number' &&
    Number.isInteger(raw.count_of_issues) &&
    raw.count_of_issues >= 0
      ? raw.count_of_issues
      : null;

  const publisher =
    typeof raw.publisher?.name === 'string' && raw.publisher.name.trim()
      ? raw.publisher.name.trim().slice(0, 120)
      : null;

  const posterUrl =
    rewriteComicVineImageUrl(raw.image?.super_url) ??
    rewriteComicVineImageUrl(raw.image?.medium_url) ??
    rewriteComicVineImageUrl(raw.image?.small_url) ??
    rewriteComicVineImageUrl(raw.image?.original_url) ??
    null;

  const backdropUrl =
    rewriteComicVineImageUrl(raw.image?.screen_url) ??
    posterUrl;

  const deckText = stripHtmlToPlainText(raw.deck);
  const descText = stripHtmlToPlainText(raw.description);
  const overview = deckText && deckText.length >= 20 ? deckText : descText || deckText || null;

  return {
    comicvine_id: raw.id,
    media_type: 'comic',
    name,
    original_name: null,
    overview,
    poster_url: posterUrl,
    backdrop_url: backdropUrl,
    release_date: releaseDate,
    publisher,
    total_issues: totalIssues,
    comicvine_url: sanitizeComicVineUrl(raw.site_detail_url),
  };
}

/**
 * Server-side Comic Vine API client (Volumes search & detail).
 * Keeps COMICVINE_API_KEY strictly on the server via process.env,
 * strips HTML from descriptions, proxies cover uploads, and caches responses.
 */
export class ComicVineClient {
  private readonly explicitApiKey?: string;
  private readonly fetchFn: typeof fetch;
  private readonly cacheTtlMs: number;
  private readonly timeoutMs: number;
  private readonly retryBaseDelayMs: number;
  private readonly nowFn: () => number;
  private readonly searchCache = new Map<string, CacheEntry<ComicVineSearchResultDTO[]>>();
  private readonly detailCache = new Map<number, CacheEntry<ComicVineSearchResultDTO>>();

  constructor(options: ComicVineClientOptions = {}) {
    this.explicitApiKey = options.apiKey;
    this.fetchFn = options.fetchFn ?? fetch;
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 350;
    this.nowFn = options.nowFn ?? (() => Date.now());
  }

  private getApiKey(): string {
    return (this.explicitApiKey ?? process.env.COMICVINE_API_KEY ?? '').trim();
  }

  public isConfigured(): boolean {
    return Boolean(this.getApiKey());
  }

  private assertConfigured(): string {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new AppError(
        503,
        'Поиск комиксов через Comic Vine не настроен: добавьте COMICVINE_API_KEY в настройки окружения сервера (Settings -> Secrets). Вы можете добавить комикс вручную.'
      );
    }
    return apiKey;
  }

  private async requestComicVine<T>(path: string, params: Record<string, string>): Promise<T> {
    const apiKey = this.assertConfigured();
    const searchParams = new URLSearchParams({
      ...params,
      api_key: apiKey,
      format: 'json',
    });
    const url = `${COMICVINE_API_BASE}${path}?${searchParams.toString()}`;
    let lastError: unknown;

    for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const response = await this.fetchFn(url, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'User-Agent': COMICVINE_USER_AGENT,
          },
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (response.status === 401 || response.status === 403) {
          throw new AppError(
            502,
            'Comic Vine отклонил ключ API. Проверьте COMICVINE_API_KEY в настройках сервера.'
          );
        }

        if (response.status === 404) {
          throw new AppError(404, 'Серия комиксов не найдена в базе Comic Vine.');
        }

        if (response.status === 429 || response.status >= 500) {
          lastError = new AppError(
            502,
            `Временная ошибка Comic Vine (HTTP ${response.status}). Повторите позже.`
          );
          if (attempt < MAX_RETRIES - 1) {
            const delay = this.retryBaseDelayMs * Math.pow(2, attempt);
            await new Promise((resolve) => setTimeout(resolve, delay));
            continue;
          }
          throw lastError;
        }

        if (!response.ok) {
          throw new AppError(502, `Ошибка запроса к Comic Vine (HTTP ${response.status}).`);
        }

        const payload = (await response.json()) as RawComicVineResponse<T>;
        if (payload.status_code === 100) {
          throw new AppError(
            502,
            'Comic Vine отклонил ключ API. Проверьте COMICVINE_API_KEY в настройках сервера.'
          );
        }
        if (payload.status_code === 101) {
          throw new AppError(404, 'Серия комиксов не найдена в базе Comic Vine.');
        }
        if (payload.status_code === 107) {
          throw new AppError(502, 'Превышен лимит запросов к Comic Vine. Попробуйте чуть позже.');
        }
        if (payload.status_code !== undefined && payload.status_code !== 1) {
          throw new AppError(
            502,
            `Ошибка Comic Vine: ${payload.error || `код ${payload.status_code}`}.`
          );
        }

        return payload.results as T;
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
          'Не удалось связаться с Comic Vine по таймауту. Попробуйте позже или введите комикс вручную.'
        );
      }
    }

    throw lastError instanceof AppError
      ? lastError
      : new AppError(502, 'Не удалось получить данные от Comic Vine.');
  }

  public async searchVolumes(query: string): Promise<ComicVineSearchResultDTO[]> {
    const cleanQuery = sanitizeQuery(query);
    if (cleanQuery.length < 2) {
      throw new AppError(400, 'Введите минимум 2 символа для поиска комиксов.');
    }

    const cacheKey = cleanQuery.toLowerCase();
    const cached = this.searchCache.get(cacheKey);
    if (cached && cached.expiresAt > this.nowFn()) {
      return cached.value;
    }

    const rawItems = await this.requestComicVine<RawComicVineVolume[]>('/search/', {
      resources: 'volume',
      query: cleanQuery,
      limit: '30',
      field_list: 'id,name,start_year,count_of_issues,publisher,image,deck,description,site_detail_url',
    });

    const items = Array.isArray(rawItems)
      ? rawItems
          .map(mapRawComicVineVolume)
          .filter((item): item is ComicVineSearchResultDTO => item !== null)
      : [];

    setBoundedCache(this.searchCache, cacheKey, {
      value: items,
      expiresAt: this.nowFn() + this.cacheTtlMs,
    });

    return items;
  }

  public async fetchVolumeDetails(comicvineId: number): Promise<ComicVineSearchResultDTO> {
    if (!Number.isInteger(comicvineId) || comicvineId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор Comic Vine.');
    }

    const cached = this.detailCache.get(comicvineId);
    if (cached && cached.expiresAt > this.nowFn()) {
      return cached.value;
    }

    const raw = await this.requestComicVine<RawComicVineVolume>(`/volume/4050-${comicvineId}/`, {
      field_list: 'id,name,start_year,count_of_issues,publisher,image,deck,description,site_detail_url',
    });

    const mapped = raw ? mapRawComicVineVolume(raw) : null;
    if (!mapped) {
      throw new AppError(404, 'Серия комиксов не найдена в базе Comic Vine.');
    }

    setBoundedCache(this.detailCache, comicvineId, {
      value: mapped,
      expiresAt: this.nowFn() + this.cacheTtlMs,
    });

    return mapped;
  }
}
