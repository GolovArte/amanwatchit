import type { AppDatabase } from '../db/database.ts';
import type {
  CalendarEventDTO,
  CalendarScope,
  CalendarSourceKind,
  CatalogItemDTO,
  SiteAppearanceSettingsDTO,
  TitleCategory,
  TitleLotStatus,
  TitleSeasonDTO,
  UserRole,
  WatchedCollectionDTO,
  WatchedCollectionSortOrder,
  WatchedEntryDTO,
  WatchedMediaDomain,
  WatchedUserSummaryDTO,
  WatchStatus,
} from '../../src/types/index.ts';
import {
  getMediaDomainForEntry,
  getWatchStatusLabel,
  isComicEntry,
  isGameEntry,
  isMangaEntry,
} from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';
import type { ComicVineClient } from '../integrations/comicvineClient.ts';
import type { IgdbClient } from '../integrations/igdbClient.ts';
import type { MangaDexClient } from '../integrations/mangadexClient.ts';
import type { TmdbClient } from '../integrations/tmdbClient.ts';
import {
  assertValidCategory,
  getCatalogItemById,
  getTitleById,
  getTitlesMapByIds,
  hasTitleWonAuction,
  resolveOrCreateComicVineTitle,
  resolveOrCreateIgdbTitle,
  resolveOrCreateMangaDexTitle,
  resolveOrCreateManualTitle,
  resolveOrCreateTmdbTitle,
} from './titleCatalogService.ts';
import { evaluateWatchedReviewReward } from './watchedRewardService.ts';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const VALID_WATCH_STATUSES: ReadonlySet<WatchStatus> = new Set([
  'watched',
  'watching',
  'plan_to_watch',
]);

export function assertValidWatchStatus(value: unknown): WatchStatus {
  if (typeof value !== 'string' || !VALID_WATCH_STATUSES.has(value as WatchStatus)) {
    throw new AppError(
      400,
      'Неверный статус просмотра. Допустимы: watched, watching, plan_to_watch.'
    );
  }
  return value as WatchStatus;
}

function assertValidDateString(value: unknown, label: string): string {
  const str = typeof value === 'string' ? value.trim() : '';
  if (!DATE_RE.test(str)) {
    throw new AppError(400, `${label} должна быть в формате ГГГГ-ММ-ДД.`);
  }
  const parsed = new Date(`${str}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== str) {
    throw new AppError(400, `Указана некорректная календарная дата (${label}).`);
  }
  return str;
}

function assertValidWatchedDate(value: unknown, label: string): string {
  const str = typeof value === 'string' ? value.trim() : '';
  if (MONTH_RE.test(str)) {
    const [yearStr, monthStr] = str.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    if (!Number.isInteger(year) || year < 1900 || year > 2100 || month < 1 || month > 12) {
      throw new AppError(400, `Указан некорректный месяц (${label}).`);
    }
    return str;
  }
  return assertValidDateString(str, label);
}

function parseOptionalTime(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const str = String(value).trim();
  if (!str) return null;
  if (!TIME_RE.test(str)) {
    throw new AppError(400, 'Время должно быть в формате ЧЧ:ММ (например, 20:00).');
  }
  return str;
}

function parseOptionalRating(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1 || num > 10) {
    throw new AppError(400, 'Оценка должна быть целым числом от 1 до 10.');
  }
  return num;
}

function parseEpisodeProgress(
  seasonInput: unknown,
  episodeInput: unknown,
  mode: 'series' | 'manga' | 'comic' | 'game' = 'series'
): { watchedSeason: number; watchedEpisode: number } {
  if (mode === 'game') {
    return { watchedSeason: 0, watchedEpisode: 0 };
  }

  const rawSeason =
    seasonInput === undefined || seasonInput === null || seasonInput === ''
      ? 0
      : Number(seasonInput);
  const rawEpisode =
    episodeInput === undefined || episodeInput === null || episodeInput === ''
      ? 0
      : Number(episodeInput);

  if (mode === 'comic') {
    if (!Number.isInteger(rawEpisode) || rawEpisode < 0 || rawEpisode > 10000) {
      throw new AppError(400, 'Номер выпуска должен быть целым числом от 0 до 10000.');
    }
    return { watchedSeason: 0, watchedEpisode: rawEpisode };
  }

  if (mode === 'manga') {
    if (!Number.isInteger(rawSeason) || rawSeason < 0 || rawSeason > 500) {
      throw new AppError(400, 'Номер тома должен быть целым числом от 0 до 500.');
    }
    if (!Number.isInteger(rawEpisode) || rawEpisode < 0 || rawEpisode > 10000) {
      throw new AppError(400, 'Номер главы должен быть целым числом от 0 до 10000.');
    }
    return { watchedSeason: rawSeason, watchedEpisode: rawEpisode };
  }

  if (!Number.isInteger(rawSeason) || rawSeason < 0 || rawSeason > 200) {
    throw new AppError(400, 'Номер сезона должен быть целым числом от 0 до 200.');
  }
  if (!Number.isInteger(rawEpisode) || rawEpisode < 0 || rawEpisode > 5000) {
    throw new AppError(400, 'Номер эпизода должен быть целым числом от 0 до 5000.');
  }
  if (rawSeason === 0 || rawEpisode === 0) {
    return { watchedSeason: 0, watchedEpisode: 0 };
  }
  return { watchedSeason: rawSeason, watchedEpisode: rawEpisode };
}

function getProgressModeForCategory(category: TitleCategory): 'series' | 'manga' | 'comic' | 'game' {
  if (category === 'game') return 'game';
  if (category === 'manga') return 'manga';
  if (category === 'comic') return 'comic';
  return 'series';
}

function parseOptionalManualSeasons(value: unknown): TitleSeasonDTO[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) {
    throw new AppError(400, 'Поле сезонов должно быть массивом.');
  }
  if (value.length === 0) return undefined;
  if (value.length > 50) {
    throw new AppError(400, 'Можно указать не более 50 сезонов.');
  }
  const seen = new Set<number>();
  const result: TitleSeasonDTO[] = [];
  for (const item of value) {
    const obj = item as { season_number?: unknown; episode_count?: unknown; name?: unknown };
    const seasonNum = Number(obj?.season_number);
    const epCount = Number(obj?.episode_count);
    if (!Number.isInteger(seasonNum) || seasonNum < 1 || seasonNum > 200) {
      throw new AppError(400, 'Номер сезона должен быть целым числом от 1 до 200.');
    }
    if (!Number.isInteger(epCount) || epCount < 1 || epCount > 1000) {
      throw new AppError(400, 'Количество эпизодов в сезоне должно быть от 1 до 1000.');
    }
    if (seen.has(seasonNum)) {
      throw new AppError(400, 'Номера сезонов не должны повторяться.');
    }
    seen.add(seasonNum);
    const cleanName =
      typeof obj?.name === 'string' && obj.name.trim()
        ? obj.name.trim().slice(0, 80)
        : `Сезон ${seasonNum}`;
    result.push({ season_number: seasonNum, name: cleanName, episode_count: epCount });
  }
  return result.sort((a, b) => a.season_number - b.season_number);
}

interface WatchedRow {
  id: number;
  title_id: number | null;
  custom_name: string | null;
  category: TitleCategory;
  watch_status: WatchStatus;
  watched_season: number;
  watched_episode: number;
  watched_date: string;
  rating: number | null;
  notes: string | null;
  added_by_user_id: number;
  added_by_username: string;
  created_at: string;
}

function countReviewsForEntry(
  db: AppDatabase,
  titleId: number | null,
  customName: string | null
): number {
  if (titleId !== null) {
    const row = db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM watched_entries WHERE title_id = ? AND watch_status = 'watched'"
      )
      .get(titleId) as { cnt: number };
    return row.cnt;
  }
  if (customName) {
    const row = db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM watched_entries WHERE title_id IS NULL AND LOWER(custom_name) = LOWER(?) AND watch_status = 'watched'"
      )
      .get(customName) as { cnt: number };
    return row.cnt;
  }
  return 0;
}

function getTitleLotStatus(db: AppDatabase, titleId: number | null): TitleLotStatus {
  if (titleId === null) return 'none';
  const activeLot = db
    .prepare("SELECT id FROM catalog_items WHERE title_id = ? AND status = 'active' LIMIT 1")
    .get(titleId);
  if (activeLot) {
    return 'in_lots';
  }
  if (hasTitleWonAuction(db, titleId)) {
    return 'winner';
  }
  return 'none';
}

function hydrateWatchedRow(db: AppDatabase, row: WatchedRow): WatchedEntryDTO {
  const title = row.title_id ? getTitleById(db, row.title_id) : null;
  const reviewsCount = countReviewsForEntry(db, row.title_id, row.custom_name);
  const lotStatus = getTitleLotStatus(db, row.title_id);
  return {
    id: row.id,
    title_id: row.title_id,
    name: title?.name ?? row.custom_name ?? 'Без названия',
    category: row.category,
    watch_status: row.watch_status ?? 'watched',
    watched_season: row.watched_season ?? 0,
    watched_episode: row.watched_episode ?? 0,
    watched_date: row.watched_date,
    rating: row.rating,
    notes: row.notes,
    added_by_user_id: row.added_by_user_id,
    added_by_username: row.added_by_username,
    created_at: row.created_at,
    reviews_count: reviewsCount,
    lot_status: lotStatus,
    title,
  };
}

function getWatchedRowById(db: AppDatabase, entryId: number): WatchedRow | undefined {
  return db
    .prepare(
      `SELECT
         w.id, w.title_id, w.custom_name, w.category, w.watch_status,
         w.watched_season, w.watched_episode, w.watched_date,
         w.rating, w.notes, w.added_by_user_id, w.created_at,
         u.username AS added_by_username
       FROM watched_entries w
       JOIN users u ON u.id = w.added_by_user_id
       WHERE w.id = ?`
    )
    .get(entryId) as WatchedRow | undefined;
}

export function listWatchedUsers(db: AppDatabase): WatchedUserSummaryDTO[] {
  return db
    .prepare(
      `SELECT
         u.id,
         u.username,
         u.role,
         COALESCE(SUM(CASE WHEN w.watch_status = 'watched' THEN 1 ELSE 0 END), 0) AS watched_count,
         COALESCE(SUM(CASE WHEN w.watch_status = 'watching' THEN 1 ELSE 0 END), 0) AS watching_count,
         COALESCE(SUM(CASE WHEN w.watch_status = 'plan_to_watch' THEN 1 ELSE 0 END), 0) AS plan_to_watch_count
       FROM users u
       LEFT JOIN watched_entries w ON w.added_by_user_id = u.id
       WHERE u.is_active = 1
       GROUP BY u.id
       ORDER BY u.id ASC`
    )
    .all() as WatchedUserSummaryDTO[];
}

export function listWatchedEntries(
  db: AppDatabase,
  filterUserId?: number,
  filterStatus?: WatchStatus,
  filterTitleId?: number
): WatchedEntryDTO[] {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filterUserId !== undefined) {
    conditions.push('w.added_by_user_id = ?');
    params.push(filterUserId);
  }
  if (filterStatus !== undefined) {
    conditions.push('w.watch_status = ?');
    params.push(assertValidWatchStatus(filterStatus));
  }
  if (filterTitleId !== undefined) {
    conditions.push('w.title_id = ?');
    params.push(filterTitleId);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT
         w.id, w.title_id, w.custom_name, w.category, w.watch_status,
         w.watched_season, w.watched_episode, w.watched_date,
         w.rating, w.notes, w.added_by_user_id, w.created_at,
         u.username AS added_by_username
       FROM watched_entries w
       JOIN users u ON u.id = w.added_by_user_id
       ${whereClause}
       ORDER BY w.watched_date DESC, w.id DESC`
    )
    .all(...params) as WatchedRow[];

  return rows.map((row) => hydrateWatchedRow(db, row));
}

