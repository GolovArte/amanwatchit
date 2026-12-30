import crypto from 'crypto';
import type { AppDatabase } from '../db/database.ts';
import type {
  TitleCategory,
  UserDTO,
  UserRole,
  YearRecapCategory,
  YearRecapCategoryPartialResultDTO,
  YearRecapClaimRewardResultDTO,
  YearRecapClubSummaryDTO,
  YearRecapClubSummaryItemDTO,
  YearRecapClubTitleSearchResultDTO,
  YearRecapEntryDTO,
  YearRecapImageUploadResponseDTO,
  YearRecapMemberProgressDTO,
  YearRecapOverviewDTO,
  YearRecapRank,
  YearRecapRecordViewsResultDTO,
  YearRecapRewardGrantedDTO,
  YearRecapRewardsStatusDTO,
  YearRecapRewardType,
  YearRecapYearDTO,
} from '../../src/types/index.ts';
import {
  YEAR_RECAP_CATEGORY_ORDER,
  YEAR_RECAP_FILL_REWARD_COINS,
  YEAR_RECAP_MAX_RANK,
  YEAR_RECAP_MAX_SLOTS,
  YEAR_RECAP_VIEW_REWARD_COINS,
} from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';
import { optimizeRasterImageToWebp } from './imageOptimizationService.ts';
import type { TmdbClient } from '../integrations/tmdbClient.ts';
import type { IgdbClient } from '../integrations/igdbClient.ts';
import type { MangaDexClient } from '../integrations/mangadexClient.ts';
import type { ComicVineClient } from '../integrations/comicvineClient.ts';
import {
  resolveOrCreateComicVineTitle,
  resolveOrCreateIgdbTitle,
  resolveOrCreateMangaDexTitle,
  resolveOrCreateManualTitle,
  resolveOrCreateTmdbTitle,
} from './titleCatalogService.ts';

export interface YearRecapMetadataClients {
  tmdbClient?: TmdbClient;
  igdbClient?: IgdbClient;
  mangadexClient?: MangaDexClient;
  comicvineClient?: ComicVineClient;
}

export const YEAR_RECAP_IMAGE_PREFIX = '/api/v1/year-recap/images/';
const MAX_COVER_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_TITLE_NAME_LENGTH = 140;
const MAX_NOTE_LENGTH = 280;
const MAX_COVER_URL_LENGTH = 1000;
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;
const MIN_RELEASE_YEAR = 1880;
const MAX_RELEASE_YEAR = 2100;

const VALID_CATEGORIES = new Set<YearRecapCategory>(YEAR_RECAP_CATEGORY_ORDER);

interface YearRow {
  year: number;
  is_revealed: number;
  revealed_at: string | null;
  revealed_by_username: string | null;
  created_at: string;
}

interface EntryRow {
  id: number;
  year: number;
  user_id: number;
  category: YearRecapCategory;
  rank: number;
  club_title_id: number | null;
  title_name: string;
  normalized_title: string;
  release_year: number | null;
  cover_url: string | null;
  note: string | null;
  updated_at: string;
}

interface MemberRow {
  id: number;
  username: string;
  role: UserRole;
}

interface CoverImageRow {
  id: string;
  content_type: string;
  data: Buffer;
  size_bytes: number;
}

export function normalizeRecapTitleKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function parseYearRecapYear(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim());
  if (!Number.isInteger(num) || num < MIN_YEAR || num > MAX_YEAR) {
    throw new AppError(400, `Год должен быть целым числом от ${MIN_YEAR} до ${MAX_YEAR}.`);
  }
  return num;
}

export function parseYearRecapCategory(raw: unknown): YearRecapCategory {
  if (typeof raw !== 'string' || !VALID_CATEGORIES.has(raw as YearRecapCategory)) {
    throw new AppError(400, 'Некорректная категория итогов года.');
  }
  return raw as YearRecapCategory;
}

export function parseYearRecapRank(raw: unknown): YearRecapRank {
  const num = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim());
  if (!Number.isInteger(num) || num < 1 || num > 5) {
    throw new AppError(400, 'Место в топе должно быть от 1 до 5.');
  }
  return num as YearRecapRank;
}

function parseReleaseYear(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isInteger(num) || num < MIN_RELEASE_YEAR || num > MAX_RELEASE_YEAR) {
    throw new AppError(
      400,
      `Год выхода тайтла должен быть от ${MIN_RELEASE_YEAR} до ${MAX_RELEASE_YEAR}.`
    );
  }
  return num;
}

function parseSafeCoverUrl(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new AppError(400, 'Ссылка на обложку должна быть строкой.');
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_COVER_URL_LENGTH) {
    throw new AppError(400, 'Ссылка на обложку слишком длинная.');
  }
  if (
    trimmed.startsWith('/api/v1/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/img/')
  ) {
    if (/[\s"'<>]/.test(trimmed) || trimmed.includes('..') || trimmed.includes('\\')) {
      throw new AppError(400, 'Некорректный путь к обложке.');
    }
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new AppError(400, 'Разрешены только http:// и https:// ссылки на обложку.');
    }
    return parsed.toString();
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(400, 'Некорректная ссылка на обложку.');
  }
}

function parseNote(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new AppError(400, 'Заметка должна быть строкой.');
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_NOTE_LENGTH) {
    throw new AppError(400, `Заметка не должна превышать ${MAX_NOTE_LENGTH} символов.`);
  }
  return trimmed;
}

function extractReleaseYearFromDate(releaseDate: string | null | undefined): number | null {
  if (!releaseDate) return null;
  const match = String(releaseDate).match(/^(\d{4})/);
  if (!match) return null;
  const year = Number(match[1]);
  return year >= MIN_RELEASE_YEAR && year <= MAX_RELEASE_YEAR ? year : null;
}

function hasAnimationGenre(genresRaw: string | string[] | null | undefined): boolean {
  if (!genresRaw) return false;
  const text = Array.isArray(genresRaw) ? genresRaw.join(' ') : String(genresRaw);
  return /мульт|аним|anim/i.test(text);
}

function isTitleSourceCompatibleWithCategory(
  category: YearRecapCategory,
  meta: {
    media_type?: string | null;
    tmdb_id?: number | null;
    igdb_id?: number | null;
    mangadex_id?: string | null;
    comicvine_id?: number | null;
    genres?: string | string[] | null;
    source?: YearRecapClubTitleSearchResultDTO['source'];
    tmdb_media_type?: 'movie' | 'tv' | null;
  },
  options?: { fromExplicitCategoryTable?: boolean }
): boolean {
  const hasTmdb = meta.tmdb_id !== undefined && meta.tmdb_id !== null;
  const hasIgdb = meta.igdb_id !== undefined && meta.igdb_id !== null;
  const hasMangaDex = typeof meta.mangadex_id === 'string' && meta.mangadex_id.trim().length > 0;
  const hasComicVine = meta.comicvine_id !== undefined && meta.comicvine_id !== null;
  const mediaType = String(meta.media_type ?? '').trim().toLowerCase();

  switch (category) {
    case 'movie': {
      if (hasIgdb || hasMangaDex || hasComicVine) return false;
      if (meta.source && !['watched', 'catalog', 'title', 'tmdb'].includes(meta.source)) return false;
      if (meta.tmdb_media_type && meta.tmdb_media_type !== 'movie') return false;
      if (mediaType && mediaType !== 'movie') return false;
      return true;
    }
    case 'series': {
      if (hasIgdb || hasMangaDex || hasComicVine) return false;
      if (meta.source && !['watched', 'catalog', 'title', 'tmdb'].includes(meta.source)) return false;
      if (meta.tmdb_media_type && meta.tmdb_media_type !== 'tv') return false;
      if (mediaType && mediaType !== 'tv' && mediaType !== 'series') return false;
      return true;
    }
    case 'cartoon': {
      if (hasIgdb || hasMangaDex || hasComicVine) return false;
      if (meta.source && !['watched', 'catalog', 'title', 'tmdb'].includes(meta.source)) return false;
      if (mediaType) {
        if (mediaType === 'game' || mediaType === 'manga' || mediaType === 'comic' || mediaType === 'reading') {
          return false;
        }
        if (!options?.fromExplicitCategoryTable) {
          if (mediaType === 'cartoon' || mediaType === 'anime') return true;
          return (mediaType === 'movie' || mediaType === 'tv' || mediaType === 'series') && hasAnimationGenre(meta.genres);
        }
        return ['cartoon', 'anime', 'movie', 'tv', 'series'].includes(mediaType);
      }
      return true;
    }
    case 'game': {
      if (hasTmdb || hasMangaDex || hasComicVine) return false;
      if (meta.source && !['watched', 'catalog', 'title', 'igdb'].includes(meta.source)) return false;
      if (mediaType && mediaType !== 'game') return false;
      return true;
    }
    case 'reading': {
      if (hasTmdb || hasIgdb) return false;
      if (meta.source && !['watched', 'catalog', 'title', 'mangadex', 'comicvine'].includes(meta.source)) {
        return false;
      }
      if (mediaType && mediaType !== 'manga' && mediaType !== 'comic' && mediaType !== 'reading') {
        return false;
      }
      return true;
    }
  }
}

function getMatchingClubCategories(category: YearRecapCategory): string[] {
  switch (category) {
    case 'movie':
      return ['movie'];
    case 'series':
      return ['series', 'tv'];
    case 'cartoon':
      return ['cartoon', 'anime'];
    case 'game':
      return ['game'];
    case 'reading':
      return ['manga', 'comic'];
  }
}

function getMatchingTitleMediaTypes(category: YearRecapCategory): string[] {
  switch (category) {
    case 'movie':
      return ['movie'];
    case 'series':
      return ['tv', 'series'];
    case 'cartoon':
      return ['cartoon', 'anime', 'movie', 'tv', 'series'];
    case 'game':
      return ['game'];
    case 'reading':
      return ['manga', 'comic', 'reading'];
  }
}

function toYearDTO(row: YearRow): YearRecapYearDTO {
  return {
    year: row.year,
    is_revealed: Boolean(row.is_revealed),
    revealed_at: row.revealed_at ?? null,
    revealed_by_username: row.revealed_by_username ?? null,
    created_at: row.created_at,
  };
}

function toEntryDTO(row: EntryRow): YearRecapEntryDTO {
  return {
    id: row.id,
    year: row.year,
    user_id: row.user_id,
    category: row.category,
    rank: row.rank as YearRecapRank,
    club_title_id: row.club_title_id ?? null,
    title_name: row.title_name,
    release_year: row.release_year ?? null,
    cover_url: row.cover_url ?? null,
    note: row.note ?? null,
    updated_at: row.updated_at,
  };
}

function createEmptyCategoryCounts(): Record<YearRecapCategory, number> {
  return {
    movie: 0,
    series: 0,
    cartoon: 0,
    game: 0,
    reading: 0,
  };
}

function createEmptyCategoryBooleans(): Record<YearRecapCategory, boolean> {
  return {
    movie: false,
    series: false,
    cartoon: false,
    game: false,
    reading: false,
  };
}

function createEmptyCategoryRankArrays(): Record<YearRecapCategory, YearRecapRank[]> {
  return {
    movie: [],
    series: [],
    cartoon: [],
    game: [],
    reading: [],
  };
}

