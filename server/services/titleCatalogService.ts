import { randomInt } from 'crypto';
import type { AppDatabase } from '../db/database.ts';
import {
  LUCKY_MULTIPLIERS,
  LUCKY_TOTAL_WEIGHT,
  pickWeightedLuckyMultiplier,
  type CatalogItemDTO,
  type CatalogStatus,
  type LotBetDTO,
  type LuckyBetMultiplierStatDTO,
  type LuckyBetRollDTO,
  type LuckyBetStatsDTO,
  type LuckyMultiplier,
  type PlaceBetResponseDTO,
  type RequestStatus,
  type SiteCatalogTitleDTO,
  type TitleCategory,
  type TitleDTO,
  type TitleLotStatus,
  type TitleRequestDTO,
  type TitleSeasonDTO,
} from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';
import type { ComicVineClient } from '../integrations/comicvineClient.ts';
import type { IgdbClient } from '../integrations/igdbClient.ts';
import type { MangaDexClient } from '../integrations/mangadexClient.ts';
import type { TmdbClient } from '../integrations/tmdbClient.ts';
import { getLockedOutgoingCoins } from './shopService.ts';

const VALID_CATEGORIES: ReadonlySet<TitleCategory> = new Set([
  'movie',
  'series',
  'cartoon',
  'anime',
  'game',
  'manga',
  'comic',
  'other',
]);

export function assertValidCategory(value: unknown): TitleCategory {
  if (typeof value !== 'string' || !VALID_CATEGORIES.has(value as TitleCategory)) {
    throw new AppError(
      400,
      'Неверная категория. Допустимы: movie, series, cartoon, anime, game, manga, comic, other.'
    );
  }
  return value as TitleCategory;
}

const PROXIED_IMAGE_PATH_RE = /^\/img\/(tmdb|igdb|mangadex|comicvine)\/[a-zA-Z0-9._/-]+$/;

function rewriteProxiedImageUrl(url: string | null): string | null {
  if (!url) return url;
  if (url.startsWith('https://image.tmdb.org/t/p/')) {
    return `/img/tmdb/${url.slice('https://image.tmdb.org/t/p/'.length)}`;
  }
  if (url.startsWith('https://images.igdb.com/igdb/image/upload/')) {
    return `/img/igdb/${url.slice('https://images.igdb.com/igdb/image/upload/'.length)}`;
  }
  if (url.startsWith('https://uploads.mangadex.org/covers/')) {
    return `/img/mangadex/${url.slice('https://uploads.mangadex.org/covers/'.length)}`;
  }
  if (url.startsWith('https://comicvine.gamespot.com/a/uploads/')) {
    return `/img/comicvine/${url.slice('https://comicvine.gamespot.com/a/uploads/'.length)}`;
  }
  return url;
}

function sanitizeImageUrl(url: unknown): string | null {
  if (typeof url !== 'string' || !url.trim()) {
    return null;
  }
  const trimmed = url.trim();
  if (PROXIED_IMAGE_PATH_RE.test(trimmed) && !trimmed.includes('..')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new AppError(400, 'URL изображения должен начинаться с http:// или https://.');
    }
    return rewriteProxiedImageUrl(parsed.toString());
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(400, 'Некорректный формат URL постера.');
  }
}

interface TitleRow {
  id: number;
  tmdb_id: number | null;
  igdb_id?: number | null;
  mangadex_id?: string | null;
  comicvine_id?: number | null;
  media_type: string;
  name: string;
  original_name: string | null;
  overview: string | null;
  why_watch: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  release_date: string | null;
  tmdb_rating: number | null;
  imdb_id: string | null;
  igdb_url?: string | null;
  steam_url?: string | null;
  mangadex_url?: string | null;
  comicvine_url?: string | null;
  publisher?: string | null;
  total_issues?: number | null;
  genres: string;
  platforms?: string | null;
  raw_payload?: string;
  created_at: string;
  updated_at: string;
}

export function extractSeasonsFromRawPayload(rawPayloadStr?: string): TitleSeasonDTO[] {
  if (!rawPayloadStr) return [];
  try {
    const parsed = JSON.parse(rawPayloadStr) as {
      seasons?: Array<{
        season_number?: unknown;
        name?: unknown;
        episode_count?: unknown;
      }>;
      number_of_episodes?: unknown;
    };
    if (!parsed || typeof parsed !== 'object') return [];

    if (Array.isArray(parsed.seasons) && parsed.seasons.length > 0) {
      const normalized = parsed.seasons
        .map((s): TitleSeasonDTO | null => {
          const seasonNum = Number(s?.season_number);
          const epCount = Number(s?.episode_count);
          if (
            !Number.isInteger(seasonNum) ||
            seasonNum < 1 ||
            seasonNum > 200 ||
            !Number.isInteger(epCount) ||
            epCount < 1 ||
            epCount > 2000
          ) {
            return null;
          }
          const rawName = typeof s?.name === 'string' && s.name.trim() ? s.name.trim() : '';
          return {
            season_number: seasonNum,
            name: rawName || `Сезон ${seasonNum}`,
            episode_count: epCount,
          };
        })
        .filter((s): s is TitleSeasonDTO => s !== null)
        .sort((a, b) => a.season_number - b.season_number);

      if (normalized.length > 0) {
        return normalized;
      }
    }

    const totalEps = Number(parsed.number_of_episodes);
    if (Number.isInteger(totalEps) && totalEps >= 1 && totalEps <= 2000) {
      return [{ season_number: 1, name: 'Сезон 1', episode_count: totalEps }];
    }
    return [];
  } catch {
    return [];
  }
}