export function listWatchedReviewsForEntry(
  db: AppDatabase,
  entryId: number
): WatchedEntryDTO[] {
  const anchor = db
    .prepare('SELECT id, title_id, custom_name FROM watched_entries WHERE id = ?')
    .get(entryId) as { id: number; title_id: number | null; custom_name: string | null } | undefined;

  if (!anchor) {
    throw new AppError(404, 'Запись в списке просмотра не найдена.');
  }

  let rows: WatchedRow[];
  if (anchor.title_id !== null) {
    rows = db
      .prepare(
        `SELECT
           w.id, w.title_id, w.custom_name, w.category, w.watch_status,
           w.watched_season, w.watched_episode, w.watched_date,
           w.rating, w.notes, w.added_by_user_id, w.created_at,
           u.username AS added_by_username
         FROM watched_entries w
         JOIN users u ON u.id = w.added_by_user_id
         WHERE w.title_id = ? AND w.watch_status = 'watched'
         ORDER BY
           CASE WHEN w.notes IS NOT NULL AND TRIM(w.notes) != '' THEN 0 ELSE 1 END,
           w.watched_date DESC,
           w.id DESC`
      )
      .all(anchor.title_id) as WatchedRow[];
  } else if (anchor.custom_name) {
    rows = db
      .prepare(
        `SELECT
           w.id, w.title_id, w.custom_name, w.category, w.watch_status,
           w.watched_season, w.watched_episode, w.watched_date,
           w.rating, w.notes, w.added_by_user_id, w.created_at,
           u.username AS added_by_username
         FROM watched_entries w
         JOIN users u ON u.id = w.added_by_user_id
         WHERE w.title_id IS NULL AND LOWER(w.custom_name) = LOWER(?) AND w.watch_status = 'watched'
         ORDER BY
           CASE WHEN w.notes IS NOT NULL AND TRIM(w.notes) != '' THEN 0 ELSE 1 END,
           w.watched_date DESC,
           w.id DESC`
      )
      .all(anchor.custom_name) as WatchedRow[];
  } else {
    rows = db
      .prepare(
        `SELECT
           w.id, w.title_id, w.custom_name, w.category, w.watch_status,
           w.watched_season, w.watched_episode, w.watched_date,
           w.rating, w.notes, w.added_by_user_id, w.created_at,
           u.username AS added_by_username
         FROM watched_entries w
         JOIN users u ON u.id = w.added_by_user_id
         WHERE w.id = ? AND w.watch_status = 'watched'`
      )
      .all(anchor.id) as WatchedRow[];
  }

  return rows.map((row) => hydrateWatchedRow(db, row));
}