function isCategoryCompleted(filledCount: number, allowPartial: boolean): boolean {
  return filledCount >= YEAR_RECAP_MAX_RANK || (allowPartial && filledCount >= 1);
}

function countCompletedCategories(
  counts: Record<YearRecapCategory, number>,
  partials: Record<YearRecapCategory, boolean>
): number {
  let completed = 0;
  for (const cat of YEAR_RECAP_CATEGORY_ORDER) {
    if (isCategoryCompleted(counts[cat] ?? 0, Boolean(partials[cat]))) {
      completed += 1;
    }
  }
  return completed;
}

export function parseYearRecapRewardType(raw: unknown): YearRecapRewardType {
  if (raw === 'fill_all' || raw === 'view_all') {
    return raw;
  }
  throw new AppError(400, 'Некорректный тип награды за итоги года.');
}

function getCategoryAllowPartial(
  db: AppDatabase,
  year: number,
  userId: number,
  category: YearRecapCategory
): boolean {
  const row = db
    .prepare(
      `SELECT allow_partial
       FROM year_recap_category_settings
       WHERE year = ? AND user_id = ? AND category = ?`
    )
    .get(year, userId, category) as { allow_partial: number } | undefined;
  return Boolean(row?.allow_partial);
}

/**
 * Must be called inside an IMMEDIATE SQLite transaction.
 * Shifts all filled entries in (year, userId, category) upward into contiguous ranks 1..N
 * so no gaps remain and only trailing slots (N+1)..5 are empty.
 */
function compactCategoryRanksInTx(
  db: AppDatabase,
  year: number,
  userId: number,
  category: YearRecapCategory
): boolean {
  const rows = db
    .prepare(
      `SELECT id, rank
       FROM year_recap_entries
       WHERE year = ? AND user_id = ? AND category = ?
       ORDER BY rank ASC`
    )
    .all(year, userId, category) as Array<{ id: number; rank: number }>;

  let moved = false;
  const updateEntryRankStmt = db.prepare(
    `UPDATE year_recap_entries
     SET rank = ?, updated_at = datetime('now')
     WHERE id = ?`
  );
  const deleteOrphanViewStmt = db.prepare(
    `DELETE FROM year_recap_entry_views
     WHERE year = ? AND target_user_id = ? AND category = ? AND rank = ?`
  );
  const shiftViewRankStmt = db.prepare(
    `UPDATE year_recap_entry_views
     SET rank = ?
     WHERE year = ? AND target_user_id = ? AND category = ? AND rank = ?`
  );

  for (let idx = 0; idx < rows.length; idx += 1) {
    const expectedRank = idx + 1;
    const row = rows[idx];
    if (row.rank !== expectedRank) {
      updateEntryRankStmt.run(expectedRank, row.id);
      deleteOrphanViewStmt.run(year, userId, category, expectedRank);
      shiftViewRankStmt.run(expectedRank, year, userId, category, row.rank);
      moved = true;
    }
  }

  return moved;
}

function computeRewardsStatusForUser(
  db: AppDatabase,
  year: number,
  userId: number,
  isRevealed: boolean
): YearRecapRewardsStatusDTO {
  const myCountRows = db
    .prepare(
      `SELECT category, COUNT(*) AS cnt
       FROM year_recap_entries
       WHERE year = ? AND user_id = ?
       GROUP BY category`
    )
    .all(year, userId) as Array<{ category: YearRecapCategory; cnt: number }>;

  const myCounts = createEmptyCategoryCounts();
  for (const row of myCountRows) {
    myCounts[row.category] = Number(row.cnt) || 0;
  }

  const myPartialRows = db
    .prepare(
      `SELECT category, allow_partial
       FROM year_recap_category_settings
       WHERE year = ? AND user_id = ? AND allow_partial = 1`
    )
    .all(year, userId) as Array<{ category: YearRecapCategory; allow_partial: number }>;

  const myPartials = createEmptyCategoryBooleans();
  for (const row of myPartialRows) {
    myPartials[row.category] = Boolean(row.allow_partial);
  }

  const completedCategories = countCompletedCategories(myCounts, myPartials);
  const totalCategories = YEAR_RECAP_CATEGORY_ORDER.length;

  const rewardRows = db
    .prepare(
      `SELECT reward_type, claimed_at
       FROM year_recap_rewards
       WHERE year = ? AND user_id = ?`
    )
    .all(year, userId) as Array<{ reward_type: YearRecapRewardType; claimed_at: string }>;

  const claimedAtByType = new Map<YearRecapRewardType, string>();
  for (const row of rewardRows) {
    claimedAtByType.set(row.reward_type, row.claimed_at);
  }

  const fillClaimedAt = claimedAtByType.get('fill_all') ?? null;
  const viewClaimedAt = claimedAtByType.get('view_all') ?? null;

  let viewedMembers = 0;
  let totalOtherMembers = 0;
  let viewedEntries = 0;
  let totalOtherEntries = 0;

  if (isRevealed) {
    const otherEntries = db
      .prepare(
        `SELECT e.user_id, e.category, e.rank,
                CASE WHEN v.viewer_user_id IS NOT NULL THEN 1 ELSE 0 END AS is_viewed
         FROM year_recap_entries e
         LEFT JOIN year_recap_entry_views v
           ON v.year = e.year
          AND v.viewer_user_id = ?
          AND v.target_user_id = e.user_id
          AND v.category = e.category
          AND v.rank = e.rank
         WHERE e.year = ? AND e.user_id != ?`
      )
      .all(userId, year, userId) as Array<{
      user_id: number;
      category: YearRecapCategory;
      rank: number;
      is_viewed: number;
    }>;

    const perMemberStats = new Map<number, { total: number; viewed: number }>();
    for (const row of otherEntries) {
      totalOtherEntries += 1;
      const viewed = row.is_viewed === 1;
      if (viewed) viewedEntries += 1;
      const stats = perMemberStats.get(row.user_id) ?? { total: 0, viewed: 0 };
      stats.total += 1;
      if (viewed) stats.viewed += 1;
      perMemberStats.set(row.user_id, stats);
    }

    totalOtherMembers = perMemberStats.size;
    for (const stats of perMemberStats.values()) {
      if (stats.total > 0 && stats.viewed >= stats.total) {
        viewedMembers += 1;
      }
    }
  }

  return {
    fill_all: {
      reward_coins: YEAR_RECAP_FILL_REWARD_COINS,
      completed_categories: completedCategories,
      total_categories: totalCategories,
      eligible: completedCategories >= totalCategories,
      claimed: fillClaimedAt !== null,
      claimed_at: fillClaimedAt,
    },
    view_all: {
      reward_coins: YEAR_RECAP_VIEW_REWARD_COINS,
      is_revealed: isRevealed,
      viewed_members: viewedMembers,
      total_other_members: totalOtherMembers,
      viewed_entries: viewedEntries,
      total_other_entries: totalOtherEntries,
      eligible: isRevealed && totalOtherEntries > 0 && viewedEntries >= totalOtherEntries,
      claimed: viewClaimedAt !== null,
      claimed_at: viewClaimedAt,
    },
  };
}

/**
 * Must be called inside an IMMEDIATE SQLite transaction.
 * Atomically checks eligibility + one-time claim record, credits coins, and records coin_transactions.
 */
function tryGrantYearRecapRewardInTx(
  db: AppDatabase,
  year: number,
  userId: number,
  rewardType: YearRecapRewardType
): YearRecapRewardGrantedDTO | null {
  const yearRow = db
    .prepare('SELECT is_revealed FROM year_recap_years WHERE year = ?')
    .get(year) as { is_revealed: number } | undefined;
  if (!yearRow) return null;

  const existing = db
    .prepare(
      `SELECT 1 FROM year_recap_rewards
       WHERE year = ? AND user_id = ? AND reward_type = ?`
    )
    .get(year, userId, rewardType);
  if (existing) return null;

  const status = computeRewardsStatusForUser(db, year, userId, Boolean(yearRow.is_revealed));
  const isEligible =
    rewardType === 'fill_all' ? status.fill_all.eligible : status.view_all.eligible;
  if (!isEligible) return null;

  const amount =
    rewardType === 'fill_all' ? YEAR_RECAP_FILL_REWARD_COINS : YEAR_RECAP_VIEW_REWARD_COINS;
  const txReason =
    rewardType === 'fill_all' ? 'year_recap_fill_reward' : 'year_recap_view_reward';

  try {
    db.prepare(
      `INSERT INTO year_recap_rewards (year, user_id, reward_type, coins_awarded)
       VALUES (?, ?, ?, ?)`
    ).run(year, userId, rewardType, amount);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    if (message.includes('UNIQUE constraint failed')) {
      return null;
    }
    throw err;
  }

  db.prepare(
    `INSERT INTO coin_transactions (user_id, amount, reason)
     VALUES (?, ?, ?)`
  ).run(userId, amount, txReason);

  db.prepare('UPDATE users SET coins_balance = coins_balance + ? WHERE id = ?').run(amount, userId);

  const updated = db
    .prepare('SELECT coins_balance FROM users WHERE id = ?')
    .get(userId) as { coins_balance: number };

  return {
    reward_type: rewardType,
    amount,
    coins_balance: Number(updated.coins_balance),
  };
}

function makeTmdbCompositeKey(mediaType: string | null | undefined, tmdbId: number): string {
  const normalized = String(mediaType ?? '').trim().toLowerCase();
  const keyType = normalized === 'tv' || normalized === 'series' ? 'tv' : 'movie';
  return `${keyType}:${tmdbId}`;
}

interface UserWatchedLookup {
  titleIds: Set<number>;
  tmdbIds: Set<string>;
  igdbIds: Set<number>;
  mangaDexIds: Set<string>;
  comicVineIds: Set<number>;
  normNames: Set<string>;
}

function getUserWatchedLookup(db: AppDatabase, userId: number): UserWatchedLookup {
  const rows = db
    .prepare(
      `SELECT
         w.title_id,
         w.custom_name,
         t.name,
         t.media_type,
         t.tmdb_id,
         t.igdb_id,
         t.mangadex_id,
         t.comicvine_id
       FROM watched_entries w
       LEFT JOIN titles t ON t.id = w.title_id
       WHERE w.added_by_user_id = ?
         AND w.watch_status = 'watched'`
    )
    .all(userId) as Array<{
    title_id: number | null;
    custom_name: string | null;
    name: string | null;
    media_type: string | null;
    tmdb_id: number | null;
    igdb_id: number | null;
    mangadex_id: string | null;
    comicvine_id: number | null;
  }>;

  const lookup: UserWatchedLookup = {
    titleIds: new Set(),
    tmdbIds: new Set(),
    igdbIds: new Set(),
    mangaDexIds: new Set(),
    comicVineIds: new Set(),
    normNames: new Set(),
  };

  for (const row of rows) {
    if (row.title_id !== null && row.title_id !== undefined) {
      lookup.titleIds.add(row.title_id);
    }
    if (row.tmdb_id !== null && row.tmdb_id !== undefined) {
      lookup.tmdbIds.add(makeTmdbCompositeKey(row.media_type, row.tmdb_id));
    }
    if (row.igdb_id !== null && row.igdb_id !== undefined) {
      lookup.igdbIds.add(row.igdb_id);
    }
    if (row.mangadex_id) {
      lookup.mangaDexIds.add(row.mangadex_id.toLowerCase());
    }
    if (row.comicvine_id !== null && row.comicvine_id !== undefined) {
      lookup.comicVineIds.add(row.comicvine_id);
    }
    const displayName = (row.name ?? row.custom_name ?? '').trim();
    if (displayName) {
      lookup.normNames.add(normalizeRecapTitleKey(displayName));
    }
  }

  return lookup;
}

