import crypto from 'crypto';
import type { AppDatabase } from '../db/database.ts';
import type {
  TitleCategory,
  UserDTO,
  UserRole,
  YearRecapCategory,
  YearRecapClubSummaryDTO,
  YearRecapClubSummaryItemDTO,
  YearRecapClubTitleSearchResultDTO,
  YearRecapEntryDTO,
  YearRecapImageUploadResponseDTO,
  YearRecapMemberProgressDTO,
  YearRecapOverviewDTO,
  YearRecapRank,
  YearRecapYearDTO,
} from '../../src/types/index.ts';
import {
  YEAR_RECAP_CATEGORY_ORDER,
  YEAR_RECAP_MAX_SLOTS,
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

function mapClubCategoryToRecapCategory(rawCategory: string | null | undefined): YearRecapCategory {
  const value = String(rawCategory ?? '').toLowerCase();
  if (value === 'series' || value === 'tv') return 'series';
  if (value === 'cartoon' || value === 'anime') return 'cartoon';
  if (value === 'game') return 'game';
  if (value === 'manga' || value === 'comic' || value === 'reading') return 'reading';
  return 'movie';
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

interface UserWatchedLookup {
  titleIds: Set<number>;
  tmdbIds: Set<number>;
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
      lookup.tmdbIds.add(row.tmdb_id);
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
    igdb_id?: number | null;
    mangadex_id?: string | null;
    comicvine_id?: number | null;
    title_name: string;
  }
): boolean {
  if (candidate.club_title_id != null && lookup.titleIds.has(candidate.club_title_id)) {
    return true;
  }
  if (candidate.tmdb_id != null && lookup.tmdbIds.has(candidate.tmdb_id)) {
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
    db.prepare(
      `UPDATE year_recap_years
       SET is_revealed = 1,
           revealed_at = datetime('now'),
           revealed_by_user_id = ?
       WHERE year = ?`
    ).run(adminUser.id, year);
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
  const allYearEntries = db
    .prepare(
      `SELECT
         id, year, user_id, category, rank, club_title_id,
         title_name, normalized_title, release_year, cover_url, note, updated_at
       FROM year_recap_entries
       WHERE year = ?
       ORDER BY category ASC, rank ASC`
    )
    .all(selectedYear.year) as EntryRow[];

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

  const members = Array.from(progressByUser.values()).sort((a, b) => {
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

  // Strict server-side Secret Collection gate:
  // While `is_revealed === false`, NEVER return other members' entries or Club Summary!
  if (!selectedYear.is_revealed) {
    return {
      selected_year: selectedYear,
      available_years: availableYears,
      my_entries: myEntries,
      members,
      can_view_others: false,
      member_entries: null,
      club_summary: null,
    };
  }

  const memberEntries: Record<number, YearRecapEntryDTO[]> = {};
  for (const m of members) {
    memberEntries[m.user_id] = [];
  }
  for (const row of allYearEntries) {
    if (!memberEntries[row.user_id]) {
      memberEntries[row.user_id] = [];
    }
    memberEntries[row.user_id].push(toEntryDTO(row));
  }

  const clubSummary = buildClubSummary(selectedYear.year, allYearEntries, usernameById);

  return {
    selected_year: selectedYear,
    available_years: availableYears,
    my_entries: myEntries,
    members,
    can_view_others: true,
    member_entries: memberEntries,
    club_summary: clubSummary,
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

  let clubTitleId: number | null = null;
  let clubTitleName: string | null = null;
  let clubCoverUrl: string | null = null;
  let clubReleaseYear: number | null = null;
  let clubMediaType: string | null = null;

  const hydrateClubTitle = (titleId: number) => {
    const titleRow = db
      .prepare('SELECT id, media_type, name, poster_url, release_date FROM titles WHERE id = ?')
      .get(titleId) as
      | {
          id: number;
          media_type: string;
          name: string;
          poster_url: string | null;
          release_date: string | null;
        }
      | undefined;
    if (!titleRow) {
      throw new AppError(404, 'Выбранный тайтл не найден в базе клуба.');
    }
    clubTitleId = titleRow.id;
    clubMediaType = titleRow.media_type;
    clubTitleName = titleRow.name;
    clubCoverUrl = titleRow.poster_url ?? null;
    clubReleaseYear = extractReleaseYearFromDate(titleRow.release_date);
  };

  if (input.club_title_id !== undefined && input.club_title_id !== null && input.club_title_id !== '') {
    const parsedId = Number(input.club_title_id);
    if (!Number.isInteger(parsedId) || parsedId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор тайтла клуба.');
    }
    hydrateClubTitle(parsedId);
  } else if (typeof input.mangadex_id === 'string' && input.mangadex_id.trim()) {
    if (!metadataClients?.mangadexClient) {
      throw new AppError(503, 'Поиск MangaDex временно недоступен на сервере.');
    }
    const resolvedId = await resolveOrCreateMangaDexTitle(
      db,
      metadataClients.mangadexClient,
      input.mangadex_id.trim()
    );
    hydrateClubTitle(resolvedId);
  } else if (
    input.comicvine_id !== undefined &&
    input.comicvine_id !== null &&
    input.comicvine_id !== ''
  ) {
    const parsedComicVineId = Number(input.comicvine_id);
    if (!Number.isInteger(parsedComicVineId) || parsedComicVineId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор Comic Vine.');
    }
    if (!metadataClients?.comicvineClient) {
      throw new AppError(503, 'Поиск Comic Vine временно недоступен на сервере.');
    }
    const resolvedId = await resolveOrCreateComicVineTitle(
      db,
      metadataClients.comicvineClient,
      parsedComicVineId
    );
    hydrateClubTitle(resolvedId);
  } else if (input.igdb_id !== undefined && input.igdb_id !== null && input.igdb_id !== '') {
    const parsedIgdbId = Number(input.igdb_id);
    if (!Number.isInteger(parsedIgdbId) || parsedIgdbId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор IGDB.');
    }
    if (!metadataClients?.igdbClient) {
      throw new AppError(503, 'Поиск IGDB временно недоступен на сервере.');
    }
    const resolvedId = await resolveOrCreateIgdbTitle(db, metadataClients.igdbClient, parsedIgdbId);
    hydrateClubTitle(resolvedId);
  } else if (input.tmdb_id !== undefined && input.tmdb_id !== null && input.tmdb_id !== '') {
    const parsedTmdbId = Number(input.tmdb_id);
    if (!Number.isInteger(parsedTmdbId) || parsedTmdbId <= 0) {
      throw new AppError(400, 'Некорректный идентификатор TMDB.');
    }
    if (!metadataClients?.tmdbClient) {
      throw new AppError(503, 'Поиск TMDB временно недоступен на сервере.');
    }
    const mediaType: 'movie' | 'tv' =
      input.tmdb_media_type === 'tv' || (input.tmdb_media_type !== 'movie' && category === 'series')
        ? 'tv'
        : 'movie';
    const resolvedId = await resolveOrCreateTmdbTitle(
      db,
      metadataClients.tmdbClient,
      parsedTmdbId,
      mediaType
    );
    hydrateClubTitle(resolvedId);
  }

  let titleName = typeof input.title_name === 'string' ? input.title_name.trim() : '';
  if (!titleName && clubTitleName) {
    titleName = String(clubTitleName).trim();
  }
  if (!titleName) {
    throw new AppError(400, 'Укажите название тайтла.');
  }
  if (titleName.length > MAX_TITLE_NAME_LENGTH) {
    throw new AppError(400, `Название не должно превышать ${MAX_TITLE_NAME_LENGTH} символов.`);
  }

  const releaseYear =
    input.release_year !== undefined && input.release_year !== null && input.release_year !== ''
      ? parseReleaseYear(input.release_year)
      : clubReleaseYear;

  const coverUrl =
    input.cover_url !== undefined
      ? parseSafeCoverUrl(input.cover_url)
      : clubCoverUrl
        ? parseSafeCoverUrl(clubCoverUrl)
        : null;

  const note = parseNote(input.note);
  const normalizedTitle = normalizeRecapTitleKey(titleName) || titleName.toLowerCase();
  const shouldAddToWatched = input.add_to_watched === true;
  const watchedRating = shouldAddToWatched ? parseOptionalWatchedRating(input.watched_rating) : null;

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

  if (shouldAddToWatched && clubTitleId === null) {
    const manualCategory = mapRecapCategoryToWatchedCategory(
      category,
      null,
      input.comicvine_id
    );
    const createdManualId = resolveOrCreateManualTitle(db, titleName, manualCategory);
    hydrateClubTitle(createdManualId);
  }

  let addedToWatched = false;
  let alreadyInWatched = false;

  const writeTx = db.transaction(() => {
    const duplicateRank = findDuplicateRank();
    if (duplicateRank !== null) {
      throw new AppError(
        409,
        `Этот тайтл уже добавлен на ${duplicateRank} место в этой категории.`
      );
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
  };
}

export function deleteYearRecapEntry(
  db: AppDatabase,
  currentUser: UserDTO,
  rawYear: unknown,
  rawCategory: unknown,
  rawRank: unknown
): { deleted: boolean } {
  const year = parseYearRecapYear(rawYear);
  const category = parseYearRecapCategory(rawCategory);
  const rank = parseYearRecapRank(rawRank);

  const result = db
    .prepare(
      `DELETE FROM year_recap_entries
       WHERE year = ? AND user_id = ? AND category = ? AND rank = ?`
    )
    .run(year, currentUser.id, category, rank);

  return { deleted: result.changes > 0 };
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

  const watchedLookup = getUserWatchedLookup(db, currentUser.id);
  const results: YearRecapClubTitleSearchResultDTO[] = [];
  const seenKeys = new Set<string>();
  const seenTmdbIds = new Set<number>();
  const seenIgdbIds = new Set<number>();
  const seenMangaDexIds = new Set<string>();
  const seenComicVineIds = new Set<number>();
  const MAX_RESULTS = 32;

  const pushUnique = (item: YearRecapClubTitleSearchResultDTO) => {
    const normKey = `name:${normalizeRecapTitleKey(item.title_name)}`;
    if (item.club_title_id !== null) {
      const idKey = `id:${item.club_title_id}`;
      if (seenKeys.has(idKey)) return;
      seenKeys.add(idKey);
    }
    if (item.tmdb_id && seenTmdbIds.has(item.tmdb_id)) return;
    if (item.igdb_id && seenIgdbIds.has(item.igdb_id)) return;
    if (item.mangadex_id && seenMangaDexIds.has(item.mangadex_id.toLowerCase())) return;
    if (item.comicvine_id && seenComicVineIds.has(item.comicvine_id)) return;
    if (item.club_title_id === null && seenKeys.has(normKey)) return;

    seenKeys.add(normKey);
    if (item.tmdb_id) seenTmdbIds.add(item.tmdb_id);
    if (item.igdb_id) seenIgdbIds.add(item.igdb_id);
    if (item.mangadex_id) seenMangaDexIds.add(item.mangadex_id.toLowerCase());
    if (item.comicvine_id) seenComicVineIds.add(item.comicvine_id);

    results.push({
      ...item,
      is_watched: isTitleInWatchedLookup(watchedLookup, item),
    });
  };

  // 1. Current user's watched entries first (most relevant to what they experienced!)
  const watchedRows = db
    .prepare(
      `SELECT
         w.title_id,
         t.tmdb_id,
         t.igdb_id,
         t.mangadex_id,
         t.comicvine_id,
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
       LIMIT 160`
    )
    .all(currentUser.id, ...matchingClubCats) as Array<{
    title_id: number | null;
    tmdb_id: number | null;
    igdb_id: number | null;
    mangadex_id: string | null;
    comicvine_id: number | null;
    name: string | null;
    original_name: string | null;
    category: string;
    release_date: string | null;
    poster_url: string | null;
    rating: number | null;
  }>;

  for (const row of watchedRows) {
    const name = (row.name ?? '').trim();
    if (!name) continue;
    if (
      queryLower &&
      !name.toLowerCase().includes(queryLower) &&
      !(row.original_name ?? '').toLowerCase().includes(queryLower)
    ) {
      continue;
    }
    pushUnique({
      club_title_id: row.title_id ?? null,
      title_name: name,
      original_name: row.original_name ?? null,
      category,
      release_year: extractReleaseYearFromDate(row.release_date),
      cover_url: row.poster_url ?? null,
      source: 'watched',
      user_rating: row.rating ?? null,
      tmdb_id: row.tmdb_id ?? null,
      igdb_id: row.igdb_id ?? null,
      mangadex_id: row.mangadex_id ?? null,
      comicvine_id: row.comicvine_id ?? null,
    });
    if (results.length >= 16) break;
  }

  // 2. Club catalog items in matching category
  const catalogRows = db
    .prepare(
      `SELECT DISTINCT
         t.id AS title_id,
         t.tmdb_id,
         t.igdb_id,
         t.mangadex_id,
         t.comicvine_id,
         t.name,
         t.original_name,
         c.category,
         t.release_date,
         t.poster_url
       FROM catalog_items c
       INNER JOIN titles t ON t.id = c.title_id
       WHERE c.category IN (${placeholders})
       ORDER BY c.coins_total DESC, c.id DESC
       LIMIT 200`
    )
    .all(...matchingClubCats) as Array<{
    title_id: number;
    tmdb_id: number | null;
    igdb_id: number | null;
    mangadex_id: string | null;
    comicvine_id: number | null;
    name: string;
    original_name: string | null;
    category: string;
    release_date: string | null;
    poster_url: string | null;
  }>;

  for (const row of catalogRows) {
    if (results.length >= 20) break;
    const name = (row.name ?? '').trim();
    if (!name) continue;
    if (
      queryLower &&
      !name.toLowerCase().includes(queryLower) &&
      !(row.original_name ?? '').toLowerCase().includes(queryLower)
    ) {
      continue;
    }
    pushUnique({
      club_title_id: row.title_id,
      title_name: name,
      original_name: row.original_name ?? null,
      category,
      release_year: extractReleaseYearFromDate(row.release_date),
      cover_url: row.poster_url ?? null,
      source: 'catalog',
      user_rating: null,
      tmdb_id: row.tmdb_id ?? null,
      igdb_id: row.igdb_id ?? null,
      mangadex_id: row.mangadex_id ?? null,
      comicvine_id: row.comicvine_id ?? null,
    });
  }

  // 3. All titles in club DB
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
         release_date,
         poster_url
       FROM titles
       ORDER BY id DESC
       LIMIT 400`
    )
    .all() as Array<{
    title_id: number;
    tmdb_id: number | null;
    igdb_id: number | null;
    mangadex_id: string | null;
    comicvine_id: number | null;
    name: string;
    original_name: string | null;
    media_type: string;
    release_date: string | null;
    poster_url: string | null;
  }>;

  for (const row of titleRows) {
    if (results.length >= (queryText.length >= 2 ? 18 : 24)) break;
    const name = (row.name ?? '').trim();
    if (!name) continue;
    const mappedCat = mapClubCategoryToRecapCategory(row.media_type);
    if (!queryLower && mappedCat !== category) {
      continue;
    }
    if (
      queryLower &&
      !name.toLowerCase().includes(queryLower) &&
      !(row.original_name ?? '').toLowerCase().includes(queryLower)
    ) {
      continue;
    }
    pushUnique({
      club_title_id: row.title_id,
      title_name: name,
      original_name: row.original_name ?? null,
      category: mappedCat,
      release_year: extractReleaseYearFromDate(row.release_date),
      cover_url: row.poster_url ?? null,
      source: 'title',
      user_rating: null,
      tmdb_id: row.tmdb_id ?? null,
      igdb_id: row.igdb_id ?? null,
      mangadex_id: row.mangadex_id ?? null,
      comicvine_id: row.comicvine_id ?? null,
    });
  }

  // 4. External databases search (TMDB / IGDB / MangaDex / ComicVine) when query has >= 2 chars
  if (queryText.length >= 2 && metadataClients) {
    const externalItems: YearRecapClubTitleSearchResultDTO[] = [];

    if (
      (category === 'movie' || category === 'series' || category === 'cartoon') &&
      metadataClients.tmdbClient
    ) {
      try {
        const tmdbResults = await metadataClients.tmdbClient.searchMulti(queryText);
        const filtered = tmdbResults.filter((item) => {
          if (category === 'movie') return item.media_type === 'movie';
          if (category === 'series') return item.media_type === 'tv';
          return true;
        });
        const sorted =
          category === 'cartoon'
            ? [...filtered].sort((a, b) => {
                const aAnim =
                  a.genre_ids?.includes(16) ||
                  a.genres?.some((g) => /мульт|anim/i.test(g))
                    ? 1
                    : 0;
                const bAnim =
                  b.genre_ids?.includes(16) ||
                  b.genres?.some((g) => /мульт|anim/i.test(g))
                    ? 1
                    : 0;
                return bAnim - aAnim;
              })
            : filtered;

        for (const item of sorted.slice(0, 12)) {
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
        for (const item of igdbResults.slice(0, 12)) {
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

      if (mangaRes.status === 'fulfilled') {
        for (const item of mangaRes.value.slice(0, 8)) {
          externalItems.push({
            club_title_id: null,
            title_name: item.name,
            original_name: item.original_name ?? null,
            category: 'reading',
            release_year: extractReleaseYearFromDate(item.release_date),
            cover_url: item.poster_url ?? null,
            source: 'mangadex',
            user_rating: null,
            mangadex_id: item.mangadex_id,
          });
        }
      }

      if (comicRes.status === 'fulfilled') {
        for (const item of comicRes.value.slice(0, 6)) {
          externalItems.push({
            club_title_id: null,
            title_name: item.name,
            original_name: item.original_name ?? null,
            category: 'reading',
            release_year: extractReleaseYearFromDate(item.release_date),
            cover_url: item.poster_url ?? null,
            source: 'comicvine',
            user_rating: null,
            comicvine_id: item.comicvine_id,
          });
        }
      }
    }

    for (const item of externalItems) {
      if (results.length >= MAX_RESULTS) break;
      pushUnique(item);
    }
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
    `INSERT INTO year_recap_images (id, uploaded_by_user_id, content_type, data, size_bytes)
     VALUES (?, ?, ?, ?, ?)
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