export function mapTitleRow(row: TitleRow): TitleDTO {
  let genres: string[] = [];
  try {
    const parsed = JSON.parse(row.genres);
    if (Array.isArray(parsed)) {
      genres = parsed.filter((g): g is string => typeof g === 'string');
    }
  } catch {
    genres = [];
  }

  let platforms: string[] = [];
  if (typeof row.platforms === 'string' && row.platforms.trim()) {
    try {
      const parsed = JSON.parse(row.platforms);
      if (Array.isArray(parsed)) {
        platforms = parsed.filter((p): p is string => typeof p === 'string');
      }
    } catch {
      platforms = [];
    }
  }

  let authors: string[] = [];
  let lastVolume: string | null = null;
  let lastChapter: string | null = null;
  let publicationStatus: string | null = null;
  if (typeof row.raw_payload === 'string' && row.raw_payload.trim()) {
    try {
      const parsed = JSON.parse(row.raw_payload) as {
        authors?: unknown;
        last_volume?: unknown;
        last_chapter?: unknown;
        publication_status?: unknown;
      };
      if (Array.isArray(parsed?.authors)) {
        authors = parsed.authors.filter((a): a is string => typeof a === 'string' && a.trim().length > 0);
      }
      if (typeof parsed?.last_volume === 'string' && parsed.last_volume.trim()) {
        lastVolume = parsed.last_volume.trim();
      }
      if (typeof parsed?.last_chapter === 'string' && parsed.last_chapter.trim()) {
        lastChapter = parsed.last_chapter.trim();
      }
      if (typeof parsed?.publication_status === 'string' && parsed.publication_status.trim()) {
        publicationStatus = parsed.publication_status.trim();
      }
    } catch {
      // ignore malformed raw_payload
    }
  }

  return {
    id: row.id,
    tmdb_id: row.tmdb_id,
    igdb_id: row.igdb_id ?? null,
    mangadex_id: row.mangadex_id ?? null,
    comicvine_id: row.comicvine_id ?? null,
    media_type: row.media_type,
    name: row.name,
    original_name: row.original_name,
    overview: row.overview,
    why_watch: row.why_watch ?? null,
    poster_url: rewriteProxiedImageUrl(row.poster_url),
    backdrop_url: rewriteProxiedImageUrl(row.backdrop_url),
    release_date: row.release_date,
    tmdb_rating: row.tmdb_rating,
    imdb_id: row.imdb_id,
    igdb_url: row.igdb_url ?? null,
    steam_url: row.steam_url ?? null,
    mangadex_url: row.mangadex_url ?? null,
    comicvine_url: row.comicvine_url ?? null,
    publisher: row.publisher ?? null,
    total_issues: typeof row.total_issues === 'number' ? row.total_issues : null,
    authors,
    last_volume: lastVolume,
    last_chapter: lastChapter,
    publication_status: publicationStatus,
    genres,
    platforms,
    seasons: extractSeasonsFromRawPayload(row.raw_payload),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function getTitleById(db: AppDatabase, titleId: number): TitleDTO {
  const row = db.prepare('SELECT * FROM titles WHERE id = ?').get(titleId) as TitleRow | undefined;
  if (!row) {
    throw new AppError(404, 'Тайтл не найден.');
  }
  return mapTitleRow(row);
}

export function getTitlesMapByIds(
  db: AppDatabase,
  titleIds: Iterable<number>
): Map<number, TitleDTO> {
  const uniqueIds = Array.from(
    new Set(Array.from(titleIds).filter((id) => Number.isInteger(id) && id > 0))
  );
  const result = new Map<number, TitleDTO>();
  if (uniqueIds.length === 0) {
    return result;
  }

  const chunkSize = 450;
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');
    const rows = db
      .prepare(`SELECT * FROM titles WHERE id IN (${placeholders})`)
      .all(...chunk) as TitleRow[];
    for (const row of rows) {
      result.set(row.id, mapTitleRow(row));
    }
  }
  return result;
}

/**
 * Lists all titles stored in the site's `titles` catalog (added via lots, requests,
 * winners, or watched lists) with their resolved category and auction/lot status.
 * Supports Unicode/Cyrillic case-insensitive filtering by `q`.
 */
export function listSiteCatalogTitles(
  db: AppDatabase,
  searchQuery?: string
): SiteCatalogTitleDTO[] {
  const titleRows = db
    .prepare('SELECT * FROM titles ORDER BY id DESC')
    .all() as TitleRow[];

  if (titleRows.length === 0) {
    return [];
  }

  const catalogByTitleId = new Map<
    number,
    { id: number; category: TitleCategory; status: CatalogStatus; coins_total: number }
  >();
  const catalogRows = db
    .prepare(
      `SELECT id, title_id, category, status, coins_total
       FROM catalog_items
       ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, id DESC`
    )
    .all() as Array<{
    id: number;
    title_id: number;
    category: TitleCategory;
    status: CatalogStatus;
    coins_total: number;
  }>;
  for (const row of catalogRows) {
    if (!catalogByTitleId.has(row.title_id)) {
      catalogByTitleId.set(row.title_id, row);
    }
  }

  const watchedCategoryByTitleId = new Map<number, TitleCategory>();
  const watchedRows = db
    .prepare(
      `SELECT title_id, category
       FROM watched_entries
       WHERE title_id IS NOT NULL
       ORDER BY id DESC`
    )
    .all() as Array<{ title_id: number; category: TitleCategory }>;
  for (const row of watchedRows) {
    if (!watchedCategoryByTitleId.has(row.title_id)) {
      watchedCategoryByTitleId.set(row.title_id, row.category);
    }
  }

  const winCountByTitleId = new Map<number, number>();
  const winRows = db
    .prepare(
      `SELECT ci.title_id, COUNT(*) AS win_count
       FROM spins s
       JOIN auction_lots al ON al.id = s.winner_lot_id
       JOIN catalog_items ci ON ci.id = al.catalog_item_id
       GROUP BY ci.title_id`
    )
    .all() as Array<{ title_id: number; win_count: number }>;
  for (const row of winRows) {
    winCountByTitleId.set(row.title_id, Number(row.win_count ?? 0));
  }

  const mapped: SiteCatalogTitleDTO[] = titleRows.map((row) => {
    const title = mapTitleRow(row);
    const catalog = catalogByTitleId.get(title.id);
    const winCount = winCountByTitleId.get(title.id) ?? 0;
    const isActive = catalog?.status === 'active';
    const lotStatus: TitleLotStatus = isActive
      ? 'in_lots'
      : winCount > 0
        ? 'winner'
        : 'none';
    const category: TitleCategory =
      catalog?.category ?? watchedCategoryByTitleId.get(title.id) ?? inferCategoryFromTitle(title);

    return {
      id: title.id,
      title,
      category,
      lot_status: lotStatus,
      coins_total: isActive ? (catalog?.coins_total ?? 0) : 0,
      catalog_item_id: isActive ? (catalog?.id ?? null) : null,
      win_count: winCount,
    };
  });

  const q = typeof searchQuery === 'string' ? searchQuery.trim().toLowerCase() : '';
  const filtered = q
    ? mapped.filter(
        (item) =>
          item.title.name.toLowerCase().includes(q) ||
          (item.title.original_name ?? '').toLowerCase().includes(q)
      )
    : mapped;

  const statusOrder: Record<TitleLotStatus, number> = {
    in_lots: 0,
    winner: 1,
    none: 2,
  };

  filtered.sort((a, b) => {
    if (q) {
      const aStarts = a.title.name.toLowerCase().startsWith(q) ? 0 : 1;
      const bStarts = b.title.name.toLowerCase().startsWith(q) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
    }
    const orderDiff = statusOrder[a.lot_status] - statusOrder[b.lot_status];
    if (orderDiff !== 0) return orderDiff;
    if (a.lot_status === 'in_lots' && b.lot_status === 'in_lots' && b.coins_total !== a.coins_total) {
      return b.coins_total - a.coins_total;
    }
    return b.id - a.id;
  });

  return filtered;
}

export function hasCatalogItemWonAuction(db: AppDatabase, catalogItemId: number): boolean {
  const row = db
    .prepare(
      `SELECT s.id
       FROM spins s
       JOIN auction_lots al ON al.id = s.winner_lot_id
       WHERE al.catalog_item_id = ?
       LIMIT 1`
    )
    .get(catalogItemId);
  return Boolean(row);
}

export function countTitleAuctionWins(db: AppDatabase, titleId: number): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM spins s
       JOIN auction_lots al ON al.id = s.winner_lot_id
       JOIN catalog_items ci ON ci.id = al.catalog_item_id
       WHERE ci.title_id = ?`
    )
    .get(titleId) as { cnt: number } | undefined;
  return Number(row?.cnt ?? 0);
}

export function hasTitleWonAuction(db: AppDatabase, titleId: number): boolean {
  return countTitleAuctionWins(db, titleId) > 0;
}

export interface CreateRequestPayload {
  title_id?: number;
  tmdb_id?: number;
  igdb_id?: number;
  mangadex_id?: string;
  comicvine_id?: number;
  media_type?: string;
  name?: string;
  original_name?: string | null;
  overview?: string | null;
  why_watch?: string | null;
  release_date?: string | null;
  poster_url?: string | null;
  publisher?: string | null;
  total_issues?: number | null;
  genres?: string[];
  platforms?: string[];
}

export async function resolveOrCreateTmdbTitle(
  db: AppDatabase,
  tmdbClient: TmdbClient,
  tmdbId: number,
  mediaType: 'movie' | 'tv',
  cleanWhyWatch: string | null = null
): Promise<number> {
  const existingTitle = db
    .prepare('SELECT id FROM titles WHERE tmdb_id = ? AND media_type = ?')
    .get(tmdbId, mediaType) as { id: number } | undefined;

  if (existingTitle) {
    return existingTitle.id;
  }

  const details = await tmdbClient.fetchTitleDetails(tmdbId, mediaType);
  const insertTx = db.transaction(() => {
    const again = db
      .prepare('SELECT id FROM titles WHERE tmdb_id = ? AND media_type = ?')
      .get(details.tmdb_id, details.media_type) as { id: number } | undefined;
    if (again) return again.id;

    const info = db
      .prepare(
        `INSERT INTO titles (
          tmdb_id, media_type, name, original_name, overview, why_watch,
          poster_url, backdrop_url, release_date, tmdb_rating,
          imdb_id, genres, raw_payload
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        details.tmdb_id,
        details.media_type,
        details.name,
        details.original_name,
        details.overview,
        cleanWhyWatch,
        details.poster_url,
        details.backdrop_url,
        details.release_date,
        details.tmdb_rating,
        details.imdb_id,
        JSON.stringify(details.genres),
        JSON.stringify(details.raw_payload)
      );
    return Number(info.lastInsertRowid);
  });
  return insertTx.immediate();
}

export async function resolveOrCreateIgdbTitle(
  db: AppDatabase,
  igdbClient: IgdbClient,
  igdbId: number,
  cleanWhyWatch: string | null = null
): Promise<number> {
  const existingTitle = db
    .prepare('SELECT id FROM titles WHERE igdb_id = ?')
    .get(igdbId) as { id: number } | undefined;

  if (existingTitle) {
    return existingTitle.id;
  }

  const details = await igdbClient.fetchGameDetails(igdbId);
  const insertTx = db.transaction(() => {
    const again = db
      .prepare('SELECT id FROM titles WHERE igdb_id = ?')
      .get(details.igdb_id) as { id: number } | undefined;
    if (again) return again.id;

    const info = db
      .prepare(
        `INSERT INTO titles (
          tmdb_id, igdb_id, media_type, name, original_name, overview, why_watch,
          poster_url, backdrop_url, release_date, tmdb_rating,
          imdb_id, igdb_url, steam_url, genres, platforms, raw_payload
        ) VALUES (NULL, ?, 'game', ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, '{}')`
      )
      .run(
        details.igdb_id,
        details.name,
        details.original_name,
        details.overview,
        cleanWhyWatch,
        details.poster_url,
        details.backdrop_url,
        details.release_date,
        details.igdb_rating,
        details.igdb_url,
        details.steam_url,
        JSON.stringify(details.genres ?? []),
        JSON.stringify(details.platforms ?? [])
      );
    return Number(info.lastInsertRowid);
  });
  return insertTx.immediate();
}