function isTitleInWatchedLookup(
  lookup: UserWatchedLookup,
  candidate: {
    club_title_id?: number | null;
    tmdb_id?: number | null;
    tmdb_media_type?: 'movie' | 'tv' | null;
    media_type?: string | null;
    igdb_id?: number | null;
    mangadex_id?: string | null;
    comicvine_id?: number | null;
    title_name: string;
  }
): boolean {
  if (candidate.club_title_id != null && lookup.titleIds.has(candidate.club_title_id)) {
    return true;
  }
  if (
    candidate.tmdb_id != null &&
    lookup.tmdbIds.has(
      makeTmdbCompositeKey(candidate.tmdb_media_type ?? candidate.media_type, candidate.tmdb_id)
    )
  ) {
    return true;
  }
  if (candidate.igdb_id != null && lookup.igdbIds.has(candidate.igdb_id)) {
    return true;
  }
  if (candidate.mangadex_id && lookup.mangaDexIds.has(candidate.mangadex_id.toLowerCase())) {
    return true;
  }
  if (candidate.comicvine_id != null && lookup.comicVineIds.has(candidate.comicvine_id)) {
    return true;
  }
  const norm = normalizeRecapTitleKey(candidate.title_name);
  return Boolean(norm && lookup.normNames.has(norm));
}

export function ensureDefaultYearExists(db: AppDatabase): number {
  const existing = db
    .prepare('SELECT year FROM year_recap_years ORDER BY year DESC LIMIT 1')
    .get() as { year: number } | undefined;
  if (existing) {
    return existing.year;
  }
  const currentYear = new Date().getFullYear();
  db.prepare(
    `INSERT OR IGNORE INTO year_recap_years (year, is_revealed)
     VALUES (?, 0)`
  ).run(currentYear);
  return currentYear;
}

export function listYearRecapYears(db: AppDatabase): YearRecapYearDTO[] {
  ensureDefaultYearExists(db);
  const rows = db
    .prepare(
      `SELECT
         y.year,
         y.is_revealed,
         y.revealed_at,
         u.username AS revealed_by_username,
         y.created_at
       FROM year_recap_years y
       LEFT JOIN users u ON u.id = y.revealed_by_user_id
       ORDER BY y.year DESC`
    )
    .all() as YearRow[];
  return rows.map(toYearDTO);
}

export function createYearRecapYear(db: AppDatabase, rawYear: unknown): YearRecapYearDTO {
  const year = parseYearRecapYear(rawYear);
  db.prepare(
    `INSERT OR IGNORE INTO year_recap_years (year, is_revealed)
     VALUES (?, 0)`
  ).run(year);

  const row = db
    .prepare(
      `SELECT
         y.year,
         y.is_revealed,
         y.revealed_at,
         u.username AS revealed_by_username,
         y.created_at
       FROM year_recap_years y
       LEFT JOIN users u ON u.id = y.revealed_by_user_id
       WHERE y.year = ?`
    )
    .get(year) as YearRow | undefined;

  if (!row) {
    throw new AppError(500, 'Не удалось создать год для итогов.');
  }
  return toYearDTO(row);
}

export function setYearRecapRevealed(
  db: AppDatabase,
  rawYear: unknown,
  isRevealed: boolean,
  adminUser: UserDTO
): YearRecapYearDTO {
  const year = parseYearRecapYear(rawYear);
  const exists = db
    .prepare('SELECT year FROM year_recap_years WHERE year = ?')
    .get(year) as { year: number } | undefined;
  if (!exists) {
    throw new AppError(404, `Итоги за ${year} год не найдены.`);
  }

  if (isRevealed) {
    const revealedAtIso = new Date().toISOString();
    db.prepare(
      `UPDATE year_recap_years
       SET is_revealed = 1,
           revealed_at = ?,
           revealed_by_user_id = ?
       WHERE year = ?`
    ).run(revealedAtIso, adminUser.id, year);
  } else {
    db.prepare(
      `UPDATE year_recap_years
       SET is_revealed = 0,
           revealed_at = NULL,
           revealed_by_user_id = NULL
       WHERE year = ?`
    ).run(year);
  }

  const row = db
    .prepare(
      `SELECT
         y.year,
         y.is_revealed,
         y.revealed_at,
         u.username AS revealed_by_username,
         y.created_at
       FROM year_recap_years y
       LEFT JOIN users u ON u.id = y.revealed_by_user_id
       WHERE y.year = ?`
    )
    .get(year) as YearRow;

  return toYearDTO(row);
}

function buildClubSummary(
  year: number,
  entries: EntryRow[],
  usernameById: Map<number, string>
): YearRecapClubSummaryDTO {
  const participantIds = new Set<number>();
  const groupMap = new Map<
    string,
    {
      key: string;
      category: YearRecapCategory;
      club_title_id: number | null;
      title_name: string;
      release_year: number | null;
      cover_url: string | null;
      points: number;
      mentions: number;
      first_place_count: number;
      picks: Array<{
        user_id: number;
        username: string;
        rank: YearRecapRank;
        note: string | null;
      }>;
    }
  >();

  // First pass: map club_title_id -> normalized_title per category so manual entries
  // with the same title name merge with club-linked entries cleanly.
  const titleIdToNormKey = new Map<string, string>();
  for (const entry of entries) {
    if (entry.club_title_id !== null && entry.normalized_title) {
      titleIdToNormKey.set(`${entry.category}:id:${entry.club_title_id}`, entry.normalized_title);
    }
  }

  for (const entry of entries) {
    participantIds.add(entry.user_id);
    const normTitle = entry.normalized_title || normalizeRecapTitleKey(entry.title_name);
    const resolvedNorm =
      normTitle ||
      (entry.club_title_id !== null
        ? titleIdToNormKey.get(`${entry.category}:id:${entry.club_title_id}`) ?? `id:${entry.club_title_id}`
        : `entry:${entry.id}`);
    const key = `${entry.category}::${resolvedNorm}`;
    const pointsForRank = 6 - entry.rank; // #1=5, #2=4, #3=3, #4=2, #5=1

    let group = groupMap.get(key);
    if (!group) {
      group = {
        key,
        category: entry.category,
        club_title_id: entry.club_title_id ?? null,
        title_name: entry.title_name,
        release_year: entry.release_year ?? null,
        cover_url: entry.cover_url ?? null,
        points: 0,
        mentions: 0,
        first_place_count: 0,
        picks: [],
      };
      groupMap.set(key, group);
    } else {
      if (group.club_title_id === null && entry.club_title_id !== null) {
        group.club_title_id = entry.club_title_id;
      }
      if (!group.cover_url && entry.cover_url) {
        group.cover_url = entry.cover_url;
      }
      if (!group.release_year && entry.release_year) {
        group.release_year = entry.release_year;
      }
    }

    group.points += pointsForRank;
    group.mentions += 1;
    if (entry.rank === 1) {
      group.first_place_count += 1;
    }
    group.picks.push({
      user_id: entry.user_id,
      username: usernameById.get(entry.user_id) ?? `Участник #${entry.user_id}`,
      rank: entry.rank as YearRecapRank,
      note: entry.note ?? null,
    });
  }

  const sortSummaryItems = (a: YearRecapClubSummaryItemDTO, b: YearRecapClubSummaryItemDTO) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.mentions !== a.mentions) return b.mentions - a.mentions;
    if (b.first_place_count !== a.first_place_count) return b.first_place_count - a.first_place_count;
    return a.title_name.localeCompare(b.title_name, 'ru');
  };

  const allItems: YearRecapClubSummaryItemDTO[] = Array.from(groupMap.values()).map((item) => ({
    ...item,
    picks: item.picks.sort((a, b) => a.rank - b.rank || a.username.localeCompare(b.username, 'ru')),
  }));

  allItems.sort(sortSummaryItems);

  const byCategory: Record<YearRecapCategory, YearRecapClubSummaryItemDTO[]> = {
    movie: [],
    series: [],
    cartoon: [],
    game: [],
    reading: [],
  };

  for (const item of allItems) {
    byCategory[item.category].push(item);
  }

  for (const cat of YEAR_RECAP_CATEGORY_ORDER) {
    byCategory[cat].sort(sortSummaryItems);
    byCategory[cat] = byCategory[cat].slice(0, 15);
  }

  return {
    year,
    participants_count: participantIds.size,
    total_entries_count: entries.length,
    unique_titles_count: allItems.length,
    overall_top: allItems.slice(0, 20),
    by_category: byCategory,
  };
}