export async function createWatchedEntry(
  db: AppDatabase,
  tmdbClient: TmdbClient,
  userId: number,
  payload: {
    title_id?: unknown;
    tmdb_id?: unknown;
    igdb_id?: unknown;
    mangadex_id?: unknown;
    comicvine_id?: unknown;
    media_type?: unknown;
    name?: unknown;
    category?: unknown;
    watch_status?: unknown;
    watched_season?: unknown;
    watched_episode?: unknown;
    seasons?: unknown;
    watched_date?: unknown;
    rating?: unknown;
    notes?: unknown;
  },
  igdbClient?: IgdbClient,
  mangadexClient?: MangaDexClient,
  comicvineClient?: ComicVineClient
): Promise<WatchedEntryDTO> {
  const watchStatus: WatchStatus =
    payload.watch_status !== undefined && payload.watch_status !== null && payload.watch_status !== ''
      ? assertValidWatchStatus(payload.watch_status)
      : 'watched';

  const isGameRequest =
    payload.category === 'game' ||
    payload.media_type === 'game' ||
    (payload.igdb_id !== undefined && payload.igdb_id !== null && payload.igdb_id !== '');

  const isMangaRequest =
    payload.category === 'manga' ||
    payload.media_type === 'manga' ||
    (typeof payload.mangadex_id === 'string' && payload.mangadex_id.trim().length > 0);

  const isComicRequest =
    payload.category === 'comic' ||
    payload.media_type === 'comic' ||
    (payload.comicvine_id !== undefined && payload.comicvine_id !== null && payload.comicvine_id !== '');

  const isReadingRequest = isMangaRequest || isComicRequest;

  const manualSeasons =
    isGameRequest || isReadingRequest ? undefined : parseOptionalManualSeasons(payload.seasons);

  const watchedDate = assertValidWatchedDate(
    payload.watched_date ?? new Date().toISOString().slice(0, 10),
    isGameRequest ? 'Дата прохождения' : isReadingRequest ? 'Дата прочтения' : 'Дата просмотра'
  );
  const rating = watchStatus === 'watched' ? parseOptionalRating(payload.rating) : null;
  if (watchStatus === 'watched' && rating === null) {
    throw new AppError(
      400,
      isGameRequest
        ? 'Укажите оценку для пройденной игры (от 0.5 до 5 звёзд).'
        : isReadingRequest
          ? 'Укажите оценку для прочитанного тайтла (от 0.5 до 5 звёзд).'
          : 'Укажите оценку для просмотренного тайтла (от 0.5 до 5 звёзд).'
    );
  }
  const notes =
    typeof payload.notes === 'string' && payload.notes.trim()
      ? payload.notes.trim().slice(0, 1000)
      : null;

  let titleId: number | null = null;
  let customName: string | null = null;
  let category: TitleCategory = payload.category
    ? assertValidCategory(payload.category)
    : isGameRequest
      ? 'game'
      : isMangaRequest
        ? 'manga'
        : isComicRequest
          ? 'comic'
          : 'movie';

  if (payload.title_id !== undefined && payload.title_id !== null && payload.title_id !== '') {
    const parsedId = Number(payload.title_id);
    if (!Number.isInteger(parsedId) || parsedId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор тайтла.');
    }
    const existingTitle = db.prepare('SELECT id FROM titles WHERE id = ?').get(parsedId) as
      | { id: number }
      | undefined;
    if (!existingTitle) {
      throw new AppError(404, 'Выбранный тайтл не найден.');
    }
    titleId = parsedId;

    if (!payload.category) {
      const catRow = db
        .prepare('SELECT category FROM catalog_items WHERE title_id = ? LIMIT 1')
        .get(parsedId) as { category: TitleCategory } | undefined;
      if (catRow) {
        category = catRow.category;
      } else {
        const resolvedTitle = getTitleById(db, parsedId);
        if (isGameEntry(null, resolvedTitle)) {
          category = 'game';
        } else if (isMangaEntry(null, resolvedTitle)) {
          category = 'manga';
        } else if (isComicEntry(null, resolvedTitle)) {
          category = 'comic';
        }
      }
    }
  } else if (typeof payload.mangadex_id === 'string' && payload.mangadex_id.trim()) {
    if (!mangadexClient) {
      throw new AppError(503, 'Клиент MangaDex не инициализирован на сервере.');
    }
    titleId = await resolveOrCreateMangaDexTitle(db, mangadexClient, payload.mangadex_id);
    if (!payload.category) {
      category = 'manga';
    }
  } else if (
    payload.comicvine_id !== undefined &&
    payload.comicvine_id !== null &&
    payload.comicvine_id !== ''
  ) {
    const parsedComicVineId = Number(payload.comicvine_id);
    if (!Number.isInteger(parsedComicVineId) || parsedComicVineId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор Comic Vine.');
    }
    if (!comicvineClient) {
      throw new AppError(503, 'Клиент Comic Vine не инициализирован на сервере.');
    }
    titleId = await resolveOrCreateComicVineTitle(db, comicvineClient, parsedComicVineId);
    if (!payload.category) {
      category = 'comic';
    }
  } else if (payload.igdb_id !== undefined && payload.igdb_id !== null && payload.igdb_id !== '') {
    const parsedIgdbId = Number(payload.igdb_id);
    if (!Number.isInteger(parsedIgdbId) || parsedIgdbId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор IGDB.');
    }
    if (!igdbClient) {
      throw new AppError(503, 'Клиент IGDB не инициализирован на сервере.');
    }
    titleId = await resolveOrCreateIgdbTitle(db, igdbClient, parsedIgdbId);
    if (!payload.category) {
      category = 'game';
    }
  } else if (payload.tmdb_id !== undefined && payload.tmdb_id !== null && payload.tmdb_id !== '') {
    const parsedTmdbId = Number(payload.tmdb_id);
    if (!Number.isInteger(parsedTmdbId) || parsedTmdbId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор TMDB.');
    }
    const mediaType: 'movie' | 'tv' = payload.media_type === 'tv' ? 'tv' : 'movie';
    const resolvedId = await resolveOrCreateTmdbTitle(db, tmdbClient, parsedTmdbId, mediaType);
    titleId = resolvedId;

    if (!payload.category) {
      const resolvedTitle = getTitleById(db, resolvedId);
      const lowerGenres = resolvedTitle.genres.map((g) => g.toLowerCase());
      if (lowerGenres.some((g) => g.includes('мультфильм') || g.includes('animation'))) {
        category = 'cartoon';
      } else if (resolvedTitle.media_type === 'tv') {
        category = 'series';
      } else {
        category = 'movie';
      }
    }
  } else {
    const cleaned = typeof payload.name === 'string' ? payload.name.trim() : '';
    if (cleaned.length < 1 || cleaned.length > 200) {
      throw new AppError(400, 'Выберите тайтл из списка или введите название (от 1 до 200 символов).');
    }
    // Always persist titles into the shared `titles` catalog
    titleId = resolveOrCreateManualTitle(db, cleaned, category, manualSeasons);
    customName = null;
  }

  const { watchedSeason, watchedEpisode } = parseEpisodeProgress(
    payload.watched_season,
    payload.watched_episode,
    getProgressModeForCategory(category)
  );

  const tx = db.transaction(() => {
    // Check if user already has this title in one of their lists
    const existingEntry = db
      .prepare(
        'SELECT id, watch_status, watched_season, watched_episode FROM watched_entries WHERE title_id = ? AND added_by_user_id = ? LIMIT 1'
      )
      .get(titleId, userId) as
      | { id: number; watch_status: WatchStatus; watched_season: number; watched_episode: number }
      | undefined;

    if (existingEntry) {
      if (existingEntry.watch_status === watchStatus) {
        const titleDto = titleId ? getTitleById(db, titleId) : null;
        const statusLabel = getWatchStatusLabel(
          watchStatus,
          getMediaDomainForEntry(category, titleDto)
        );
        throw new AppError(409, `Этот тайтл уже есть в вашем списке «${statusLabel}».`);
      }
      const nextSeason =
        payload.watched_season !== undefined ? watchedSeason : existingEntry.watched_season;
      const nextEpisode =
        payload.watched_episode !== undefined ? watchedEpisode : existingEntry.watched_episode;

      // Move existing entry to the target watch_status seamlessly
      db.prepare(
        `UPDATE watched_entries
         SET watch_status = ?, category = ?, watched_season = ?, watched_episode = ?,
             watched_date = ?, rating = ?, notes = COALESCE(?, notes)
         WHERE id = ?`
      ).run(
        watchStatus,
        category,
        nextSeason,
        nextEpisode,
        watchedDate,
        rating,
        notes,
        existingEntry.id
      );

      // Remove stale collection membership when leaving the 'watched' status
      if (existingEntry.watch_status === 'watched' && watchStatus !== 'watched') {
        db.prepare('DELETE FROM watched_collection_items WHERE watched_entry_id = ?').run(
          existingEntry.id
        );
      }

      const movedRow = getWatchedRowById(db, existingEntry.id)!;
      const reward = evaluateWatchedReviewReward(
        db,
        userId,
        movedRow.title_id,
        movedRow.id,
        movedRow.watch_status,
        movedRow.notes
      );
      return {
        ...hydrateWatchedRow(db, movedRow),
        reward,
      };
    }

    let entryId: number;
    try {
      const info = db
        .prepare(
          `INSERT INTO watched_entries (
             title_id, custom_name, category, watch_status,
             watched_season, watched_episode, watched_date, rating, notes, added_by_user_id
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          titleId,
          customName,
          category,
          watchStatus,
          watchedSeason,
          watchedEpisode,
          watchedDate,
          rating,
          notes,
          userId
        );
      entryId = Number(info.lastInsertRowid);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE constraint failed')) {
        throw new AppError(409, 'Этот тайтл уже добавлен в ваш список.');
      }
      throw err;
    }

    const row = getWatchedRowById(db, entryId)!;
    const reward = evaluateWatchedReviewReward(
      db,
      userId,
      row.title_id,
      row.id,
      row.watch_status,
      row.notes
    );
    return {
      ...hydrateWatchedRow(db, row),
      reward,
    };
  });

  return tx.immediate();
}

export function updateWatchedEntry(
  db: AppDatabase,
  entryId: number,
  actorUserId: number,
  actorRole: UserRole,
  payload: {
    watch_status?: unknown;
    category?: unknown;
    watched_season?: unknown;
    watched_episode?: unknown;
    watched_date?: unknown;
    rating?: unknown;
    notes?: unknown;
  }
): WatchedEntryDTO {
  const tx = db.transaction(() => {
    const existing = db
      .prepare(
        `SELECT id, title_id, added_by_user_id, category, watch_status, watched_season, watched_episode, watched_date, rating, notes
         FROM watched_entries
         WHERE id = ?`
      )
      .get(entryId) as
      | {
          id: number;
          title_id: number | null;
          added_by_user_id: number;
          category: TitleCategory;
          watch_status: WatchStatus;
          watched_season: number;
          watched_episode: number;
          watched_date: string;
          rating: number | null;
          notes: string | null;
        }
      | undefined;

    if (!existing) {
      throw new AppError(404, 'Запись в списке просмотра не найдена.');
    }
    if (actorRole !== 'admin' && existing.added_by_user_id !== actorUserId) {
      throw new AppError(403, 'Изменять запись может только её автор или администратор.');
    }

    const nextStatus: WatchStatus =
      payload.watch_status !== undefined
        ? assertValidWatchStatus(payload.watch_status)
        : existing.watch_status;

    const nextCategory: TitleCategory =
      payload.category !== undefined ? assertValidCategory(payload.category) : existing.category;

    const progressUpdated =
      payload.watched_season !== undefined || payload.watched_episode !== undefined;
    const { watchedSeason: nextSeason, watchedEpisode: nextEpisode } = progressUpdated
      ? parseEpisodeProgress(
          payload.watched_season ?? existing.watched_season,
          payload.watched_episode ?? existing.watched_episode,
          getProgressModeForCategory(nextCategory)
        )
      : {
          watchedSeason: existing.watched_season,
          watchedEpisode: existing.watched_episode,
        };

    const nextDate: string =
      payload.watched_date !== undefined
        ? assertValidWatchedDate(
            payload.watched_date,
            nextCategory === 'game'
              ? 'Дата прохождения'
              : nextCategory === 'manga' || nextCategory === 'comic'
                ? 'Дата прочтения'
                : 'Дата просмотра'
          )
        : nextStatus === 'watched' && existing.watch_status !== 'watched'
          ? new Date().toISOString().slice(0, 10)
          : existing.watched_date;

    const nextRating: number | null =
      payload.rating !== undefined ? parseOptionalRating(payload.rating) : existing.rating;

    if (nextStatus === 'watched' && nextRating === null) {
      const isTransitioningToWatched = existing.watch_status !== 'watched';
      const isClearingExistingRating = existing.rating !== null;
      const isAuthorSubmittingEmptyRating =
        existing.rating === null &&
        payload.rating !== undefined &&
        actorUserId === existing.added_by_user_id;

      if (isTransitioningToWatched || isClearingExistingRating || isAuthorSubmittingEmptyRating) {
        throw new AppError(
          400,
          nextCategory === 'game'
            ? 'Укажите оценку для пройденной игры (от 0.5 до 5 звёзд).'
            : nextCategory === 'manga' || nextCategory === 'comic'
              ? 'Укажите оценку для прочитанного тайтла (от 0.5 до 5 звёзд).'
              : 'Укажите оценку для просмотренного тайтла (от 0.5 до 5 звёзд).'
        );
      }
    }

    const nextNotes: string | null =
      payload.notes !== undefined
        ? typeof payload.notes === 'string' && payload.notes.trim()
          ? payload.notes.trim().slice(0, 1000)
          : null
        : existing.notes;

    db.prepare(
      `UPDATE watched_entries
       SET watch_status = ?, category = ?, watched_season = ?, watched_episode = ?,
           watched_date = ?, rating = ?, notes = ?
       WHERE id = ?`
    ).run(nextStatus, nextCategory, nextSeason, nextEpisode, nextDate, nextRating, nextNotes, entryId);

    if (nextStatus !== 'watched') {
      db.prepare('DELETE FROM watched_collection_items WHERE watched_entry_id = ?').run(entryId);
    } else if (nextCategory !== existing.category) {
      const linkedTitle = existing.title_id ? getTitleById(db, existing.title_id) : null;
      const nextDomain = getMediaDomainForEntry(nextCategory, linkedTitle);
      db.prepare(
        `DELETE FROM watched_collection_items
         WHERE watched_entry_id = ?
           AND collection_id IN (
             SELECT id FROM watched_collections WHERE media_domain != ?
           )`
      ).run(entryId, nextDomain);
    }

    const updated = getWatchedRowById(db, entryId)!;
    const reward =
      actorUserId === existing.added_by_user_id
        ? evaluateWatchedReviewReward(
            db,
            existing.added_by_user_id,
            updated.title_id,
            updated.id,
            updated.watch_status,
            updated.notes
          )
        : null;

    return { updated, reward };
  });

  const { updated, reward } = tx.immediate();
  return {
    ...hydrateWatchedRow(db, updated),
    reward,
  };
}

export function deleteWatchedEntry(
  db: AppDatabase,
  entryId: number,
  actorUserId: number,
  actorRole: UserRole
): { ok: true } {
  const row = db
    .prepare('SELECT id, added_by_user_id FROM watched_entries WHERE id = ?')
    .get(entryId) as { id: number; added_by_user_id: number } | undefined;

  if (!row) {
    throw new AppError(404, 'Запись в списке просмотра не найдена.');
  }
  if (actorRole !== 'admin' && row.added_by_user_id !== actorUserId) {
    throw new AppError(403, 'Удалить запись может только её автор или администратор.');
  }

  db.prepare('DELETE FROM watched_entries WHERE id = ?').run(entryId);
  return { ok: true };
}

export function promoteWatchedEntryToLot(
  db: AppDatabase,
  entryId: number,
  actorUserId: number
): { catalog_item: CatalogItemDTO; entry: WatchedEntryDTO } {
  const tx = db.transaction(() => {
    const entry = db
      .prepare(
        `SELECT id, title_id, custom_name, category
         FROM watched_entries
         WHERE id = ?`
      )
      .get(entryId) as
      | { id: number; title_id: number | null; custom_name: string | null; category: TitleCategory }
      | undefined;

    if (!entry) {
      throw new AppError(404, 'Запись в списке просмотра не найдена.');
    }

    let titleId = entry.title_id;
    if (titleId === null) {
      const fallbackName = entry.custom_name?.trim() ?? '';
      if (!fallbackName) {
        throw new AppError(400, 'У этой записи отсутствует название тайтла.');
      }
      titleId = resolveOrCreateManualTitle(db, fallbackName, entry.category);
      db.prepare('UPDATE watched_entries SET title_id = ?, custom_name = NULL WHERE id = ?').run(
        titleId,
        entry.id
      );
    }

    const activeLot = db
      .prepare("SELECT id FROM catalog_items WHERE title_id = ? AND status = 'active' LIMIT 1")
      .get(titleId) as { id: number } | undefined;

    if (activeLot) {
      throw new AppError(409, 'Этот тайтл уже находится в лотах аукциона.');
    }

    const reusableArchivedLot = db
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
    if (reusableArchivedLot) {
      db.prepare(
        "UPDATE catalog_items SET category = ?, status = 'active', added_by_user_id = ? WHERE id = ?"
      ).run(entry.category, actorUserId, reusableArchivedLot.id);
      catalogItemId = reusableArchivedLot.id;
    } else {
      const info = db
        .prepare(
          `INSERT INTO catalog_items (title_id, category, coins_total, status, added_by_user_id)
           VALUES (?, ?, 0, 'active', ?)`
        )
        .run(titleId, entry.category, actorUserId);
      catalogItemId = Number(info.lastInsertRowid);
    }

    // Record approved request for audit trail consistency
    const hasPending = db
      .prepare("SELECT id FROM title_requests WHERE title_id = ? AND status = 'pending' LIMIT 1")
      .get(titleId) as { id: number } | undefined;
    if (hasPending) {
      db.prepare("UPDATE title_requests SET status = 'approved' WHERE id = ?").run(hasPending.id);
    } else {
      db.prepare(
        `INSERT INTO title_requests (title_id, proposed_by_user_id, status)
         VALUES (?, ?, 'approved')`
      ).run(titleId, actorUserId);
    }

    return catalogItemId;
  });

  const catalogItemId = tx.immediate();
  const updatedRow = getWatchedRowById(db, entryId)!;

  return {
    catalog_item: getCatalogItemById(db, catalogItemId, actorUserId),
    entry: hydrateWatchedRow(db, updatedRow),
  };
}

interface WatchedCollectionRow {
  id: number;
  user_id: number;
  username: string;
  media_domain: string;
  name: string;
  rating: number | null;
  notes: string | null;
  sort_order: string | null;
  created_at: string;
  updated_at: string;
}

function parseCollectionSortOrder(value: unknown): WatchedCollectionSortOrder {
  if (value === undefined || value === null || value === '') {
    return 'release_asc';
  }
  if (value === 'release_asc' || value === 'release_desc') {
    return value;
  }
  throw new AppError(400, 'Некорректный порядок сортировки тайтлов в коллекции.');
}

export function assertValidMediaDomain(value: unknown): WatchedMediaDomain {
  if (value === 'video' || value === 'game' || value === 'reading') {
    return value;
  }
  throw new AppError(400, 'Неверный тип коллекции. Допустимы: video, game, reading.');
}

function parseCollectionName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) {
    throw new AppError(400, 'Укажите название коллекции.');
  }
  if (name.length > 120) {
    throw new AppError(400, 'Название коллекции не может превышать 120 символов.');
  }
  return name;
}

function parseCollectionNotes(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new AppError(400, 'Заметка коллекции должна быть строкой.');
  }
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 4000) : null;
}

function parseCollectionEntryIds(value: unknown): number[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new AppError(400, 'Список тайтлов коллекции должен быть массивом.');
  }
  if (value.length > 200) {
    throw new AppError(400, 'В одной коллекции не может быть более 200 записей.');
  }
  const seen = new Set<number>();
  const result: number[] = [];
  for (const raw of value) {
    const num = Number(raw);
    if (!Number.isInteger(num) || num <= 0) {
      throw new AppError(400, 'Некорректный идентификатор записи в коллекции.');
    }
    if (!seen.has(num)) {
      seen.add(num);
      result.push(num);
    }
  }
  return result;
}

function validateCollectionEntries(
  db: AppDatabase,
  ownerUserId: number,
  mediaDomain: WatchedMediaDomain,
  entryIds: number[],
  excludeCollectionId?: number
): void {
  if (entryIds.length === 0) return;

  const stmt = db.prepare(
    `SELECT w.id, w.added_by_user_id, w.category, w.watch_status,
            t.media_type AS title_media_type, t.igdb_id AS title_igdb_id,
            t.mangadex_id AS title_mangadex_id, t.comicvine_id AS title_comicvine_id
     FROM watched_entries w
     LEFT JOIN titles t ON t.id = w.title_id
     WHERE w.id = ?`
  );

  const conflictStmt =
    excludeCollectionId !== undefined
      ? db.prepare(
          `SELECT c.id, c.name
           FROM watched_collection_items wci
           JOIN watched_collections c ON c.id = wci.collection_id
           WHERE wci.watched_entry_id = ? AND wci.collection_id != ?
           LIMIT 1`
        )
      : db.prepare(
          `SELECT c.id, c.name
           FROM watched_collection_items wci
           JOIN watched_collections c ON c.id = wci.collection_id
           WHERE wci.watched_entry_id = ?
           LIMIT 1`
        );

  for (const entryId of entryIds) {
    const row = stmt.get(entryId) as
      | {
          id: number;
          added_by_user_id: number;
          category: TitleCategory;
          watch_status: WatchStatus;
          title_media_type: string | null;
          title_igdb_id: number | null;
          title_mangadex_id: string | null;
          title_comicvine_id: number | null;
        }
      | undefined;

    if (!row) {
      throw new AppError(404, 'Одна из выбранных записей в списке просмотра не найдена.');
    }
    if (row.added_by_user_id !== ownerUserId) {
      throw new AppError(403, 'В коллекцию можно добавлять только записи её владельца.');
    }
    if (row.watch_status !== 'watched') {
      throw new AppError(
        400,
        'В коллекцию можно добавлять только записи из категории «Просмотрено» / «Пройдено» / «Прочитано».'
      );
    }
    const entryDomain = getMediaDomainForEntry(row.category, {
      media_type: row.title_media_type ?? '',
      igdb_id: row.title_igdb_id ?? null,
      mangadex_id: row.title_mangadex_id ?? null,
      comicvine_id: row.title_comicvine_id ?? null,
    });
    if (entryDomain !== mediaDomain) {
      throw new AppError(
        400,
        'Нельзя смешивать видео, игры и мангу/комиксы в одной коллекции.'
      );
    }

    const conflict = (
      excludeCollectionId !== undefined
        ? conflictStmt.get(entryId, excludeCollectionId)
        : conflictStmt.get(entryId)
    ) as { id: number; name: string } | undefined;

    if (conflict) {
      throw new AppError(
        400,
        `Один из выбранных тайтлов уже добавлен в коллекцию «${conflict.name}». Сначала удалите его из той коллекции.`
      );
    }
  }
}

function hydrateWatchedCollectionRow(
  db: AppDatabase,
  row: WatchedCollectionRow
): WatchedCollectionDTO {
  const sortOrder: WatchedCollectionSortOrder =
    row.sort_order === 'release_desc' ? 'release_desc' : 'release_asc';
  const dateDir = sortOrder === 'release_desc' ? 'DESC' : 'ASC';

  const items = db
    .prepare(
      `SELECT wci.watched_entry_id
       FROM watched_collection_items wci
       JOIN watched_entries w ON w.id = wci.watched_entry_id
       LEFT JOIN titles t ON t.id = w.title_id
       WHERE wci.collection_id = ? AND w.watch_status = 'watched'
       ORDER BY
         CASE WHEN t.release_date IS NULL OR TRIM(t.release_date) = '' THEN 1 ELSE 0 END ASC,
         t.release_date ${dateDir},
         wci.sort_order ASC,
         wci.added_at ASC,
         wci.watched_entry_id ASC`
    )
    .all(row.id) as Array<{ watched_entry_id: number }>;

  return {
    id: row.id,
    user_id: row.user_id,
    username: row.username,
    media_domain:
      row.media_domain === 'game'
        ? 'game'
        : row.media_domain === 'reading'
          ? 'reading'
          : 'video',
    name: row.name,
    rating: row.rating,
    notes: row.notes,
    sort_order: sortOrder,
    entry_ids: items.map((i) => i.watched_entry_id),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function getWatchedCollectionById(db: AppDatabase, collectionId: number): WatchedCollectionDTO | null {
  const row = db
    .prepare(
      `SELECT
         c.id, c.user_id, u.username, c.media_domain, c.name, c.rating, c.notes, c.sort_order, c.created_at, c.updated_at
       FROM watched_collections c
       JOIN users u ON u.id = c.user_id
       WHERE c.id = ?`
    )
    .get(collectionId) as WatchedCollectionRow | undefined;

  return row ? hydrateWatchedCollectionRow(db, row) : null;
}

export function listWatchedCollections(
  db: AppDatabase,
  filterUserId?: number,
  filterMediaDomain?: WatchedMediaDomain
): WatchedCollectionDTO[] {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filterUserId !== undefined) {
    conditions.push('c.user_id = ?');
    params.push(filterUserId);
  }
  if (filterMediaDomain !== undefined) {
    conditions.push('c.media_domain = ?');
    params.push(assertValidMediaDomain(filterMediaDomain));
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT
         c.id, c.user_id, u.username, c.media_domain, c.name, c.rating, c.notes, c.sort_order, c.created_at, c.updated_at
       FROM watched_collections c
       JOIN users u ON u.id = c.user_id
       ${whereClause}
       ORDER BY c.updated_at DESC, c.id DESC`
    )
    .all(...params) as WatchedCollectionRow[];

  return rows.map((row) => hydrateWatchedCollectionRow(db, row));
}

export function createWatchedCollection(
  db: AppDatabase,
  actorUserId: number,
  payload: {
    name?: unknown;
    media_domain?: unknown;
    rating?: unknown;
    notes?: unknown;
    sort_order?: unknown;
    entry_ids?: unknown;
  }
): WatchedCollectionDTO {
  const name = parseCollectionName(payload.name);
  const mediaDomain: WatchedMediaDomain =
    payload.media_domain !== undefined && payload.media_domain !== null && payload.media_domain !== ''
      ? assertValidMediaDomain(payload.media_domain)
      : 'video';
  const rating = parseOptionalRating(payload.rating);
  const notes = parseCollectionNotes(payload.notes);
  const sortOrder = parseCollectionSortOrder(payload.sort_order);
  const entryIds = parseCollectionEntryIds(payload.entry_ids);

  const tx = db.transaction(() => {
    validateCollectionEntries(db, actorUserId, mediaDomain, entryIds);

    const info = db
      .prepare(
        `INSERT INTO watched_collections (user_id, media_domain, name, rating, notes, sort_order)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(actorUserId, mediaDomain, name, rating, notes, sortOrder);

    const collectionId = Number(info.lastInsertRowid);
    if (entryIds.length > 0) {
      const insertItemStmt = db.prepare(
        `INSERT INTO watched_collection_items (collection_id, watched_entry_id, sort_order)
         VALUES (?, ?, ?)`
      );
      entryIds.forEach((entryId, idx) => {
        insertItemStmt.run(collectionId, entryId, idx);
      });
    }

    return collectionId;
  });

  const collectionId = tx.immediate();
  return getWatchedCollectionById(db, collectionId)!;
}

export function updateWatchedCollection(
  db: AppDatabase,
  collectionId: number,
  actorUserId: number,
  actorRole: UserRole,
  payload: {
    name?: unknown;
    rating?: unknown;
    notes?: unknown;
    sort_order?: unknown;
    entry_ids?: unknown;
  }
): WatchedCollectionDTO {
  const existing = db
    .prepare(
      'SELECT id, user_id, media_domain, name, rating, notes, sort_order FROM watched_collections WHERE id = ?'
    )
    .get(collectionId) as
    | {
        id: number;
        user_id: number;
        media_domain: string;
        name: string;
        rating: number | null;
        notes: string | null;
        sort_order: string | null;
      }
    | undefined;

  if (!existing) {
    throw new AppError(404, 'Коллекция не найдена.');
  }
  if (actorRole !== 'admin' && existing.user_id !== actorUserId) {
    throw new AppError(403, 'Редактировать коллекцию может только её владелец или администратор.');
  }

  const nextName = payload.name !== undefined ? parseCollectionName(payload.name) : existing.name;
  const nextRating =
    payload.rating !== undefined ? parseOptionalRating(payload.rating) : existing.rating;
  const nextNotes =
    payload.notes !== undefined ? parseCollectionNotes(payload.notes) : existing.notes;
  const existingSortOrder: WatchedCollectionSortOrder =
    existing.sort_order === 'release_desc' ? 'release_desc' : 'release_asc';
  const nextSortOrder =
    payload.sort_order !== undefined
      ? parseCollectionSortOrder(payload.sort_order)
      : existingSortOrder;
  const hasEntryIdsUpdate = payload.entry_ids !== undefined;
  const nextEntryIds = hasEntryIdsUpdate ? parseCollectionEntryIds(payload.entry_ids) : [];
  const mediaDomain: WatchedMediaDomain =
    existing.media_domain === 'game'
      ? 'game'
      : existing.media_domain === 'reading'
        ? 'reading'
        : 'video';

  const tx = db.transaction(() => {
    if (hasEntryIdsUpdate) {
      validateCollectionEntries(db, existing.user_id, mediaDomain, nextEntryIds, collectionId);
    }

    db.prepare(
      `UPDATE watched_collections
       SET name = ?, rating = ?, notes = ?, sort_order = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextName, nextRating, nextNotes, nextSortOrder, collectionId);

    if (hasEntryIdsUpdate) {
      db.prepare('DELETE FROM watched_collection_items WHERE collection_id = ?').run(collectionId);
      if (nextEntryIds.length > 0) {
        const insertItemStmt = db.prepare(
          `INSERT INTO watched_collection_items (collection_id, watched_entry_id, sort_order)
           VALUES (?, ?, ?)`
        );
        nextEntryIds.forEach((entryId, idx) => {
          insertItemStmt.run(collectionId, entryId, idx);
        });
      }
    }
  });

  tx.immediate();
  return getWatchedCollectionById(db, collectionId)!;
}

export function deleteWatchedCollection(
  db: AppDatabase,
  collectionId: number,
  actorUserId: number,
  actorRole: UserRole
): { ok: true } {
  const existing = db
    .prepare('SELECT id, user_id FROM watched_collections WHERE id = ?')
    .get(collectionId) as { id: number; user_id: number } | undefined;

  if (!existing) {
    throw new AppError(404, 'Коллекция не найдена.');
  }
  if (actorRole !== 'admin' && existing.user_id !== actorUserId) {
    throw new AppError(403, 'Удалить коллекцию может только её владелец или администратор.');
  }

  // ON DELETE CASCADE removes links in watched_collection_items only; watched_entries remain intact
  db.prepare('DELETE FROM watched_collections WHERE id = ?').run(collectionId);
  return { ok: true };
}

interface CalendarRow {
  id: number;
  calendar_scope?: string | null;
  source_kind?: string | null;
  event_date: string;
  event_time: string | null;
  title: string;
  title_id: number | null;
  description: string | null;
  created_by_user_id: number;
  created_by_username: string;
  created_at: string;
}

function hydrateCalendarRow(
  db: AppDatabase,
  row: CalendarRow,
  titlesById?: Map<number, ReturnType<typeof getTitleById>>
): CalendarEventDTO {
  const linkedTitle = row.title_id
    ? (titlesById?.get(row.title_id) ?? getTitleById(db, row.title_id))
    : null;
  const calendarScope: CalendarScope = row.calendar_scope === 'auction' ? 'auction' : 'personal';
  const sourceKind: CalendarSourceKind | null =
    row.source_kind === 'winner' || row.source_kind === 'lot' || row.source_kind === 'personal'
      ? row.source_kind
      : null;

  return {
    id: row.id,
    calendar_scope: calendarScope,
    source_kind: sourceKind,
    event_date: row.event_date,
    event_time: row.event_time,
    title: row.title,
    title_id: row.title_id,
    description: row.description,
    created_by_user_id: row.created_by_user_id,
    created_by_username: row.created_by_username,
    created_at: row.created_at,
    linked_title: linkedTitle,
  };
}

export function listCalendarEvents(db: AppDatabase): CalendarEventDTO[] {
  const rows = db
    .prepare(
      `SELECT
         c.id, c.calendar_scope, c.source_kind, c.event_date, c.event_time, c.title, c.title_id,
         c.description, c.created_by_user_id, c.created_at,
         u.username AS created_by_username
       FROM calendar_events c
       JOIN users u ON u.id = c.created_by_user_id
       ORDER BY c.event_date ASC, COALESCE(c.event_time, '99:99') ASC, c.id ASC`
    )
    .all() as CalendarRow[];

  if (rows.length === 0) {
    return [];
  }

  const titlesById = getTitlesMapByIds(
    db,
    rows.map((r) => r.title_id).filter((id): id is number => id !== null)
  );

  return rows.map((row) => hydrateCalendarRow(db, row, titlesById));
}

export async function createCalendarEvent(
  db: AppDatabase,
  userId: number,
  payload: {
    calendar_scope?: unknown;
    source_kind?: unknown;
    event_date?: unknown;
    event_time?: unknown;
    title?: unknown;
    title_id?: unknown;
    tmdb_id?: unknown;
    igdb_id?: unknown;
    mangadex_id?: unknown;
    comicvine_id?: unknown;
    media_type?: unknown;
    description?: unknown;
  },
  options: {
    tmdbClient?: TmdbClient;
    igdbClient?: IgdbClient;
    mangadexClient?: MangaDexClient;
    comicvineClient?: ComicVineClient;
    actorRole?: UserRole;
    actorPremiumActive?: boolean;
  } = {}
): Promise<CalendarEventDTO> {
  const calendarScope: CalendarScope =
    payload.calendar_scope === 'auction' ? 'auction' : 'personal';

  if (calendarScope === 'auction' && options.actorRole) {
    const canManageAuctionCalendar =
      options.actorRole === 'admin' ||
      (options.actorRole === 'premium' && options.actorPremiumActive !== false);
    if (!canManageAuctionCalendar) {
      throw new AppError(
        403,
        'Добавлять события в аукционный календарь могут только Аман (Премиум) и администратор.'
      );
    }
  }

  const sourceKind: CalendarSourceKind | null =
    payload.source_kind === 'winner' ||
    payload.source_kind === 'lot' ||
    payload.source_kind === 'personal'
      ? payload.source_kind
      : calendarScope === 'personal'
        ? 'personal'
        : null;

  const eventDate = assertValidDateString(payload.event_date, 'Дата события');
  const eventTime = parseOptionalTime(payload.event_time);
  const description =
    typeof payload.description === 'string' && payload.description.trim()
      ? payload.description.trim().slice(0, 1000)
      : null;

  let titleId: number | null = null;
  let linkedName: string | null = null;

  if (payload.title_id !== undefined && payload.title_id !== null && payload.title_id !== '') {
    const parsedId = Number(payload.title_id);
    if (!Number.isInteger(parsedId) || parsedId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор тайтла.');
    }
    const t = db.prepare('SELECT id, name FROM titles WHERE id = ?').get(parsedId) as
      | { id: number; name: string }
      | undefined;
    if (!t) {
      throw new AppError(404, 'Выбранный тайтл не найден.');
    }
    titleId = t.id;
    linkedName = t.name;
  } else if (typeof payload.mangadex_id === 'string' && payload.mangadex_id.trim()) {
    if (!options.mangadexClient) {
      throw new AppError(503, 'Клиент MangaDex не инициализирован на сервере.');
    }
    titleId = await resolveOrCreateMangaDexTitle(db, options.mangadexClient, payload.mangadex_id);
    linkedName = getTitleById(db, titleId).name;
  } else if (
    payload.comicvine_id !== undefined &&
    payload.comicvine_id !== null &&
    payload.comicvine_id !== ''
  ) {
    const parsedComicVineId = Number(payload.comicvine_id);
    if (!Number.isInteger(parsedComicVineId) || parsedComicVineId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор Comic Vine.');
    }
    if (!options.comicvineClient) {
      throw new AppError(503, 'Клиент Comic Vine не инициализирован на сервере.');
    }
    titleId = await resolveOrCreateComicVineTitle(db, options.comicvineClient, parsedComicVineId);
    linkedName = getTitleById(db, titleId).name;
  } else if (payload.igdb_id !== undefined && payload.igdb_id !== null && payload.igdb_id !== '') {
    const parsedIgdbId = Number(payload.igdb_id);
    if (!Number.isInteger(parsedIgdbId) || parsedIgdbId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор IGDB.');
    }
    if (!options.igdbClient) {
      throw new AppError(503, 'Клиент IGDB не инициализирован на сервере.');
    }
    titleId = await resolveOrCreateIgdbTitle(db, options.igdbClient, parsedIgdbId);
    linkedName = getTitleById(db, titleId).name;
  } else if (payload.tmdb_id !== undefined && payload.tmdb_id !== null && payload.tmdb_id !== '') {
    const parsedTmdbId = Number(payload.tmdb_id);
    if (!Number.isInteger(parsedTmdbId) || parsedTmdbId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор TMDB.');
    }
    if (!options.tmdbClient) {
      throw new AppError(503, 'Клиент TMDB не инициализирован на сервере.');
    }
    const mediaType: 'movie' | 'tv' = payload.media_type === 'tv' ? 'tv' : 'movie';
    titleId = await resolveOrCreateTmdbTitle(db, options.tmdbClient, parsedTmdbId, mediaType);
    linkedName = getTitleById(db, titleId).name;
  }

  const rawTitle = typeof payload.title === 'string' ? payload.title.trim() : '';
  const finalTitle = (rawTitle || linkedName || '').slice(0, 160);
  if (!finalTitle) {
    throw new AppError(400, 'Укажите название события или выберите тайтл.');
  }

  const info = db
    .prepare(
      `INSERT INTO calendar_events (calendar_scope, source_kind, event_date, event_time, title, title_id, description, created_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(calendarScope, sourceKind, eventDate, eventTime, finalTitle, titleId, description, userId);

  const row = db
    .prepare(
      `SELECT
         c.id, c.calendar_scope, c.source_kind, c.event_date, c.event_time, c.title, c.title_id,
         c.description, c.created_by_user_id, c.created_at,
         u.username AS created_by_username
       FROM calendar_events c
       JOIN users u ON u.id = c.created_by_user_id
       WHERE c.id = ?`
    )
    .get(Number(info.lastInsertRowid)) as CalendarRow;

  return hydrateCalendarRow(db, row);
}

export function deleteCalendarEvent(
  db: AppDatabase,
  eventId: number,
  actorUserId: number,
  actorRole: UserRole,
  actorPremiumActive = true
): { ok: true } {
  const row = db
    .prepare('SELECT id, calendar_scope, created_by_user_id FROM calendar_events WHERE id = ?')
    .get(eventId) as { id: number; calendar_scope?: string | null; created_by_user_id: number } | undefined;

  if (!row) {
    throw new AppError(404, 'Событие календаря не найдено.');
  }
  if (actorRole !== 'admin') {
    if (row.calendar_scope === 'auction' && !(actorRole === 'premium' && actorPremiumActive)) {
      throw new AppError(
        403,
        'Удалять события из аукционного календаря могут только Аман (Премиум) и администратор.'
      );
    }
    if (row.created_by_user_id !== actorUserId) {
      throw new AppError(403, 'Удалить событие может только его автор или администратор.');
    }
  }

  db.prepare('DELETE FROM calendar_events WHERE id = ?').run(eventId);
  return { ok: true };
}

const APPEARANCE_KEY = 'new_year_theme_enabled';
const AUCTION_LAUNCH_EFFECT_KEY = 'auction_launch_effect';
const MASCOT_DESKTOP_KEY = 'mascot_desktop_enabled';
const MASCOT_MOBILE_KEY = 'mascot_mobile_enabled';
const VALID_AUCTION_LAUNCH_EFFECTS = new Set([
  'shatter',
  'black_hole',
  'clapperboard',
  'snezhok_drag',
  'random',
]);

function parseAuctionLaunchEffect(
  raw: unknown
): 'shatter' | 'black_hole' | 'clapperboard' | 'snezhok_drag' | 'random' {
  if (
    raw === 'shatter' ||
    raw === 'black_hole' ||
    raw === 'clapperboard' ||
    raw === 'snezhok_drag' ||
    raw === 'random'
  ) {
    return raw;
  }
  return 'black_hole';
}

function parseBooleanSetting(row: { value: string } | undefined, defaultValue: boolean): boolean {
  if (!row) return defaultValue;
  return row.value !== 'false' && row.value !== '0';
}

export function getSiteAppearanceSettings(db: AppDatabase): SiteAppearanceSettingsDTO {
  const rows = db
    .prepare(
      'SELECT key, value, updated_by_username FROM site_settings WHERE key IN (?, ?, ?, ?)'
    )
    .all(
      APPEARANCE_KEY,
      AUCTION_LAUNCH_EFFECT_KEY,
      MASCOT_DESKTOP_KEY,
      MASCOT_MOBILE_KEY
    ) as Array<{
    key: string;
    value: string;
    updated_by_username: string | null;
  }>;

  const map = new Map(rows.map((r) => [r.key, r]));
  const themeRow = map.get(APPEARANCE_KEY);
  const effectRow = map.get(AUCTION_LAUNCH_EFFECT_KEY);
  const mascotDesktopRow = map.get(MASCOT_DESKTOP_KEY);
  const mascotMobileRow = map.get(MASCOT_MOBILE_KEY);

  return {
    new_year_theme_enabled: parseBooleanSetting(themeRow, true),
    auction_launch_effect: parseAuctionLaunchEffect(effectRow?.value),
    mascot_desktop_enabled: parseBooleanSetting(mascotDesktopRow, true),
    mascot_mobile_enabled: parseBooleanSetting(mascotMobileRow, true),
    updated_by_username:
      mascotDesktopRow?.updated_by_username ??
      mascotMobileRow?.updated_by_username ??
      effectRow?.updated_by_username ??
      themeRow?.updated_by_username ??
      null,
  };
}

export function updateSiteAppearanceSettings(
  db: AppDatabase,
  actorUserId: number,
  actorUsername: string,
  payload: unknown
): SiteAppearanceSettingsDTO {
  const isLegacyBool = typeof payload === 'boolean';
  const body =
    isLegacyBool
      ? { new_year_theme_enabled: payload }
      : payload && typeof payload === 'object'
        ? (payload as Record<string, unknown>)
        : {};

  const hasTheme = Object.prototype.hasOwnProperty.call(body, 'new_year_theme_enabled');
  const hasEffect = Object.prototype.hasOwnProperty.call(body, 'auction_launch_effect');
  const hasMascotDesktop = Object.prototype.hasOwnProperty.call(body, 'mascot_desktop_enabled');
  const hasMascotMobile = Object.prototype.hasOwnProperty.call(body, 'mascot_mobile_enabled');

  if (!hasTheme && !hasEffect && !hasMascotDesktop && !hasMascotMobile) {
    throw new AppError(400, 'Не переданы параметры оформления для обновления.');
  }
  if (hasTheme && typeof body.new_year_theme_enabled !== 'boolean') {
    throw new AppError(400, 'Поле new_year_theme_enabled должно быть логическим значением.');
  }
  if (hasMascotDesktop && typeof body.mascot_desktop_enabled !== 'boolean') {
    throw new AppError(400, 'Поле mascot_desktop_enabled должно быть логическим значением.');
  }
  if (hasMascotMobile && typeof body.mascot_mobile_enabled !== 'boolean') {
    throw new AppError(400, 'Поле mascot_mobile_enabled должно быть логическим значением.');
  }
  if (
    hasEffect &&
    (typeof body.auction_launch_effect !== 'string' ||
      !VALID_AUCTION_LAUNCH_EFFECTS.has(body.auction_launch_effect))
  ) {
    throw new AppError(
      400,
      'Поле auction_launch_effect должно быть "shatter", "black_hole", "clapperboard", "snezhok_drag" или "random".'
    );
  }

  const safeUsername = actorUsername.trim().slice(0, 64) || 'Admin';
  const upsert = db.prepare(
    `INSERT INTO site_settings (key, value, updated_by_user_id, updated_by_username, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_by_user_id = excluded.updated_by_user_id,
       updated_by_username = excluded.updated_by_username,
       updated_at = datetime('now')`
  );

  if (hasTheme) {
    upsert.run(
      APPEARANCE_KEY,
      body.new_year_theme_enabled ? 'true' : 'false',
      actorUserId,
      safeUsername
    );
  }
  if (hasEffect) {
    upsert.run(
      AUCTION_LAUNCH_EFFECT_KEY,
      body.auction_launch_effect as string,
      actorUserId,
      safeUsername
    );
  }
  if (hasMascotDesktop) {
    upsert.run(
      MASCOT_DESKTOP_KEY,
      body.mascot_desktop_enabled ? 'true' : 'false',
      actorUserId,
      safeUsername
    );
  }
  if (hasMascotMobile) {
    upsert.run(
      MASCOT_MOBILE_KEY,
      body.mascot_mobile_enabled ? 'true' : 'false',
      actorUserId,
      safeUsername
    );
  }

  return getSiteAppearanceSettings(db);
}
