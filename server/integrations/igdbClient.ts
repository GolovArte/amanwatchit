import crypto from 'crypto';
import type { IgdbSearchResultDTO } from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';

const TWITCH_TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
const IGDB_GAMES_URL = 'https://api.igdb.com/v4/games';
const IGDB_IMAGE_BASE = '/img/igdb';
const DEFAULT_CACHE_TTL_MS = 12 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 8000;
const MAX_RETRIES = 3;

const IGDB_GENRE_RU_MAP: Record<string, string> = {
  'Role-playing (RPG)': 'RPG',
  Shooter: 'Шутер',
  Adventure: 'Приключения',
  Indie: 'Инди',
  Strategy: 'Стратегия',
  Simulator: 'Симулятор',
  Puzzle: 'Головоломка',
  Platform: 'Платформер',
  Fighting: 'Файтинг',
  Racing: 'Гонки',
  Sport: 'Спорт',
  "Hack and slash/Beat 'em up": 'Слешер',
  'Turn-based strategy (TBS)': 'Пошаговая стратегия',
  'Real Time Strategy (RTS)': 'RTS',
  'Point-and-click': 'Квест',
  Tactical: 'Тактика',
  'Visual Novel': 'Визуальная новелла',
  Arcade: 'Аркада',
  Music: 'Музыкальная',
  'Card & Board Game': 'Карточная / настольная',
  MOBA: 'MOBA',
  Quiz: 'Викторина',
  Pinball: 'Пинбол',
};

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface RawIgdbGame {
  id?: number;
  name?: string;
  summary?: string;
  first_release_date?: number;
  total_rating?: number;
  rating?: number;
  aggregated_rating?: number;
  cover?: { image_id?: string };
  screenshots?: Array<{ image_id?: string }>;
  genres?: Array<{ name?: string }>;
  platforms?: Array<{ name?: string; abbreviation?: string }>;
  url?: string;
  websites?: Array<{ url?: string; category?: number; type?: number }>;
}

export interface IgdbClientOptions {
  clientId?: string;
  clientSecret?: string;
  fetchFn?: typeof fetch;
  cacheTtlMs?: number;
  timeoutMs?: number;
  retryBaseDelayMs?: number;
  nowFn?: () => number;
}

const MAX_CACHE_ENTRIES = 200;

function sanitizeApicalypseQuery(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/["\\;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

function sanitizeHttpsUrl(raw: unknown, allowedHosts?: string[]): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return null;
    if (allowedHosts && allowedHosts.length > 0) {
      const host = parsed.hostname.toLowerCase();
      const allowed = allowedHosts.some((h) => host === h || host.endsWith(`.${h}`));
      if (!allowed) return null;
    }
    return parsed.toString().slice(0, 500);
  } catch {
    return null;
  }
}

function formatUnixReleaseDate(unixSec: unknown): string | null {
  if (typeof unixSec !== 'number' || !Number.isFinite(unixSec) || unixSec <= 0) {
    return null;
  }
  const date = new Date(unixSec * 1000);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

const IGDB_IMAGE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

function sanitizeIgdbImageId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return IGDB_IMAGE_ID_RE.test(trimmed) ? trimmed : null;
}