export function getYearRecapOverview(
  db: AppDatabase,
  currentUser: UserDTO,
  requestedYear?: unknown
): YearRecapOverviewDTO {
  const availableYears = listYearRecapYears(db);
  let selectedYear = availableYears[0];

  if (requestedYear !== undefined && requestedYear !== null && String(requestedYear).trim() !== '') {
    const parsedYear = parseYearRecapYear(requestedYear);
    const found = availableYears.find((y) => y.year === parsedYear);
    if (!found) {
      throw new AppError(404, `Итоги за ${parsedYear} год не найдены.`);
    }
    selectedYear = found;
  }

  const activeMembers = db
    .prepare(
      `SELECT id, username, role
       FROM users
       WHERE is_active = 1
       ORDER BY LOWER(username) ASC`
    )
    .all() as MemberRow[];

  const usernameById = new Map<number, string>();
  for (const m of activeMembers) {
    usernameById.set(m.id, m.username);
  }

  // Query all entries for the selected year to compute safe progress counts
  const loadAllYearEntries = (): EntryRow[] =>
    db
      .prepare(
        `SELECT
           id, year, user_id, category, rank, club_title_id,
           title_name, normalized_title, release_year, cover_url, note, updated_at
         FROM year_recap_entries
         WHERE year = ?
         ORDER BY category ASC, rank ASC`
      )
      .all(selectedYear.year) as EntryRow[];

  let allYearEntries = loadAllYearEntries();

  // Load partial-category flags ("У меня дед мусульманин") for this year
  const partialRows = db
    .prepare(
      `SELECT user_id, category, allow_partial
       FROM year_recap_category_settings
       WHERE year = ? AND allow_partial = 1`
    )
    .all(selectedYear.year) as Array<{
    user_id: number;
    category: YearRecapCategory;
    allow_partial: number;
  }>;

  const partialsByUser = new Map<number, Record<YearRecapCategory, boolean>>();
  for (const row of partialRows) {
    let map = partialsByUser.get(row.user_id);
    if (!map) {
      map = createEmptyCategoryBooleans();
      partialsByUser.set(row.user_id, map);
    }
    map[row.category] = Boolean(row.allow_partial);
  }

  // Self-heal any pre-existing gapped ranks in categories where allow_partial = 1
  if (partialRows.length > 0) {
    const ranksByPartialKey = new Map<string, number[]>();
    for (const entry of allYearEntries) {
      if (!partialsByUser.get(entry.user_id)?.[entry.category]) continue;
      const key = `${entry.user_id}:${entry.category}`;
      let list = ranksByPartialKey.get(key);
      if (!list) {
        list = [];
        ranksByPartialKey.set(key, list);
      }
      list.push(entry.rank);
    }

    const gappedTargets: Array<{ userId: number; category: YearRecapCategory }> = [];
    for (const row of partialRows) {
      const ranks = ranksByPartialKey.get(`${row.user_id}:${row.category}`) ?? [];
      for (let i = 0; i < ranks.length; i += 1) {
        if (ranks[i] !== i + 1) {
          gappedTargets.push({ userId: row.user_id, category: row.category });
          break;
        }
      }
    }

    if (gappedTargets.length > 0) {
      const healTx = db.transaction(() => {
        for (const target of gappedTargets) {
          compactCategoryRanksInTx(db, selectedYear.year, target.userId, target.category);
        }
      });
      healTx.immediate();
      allYearEntries = loadAllYearEntries();
    }
  }

  // Build safe participation progress for every member (never leaks titles!)
  const progressByUser = new Map<number, YearRecapMemberProgressDTO>();
  for (const m of activeMembers) {
    progressByUser.set(m.id, {
      user_id: m.id,
      username: m.username,
      role: m.role,
      total_filled: 0,
      max_slots: YEAR_RECAP_MAX_SLOTS,
      category_counts: createEmptyCategoryCounts(),
      partial_categories: { ...(partialsByUser.get(m.id) ?? createEmptyCategoryBooleans()) },
      completed_categories_count: 0,
      last_updated_at: null,
    });
  }

  for (const row of allYearEntries) {
    let progress = progressByUser.get(row.user_id);
    if (!progress) {
      // Inactive user who still has historical entries for an archived year
      const historicalUser = db
        .prepare('SELECT id, username, role FROM users WHERE id = ?')
        .get(row.user_id) as MemberRow | undefined;
      if (!historicalUser) continue;
      usernameById.set(historicalUser.id, historicalUser.username);
      progress = {
        user_id: historicalUser.id,
        username: historicalUser.username,
        role: historicalUser.role,
        total_filled: 0,
        max_slots: YEAR_RECAP_MAX_SLOTS,
        category_counts: createEmptyCategoryCounts(),
        partial_categories: { ...(partialsByUser.get(row.user_id) ?? createEmptyCategoryBooleans()) },
        completed_categories_count: 0,
        last_updated_at: null,
      };
      progressByUser.set(row.user_id, progress);
    }
    progress.total_filled += 1;
    progress.category_counts[row.category] = (progress.category_counts[row.category] ?? 0) + 1;
    if (!progress.last_updated_at || row.updated_at > progress.last_updated_at) {
      progress.last_updated_at = row.updated_at;
    }
  }

  for (const progress of progressByUser.values()) {
    progress.completed_categories_count = countCompletedCategories(
      progress.category_counts,
      progress.partial_categories
    );
  }

  const members = Array.from(progressByUser.values()).sort((a, b) => {
    if (b.completed_categories_count !== a.completed_categories_count) {
      return b.completed_categories_count - a.completed_categories_count;
    }
    if (b.total_filled !== a.total_filled) return b.total_filled - a.total_filled;
    return a.username.localeCompare(b.username, 'ru');
  });

  const watchedLookup = getUserWatchedLookup(db, currentUser.id);
  const myEntries = allYearEntries
    .filter((entry) => entry.user_id === currentUser.id)
    .map((entry) => ({
      ...toEntryDTO(entry),
      is_watched: isTitleInWatchedLookup(watchedLookup, entry),
    }));

  const myPartialCategories = {
    ...(partialsByUser.get(currentUser.id) ?? createEmptyCategoryBooleans()),
  };
  const rewards = computeRewardsStatusForUser(
    db,
    selectedYear.year,
    currentUser.id,
    selectedYear.is_revealed
  );

  // Strict server-side Secret Collection gate:
  // While `is_revealed === false`, NEVER return other members' entries or Club Summary!
  if (!selectedYear.is_revealed) {
    return {
      selected_year: selectedYear,
      available_years: availableYears,
      my_entries: myEntries,
      my_partial_categories: myPartialCategories,
      members,
      can_view_others: false,
      member_entries: null,
      my_viewed_entries: null,
      club_summary: null,
      rewards,
    };
  }

  const memberEntries: Record<number, YearRecapEntryDTO[]> = {};
  const existingEntryKeys = new Set<string>();
  for (const m of members) {
    memberEntries[m.user_id] = [];
  }
  for (const row of allYearEntries) {
    if (!memberEntries[row.user_id]) {
      memberEntries[row.user_id] = [];
    }
    memberEntries[row.user_id].push(toEntryDTO(row));
    existingEntryKeys.add(`${row.user_id}:${row.category}:${row.rank}`);
  }

  const viewRows = db
    .prepare(
      `SELECT target_user_id, category, rank
       FROM year_recap_entry_views
       WHERE year = ? AND viewer_user_id = ?
       ORDER BY target_user_id ASC, category ASC, rank ASC`
    )
    .all(selectedYear.year, currentUser.id) as Array<{
    target_user_id: number;
    category: YearRecapCategory;
    rank: number;
  }>;

  const myViewedEntries: Record<number, Record<YearRecapCategory, YearRecapRank[]>> = {};
  for (const row of viewRows) {
    if (!existingEntryKeys.has(`${row.target_user_id}:${row.category}:${row.rank}`)) {
      continue;
    }
    if (!myViewedEntries[row.target_user_id]) {
      myViewedEntries[row.target_user_id] = createEmptyCategoryRankArrays();
    }
    myViewedEntries[row.target_user_id][row.category].push(row.rank as YearRecapRank);
  }

  const clubSummary = buildClubSummary(selectedYear.year, allYearEntries, usernameById);

  return {
    selected_year: selectedYear,
    available_years: availableYears,
    my_entries: myEntries,
    my_partial_categories: myPartialCategories,
    members,
    can_view_others: true,
    member_entries: memberEntries,
    my_viewed_entries: myViewedEntries,
    club_summary: clubSummary,
    rewards,
  };
}

export interface UpsertYearRecapEntryInput {
  year: unknown;
  category: unknown;
  rank: unknown;
  club_title_id?: unknown;
  tmdb_id?: unknown;
  tmdb_media_type?: unknown;
  igdb_id?: unknown;
  mangadex_id?: unknown;
  comicvine_id?: unknown;
  title_name?: unknown;
  release_year?: unknown;
  cover_url?: unknown;
  note?: unknown;
  add_to_watched?: unknown;
  watched_rating?: unknown;
}

export interface UpsertYearRecapEntryResult extends YearRecapEntryDTO {
  added_to_watched?: boolean;
  already_in_watched?: boolean;
  reward_granted?: YearRecapRewardGrantedDTO | null;
}

function mapRecapCategoryToWatchedCategory(
  category: YearRecapCategory,
  titleMediaType: string | null | undefined,
  comicvineId: unknown
): TitleCategory {
  if (category === 'movie') return 'movie';
  if (category === 'series') return 'series';
  if (category === 'cartoon') return 'cartoon';
  if (category === 'game') return 'game';
  if (
    titleMediaType === 'comic' ||
    (comicvineId !== undefined && comicvineId !== null && comicvineId !== '')
  ) {
    return 'comic';
  }
  return 'manga';
}

function parseOptionalWatchedRating(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 1 || num > 10) {
    throw new AppError(400, 'Оценка должна быть целым числом от 1 до 10.');
  }
  return num;
}