export async function resolveOrCreateMangaDexTitle(
  db: AppDatabase,
  mangadexClient: MangaDexClient,
  mangadexId: string,
  cleanWhyWatch: string | null = null
): Promise<number> {
  const normalizedId = mangadexId.trim().toLowerCase();
  const existingTitle = db
    .prepare('SELECT id FROM titles WHERE mangadex_id = ?')
    .get(normalizedId) as { id: number } | undefined;

  if (existingTitle) {
    return existingTitle.id;
  }

  const details = await mangadexClient.fetchMangaDetails(normalizedId);
  const rawPayload = JSON.stringify({
    authors: details.authors,
    publication_status: details.publication_status,
    content_rating: details.content_rating,
    last_volume: details.last_volume,
    last_chapter: details.last_chapter,
  });

  const insertTx = db.transaction(() => {
    const again = db
      .prepare('SELECT id FROM titles WHERE mangadex_id = ?')
      .get(details.mangadex_id) as { id: number } | undefined;
    if (again) return again.id;

    const info = db
      .prepare(
        `INSERT INTO titles (
          tmdb_id, igdb_id, mangadex_id, comicvine_id, media_type, name, original_name, overview, why_watch,
          poster_url, backdrop_url, release_date, tmdb_rating,
          imdb_id, igdb_url, steam_url, mangadex_url, comicvine_url, publisher, total_issues,
          genres, platforms, raw_payload
        ) VALUES (NULL, NULL, ?, NULL, 'manga', ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?, NULL, NULL, NULL, ?, '[]', ?)`
      )
      .run(
        details.mangadex_id,
        details.name,
        details.original_name,
        details.overview,
        cleanWhyWatch,
        details.poster_url,
        details.backdrop_url,
        details.release_date,
        details.mangadex_url,
        JSON.stringify(details.genres ?? []),
        rawPayload
      );
    return Number(info.lastInsertRowid);
  });
  return insertTx.immediate();
}

export async function resolveOrCreateComicVineTitle(
  db: AppDatabase,
  comicvineClient: ComicVineClient,
  comicvineId: number,
  cleanWhyWatch: string | null = null
): Promise<number> {
  const existingTitle = db
    .prepare('SELECT id FROM titles WHERE comicvine_id = ?')
    .get(comicvineId) as { id: number } | undefined;

  if (existingTitle) {
    return existingTitle.id;
  }

  const details = await comicvineClient.fetchVolumeDetails(comicvineId);
  const insertTx = db.transaction(() => {
    const again = db
      .prepare('SELECT id FROM titles WHERE comicvine_id = ?')
      .get(details.comicvine_id) as { id: number } | undefined;
    if (again) return again.id;

    const info = db
      .prepare(
        `INSERT INTO titles (
          tmdb_id, igdb_id, mangadex_id, comicvine_id, media_type, name, original_name, overview, why_watch,
          poster_url, backdrop_url, release_date, tmdb_rating,
          imdb_id, igdb_url, steam_url, mangadex_url, comicvine_url, publisher, total_issues,
          genres, platforms, raw_payload
        ) VALUES (NULL, NULL, NULL, ?, 'comic', ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?, ?, ?, '[]', '[]', '{}')`
      )
      .run(
        details.comicvine_id,
        details.name,
        details.original_name,
        details.overview,
        cleanWhyWatch,
        details.poster_url,
        details.backdrop_url,
        details.release_date,
        details.comicvine_url,
        details.publisher,
        details.total_issues
      );
    return Number(info.lastInsertRowid);
  });
  return insertTx.immediate();
}

export function resolveOrCreateManualTitle(
  db: AppDatabase,
  name: string,
  mediaType = 'movie',
  seasons?: TitleSeasonDTO[]
): number {
  const cleanName = name.trim();
  if (cleanName.length < 1 || cleanName.length > 200) {
    throw new AppError(400, 'Укажите название тайтла (от 1 до 200 символов).');
  }
  const cleanMediaType = mediaType.trim().slice(0, 32) || 'movie';
  const normalizedName = cleanName.toLowerCase();
  const payloadStr =
    seasons && seasons.length > 0 ? JSON.stringify({ seasons }) : '{}';

  const isCompatibleManualMediaType = (
    existingMediaType: string | null | undefined,
    targetMediaType: string
  ): boolean => {
    const existing = String(existingMediaType ?? '').trim().toLowerCase();
    const target = targetMediaType.trim().toLowerCase();
    if (!existing) return false;
    if (target === 'movie') return existing === 'movie';
    if (target === 'series' || target === 'tv') return existing === 'tv' || existing === 'series';
    if (target === 'cartoon' || target === 'anime') {
      return existing === 'cartoon' || existing === 'anime';
    }
    if (target === 'game') return existing === 'game';
    if (target === 'manga') return existing === 'manga';
    if (target === 'comic') return existing === 'comic';
    return existing === target;
  };

  const tx = db.transaction(() => {
    const allTitleRows = db
      .prepare(
        'SELECT id, media_type, tmdb_id, igdb_id, mangadex_id, comicvine_id, name, original_name, raw_payload FROM titles ORDER BY CASE WHEN tmdb_id IS NOT NULL OR igdb_id IS NOT NULL OR mangadex_id IS NOT NULL OR comicvine_id IS NOT NULL THEN 0 ELSE 1 END, id ASC'
      )
      .all() as Array<{
      id: number;
      media_type: string;
      tmdb_id: number | null;
      igdb_id: number | null;
      mangadex_id: string | null;
      comicvine_id: number | null;
      name: string;
      original_name: string | null;
      raw_payload: string;
    }>;
    const existingByName = allTitleRows.find(
      (r) =>
        isCompatibleManualMediaType(r.media_type, cleanMediaType) &&
        (r.name.trim().toLowerCase() === normalizedName ||
          (r.original_name !== null && r.original_name.trim().toLowerCase() === normalizedName))
    );

    if (existingByName) {
      if (
        existingByName.tmdb_id === null &&
        existingByName.igdb_id === null &&
        existingByName.mangadex_id === null &&
        existingByName.comicvine_id === null &&
        seasons &&
        seasons.length > 0 &&
        extractSeasonsFromRawPayload(existingByName.raw_payload).length === 0
      ) {
        db.prepare("UPDATE titles SET raw_payload = ?, updated_at = datetime('now') WHERE id = ?").run(
          payloadStr,
          existingByName.id
        );
      }
      return existingByName.id;
    }

    const info = db
      .prepare(
        `INSERT INTO titles (
          tmdb_id, media_type, name, original_name, overview, why_watch,
          poster_url, backdrop_url, release_date, tmdb_rating,
          imdb_id, genres, raw_payload
        ) VALUES (NULL, ?, ?, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '[]', ?)`
      )
      .run(cleanMediaType, cleanName, payloadStr);
    return Number(info.lastInsertRowid);
  });

  return tx.immediate();
}

/**
 * Creates a title request either by linking an existing site catalog `title_id`,
 * resolving a TMDB ID (persisting full metadata in `titles`), or via manual entry.
 * Ensures a single `Title` entity without duplicates and blocks titles already in lots or won.
 */