function mapRawIgdbGame(raw: RawIgdbGame): IgdbSearchResultDTO | null {
  if (typeof raw.id !== 'number' || !Number.isInteger(raw.id) || raw.id <= 0) {
    return null;
  }
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : `IGDB #${raw.id}`;
  const coverId = sanitizeIgdbImageId(raw.cover?.image_id);
  const screenshotId = sanitizeIgdbImageId(
    raw.screenshots?.find((s) => sanitizeIgdbImageId(s?.image_id) !== null)?.image_id
  );

  const rawScore =
    typeof raw.total_rating === 'number'
      ? raw.total_rating
      : typeof raw.rating === 'number'
        ? raw.rating
        : typeof raw.aggregated_rating === 'number'
          ? raw.aggregated_rating
          : null;
  const igdbRating =
    rawScore !== null && Number.isFinite(rawScore) && rawScore > 0
      ? Number((rawScore / 10).toFixed(1))
      : null;

  const genres = Array.isArray(raw.genres)
    ? Array.from(
        new Set(
          raw.genres
            .map((g) => (typeof g?.name === 'string' ? g.name.trim() : ''))
            .filter(Boolean)
            .map((g) => IGDB_GENRE_RU_MAP[g] ?? g)
        )
      ).slice(0, 12)
    : [];

  const platforms = Array.isArray(raw.platforms)
    ? Array.from(
        new Set(
          raw.platforms
            .map((p) => {
              const abbr = typeof p?.abbreviation === 'string' ? p.abbreviation.trim() : '';
              const full = typeof p?.name === 'string' ? p.name.trim() : '';
              if (abbr && abbr.length <= 24) return abbr;
              return full.slice(0, 40);
            })
            .filter(Boolean)
        )
      ).slice(0, 12)
    : [];

  const igdbUrl = sanitizeHttpsUrl(raw.url, ['igdb.com']);

  let steamUrl: string | null = null;
  if (Array.isArray(raw.websites)) {
    const steamSite = raw.websites.find((w) => {
      const cat = typeof w?.category === 'number' ? w.category : w?.type;
      if (cat === 13) return true;
      return typeof w?.url === 'string' && w.url.toLowerCase().includes('store.steampowered.com');
    });
    if (steamSite?.url) {
      steamUrl = sanitizeHttpsUrl(steamSite.url, ['steampowered.com', 'steamcommunity.com']);
    }
  }

  return {
    igdb_id: raw.id,
    media_type: 'game',
    name: name.slice(0, 200),
    original_name: null,
    overview: typeof raw.summary === 'string' && raw.summary.trim() ? raw.summary.trim().slice(0, 3000) : null,
    poster_url: coverId ? `${IGDB_IMAGE_BASE}/t_cover_big/${coverId}.jpg` : null,
    backdrop_url: screenshotId ? `${IGDB_IMAGE_BASE}/t_720p/${screenshotId}.jpg` : null,
    release_date: formatUnixReleaseDate(raw.first_release_date),
    igdb_rating: igdbRating,
    genres,
    platforms,
    igdb_url: igdbUrl,
    steam_url: steamUrl,
  };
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

/**
 * Server-side IGDB v4 API client authenticated via Twitch OAuth2 Client Credentials.
 * Keeps IGDB_CLIENT_ID and IGDB_CLIENT_SECRET strictly on the server with automatic token
 * acquisition, proactive expiry renewal, 401 forced refresh/retry, and TTL response caching.
 */
export class IgdbClient {
  private readonly explicitClientId?: string;
  private readonly explicitClientSecret?: string;
  private readonly fetchFn: typeof fetch;
  private readonly cacheTtlMs: number;
  private readonly timeoutMs: number;
  private readonly retryBaseDelayMs: number;
  private readonly nowFn: () => number;
  private accessToken: string | null = null;
  private tokenExpiresAt = 0;
  private tokenCredentialSignature: string | null = null;
  private tokenRefreshPromise: Promise<string> | null = null;
  private readonly searchCache = new Map<string, CacheEntry<IgdbSearchResultDTO[]>>();
  private readonly detailCache = new Map<number, CacheEntry<IgdbSearchResultDTO>>();

  constructor(options: IgdbClientOptions = {}) {
    this.explicitClientId = options.clientId;
    this.explicitClientSecret = options.clientSecret;
    this.fetchFn = options.fetchFn ?? fetch;
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 300;
    this.nowFn = options.nowFn ?? (() => Date.now());
  }

  private getCredentials(): { clientId: string; clientSecret: string } {
    const clientId = (this.explicitClientId ?? process.env.IGDB_CLIENT_ID ?? '').trim();
    const clientSecret = (this.explicitClientSecret ?? process.env.IGDB_CLIENT_SECRET ?? '').trim();
    return { clientId, clientSecret };
  }

  public isConfigured(): boolean {
    const { clientId, clientSecret } = this.getCredentials();
    return Boolean(clientId && clientSecret);
  }

  private assertConfigured(): { clientId: string; clientSecret: string } {
    const creds = this.getCredentials();
    if (!creds.clientId || !creds.clientSecret) {
      throw new AppError(
        503,
        'Поиск через IGDB не настроен: добавьте IGDB_CLIENT_ID и IGDB_CLIENT_SECRET в переменные окружения сервера. Вы можете добавить игру вручную.'
      );
    }
    return creds;
  }

  private buildCredentialSignature(clientId: string, clientSecret: string): string {
    const secretHash = crypto.createHash('sha256').update(clientSecret).digest('hex');
    return `${clientId}:${secretHash}`;
  }

  private async fetchNewAccessToken(): Promise<string> {
    const { clientId, clientSecret } = this.assertConfigured();
    const credentialSignature = this.buildCredentialSignature(clientId, clientSecret);

    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'client_credentials',
    });

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(TWITCH_TOKEN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: body.toString(),
        signal: controller.signal,
      });

      if (!response.ok) {
        if (response.status === 400 || response.status === 401 || response.status === 403) {
          throw new AppError(
            502,
            'Twitch OAuth отклонил ключи IGDB. Проверьте IGDB_CLIENT_ID и IGDB_CLIENT_SECRET.'
          );
        }
        throw new AppError(502, `Ошибка авторизации IGDB (HTTP ${response.status}).`);
      }

      const data = (await response.json()) as { access_token?: string; expires_in?: number };
      if (!data.access_token || typeof data.access_token !== 'string') {
        throw new AppError(502, 'Twitch OAuth не вернул токен доступа для IGDB.');
      }

      const rawExpiresIn =
        typeof data.expires_in === 'number' && Number.isFinite(data.expires_in) && data.expires_in > 0
          ? data.expires_in
          : 3600;
      const safetyMarginSec = Math.min(120, Math.floor(rawExpiresIn * 0.2));
      const effectiveTtlMs = Math.max(1000, (rawExpiresIn - safetyMarginSec) * 1000);

      this.accessToken = data.access_token;
      this.tokenExpiresAt = this.nowFn() + effectiveTtlMs;
      this.tokenCredentialSignature = credentialSignature;
      return this.accessToken;
    } catch (err: unknown) {
      if (err instanceof AppError) throw err;
      throw new AppError(504, 'Не удалось авторизоваться в IGDB по таймауту. Попробуйте позже или введите игру вручную.');
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private async getAccessToken(options: { forceRefresh?: boolean; failedToken?: string } = {}): Promise<string> {
    const { clientId, clientSecret } = this.assertConfigured();
    const credentialSignature = this.buildCredentialSignature(clientId, clientSecret);
    if (this.tokenCredentialSignature && this.tokenCredentialSignature !== credentialSignature) {
      this.accessToken = null;
      this.tokenExpiresAt = 0;
    }

    const now = this.nowFn();
    if (!options.forceRefresh && this.accessToken && now < this.tokenExpiresAt) {
      return this.accessToken;
    }

    if (options.forceRefresh) {
      // If another concurrent request already rotated away from the failed token, reuse the fresh token
      if (
        options.failedToken &&
        this.accessToken &&
        this.accessToken !== options.failedToken &&
        now < this.tokenExpiresAt
      ) {
        return this.accessToken;
      }
      if (!options.failedToken || this.accessToken === options.failedToken) {
        this.accessToken = null;
        this.tokenExpiresAt = 0;
      }
    }

    if (!this.tokenRefreshPromise) {
      this.tokenRefreshPromise = this.fetchNewAccessToken().finally(() => {
        this.tokenRefreshPromise = null;
      });
    }

    return this.tokenRefreshPromise;
  }

  private async queryGames(apicalypseBody: string): Promise<RawIgdbGame[]> {
    const { clientId } = this.assertConfigured();
    let token = await this.getAccessToken();
    let refreshedOnce = false;
    let lastError: unknown;

    for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const response = await this.fetchFn(IGDB_GAMES_URL, {
          method: 'POST',
          headers: {
            'Client-ID': clientId,
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
            'Content-Type': 'text/plain',
          },
          body: apicalypseBody,
          signal: controller.signal,
        });

        if (response.ok) {
          const parsed = (await response.json()) as unknown;
          return Array.isArray(parsed) ? (parsed as RawIgdbGame[]) : [];
        }

        if (response.status === 401 && !refreshedOnce) {
          refreshedOnce = true;
          token = await this.getAccessToken({ forceRefresh: true, failedToken: token });
          continue;
        }

        if (response.status === 401 || response.status === 403) {
          throw new AppError(502, 'IGDB отклонил токен доступа. Проверьте IGDB_CLIENT_ID и IGDB_CLIENT_SECRET.');
        }

        if (response.status === 429 || response.status >= 500) {
          lastError = new AppError(502, `Временная ошибка IGDB (HTTP ${response.status}). Повторите позже.`);
          if (attempt < MAX_RETRIES - 1) {
            const delay = this.retryBaseDelayMs * Math.pow(2, attempt);
            await new Promise((resolve) => setTimeout(resolve, delay));
            continue;
          }
          throw lastError;
        }

        throw new AppError(502, `Ошибка запроса к IGDB (HTTP ${response.status}).`);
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
        throw new AppError(504, 'Не удалось связаться с IGDB по таймауту. Попробуйте позже или введите игру вручную.');
      } finally {
        clearTimeout(timeoutId);
      }
    }

    throw lastError instanceof AppError
      ? lastError
      : new AppError(502, 'Не удалось получить данные от IGDB.');
  }

  public async searchGames(query: string): Promise<IgdbSearchResultDTO[]> {
    const cleanQuery = sanitizeApicalypseQuery(query);
    if (cleanQuery.length < 2) {
      throw new AppError(400, 'Введите минимум 2 символа для поиска игр.');
    }

    const cacheKey = cleanQuery.toLowerCase();
    const cached = this.searchCache.get(cacheKey);
    if (cached && cached.expiresAt > this.nowFn()) {
      return cached.value;
    }

    const body = [
      `search "${cleanQuery}";`,
      'fields id,name,summary,first_release_date,total_rating,rating,aggregated_rating,cover.image_id,screenshots.image_id,genres.name,platforms.name,platforms.abbreviation,url,websites.url,websites.category;',
      'limit 50;',
    ].join('\n');

    const rawItems = await this.queryGames(body);
    const items = rawItems
      .map(mapRawIgdbGame)
      .filter((item): item is IgdbSearchResultDTO => item !== null);

    setBoundedCache(this.searchCache, cacheKey, {
      value: items,
      expiresAt: this.nowFn() + this.cacheTtlMs,
    });

    return items;
  }

  public async fetchGameDetails(igdbId: number): Promise<IgdbSearchResultDTO> {
    if (!Number.isInteger(igdbId) || igdbId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор IGDB.');
    }

    const cached = this.detailCache.get(igdbId);
    if (cached && cached.expiresAt > this.nowFn()) {
      return cached.value;
    }

    const body = [
      `where id = ${igdbId};`,
      'fields id,name,summary,first_release_date,total_rating,rating,aggregated_rating,cover.image_id,screenshots.image_id,genres.name,platforms.name,platforms.abbreviation,url,websites.url,websites.category;',
      'limit 1;',
    ].join('\n');

    const rawItems = await this.queryGames(body);
    const mapped = rawItems[0] ? mapRawIgdbGame(rawItems[0]) : null;
    if (!mapped) {
      throw new AppError(404, 'Игра не найдена в базе IGDB.');
    }

    setBoundedCache(this.detailCache, igdbId, {
      value: mapped,
      expiresAt: this.nowFn() + this.cacheTtlMs,
    });

    return mapped;
  }
}