export async function upsertYearRecapEntry(
  db: AppDatabase,
  currentUser: UserDTO,
  input: UpsertYearRecapEntryInput,
  metadataClients?: YearRecapMetadataClients
): Promise<UpsertYearRecapEntryResult> {
  const year = parseYearRecapYear(input.year);
  const category = parseYearRecapCategory(input.category);
  const rank = parseYearRecapRank(input.rank);

  const yearRow = db
    .prepare('SELECT year FROM year_recap_years WHERE year = ?')
    .get(year) as { year: number } | undefined;
  if (!yearRow) {
    throw new AppError(404, `Итоги за ${year} год не найдены.`);
  }

  // 1. Validate permissions/partial-lock and all scalar inputs BEFORE any external API calls or DB inserts
  const preCheckPartialLocked = getCategoryAllowPartial(db, year, currentUser.id, category);
  if (preCheckPartialLocked) {
    const existingAtRank = db
      .prepare(
        `SELECT id FROM year_recap_entries
         WHERE year = ? AND user_id = ? AND category = ? AND rank = ?`
      )
      .get(year, currentUser.id, category, rank);
    if (!existingAtRank) {
      throw new AppError(
        400,
        'Незаполненные места в этой категории заблокированы галочкой «У меня дед мусульманин». Снимите её, чтобы добавить ещё тайтл.'
      );
    }
  }

  const rawTitleName = typeof input.title_name === 'string' ? input.title_name.trim() : '';
  if (rawTitleName.length > MAX_TITLE_NAME_LENGTH) {
    throw new AppError(400, `Название не должно превышать ${MAX_TITLE_NAME_LENGTH} символов.`);
  }

  const explicitReleaseYear =
    input.release_year !== undefined && input.release_year !== null && input.release_year !== ''
      ? parseReleaseYear(input.release_year)
      : null;

  const hasExplicitCoverUrl = input.cover_url !== undefined;
  const explicitCoverUrl = hasExplicitCoverUrl ? parseSafeCoverUrl(input.cover_url) : null;
  const note = parseNote(input.note);
  const shouldAddToWatched = input.add_to_watched === true;
  const watchedRating = shouldAddToWatched ? parseOptionalWatchedRating(input.watched_rating) : null;

  const hasClubTitleId =
    input.club_title_id !== undefined && input.club_title_id !== null && input.club_title_id !== '';
  const hasMangaDexId = typeof input.mangadex_id === 'string' && input.mangadex_id.trim().length > 0;
  const hasComicVineId =
    input.comicvine_id !== undefined && input.comicvine_id !== null && input.comicvine_id !== '';
  const hasIgdbId =
    input.igdb_id !== undefined && input.igdb_id !== null && input.igdb_id !== '';
  const hasTmdbId =
    input.tmdb_id !== undefined && input.tmdb_id !== null && input.tmdb_id !== '';

  if (!hasClubTitleId && !hasMangaDexId && !hasComicVineId && !hasIgdbId && !hasTmdbId && !rawTitleName) {
    throw new AppError(400, 'Укажите название тайтла.');
  }

  let parsedClubTitleId: number | null = null;
  let parsedMangaDexId: string | null = null;
  let parsedComicVineId: number | null = null;
  let parsedIgdbId: number | null = null;
  let parsedTmdbId: number | null = null;
  let resolvedTmdbMediaType: 'movie' | 'tv' | null = null;

  if (hasClubTitleId) {
    parsedClubTitleId = Number(input.club_title_id);
    if (!Number.isInteger(parsedClubTitleId) || parsedClubTitleId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор тайтла клуба.');
    }
  } else if (hasMangaDexId) {
    if (category !== 'reading') {
      throw new AppError(400, 'Тайтлы из MangaDex можно добавлять только в категорию «Манга и комиксы».');
    }
    if (!metadataClients?.mangadexClient) {
      throw new AppError(503, 'Поиск MangaDex временно недоступен на сервере.');
    }
    parsedMangaDexId = (input.mangadex_id as string).trim();
  } else if (hasComicVineId) {
    if (category !== 'reading') {
      throw new AppError(400, 'Тайтлы из Comic Vine можно добавлять только в категорию «Манга и комиксы».');
    }
    parsedComicVineId = Number(input.comicvine_id);
    if (!Number.isInteger(parsedComicVineId) || parsedComicVineId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор Comic Vine.');
    }
    if (!metadataClients?.comicvineClient) {
      throw new AppError(503, 'Поиск Comic Vine временно недоступен на сервере.');
    }
  } else if (hasIgdbId) {
    if (category !== 'game') {
      throw new AppError(400, 'Тайтлы из IGDB можно добавлять только в категорию «Игры».');
    }
    parsedIgdbId = Number(input.igdb_id);
    if (!Number.isInteger(parsedIgdbId) || parsedIgdbId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор IGDB.');
    }
    if (!metadataClients?.igdbClient) {
      throw new AppError(503, 'Поиск IGDB временно недоступен на сервере.');
    }
  } else if (hasTmdbId) {
    if (category !== 'movie' && category !== 'series' && category !== 'cartoon') {
      throw new AppError(400, 'Тайтлы из TMDB можно добавлять только в видеокатегории (фильмы, сериалы, мультфильмы/аниме).');
    }
    parsedTmdbId = Number(input.tmdb_id);
    if (!Number.isInteger(parsedTmdbId) || parsedTmdbId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор TMDB.');
    }
    if (!metadataClients?.tmdbClient) {
      throw new AppError(503, 'Поиск TMDB временно недоступен на сервере.');
    }
    if (category === 'movie' && input.tmdb_media_type === 'tv') {
      throw new AppError(400, 'Сериалы из TMDB нельзя добавлять в категорию «Фильмы».');
    }
    if (category === 'series' && input.tmdb_media_type === 'movie') {
      throw new AppError(400, 'Фильмы из TMDB нельзя добавлять в категорию «Сериалы».');
    }
    resolvedTmdbMediaType =
      category === 'movie'
        ? 'movie'
        : category === 'series'
          ? 'tv'
          : input.tmdb_media_type === 'tv'
            ? 'tv'
            : 'movie';
  }

  // Pre-check duplicate rank before making external network calls
  if (rawTitleName) {
    const preNormalizedTitle = normalizeRecapTitleKey(rawTitleName) || rawTitleName.toLowerCase();
    const existingByName = db
      .prepare(
        `SELECT rank FROM year_recap_entries
         WHERE year = ? AND user_id = ? AND category = ? AND rank != ?
           AND normalized_title = ?
         LIMIT 1`
      )
      .get(year, currentUser.id, category, rank, preNormalizedTitle) as { rank: number } | undefined;
    if (existingByName) {
      throw new AppError(
        409,
        `Этот тайтл уже добавлен на ${existingByName.rank} место в этой категории.`
      );
    }
  }

  let clubTitleId: number | null = null;
  let clubTitleName: string | null = null;
  let clubCoverUrl: string | null = null;
  let clubReleaseYear: number | null = null;
  let clubMediaType: string | null = null;

  const hydrateClubTitle = (titleId: number, fromExplicitClubChoice: boolean) => {
    const titleRow = db
      .prepare(
        `SELECT id, media_type, name, poster_url, release_date, tmdb_id, igdb_id, mangadex_id, comicvine_id, genres
         FROM titles
         WHERE id = ?`
      )
      .get(titleId) as
      | {
          id: number;
          media_type: string;
          name: string;
          poster_url: string | null;
          release_date: string | null;
          tmdb_id: number | null;
          igdb_id: number | null;
          mangadex_id: string | null;
          comicvine_id: number | null;
          genres: string | null;
        }
      | undefined;
    if (!titleRow) {
      throw new AppError(404, 'Выбранный тайтл не найден в базе клуба.');
    }
    if (
      !isTitleSourceCompatibleWithCategory(
        category,
        {
          media_type: titleRow.media_type,
          tmdb_id: titleRow.tmdb_id,
          igdb_id: titleRow.igdb_id,
          mangadex_id: titleRow.mangadex_id,
          comicvine_id: titleRow.comicvine_id,
          genres: titleRow.genres,
        },
        { fromExplicitCategoryTable: fromExplicitClubChoice && category === 'cartoon' }
      )
    ) {
      throw new AppError(400, 'Выбранный тайтл относится к другой базе данных и не подходит для этой категории.');
    }
    clubTitleId = titleRow.id;
    clubMediaType = titleRow.media_type;
    clubTitleName = titleRow.name;
    clubCoverUrl = titleRow.poster_url ?? null;
    clubReleaseYear = extractReleaseYearFromDate(titleRow.release_date);
  };

  if (parsedClubTitleId !== null) {
    hydrateClubTitle(parsedClubTitleId, true);
  } else if (parsedMangaDexId !== null) {
    const resolvedId = await resolveOrCreateMangaDexTitle(
      db,
      metadataClients!.mangadexClient!,
      parsedMangaDexId
    );
    hydrateClubTitle(resolvedId, false);
  } else if (parsedComicVineId !== null) {
    const resolvedId = await resolveOrCreateComicVineTitle(
      db,
      metadataClients!.comicvineClient!,
      parsedComicVineId
    );
    hydrateClubTitle(resolvedId, false);
  } else if (parsedIgdbId !== null) {
    const resolvedId = await resolveOrCreateIgdbTitle(
      db,
      metadataClients!.igdbClient!,
      parsedIgdbId
    );
    hydrateClubTitle(resolvedId, false);
  } else if (parsedTmdbId !== null && resolvedTmdbMediaType !== null) {
    const resolvedId = await resolveOrCreateTmdbTitle(
      db,
      metadataClients!.tmdbClient!,
      parsedTmdbId,
      resolvedTmdbMediaType
    );
    hydrateClubTitle(resolvedId, category === 'cartoon');
  }

  let titleName = rawTitleName;
  if (!titleName && clubTitleName) {
    titleName = String(clubTitleName).trim();
  }
  if (!titleName) {
    throw new AppError(400, 'Укажите название тайтла.');
  }
  if (titleName.length > MAX_TITLE_NAME_LENGTH) {
    throw new AppError(400, `Название не должно превышать ${MAX_TITLE_NAME_LENGTH} символов.`);
  }

  const releaseYear = explicitReleaseYear !== null ? explicitReleaseYear : clubReleaseYear;
  const coverUrl = hasExplicitCoverUrl
    ? explicitCoverUrl
    : clubCoverUrl
      ? parseSafeCoverUrl(clubCoverUrl)
      : null;

  const normalizedTitle = normalizeRecapTitleKey(titleName) || titleName.toLowerCase();

  const findDuplicateRank = (): number | null => {
    const row = (
      clubTitleId !== null
        ? db
            .prepare(
              `SELECT rank FROM year_recap_entries
               WHERE year = ? AND user_id = ? AND category = ? AND rank != ?
                 AND (club_title_id = ? OR normalized_title = ?)
               LIMIT 1`
            )
            .get(year, currentUser.id, category, rank, clubTitleId, normalizedTitle)
        : db
            .prepare(
              `SELECT rank FROM year_recap_entries
               WHERE year = ? AND user_id = ? AND category = ? AND rank != ?
                 AND normalized_title = ?
               LIMIT 1`
            )
            .get(year, currentUser.id, category, rank, normalizedTitle)
    ) as { rank: number } | undefined;
    return row ? row.rank : null;
  };

  const preCheckDuplicateRank = findDuplicateRank();
  if (preCheckDuplicateRank !== null) {
    throw new AppError(
      409,
      `Этот тайтл уже добавлен на ${preCheckDuplicateRank} место в этой категории.`
    );
  }

  let addedToWatched = false;
  let alreadyInWatched = false;
  let rewardGranted: YearRecapRewardGrantedDTO | null = null;

  const writeTx = db.transaction(() => {
    const partialLocked = getCategoryAllowPartial(db, year, currentUser.id, category);
    if (partialLocked) {
      const existingAtRank = db
        .prepare(
          `SELECT id FROM year_recap_entries
           WHERE year = ? AND user_id = ? AND category = ? AND rank = ?`
        )
        .get(year, currentUser.id, category, rank);
      if (!existingAtRank) {
        throw new AppError(
          400,
          'Незаполненные места в этой категории заблокированы галочкой «У меня дед мусульманин». Снимите её, чтобы добавить ещё тайтл.'
        );
      }
    }

    const duplicateRank = findDuplicateRank();
    if (duplicateRank !== null) {
      throw new AppError(
        409,
        `Этот тайтл уже добавлен на ${duplicateRank} место в этой категории.`
      );
    }

    if (shouldAddToWatched && clubTitleId === null) {
      const manualCategory = mapRecapCategoryToWatchedCategory(
        category,
        null,
        input.comicvine_id
      );
      const createdManualId = resolveOrCreateManualTitle(db, titleName, manualCategory);
      hydrateClubTitle(createdManualId, true);
    }

    db.prepare(
      `INSERT INTO year_recap_entries (
         year, user_id, category, rank, club_title_id,
         title_name, normalized_title, release_year, cover_url, note,
         created_at, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
       ON CONFLICT(year, user_id, category, rank) DO UPDATE SET
         club_title_id = excluded.club_title_id,
         title_name = excluded.title_name,
         normalized_title = excluded.normalized_title,
         release_year = excluded.release_year,
         cover_url = excluded.cover_url,
         note = excluded.note,
         updated_at = datetime('now')`
    ).run(
      year,
      currentUser.id,
      category,
      rank,
      clubTitleId,
      titleName,
      normalizedTitle,
      releaseYear,
      coverUrl,
      note
    );

    if (shouldAddToWatched && clubTitleId !== null) {
      const existingWatched = db
        .prepare(
          'SELECT id, watch_status, rating, notes FROM watched_entries WHERE added_by_user_id = ? AND title_id = ? LIMIT 1'
        )
        .get(currentUser.id, clubTitleId) as
        | { id: number; watch_status: string; rating: number | null; notes: string | null }
        | undefined;

      const watchedCategory = mapRecapCategoryToWatchedCategory(
        category,
        clubMediaType,
        input.comicvine_id
      );

      if (existingWatched) {
        if (existingWatched.watch_status === 'watched') {
          alreadyInWatched = true;
        } else {
          db.prepare(
            `UPDATE watched_entries
             SET watch_status = 'watched',
                 category = ?,
                 rating = COALESCE(rating, ?),
                 notes = COALESCE(NULLIF(TRIM(notes), ''), ?),
                 watched_date = ?
             WHERE id = ?`
          ).run(
            watchedCategory,
            watchedRating,
            note,
            new Date().toISOString().slice(0, 10),
            existingWatched.id
          );
          addedToWatched = true;
        }
      } else {
        db.prepare(
          `INSERT INTO watched_entries (
             title_id, custom_name, category, watch_status,
             watched_season, watched_episode, watched_date,
             rating, notes, added_by_user_id
           )
           VALUES (?, NULL, ?, 'watched', 0, 0, ?, ?, ?, ?)`
        ).run(
          clubTitleId,
          watchedCategory,
          new Date().toISOString().slice(0, 10),
          watchedRating,
          note,
          currentUser.id
        );
        addedToWatched = true;
      }
    }

    rewardGranted = tryGrantYearRecapRewardInTx(db, year, currentUser.id, 'fill_all');
  });

  writeTx.immediate();

  const saved = db
    .prepare(
      `SELECT
         id, year, user_id, category, rank, club_title_id,
         title_name, normalized_title, release_year, cover_url, note, updated_at
       FROM year_recap_entries
       WHERE year = ? AND user_id = ? AND category = ? AND rank = ?`
    )
    .get(year, currentUser.id, category, rank) as EntryRow;

  return {
    ...toEntryDTO(saved),
    ...(shouldAddToWatched ? { added_to_watched: addedToWatched, already_in_watched: alreadyInWatched } : {}),
    reward_granted: rewardGranted,
  };
}