async function resolveTitleIdForRequestPayload(
  db: AppDatabase,
  tmdbClient: TmdbClient,
  payload: CreateRequestPayload,
  cleanWhyWatch: string | null,
  igdbClient?: IgdbClient,
  mangadexClient?: MangaDexClient,
  comicvineClient?: ComicVineClient
): Promise<number> {
  if (payload.title_id !== undefined && payload.title_id !== null) {
    const parsedTitleId = Number(payload.title_id);
    if (!Number.isInteger(parsedTitleId) || parsedTitleId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор тайтла.');
    }
    const existingTitle = db
      .prepare('SELECT id FROM titles WHERE id = ?')
      .get(parsedTitleId) as { id: number } | undefined;
    if (!existingTitle) {
      throw new AppError(404, 'Тайтл не найден в каталоге сайта.');
    }
    return existingTitle.id;
  }
  if (typeof payload.mangadex_id === 'string' && payload.mangadex_id.trim()) {
    if (!mangadexClient) {
      throw new AppError(503, 'Клиент MangaDex не инициализирован на сервере.');
    }
    return resolveOrCreateMangaDexTitle(db, mangadexClient, payload.mangadex_id, cleanWhyWatch);
  }
  if (
    typeof payload.comicvine_id === 'number' &&
    Number.isInteger(payload.comicvine_id) &&
    payload.comicvine_id > 0
  ) {
    if (!comicvineClient) {
      throw new AppError(503, 'Клиент Comic Vine не инициализирован на сервере.');
    }
    return resolveOrCreateComicVineTitle(db, comicvineClient, payload.comicvine_id, cleanWhyWatch);
  }
  if (typeof payload.igdb_id === 'number' && Number.isInteger(payload.igdb_id) && payload.igdb_id > 0) {
    if (!igdbClient) {
      throw new AppError(503, 'Клиент IGDB не инициализирован на сервере.');
    }
    return resolveOrCreateIgdbTitle(db, igdbClient, payload.igdb_id, cleanWhyWatch);
  }
  if (typeof payload.tmdb_id === 'number' && Number.isInteger(payload.tmdb_id) && payload.tmdb_id > 0) {
    const mediaType: 'movie' | 'tv' = payload.media_type === 'tv' ? 'tv' : 'movie';
    return resolveOrCreateTmdbTitle(db, tmdbClient, payload.tmdb_id, mediaType, cleanWhyWatch);
  }

  const cleanName = typeof payload.name === 'string' ? payload.name.trim() : '';
  if (cleanName.length < 1 || cleanName.length > 200) {
    throw new AppError(
      400,
      'Укажите название тайтла (от 1 до 200 символов) или выберите тайтл из каталога / TMDB / IGDB / MangaDex / Comic Vine.'
    );
  }
  const cleanMediaType =
    typeof payload.media_type === 'string' && payload.media_type.trim()
      ? payload.media_type.trim().slice(0, 32)
      : 'movie';
  const posterUrl = sanitizeImageUrl(payload.poster_url);
  const genres = Array.isArray(payload.genres)
    ? payload.genres.map((g) => String(g).trim()).filter(Boolean).slice(0, 10)
    : [];
  const platforms = Array.isArray(payload.platforms)
    ? payload.platforms.map((p) => String(p).trim()).filter(Boolean).slice(0, 12)
    : [];
  const publisher =
    typeof payload.publisher === 'string' && payload.publisher.trim()
      ? payload.publisher.trim().slice(0, 120)
      : null;
  const totalIssues =
    typeof payload.total_issues === 'number' &&
    Number.isInteger(payload.total_issues) &&
    payload.total_issues >= 0
      ? payload.total_issues
      : null;
  const normalizedName = cleanName.toLowerCase();

  const manualTx = db.transaction(() => {
    const manualRows = db
      .prepare(
        'SELECT id, name FROM titles WHERE tmdb_id IS NULL AND igdb_id IS NULL AND mangadex_id IS NULL AND comicvine_id IS NULL'
      )
      .all() as Array<{ id: number; name: string }>;
    const existingByName = manualRows.find((r) => r.name.trim().toLowerCase() === normalizedName);

    if (existingByName) {
      return existingByName.id;
    }

    const info = db
      .prepare(
        `INSERT INTO titles (
          tmdb_id, igdb_id, mangadex_id, comicvine_id, media_type, name, original_name, overview, why_watch,
          poster_url, backdrop_url, release_date, tmdb_rating,
          imdb_id, igdb_url, steam_url, mangadex_url, comicvine_url, publisher, total_issues,
          genres, platforms, raw_payload
        ) VALUES (NULL, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, NULL, NULL, NULL, NULL, NULL, ?, ?, ?, ?, '{}')`
      )
      .run(
        cleanMediaType,
        cleanName,
        payload.original_name ? String(payload.original_name).trim().slice(0, 200) : null,
        payload.overview ? String(payload.overview).trim().slice(0, 2000) : null,
        cleanWhyWatch,
        posterUrl,
        payload.release_date ? String(payload.release_date).trim().slice(0, 20) : null,
        publisher,
        totalIssues,
        JSON.stringify(genres),
        JSON.stringify(platforms)
      );
    return Number(info.lastInsertRowid);
  });
  return manualTx.immediate();
}

export async function createTitleRequest(
  db: AppDatabase,
  tmdbClient: TmdbClient,
  userId: number,
  payload: CreateRequestPayload,
  igdbClient?: IgdbClient,
  mangadexClient?: MangaDexClient,
  comicvineClient?: ComicVineClient
): Promise<TitleRequestDTO> {
  const cleanWhyWatch =
    typeof payload.why_watch === 'string' && payload.why_watch.trim()
      ? payload.why_watch.trim().slice(0, 1000)
      : null;

  const titleId = await resolveTitleIdForRequestPayload(
    db,
    tmdbClient,
    payload,
    null,
    igdbClient,
    mangadexClient,
    comicvineClient
  );

  const reqTx = db.transaction(() => {
    const inCatalog = db
      .prepare("SELECT id FROM catalog_items WHERE title_id = ? AND status = 'active'")
      .get(titleId);
    if (inCatalog) {
      throw new AppError(409, 'Этот тайтл уже участвует в аукционе.');
    }

    const pendingReq = db
      .prepare("SELECT id FROM title_requests WHERE title_id = ? AND status = 'pending'")
      .get(titleId);
    if (pendingReq) {
      throw new AppError(409, 'Заявка на этот тайтл уже ожидает рассмотрения.');
    }

    if (
      !payload.title_id &&
      !payload.tmdb_id &&
      !payload.igdb_id &&
      !payload.mangadex_id &&
      !payload.comicvine_id &&
      typeof payload.media_type === 'string' &&
      payload.media_type.trim()
    ) {
      db.prepare(
        "UPDATE titles SET media_type = ?, updated_at = datetime('now') WHERE id = ? AND tmdb_id IS NULL AND igdb_id IS NULL AND mangadex_id IS NULL AND comicvine_id IS NULL"
      ).run(payload.media_type.trim().slice(0, 32), titleId);
    }

    const info = db
      .prepare(
        `INSERT INTO title_requests (title_id, proposed_by_user_id, status, proposed_why_watch)
         VALUES (?, ?, 'pending', ?)`
      )
      .run(titleId, userId, cleanWhyWatch);

    return Number(info.lastInsertRowid);
  });

  const requestId = reqTx.immediate();
  return getRequestById(db, requestId);
}

function inferCategoryFromTitle(title: TitleDTO, explicitCategory?: unknown): TitleCategory {
  if (explicitCategory !== undefined && explicitCategory !== null && explicitCategory !== '') {
    return assertValidCategory(explicitCategory);
  }
  if (title.media_type === 'game' || (typeof title.igdb_id === 'number' && title.igdb_id > 0)) {
    return 'game';
  }
  if (
    title.media_type === 'manga' ||
    (typeof title.mangadex_id === 'string' && title.mangadex_id.trim().length > 0)
  ) {
    return 'manga';
  }
  if (
    title.media_type === 'comic' ||
    (typeof title.comicvine_id === 'number' && title.comicvine_id > 0)
  ) {
    return 'comic';
  }
  const lowerGenres = title.genres.map((g) => g.toLowerCase());
  if (lowerGenres.some((g) => g.includes('мультфильм') || g.includes('animation'))) {
    return 'cartoon';
  }
  if (title.media_type === 'tv' || title.media_type === 'series') return 'series';
  if (title.media_type === 'cartoon') return 'cartoon';
  if (title.media_type === 'anime') return 'anime';
  if (title.media_type === 'other') return 'other';
  return 'movie';
}

/**
 * Allows any authenticated user to add a title (from TMDB, IGDB, MangaDex, Comic Vine, or manual entry)
 * directly into the active catalog while preserving full request/proposer audit history.
 */
export async function addTitleDirectlyToCatalog(
  db: AppDatabase,
  tmdbClient: TmdbClient,
  userId: number,
  payload: CreateRequestPayload & { category?: unknown },
  igdbClient?: IgdbClient,
  mangadexClient?: MangaDexClient,
  comicvineClient?: ComicVineClient
): Promise<{ request: TitleRequestDTO; catalog_item: CatalogItemDTO }> {
  // Validate explicit category upfront so an invalid value never leaves a dangling pending request
  if (
    payload.category !== undefined &&
    payload.category !== null &&
    payload.category !== ''
  ) {
    assertValidCategory(payload.category);
  }

  const cleanWhyWatch =
    typeof payload.why_watch === 'string' && payload.why_watch.trim()
      ? payload.why_watch.trim().slice(0, 1000)
      : null;

  const titleId = await resolveTitleIdForRequestPayload(
    db,
    tmdbClient,
    payload,
    cleanWhyWatch,
    igdbClient,
    mangadexClient,
    comicvineClient
  );

  // Atomically create the approved request and active catalog lot in a single immediate transaction
  // so concurrent requests can never leave a dangling `pending` row on 409 conflict.
  const tx = db.transaction(() => {
    const inCatalog = db
      .prepare("SELECT id FROM catalog_items WHERE title_id = ? AND status = 'active' LIMIT 1")
      .get(titleId);
    if (inCatalog) {
      throw new AppError(409, 'Этот тайтл уже участвует в аукционе.');
    }

    const pendingReq = db
      .prepare("SELECT id FROM title_requests WHERE title_id = ? AND status = 'pending' LIMIT 1")
      .get(titleId);
    if (pendingReq) {
      throw new AppError(409, 'Заявка на этот тайтл уже ожидает рассмотрения.');
    }

    if (cleanWhyWatch !== null) {
      db.prepare(
        "UPDATE titles SET why_watch = ?, updated_at = datetime('now') WHERE id = ? AND (why_watch IS NULL OR TRIM(why_watch) = '')"
      ).run(cleanWhyWatch, titleId);
    }
    if (
      !payload.title_id &&
      !payload.tmdb_id &&
      !payload.igdb_id &&
      !payload.mangadex_id &&
      !payload.comicvine_id &&
      typeof payload.media_type === 'string' &&
      payload.media_type.trim()
    ) {
      db.prepare(
        "UPDATE titles SET media_type = ?, updated_at = datetime('now') WHERE id = ? AND tmdb_id IS NULL AND igdb_id IS NULL AND mangadex_id IS NULL AND comicvine_id IS NULL"
      ).run(payload.media_type.trim().slice(0, 32), titleId);
    }

    const title = getTitleById(db, titleId);
    const resolvedCategory = inferCategoryFromTitle(title, payload.category);

    const reqInfo = db
      .prepare(
        `INSERT INTO title_requests (title_id, proposed_by_user_id, status)
         VALUES (?, ?, 'approved')`
      )
      .run(titleId, userId);
    const requestId = Number(reqInfo.lastInsertRowid);

    const reusableArchived = db
      .prepare(
        `SELECT ci.id
         FROM catalog_items ci
         WHERE ci.title_id = ?
           AND ci.status = 'archived'
           AND ci.coins_total = 0
           AND ci.id NOT IN (
             SELECT al.catalog_item_id
             FROM spins s
             JOIN auction_lots al ON al.id = s.winner_lot_id
           )
         ORDER BY ci.id DESC
         LIMIT 1`
      )
      .get(titleId) as { id: number } | undefined;

    let catalogItemId: number;
    if (reusableArchived) {
      db.prepare(
        "UPDATE catalog_items SET category = ?, status = 'active', added_by_user_id = ? WHERE id = ?"
      ).run(resolvedCategory, userId, reusableArchived.id);
      catalogItemId = reusableArchived.id;
    } else {
      const catInfo = db
        .prepare(
          `INSERT INTO catalog_items (title_id, category, coins_total, status, added_by_user_id)
           VALUES (?, ?, 0, 'active', ?)`
        )
        .run(titleId, resolvedCategory, userId);
      catalogItemId = Number(catInfo.lastInsertRowid);
    }

    return { requestId, catalogItemId };
  });

  const { requestId, catalogItemId } = tx.immediate();
  return {
    request: getRequestById(db, requestId),
    catalog_item: getCatalogItemById(db, catalogItemId, null),
  };
}