export function deleteYearRecapEntry(
  db: AppDatabase,
  currentUser: UserDTO,
  rawYear: unknown,
  rawCategory: unknown,
  rawRank: unknown
): { deleted: boolean; partial_reset: boolean } {
  const year = parseYearRecapYear(rawYear);
  const category = parseYearRecapCategory(rawCategory);
  const rank = parseYearRecapRank(rawRank);

  const deleteTx = db.transaction(() => {
    const result = db
      .prepare(
        `DELETE FROM year_recap_entries
         WHERE year = ? AND user_id = ? AND category = ? AND rank = ?`
      )
      .run(year, currentUser.id, category, rank);

    let partialReset = false;
    if (result.changes > 0) {
      db.prepare(
        `DELETE FROM year_recap_entry_views
         WHERE year = ? AND target_user_id = ? AND category = ? AND rank = ?`
      ).run(year, currentUser.id, category, rank);

      const remaining = db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM year_recap_entries
           WHERE year = ? AND user_id = ? AND category = ?`
        )
        .get(year, currentUser.id, category) as { cnt: number };

      if ((Number(remaining?.cnt) || 0) === 0) {
        const resetRes = db
          .prepare(
            `DELETE FROM year_recap_category_settings
             WHERE year = ? AND user_id = ? AND category = ?`
          )
          .run(year, currentUser.id, category);
        partialReset = resetRes.changes > 0;
      } else if (getCategoryAllowPartial(db, year, currentUser.id, category)) {
        compactCategoryRanksInTx(db, year, currentUser.id, category);
      }
    }

    return { deleted: result.changes > 0, partial_reset: partialReset };
  });

  return deleteTx.immediate();
}

export function swapYearRecapRanks(
  db: AppDatabase,
  currentUser: UserDTO,
  rawYear: unknown,
  rawCategory: unknown,
  rawFromRank: unknown,
  rawToRank: unknown
): YearRecapEntryDTO[] {
  const year = parseYearRecapYear(rawYear);
  const category = parseYearRecapCategory(rawCategory);
  const fromRank = parseYearRecapRank(rawFromRank);
  const toRank = parseYearRecapRank(rawToRank);

  if (fromRank !== toRank) {
    const swapTx = db.transaction(() => {
      const fromRow = db
        .prepare(
          `SELECT
             id, year, user_id, category, rank, club_title_id,
             title_name, normalized_title, release_year, cover_url, note, updated_at
           FROM year_recap_entries
           WHERE year = ? AND user_id = ? AND category = ? AND rank = ?`
        )
        .get(year, currentUser.id, category, fromRank) as EntryRow | undefined;

      const toRow = db
        .prepare(
          `SELECT
             id, year, user_id, category, rank, club_title_id,
             title_name, normalized_title, release_year, cover_url, note, updated_at
           FROM year_recap_entries
           WHERE year = ? AND user_id = ? AND category = ? AND rank = ?`
        )
        .get(year, currentUser.id, category, toRank) as EntryRow | undefined;

      if (!fromRow && !toRow) {
        return;
      }

      const partialLocked = getCategoryAllowPartial(db, year, currentUser.id, category);
      if (partialLocked && (!fromRow || !toRow)) {
        throw new AppError(
          400,
          'Нельзя переместить тайтл на заблокированное место. Снимите галочку «У меня дед мусульманин», чтобы разблокировать слоты.'
        );
      }

      if (fromRow) {
        db.prepare('DELETE FROM year_recap_entries WHERE id = ?').run(fromRow.id);
      }
      if (toRow) {
        db.prepare('DELETE FROM year_recap_entries WHERE id = ?').run(toRow.id);
      }

      const insertStmt = db.prepare(
        `INSERT INTO year_recap_entries (
           year, user_id, category, rank, club_title_id,
           title_name, normalized_title, release_year, cover_url, note,
           created_at, updated_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
      );

      if (fromRow) {
        insertStmt.run(
          year,
          currentUser.id,
          category,
          toRank,
          fromRow.club_title_id,
          fromRow.title_name,
          fromRow.normalized_title,
          fromRow.release_year,
          fromRow.cover_url,
          fromRow.note
        );
      }

      if (toRow) {
        insertStmt.run(
          year,
          currentUser.id,
          category,
          fromRank,
          toRow.club_title_id,
          toRow.title_name,
          toRow.normalized_title,
          toRow.release_year,
          toRow.cover_url,
          toRow.note
        );
      }

      const viewRows = db
        .prepare(
          `SELECT viewer_user_id, rank, viewed_at
           FROM year_recap_entry_views
           WHERE year = ? AND target_user_id = ? AND category = ? AND rank IN (?, ?)`
        )
        .all(year, currentUser.id, category, fromRank, toRank) as Array<{
        viewer_user_id: number;
        rank: number;
        viewed_at: string;
      }>;

      if (viewRows.length > 0) {
        db.prepare(
          `DELETE FROM year_recap_entry_views
           WHERE year = ? AND target_user_id = ? AND category = ? AND rank IN (?, ?)`
        ).run(year, currentUser.id, category, fromRank, toRank);

        const insertViewStmt = db.prepare(
          `INSERT OR IGNORE INTO year_recap_entry_views (
             year, viewer_user_id, target_user_id, category, rank, viewed_at
           )
           VALUES (?, ?, ?, ?, ?, ?)`
        );
        for (const viewRow of viewRows) {
          const swappedRank = viewRow.rank === fromRank ? toRank : fromRank;
          insertViewStmt.run(
            year,
            viewRow.viewer_user_id,
            currentUser.id,
            category,
            swappedRank,
            viewRow.viewed_at
          );
        }
      }
    });

    swapTx.immediate();
  }

  const rows = db
    .prepare(
      `SELECT
         id, year, user_id, category, rank, club_title_id,
         title_name, normalized_title, release_year, cover_url, note, updated_at
       FROM year_recap_entries
       WHERE year = ? AND user_id = ? AND category = ?
       ORDER BY rank ASC`
    )
    .all(year, currentUser.id, category) as EntryRow[];

  return rows.map(toEntryDTO);
}

export function setYearRecapCategoryPartial(
  db: AppDatabase,
  currentUser: UserDTO,
  rawYear: unknown,
  rawCategory: unknown,
  rawAllowPartial: unknown
): YearRecapCategoryPartialResultDTO {
  const year = parseYearRecapYear(rawYear);
  const category = parseYearRecapCategory(rawCategory);
  if (typeof rawAllowPartial !== 'boolean') {
    throw new AppError(400, 'Флаг неполного списка должен быть логическим значением.');
  }
  const allowPartial = rawAllowPartial;

  const yearRow = db
    .prepare('SELECT year, is_revealed FROM year_recap_years WHERE year = ?')
    .get(year) as { year: number; is_revealed: number } | undefined;
  if (!yearRow) {
    throw new AppError(404, `Итоги за ${year} год не найдены.`);
  }

  const tx = db.transaction(() => {
    const countRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM year_recap_entries
         WHERE year = ? AND user_id = ? AND category = ?`
      )
      .get(year, currentUser.id, category) as { cnt: number };
    const filledCount = Number(countRow?.cnt) || 0;

    if (allowPartial && filledCount < 1) {
      throw new AppError(
        400,
        'Добавьте хотя бы 1 тайтл в эту категорию, прежде чем ставить галочку «У меня дед мусульманин».'
      );
    }

    if (allowPartial) {
      compactCategoryRanksInTx(db, year, currentUser.id, category);
      db.prepare(
        `INSERT INTO year_recap_category_settings (year, user_id, category, allow_partial, updated_at)
         VALUES (?, ?, ?, 1, datetime('now'))
         ON CONFLICT(year, user_id, category) DO UPDATE SET
           allow_partial = 1,
           updated_at = datetime('now')`
      ).run(year, currentUser.id, category);
    } else {
      db.prepare(
        `DELETE FROM year_recap_category_settings
         WHERE year = ? AND user_id = ? AND category = ?`
      ).run(year, currentUser.id, category);
    }

    const rewardGranted = allowPartial
      ? tryGrantYearRecapRewardInTx(db, year, currentUser.id, 'fill_all')
      : null;

    const rewards = computeRewardsStatusForUser(
      db,
      year,
      currentUser.id,
      Boolean(yearRow.is_revealed)
    );

    return {
      year,
      category,
      allow_partial: allowPartial,
      rewards,
      reward_granted: rewardGranted,
    };
  });

  return tx.immediate();
}

export function recordYearRecapViews(
  db: AppDatabase,
  currentUser: UserDTO,
  rawYear: unknown,
  rawTargetUserId: unknown,
  rawCategory: unknown,
  rawRanks: unknown
): YearRecapRecordViewsResultDTO {
  const year = parseYearRecapYear(rawYear);
  const category = parseYearRecapCategory(rawCategory);
  const targetUserId = Number(rawTargetUserId);
  if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
    throw new AppError(400, 'Некорректный идентификатор участника.');
  }

  if (!Array.isArray(rawRanks) || rawRanks.length === 0 || rawRanks.length > YEAR_RECAP_MAX_RANK) {
    throw new AppError(400, 'Передайте от 1 до 5 просмотренных мест.');
  }

  const uniqueRanks = Array.from(new Set(rawRanks.map((r) => parseYearRecapRank(r))));

  const yearRow = db
    .prepare('SELECT year, is_revealed FROM year_recap_years WHERE year = ?')
    .get(year) as { year: number; is_revealed: number } | undefined;
  if (!yearRow) {
    throw new AppError(404, `Итоги за ${year} год не найдены.`);
  }
  if (!yearRow.is_revealed) {
    throw new AppError(403, 'Итоги этого года ещё не открыты.');
  }

  const tx = db.transaction(() => {
    const existingRows = db
      .prepare(
        `SELECT rank
         FROM year_recap_entries
         WHERE year = ? AND user_id = ? AND category = ?`
      )
      .all(year, targetUserId, category) as Array<{ rank: number }>;

    const validRanks = new Set(existingRows.map((r) => r.rank));
    const insertViewStmt = db.prepare(
      `INSERT OR IGNORE INTO year_recap_entry_views (
         year, viewer_user_id, target_user_id, category, rank
       )
       VALUES (?, ?, ?, ?, ?)`
    );

    for (const rank of uniqueRanks) {
      if (validRanks.has(rank)) {
        insertViewStmt.run(year, currentUser.id, targetUserId, category, rank);
      }
    }

    const rewardGranted =
      targetUserId !== currentUser.id
        ? tryGrantYearRecapRewardInTx(db, year, currentUser.id, 'view_all')
        : null;

    const viewedRows = db
      .prepare(
        `SELECT v.rank
         FROM year_recap_entry_views v
         INNER JOIN year_recap_entries e
           ON e.year = v.year
          AND e.user_id = v.target_user_id
          AND e.category = v.category
          AND e.rank = v.rank
         WHERE v.year = ? AND v.viewer_user_id = ? AND v.target_user_id = ? AND v.category = ?
         ORDER BY v.rank ASC`
      )
      .all(year, currentUser.id, targetUserId, category) as Array<{ rank: number }>;

    const rewards = computeRewardsStatusForUser(db, year, currentUser.id, true);

    return {
      year,
      target_user_id: targetUserId,
      category,
      viewed_ranks: viewedRows.map((r) => r.rank as YearRecapRank),
      rewards,
      reward_granted: rewardGranted,
    };
  });

  return tx.immediate();
}

export function claimYearRecapReward(
  db: AppDatabase,
  currentUser: UserDTO,
  rawYear: unknown,
  rawRewardType: unknown
): YearRecapClaimRewardResultDTO {
  const year = parseYearRecapYear(rawYear);
  const rewardType = parseYearRecapRewardType(rawRewardType);

  const yearRow = db
    .prepare('SELECT year, is_revealed FROM year_recap_years WHERE year = ?')
    .get(year) as { year: number; is_revealed: number } | undefined;
  if (!yearRow) {
    throw new AppError(404, `Итоги за ${year} год не найдены.`);
  }

  const tx = db.transaction(() => {
    const existing = db
      .prepare(
        `SELECT coins_awarded
         FROM year_recap_rewards
         WHERE year = ? AND user_id = ? AND reward_type = ?`
      )
      .get(year, currentUser.id, rewardType) as { coins_awarded: number } | undefined;

    if (existing) {
      const userRow = db
        .prepare('SELECT coins_balance FROM users WHERE id = ?')
        .get(currentUser.id) as { coins_balance: number };
      const rewards = computeRewardsStatusForUser(
        db,
        year,
        currentUser.id,
        Boolean(yearRow.is_revealed)
      );
      return {
        granted: false,
        already_claimed: true,
        reward_type: rewardType,
        amount: 0,
        coins_balance: Number(userRow.coins_balance),
        rewards,
      };
    }

    const granted = tryGrantYearRecapRewardInTx(db, year, currentUser.id, rewardType);
    if (!granted) {
      if (rewardType === 'fill_all') {
        throw new AppError(
          400,
          'Сначала заполните все 5 категорий (или включите «У меня дед мусульманин» в неполных категориях с хотя бы 1 тайтлом).'
        );
      }
      if (!yearRow.is_revealed) {
        throw new AppError(403, 'Итоги этого года ещё не открыты для просмотра.');
      }
      throw new AppError(
        400,
        'Чтобы получить награду, нужно распаковать все подарки остальных участников клуба.'
      );
    }

    const rewards = computeRewardsStatusForUser(
      db,
      year,
      currentUser.id,
      Boolean(yearRow.is_revealed)
    );
    return {
      granted: true,
      already_claimed: false,
      reward_type: rewardType,
      amount: granted.amount,
      coins_balance: granted.coins_balance,
      rewards,
    };
  });

  return tx.immediate();
}

export async function searchClubTitlesForYearRecap(
  db: AppDatabase,
  currentUser: UserDTO,
  rawCategory: unknown,
  rawQuery: unknown,
  metadataClients?: YearRecapMetadataClients
): Promise<YearRecapClubTitleSearchResultDTO[]> {
  const category = parseYearRecapCategory(rawCategory);
  const queryText = typeof rawQuery === 'string' ? rawQuery.trim() : '';
  const queryLower = queryText.toLowerCase();
  const matchingClubCats = getMatchingClubCategories(category);
  const placeholders = matchingClubCats.map(() => '?').join(', ');
  const matchingMediaTypes = getMatchingTitleMediaTypes(category);
  const mediaTypePlaceholders = matchingMediaTypes.map(() => '?').join(', ');

  const watchedLookup = getUserWatchedLookup(db, currentUser.id);
  const results: YearRecapClubTitleSearchResultDTO[] = [];
  const overflowLocalResults: YearRecapClubTitleSearchResultDTO[] = [];
  const seenKeys = new Set<string>();
  const seenNameKeys = new Set<string>();
  const seenTmdbIds = new Set<string>();
  const seenIgdbIds = new Set<number>();
  const seenMangaDexIds = new Set<string>();
  const seenComicVineIds = new Set<number>();
  const MAX_RESULTS = 50;
  const LOCAL_PRIORITY_CAP = queryText.length >= 2 && metadataClients ? 25 : MAX_RESULTS;
  const localLimitClause = queryText ? '' : 'LIMIT 1000';

  const hasExternalId = (item: YearRecapClubTitleSearchResultDTO): boolean =>
    Boolean(item.tmdb_id || item.igdb_id || item.mangadex_id || item.comicvine_id);

  const makeNameDedupKey = (item: YearRecapClubTitleSearchResultDTO): string =>
    `name:${normalizeRecapTitleKey(item.title_name)}:${item.release_year ?? ''}`;

  const isUniqueAndCompatible = (item: YearRecapClubTitleSearchResultDTO): boolean => {
    if (
      !isTitleSourceCompatibleWithCategory(
        category,
        {
          tmdb_id: item.tmdb_id,
          igdb_id: item.igdb_id,
          mangadex_id: item.mangadex_id,
          comicvine_id: item.comicvine_id,
          source: item.source,
          tmdb_media_type: item.tmdb_media_type,
        },
        { fromExplicitCategoryTable: item.source === 'watched' || item.source === 'catalog' }
      )
    ) {
      return false;
    }

    if (item.club_title_id !== null) {
      const idKey = `id:${item.club_title_id}`;
      if (seenKeys.has(idKey)) return false;
    }
    if (
      item.tmdb_id &&
      seenTmdbIds.has(
        makeTmdbCompositeKey(item.tmdb_media_type ?? (category === 'series' ? 'tv' : 'movie'), item.tmdb_id)
      )
    ) {
      return false;
    }
    if (item.igdb_id && seenIgdbIds.has(item.igdb_id)) return false;
    if (item.mangadex_id && seenMangaDexIds.has(item.mangadex_id.toLowerCase())) return false;
    if (item.comicvine_id && seenComicVineIds.has(item.comicvine_id)) return false;
    if (!hasExternalId(item) && seenNameKeys.has(makeNameDedupKey(item))) return false;
    return true;
  };

  const commitItem = (item: YearRecapClubTitleSearchResultDTO, target: YearRecapClubTitleSearchResultDTO[]) => {
    if (!isUniqueAndCompatible(item)) return;
    if (item.club_title_id !== null) {
      seenKeys.add(`id:${item.club_title_id}`);
    }
    seenNameKeys.add(makeNameDedupKey(item));
    if (item.tmdb_id) {
      seenTmdbIds.add(
        makeTmdbCompositeKey(item.tmdb_media_type ?? (category === 'series' ? 'tv' : 'movie'), item.tmdb_id)
      );
    }
    if (item.igdb_id) seenIgdbIds.add(item.igdb_id);
    if (item.mangadex_id) seenMangaDexIds.add(item.mangadex_id.toLowerCase());
    if (item.comicvine_id) seenComicVineIds.add(item.comicvine_id);

    target.push({
      ...item,
      category,
      is_watched: isTitleInWatchedLookup(watchedLookup, item),
    });
  };

  const pushLocal = (item: YearRecapClubTitleSearchResultDTO) => {
    if (results.length < LOCAL_PRIORITY_CAP) {
      commitItem(item, results);
    } else if (overflowLocalResults.length < MAX_RESULTS) {
      overflowLocalResults.push(item);
    }
  };

  const pushExternal = (item: YearRecapClubTitleSearchResultDTO) => {
    if (results.length >= MAX_RESULTS) return;
    commitItem(item, results);
  };

  const isLocalBufferFull = (): boolean =>
    results.length >= LOCAL_PRIORITY_CAP && overflowLocalResults.length >= MAX_RESULTS;

  // 1. Current user's watched entries first (strictly matching category & compatible source DB)
  const watchedRows = db
    .prepare(
      `SELECT
         w.title_id,
         t.tmdb_id,
         t.igdb_id,
         t.mangadex_id,
         t.comicvine_id,
         t.media_type,
         t.genres,
         COALESCE(t.name, w.custom_name) AS name,
         t.original_name,
         w.category,
         t.release_date,
         t.poster_url,
         w.rating
       FROM watched_entries w
       LEFT JOIN titles t ON t.id = w.title_id
       WHERE w.added_by_user_id = ?
         AND w.category IN (${placeholders})
       ORDER BY w.watched_date DESC, w.id DESC
       ${localLimitClause}`
    )
    .all(currentUser.id, ...matchingClubCats) as Array<{
    title_id: number | null;
    tmdb_id: number | null;
    igdb_id: number | null;
    mangadex_id: string | null;
    comicvine_id: number | null;
    media_type: string | null;
    genres: string | null;
    name: string | null;
    original_name: string | null;
    category: string;
    release_date: string | null;
    poster_url: string | null;
    rating: number | null;
  }>;

  for (const row of watchedRows) {
    if (isLocalBufferFull()) break;
    const name = (row.name ?? '').trim();
    if (!name) continue;
    if (
      !isTitleSourceCompatibleWithCategory(
        category,
        {
          media_type: row.media_type,
          tmdb_id: row.tmdb_id,
          igdb_id: row.igdb_id,
          mangadex_id: row.mangadex_id,
          comicvine_id: row.comicvine_id,
          genres: row.genres,
          source: 'watched',
        },
        { fromExplicitCategoryTable: true }
      )
    ) {
      continue;
    }
    if (
      queryLower &&
      !name.toLowerCase().includes(queryLower) &&
      !(row.original_name ?? '').toLowerCase().includes(queryLower)
    ) {
      continue;
    }
    pushLocal({
      club_title_id: row.title_id ?? null,
      title_name: name,
      original_name: row.original_name ?? null,
      category,
      release_year: extractReleaseYearFromDate(row.release_date),
      cover_url: row.poster_url ?? null,
      source: 'watched',
      user_rating: row.rating ?? null,
      tmdb_id: row.tmdb_id ?? null,
      tmdb_media_type:
        row.tmdb_id && (row.media_type === 'movie' || row.media_type === 'tv' || row.media_type === 'series')
          ? row.media_type === 'movie'
            ? 'movie'
            : 'tv'
          : null,
      igdb_id: row.igdb_id ?? null,
      mangadex_id: row.mangadex_id ?? null,
      comicvine_id: row.comicvine_id ?? null,
    });
  }

  // 2. Club catalog items in matching category (strictly compatible source DB)
  const catalogRows = db
    .prepare(
      `SELECT DISTINCT
         t.id AS title_id,
         t.tmdb_id,
         t.igdb_id,
         t.mangadex_id,
         t.comicvine_id,
         t.media_type,
         t.genres,
         t.name,
         t.original_name,
         c.category,
         t.release_date,
         t.poster_url
       FROM catalog_items c
       INNER JOIN titles t ON t.id = c.title_id
       WHERE c.category IN (${placeholders})
       ORDER BY c.coins_total DESC, c.id DESC
       ${localLimitClause}`
    )
    .all(...matchingClubCats) as Array<{
    title_id: number;
    tmdb_id: number | null;
    igdb_id: number | null;
    mangadex_id: string | null;
    comicvine_id: number | null;
    media_type: string;
    genres: string | null;
    name: string;
    original_name: string | null;
    category: string;
    release_date: string | null;
    poster_url: string | null;
  }>;

  for (const row of catalogRows) {
    if (isLocalBufferFull()) break;
    const name = (row.name ?? '').trim();
    if (!name) continue;
    if (
      !isTitleSourceCompatibleWithCategory(
        category,
        {
          media_type: row.media_type,
          tmdb_id: row.tmdb_id,
          igdb_id: row.igdb_id,
          mangadex_id: row.mangadex_id,
          comicvine_id: row.comicvine_id,
          genres: row.genres,
          source: 'catalog',
        },
        { fromExplicitCategoryTable: true }
      )
    ) {
      continue;
    }
    if (
      queryLower &&
      !name.toLowerCase().includes(queryLower) &&
      !(row.original_name ?? '').toLowerCase().includes(queryLower)
    ) {
      continue;
    }
    pushLocal({
      club_title_id: row.title_id,
      title_name: name,
      original_name: row.original_name ?? null,
      category,
      release_year: extractReleaseYearFromDate(row.release_date),
      cover_url: row.poster_url ?? null,
      source: 'catalog',
      user_rating: null,
      tmdb_id: row.tmdb_id ?? null,
      tmdb_media_type:
        row.tmdb_id && (row.media_type === 'movie' || row.media_type === 'tv' || row.media_type === 'series')
          ? row.media_type === 'movie'
            ? 'movie'
            : 'tv'
          : null,
      igdb_id: row.igdb_id ?? null,
      mangadex_id: row.mangadex_id ?? null,
      comicvine_id: row.comicvine_id ?? null,
    });
  }

  // 3. Club titles strictly matching the target category and source database
  const titleRows = db
    .prepare(
      `SELECT
         id AS title_id,
         tmdb_id,
         igdb_id,
         mangadex_id,
         comicvine_id,
         name,
         original_name,
         media_type,
         genres,
         release_date,
         poster_url
       FROM titles
       WHERE LOWER(media_type) IN (${mediaTypePlaceholders})
       ORDER BY id DESC
       ${localLimitClause}`
    )
    .all(...matchingMediaTypes) as Array<{
    title_id: number;
    tmdb_id: number | null;
    igdb_id: number | null;
    mangadex_id: string | null;
    comicvine_id: number | null;
    name: string;
    original_name: string | null;
    media_type: string;
    genres: string | null;
    release_date: string | null;
    poster_url: string | null;
  }>;

  for (const row of titleRows) {
    if (isLocalBufferFull()) break;
    const name = (row.name ?? '').trim();
    if (!name) continue;
    if (
      !isTitleSourceCompatibleWithCategory(
        category,
        {
          media_type: row.media_type,
          tmdb_id: row.tmdb_id,
          igdb_id: row.igdb_id,
          mangadex_id: row.mangadex_id,
          comicvine_id: row.comicvine_id,
          genres: row.genres,
          source: 'title',
        },
        { fromExplicitCategoryTable: false }
      )
    ) {
      continue;
    }
    if (
      queryLower &&
      !name.toLowerCase().includes(queryLower) &&
      !(row.original_name ?? '').toLowerCase().includes(queryLower)
    ) {
      continue;
    }
    pushLocal({
      club_title_id: row.title_id,
      title_name: name,
      original_name: row.original_name ?? null,
      category,
      release_year: extractReleaseYearFromDate(row.release_date),
      cover_url: row.poster_url ?? null,
      source: 'title',
      user_rating: null,
      tmdb_id: row.tmdb_id ?? null,
      tmdb_media_type:
        row.tmdb_id && (row.media_type === 'movie' || row.media_type === 'tv' || row.media_type === 'series')
          ? row.media_type === 'movie'
            ? 'movie'
            : 'tv'
          : null,
      igdb_id: row.igdb_id ?? null,
      mangadex_id: row.mangadex_id ?? null,
      comicvine_id: row.comicvine_id ?? null,
    });
  }

  // 4. External databases search strictly scoped to the matching database for this category
  if (queryText.length >= 2 && metadataClients) {
    const externalItems: YearRecapClubTitleSearchResultDTO[] = [];

    if (
      (category === 'movie' || category === 'series' || category === 'cartoon') &&
      metadataClients.tmdbClient
    ) {
      try {
        const tmdbClient = metadataClients.tmdbClient;
        const tmdbResults =
          category === 'movie' && typeof tmdbClient.searchMovies === 'function'
            ? await tmdbClient.searchMovies(queryText)
            : category === 'series' && typeof tmdbClient.searchTv === 'function'
              ? await tmdbClient.searchTv(queryText)
              : await tmdbClient.searchMulti(queryText);

        let filtered = tmdbResults.filter((item) => {
          if (category === 'movie') return item.media_type === 'movie';
          if (category === 'series') return item.media_type === 'tv';
          return item.media_type === 'movie' || item.media_type === 'tv';
        });

        if (category === 'cartoon') {
          const isAnimated = (item: (typeof filtered)[number]) =>
            Boolean(
              item.genre_ids?.includes(16) ||
                item.genres?.some((g) => /мульт|аним|anim/i.test(g))
            );
          const hasGenreMetadata = filtered.some(
            (item) => (item.genre_ids?.length ?? 0) > 0 || (item.genres?.length ?? 0) > 0
          );
          if (hasGenreMetadata) {
            filtered = filtered.filter(isAnimated);
          }
        }

        for (const item of filtered.slice(0, MAX_RESULTS)) {
          externalItems.push({
            club_title_id: null,
            title_name: item.name,
            original_name: item.original_name ?? null,
            category,
            release_year: extractReleaseYearFromDate(item.release_date),
            cover_url: item.poster_url ?? null,
            source: 'tmdb',
            user_rating: null,
            tmdb_id: item.tmdb_id,
            tmdb_media_type: item.media_type,
          });
        }
      } catch {
        // Keep local club search results even if TMDB is unconfigured or unavailable
      }
    } else if (category === 'game' && metadataClients.igdbClient) {
      try {
        const igdbResults = await metadataClients.igdbClient.searchGames(queryText);
        for (const item of igdbResults.slice(0, MAX_RESULTS)) {
          externalItems.push({
            club_title_id: null,
            title_name: item.name,
            original_name: item.original_name ?? null,
            category: 'game',
            release_year: extractReleaseYearFromDate(item.release_date),
            cover_url: item.poster_url ?? null,
            source: 'igdb',
            user_rating: null,
            igdb_id: item.igdb_id,
          });
        }
      } catch {
        // Keep local club search results if IGDB is unconfigured or unavailable
      }
    } else if (category === 'reading') {
      const [mangaRes, comicRes] = await Promise.allSettled([
        metadataClients.mangadexClient
          ? metadataClients.mangadexClient.searchManga(queryText)
          : Promise.resolve([]),
        metadataClients.comicvineClient
          ? metadataClients.comicvineClient.searchVolumes(queryText)
          : Promise.resolve([]),
      ]);

      const mangaItems: YearRecapClubTitleSearchResultDTO[] =
        mangaRes.status === 'fulfilled'
          ? mangaRes.value.slice(0, MAX_RESULTS).map((item) => ({
              club_title_id: null,
              title_name: item.name,
              original_name: item.original_name ?? null,
              category: 'reading',
              release_year: extractReleaseYearFromDate(item.release_date),
              cover_url: item.poster_url ?? null,
              source: 'mangadex',
              user_rating: null,
              mangadex_id: item.mangadex_id,
            }))
          : [];

      const comicItems: YearRecapClubTitleSearchResultDTO[] =
        comicRes.status === 'fulfilled'
          ? comicRes.value.slice(0, MAX_RESULTS).map((item) => ({
              club_title_id: null,
              title_name: item.name,
              original_name: item.original_name ?? null,
              category: 'reading',
              release_year: extractReleaseYearFromDate(item.release_date),
              cover_url: item.poster_url ?? null,
              source: 'comicvine',
              user_rating: null,
              comicvine_id: item.comicvine_id,
            }))
          : [];

      // Interleave MangaDex and Comic Vine so both appear fairly, while letting either fill up to 50
      const maxPairs = Math.max(mangaItems.length, comicItems.length);
      for (let i = 0; i < maxPairs && externalItems.length < MAX_RESULTS; i += 1) {
        if (i < mangaItems.length) {
          externalItems.push(mangaItems[i]);
        }
        if (externalItems.length < MAX_RESULTS && i < comicItems.length) {
          externalItems.push(comicItems[i]);
        }
      }
    }

    for (const item of externalItems) {
      if (results.length >= MAX_RESULTS) break;
      pushExternal(item);
    }
  }

  // Backfill any remaining slots up to 50 with overflow local club matches
  for (const item of overflowLocalResults) {
    if (results.length >= MAX_RESULTS) break;
    commitItem(item, results);
  }

  return results;
}

export async function saveYearRecapCoverImage(
  db: AppDatabase,
  currentUser: UserDTO,
  rawBuffer: Buffer
): Promise<YearRecapImageUploadResponseDTO> {
  if (!Buffer.isBuffer(rawBuffer) || rawBuffer.length === 0) {
    throw new AppError(400, 'Файл обложки пустой.');
  }
  if (rawBuffer.length > MAX_COVER_IMAGE_BYTES) {
    throw new AppError(400, 'Изображение слишком большое (максимум 5 МБ).');
  }

  const optimized = await optimizeRasterImageToWebp(rawBuffer);
  const id = crypto.createHash('sha256').update(optimized.data).digest('hex');

  db.prepare(
    `INSERT INTO year_recap_images (id, uploaded_by_user_id, content_type, data, size_bytes, is_optimized)
     VALUES (?, ?, ?, ?, ?, 1)
     ON CONFLICT(id) DO NOTHING`
  ).run(id, currentUser.id, optimized.contentType, optimized.data, optimized.sizeBytes);

  return {
    id,
    url: `${YEAR_RECAP_IMAGE_PREFIX}${id}`,
    content_type: optimized.contentType,
    size_bytes: optimized.sizeBytes,
  };
}

export function getYearRecapCoverImageById(db: AppDatabase, rawImageId: string): CoverImageRow {
  const imageId = String(rawImageId ?? '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(imageId)) {
    throw new AppError(404, 'Обложка не найдена.');
  }
  const row = db
    .prepare('SELECT id, content_type, data, size_bytes FROM year_recap_images WHERE id = ?')
    .get(imageId) as CoverImageRow | undefined;
  if (!row) {
    throw new AppError(404, 'Обложка не найдена.');
  }
  return row;
}