function getRequestById(db: AppDatabase, requestId: number): TitleRequestDTO {
  const row = db
    .prepare(
      `SELECT
         r.id, r.title_id, r.proposed_by_user_id, r.status, r.proposed_why_watch, r.created_at,
         u.username AS proposed_by_username
       FROM title_requests r
       JOIN users u ON u.id = r.proposed_by_user_id
       WHERE r.id = ?`
    )
    .get(requestId) as
    | {
        id: number;
        title_id: number;
        proposed_by_user_id: number;
        status: RequestStatus;
        proposed_why_watch: string | null;
        created_at: string;
        proposed_by_username: string;
      }
    | undefined;

  if (!row) {
    throw new AppError(404, 'Заявка не найдена.');
  }

  const baseTitle = getTitleById(db, row.title_id);
  const effectiveTitle =
    row.status === 'pending' && row.proposed_why_watch
      ? { ...baseTitle, why_watch: row.proposed_why_watch }
      : baseTitle;

  return {
    id: row.id,
    title_id: row.title_id,
    proposed_by_user_id: row.proposed_by_user_id,
    status: row.status,
    created_at: row.created_at,
    proposed_by_username: row.proposed_by_username,
    title: effectiveTitle,
  };
}

export function listTitleRequests(db: AppDatabase, status?: string): TitleRequestDTO[] {
  const validStatuses = new Set(['pending', 'approved', 'rejected']);
  const filterStatus = status && validStatuses.has(status) ? status : null;

  const rows = (
    filterStatus
      ? db
          .prepare(
            `SELECT
               r.id, r.title_id, r.proposed_by_user_id, r.status, r.proposed_why_watch, r.created_at,
               u.username AS proposed_by_username
             FROM title_requests r
             JOIN users u ON u.id = r.proposed_by_user_id
             WHERE r.status = ?
             ORDER BY r.id DESC`
          )
          .all(filterStatus)
      : db
          .prepare(
            `SELECT
               r.id, r.title_id, r.proposed_by_user_id, r.status, r.proposed_why_watch, r.created_at,
               u.username AS proposed_by_username
             FROM title_requests r
             JOIN users u ON u.id = r.proposed_by_user_id
             ORDER BY
               CASE r.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
               r.id DESC`
          )
          .all()
  ) as Array<{
    id: number;
    title_id: number;
    proposed_by_user_id: number;
    status: RequestStatus;
    proposed_why_watch: string | null;
    created_at: string;
    proposed_by_username: string;
  }>;

  if (rows.length === 0) {
    return [];
  }

  const titlesById = getTitlesMapByIds(
    db,
    rows.map((r) => r.title_id)
  );

  return rows.map((row) => {
    const baseTitle = titlesById.get(row.title_id) ?? getTitleById(db, row.title_id);
    const effectiveTitle =
      row.status === 'pending' && row.proposed_why_watch
        ? { ...baseTitle, why_watch: row.proposed_why_watch }
        : baseTitle;
    return {
      id: row.id,
      title_id: row.title_id,
      proposed_by_user_id: row.proposed_by_user_id,
      status: row.status,
      created_at: row.created_at,
      proposed_by_username: row.proposed_by_username,
      title: effectiveTitle,
    };
  });
}

/**
 * Admin approval: moves a pending request into `catalog_items` referencing the exact same `title_id`.
 */
export function approveTitleRequest(
  db: AppDatabase,
  requestId: number,
  categoryInput: unknown
): { request: TitleRequestDTO; catalog_item: CatalogItemDTO } {
  const category = assertValidCategory(categoryInput);

  const tx = db.transaction(() => {
    const req = db
      .prepare(
        'SELECT id, title_id, proposed_by_user_id, status, proposed_why_watch FROM title_requests WHERE id = ?'
      )
      .get(requestId) as
      | {
          id: number;
          title_id: number;
          proposed_by_user_id: number;
          status: RequestStatus;
          proposed_why_watch: string | null;
        }
      | undefined;

    if (!req) {
      throw new AppError(404, 'Заявка не найдена.');
    }
    if (req.status !== 'pending') {
      throw new AppError(409, 'Эта заявка уже обработана.');
    }

    const activeCatalog = db
      .prepare("SELECT id FROM catalog_items WHERE title_id = ? AND status = 'active' LIMIT 1")
      .get(req.title_id) as { id: number } | undefined;
    if (activeCatalog) {
      throw new AppError(409, 'Этот тайтл уже находится в активных лотах.');
    }

    db.prepare("UPDATE title_requests SET status = 'approved' WHERE id = ?").run(requestId);
    if (req.proposed_why_watch && req.proposed_why_watch.trim().length > 0) {
      db.prepare("UPDATE titles SET why_watch = ?, updated_at = datetime('now') WHERE id = ?").run(
        req.proposed_why_watch.trim().slice(0, 1000),
        req.title_id
      );
    }

    // Reuse an archived lot ONLY if it never won and has 0 coins.
    // Previously won rounds remain archived & immutable; returning winners start a fresh 0-coin lot.
    const reusableArchived = db
      .prepare(
        `SELECT ci.id
         FROM catalog_items ci
         WHERE ci.title_id = ?
           AND ci.status = 'archived'
           AND ci.coins_total = 0
           AND ci.id NOT IN (
             SELECT al.catalog_item_id
             FROM spins s
             JOIN auction_lots al ON al.id = s.winner_lot_id
           )
         ORDER BY ci.id DESC
         LIMIT 1`
      )
      .get(req.title_id) as { id: number } | undefined;

    let catalogItemId: number;
    if (reusableArchived) {
      db.prepare(
        "UPDATE catalog_items SET category = ?, status = 'active', added_by_user_id = ? WHERE id = ?"
      ).run(category, req.proposed_by_user_id, reusableArchived.id);
      catalogItemId = reusableArchived.id;
    } else {
      const info = db
        .prepare(
          `INSERT INTO catalog_items (title_id, category, coins_total, status, added_by_user_id)
           VALUES (?, ?, 0, 'active', ?)`
        )
        .run(req.title_id, category, req.proposed_by_user_id);
      catalogItemId = Number(info.lastInsertRowid);
    }

    return catalogItemId;
  });

  const catalogItemId = tx.immediate();
  return {
    request: getRequestById(db, requestId),
    catalog_item: getCatalogItemById(db, catalogItemId, null),
  };
}

export function rejectTitleRequest(db: AppDatabase, requestId: number): TitleRequestDTO {
  const tx = db.transaction(() => {
    const req = db
      .prepare('SELECT id, status FROM title_requests WHERE id = ?')
      .get(requestId) as { id: number; status: RequestStatus } | undefined;

    if (!req) {
      throw new AppError(404, 'Заявка не найдена.');
    }
    if (req.status !== 'pending') {
      throw new AppError(409, 'Эта заявка уже обработана.');
    }

    db.prepare("UPDATE title_requests SET status = 'rejected' WHERE id = ?").run(requestId);
  });

  tx.immediate();
  return getRequestById(db, requestId);
}

export function getCatalogItemById(
  db: AppDatabase,
  itemId: number,
  currentUserId: number | null
): CatalogItemDTO {
  const row = db
    .prepare(
      `SELECT
         ci.id, ci.title_id, ci.category, ci.coins_total, ci.status,
         ci.added_by_user_id, ci.created_at,
         u.username AS added_by_username
       FROM catalog_items ci
       JOIN users u ON u.id = ci.added_by_user_id
       WHERE ci.id = ?`
    )
    .get(itemId) as
    | {
        id: number;
        title_id: number;
        category: TitleCategory;
        coins_total: number;
        status: CatalogStatus;
        added_by_user_id: number;
        created_at: string;
        added_by_username: string;
      }
    | undefined;

  if (!row) {
    throw new AppError(404, 'Позиция каталога не найдена.');
  }

  const myBet = currentUserId
    ? ((
        db
          .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM lot_bets WHERE catalog_item_id = ? AND user_id = ?')
          .get(itemId, currentUserId) as { total: number }
      )?.total ?? 0)
    : 0;

  const activeAuction = db
    .prepare(
      `SELECT a.id
       FROM auction_lots al
       JOIN auctions a ON a.id = al.auction_id
       WHERE al.catalog_item_id = ? AND al.is_active = 1 AND a.status = 'active'
       LIMIT 1`
    )
    .get(itemId) as { id: number } | undefined;

  return {
    ...row,
    my_bet_total: myBet,
    locked_in_auction_id: activeAuction?.id ?? null,
    has_won: hasCatalogItemWonAuction(db, itemId),
    win_count: countTitleAuctionWins(db, row.title_id),
    title: getTitleById(db, row.title_id),
  };
}

export function listCatalogItems(
  db: AppDatabase,
  currentUserId: number | null,
  category?: string,
  includeArchived = false
): CatalogItemDTO[] {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (!includeArchived) {
    conditions.push("ci.status = 'active'");
  }
  if (category && VALID_CATEGORIES.has(category as TitleCategory)) {
    conditions.push('ci.category = ?');
    params.push(category);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT
         ci.id, ci.title_id, ci.category, ci.coins_total, ci.status,
         ci.added_by_user_id, ci.created_at,
         u.username AS added_by_username
       FROM catalog_items ci
       JOIN users u ON u.id = ci.added_by_user_id
       ${whereClause}
       ORDER BY ci.coins_total DESC, ci.id DESC`
    )
    .all(...params) as Array<{
    id: number;
    title_id: number;
    category: TitleCategory;
    coins_total: number;
    status: CatalogStatus;
    added_by_user_id: number;
    created_at: string;
    added_by_username: string;
  }>;

  if (rows.length === 0) {
    return [];
  }

  const titlesById = getTitlesMapByIds(
    db,
    rows.map((r) => r.title_id)
  );

  const itemIds = rows.map((r) => r.id);
  const uniqueTitleIds = Array.from(new Set(rows.map((r) => r.title_id)));

  const myBetByItemId = new Map<number, number>();
  const lockedAuctionByItemId = new Map<number, number>();
  const wonItemIds = new Set<number>();
  const winCountByTitleId = new Map<number, number>();

  const chunkSize = 450;
  for (let i = 0; i < itemIds.length; i += chunkSize) {
    const chunk = itemIds.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');

    if (currentUserId) {
      const betRows = db
        .prepare(
          `SELECT catalog_item_id, COALESCE(SUM(amount), 0) AS total
           FROM lot_bets
           WHERE user_id = ? AND catalog_item_id IN (${placeholders})
           GROUP BY catalog_item_id`
        )
        .all(currentUserId, ...chunk) as Array<{ catalog_item_id: number; total: number }>;
      for (const b of betRows) {
        myBetByItemId.set(b.catalog_item_id, Number(b.total ?? 0));
      }
    }

    const activeAuctionRows = db
      .prepare(
        `SELECT al.catalog_item_id, a.id AS auction_id
         FROM auction_lots al
         JOIN auctions a ON a.id = al.auction_id
         WHERE al.is_active = 1 AND a.status = 'active' AND al.catalog_item_id IN (${placeholders})`
      )
      .all(...chunk) as Array<{ catalog_item_id: number; auction_id: number }>;
    for (const a of activeAuctionRows) {
      if (!lockedAuctionByItemId.has(a.catalog_item_id)) {
        lockedAuctionByItemId.set(a.catalog_item_id, a.auction_id);
      }
    }

    const wonRows = db
      .prepare(
        `SELECT DISTINCT al.catalog_item_id
         FROM spins s
         JOIN auction_lots al ON al.id = s.winner_lot_id
         WHERE al.catalog_item_id IN (${placeholders})`
      )
      .all(...chunk) as Array<{ catalog_item_id: number }>;
    for (const w of wonRows) {
      wonItemIds.add(w.catalog_item_id);
    }
  }

  for (let i = 0; i < uniqueTitleIds.length; i += chunkSize) {
    const chunk = uniqueTitleIds.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');
    const winRows = db
      .prepare(
        `SELECT ci.title_id, COUNT(*) AS cnt
         FROM spins s
         JOIN auction_lots al ON al.id = s.winner_lot_id
         JOIN catalog_items ci ON ci.id = al.catalog_item_id
         WHERE ci.title_id IN (${placeholders})
         GROUP BY ci.title_id`
      )
      .all(...chunk) as Array<{ title_id: number; cnt: number }>;
    for (const w of winRows) {
      winCountByTitleId.set(w.title_id, Number(w.cnt ?? 0));
    }
  }

  return rows.map((row) => ({
    ...row,
    my_bet_total: myBetByItemId.get(row.id) ?? 0,
    locked_in_auction_id: lockedAuctionByItemId.get(row.id) ?? null,
    has_won: wonItemIds.has(row.id),
    win_count: winCountByTitleId.get(row.title_id) ?? 0,
    title: titlesById.get(row.title_id) ?? getTitleById(db, row.title_id),
  }));
}

export interface CatalogUpdateActor {
  id: number;
  role: 'user' | 'premium' | 'admin';
}

export function updateCatalogItem(
  db: AppDatabase,
  itemId: number,
  updates: { category?: unknown; status?: unknown; why_watch?: unknown },
  actor?: CatalogUpdateActor
): CatalogItemDTO {
  const tx = db.transaction(() => {
    const existing = db
      .prepare('SELECT id, title_id, category, status, added_by_user_id FROM catalog_items WHERE id = ?')
      .get(itemId) as
      | {
          id: number;
          title_id: number;
          category: TitleCategory;
          status: CatalogStatus;
          added_by_user_id: number;
        }
      | undefined;

    if (!existing) {
      throw new AppError(404, 'Позиция каталога не найдена.');
    }

    const isAdmin = !actor || actor.role === 'admin';
    const isOwner = Boolean(actor && existing.added_by_user_id === actor.id);

    if ((updates.category !== undefined || updates.status !== undefined) && !isAdmin) {
      throw new AppError(403, 'Только администратор может изменять категорию или статус лота.');
    }

    const hasWhyWatchUpdate = Object.prototype.hasOwnProperty.call(updates, 'why_watch');
    let cleanWhyWatch: string | null | undefined = undefined;
    if (hasWhyWatchUpdate && updates.why_watch !== undefined) {
      if (!isAdmin && !isOwner) {
        throw new AppError(
          403,
          'Вы можете редактировать поле «Почему стоит посмотреть» только у своих лотов.'
        );
      }
      if (!isAdmin && existing.status !== 'active') {
        throw new AppError(
          409,
          'Нельзя редактировать комментарий у архивного или уже завершившегося лота.'
        );
      }
      if (updates.why_watch === null) {
        cleanWhyWatch = null;
      } else if (typeof updates.why_watch === 'string') {
        const trimmed = updates.why_watch.trim();
        if (trimmed.length > 1000) {
          throw new AppError(
            400,
            'Комментарий «Почему стоит посмотреть» не должен превышать 1000 символов.'
          );
        }
        cleanWhyWatch = trimmed.length > 0 ? trimmed : null;
      } else {
        throw new AppError(400, 'Поле «Почему стоит посмотреть» должно быть строкой.');
      }
    }

    const nextCategory =
      updates.category !== undefined ? assertValidCategory(updates.category) : existing.category;

    if (nextCategory !== existing.category) {
      const activeAuction = db
        .prepare(
          `SELECT a.name
           FROM auction_lots al
           JOIN auctions a ON a.id = al.auction_id
           WHERE al.catalog_item_id = ? AND al.is_active = 1 AND a.status = 'active'
           LIMIT 1`
        )
        .get(itemId) as { name: string } | undefined;
      if (activeAuction) {
        throw new AppError(
          409,
          `Нельзя менять категорию лота, пока он участвует в запущенном аукционе «${activeAuction.name}».`
        );
      }
    }

    let nextStatus = existing.status;
    if (updates.status !== undefined) {
      if (updates.status !== 'active' && updates.status !== 'archived') {
        throw new AppError(400, 'Недопустимый статус позиции каталога (active или archived).');
      }
      if (updates.status === 'archived') {
        const activeAuction = db
          .prepare(
            `SELECT a.name
             FROM auction_lots al
             JOIN auctions a ON a.id = al.auction_id
             WHERE al.catalog_item_id = ? AND al.is_active = 1 AND a.status = 'active'
             LIMIT 1`
          )
          .get(itemId) as { name: string } | undefined;
        if (activeAuction) {
          throw new AppError(
            409,
            `Нельзя архивировать лот, пока он участвует в запущенном аукционе «${activeAuction.name}».`
          );
        }
      }
      if (updates.status === 'active' && hasCatalogItemWonAuction(db, itemId)) {
        throw new AppError(
          409,
          'Победивший раунд остаётся в архиве для сохранения истории. Верните тайтл в новый раунд со страницы «Победители» или через «Добавить лот».'
        );
      }
      if (updates.status === 'active') {
        const otherActive = db
          .prepare(
            "SELECT id FROM catalog_items WHERE title_id = ? AND status = 'active' AND id != ? LIMIT 1"
          )
          .get(existing.title_id, itemId);
        if (otherActive) {
          throw new AppError(409, 'Для этого тайтла уже существует активный лот.');
        }
      }
      nextStatus = updates.status;
    }

    if (nextCategory !== existing.category || nextStatus !== existing.status) {
      db.prepare('UPDATE catalog_items SET category = ?, status = ? WHERE id = ?').run(
        nextCategory,
        nextStatus,
        itemId
      );
    }
    if (nextStatus === 'archived') {
      db.prepare(
        `DELETE FROM auction_lots
         WHERE catalog_item_id = ?
           AND auction_id IN (SELECT id FROM auctions WHERE status = 'draft')`
      ).run(itemId);
    }
    if (cleanWhyWatch !== undefined) {
      db.prepare("UPDATE titles SET why_watch = ?, updated_at = datetime('now') WHERE id = ?").run(
        cleanWhyWatch,
        existing.title_id
      );
    }
  });
  tx.immediate();

  return getCatalogItemById(db, itemId, actor?.id ?? null);
}

export interface PlaceCatalogBetOptions {
  lucky?: boolean;
  randomIntFn?: (min: number, max: number) => number;
}

interface RawLotBetRow {
  id: number;
  auction_id: number | null;
  catalog_item_id: number;
  lot_id: number | null;
  user_id: number;
  username: string;
  amount: number;
  is_lucky: number;
  staked_amount: number | null;
  luck_multiplier: number | null;
  created_at: string;
  title_name?: string;
}

function mapLotBetRow(row: RawLotBetRow): LotBetDTO {
  const isLucky = row.is_lucky === 1;
  return {
    id: row.id,
    auction_id: row.auction_id,
    catalog_item_id: row.catalog_item_id,
    lot_id: row.lot_id,
    user_id: row.user_id,
    username: row.username,
    amount: Math.round(row.amount),
    is_lucky: isLucky,
    staked_amount: isLucky ? row.staked_amount : null,
    luck_multiplier: isLucky ? row.luck_multiplier : null,
    created_at: row.created_at,
    ...(row.title_name !== undefined ? { title_name: row.title_name } : {}),
  };
}

/**
 * Atomically places a coin bet on an active catalog item.
 * Validates balance, blocks betting if item is locked in an active auction,
 * updates users.coins_balance + catalog_items.coins_total + draft auction lots,
 * and records both lot_bets and coin_transactions in a single IMMEDIATE transaction.
 *
 * When `options.lucky` is true, deducts the staked amount from balance and rolls
 * a bell-curve weighted multiplier in {0, 0.5, 0.75, 1, 2, 3, 4}, adding the
 * rounded integer `Math.round(amount * multiplier)` to the lot and logging the
 * full lucky roll details in `lot_bets`.
 */
export function placeCatalogBet(
  db: AppDatabase,
  userId: number,
  catalogItemId: number,
  amountInput: unknown,
  options?: PlaceCatalogBetOptions
): PlaceBetResponseDTO {
  const stakedAmount = Number(amountInput);
  if (!Number.isInteger(stakedAmount) || stakedAmount <= 0) {
    throw new AppError(400, 'Сумма ставки должна быть положительным целым числом.');
  }

  const isLucky = options?.lucky === true;
  const rollRandomInt = options?.randomIntFn ?? randomInt;

  const tx = db.transaction(() => {
    const item = db
      .prepare('SELECT id, status, coins_total FROM catalog_items WHERE id = ?')
      .get(catalogItemId) as { id: number; status: CatalogStatus; coins_total: number } | undefined;

    if (!item) {
      throw new AppError(404, 'Позиция каталога не найдена.');
    }
    if (hasCatalogItemWonAuction(db, catalogItemId)) {
      throw new AppError(409, 'Этот тайтл уже победил в аукционе. Ставки закрыты.');
    }
    if (item.status !== 'active') {
      throw new AppError(400, 'Нельзя делать ставки на архивный тайтл.');
    }

    const locked = db
      .prepare(
        `SELECT a.id, a.name
         FROM auction_lots al
         JOIN auctions a ON a.id = al.auction_id
         WHERE al.catalog_item_id = ? AND al.is_active = 1 AND a.status = 'active'
         LIMIT 1`
      )
      .get(catalogItemId) as { id: number; name: string } | undefined;

    if (locked) {
      throw new AppError(
        409,
        `Ставки заблокированы: тайтл участвует в запущенном аукционе «${locked.name}».`
      );
    }

    const user = db
      .prepare('SELECT id, username, coins_balance FROM users WHERE id = ?')
      .get(userId) as { id: number; username: string; coins_balance: number } | undefined;

    if (!user) {
      throw new AppError(404, 'Пользователь не найден.');
    }
    const lockedOutgoingCoins = getLockedOutgoingCoins(db, userId);
    const availableBalance = Math.max(0, user.coins_balance - lockedOutgoingCoins);
    if (availableBalance < stakedAmount) {
      throw new AppError(
        400,
        lockedOutgoingCoins > 0
          ? `Недостаточно свободных е-баллов. Доступно: ${availableBalance}, требуется: ${stakedAmount} (в активных обменах зарезервировано ${lockedOutgoingCoins}).`
          : `Недостаточно е-баллов. Доступно: ${user.coins_balance}, требуется: ${stakedAmount}.`
      );
    }

    let multiplier: LuckyMultiplier = 1;
    if (isLucky) {
      const ticket = rollRandomInt(0, LUCKY_TOTAL_WEIGHT);
      multiplier = pickWeightedLuckyMultiplier(ticket);
    }
    // Always produce a whole integer; floor sub-1 multipliers so ×0.5/×0.75 genuinely reduce 1–2 coin bets
    const effectiveAmount = Math.max(
      0,
      multiplier < 1 ? Math.floor(stakedAmount * multiplier) : Math.round(stakedAmount * multiplier)
    );

    const debitRes = db
      .prepare('UPDATE users SET coins_balance = coins_balance - ? WHERE id = ? AND coins_balance >= ?')
      .run(stakedAmount, userId, stakedAmount + lockedOutgoingCoins);
    if (debitRes.changes !== 1) {
      throw new AppError(400, 'Недостаточно свободных е-баллов для выполнения ставки.');
    }

    if (effectiveAmount > 0) {
      db.prepare(
        'UPDATE catalog_items SET coins_total = CAST(ROUND(coins_total + ?) AS INTEGER) WHERE id = ?'
      ).run(effectiveAmount, catalogItemId);

      // Keep any draft auction lots pointing to this catalog item synchronized
      db.prepare(
        `UPDATE auction_lots
         SET coins_total = (SELECT CAST(ROUND(coins_total) AS INTEGER) FROM catalog_items WHERE id = ?)
         WHERE catalog_item_id = ?
           AND auction_id IN (SELECT id FROM auctions WHERE status = 'draft')`
      ).run(catalogItemId, catalogItemId);
    }

    const betInfo = db
      .prepare(
        `INSERT INTO lot_bets (
           auction_id, catalog_item_id, lot_id, user_id, amount,
           is_lucky, staked_amount, luck_multiplier
         )
         VALUES (NULL, ?, NULL, ?, ?, ?, ?, ?)`
      )
      .run(
        catalogItemId,
        userId,
        effectiveAmount,
        isLucky ? 1 : 0,
        isLucky ? stakedAmount : null,
        isLucky ? multiplier : null
      );

    const createdBetRow = db
      .prepare(
        `SELECT
           lb.id, lb.auction_id, lb.catalog_item_id, lb.lot_id, lb.user_id,
           u.username, lb.amount, lb.is_lucky, lb.staked_amount, lb.luck_multiplier, lb.created_at
         FROM lot_bets lb
         JOIN users u ON u.id = lb.user_id
         WHERE lb.id = ?`
      )
      .get(Number(betInfo.lastInsertRowid)) as RawLotBetRow;

    const createdBet = mapLotBetRow(createdBetRow);

    db.prepare(
      `INSERT INTO coin_transactions (user_id, amount, reason, related_catalog_item_id)
       VALUES (?, ?, 'bet', ?)`
    ).run(userId, -stakedAmount, catalogItemId);

    const updatedUser = db
      .prepare('SELECT coins_balance FROM users WHERE id = ?')
      .get(userId) as { coins_balance: number };

    const luckyRoll: LuckyBetRollDTO | undefined = isLucky
      ? {
          lucky: true,
          staked_amount: stakedAmount,
          multiplier,
          final_amount: effectiveAmount,
        }
      : undefined;

    return {
      coins_balance: updatedUser.coins_balance,
      bet: createdBet,
      lucky_roll: luckyRoll,
    };
  });

  const result = tx.immediate();
  return {
    catalog_item: getCatalogItemById(db, catalogItemId, userId),
    coins_balance: result.coins_balance,
    bet: result.bet,
    ...(result.lucky_roll ? { lucky_roll: result.lucky_roll } : {}),
  };
}

export function listCatalogItemBets(db: AppDatabase, catalogItemId: number): LotBetDTO[] {
  const exists = db.prepare('SELECT id FROM catalog_items WHERE id = ?').get(catalogItemId);
  if (!exists) {
    throw new AppError(404, 'Позиция каталога не найдена.');
  }

  const rows = db
    .prepare(
      `SELECT
         lb.id, lb.auction_id, lb.catalog_item_id, lb.lot_id, lb.user_id,
         u.username, lb.amount, lb.is_lucky, lb.staked_amount, lb.luck_multiplier,
         lb.created_at, t.name AS title_name
       FROM lot_bets lb
       JOIN users u ON u.id = lb.user_id
       JOIN catalog_items ci ON ci.id = lb.catalog_item_id
       JOIN titles t ON t.id = ci.title_id
       WHERE lb.catalog_item_id = ?
       ORDER BY lb.id DESC`
    )
    .all(catalogItemId) as RawLotBetRow[];

  return rows.map(mapLotBetRow);
}

export function listUserBets(db: AppDatabase, userId: number): LotBetDTO[] {
  const rows = db
    .prepare(
      `SELECT
         lb.id, lb.auction_id, lb.catalog_item_id, lb.lot_id, lb.user_id,
         u.username, lb.amount, lb.is_lucky, lb.staked_amount, lb.luck_multiplier,
         lb.created_at, t.name AS title_name
       FROM lot_bets lb
       JOIN users u ON u.id = lb.user_id
       JOIN catalog_items ci ON ci.id = lb.catalog_item_id
       JOIN titles t ON t.id = ci.title_id
       WHERE lb.user_id = ?
       ORDER BY lb.id DESC
       LIMIT 100`
    )
    .all(userId) as RawLotBetRow[];

  return rows.map(mapLotBetRow);
}

/**
 * Admin-only refund of all current bets on a catalog item with complete audit trail
 * in `coin_transactions`. Blocked if item is currently in an active auction.
 */
export function refundCatalogItemBets(
  db: AppDatabase,
  catalogItemId: number
): { refunded_users: number; refunded_total: number; catalog_item: CatalogItemDTO } {
  const tx = db.transaction(() => {
    const item = db
      .prepare('SELECT id, status, coins_total FROM catalog_items WHERE id = ?')
      .get(catalogItemId) as { id: number; status: CatalogStatus; coins_total: number } | undefined;

    if (!item) {
      throw new AppError(404, 'Позиция каталога не найдена.');
    }
    if (hasCatalogItemWonAuction(db, catalogItemId)) {
      throw new AppError(409, 'Нельзя вернуть ставки по лоту, который уже победил в аукционе.');
    }
    if (item.status !== 'active') {
      throw new AppError(409, 'Возврат ставок доступен только для активных позиций каталога.');
    }

    const locked = db
      .prepare(
        `SELECT a.id
         FROM auction_lots al
         JOIN auctions a ON a.id = al.auction_id
         WHERE al.catalog_item_id = ? AND al.is_active = 1 AND a.status = 'active'
         LIMIT 1`
      )
      .get(catalogItemId);

    if (locked) {
      throw new AppError(409, 'Нельзя вернуть ставки, пока тайтл участвует в запущенном аукционе.');
    }

    // Refund based on actually staked coins (COALESCE(staked_amount, amount)), never lucky-multiplied amounts
    const grouped = db
      .prepare(
        `SELECT user_id, CAST(ROUND(SUM(COALESCE(staked_amount, amount))) AS INTEGER) AS total
         FROM lot_bets
         WHERE catalog_item_id = ?
         GROUP BY user_id
         HAVING SUM(COALESCE(staked_amount, amount)) > 0`
      )
      .all(catalogItemId) as Array<{ user_id: number; total: number }>;

    if (grouped.length === 0) {
      throw new AppError(400, 'По этой позиции каталога нет ставок для возврата.');
    }

    const remainingPool = Math.max(0, Math.floor(item.coins_total));
    if (remainingPool <= 0) {
      throw new AppError(400, 'По этой позиции каталога не осталось доступных е-баллов для возврата.');
    }

    const totalStaked = grouped.reduce((sum, row) => sum + row.total, 0);
    // Cap total refund by remaining coins_total (e.g. after 25% post-auction decay)
    const scale = totalStaked > remainingPool ? remainingPool / totalStaked : 1;

    let refundedUsers = 0;
    let refundedTotal = 0;
    for (const row of grouped) {
      const refundAmount = scale < 1 ? Math.floor(row.total * scale) : row.total;
      if (refundAmount <= 0) continue;
      db.prepare('UPDATE users SET coins_balance = coins_balance + ? WHERE id = ?').run(
        refundAmount,
        row.user_id
      );
      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason, related_catalog_item_id)
         VALUES (?, ?, 'refund', ?)`
      ).run(row.user_id, refundAmount, catalogItemId);
      refundedUsers += 1;
      refundedTotal += refundAmount;
    }

    db.prepare('DELETE FROM lot_bets WHERE catalog_item_id = ?').run(catalogItemId);
    db.prepare('UPDATE catalog_items SET coins_total = 0 WHERE id = ?').run(catalogItemId);
    db.prepare(
      `UPDATE auction_lots
       SET coins_total = 0
       WHERE catalog_item_id = ?
         AND auction_id IN (SELECT id FROM auctions WHERE status = 'draft')`
    ).run(catalogItemId);

    return { refunded_users: refundedUsers, refunded_total: refundedTotal };
  });

  const summary = tx.immediate();
  return {
    ...summary,
    catalog_item: getCatalogItemById(db, catalogItemId, null),
  };
}

/**
 * Aggregates global statistics for all lucky bets (`is_lucky = 1`):
 * total staked e-points, total effective e-points added to lots, total count,
 * and breakdown of how many times each multiplier rolled.
 */
export function getLuckyBetStats(db: AppDatabase): LuckyBetStatsDTO {
  const totalsRow = db
    .prepare(
      `SELECT
         COUNT(*) AS total_bets,
         COALESCE(SUM(COALESCE(staked_amount, amount)), 0) AS total_staked,
         COALESCE(SUM(amount), 0) AS total_effective
       FROM lot_bets
       WHERE is_lucky = 1`
    )
    .get() as {
    total_bets: number;
    total_staked: number;
    total_effective: number;
  };

  const multiplierRows = db
    .prepare(
      `SELECT
         luck_multiplier,
         COUNT(*) AS count,
         COALESCE(SUM(COALESCE(staked_amount, amount)), 0) AS staked_sum,
         COALESCE(SUM(amount), 0) AS effective_sum
       FROM lot_bets
       WHERE is_lucky = 1 AND luck_multiplier IS NOT NULL
       GROUP BY luck_multiplier`
    )
    .all() as Array<{
    luck_multiplier: number;
    count: number;
    staked_sum: number;
    effective_sum: number;
  }>;

  const multipliers: LuckyBetMultiplierStatDTO[] = LUCKY_MULTIPLIERS.map((multiplier) => {
    const matched = multiplierRows.filter(
      (row) => Math.abs(Number(row.luck_multiplier) - multiplier) < 1e-6
    );
    const count = matched.reduce((acc, row) => acc + Number(row.count), 0);
    const staked_sum = matched.reduce((acc, row) => acc + Number(row.staked_sum), 0);
    const effective_sum = matched.reduce((acc, row) => acc + Number(row.effective_sum), 0);
    return {
      multiplier,
      count,
      staked_sum,
      effective_sum,
    };
  });

  return {
    total_bets: Number(totalsRow.total_bets ?? 0),
    total_staked: Number(totalsRow.total_staked ?? 0),
    total_effective: Number(totalsRow.total_effective ?? 0),
    multipliers,
  };
}

export function getUserTotalCatalogStaked(db: AppDatabase, userId: number): number {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(COALESCE(staked_amount, amount)), 0) AS total_staked
       FROM lot_bets
       WHERE user_id = ?`
    )
    .get(userId) as { total_staked: number } | undefined;
  return Number(row?.total_staked ?? 0);
}
