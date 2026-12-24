import {
  createUserWithEmailAndPassword,
  deleteUser,
  signInWithEmailAndPassword,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  ALL_AUCTION_CATEGORIES,
  getWatchStatusLabel,
  isCategoryAllowedInAuction,
  isGameEntry,
  type AuctionDTO,
  type AuctionLotDTO,
  type AuctionStatus,
  type CalendarEventDTO,
  type CalendarScope,
  type CalendarSourceKind,
  type CatalogItemDTO,
  type CatalogStatus,
  type CoinTransactionDTO,
  type IgdbSearchResultDTO,
  type LotBetDTO,
  type RequestStatus,
  type SiteAppearanceSettingsDTO,
  type SiteCatalogTitleDTO,
  type SpinResultDTO,
  type SpinSectorSnapshot,
  type TitleCategory,
  type TitleDTO,
  type TitleLotStatus,
  type TitleRequestDTO,
  type TitleSeasonDTO,
  type TmdbSearchResultDTO,
  type TransactionReason,
  type UserDTO,
  type UserRole,
  type WatchedEntryDTO,
  type WatchedUserSummaryDTO,
  type WatchStatus,
  type WinnerDTO,
} from '../types';
import {
  ADMIN_USERNAME_EMAIL,
  BOOTSTRAPPED_ADMIN_EMAIL,
  DAILY_COINS_AMOUNT,
  OperationType,
  auth,
  db,
  handleFirestoreError,
  usernameToAuthEmail,
} from './firebase';
import { ensureInitialClubMigration } from './initialMigration';

export class ApiError extends Error {
  public readonly status: number;
  public readonly detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

export interface SetupStatusResponse {
  needs_admin_setup: boolean;
  tmdb_configured: boolean;
  igdb_configured?: boolean;
  daily_coins_amount: number;
}

const BASE_LOT_WEIGHT = 10;
const VALID_CATEGORIES = new Set<TitleCategory>(['movie', 'series', 'cartoon', 'anime', 'game', 'other']);
const VALID_WATCH_STATUSES = new Set<WatchStatus>(['watched', 'watching', 'plan_to_watch']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

interface WithDocId<T> {
  docId: string;
  data: T;
}

interface MemberDoc {
  id: number;
  ownerUid: string;
  username: string;
  role: UserRole;
  premium_active: boolean;
  coins_balance: number;
  is_active: boolean;
  last_daily_bonus_date: string;
  visibility: 'club';
  created_at: string;
}

interface TitleDoc {
  id: number;
  ownerUid: string;
  tmdb_id: number | null;
  igdb_id?: number | null;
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
  genres: string[];
  platforms?: string[];
  seasons: TitleSeasonDTO[];
  visibility: 'club';
  created_at: string;
  updated_at: string;
}

interface TitleRequestDoc {
  id: number;
  title_id: number;
  titleDocId: string;
  proposed_by_user_id: number;
  proposed_by_username: string;
  ownerUid: string;
  status: RequestStatus;
  visibility: 'club';
  created_at: string;
}

interface CatalogItemDoc {
  id: number;
  title_id: number;
  titleDocId: string;
  category: TitleCategory;
  coins_total: number;
  status: CatalogStatus;
  added_by_user_id: number;
  added_by_username: string;
  ownerUid: string;
  visibility: 'club';
  created_at: string;
}

interface AuctionDoc {
  id: number;
  name: string;
  categories: TitleCategory[];
  status: AuctionStatus;
  created_by_admin_id: number;
  ownerUid: string;
  visibility: 'club';
  created_at: string;
  completed_at: string | null;
}

interface AuctionLotDoc {
  id: number;
  auction_id: number;
  catalog_item_id: number;
  catalogItemDocId: string;
  coins_total: number;
  admin_bonus_weight: number;
  is_active: boolean;
  ownerUid: string;
  visibility: 'club';
  created_at: string;
}

interface LotBetDoc {
  id: number;
  auction_id: number | null;
  catalog_item_id: number;
  catalogItemDocId: string;
  lot_id: number | null;
  user_id: number;
  username: string;
  ownerUid: string;
  amount: number;
  title_name: string | null;
  visibility: 'club';
  created_at: string;
}

interface CoinTransactionDoc {
  id: number;
  user_id: number;
  username: string;
  ownerUid: string;
  amount: number;
  reason: TransactionReason;
  related_lot_id: number | null;
  related_catalog_item_id: number | null;
  related_title_name: string | null;
  granted_date: string | null;
  created_at: string;
}

interface SpinDoc {
  id: number;
  auction_id: number;
  auctionDocId: string;
  auction_name: string;
  created_by_admin_id: number;
  created_by_admin_username?: string | null;
  ownerUid: string;
  status: 'completed';
  total_weight: number;
  seed_hash: string;
  seed: string;
  winner_lot_id: number;
  roll_value: number;
  target_angle: number;
  sectors: SpinSectorSnapshot[];
  winner: SpinSectorSnapshot;
  visibility: 'club';
  created_at: string;
  completed_at: string;
}

interface WatchedEntryDoc {
  id: number;
  title_id: number;
  titleDocId: string;
  category: TitleCategory;
  watch_status: WatchStatus;
  watched_season: number;
  watched_episode: number;
  watched_date: string;
  rating: number | null;
  notes: string | null;
  added_by_user_id: number;
  added_by_username: string;
  ownerUid: string;
  visibility: 'club';
  created_at: string;
}

interface CalendarEventDoc {
  id: number;
  calendar_scope?: CalendarScope;
  source_kind?: CalendarSourceKind | null;
  event_date: string;
  event_time: string | null;
  title: string;
  title_id: number | null;
  titleDocId: string | null;
  description: string | null;
  created_by_user_id: number;
  created_by_username: string;
  ownerUid: string;
  visibility: 'club';
  created_at: string;
}

interface TmdbDetailResponse {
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
  seasons: TitleSeasonDTO[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function nowSqlTimestamp(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

function todayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function randomSuffix(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function allocateId(
  prefix: string,
  existingIds: Iterable<number>,
  minStart = 1
): { id: number; docId: string } {
  let maxId = minStart - 1;
  for (const id of existingIds) {
    if (Number.isInteger(id) && id > maxId) {
      maxId = id;
    }
  }
  const id = maxId + 1;
  return { id, docId: `${prefix}_${id}_${randomSuffix()}` };
}

function computeLotEffectiveWeight(coinsTotal: number, adminBonusWeight = 0): number {
  const total = coinsTotal + adminBonusWeight;
  return Math.max(BASE_LOT_WEIGHT, total);
}

function assertValidCategory(value: unknown): TitleCategory {
  if (typeof value !== 'string' || !VALID_CATEGORIES.has(value as TitleCategory)) {
    throw new ApiError(400, 'Неверная категория. Допустимы: movie, series, cartoon, anime, other.');
  }
  return value as TitleCategory;
}

function assertValidWatchStatus(value: unknown): WatchStatus {
  if (typeof value !== 'string' || !VALID_WATCH_STATUSES.has(value as WatchStatus)) {
    throw new ApiError(400, 'Неверный статус просмотра.');
  }
  return value as WatchStatus;
}

function assertValidDateString(value: unknown, label: string): string {
  const str = typeof value === 'string' ? value.trim() : '';
  if (!DATE_RE.test(str)) {
    throw new ApiError(400, `${label} должна быть в формате ГГГГ-ММ-ДД.`);
  }
  const parsed = new Date(`${str}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== str) {
    throw new ApiError(400, `Указана некорректная календарная дата (${label}).`);
  }
  return str;
}

const MONTH_RE = /^\d{4}-\d{2}$/;

function assertValidWatchedDate(value: unknown, label: string): string {
  const str = typeof value === 'string' ? value.trim() : '';
  if (MONTH_RE.test(str)) {
    const [yearStr, monthStr] = str.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    if (!Number.isInteger(year) || year < 1900 || year > 2100 || month < 1 || month > 12) {
      throw new ApiError(400, `Указан некорректный месяц (${label}).`);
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
    throw new ApiError(400, 'Время должно быть в формате ЧЧ:ММ (например, 20:00).');
  }
  return str;
}

function parseOptionalRating(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1 || num > 10) {
    throw new ApiError(400, 'Оценка должна быть целым числом от 1 до 10.');
  }
  return num;
}

function parseEpisodeProgress(
  seasonInput: unknown,
  episodeInput: unknown
): { watchedSeason: number; watchedEpisode: number } {
  const rawSeason =
    seasonInput === undefined || seasonInput === null || seasonInput === '' ? 0 : Number(seasonInput);
  const rawEpisode =
    episodeInput === undefined || episodeInput === null || episodeInput === '' ? 0 : Number(episodeInput);

  if (!Number.isInteger(rawSeason) || rawSeason < 0 || rawSeason > 200) {
    throw new ApiError(400, 'Номер сезона должен быть целым числом от 0 до 200.');
  }
  if (!Number.isInteger(rawEpisode) || rawEpisode < 0 || rawEpisode > 5000) {
    throw new ApiError(400, 'Номер эпизода должен быть целым числом от 0 до 5000.');
  }
  if (rawSeason === 0 || rawEpisode === 0) {
    return { watchedSeason: 0, watchedEpisode: 0 };
  }
  return { watchedSeason: rawSeason, watchedEpisode: rawEpisode };
}

function parseOptionalManualSeasons(value: unknown): TitleSeasonDTO[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) {
    throw new ApiError(400, 'Поле сезонов должно быть массивом.');
  }
  if (value.length === 0) return undefined;
  if (value.length > 50) {
    throw new ApiError(400, 'Можно указать не более 50 сезонов.');
  }
  const seen = new Set<number>();
  const result: TitleSeasonDTO[] = [];
  for (const item of value) {
    const obj = item as { season_number?: unknown; episode_count?: unknown; name?: unknown };
    const seasonNum = Number(obj?.season_number);
    const epCount = Number(obj?.episode_count);
    if (!Number.isInteger(seasonNum) || seasonNum < 1 || seasonNum > 200) {
      throw new ApiError(400, 'Номер сезона должен быть целым числом от 1 до 200.');
    }
    if (!Number.isInteger(epCount) || epCount < 1 || epCount > 1000) {
      throw new ApiError(400, 'Количество эпизодов в сезоне должно быть от 1 до 1000.');
    }
    if (seen.has(seasonNum)) {
      throw new ApiError(400, 'Номера сезонов не должны повторяться.');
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

function sanitizeImageUrl(url: unknown): string | null {
  if (typeof url !== 'string' || !url.trim()) return null;
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new ApiError(400, 'URL изображения должен начинаться с http:// или https://.');
    }
    return parsed.toString().slice(0, 500);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(400, 'Некорректный формат URL постера.');
  }
}

function inferCategoryFromTitle(title: TitleDTO, explicitCategory?: unknown): TitleCategory {
  if (explicitCategory !== undefined && explicitCategory !== null && explicitCategory !== '') {
    return assertValidCategory(explicitCategory);
  }
  if (isGameEntry(null, title)) return 'game';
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

function mapTitleDoc(docData: TitleDoc): TitleDTO {
  return {
    id: docData.id,
    tmdb_id: docData.tmdb_id ?? null,
    igdb_id: docData.igdb_id ?? null,
    media_type: docData.media_type,
    name: docData.name,
    original_name: docData.original_name ?? null,
    overview: docData.overview ?? null,
    why_watch: docData.why_watch ?? null,
    poster_url: docData.poster_url ?? null,
    backdrop_url: docData.backdrop_url ?? null,
    release_date: docData.release_date ?? null,
    tmdb_rating: docData.tmdb_rating ?? null,
    imdb_id: docData.imdb_id ?? null,
    igdb_url: docData.igdb_url ?? null,
    steam_url: docData.steam_url ?? null,
    genres: Array.isArray(docData.genres) ? docData.genres : [],
    platforms: Array.isArray(docData.platforms) ? docData.platforms : [],
    seasons: Array.isArray(docData.seasons) ? docData.seasons : [],
    created_at: docData.created_at,
    updated_at: docData.updated_at,
  };
}

function mapMemberToUserDTO(m: MemberDoc, termsAccepted = true): UserDTO {
  return {
    id: m.id,
    username: m.username,
    role: m.role,
    premium_active: m.premium_active,
    coins_balance: m.coins_balance,
    is_active: m.is_active,
    created_at: m.created_at,
    daily_bonus_claimed_today: m.last_daily_bonus_date === todayUtcDate(),
    terms_accepted: termsAccepted,
  };
}

async function fetchClubCollection<T extends DocumentData>(
  colName: string,
  maxDocs = 500
): Promise<Array<WithDocId<T>>> {
  try {
    const q = query(
      collection(db, colName),
      where('visibility', '==', 'club'),
      limit(maxDocs)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ docId: d.id, data: d.data() as T }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colName);
  }
}

async function fetchAuctionLotsSubcollection(
  auctionDocId: string
): Promise<Array<WithDocId<AuctionLotDoc>>> {
  const path = `auctions/${auctionDocId}/lots`;
  try {
    const q = query(
      collection(db, 'auctions', auctionDocId, 'lots'),
      where('visibility', '==', 'club'),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ docId: d.id, data: d.data() as AuctionLotDoc }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function proxyServerJson<T>(path: string): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    method: 'GET',
    headers: { 'X-Requested-With': 'WatchlistWheel' },
  });
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const detail =
      data && typeof data === 'object' && 'detail' in data && typeof (data as { detail: unknown }).detail === 'string'
        ? (data as { detail: string }).detail
        : `Ошибка запроса (HTTP ${response.status})`;
    throw new ApiError(response.status, detail);
  }
  return data as T;
}

// ── Current Authenticated Member Context ──────────────────────────────────────

function requireFirebaseUser(): FirebaseUser {
  const u = auth.currentUser;
  if (!u) {
    throw new ApiError(401, 'Требуется авторизация. Войдите в аккаунт.');
  }
  return u;
}

function assertPremiumOrAdmin(member: MemberDoc): void {
  if (member.role === 'admin') return;
  if (member.role === 'premium' && member.premium_active) return;
  throw new ApiError(
    403,
    'Недостаточно прав. Управлять аукционом и запускать колесо могут только премиум-пользователи и администратор.'
  );
}

function assertAdmin(member: MemberDoc): void {
  if (member.role !== 'admin') {
    throw new ApiError(403, 'Недостаточно прав. Действие доступно только администратору.');
  }
}

function deriveUsernameFromFirebaseUser(
  fbUser: FirebaseUser,
  existingUsernames: Set<string>
): string {
  const rawBase =
    fbUser.displayName?.trim() ||
    fbUser.email?.split('@')[0]?.trim() ||
    `member_${fbUser.uid.slice(0, 6)}`;
  const cleaned = rawBase.replace(/\s+/g, ' ').slice(0, 48).trim() || 'Участник';
  if (!existingUsernames.has(cleaned.toLowerCase())) {
    return cleaned;
  }
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `${cleaned} ${i}`.slice(0, 64);
    if (!existingUsernames.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return `${cleaned.slice(0, 48)}_${fbUser.uid.slice(0, 6)}`;
}

async function getCurrentMemberRecord(): Promise<WithDocId<MemberDoc>> {
  const fbUser = requireFirebaseUser();
  const privRef = doc(db, 'user_private', fbUser.uid);
  let privSnap;
  try {
    privSnap = await getDoc(privRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `user_private/${fbUser.uid}`);
  }
  if (!privSnap.exists()) {
    await ensureCurrentMemberProfile(fbUser);
    try {
      privSnap = await getDoc(privRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `user_private/${fbUser.uid}`);
    }
  }
  if (!privSnap.exists()) {
    throw new ApiError(401, 'Профиль участника не найден. Войдите снова.');
  }
  const memberId = String(privSnap.data().memberId ?? '');
  const memberRef = doc(db, 'club_members', memberId);
  let memberSnap;
  try {
    memberSnap = await getDoc(memberRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `club_members/${memberId}`);
  }
  if (!memberSnap.exists()) {
    throw new ApiError(401, 'Профиль участника не найден. Войдите снова.');
  }
  return { docId: memberSnap.id, data: memberSnap.data() as MemberDoc };
}

interface PendingRegistrationIntent {
  username: string;
  role: 'user' | 'premium';
}

const pendingRegistrationByEmail = new Map<string, PendingRegistrationIntent>();
const inFlightProfileByUid = new Map<string, Promise<UserDTO>>();

function mapFirebaseAuthError(err: unknown, context: 'login' | 'register', username?: string): ApiError {
  if (err instanceof ApiError) return err;
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';

  if (code === 'auth/operation-not-allowed') {
    return new ApiError(
      503,
      'Вход по логину и паролю ещё не включён в Firebase Console (Authentication → Sign-in method → Email/Password).'
    );
  }
  if (code === 'auth/email-already-in-use') {
    return new ApiError(409, 'Пользователь с таким логином уже существует.');
  }
  if (code === 'auth/weak-password') {
    return new ApiError(400, 'Пароль должен содержать минимум 6 символов.');
  }
  if (code === 'auth/too-many-requests') {
    return new ApiError(429, 'Слишком много попыток входа. Подождите немного и попробуйте снова.');
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/user-not-found' ||
    code === 'auth/wrong-password' ||
    code === 'auth/invalid-email'
  ) {
    if (context === 'login' && username && username.trim().toLowerCase() === 'admin') {
      return new ApiError(
        401,
        'Неверный логин или пароль. Если вы впервые входите после подключения облачной базы, перейдите в «Регистрация» и введите логин admin с вашим паролем — все данные перенесутся автоматически.'
      );
    }
    return new ApiError(401, 'Неверный логин или пароль.');
  }
  return new ApiError(500, 'Не удалось выполнить авторизацию. Попробуйте ещё раз.');
}

function validateUsernameAndPassword(usernameInput: string, passwordInput: string): {
  username: string;
  password: string;
} {
  const username = String(usernameInput ?? '').trim();
  const password = String(passwordInput ?? '');
  if (username.length < 3 || username.length > 32) {
    throw new ApiError(400, 'Логин должен содержать от 3 до 32 символов.');
  }
  if (password.length < 6 || password.length > 128) {
    throw new ApiError(400, 'Пароль должен содержать от 6 до 128 символов.');
  }
  return { username, password };
}

/**
 * Ensures the signed-in user has a Firestore member profile, runs the
 * one-time Dec 6 snapshot migration for the bootstrapped admin account, and
 * idempotently grants the daily +10 coin bonus once per UTC day.
 */
export async function ensureCurrentMemberProfile(
  fbUser: FirebaseUser,
  options?: { preferredUsername?: string; preferredRole?: 'user' | 'premium'; isNewRegistration?: boolean }
): Promise<UserDTO> {
  const existingPromise = inFlightProfileByUid.get(fbUser.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async (): Promise<UserDTO> => {
    const email = (fbUser.email ?? '').trim().toLowerCase();
    const pendingIntent = pendingRegistrationByEmail.get(email);
    const preferredUsername = options?.preferredUsername ?? pendingIntent?.username;
    const preferredRole: 'user' | 'premium' = options?.preferredRole ?? pendingIntent?.role ?? 'user';
    const isNewRegistration = Boolean(options?.isNewRegistration || pendingIntent);

    const isOwnerAdmin =
      email === ADMIN_USERNAME_EMAIL ||
      (email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() && fbUser.emailVerified);

    if (isOwnerAdmin) {
      await ensureInitialClubMigration(fbUser.uid, fbUser.email ?? ADMIN_USERNAME_EMAIL);
    }

    const privRef = doc(db, 'user_private', fbUser.uid);
    let privSnap;
    try {
      privSnap = await getDoc(privRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `user_private/${fbUser.uid}`);
    }

    const today = todayUtcDate();
    const nowStr = nowSqlTimestamp();

    if (!privSnap.exists()) {
      // Link bootstrapped admin to migrated member_1 if it already exists
      if (isOwnerAdmin) {
        const m1Ref = doc(db, 'club_members', 'member_1');
        let m1Snap;
        try {
          m1Snap = await getDoc(m1Ref);
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, 'club_members/member_1');
        }
        if (m1Snap.exists()) {
          const batch = writeBatch(db);
          batch.set(privRef, {
            uid: fbUser.uid,
            email: fbUser.email ?? ADMIN_USERNAME_EMAIL,
            memberId: 'member_1',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.update(m1Ref, {
            ownerUid: fbUser.uid,
            updatedAt: serverTimestamp(),
          });
          try {
            await batch.commit();
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, 'club_members/member_1');
          }
          pendingRegistrationByEmail.delete(email);
          return await claimDailyBonusIfNeeded('member_1', {
            ...(m1Snap.data() as MemberDoc),
            ownerUid: fbUser.uid,
          });
        }
      }

      // Create or claim a member profile
      const existingMembers = await fetchClubCollection<MemberDoc>('club_members', 300);

      // If this Firebase Auth email matches an unclaimed migrated legacy_* member (e.g., testloh, aman),
      // claim and link that member profile while preserving their migrated balance, role, and lists.
      const matchedLegacy = existingMembers.find(
        (m) =>
          /^legacy_\d+$/.test(m.data.ownerUid) &&
          m.data.role !== 'admin' &&
          usernameToAuthEmail(m.data.username).toLowerCase() === email
      );

      if (matchedLegacy) {
        const legacyTermsAccepted = !isNewRegistration;
        const batch = writeBatch(db);
        batch.update(doc(db, 'club_members', matchedLegacy.docId), {
          ownerUid: fbUser.uid,
          updatedAt: serverTimestamp(),
        });
        batch.set(privRef, {
          uid: fbUser.uid,
          email: fbUser.email ?? email,
          memberId: matchedLegacy.docId,
          terms_accepted: legacyTermsAccepted,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `club_members/${matchedLegacy.docId}`);
        }
        pendingRegistrationByEmail.delete(email);
        return await claimDailyBonusIfNeeded(
          matchedLegacy.docId,
          {
            ...matchedLegacy.data,
            ownerUid: fbUser.uid,
          },
          legacyTermsAccepted
        );
      }

      const existingNames = new Set(existingMembers.map((m) => m.data.username.toLowerCase()));

      let username: string;
      if (preferredUsername) {
        const cleanPref = preferredUsername.trim().slice(0, 64);
        if (existingNames.has(cleanPref.toLowerCase())) {
          if (isNewRegistration) {
            try {
              await deleteUser(fbUser);
            } catch {
              try {
                await signOut(auth);
              } catch {
                // ignore sign-out failure
              }
            }
            pendingRegistrationByEmail.delete(email);
            throw new ApiError(409, 'Пользователь с таким логином уже существует.');
          }
          username = deriveUsernameFromFirebaseUser(fbUser, existingNames);
        } else {
          username = cleanPref;
        }
      } else {
        username = deriveUsernameFromFirebaseUser(fbUser, existingNames);
      }

      // Reserve IDs 1..9 for initial Dec 6 snapshot if migration hasn't run yet
      let minStart = 1;
      try {
        const sentinel = await getDoc(doc(db, 'club_meta', 'migration_v1'));
        if (!sentinel.exists()) {
          minStart = 10;
        }
      } catch {
        minStart = 10;
      }

      const { id: newMemberId, docId: newMemberDocId } = allocateId(
        'member',
        existingMembers.map((m) => m.data.id),
        minStart
      );
      const txId = Math.floor(Date.now() / 10) * 100 + Math.floor(Math.random() * 100);
      const txDocId = `tx_${txId}_${randomSuffix()}`;

      const newMemberData: MemberDoc = {
        id: newMemberId,
        ownerUid: fbUser.uid,
        username,
        role: preferredRole,
        premium_active: preferredRole === 'premium',
        coins_balance: DAILY_COINS_AMOUNT,
        is_active: true,
        last_daily_bonus_date: today,
        visibility: 'club',
        created_at: nowStr,
      };

      const initialTermsAccepted = !isNewRegistration || isOwnerAdmin;
      const batch = writeBatch(db);
      batch.set(doc(db, 'club_members', newMemberDocId), {
        ...newMemberData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(privRef, {
        uid: fbUser.uid,
        email: fbUser.email ?? `${fbUser.uid}@club.watchlistwheel.local`,
        memberId: newMemberDocId,
        terms_accepted: initialTermsAccepted,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'coin_transactions', txDocId), {
        id: txId,
        user_id: newMemberId,
        username,
        ownerUid: fbUser.uid,
        amount: DAILY_COINS_AMOUNT,
        reason: 'daily_bonus',
        related_lot_id: null,
        related_catalog_item_id: null,
        related_title_name: null,
        granted_date: today,
        created_at: nowStr,
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `club_members/${newMemberDocId}`);
      }

      pendingRegistrationByEmail.delete(email);
      return mapMemberToUserDTO(newMemberData, initialTermsAccepted);
    }

    pendingRegistrationByEmail.delete(email);
    const privData = privSnap.data();
    const termsAccepted = privData.terms_accepted !== false;
    const memberDocId = String(privData.memberId ?? '');
    const memberRef = doc(db, 'club_members', memberDocId);
    let memberSnap;
    try {
      memberSnap = await getDoc(memberRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `club_members/${memberDocId}`);
    }
    if (!memberSnap.exists()) {
      throw new ApiError(401, 'Профиль участника не найден.');
    }

    return await claimDailyBonusIfNeeded(
      memberDocId,
      memberSnap.data() as MemberDoc,
      termsAccepted
    );
  })();

  inFlightProfileByUid.set(fbUser.uid, run);
  try {
    return await run;
  } finally {
    inFlightProfileByUid.delete(fbUser.uid);
  }
}

async function claimDailyBonusIfNeeded(
  memberDocId: string,
  member: MemberDoc,
  termsAccepted = true
): Promise<UserDTO> {
  const today = todayUtcDate();
  if (member.last_daily_bonus_date === today) {
    return mapMemberToUserDTO(member, termsAccepted);
  }

  const fbUser = requireFirebaseUser();
  const nextBalance = member.coins_balance + DAILY_COINS_AMOUNT;
  const nowStr = nowSqlTimestamp();
  const txId = Math.floor(Date.now() / 10) * 100 + Math.floor(Math.random() * 100);
  const txDocId = `tx_${txId}_${randomSuffix()}`;

  const batch = writeBatch(db);
  batch.update(doc(db, 'club_members', memberDocId), {
    coins_balance: nextBalance,
    last_daily_bonus_date: today,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'coin_transactions', txDocId), {
    id: txId,
    user_id: member.id,
    username: member.username,
    ownerUid: fbUser.uid,
    amount: DAILY_COINS_AMOUNT,
    reason: 'daily_bonus',
    related_lot_id: null,
    related_catalog_item_id: null,
    related_title_name: null,
    granted_date: today,
    created_at: nowStr,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch {
    // Do not block sign-in if client UTC clock briefly differs from server UTC midnight
    return mapMemberToUserDTO(member, termsAccepted);
  }

  return mapMemberToUserDTO(
    {
      ...member,
      coins_balance: nextBalance,
      last_daily_bonus_date: today,
    },
    termsAccepted
  );
}

// ── Shared Snapshot Loader for Hydration ──────────────────────────────────────

async function loadCoreClubState() {
  const [members, titles, catalogItems, auctions, spins] = await Promise.all([
    fetchClubCollection<MemberDoc>('club_members', 300),
    fetchClubCollection<TitleDoc>('titles', 500),
    fetchClubCollection<CatalogItemDoc>('catalog_items', 500),
    fetchClubCollection<AuctionDoc>('auctions', 200),
    fetchClubCollection<SpinDoc>('spins', 200),
  ]);

  const titleById = new Map<number, WithDocId<TitleDoc>>();
  for (const t of titles) titleById.set(t.data.id, t);

  const memberById = new Map<number, WithDocId<MemberDoc>>();
  for (const m of members) memberById.set(m.data.id, m);

  const catalogById = new Map<number, WithDocId<CatalogItemDoc>>();
  const activeCatalogByTitleId = new Map<number, WithDocId<CatalogItemDoc>>();
  for (const c of catalogItems) {
    catalogById.set(c.data.id, c);
    if (c.data.status === 'active') {
      const prev = activeCatalogByTitleId.get(c.data.title_id);
      if (!prev || c.data.id > prev.data.id) {
        activeCatalogByTitleId.set(c.data.title_id, c);
      }
    }
  }

  const wonCatalogItemIds = new Set<number>();
  const wonTitleIds = new Set<number>();
  const winCountByTitleId = new Map<number, number>();
  for (const s of spins) {
    if (s.data.winner?.catalog_item_id) {
      wonCatalogItemIds.add(s.data.winner.catalog_item_id);
    }
    if (s.data.winner?.title_id) {
      wonTitleIds.add(s.data.winner.title_id);
      winCountByTitleId.set(
        s.data.winner.title_id,
        (winCountByTitleId.get(s.data.winner.title_id) ?? 0) + 1
      );
    }
  }

  return {
    members,
    titles,
    catalogItems,
    auctions,
    spins,
    titleById,
    memberById,
    catalogById,
    activeCatalogByTitleId,
    wonCatalogItemIds,
    wonTitleIds,
    winCountByTitleId,
  };
}

// ── Title Resolution (TMDB & Manual) ──────────────────────────────────────────

async function resolveTitleForWrite(
  existingTitles: Array<WithDocId<TitleDoc>>,
  actorUid: string,
  payload: {
    title_id?: number;
    tmdb_id?: number;
    igdb_id?: number;
    media_type?: string;
    name?: string;
    original_name?: string | null;
    overview?: string | null;
    why_watch?: string | null;
    release_date?: string | null;
    poster_url?: string | null;
    genres?: string[];
    platforms?: string[];
    seasons?: TitleSeasonDTO[];
  }
): Promise<{
  title: WithDocId<TitleDoc>;
  isNewTitle: boolean;
  newTitlePayload?: Record<string, unknown>;
  titleUpdate?: { docId: string; patch: Record<string, unknown> };
}> {
  const nowStr = nowSqlTimestamp();
  const cleanWhyWatch =
    typeof payload.why_watch === 'string' && payload.why_watch.trim()
      ? payload.why_watch.trim().slice(0, 1000)
      : null;

  if (payload.title_id !== undefined && payload.title_id !== null) {
    const parsedId = Number(payload.title_id);
    if (!Number.isInteger(parsedId) || parsedId <= 0) {
      throw new ApiError(400, 'Некорректный идентификатор тайтла.');
    }
    const found = existingTitles.find((t) => t.data.id === parsedId);
    if (!found) {
      throw new ApiError(404, 'Тайтл не найден в каталоге сайта.');
    }
    const titleUpdate =
      cleanWhyWatch !== null
        ? {
            docId: found.docId,
            patch: { why_watch: cleanWhyWatch, updated_at: nowStr, updatedAt: serverTimestamp() },
          }
        : undefined;
    return {
      title: titleUpdate
        ? { docId: found.docId, data: { ...found.data, why_watch: cleanWhyWatch, updated_at: nowStr } }
        : found,
      isNewTitle: false,
      titleUpdate,
    };
  }

  if (typeof payload.igdb_id === 'number' && Number.isInteger(payload.igdb_id) && payload.igdb_id > 0) {
    const existing = existingTitles.find((t) => t.data.igdb_id === payload.igdb_id);
    if (existing) {
      const titleUpdate =
        cleanWhyWatch !== null
          ? {
              docId: existing.docId,
              patch: { why_watch: cleanWhyWatch, updated_at: nowStr, updatedAt: serverTimestamp() },
            }
          : undefined;
      return {
        title: titleUpdate
          ? { docId: existing.docId, data: { ...existing.data, why_watch: cleanWhyWatch, updated_at: nowStr } }
          : existing,
        isNewTitle: false,
        titleUpdate,
      };
    }

    const details = await proxyServerJson<IgdbSearchResultDTO>(
      `/metadata/igdb/${payload.igdb_id}`
    );

    const { id, docId } = allocateId(
      'title',
      existingTitles.map((t) => t.data.id)
    );
    const data: TitleDoc = {
      id,
      ownerUid: actorUid,
      tmdb_id: null,
      igdb_id: details.igdb_id,
      media_type: 'game',
      name: details.name.slice(0, 200),
      original_name: details.original_name ? details.original_name.slice(0, 200) : null,
      overview: details.overview ? details.overview.slice(0, 3000) : null,
      why_watch: cleanWhyWatch,
      poster_url: details.poster_url ? details.poster_url.slice(0, 500) : null,
      backdrop_url: details.backdrop_url ? details.backdrop_url.slice(0, 500) : null,
      release_date: details.release_date ? details.release_date.slice(0, 20) : null,
      tmdb_rating: details.igdb_rating ?? null,
      imdb_id: null,
      igdb_url: details.igdb_url ? details.igdb_url.slice(0, 500) : null,
      steam_url: details.steam_url ? details.steam_url.slice(0, 500) : null,
      genres: Array.isArray(details.genres) ? details.genres.slice(0, 20) : [],
      platforms: Array.isArray(details.platforms) ? details.platforms.slice(0, 20) : [],
      seasons: [],
      visibility: 'club',
      created_at: nowStr,
      updated_at: nowStr,
    };
    return {
      title: { docId, data },
      isNewTitle: true,
      newTitlePayload: { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    };
  }

  if (typeof payload.tmdb_id === 'number' && Number.isInteger(payload.tmdb_id) && payload.tmdb_id > 0) {
    const existing = existingTitles.find((t) => t.data.tmdb_id === payload.tmdb_id);
    if (existing) {
      const titleUpdate =
        cleanWhyWatch !== null
          ? {
              docId: existing.docId,
              patch: { why_watch: cleanWhyWatch, updated_at: nowStr, updatedAt: serverTimestamp() },
            }
          : undefined;
      return {
        title: titleUpdate
          ? { docId: existing.docId, data: { ...existing.data, why_watch: cleanWhyWatch, updated_at: nowStr } }
          : existing,
        isNewTitle: false,
        titleUpdate,
      };
    }

    const mediaType: 'movie' | 'tv' = payload.media_type === 'tv' ? 'tv' : 'movie';
    const details = await proxyServerJson<TmdbDetailResponse>(
      `/metadata/tmdb/${mediaType}/${payload.tmdb_id}`
    );

    const { id, docId } = allocateId(
      'title',
      existingTitles.map((t) => t.data.id)
    );
    const data: TitleDoc = {
      id,
      ownerUid: actorUid,
      tmdb_id: details.tmdb_id,
      media_type: details.media_type,
      name: details.name.slice(0, 200),
      original_name: details.original_name ? details.original_name.slice(0, 200) : null,
      overview: details.overview ? details.overview.slice(0, 3000) : null,
      why_watch: cleanWhyWatch,
      poster_url: details.poster_url ? details.poster_url.slice(0, 500) : null,
      backdrop_url: details.backdrop_url ? details.backdrop_url.slice(0, 500) : null,
      release_date: details.release_date ? details.release_date.slice(0, 20) : null,
      tmdb_rating: details.tmdb_rating ?? null,
      imdb_id: details.imdb_id ? details.imdb_id.slice(0, 32) : null,
      genres: Array.isArray(details.genres) ? details.genres.slice(0, 20) : [],
      seasons: Array.isArray(details.seasons) ? details.seasons.slice(0, 60) : [],
      visibility: 'club',
      created_at: nowStr,
      updated_at: nowStr,
    };
    return {
      title: { docId, data },
      isNewTitle: true,
      newTitlePayload: { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    };
  }

  // Manual title entry — deduplicate case-insensitively within the same media domain (games vs video)
  const cleanName = typeof payload.name === 'string' ? payload.name.trim() : '';
  if (cleanName.length < 1 || cleanName.length > 200) {
    throw new ApiError(400, 'Выберите тайтл из списка или введите название (от 1 до 200 символов).');
  }
  const cleanMediaType =
    typeof payload.media_type === 'string' && payload.media_type.trim()
      ? payload.media_type.trim().slice(0, 32)
      : 'movie';
  const targetIsGame = cleanMediaType === 'game';
  const normalizedName = cleanName.toLowerCase();
  const domainTitles = existingTitles.filter((t) => {
    const titleIsGame = t.data.media_type === 'game' || (typeof t.data.igdb_id === 'number' && t.data.igdb_id > 0);
    return titleIsGame === targetIsGame;
  });
  const sortedForMatch = [...domainTitles].sort((a, b) => {
    const aExt = a.data.tmdb_id !== null || (a.data.igdb_id ?? null) !== null ? 0 : 1;
    const bExt = b.data.tmdb_id !== null || (b.data.igdb_id ?? null) !== null ? 0 : 1;
    if (aExt !== bExt) return aExt - bExt;
    return a.data.id - b.data.id;
  });
  const existingByName = sortedForMatch.find(
    (t) =>
      t.data.name.trim().toLowerCase() === normalizedName ||
      (t.data.original_name !== null && t.data.original_name.trim().toLowerCase() === normalizedName)
  );

  if (existingByName) {
    let titleUpdate: { docId: string; patch: Record<string, unknown> } | undefined;
    let nextData = existingByName.data;

    if (
      existingByName.data.tmdb_id === null &&
      !targetIsGame &&
      payload.seasons &&
      payload.seasons.length > 0 &&
      (!existingByName.data.seasons || existingByName.data.seasons.length === 0)
    ) {
      titleUpdate = {
        docId: existingByName.docId,
        patch: { seasons: payload.seasons, updated_at: nowStr, updatedAt: serverTimestamp() },
      };
      nextData = { ...nextData, seasons: payload.seasons, updated_at: nowStr };
    } else if (cleanWhyWatch !== null) {
      titleUpdate = {
        docId: existingByName.docId,
        patch: { why_watch: cleanWhyWatch, updated_at: nowStr, updatedAt: serverTimestamp() },
      };
      nextData = { ...nextData, why_watch: cleanWhyWatch, updated_at: nowStr };
    }

    return {
      title: { docId: existingByName.docId, data: nextData },
      isNewTitle: false,
      titleUpdate,
    };
  }

  const posterUrl = sanitizeImageUrl(payload.poster_url);
  const genres = Array.isArray(payload.genres)
    ? payload.genres.map((g) => String(g).trim().slice(0, 80)).filter(Boolean).slice(0, 20)
    : [];
  const platforms = Array.isArray(payload.platforms)
    ? payload.platforms.map((p) => String(p).trim().slice(0, 80)).filter(Boolean).slice(0, 20)
    : [];
  const { id, docId } = allocateId(
    'title',
    existingTitles.map((t) => t.data.id)
  );

  const data: TitleDoc = {
    id,
    ownerUid: actorUid,
    tmdb_id: null,
    ...(targetIsGame ? { igdb_id: null, igdb_url: null, steam_url: null, platforms } : {}),
    media_type: cleanMediaType,
    name: cleanName,
    original_name: payload.original_name ? String(payload.original_name).trim().slice(0, 200) : null,
    overview: payload.overview ? String(payload.overview).trim().slice(0, 3000) : null,
    why_watch: cleanWhyWatch,
    poster_url: posterUrl,
    backdrop_url: null,
    release_date: payload.release_date ? String(payload.release_date).trim().slice(0, 20) : null,
    tmdb_rating: null,
    imdb_id: null,
    genres,
    seasons: !targetIsGame && payload.seasons ? payload.seasons.slice(0, 60) : [],
    visibility: 'club',
    created_at: nowStr,
    updated_at: nowStr,
  };

  return {
    title: { docId, data },
    isNewTitle: true,
    newTitlePayload: { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
  };
}

// ── Auction Hydration Helpers ─────────────────────────────────────────────────

function mapSpinDocToDTO(
  spin: SpinDoc,
  memberById: Map<number, WithDocId<MemberDoc>>
): SpinResultDTO {
  const adminUsername =
    spin.created_by_admin_username ||
    memberById.get(spin.created_by_admin_id)?.data.username ||
    'admin';
  return {
    id: spin.id,
    auction_id: spin.auction_id,
    auction_name: spin.auction_name,
    created_by_admin_id: spin.created_by_admin_id,
    created_by_admin_username: adminUsername,
    status: spin.status,
    total_weight: spin.total_weight,
    seed_hash: spin.seed_hash,
    seed: spin.seed,
    winner_lot_id: spin.winner_lot_id,
    winner_title_name: spin.winner.title_name,
    winner_poster_url: spin.winner.poster_url,
    winner_category: spin.winner.category,
    result_payload: {
      sectors: spin.sectors,
      roll_value: spin.roll_value,
      target_angle: spin.target_angle,
      winner: spin.winner,
    },
    created_at: spin.created_at,
    completed_at: spin.completed_at,
  };
}

function computeMandatoryAnalysis(
  catalogItems: Array<WithDocId<CatalogItemDoc>>,
  wonCatalogItemIds: Set<number>,
  categories: TitleCategory[],
  includedCatalogItemIds: Set<number>
) {
  const candidates = catalogItems.filter(
    (ci) =>
      ci.data.status === 'active' &&
      ci.data.coins_total > 0 &&
      !wonCatalogItemIds.has(ci.data.id) &&
      isCategoryAllowedInAuction(ci.data.category, categories)
  );

  if (candidates.length === 0) {
    return {
      minCoinsThreshold: null as number | null,
      mandatoryCatalogItemIds: [] as number[],
      missingMandatoryIds: [] as number[],
    };
  }

  const minCoins = Math.min(...candidates.map((c) => c.data.coins_total));
  const mandatoryCatalogItemIds = candidates.map((c) => c.data.id);
  const missingMandatoryIds = mandatoryCatalogItemIds.filter((id) => !includedCatalogItemIds.has(id));

  return {
    minCoinsThreshold: minCoins,
    mandatoryCatalogItemIds,
    missingMandatoryIds,
  };
}

function hydrateAuctionDoc(
  auction: WithDocId<AuctionDoc>,
  lotDocs: Array<WithDocId<AuctionLotDoc>>,
  state: Awaited<ReturnType<typeof loadCoreClubState>>,
  includeLots: boolean
): AuctionDTO {
  const activeLots = lotDocs
    .filter((l) => l.data.is_active)
    .sort((a, b) => a.data.id - b.data.id);

  const explicitCategories = Array.isArray(auction.data.categories) ? auction.data.categories : [];
  const derivedCategories: TitleCategory[] =
    explicitCategories.length > 0
      ? explicitCategories
      : auction.data.status === 'completed'
        ? Array.from(
            new Set(
              activeLots
                .map((l) => state.catalogById.get(l.data.catalog_item_id)?.data.category)
                .filter((c): c is TitleCategory => Boolean(c))
            )
          )
        : [...ALL_AUCTION_CATEGORIES];

  const includedCatalogIds = new Set(activeLots.map((l) => l.data.catalog_item_id));
  const mandatoryInfo = computeMandatoryAnalysis(
    state.catalogItems,
    state.wonCatalogItemIds,
    explicitCategories,
    includedCatalogIds
  );
  const mandatorySet = new Set(mandatoryInfo.mandatoryCatalogItemIds);

  const resolved = activeLots
    .map((lot) => {
      const cat = state.catalogById.get(lot.data.catalog_item_id);
      if (!cat) return null;
      const titleDoc = state.titleById.get(cat.data.title_id);
      if (!titleDoc) return null;
      const coins = auction.data.status === 'draft' ? cat.data.coins_total : lot.data.coins_total;
      const effectiveWeight = computeLotEffectiveWeight(coins, lot.data.admin_bonus_weight);
      return { lot, cat, titleDoc, coins, effectiveWeight };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const totalEffectiveWeight = resolved.reduce((acc, x) => acc + x.effectiveWeight, 0);

  const spinDoc = state.spins.find((s) => s.data.auction_id === auction.data.id);
  const lots: AuctionLotDTO[] | undefined = includeLots
    ? resolved.map(({ lot, cat, titleDoc, coins, effectiveWeight }) => ({
        id: lot.data.id,
        auction_id: lot.data.auction_id,
        catalog_item_id: lot.data.catalog_item_id,
        category: cat.data.category,
        coins_total: coins,
        admin_bonus_weight: lot.data.admin_bonus_weight,
        effective_weight: effectiveWeight,
        probability: totalEffectiveWeight > 0 ? effectiveWeight / totalEffectiveWeight : 0,
        is_active: lot.data.is_active,
        is_mandatory_min: mandatorySet.has(lot.data.catalog_item_id),
        created_at: lot.data.created_at,
        title: mapTitleDoc(titleDoc.data),
      }))
    : undefined;

  return {
    id: auction.data.id,
    name: auction.data.name,
    auction_type: 'classic',
    categories: derivedCategories,
    status: auction.data.status,
    created_by_admin_id: auction.data.created_by_admin_id,
    created_by_admin_username:
      state.memberById.get(auction.data.created_by_admin_id)?.data.username ?? 'admin',
    created_at: auction.data.created_at,
    completed_at: auction.data.completed_at ?? null,
    total_effective_weight: totalEffectiveWeight,
    lots_count: resolved.length,
    lots,
    mandatory_missing_catalog_item_ids: mandatoryInfo.missingMandatoryIds,
    min_coins_threshold: mandatoryInfo.minCoinsThreshold,
    spin: spinDoc ? mapSpinDocToDTO(spinDoc.data, state.memberById) : null,
  };
}

async function findActiveAuctionLocks(
  auctions: Array<WithDocId<AuctionDoc>>
): Promise<Map<number, { auctionId: number; auctionName: string }>> {
  const locked = new Map<number, { auctionId: number; auctionName: string }>();
  const activeAuctions = auctions.filter((a) => a.data.status === 'active');
  if (activeAuctions.length === 0) return locked;

  const lotsPerAuction = await Promise.all(
    activeAuctions.map(async (a) => ({
      auction: a,
      lots: await fetchAuctionLotsSubcollection(a.docId),
    }))
  );
  for (const { auction, lots } of lotsPerAuction) {
    for (const lot of lots) {
      if (lot.data.is_active) {
        locked.set(lot.data.catalog_item_id, {
          auctionId: auction.data.id,
          auctionName: auction.data.name,
        });
      }
    }
  }
  return locked;
}

// ── Public Firestore API Implementation ───────────────────────────────────────

export const firestoreApi = {
  async getSetupStatus(): Promise<SetupStatusResponse> {
    try {
      const health = await proxyServerJson<{
        tmdb_configured?: boolean;
        igdb_configured?: boolean;
        daily_coins_amount?: number;
      }>('/health');
      return {
        needs_admin_setup: false,
        tmdb_configured: Boolean(health.tmdb_configured),
        igdb_configured: Boolean(health.igdb_configured),
        daily_coins_amount: DAILY_COINS_AMOUNT,
      };
    } catch {
      return {
        needs_admin_setup: false,
        tmdb_configured: false,
        igdb_configured: false,
        daily_coins_amount: DAILY_COINS_AMOUNT,
      };
    }
  },

  async login(usernameInput: string, passwordInput: string): Promise<UserDTO> {
    const { username, password } = validateUsernameAndPassword(usernameInput, passwordInput);
    const email = usernameToAuthEmail(username);
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      return await ensureCurrentMemberProfile(cred.user, { preferredUsername: username });
    } catch (err) {
      throw mapFirebaseAuthError(err, 'login', username);
    }
  },

  async register(usernameInput: string, passwordInput: string): Promise<UserDTO> {
    const { username, password } = validateUsernameAndPassword(usernameInput, passwordInput);
    const email = usernameToAuthEmail(username);
    pendingRegistrationByEmail.set(email.toLowerCase(), { username, role: 'user' });
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      return await ensureCurrentMemberProfile(cred.user, {
        preferredUsername: username,
        preferredRole: 'user',
        isNewRegistration: true,
      });
    } catch (err) {
      pendingRegistrationByEmail.delete(email.toLowerCase());
      throw mapFirebaseAuthError(err, 'register', username);
    }
  },

  async registerPremium(usernameInput: string, passwordInput: string): Promise<UserDTO> {
    const { username, password } = validateUsernameAndPassword(usernameInput, passwordInput);
    const email = usernameToAuthEmail(username);
    pendingRegistrationByEmail.set(email.toLowerCase(), { username, role: 'premium' });
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      return await ensureCurrentMemberProfile(cred.user, {
        preferredUsername: username,
        preferredRole: 'premium',
        isNewRegistration: true,
      });
    } catch (err) {
      pendingRegistrationByEmail.delete(email.toLowerCase());
      throw mapFirebaseAuthError(err, 'register', username);
    }
  },

  async setupFirstAdmin(usernameInput: string, passwordInput: string): Promise<UserDTO> {
    const { username, password } = validateUsernameAndPassword(usernameInput, passwordInput);
    const targetUsername = username.toLowerCase() === 'admin' ? 'admin' : username;
    return firestoreApi.register(targetUsername, password);
  },

  async getMe(): Promise<UserDTO> {
    const fbUser = requireFirebaseUser();
    return ensureCurrentMemberProfile(fbUser);
  },

  async acceptTerms(): Promise<void> {
    const fbUser = requireFirebaseUser();
    const privPath = `user_private/${fbUser.uid}`;
    try {
      await updateDoc(doc(db, 'user_private', fbUser.uid), {
        terms_accepted: true,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, privPath);
    }
  },

  async getMyTransactions(): Promise<CoinTransactionDTO[]> {
    const fbUser = requireFirebaseUser();
    const { data: me } = await getCurrentMemberRecord();
    try {
      const q =
        me.role === 'admin'
          ? query(
              collection(db, 'coin_transactions'),
              where('ownerUid', '==', fbUser.uid),
              limit(200)
            )
          : query(
              collection(db, 'coin_transactions'),
              where('ownerUid', '==', fbUser.uid),
              limit(200)
            );
      const snap = await getDocs(q);
      const rows = snap.docs
        .map((d) => d.data() as CoinTransactionDoc)
        .filter((tx) => tx.user_id === me.id)
        .sort((a, b) => b.id - a.id);

      return rows.map((tx) => ({
        id: tx.id,
        user_id: tx.user_id,
        username: tx.username,
        amount: tx.amount,
        reason: tx.reason,
        related_lot_id: tx.related_lot_id ?? null,
        related_catalog_item_id: tx.related_catalog_item_id ?? null,
        related_title_name: tx.related_title_name ?? null,
        granted_date: tx.granted_date ?? null,
        created_at: tx.created_at,
      }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'coin_transactions');
    }
  },

  async getMyBets(): Promise<LotBetDTO[]> {
    const { data: me } = await getCurrentMemberRecord();
    const bets = await fetchClubCollection<LotBetDoc>('lot_bets', 500);
    return bets
      .map((b) => b.data)
      .filter((b) => b.user_id === me.id)
      .sort((a, b) => b.id - a.id)
      .slice(0, 100)
      .map((b) => ({
        id: b.id,
        auction_id: b.auction_id ?? null,
        catalog_item_id: b.catalog_item_id,
        lot_id: b.lot_id ?? null,
        user_id: b.user_id,
        username: b.username,
        amount: b.amount,
        created_at: b.created_at,
        title_name: b.title_name ?? undefined,
      }));
  },

  async searchTmdb(queryStr: string): Promise<{ results: TmdbSearchResultDTO[] }> {
    return proxyServerJson<{ results: TmdbSearchResultDTO[] }>(
      `/metadata/search?q=${encodeURIComponent(queryStr)}`
    );
  },

  async searchIgdb(queryStr: string): Promise<{ results: IgdbSearchResultDTO[] }> {
    return proxyServerJson<{ results: IgdbSearchResultDTO[] }>(
      `/metadata/igdb/search?q=${encodeURIComponent(queryStr)}`
    );
  },

  async listSiteTitles(searchQuery?: string): Promise<SiteCatalogTitleDTO[]> {
    const [titles, catalogItems, watchedEntries, spins] = await Promise.all([
      fetchClubCollection<TitleDoc>('titles', 500),
      fetchClubCollection<CatalogItemDoc>('catalog_items', 500),
      fetchClubCollection<WatchedEntryDoc>('watched_entries', 500),
      fetchClubCollection<SpinDoc>('spins', 200),
    ]);

    const winCountByTitle = new Map<number, number>();
    for (const s of spins) {
      if (s.data.winner?.title_id) {
        winCountByTitle.set(
          s.data.winner.title_id,
          (winCountByTitle.get(s.data.winner.title_id) ?? 0) + 1
        );
      }
    }

    const catalogByTitle = new Map<number, CatalogItemDoc>();
    for (const ci of catalogItems) {
      const prev = catalogByTitle.get(ci.data.title_id);
      if (
        !prev ||
        (ci.data.status === 'active' && prev.status !== 'active') ||
        (ci.data.status === prev.status && ci.data.id > prev.id)
      ) {
        catalogByTitle.set(ci.data.title_id, ci.data);
      }
    }

    const watchedCatByTitle = new Map<number, { id: number; category: TitleCategory }>();
    for (const w of watchedEntries) {
      const prev = watchedCatByTitle.get(w.data.title_id);
      if (!prev || w.data.id > prev.id) {
        watchedCatByTitle.set(w.data.title_id, { id: w.data.id, category: w.data.category });
      }
    }

    const mapped: SiteCatalogTitleDTO[] = titles.map(({ data: t }) => {
      const dto = mapTitleDoc(t);
      const cat = catalogByTitle.get(t.id);
      const winCount = winCountByTitle.get(t.id) ?? 0;
      const lotStatus: TitleLotStatus =
        cat?.status === 'active'
          ? 'in_lots'
          : winCount > 0
            ? 'winner'
            : 'none';
      const category: TitleCategory =
        cat?.category ?? watchedCatByTitle.get(t.id)?.category ?? inferCategoryFromTitle(dto);

      return {
        id: dto.id,
        title: dto,
        category,
        lot_status: lotStatus,
        coins_total: cat?.status === 'active' ? cat.coins_total : 0,
        catalog_item_id: cat?.status === 'active' ? cat.id : null,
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
  },

  async listRequests(status?: string): Promise<TitleRequestDTO[]> {
    const [requests, titles] = await Promise.all([
      fetchClubCollection<TitleRequestDoc>('title_requests', 500),
      fetchClubCollection<TitleDoc>('titles', 500),
    ]);
    const titleById = new Map(titles.map((t) => [t.data.id, mapTitleDoc(t.data)]));
    const validStatuses = new Set(['pending', 'approved', 'rejected']);
    const filterStatus = status && validStatuses.has(status) ? status : null;
    const statusOrder: Record<RequestStatus, number> = { pending: 0, approved: 1, rejected: 2 };

    return requests
      .map((r) => r.data)
      .filter((r) => !filterStatus || r.status === filterStatus)
      .sort((a, b) => {
        if (!filterStatus && a.status !== b.status) {
          return statusOrder[a.status] - statusOrder[b.status];
        }
        return b.id - a.id;
      })
      .map((r) => {
        const title = titleById.get(r.title_id);
        if (!title) return null;
        return {
          id: r.id,
          title_id: r.title_id,
          proposed_by_user_id: r.proposed_by_user_id,
          proposed_by_username: r.proposed_by_username,
          status: r.status,
          created_at: r.created_at,
          title,
        };
      })
      .filter((x): x is TitleRequestDTO => x !== null);
  },

  async createRequest(payload: {
    title_id?: number;
    tmdb_id?: number;
    igdb_id?: number;
    media_type?: string;
    name?: string;
    original_name?: string;
    overview?: string;
    why_watch?: string;
    release_date?: string;
    poster_url?: string;
    genres?: string[];
    platforms?: string[];
  }): Promise<TitleRequestDTO> {
    const fbUser = requireFirebaseUser();
    const { data: me } = await getCurrentMemberRecord();
    const [titles, requests, catalogItems] = await Promise.all([
      fetchClubCollection<TitleDoc>('titles', 500),
      fetchClubCollection<TitleRequestDoc>('title_requests', 500),
      fetchClubCollection<CatalogItemDoc>('catalog_items', 500),
    ]);

    const resolved = await resolveTitleForWrite(titles, fbUser.uid, payload);
    const titleId = resolved.title.data.id;

    if (catalogItems.some((ci) => ci.data.title_id === titleId && ci.data.status === 'active')) {
      throw new ApiError(409, 'Этот тайтл уже участвует в аукционе.');
    }
    if (requests.some((r) => r.data.title_id === titleId && r.data.status === 'pending')) {
      throw new ApiError(409, 'Заявка на этот тайтл уже ожидает рассмотрения.');
    }

    const nowStr = nowSqlTimestamp();
    const { id: reqId, docId: reqDocId } = allocateId(
      'req',
      requests.map((r) => r.data.id)
    );

    const reqDoc: TitleRequestDoc = {
      id: reqId,
      title_id: titleId,
      titleDocId: resolved.title.docId,
      proposed_by_user_id: me.id,
      proposed_by_username: me.username,
      ownerUid: fbUser.uid,
      status: 'pending',
      visibility: 'club',
      created_at: nowStr,
    };

    const batch = writeBatch(db);
    if (resolved.isNewTitle && resolved.newTitlePayload) {
      batch.set(doc(db, 'titles', resolved.title.docId), resolved.newTitlePayload);
    } else if (resolved.titleUpdate) {
      batch.update(doc(db, 'titles', resolved.titleUpdate.docId), resolved.titleUpdate.patch);
    }
    batch.set(doc(db, 'title_requests', reqDocId), {
      ...reqDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `title_requests/${reqDocId}`);
    }

    return {
      id: reqDoc.id,
      title_id: reqDoc.title_id,
      proposed_by_user_id: reqDoc.proposed_by_user_id,
      proposed_by_username: reqDoc.proposed_by_username,
      status: reqDoc.status,
      created_at: reqDoc.created_at,
      title: mapTitleDoc(resolved.title.data),
    };
  },

  async approveRequest(
    requestId: number,
    categoryInput: TitleCategory
  ): Promise<{ request: TitleRequestDTO; catalog_item: CatalogItemDTO }> {
    const fbUser = requireFirebaseUser();
    const { data: me } = await getCurrentMemberRecord();
    assertAdmin(me);
    const category = assertValidCategory(categoryInput);

    const [requests, titles, catalogItems, spins] = await Promise.all([
      fetchClubCollection<TitleRequestDoc>('title_requests', 500),
      fetchClubCollection<TitleDoc>('titles', 500),
      fetchClubCollection<CatalogItemDoc>('catalog_items', 500),
      fetchClubCollection<SpinDoc>('spins', 200),
    ]);

    const reqEntry = requests.find((r) => r.data.id === requestId);
    if (!reqEntry) throw new ApiError(404, 'Заявка не найдена.');
    if (reqEntry.data.status !== 'pending') throw new ApiError(409, 'Эта заявка уже обработана.');

    if (
      catalogItems.some(
        (ci) => ci.data.title_id === reqEntry.data.title_id && ci.data.status === 'active'
      )
    ) {
      throw new ApiError(409, 'Этот тайтл уже находится в активных лотах.');
    }

    const titleEntry = titles.find((t) => t.data.id === reqEntry.data.title_id);
    if (!titleEntry) throw new ApiError(404, 'Тайтл не найден.');

    const wonCatalogItemIds = new Set(
      spins.map((s) => s.data.winner?.catalog_item_id).filter((id): id is number => Boolean(id))
    );
    const winCount = spins.filter((s) => s.data.winner?.title_id === reqEntry.data.title_id).length;

    const reusableArchivedCat = catalogItems.find(
      (ci) =>
        ci.data.title_id === reqEntry.data.title_id &&
        ci.data.status === 'archived' &&
        !wonCatalogItemIds.has(ci.data.id) &&
        ci.data.coins_total === 0
    );
    const nowStr = nowSqlTimestamp();
    const batch = writeBatch(db);
    batch.update(doc(db, 'title_requests', reqEntry.docId), {
      status: 'approved',
      updatedAt: serverTimestamp(),
    });

    let catDoc: CatalogItemDoc;
    if (reusableArchivedCat) {
      batch.update(doc(db, 'catalog_items', reusableArchivedCat.docId), {
        category,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      catDoc = { ...reusableArchivedCat.data, category, status: 'active' };
    } else {
      const { id: catId, docId: catDocId } = allocateId(
        'cat',
        catalogItems.map((c) => c.data.id)
      );
      catDoc = {
        id: catId,
        title_id: reqEntry.data.title_id,
        titleDocId: titleEntry.docId,
        category,
        coins_total: 0,
        status: 'active',
        added_by_user_id: reqEntry.data.proposed_by_user_id,
        added_by_username: reqEntry.data.proposed_by_username,
        ownerUid: fbUser.uid,
        visibility: 'club',
        created_at: nowStr,
      };
      batch.set(doc(db, 'catalog_items', catDocId), {
        ...catDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `title_requests/${reqEntry.docId}`);
    }

    const titleDto = mapTitleDoc(titleEntry.data);
    return {
      request: {
        id: reqEntry.data.id,
        title_id: reqEntry.data.title_id,
        proposed_by_user_id: reqEntry.data.proposed_by_user_id,
        proposed_by_username: reqEntry.data.proposed_by_username,
        status: 'approved',
        created_at: reqEntry.data.created_at,
        title: titleDto,
      },
      catalog_item: {
        id: catDoc.id,
        title_id: catDoc.title_id,
        category: catDoc.category,
        coins_total: catDoc.coins_total,
        status: catDoc.status,
        added_by_user_id: catDoc.added_by_user_id,
        added_by_username: catDoc.added_by_username,
        created_at: catDoc.created_at,
        my_bet_total: 0,
        locked_in_auction_id: null,
        has_won: false,
        win_count: winCount,
        title: titleDto,
      },
    };
  },

  async rejectRequest(requestId: number): Promise<TitleRequestDTO> {
    const { data: me } = await getCurrentMemberRecord();
    assertAdmin(me);

    const [requests, titles] = await Promise.all([
      fetchClubCollection<TitleRequestDoc>('title_requests', 500),
      fetchClubCollection<TitleDoc>('titles', 500),
    ]);
    const reqEntry = requests.find((r) => r.data.id === requestId);
    if (!reqEntry) throw new ApiError(404, 'Заявка не найдена.');
    if (reqEntry.data.status !== 'pending') throw new ApiError(409, 'Эта заявка уже обработана.');

    try {
      await updateDoc(doc(db, 'title_requests', reqEntry.docId), {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `title_requests/${reqEntry.docId}`);
    }

    const titleEntry = titles.find((t) => t.data.id === reqEntry.data.title_id);
    if (!titleEntry) throw new ApiError(404, 'Тайтл не найден.');

    return {
      id: reqEntry.data.id,
      title_id: reqEntry.data.title_id,
      proposed_by_user_id: reqEntry.data.proposed_by_user_id,
      proposed_by_username: reqEntry.data.proposed_by_username,
      status: 'rejected',
      created_at: reqEntry.data.created_at,
      title: mapTitleDoc(titleEntry.data),
    };
  },

  async listCatalog(
    category?: TitleCategory | 'all',
    includeArchived = false
  ): Promise<CatalogItemDTO[]> {
    const { data: me } = await getCurrentMemberRecord();
    const allowArchived = includeArchived && me.role === 'admin';
    const [state, bets] = await Promise.all([
      loadCoreClubState(),
      fetchClubCollection<LotBetDoc>('lot_bets', 500),
    ]);
    const locks = await findActiveAuctionLocks(state.auctions);

    const myBetByCatalog = new Map<number, number>();
    for (const b of bets) {
      if (b.data.user_id === me.id) {
        myBetByCatalog.set(
          b.data.catalog_item_id,
          (myBetByCatalog.get(b.data.catalog_item_id) ?? 0) + b.data.amount
        );
      }
    }

    return state.catalogItems
      .map((c) => c.data)
      .filter((ci) => {
        if (!allowArchived && ci.status !== 'active') return false;
        if (category && category !== 'all' && ci.category !== category) return false;
        return true;
      })
      .sort((a, b) => {
        if (b.coins_total !== a.coins_total) return b.coins_total - a.coins_total;
        return b.id - a.id;
      })
      .map((ci): CatalogItemDTO | null => {
        const titleEntry = state.titleById.get(ci.title_id);
        if (!titleEntry) return null;
        return {
          id: ci.id,
          title_id: ci.title_id,
          category: ci.category,
          coins_total: ci.coins_total,
          status: ci.status,
          added_by_user_id: ci.added_by_user_id,
          added_by_username: ci.added_by_username,
          created_at: ci.created_at,
          my_bet_total: myBetByCatalog.get(ci.id) ?? 0,
          locked_in_auction_id: locks.get(ci.id)?.auctionId ?? null,
          has_won: state.wonCatalogItemIds.has(ci.id),
          win_count: state.winCountByTitleId.get(ci.title_id) ?? 0,
          title: mapTitleDoc(titleEntry.data),
        };
      })
      .filter((x): x is CatalogItemDTO => x !== null);
  },

  async addCatalogItem(payload: {
    title_id?: number;
    tmdb_id?: number;
    igdb_id?: number;
    media_type?: string;
    category?: TitleCategory;
    name?: string;
    original_name?: string;
    overview?: string;
    why_watch?: string;
    release_date?: string;
    poster_url?: string;
    genres?: string[];
    platforms?: string[];
  }): Promise<{ request: TitleRequestDTO; catalog_item: CatalogItemDTO }> {
    const fbUser = requireFirebaseUser();
    const { data: me } = await getCurrentMemberRecord();
    const [titles, requests, catalogItems, spins] = await Promise.all([
      fetchClubCollection<TitleDoc>('titles', 500),
      fetchClubCollection<TitleRequestDoc>('title_requests', 500),
      fetchClubCollection<CatalogItemDoc>('catalog_items', 500),
      fetchClubCollection<SpinDoc>('spins', 200),
    ]);

    const resolved = await resolveTitleForWrite(titles, fbUser.uid, payload);
    const titleId = resolved.title.data.id;
    const titleDto = mapTitleDoc(resolved.title.data);

    if (catalogItems.some((ci) => ci.data.title_id === titleId && ci.data.status === 'active')) {
      throw new ApiError(409, 'Этот тайтл уже участвует в аукционе.');
    }

    const wonCatalogItemIds = new Set(
      spins.map((s) => s.data.winner?.catalog_item_id).filter((id): id is number => Boolean(id))
    );
    const winCount = spins.filter((s) => s.data.winner?.title_id === titleId).length;

    const resolvedCategory = inferCategoryFromTitle(titleDto, payload.category);
    const nowStr = nowSqlTimestamp();
    const { id: reqId, docId: reqDocId } = allocateId(
      'req',
      requests.map((r) => r.data.id)
    );

    const reqDoc: TitleRequestDoc = {
      id: reqId,
      title_id: titleId,
      titleDocId: resolved.title.docId,
      proposed_by_user_id: me.id,
      proposed_by_username: me.username,
      ownerUid: fbUser.uid,
      status: 'approved',
      visibility: 'club',
      created_at: nowStr,
    };

    // Reuse an archived lot ONLY if it never won and has 0 coins.
    // Previously won rounds remain archived & immutable; returning winners always start a fresh 0-coin lot.
    const existingReusableArchivedCat = catalogItems.find(
      (ci) =>
        ci.data.title_id === titleId &&
        ci.data.status === 'archived' &&
        !wonCatalogItemIds.has(ci.data.id) &&
        ci.data.coins_total === 0
    );
    let catDoc: CatalogItemDoc;

    const batch = writeBatch(db);
    if (resolved.isNewTitle && resolved.newTitlePayload) {
      batch.set(doc(db, 'titles', resolved.title.docId), resolved.newTitlePayload);
    } else if (resolved.titleUpdate) {
      batch.update(doc(db, 'titles', resolved.titleUpdate.docId), resolved.titleUpdate.patch);
    }

    batch.set(doc(db, 'title_requests', reqDocId), {
      ...reqDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (existingReusableArchivedCat) {
      batch.update(doc(db, 'catalog_items', existingReusableArchivedCat.docId), {
        category: resolvedCategory,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      catDoc = {
        ...existingReusableArchivedCat.data,
        category: resolvedCategory,
        status: 'active',
      };
    } else {
      const { id: catId, docId: catDocId } = allocateId(
        'cat',
        catalogItems.map((c) => c.data.id)
      );
      catDoc = {
        id: catId,
        title_id: titleId,
        titleDocId: resolved.title.docId,
        category: resolvedCategory,
        coins_total: 0,
        status: 'active',
        added_by_user_id: me.id,
        added_by_username: me.username,
        ownerUid: fbUser.uid,
        visibility: 'club',
        created_at: nowStr,
      };
      batch.set(doc(db, 'catalog_items', catDocId), {
        ...catDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'catalog_items');
    }

    return {
      request: {
        id: reqDoc.id,
        title_id: reqDoc.title_id,
        proposed_by_user_id: reqDoc.proposed_by_user_id,
        proposed_by_username: reqDoc.proposed_by_username,
        status: 'approved',
        created_at: reqDoc.created_at,
        title: titleDto,
      },
      catalog_item: {
        id: catDoc.id,
        title_id: catDoc.title_id,
        category: catDoc.category,
        coins_total: catDoc.coins_total,
        status: catDoc.status,
        added_by_user_id: catDoc.added_by_user_id,
        added_by_username: catDoc.added_by_username,
        created_at: catDoc.created_at,
        my_bet_total: 0,
        locked_in_auction_id: null,
        has_won: false,
        win_count: winCount,
        title: titleDto,
      },
    };
  },

  async returnWinnerToLots(
    titleId: number,
    category?: TitleCategory
  ): Promise<{ request: TitleRequestDTO; catalog_item: CatalogItemDTO }> {
    return firestoreApi.addCatalogItem({ title_id: titleId, category });
  },

  async updateCatalogItem(
    itemId: number,
    updates: { category?: TitleCategory; status?: 'active' | 'archived' }
  ): Promise<CatalogItemDTO> {
    const { data: me } = await getCurrentMemberRecord();
    assertAdmin(me);

    const state = await loadCoreClubState();
    const catEntry = state.catalogById.get(itemId);
    if (!catEntry) throw new ApiError(404, 'Позиция каталога не найдена.');

    const nextCategory =
      updates.category !== undefined ? assertValidCategory(updates.category) : catEntry.data.category;
    let nextStatus = catEntry.data.status;
    if (updates.status !== undefined) {
      if (updates.status !== 'active' && updates.status !== 'archived') {
        throw new ApiError(400, 'Недопустимый статус позиции каталога (active или archived).');
      }
      if (updates.status === 'active' && state.wonCatalogItemIds.has(itemId)) {
        throw new ApiError(
          409,
          'Победивший раунд остаётся в архиве для сохранения истории. Верните тайтл в новый раунд со страницы «Победители» или через «Добавить лот».'
        );
      }
      if (updates.status === 'active') {
        const otherActive = state.activeCatalogByTitleId.get(catEntry.data.title_id);
        if (otherActive && otherActive.data.id !== itemId) {
          throw new ApiError(409, 'Для этого тайтла уже существует активный лот.');
        }
      }
      nextStatus = updates.status;
    }

    try {
      await updateDoc(doc(db, 'catalog_items', catEntry.docId), {
        category: nextCategory,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `catalog_items/${catEntry.docId}`);
    }

    const titleEntry = state.titleById.get(catEntry.data.title_id);
    if (!titleEntry) throw new ApiError(404, 'Тайтл не найден.');

    return {
      id: catEntry.data.id,
      title_id: catEntry.data.title_id,
      category: nextCategory,
      coins_total: catEntry.data.coins_total,
      status: nextStatus,
      added_by_user_id: catEntry.data.added_by_user_id,
      added_by_username: catEntry.data.added_by_username,
      created_at: catEntry.data.created_at,
      my_bet_total: 0,
      locked_in_auction_id: null,
      has_won: state.wonCatalogItemIds.has(itemId),
      title: mapTitleDoc(titleEntry.data),
    };
  },

  async placeBet(
    itemId: number,
    amountInput: number
  ): Promise<{ catalog_item: CatalogItemDTO; coins_balance: number; bet: LotBetDTO }> {
    const amount = Number(amountInput);
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new ApiError(400, 'Сумма ставки должна быть положительным целым числом.');
    }

    const fbUser = requireFirebaseUser();
    const { docId: myMemberDocId, data: me } = await getCurrentMemberRecord();
    const [state, bets] = await Promise.all([
      loadCoreClubState(),
      fetchClubCollection<LotBetDoc>('lot_bets', 500),
    ]);

    const catEntry = state.catalogById.get(itemId);
    if (!catEntry) throw new ApiError(404, 'Позиция каталога не найдена.');
    if (state.wonCatalogItemIds.has(itemId)) {
      throw new ApiError(409, 'Этот тайтл уже победил в аукционе. Ставки закрыты.');
    }
    if (catEntry.data.status !== 'active') {
      throw new ApiError(400, 'Нельзя делать ставки на архивный тайтл.');
    }

    const locks = await findActiveAuctionLocks(state.auctions);
    const lock = locks.get(itemId);
    if (lock) {
      throw new ApiError(
        409,
        `Ставки заблокированы: тайтл участвует в запущенном аукционе «${lock.auctionName}».`
      );
    }

    if (me.coins_balance < amount) {
      throw new ApiError(
        400,
        `Недостаточно е-баллов. Доступно: ${me.coins_balance}, требуется: ${amount}.`
      );
    }

    const titleEntry = state.titleById.get(catEntry.data.title_id);
    if (!titleEntry) throw new ApiError(404, 'Тайтл не найден.');

    const nextBalance = me.coins_balance - amount;
    const nextCoinsTotal = catEntry.data.coins_total + amount;
    const nowStr = nowSqlTimestamp();

    const { id: betId, docId: betDocId } = allocateId(
      'bet',
      bets.map((b) => b.data.id)
    );
    const txId = Math.floor(Date.now() / 10) * 100 + Math.floor(Math.random() * 100);
    const txDocId = `tx_${txId}_${randomSuffix()}`;

    // Sync any draft auction lots referencing this catalog item
    const draftAuctions = state.auctions.filter((a) => a.data.status === 'draft');
    const draftLotsToSync: Array<{ auctionDocId: string; lotDocId: string }> = [];
    for (const draftAuction of draftAuctions) {
      const lots = await fetchAuctionLotsSubcollection(draftAuction.docId);
      for (const lot of lots) {
        if (lot.data.catalog_item_id === itemId && lot.data.is_active) {
          draftLotsToSync.push({ auctionDocId: draftAuction.docId, lotDocId: lot.docId });
        }
      }
    }

    const batch = writeBatch(db);
    batch.update(doc(db, 'club_members', myMemberDocId), {
      coins_balance: nextBalance,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'catalog_items', catEntry.docId), {
      coins_total: nextCoinsTotal,
      updatedAt: serverTimestamp(),
    });
    for (const ref of draftLotsToSync) {
      batch.update(doc(db, 'auctions', ref.auctionDocId, 'lots', ref.lotDocId), {
        coins_total: nextCoinsTotal,
        updatedAt: serverTimestamp(),
      });
    }

    const betDoc: LotBetDoc = {
      id: betId,
      auction_id: null,
      catalog_item_id: itemId,
      catalogItemDocId: catEntry.docId,
      lot_id: null,
      user_id: me.id,
      username: me.username,
      ownerUid: fbUser.uid,
      amount,
      title_name: titleEntry.data.name,
      visibility: 'club',
      created_at: nowStr,
    };
    batch.set(doc(db, 'lot_bets', betDocId), {
      ...betDoc,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'coin_transactions', txDocId), {
      id: txId,
      user_id: me.id,
      username: me.username,
      ownerUid: fbUser.uid,
      amount: -amount,
      reason: 'bet',
      related_lot_id: null,
      related_catalog_item_id: itemId,
      related_title_name: titleEntry.data.name,
      granted_date: null,
      created_at: nowStr,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `catalog_items/${catEntry.docId}`);
    }

    const prevMyBet = bets
      .filter((b) => b.data.catalog_item_id === itemId && b.data.user_id === me.id)
      .reduce((acc, b) => acc + b.data.amount, 0);

    return {
      coins_balance: nextBalance,
      bet: {
        id: betDoc.id,
        auction_id: null,
        catalog_item_id: itemId,
        lot_id: null,
        user_id: me.id,
        username: me.username,
        amount,
        created_at: nowStr,
        title_name: titleEntry.data.name,
      },
      catalog_item: {
        id: catEntry.data.id,
        title_id: catEntry.data.title_id,
        category: catEntry.data.category,
        coins_total: nextCoinsTotal,
        status: catEntry.data.status,
        added_by_user_id: catEntry.data.added_by_user_id,
        added_by_username: catEntry.data.added_by_username,
        created_at: catEntry.data.created_at,
        my_bet_total: prevMyBet + amount,
        locked_in_auction_id: null,
        has_won: false,
        title: mapTitleDoc(titleEntry.data),
      },
    };
  },

  async listCatalogBets(itemId: number): Promise<LotBetDTO[]> {
    const [catalogItems, bets] = await Promise.all([
      fetchClubCollection<CatalogItemDoc>('catalog_items', 500),
      fetchClubCollection<LotBetDoc>('lot_bets', 500),
    ]);
    if (!catalogItems.some((c) => c.data.id === itemId)) {
      throw new ApiError(404, 'Позиция каталога не найдена.');
    }
    return bets
      .map((b) => b.data)
      .filter((b) => b.catalog_item_id === itemId)
      .sort((a, b) => b.id - a.id)
      .map((b) => ({
        id: b.id,
        auction_id: b.auction_id ?? null,
        catalog_item_id: b.catalog_item_id,
        lot_id: b.lot_id ?? null,
        user_id: b.user_id,
        username: b.username,
        amount: b.amount,
        created_at: b.created_at,
        title_name: b.title_name ?? undefined,
      }));
  },

  async refundCatalogBets(
    itemId: number
  ): Promise<{ refunded_users: number; refunded_total: number; catalog_item: CatalogItemDTO }> {
    const { data: me } = await getCurrentMemberRecord();
    assertAdmin(me);

    const [state, bets] = await Promise.all([
      loadCoreClubState(),
      fetchClubCollection<LotBetDoc>('lot_bets', 500),
    ]);
    const catEntry = state.catalogById.get(itemId);
    if (!catEntry) throw new ApiError(404, 'Позиция каталога не найдена.');

    const locks = await findActiveAuctionLocks(state.auctions);
    if (locks.has(itemId)) {
      throw new ApiError(409, 'Нельзя вернуть ставки, пока тайтл участвует в запущенном аукционе.');
    }

    const itemBets = bets.filter((b) => b.data.catalog_item_id === itemId);
    if (itemBets.length === 0) {
      throw new ApiError(400, 'По этой позиции каталога нет ставок для возврата.');
    }

    const titleEntry = state.titleById.get(catEntry.data.title_id);
    if (!titleEntry) throw new ApiError(404, 'Тайтл не найден.');

    const refundByUser = new Map<number, number>();
    for (const b of itemBets) {
      refundByUser.set(b.data.user_id, (refundByUser.get(b.data.user_id) ?? 0) + b.data.amount);
    }

    const draftAuctions = state.auctions.filter((a) => a.data.status === 'draft');
    const draftLotsToZero: Array<{ auctionDocId: string; lotDocId: string }> = [];
    for (const draftAuction of draftAuctions) {
      const lots = await fetchAuctionLotsSubcollection(draftAuction.docId);
      for (const lot of lots) {
        if (lot.data.catalog_item_id === itemId) {
          draftLotsToZero.push({ auctionDocId: draftAuction.docId, lotDocId: lot.docId });
        }
      }
    }

    const nowStr = nowSqlTimestamp();
    const batch = writeBatch(db);
    let refundedTotal = 0;
    let txCounter = 0;

    for (const [userId, total] of refundByUser.entries()) {
      const targetMember = state.memberById.get(userId);
      if (!targetMember) continue;
      batch.update(doc(db, 'club_members', targetMember.docId), {
        coins_balance: targetMember.data.coins_balance + total,
        updatedAt: serverTimestamp(),
      });
      txCounter += 1;
      const txId = Math.floor(Date.now() / 10) * 100 + txCounter;
      const txDocId = `tx_${txId}_${randomSuffix()}`;
      batch.set(doc(db, 'coin_transactions', txDocId), {
        id: txId,
        user_id: userId,
        username: targetMember.data.username,
        ownerUid: targetMember.data.ownerUid,
        amount: total,
        reason: 'refund',
        related_lot_id: null,
        related_catalog_item_id: itemId,
        related_title_name: titleEntry.data.name,
        granted_date: null,
        created_at: nowStr,
        createdAt: serverTimestamp(),
      });
      refundedTotal += total;
    }

    for (const b of itemBets) {
      batch.delete(doc(db, 'lot_bets', b.docId));
    }
    batch.update(doc(db, 'catalog_items', catEntry.docId), {
      coins_total: 0,
      updatedAt: serverTimestamp(),
    });
    for (const ref of draftLotsToZero) {
      batch.update(doc(db, 'auctions', ref.auctionDocId, 'lots', ref.lotDocId), {
        coins_total: 0,
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `catalog_items/${catEntry.docId}/refund`);
    }

    return {
      refunded_users: refundByUser.size,
      refunded_total: refundedTotal,
      catalog_item: {
        id: catEntry.data.id,
        title_id: catEntry.data.title_id,
        category: catEntry.data.category,
        coins_total: 0,
        status: catEntry.data.status,
        added_by_user_id: catEntry.data.added_by_user_id,
        added_by_username: catEntry.data.added_by_username,
        created_at: catEntry.data.created_at,
        my_bet_total: 0,
        locked_in_auction_id: null,
        has_won: state.wonCatalogItemIds.has(itemId),
        title: mapTitleDoc(titleEntry.data),
      },
    };
  },

  async listAuctions(): Promise<AuctionDTO[]> {
    const state = await loadCoreClubState();
    const statusOrder: Record<AuctionStatus, number> = { active: 0, draft: 1, completed: 2 };
    const sorted = [...state.auctions].sort((a, b) => {
      const diff = statusOrder[a.data.status] - statusOrder[b.data.status];
      return diff !== 0 ? diff : b.data.id - a.data.id;
    });

    const lotsList = await Promise.all(sorted.map((a) => fetchAuctionLotsSubcollection(a.docId)));
    return sorted.map((a, idx) => hydrateAuctionDoc(a, lotsList[idx], state, false));
  },

  async getCurrentAuction(): Promise<AuctionDTO> {
    const fbUser = requireFirebaseUser();
    const { data: me } = await getCurrentMemberRecord();
    const state = await loadCoreClubState();

    const openAuctions = state.auctions
      .filter((a) => a.data.status === 'draft' || a.data.status === 'active')
      .sort((a, b) => b.data.id - a.data.id);

    if (openAuctions.length > 0) {
      const current = openAuctions[0];
      const lots = await fetchAuctionLotsSubcollection(current.docId);
      return hydrateAuctionDoc(current, lots, state, true);
    }

    // Create a fresh draft template auction automatically
    const adminMember = state.members.find((m) => m.data.role === 'admin')?.data ?? me;
    const { id: newAuctionId, docId: newAuctionDocId } = allocateId(
      'auc',
      state.auctions.map((a) => a.data.id)
    );
    const nowStr = nowSqlTimestamp();
    const newAuction: AuctionDoc = {
      id: newAuctionId,
      name: `Аукцион #${state.auctions.length + 1}`,
      categories: [...ALL_AUCTION_CATEGORIES],
      status: 'draft',
      created_by_admin_id: adminMember.id,
      ownerUid: fbUser.uid,
      visibility: 'club',
      created_at: nowStr,
      completed_at: null,
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'auctions', newAuctionDocId), {
      ...newAuction,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `auctions/${newAuctionDocId}`);
    }

    return hydrateAuctionDoc({ docId: newAuctionDocId, data: newAuction }, [], state, true);
  },

  async getAuction(auctionId: number): Promise<AuctionDTO> {
    const state = await loadCoreClubState();
    const auction = state.auctions.find((a) => a.data.id === auctionId);
    if (!auction) throw new ApiError(404, 'Аукцион не найден.');
    const lots = await fetchAuctionLotsSubcollection(auction.docId);
    return hydrateAuctionDoc(auction, lots, state, true);
  },

  async createAuction(nameInput: string, categoriesInput: TitleCategory[]): Promise<AuctionDTO> {
    const fbUser = requireFirebaseUser();
    const { data: me } = await getCurrentMemberRecord();
    assertPremiumOrAdmin(me);

    const name = typeof nameInput === 'string' ? nameInput.trim() : '';
    if (name.length < 2 || name.length > 120) {
      throw new ApiError(400, 'Название аукциона должно содержать от 2 до 120 символов.');
    }
    const rawCategories = Array.isArray(categoriesInput) ? categoriesInput : [];
    if (rawCategories.length === 0) {
      throw new ApiError(400, 'Выберите хотя бы одну категорию для аукциона.');
    }
    const uniqueCategories = Array.from(new Set(rawCategories.map((c) => assertValidCategory(c))));

    const state = await loadCoreClubState();
    const { id: newAuctionId, docId: newAuctionDocId } = allocateId(
      'auc',
      state.auctions.map((a) => a.data.id)
    );
    const nowStr = nowSqlTimestamp();
    const newAuction: AuctionDoc = {
      id: newAuctionId,
      name,
      categories: uniqueCategories,
      status: 'draft',
      created_by_admin_id: me.id,
      ownerUid: fbUser.uid,
      visibility: 'club',
      created_at: nowStr,
      completed_at: null,
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'auctions', newAuctionDocId), {
      ...newAuction,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `auctions/${newAuctionDocId}`);
    }

    return hydrateAuctionDoc({ docId: newAuctionDocId, data: newAuction }, [], state, true);
  },

  async updateAuction(
    auctionId: number,
    updates: { name?: string; categories?: TitleCategory[] }
  ): Promise<AuctionDTO> {
    const { data: me } = await getCurrentMemberRecord();
    assertPremiumOrAdmin(me);

    const state = await loadCoreClubState();
    const auction = state.auctions.find((a) => a.data.id === auctionId);
    if (!auction) throw new ApiError(404, 'Аукцион не найден.');
    if (auction.data.status !== 'draft') {
      throw new ApiError(409, 'Редактировать шаблон можно только до запуска аукциона.');
    }

    let nextName = auction.data.name;
    if (updates.name !== undefined) {
      const cleaned = typeof updates.name === 'string' ? updates.name.trim() : '';
      if (cleaned.length < 2 || cleaned.length > 120) {
        throw new ApiError(400, 'Название аукциона должно содержать от 2 до 120 символов.');
      }
      nextName = cleaned;
    }

    let nextCategories = auction.data.categories;
    if (updates.categories !== undefined) {
      if (!Array.isArray(updates.categories)) {
        throw new ApiError(400, 'Список категорий должен быть массивом.');
      }
      nextCategories = Array.from(new Set(updates.categories.map((c) => assertValidCategory(c))));
      if (nextCategories.length === 0) {
        throw new ApiError(400, 'Выберите хотя бы один тип контента: «Видео» или «Игры».');
      }
    }

    const existingLots = await fetchAuctionLotsSubcollection(auction.docId);
    const lotsToRemove =
      updates.categories !== undefined
        ? existingLots.filter((lot) => {
            const cat = state.catalogById.get(lot.data.catalog_item_id);
            return cat ? !isCategoryAllowedInAuction(cat.data.category, nextCategories) : false;
          })
        : [];

    const batch = writeBatch(db);
    batch.update(doc(db, 'auctions', auction.docId), {
      name: nextName,
      categories: nextCategories,
      updatedAt: serverTimestamp(),
    });
    for (const lot of lotsToRemove) {
      batch.delete(doc(db, 'auctions', auction.docId, 'lots', lot.docId));
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `auctions/${auction.docId}`);
    }

    const removedDocIds = new Set(lotsToRemove.map((l) => l.docId));
    const remainingLots = existingLots.filter((l) => !removedDocIds.has(l.docId));
    return hydrateAuctionDoc(
      { docId: auction.docId, data: { ...auction.data, name: nextName, categories: nextCategories } },
      remainingLots,
      state,
      true
    );
  },

  async addAuctionLot(
    auctionId: number,
    catalogItemId: number,
    adminBonusWeightInput = 0
  ): Promise<AuctionDTO> {
    const fbUser = requireFirebaseUser();
    const { data: me } = await getCurrentMemberRecord();
    assertPremiumOrAdmin(me);

    const adminBonusWeight = Number(adminBonusWeightInput ?? 0);
    if (me.role !== 'admin' && adminBonusWeight !== 0) {
      throw new ApiError(
        403,
        'Премиум-пользователи могут добавлять в лоты только е-баллы со своего баланса.'
      );
    }
    if (!Number.isInteger(adminBonusWeight) || adminBonusWeight < 0 || adminBonusWeight > 100000) {
      throw new ApiError(400, 'Бонусный вес администратора должен быть целым числом от 0 до 100 000.');
    }

    const state = await loadCoreClubState();
    const auction = state.auctions.find((a) => a.data.id === auctionId);
    if (!auction) throw new ApiError(404, 'Аукцион не найден.');
    if (auction.data.status !== 'draft') {
      throw new ApiError(409, 'Изменять состав лотов можно только в черновике аукциона.');
    }

    const catEntry = state.catalogById.get(catalogItemId);
    if (!catEntry) throw new ApiError(404, 'Позиция каталога не найдена.');
    if (state.wonCatalogItemIds.has(catalogItemId)) {
      throw new ApiError(
        400,
        'Этот тайтл уже победил в аукционе и больше не может участвовать в новых аукционах.'
      );
    }
    if (catEntry.data.status !== 'active') {
      throw new ApiError(400, 'Нельзя добавить в аукцион архивную позицию каталога.');
    }
    if (!isCategoryAllowedInAuction(catEntry.data.category, auction.data.categories)) {
      throw new ApiError(
        400,
        catEntry.data.category === 'game'
          ? 'Участие игр отключено в этом аукционе. Включите чекбокс «Игры», чтобы добавить этот лот.'
          : 'Участие видео отключено в этом аукционе. Включите чекбокс «Видео», чтобы добавить этот лот.'
      );
    }

    const existingLots = await fetchAuctionLotsSubcollection(auction.docId);
    const existing = existingLots.find((l) => l.data.catalog_item_id === catalogItemId);

    if (existing) {
      try {
        await updateDoc(doc(db, 'auctions', auction.docId, 'lots', existing.docId), {
          coins_total: catEntry.data.coins_total,
          ...(me.role === 'admin' ? { admin_bonus_weight: adminBonusWeight, is_active: true } : {}),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `auctions/${auction.docId}/lots/${existing.docId}`
        );
      }
    } else {
      const lotId = Math.floor(Date.now() / 10) * 100 + Math.floor(Math.random() * 100);
      const lotDocId = `lot_${lotId}_${randomSuffix()}`;
      const newLot: AuctionLotDoc = {
        id: lotId,
        auction_id: auctionId,
        catalog_item_id: catalogItemId,
        catalogItemDocId: catEntry.docId,
        coins_total: catEntry.data.coins_total,
        admin_bonus_weight: me.role === 'admin' ? adminBonusWeight : 0,
        is_active: true,
        ownerUid: fbUser.uid,
        visibility: 'club',
        created_at: nowSqlTimestamp(),
      };
      const batch = writeBatch(db);
      batch.set(doc(db, 'auctions', auction.docId, 'lots', lotDocId), {
        ...newLot,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `auctions/${auction.docId}/lots/${lotDocId}`);
      }
    }

    const refreshedLots = await fetchAuctionLotsSubcollection(auction.docId);
    return hydrateAuctionDoc(auction, refreshedLots, state, true);
  },

  async addMandatoryLots(auctionId: number): Promise<AuctionDTO> {
    const fbUser = requireFirebaseUser();
    const { data: me } = await getCurrentMemberRecord();
    assertPremiumOrAdmin(me);

    const state = await loadCoreClubState();
    const auction = state.auctions.find((a) => a.data.id === auctionId);
    if (!auction) throw new ApiError(404, 'Аукцион не найден.');
    if (auction.data.status !== 'draft') {
      throw new ApiError(409, 'Добавлять лоты можно только в черновик аукциона.');
    }

    const existingLots = await fetchAuctionLotsSubcollection(auction.docId);
    const includedIds = new Set(existingLots.filter((l) => l.data.is_active).map((l) => l.data.catalog_item_id));
    const mandatory = computeMandatoryAnalysis(
      state.catalogItems,
      state.wonCatalogItemIds,
      auction.data.categories,
      includedIds
    );

    if (mandatory.missingMandatoryIds.length > 0) {
      const batch = writeBatch(db);
      const nowStr = nowSqlTimestamp();
      let counter = 0;
      for (const itemId of mandatory.missingMandatoryIds) {
        const catEntry = state.catalogById.get(itemId);
        if (!catEntry) continue;
        counter += 1;
        const lotId = Math.floor(Date.now() / 10) * 100 + counter;
        const lotDocId = `lot_${lotId}_${randomSuffix()}`;
        batch.set(doc(db, 'auctions', auction.docId, 'lots', lotDocId), {
          id: lotId,
          auction_id: auctionId,
          catalog_item_id: itemId,
          catalogItemDocId: catEntry.docId,
          coins_total: catEntry.data.coins_total,
          admin_bonus_weight: 0,
          is_active: true,
          ownerUid: fbUser.uid,
          visibility: 'club',
          created_at: nowStr,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `auctions/${auction.docId}/lots`);
      }
    }

    const refreshedLots = await fetchAuctionLotsSubcollection(auction.docId);
    return hydrateAuctionDoc(auction, refreshedLots, state, true);
  },

  async removeAuctionLot(auctionId: number, lotId: number): Promise<AuctionDTO> {
    const { data: me } = await getCurrentMemberRecord();
    assertPremiumOrAdmin(me);

    const state = await loadCoreClubState();
    const auction = state.auctions.find((a) => a.data.id === auctionId);
    if (!auction) throw new ApiError(404, 'Аукцион не найден.');
    if (auction.data.status !== 'draft') {
      throw new ApiError(409, 'Удалять лоты можно только в черновике аукциона.');
    }

    const existingLots = await fetchAuctionLotsSubcollection(auction.docId);
    const target = existingLots.find((l) => l.data.id === lotId);
    if (!target) throw new ApiError(404, 'Лот не найден в этом аукционе.');

    try {
      await deleteDoc(doc(db, 'auctions', auction.docId, 'lots', target.docId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `auctions/${auction.docId}/lots/${target.docId}`);
    }

    const remainingLots = existingLots.filter((l) => l.docId !== target.docId);
    return hydrateAuctionDoc(auction, remainingLots, state, true);
  },

  async addCoinsToAuctionLot(
    auctionId: number,
    lotId: number,
    amountInput: number
  ): Promise<{ auction: AuctionDTO; coins_balance: number }> {
    const amount = Number(amountInput);
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new ApiError(400, 'Количество е-баллов должно быть положительным целым числом.');
    }

    const fbUser = requireFirebaseUser();
    const { docId: myMemberDocId, data: me } = await getCurrentMemberRecord();
    const [state, bets] = await Promise.all([
      loadCoreClubState(),
      fetchClubCollection<LotBetDoc>('lot_bets', 500),
    ]);

    const auction = state.auctions.find((a) => a.data.id === auctionId);
    if (!auction) throw new ApiError(404, 'Аукцион не найден.');
    if (auction.data.status !== 'draft') {
      throw new ApiError(409, 'Добавлять е-баллы в лоты можно только до запуска аукциона.');
    }

    const auctionLots = await fetchAuctionLotsSubcollection(auction.docId);
    const lotEntry = auctionLots.find((l) => l.data.id === lotId && l.data.is_active);
    if (!lotEntry) throw new ApiError(404, 'Лот не найден в этом аукционе.');

    const catEntry = state.catalogById.get(lotEntry.data.catalog_item_id);
    if (!catEntry) throw new ApiError(404, 'Позиция каталога не найдена.');
    if (state.wonCatalogItemIds.has(catEntry.data.id)) {
      throw new ApiError(409, 'Этот тайтл уже победил в аукционе. Ставки закрыты.');
    }
    if (catEntry.data.status !== 'active') {
      throw new ApiError(400, 'Нельзя добавлять е-баллы в архивный тайтл.');
    }

    const locks = await findActiveAuctionLocks(state.auctions);
    const lock = locks.get(catEntry.data.id);
    if (lock) {
      throw new ApiError(
        409,
        `Ставки заблокированы: тайтл участвует в запущенном аукционе «${lock.auctionName}».`
      );
    }

    if (me.coins_balance < amount) {
      throw new ApiError(
        400,
        `Недостаточно е-баллов на счету. Доступно: ${me.coins_balance}, требуется: ${amount}.`
      );
    }

    const titleEntry = state.titleById.get(catEntry.data.title_id);
    if (!titleEntry) throw new ApiError(404, 'Тайтл не найден.');

    const nextBalance = me.coins_balance - amount;
    const nextCoinsTotal = catEntry.data.coins_total + amount;
    const nowStr = nowSqlTimestamp();
    const { id: betId, docId: betDocId } = allocateId(
      'bet',
      bets.map((b) => b.data.id)
    );
    const txId = Math.floor(Date.now() / 10) * 100 + Math.floor(Math.random() * 100);
    const txDocId = `tx_${txId}_${randomSuffix()}`;

    // Sync all draft auction lots for this catalog item
    const draftAuctions = state.auctions.filter((a) => a.data.status === 'draft');
    const draftLotsToSync: Array<{ auctionDocId: string; lotDocId: string }> = [];
    for (const da of draftAuctions) {
      const lots = da.docId === auction.docId ? auctionLots : await fetchAuctionLotsSubcollection(da.docId);
      for (const l of lots) {
        if (l.data.catalog_item_id === catEntry.data.id && l.data.is_active) {
          draftLotsToSync.push({ auctionDocId: da.docId, lotDocId: l.docId });
        }
      }
    }

    const batch = writeBatch(db);
    batch.update(doc(db, 'club_members', myMemberDocId), {
      coins_balance: nextBalance,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'catalog_items', catEntry.docId), {
      coins_total: nextCoinsTotal,
      updatedAt: serverTimestamp(),
    });
    for (const ref of draftLotsToSync) {
      batch.update(doc(db, 'auctions', ref.auctionDocId, 'lots', ref.lotDocId), {
        coins_total: nextCoinsTotal,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'lot_bets', betDocId), {
      id: betId,
      auction_id: auctionId,
      catalog_item_id: catEntry.data.id,
      catalogItemDocId: catEntry.docId,
      lot_id: lotEntry.data.id,
      user_id: me.id,
      username: me.username,
      ownerUid: fbUser.uid,
      amount,
      title_name: titleEntry.data.name,
      visibility: 'club',
      created_at: nowStr,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'coin_transactions', txDocId), {
      id: txId,
      user_id: me.id,
      username: me.username,
      ownerUid: fbUser.uid,
      amount: -amount,
      reason: 'bet',
      related_lot_id: lotEntry.data.id,
      related_catalog_item_id: catEntry.data.id,
      related_title_name: titleEntry.data.name,
      granted_date: null,
      created_at: nowStr,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `auctions/${auction.docId}/lots/${lotEntry.docId}`);
    }

    const updatedAuction = await firestoreApi.getAuction(auctionId);
    return { auction: updatedAuction, coins_balance: nextBalance };
  },

  async startAuction(auctionId: number): Promise<AuctionDTO> {
    const { data: me } = await getCurrentMemberRecord();
    assertPremiumOrAdmin(me);

    const state = await loadCoreClubState();
    const auction = state.auctions.find((a) => a.data.id === auctionId);
    if (!auction) throw new ApiError(404, 'Аукцион не найден.');
    if (auction.data.status !== 'draft') {
      throw new ApiError(409, 'Запустить можно только аукцион в статусе «Черновик».');
    }

    const lots = (await fetchAuctionLotsSubcollection(auction.docId)).filter((l) => l.data.is_active);
    if (lots.length === 0) {
      throw new ApiError(400, 'Добавьте хотя бы один лот перед запуском аукциона.');
    }

    for (const lot of lots) {
      if (state.wonCatalogItemIds.has(lot.data.catalog_item_id)) {
        throw new ApiError(
          400,
          'В списке лотов есть тайтл, который уже побеждал в аукционе. Уберите его перед запуском.'
        );
      }
      const cat = state.catalogById.get(lot.data.catalog_item_id);
      if (cat && !isCategoryAllowedInAuction(cat.data.category, auction.data.categories)) {
        throw new ApiError(
          400,
          'В списке лотов есть тайтлы из отключённого типа контента. Уберите их или включите нужный чекбокс.'
        );
      }
    }

    const includedIds = new Set(lots.map((l) => l.data.catalog_item_id));
    const mandatory = computeMandatoryAnalysis(
      state.catalogItems,
      state.wonCatalogItemIds,
      auction.data.categories,
      includedIds
    );
    if (mandatory.missingMandatoryIds.length > 0) {
      throw new ApiError(
        400,
        `Перед запуском необходимо включить все лоты с инвестированными е-баллами. Не хватает позиций: ${mandatory.missingMandatoryIds.length}.`
      );
    }

    const batch = writeBatch(db);
    let totalWeight = 0;
    for (const lot of lots) {
      const cat = state.catalogById.get(lot.data.catalog_item_id);
      const coins = cat ? cat.data.coins_total : lot.data.coins_total;
      totalWeight += computeLotEffectiveWeight(coins, lot.data.admin_bonus_weight);
      if (coins !== lot.data.coins_total) {
        batch.update(doc(db, 'auctions', auction.docId, 'lots', lot.docId), {
          coins_total: coins,
          updatedAt: serverTimestamp(),
        });
      }
    }
    if (totalWeight <= 0) {
      throw new ApiError(400, 'Суммарный эффективный вес всех лотов равен 0. Добавьте лоты или е-баллы.');
    }

    batch.update(doc(db, 'auctions', auction.docId), {
      status: 'active',
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `auctions/${auction.docId}`);
    }

    return firestoreApi.getAuction(auctionId);
  },

  async spinAuction(auctionId: number): Promise<SpinResultDTO> {
    const fbUser = requireFirebaseUser();
    const { data: me } = await getCurrentMemberRecord();
    assertPremiumOrAdmin(me);

    const state = await loadCoreClubState();
    const auction = state.auctions.find((a) => a.data.id === auctionId);
    if (!auction) throw new ApiError(404, 'Аукцион не найден.');
    if (
      auction.data.status === 'completed' ||
      state.spins.some((s) => s.data.auction_id === auctionId)
    ) {
      throw new ApiError(409, 'Колесо для этого аукциона уже было запущено. Результат неизменяем.');
    }
    if (auction.data.status !== 'active') {
      throw new ApiError(
        400,
        'Сначала запустите аукцион (кнопка «Зафиксировать и открыть колесо»), затем крутите колесо.'
      );
    }

    const lots = (await fetchAuctionLotsSubcollection(auction.docId))
      .filter((l) => l.data.is_active)
      .sort((a, b) => a.data.id - b.data.id);

    const includedIds = new Set(lots.map((l) => l.data.catalog_item_id));
    const mandatory = computeMandatoryAnalysis(
      state.catalogItems,
      state.wonCatalogItemIds,
      auction.data.categories,
      includedIds
    );
    if (mandatory.missingMandatoryIds.length > 0) {
      throw new ApiError(
        400,
        'Перед запуском колеса необходимо включить все лоты с инвестированными е-баллами.'
      );
    }

    for (const lot of lots) {
      if (state.wonCatalogItemIds.has(lot.data.catalog_item_id)) {
        throw new ApiError(400, 'Невозможно запустить колесо: среди лотов есть уже победивший тайтл.');
      }
      const cat = state.catalogById.get(lot.data.catalog_item_id);
      if (cat && !isCategoryAllowedInAuction(cat.data.category, auction.data.categories)) {
        throw new ApiError(
          400,
          'Невозможно запустить колесо: среди лотов есть тайтлы из отключённого типа контента.'
        );
      }
    }

    const totalWeight = lots.reduce(
      (sum, l) => sum + computeLotEffectiveWeight(l.data.coins_total, l.data.admin_bonus_weight),
      0
    );
    if (totalWeight <= 0) {
      throw new ApiError(400, 'Невозможно запустить колесо: суммарный эффективный вес равен 0.');
    }

    let cursorAngle = 0;
    const sectors: SpinSectorSnapshot[] = lots
      .map((l) => {
        const cat = state.catalogById.get(l.data.catalog_item_id);
        if (!cat) return null;
        const title = state.titleById.get(cat.data.title_id);
        if (!title) return null;
        const effectiveWeight = computeLotEffectiveWeight(l.data.coins_total, l.data.admin_bonus_weight);
        const probability = effectiveWeight / totalWeight;
        const span = probability * 360;
        const startAngle = cursorAngle;
        const endAngle = cursorAngle + span;
        cursorAngle = endAngle;

        return {
          lot_id: l.data.id,
          catalog_item_id: l.data.catalog_item_id,
          title_id: title.data.id,
          title_name: title.data.name,
          poster_url: title.data.poster_url ?? null,
          category: cat.data.category,
          coins_total: l.data.coins_total,
          admin_bonus_weight: l.data.admin_bonus_weight,
          effective_weight: effectiveWeight,
          probability,
          start_angle: Number(startAngle.toFixed(4)),
          end_angle: Number(endAngle.toFixed(4)),
        };
      })
      .filter((s): s is SpinSectorSnapshot => s !== null);

    // Cryptographically strong random seed + SHA-256 verifiable roll via Web Crypto
    const seedBytes = new Uint8Array(32);
    crypto.getRandomValues(seedBytes);
    const seed = Array.from(seedBytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const digestBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed));
    const seedHash = Array.from(new Uint8Array(digestBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    const rollBig = BigInt(`0x${seedHash.slice(0, 16)}`) % BigInt(totalWeight);
    const rollValue = Number(rollBig);

    let cumulative = 0;
    let winner: SpinSectorSnapshot | null = null;
    for (const sector of sectors) {
      if (sector.effective_weight <= 0) continue;
      cumulative += sector.effective_weight;
      if (rollValue < cumulative) {
        winner = sector;
        break;
      }
    }
    if (!winner) {
      winner = sectors.find((s) => s.effective_weight > 0) ?? sectors[0];
    }

    const offsetFraction = 0.2 + (parseInt(seedHash.slice(16, 24), 16) / 0xffffffff) * 0.6;
    const targetAngle = Number(
      (winner.start_angle + (winner.end_angle - winner.start_angle) * offsetFraction).toFixed(4)
    );

    const nowStr = nowSqlTimestamp();
    const { id: spinId, docId: spinDocId } = allocateId(
      'spin',
      state.spins.map((s) => s.data.id)
    );
    const winnerCat = state.catalogById.get(winner.catalog_item_id);

    // Find any other draft auctions containing the winning catalog item
    const draftLotsToDelete: Array<{ auctionDocId: string; lotDocId: string }> = [];
    for (const otherAuction of state.auctions) {
      if (otherAuction.data.status !== 'draft') continue;
      const otherLots = await fetchAuctionLotsSubcollection(otherAuction.docId);
      for (const l of otherLots) {
        if (l.data.catalog_item_id === winner.catalog_item_id) {
          draftLotsToDelete.push({ auctionDocId: otherAuction.docId, lotDocId: l.docId });
        }
      }
    }

    const spinDoc: SpinDoc = {
      id: spinId,
      auction_id: auctionId,
      auctionDocId: auction.docId,
      auction_name: auction.data.name,
      created_by_admin_id: me.id,
      created_by_admin_username: me.username,
      ownerUid: fbUser.uid,
      status: 'completed',
      total_weight: totalWeight,
      seed_hash: seedHash,
      seed,
      winner_lot_id: winner.lot_id,
      roll_value: rollValue,
      target_angle: targetAngle,
      sectors,
      winner,
      visibility: 'club',
      created_at: nowStr,
      completed_at: nowStr,
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'spins', spinDocId), {
      ...spinDoc,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'auctions', auction.docId), {
      status: 'completed',
      completed_at: nowStr,
      updatedAt: serverTimestamp(),
    });
    if (winnerCat) {
      batch.update(doc(db, 'catalog_items', winnerCat.docId), {
        status: 'archived',
        updatedAt: serverTimestamp(),
      });
    }
    for (const ref of draftLotsToDelete) {
      batch.delete(doc(db, 'auctions', ref.auctionDocId, 'lots', ref.lotDocId));
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `spins/${spinDocId}`);
    }

    return mapSpinDocToDTO(spinDoc, state.memberById);
  },

  async launchAndSpinAuction(auctionId: number): Promise<SpinResultDTO> {
    const state = await loadCoreClubState();
    const auction = state.auctions.find((a) => a.data.id === auctionId);
    if (!auction) throw new ApiError(404, 'Аукцион не найден.');
    if (auction.data.status === 'draft') {
      await firestoreApi.startAuction(auctionId);
    }
    return firestoreApi.spinAuction(auctionId);
  },

  async getAuctionResult(auctionId: number): Promise<SpinResultDTO> {
    const state = await loadCoreClubState();
    const spin = state.spins.find((s) => s.data.auction_id === auctionId);
    if (!spin) throw new ApiError(404, 'Розыгрыш для этого аукциона ещё не проводился.');
    return mapSpinDocToDTO(spin.data, state.memberById);
  },

  async listSpins(): Promise<SpinResultDTO[]> {
    const state = await loadCoreClubState();
    return [...state.spins]
      .sort((a, b) => b.data.id - a.data.id)
      .slice(0, 50)
      .map((s) => mapSpinDocToDTO(s.data, state.memberById));
  },

  async listWinners(): Promise<WinnerDTO[]> {
    const state = await loadCoreClubState();
    return [...state.spins]
      .sort((a, b) => b.data.id - a.data.id)
      .slice(0, 200)
      .map((s) => {
        const w = s.data.winner;
        const titleEntry = state.titleById.get(w.title_id);
        if (!titleEntry) return null;
        const effectiveWeight = computeLotEffectiveWeight(w.coins_total, w.admin_bonus_weight);
        const activeCat = state.activeCatalogByTitleId.get(w.title_id);
        return {
          spin_id: s.data.id,
          auction_id: s.data.auction_id,
          auction_name: s.data.auction_name,
          catalog_item_id: w.catalog_item_id,
          category: w.category,
          coins_total: w.coins_total,
          admin_bonus_weight: w.admin_bonus_weight,
          effective_weight: effectiveWeight,
          total_weight: s.data.total_weight,
          probability: s.data.total_weight > 0 ? effectiveWeight / s.data.total_weight : 0,
          won_at: s.data.completed_at || s.data.created_at,
          created_by_admin_username:
            s.data.created_by_admin_username ||
            state.memberById.get(s.data.created_by_admin_id)?.data.username ||
            'admin',
          seed_hash: s.data.seed_hash,
          is_currently_in_lots: Boolean(activeCat),
          active_catalog_item_id: activeCat?.data.id ?? null,
          title_win_count: state.winCountByTitleId.get(w.title_id) ?? 1,
          title: mapTitleDoc(titleEntry.data),
        };
      })
      .filter((x): x is WinnerDTO => x !== null);
  },

  // ── Watched / Watching / Plan to Watch ──────────────────────────────────────

  async listWatchedUsers(): Promise<WatchedUserSummaryDTO[]> {
    const [members, entries] = await Promise.all([
      fetchClubCollection<MemberDoc>('club_members', 300),
      fetchClubCollection<WatchedEntryDoc>('watched_entries', 500),
    ]);

    const countsByUser = new Map<
      number,
      { watched: number; watching: number; plan_to_watch: number }
    >();
    for (const e of entries) {
      const curr = countsByUser.get(e.data.added_by_user_id) ?? {
        watched: 0,
        watching: 0,
        plan_to_watch: 0,
      };
      if (e.data.watch_status === 'watched') curr.watched += 1;
      else if (e.data.watch_status === 'watching') curr.watching += 1;
      else if (e.data.watch_status === 'plan_to_watch') curr.plan_to_watch += 1;
      countsByUser.set(e.data.added_by_user_id, curr);
    }

    return members
      .map((m) => m.data)
      .filter((m) => m.is_active)
      .sort((a, b) => a.id - b.id)
      .map((m) => {
        const c = countsByUser.get(m.id) ?? { watched: 0, watching: 0, plan_to_watch: 0 };
        return {
          id: m.id,
          username: m.username,
          role: m.role,
          watched_count: c.watched,
          watching_count: c.watching,
          plan_to_watch_count: c.plan_to_watch,
        };
      });
  },

  async listWatched(userId?: number, status?: WatchStatus): Promise<WatchedEntryDTO[]> {
    const [entries, titles, catalogItems, spins] = await Promise.all([
      fetchClubCollection<WatchedEntryDoc>('watched_entries', 500),
      fetchClubCollection<TitleDoc>('titles', 500),
      fetchClubCollection<CatalogItemDoc>('catalog_items', 500),
      fetchClubCollection<SpinDoc>('spins', 200),
    ]);

    const titleById = new Map(titles.map((t) => [t.data.id, mapTitleDoc(t.data)]));
    const wonTitleIds = new Set(spins.map((s) => s.data.winner?.title_id).filter(Boolean));
    const activeCatalogTitleIds = new Set(
      catalogItems.filter((c) => c.data.status === 'active').map((c) => c.data.title_id)
    );

    const reviewsCountByTitle = new Map<number, number>();
    for (const e of entries) {
      if (e.data.watch_status === 'watched') {
        reviewsCountByTitle.set(
          e.data.title_id,
          (reviewsCountByTitle.get(e.data.title_id) ?? 0) + 1
        );
      }
    }

    return entries
      .map((e) => e.data)
      .filter((e) => {
        if (userId !== undefined && e.added_by_user_id !== userId) return false;
        if (status !== undefined && e.watch_status !== status) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.watched_date !== b.watched_date) {
          return b.watched_date.localeCompare(a.watched_date);
        }
        return b.id - a.id;
      })
      .map((e) => {
        const title = titleById.get(e.title_id) ?? null;
        const lotStatus: TitleLotStatus = activeCatalogTitleIds.has(e.title_id)
          ? 'in_lots'
          : wonTitleIds.has(e.title_id)
            ? 'winner'
            : 'none';
        return {
          id: e.id,
          title_id: e.title_id,
          name: title?.name ?? 'Без названия',
          category: e.category,
          watch_status: e.watch_status,
          watched_season: e.watched_season ?? 0,
          watched_episode: e.watched_episode ?? 0,
          watched_date: e.watched_date,
          rating: e.rating ?? null,
          notes: e.notes ?? null,
          added_by_user_id: e.added_by_user_id,
          added_by_username: e.added_by_username,
          created_at: e.created_at,
          reviews_count: reviewsCountByTitle.get(e.title_id) ?? 0,
          lot_status: lotStatus,
          title,
        };
      });
  },

  async listWatchedReviews(entryId: number): Promise<WatchedEntryDTO[]> {
    const all = await firestoreApi.listWatched();
    const anchor = all.find((e) => e.id === entryId);
    if (!anchor) throw new ApiError(404, 'Запись в списке просмотра не найдена.');

    return all
      .filter((e) => e.title_id === anchor.title_id && e.watch_status === 'watched')
      .sort((a, b) => {
        const aHasNotes = a.notes && a.notes.trim() ? 0 : 1;
        const bHasNotes = b.notes && b.notes.trim() ? 0 : 1;
        if (aHasNotes !== bHasNotes) return aHasNotes - bHasNotes;
        if (a.watched_date !== b.watched_date) return b.watched_date.localeCompare(a.watched_date);
        return b.id - a.id;
      });
  },

  async createWatched(payload: {
    title_id?: number;
    tmdb_id?: number;
    igdb_id?: number;
    media_type?: 'movie' | 'tv' | 'game';
    name?: string;
    category?: TitleCategory;
    watch_status?: WatchStatus;
    watched_season?: number;
    watched_episode?: number;
    seasons?: Array<{ season_number: number; episode_count: number; name?: string }>;
    watched_date?: string;
    rating?: number | null;
    notes?: string;
  }): Promise<WatchedEntryDTO> {
    const fbUser = requireFirebaseUser();
    const { data: me } = await getCurrentMemberRecord();

    const watchStatus: WatchStatus =
      payload.watch_status !== undefined ? assertValidWatchStatus(payload.watch_status) : 'watched';
    const isGameRequest = payload.category === 'game' || payload.media_type === 'game' || Boolean(payload.igdb_id);
    const { watchedSeason, watchedEpisode } = isGameRequest
      ? { watchedSeason: 0, watchedEpisode: 0 }
      : parseEpisodeProgress(payload.watched_season, payload.watched_episode);
    const manualSeasons = isGameRequest ? [] : parseOptionalManualSeasons(payload.seasons);
    const watchedDate = assertValidWatchedDate(
      payload.watched_date ?? todayUtcDate().slice(0, 7),
      isGameRequest ? 'Дата прохождения' : 'Дата просмотра'
    );
    const rating = watchStatus === 'watched' ? parseOptionalRating(payload.rating) : null;
    if (watchStatus === 'watched' && rating === null) {
      throw new ApiError(
        400,
        isGameRequest
          ? 'Укажите оценку для пройденной игры (от 0.5 до 5 звёзд).'
          : 'Укажите оценку для просмотренного тайтла (от 0.5 до 5 звёзд).'
      );
    }
    const notes =
      typeof payload.notes === 'string' && payload.notes.trim()
        ? payload.notes.trim().slice(0, 1000)
        : null;

    const [titles, entries, catalogItems, spins] = await Promise.all([
      fetchClubCollection<TitleDoc>('titles', 500),
      fetchClubCollection<WatchedEntryDoc>('watched_entries', 500),
      fetchClubCollection<CatalogItemDoc>('catalog_items', 500),
      fetchClubCollection<SpinDoc>('spins', 200),
    ]);

    let category: TitleCategory = payload.category
      ? assertValidCategory(payload.category)
      : isGameRequest
        ? 'game'
        : 'movie';

    const resolved = await resolveTitleForWrite(titles, fbUser.uid, {
      title_id: payload.title_id,
      tmdb_id: payload.tmdb_id,
      igdb_id: payload.igdb_id,
      media_type:
        payload.media_type ?? (payload.title_id || payload.tmdb_id || payload.igdb_id ? undefined : category),
      name: payload.name,
      seasons: manualSeasons,
    });
    const titleId = resolved.title.data.id;
    const titleDto = mapTitleDoc(resolved.title.data);

    if (!payload.category) {
      const cat = catalogItems.find((ci) => ci.data.title_id === titleId);
      category = cat?.data.category ?? inferCategoryFromTitle(titleDto);
    }

    const existingUserEntry = entries.find(
      (e) => e.data.title_id === titleId && e.data.added_by_user_id === me.id
    );

    const lotStatus: TitleLotStatus = spins.some((s) => s.data.winner?.title_id === titleId)
      ? 'winner'
      : catalogItems.some((c) => c.data.title_id === titleId && c.data.status === 'active')
        ? 'in_lots'
        : 'none';

    const reviewsCountBase = entries.filter(
      (e) => e.data.title_id === titleId && e.data.watch_status === 'watched'
    ).length;

    if (existingUserEntry) {
      if (existingUserEntry.data.watch_status === watchStatus) {
        const statusLabel = getWatchStatusLabel(watchStatus, isGameEntry(category, titleDto));
        throw new ApiError(
          409,
          `Этот тайтл уже есть в вашем разделе «${statusLabel}».`
        );
      }

      const nextSeason =
        payload.watched_season !== undefined
          ? watchedSeason
          : existingUserEntry.data.watched_season;
      const nextEpisode =
        payload.watched_episode !== undefined
          ? watchedEpisode
          : existingUserEntry.data.watched_episode;
      const nextNotes = notes ?? existingUserEntry.data.notes ?? null;

      const batch = writeBatch(db);
      if (resolved.titleUpdate) {
        batch.update(doc(db, 'titles', resolved.titleUpdate.docId), resolved.titleUpdate.patch);
      }
      batch.update(doc(db, 'watched_entries', existingUserEntry.docId), {
        watch_status: watchStatus,
        category,
        watched_season: nextSeason,
        watched_episode: nextEpisode,
        watched_date: watchedDate,
        rating,
        notes: nextNotes,
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `watched_entries/${existingUserEntry.docId}`);
      }

      const delta =
        (watchStatus === 'watched' ? 1 : 0) -
        (existingUserEntry.data.watch_status === 'watched' ? 1 : 0);

      return {
        id: existingUserEntry.data.id,
        title_id: titleId,
        name: titleDto.name,
        category,
        watch_status: watchStatus,
        watched_season: nextSeason,
        watched_episode: nextEpisode,
        watched_date: watchedDate,
        rating,
        notes: nextNotes,
        added_by_user_id: me.id,
        added_by_username: me.username,
        created_at: existingUserEntry.data.created_at,
        reviews_count: Math.max(0, reviewsCountBase + delta),
        lot_status: lotStatus,
        title: titleDto,
      };
    }

    const nowStr = nowSqlTimestamp();
    const { id: entryId, docId: entryDocId } = allocateId(
      'watched',
      entries.map((e) => e.data.id)
    );

    const newEntry: WatchedEntryDoc = {
      id: entryId,
      title_id: titleId,
      titleDocId: resolved.title.docId,
      category,
      watch_status: watchStatus,
      watched_season: watchedSeason,
      watched_episode: watchedEpisode,
      watched_date: watchedDate,
      rating,
      notes,
      added_by_user_id: me.id,
      added_by_username: me.username,
      ownerUid: fbUser.uid,
      visibility: 'club',
      created_at: nowStr,
    };

    const batch = writeBatch(db);
    if (resolved.isNewTitle && resolved.newTitlePayload) {
      batch.set(doc(db, 'titles', resolved.title.docId), resolved.newTitlePayload);
    } else if (resolved.titleUpdate) {
      batch.update(doc(db, 'titles', resolved.titleUpdate.docId), resolved.titleUpdate.patch);
    }
    batch.set(doc(db, 'watched_entries', entryDocId), {
      ...newEntry,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `watched_entries/${entryDocId}`);
    }

    return {
      id: newEntry.id,
      title_id: titleId,
      name: titleDto.name,
      category,
      watch_status: watchStatus,
      watched_season: watchedSeason,
      watched_episode: watchedEpisode,
      watched_date: watchedDate,
      rating,
      notes,
      added_by_user_id: me.id,
      added_by_username: me.username,
      created_at: nowStr,
      reviews_count: reviewsCountBase + (watchStatus === 'watched' ? 1 : 0),
      lot_status: lotStatus,
      title: titleDto,
    };
  },

  async updateWatched(
    entryId: number,
    payload: {
      watch_status?: WatchStatus;
      category?: TitleCategory;
      watched_season?: number;
      watched_episode?: number;
      watched_date?: string;
      rating?: number | null;
      notes?: string | null;
    }
  ): Promise<WatchedEntryDTO> {
    const { data: me } = await getCurrentMemberRecord();
    const [entries, titles, catalogItems, spins] = await Promise.all([
      fetchClubCollection<WatchedEntryDoc>('watched_entries', 500),
      fetchClubCollection<TitleDoc>('titles', 500),
      fetchClubCollection<CatalogItemDoc>('catalog_items', 500),
      fetchClubCollection<SpinDoc>('spins', 200),
    ]);

    const existing = entries.find((e) => e.data.id === entryId);
    if (!existing) throw new ApiError(404, 'Запись в списке просмотра не найдена.');
    if (me.role !== 'admin' && existing.data.added_by_user_id !== me.id) {
      throw new ApiError(403, 'Изменять запись может только её автор или администратор.');
    }

    const nextStatus: WatchStatus =
      payload.watch_status !== undefined
        ? assertValidWatchStatus(payload.watch_status)
        : existing.data.watch_status;
    const nextCategory: TitleCategory =
      payload.category !== undefined ? assertValidCategory(payload.category) : existing.data.category;

    const progressUpdated =
      payload.watched_season !== undefined || payload.watched_episode !== undefined;
    const { watchedSeason: nextSeason, watchedEpisode: nextEpisode } = progressUpdated
      ? parseEpisodeProgress(
          payload.watched_season ?? existing.data.watched_season,
          payload.watched_episode ?? existing.data.watched_episode
        )
      : {
          watchedSeason: existing.data.watched_season,
          watchedEpisode: existing.data.watched_episode,
        };

    const nextDate =
      payload.watched_date !== undefined
        ? assertValidWatchedDate(payload.watched_date, 'Дата просмотра')
        : nextStatus === 'watched' && existing.data.watch_status !== 'watched'
          ? todayUtcDate().slice(0, 7)
          : existing.data.watched_date;

    const nextRating =
      payload.rating !== undefined ? parseOptionalRating(payload.rating) : existing.data.rating;

    if (nextStatus === 'watched' && nextRating === null) {
      const isTransitioningToWatched = existing.data.watch_status !== 'watched';
      const isClearingExistingRating = existing.data.rating !== null;
      const isAuthorSubmittingEmptyRating =
        existing.data.rating === null &&
        payload.rating !== undefined &&
        me.id === existing.data.added_by_user_id;

      if (isTransitioningToWatched || isClearingExistingRating || isAuthorSubmittingEmptyRating) {
        throw new ApiError(
          400,
          nextCategory === 'game'
            ? 'Укажите оценку для пройденной игры (от 0.5 до 5 звёзд).'
            : 'Укажите оценку для просмотренного тайтла (от 0.5 до 5 звёзд).'
        );
      }
    }

    const nextNotes =
      payload.notes !== undefined
        ? typeof payload.notes === 'string' && payload.notes.trim()
          ? payload.notes.trim().slice(0, 1000)
          : null
        : existing.data.notes;

    try {
      await updateDoc(doc(db, 'watched_entries', existing.docId), {
        watch_status: nextStatus,
        category: nextCategory,
        watched_season: nextSeason,
        watched_episode: nextEpisode,
        watched_date: nextDate,
        rating: nextRating,
        notes: nextNotes,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `watched_entries/${existing.docId}`);
    }

    const titleEntry = titles.find((t) => t.data.id === existing.data.title_id);
    const titleDto = titleEntry ? mapTitleDoc(titleEntry.data) : null;
    const lotStatus: TitleLotStatus = spins.some(
      (s) => s.data.winner?.title_id === existing.data.title_id
    )
      ? 'winner'
      : catalogItems.some((c) => c.data.title_id === existing.data.title_id && c.data.status === 'active')
        ? 'in_lots'
        : 'none';
    const reviewsBase = entries.filter(
      (e) => e.data.title_id === existing.data.title_id && e.data.watch_status === 'watched'
    ).length;
    const delta =
      (nextStatus === 'watched' ? 1 : 0) - (existing.data.watch_status === 'watched' ? 1 : 0);

    return {
      id: existing.data.id,
      title_id: existing.data.title_id,
      name: titleDto?.name ?? 'Без названия',
      category: nextCategory,
      watch_status: nextStatus,
      watched_season: nextSeason,
      watched_episode: nextEpisode,
      watched_date: nextDate,
      rating: nextRating,
      notes: nextNotes,
      added_by_user_id: existing.data.added_by_user_id,
      added_by_username: existing.data.added_by_username,
      created_at: existing.data.created_at,
      reviews_count: Math.max(0, reviewsBase + delta),
      lot_status: lotStatus,
      title: titleDto,
    };
  },

  async promoteWatchedToLot(
    entryId: number
  ): Promise<{ catalog_item: CatalogItemDTO; entry: WatchedEntryDTO }> {
    const fbUser = requireFirebaseUser();
    const { data: me } = await getCurrentMemberRecord();
    const [entries, titles, catalogItems, requests, spins] = await Promise.all([
      fetchClubCollection<WatchedEntryDoc>('watched_entries', 500),
      fetchClubCollection<TitleDoc>('titles', 500),
      fetchClubCollection<CatalogItemDoc>('catalog_items', 500),
      fetchClubCollection<TitleRequestDoc>('title_requests', 500),
      fetchClubCollection<SpinDoc>('spins', 200),
    ]);

    const entry = entries.find((e) => e.data.id === entryId);
    if (!entry) throw new ApiError(404, 'Запись в списке просмотра не найдена.');

    const titleId = entry.data.title_id;
    const titleEntry = titles.find((t) => t.data.id === titleId);
    if (!titleEntry) throw new ApiError(404, 'Тайтл не найден.');

    if (catalogItems.some((ci) => ci.data.title_id === titleId && ci.data.status === 'active')) {
      throw new ApiError(409, 'Этот тайтл уже находится в лотах аукциона.');
    }

    const wonCatalogItemIds = new Set(
      spins.map((s) => s.data.winner?.catalog_item_id).filter((id): id is number => Boolean(id))
    );
    const winCount = spins.filter((s) => s.data.winner?.title_id === titleId).length;
    const reusableArchivedCat = catalogItems.find(
      (ci) =>
        ci.data.title_id === titleId &&
        ci.data.status === 'archived' &&
        !wonCatalogItemIds.has(ci.data.id) &&
        ci.data.coins_total === 0
    );

    const nowStr = nowSqlTimestamp();
    const batch = writeBatch(db);

    let catDoc: CatalogItemDoc;
    if (reusableArchivedCat) {
      batch.update(doc(db, 'catalog_items', reusableArchivedCat.docId), {
        category: entry.data.category,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      catDoc = { ...reusableArchivedCat.data, category: entry.data.category, status: 'active' };
    } else {
      const { id: catId, docId: catDocId } = allocateId(
        'cat',
        catalogItems.map((c) => c.data.id)
      );
      catDoc = {
        id: catId,
        title_id: titleId,
        titleDocId: titleEntry.docId,
        category: entry.data.category,
        coins_total: 0,
        status: 'active',
        added_by_user_id: me.id,
        added_by_username: me.username,
        ownerUid: fbUser.uid,
        visibility: 'club',
        created_at: nowStr,
      };
      batch.set(doc(db, 'catalog_items', catDocId), {
        ...catDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const { id: reqId, docId: reqDocId } = allocateId(
      'req',
      requests.map((r) => r.data.id)
    );
    batch.set(doc(db, 'title_requests', reqDocId), {
      id: reqId,
      title_id: titleId,
      titleDocId: titleEntry.docId,
      proposed_by_user_id: me.id,
      proposed_by_username: me.username,
      ownerUid: fbUser.uid,
      status: 'approved',
      visibility: 'club',
      created_at: nowStr,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `watched_entries/${entry.docId}/promote`);
    }

    const titleDto = mapTitleDoc(titleEntry.data);
    const reviewsCount = entries.filter(
      (e) => e.data.title_id === titleId && e.data.watch_status === 'watched'
    ).length;

    return {
      catalog_item: {
        id: catDoc.id,
        title_id: catDoc.title_id,
        category: catDoc.category,
        coins_total: catDoc.coins_total,
        status: 'active',
        added_by_user_id: catDoc.added_by_user_id,
        added_by_username: catDoc.added_by_username,
        created_at: catDoc.created_at,
        my_bet_total: 0,
        locked_in_auction_id: null,
        has_won: false,
        win_count: winCount,
        title: titleDto,
      },
      entry: {
        id: entry.data.id,
        title_id: titleId,
        name: titleDto.name,
        category: entry.data.category,
        watch_status: entry.data.watch_status,
        watched_season: entry.data.watched_season,
        watched_episode: entry.data.watched_episode,
        watched_date: entry.data.watched_date,
        rating: entry.data.rating,
        notes: entry.data.notes,
        added_by_user_id: entry.data.added_by_user_id,
        added_by_username: entry.data.added_by_username,
        created_at: entry.data.created_at,
        reviews_count: reviewsCount,
        lot_status: 'in_lots',
        title: titleDto,
      },
    };
  },

  async deleteWatched(entryId: number): Promise<{ ok: boolean }> {
    const { data: me } = await getCurrentMemberRecord();
    const entries = await fetchClubCollection<WatchedEntryDoc>('watched_entries', 500);
    const target = entries.find((e) => e.data.id === entryId);
    if (!target) throw new ApiError(404, 'Запись в списке просмотра не найдена.');
    if (me.role !== 'admin' && target.data.added_by_user_id !== me.id) {
      throw new ApiError(403, 'Удалить запись может только её автор или администратор.');
    }

    try {
      await deleteDoc(doc(db, 'watched_entries', target.docId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `watched_entries/${target.docId}`);
    }
    return { ok: true };
  },

  // ── Calendar Events ─────────────────────────────────────────────────────────

  async listCalendarEvents(): Promise<CalendarEventDTO[]> {
    const [events, titles] = await Promise.all([
      fetchClubCollection<CalendarEventDoc>('calendar_events', 500),
      fetchClubCollection<TitleDoc>('titles', 500),
    ]);
    const titleById = new Map(titles.map((t) => [t.data.id, mapTitleDoc(t.data)]));

    return events
      .map((e) => e.data)
      .sort((a, b) => {
        if (a.event_date !== b.event_date) return a.event_date.localeCompare(b.event_date);
        const ta = a.event_time ?? '99:99';
        const tb = b.event_time ?? '99:99';
        if (ta !== tb) return ta.localeCompare(tb);
        return a.id - b.id;
      })
      .map((e) => ({
        id: e.id,
        calendar_scope: e.calendar_scope === 'auction' ? 'auction' : 'personal',
        source_kind: e.source_kind ?? null,
        event_date: e.event_date,
        event_time: e.event_time ?? null,
        title: e.title,
        title_id: e.title_id ?? null,
        description: e.description ?? null,
        created_by_user_id: e.created_by_user_id,
        created_by_username: e.created_by_username,
        created_at: e.created_at,
        linked_title: e.title_id ? titleById.get(e.title_id) ?? null : null,
      }));
  },

  async createCalendarEvent(payload: {
    calendar_scope?: CalendarScope;
    source_kind?: CalendarSourceKind;
    event_date: string;
    event_time?: string;
    title?: string;
    title_id?: number;
    tmdb_id?: number;
    igdb_id?: number;
    media_type?: 'movie' | 'tv' | 'game';
    description?: string;
  }): Promise<CalendarEventDTO> {
    const fbUser = requireFirebaseUser();
    const { data: me } = await getCurrentMemberRecord();

    const calendarScope: CalendarScope =
      payload.calendar_scope === 'auction' ? 'auction' : 'personal';

    if (calendarScope === 'auction') {
      assertPremiumOrAdmin(me);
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

    const [events, titles] = await Promise.all([
      fetchClubCollection<CalendarEventDoc>('calendar_events', 500),
      fetchClubCollection<TitleDoc>('titles', 500),
    ]);

    let linkedTitle: WithDocId<TitleDoc> | null = null;
    let newTitleWrite: { docId: string; payload: Record<string, unknown> } | null = null;

    if (
      (payload.title_id !== undefined && payload.title_id !== null) ||
      (typeof payload.tmdb_id === 'number' && payload.tmdb_id > 0) ||
      (typeof payload.igdb_id === 'number' && payload.igdb_id > 0)
    ) {
      const resolved = await resolveTitleForWrite(titles, fbUser.uid, {
        title_id: payload.title_id,
        tmdb_id: payload.tmdb_id,
        igdb_id: payload.igdb_id,
        media_type: payload.media_type,
      });
      linkedTitle = resolved.title;
      if (resolved.isNewTitle && resolved.newTitlePayload) {
        newTitleWrite = {
          docId: resolved.title.docId,
          payload: resolved.newTitlePayload,
        };
      }
    }

    const rawTitle = typeof payload.title === 'string' ? payload.title.trim() : '';
    const finalTitle = (rawTitle || linkedTitle?.data.name || '').slice(0, 160);
    if (!finalTitle) {
      throw new ApiError(400, 'Укажите название события или выберите тайтл.');
    }

    const nowStr = nowSqlTimestamp();
    const { id: eventId, docId: eventDocId } = allocateId(
      'cal',
      events.map((e) => e.data.id)
    );

    const newEvent: CalendarEventDoc & {
      calendar_scope: CalendarScope;
      source_kind: CalendarSourceKind | null;
    } = {
      id: eventId,
      calendar_scope: calendarScope,
      source_kind: sourceKind,
      event_date: eventDate,
      event_time: eventTime,
      title: finalTitle,
      title_id: linkedTitle?.data.id ?? null,
      titleDocId: linkedTitle?.docId ?? null,
      description,
      created_by_user_id: me.id,
      created_by_username: me.username,
      ownerUid: fbUser.uid,
      visibility: 'club',
      created_at: nowStr,
    };

    const batch = writeBatch(db);
    if (newTitleWrite) {
      batch.set(doc(db, 'titles', newTitleWrite.docId), newTitleWrite.payload);
    }
    batch.set(doc(db, 'calendar_events', eventDocId), {
      ...newEvent,
      createdAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `calendar_events/${eventDocId}`);
    }

    return {
      id: newEvent.id,
      calendar_scope: newEvent.calendar_scope,
      source_kind: newEvent.source_kind,
      event_date: newEvent.event_date,
      event_time: newEvent.event_time,
      title: newEvent.title,
      title_id: newEvent.title_id,
      description: newEvent.description,
      created_by_user_id: newEvent.created_by_user_id,
      created_by_username: newEvent.created_by_username,
      created_at: newEvent.created_at,
      linked_title: linkedTitle ? mapTitleDoc(linkedTitle.data) : null,
    };
  },

  async deleteCalendarEvent(eventId: number): Promise<{ ok: boolean }> {
    const { data: me } = await getCurrentMemberRecord();
    const events = await fetchClubCollection<CalendarEventDoc>('calendar_events', 500);
    const target = events.find((e) => e.data.id === eventId);
    if (!target) throw new ApiError(404, 'Событие календаря не найдено.');

    const targetScope: CalendarScope =
      target.data.calendar_scope === 'auction' ? 'auction' : 'personal';
    if (me.role !== 'admin') {
      if (targetScope === 'auction') {
        assertPremiumOrAdmin(me);
      }
      if (target.data.created_by_user_id !== me.id) {
        throw new ApiError(403, 'Удалить событие может только его автор или администратор.');
      }
    }

    try {
      await deleteDoc(doc(db, 'calendar_events', target.docId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `calendar_events/${target.docId}`);
    }
    return { ok: true };
  },

  // ── Admin Endpoints ─────────────────────────────────────────────────────────

  async listAdminTransactions(): Promise<CoinTransactionDTO[]> {
    const { data: me } = await getCurrentMemberRecord();
    assertAdmin(me);

    try {
      const q = query(collection(db, 'coin_transactions'), limit(300));
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => d.data() as CoinTransactionDoc)
        .sort((a, b) => b.id - a.id)
        .map((tx) => ({
          id: tx.id,
          user_id: tx.user_id,
          username: tx.username,
          amount: tx.amount,
          reason: tx.reason,
          related_lot_id: tx.related_lot_id ?? null,
          related_catalog_item_id: tx.related_catalog_item_id ?? null,
          related_title_name: tx.related_title_name ?? null,
          granted_date: tx.granted_date ?? null,
          created_at: tx.created_at,
        }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'coin_transactions');
    }
  },

  async listAdminUsers(): Promise<UserDTO[]> {
    const { data: me } = await getCurrentMemberRecord();
    assertAdmin(me);

    const members = await fetchClubCollection<MemberDoc>('club_members', 300);
    return members
      .map((m) => m.data)
      .sort((a, b) => a.id - b.id)
      .map((m) => mapMemberToUserDTO(m));
  },

  async updateAdminUser(
    userId: number,
    updates: { role?: 'user' | 'premium'; premium_active?: boolean }
  ): Promise<UserDTO> {
    const { data: me } = await getCurrentMemberRecord();
    assertAdmin(me);

    const members = await fetchClubCollection<MemberDoc>('club_members', 300);
    const target = members.find((m) => m.data.id === userId);
    if (!target) throw new ApiError(404, 'Пользователь не найден.');
    if (target.data.role === 'admin') {
      throw new ApiError(400, 'Нельзя изменить роль администратора.');
    }

    const nextRole = updates.role !== undefined ? updates.role : target.data.role;
    const nextPremiumActive =
      updates.premium_active !== undefined
        ? Boolean(updates.premium_active)
        : nextRole === 'premium'
          ? true
          : target.data.premium_active;

    try {
      await updateDoc(doc(db, 'club_members', target.docId), {
        role: nextRole,
        premium_active: nextPremiumActive,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `club_members/${target.docId}`);
    }

    return mapMemberToUserDTO({
      ...target.data,
      role: nextRole,
      premium_active: nextPremiumActive,
    });
  },

  async adminGrantCoins(
    userId: number,
    amountInput: number
  ): Promise<{ user_id: number; coins_balance: number; amount: number }> {
    const { data: me } = await getCurrentMemberRecord();
    assertAdmin(me);

    const amount = Number(amountInput);
    if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 1000000) {
      throw new ApiError(400, 'Сумма начисления должна быть ненулевым целым числом.');
    }

    const members = await fetchClubCollection<MemberDoc>('club_members', 300);
    const target = members.find((m) => m.data.id === userId);
    if (!target) throw new ApiError(404, 'Пользователь не найден.');

    const nextBalance = target.data.coins_balance + amount;
    if (nextBalance < 0) {
      throw new ApiError(400, 'Баланс пользователя не может быть отрицательным.');
    }

    const nowStr = nowSqlTimestamp();
    const txId = Math.floor(Date.now() / 10) * 100 + Math.floor(Math.random() * 100);
    const txDocId = `tx_${txId}_${randomSuffix()}`;

    const batch = writeBatch(db);
    batch.update(doc(db, 'club_members', target.docId), {
      coins_balance: nextBalance,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'coin_transactions', txDocId), {
      id: txId,
      user_id: target.data.id,
      username: target.data.username,
      ownerUid: target.data.ownerUid,
      amount,
      reason: 'admin_grant',
      related_lot_id: null,
      related_catalog_item_id: null,
      related_title_name: null,
      granted_date: null,
      created_at: nowStr,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `club_members/${target.docId}/grant-coins`);
    }

    return {
      user_id: target.data.id,
      coins_balance: nextBalance,
      amount,
    };
  },

  // ── Site Appearance Settings (e.g., New Year Theme) ─────────────────────────

  async getSiteAppearanceSettings(): Promise<SiteAppearanceSettingsDTO> {
    if (!auth.currentUser) {
      return {
        new_year_theme_enabled: true,
        auction_launch_effect: 'black_hole',
        mascot_desktop_enabled: true,
        mascot_mobile_enabled: true,
        updated_by_username: null,
      };
    }
    const ref = doc(db, 'site_settings', 'appearance');
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        return {
          new_year_theme_enabled: true,
          auction_launch_effect: 'black_hole',
          mascot_desktop_enabled: true,
          mascot_mobile_enabled: true,
          updated_by_username: null,
        };
      }
      const data = snap.data() as {
        new_year_theme_enabled?: unknown;
        auction_launch_effect?: unknown;
        mascot_desktop_enabled?: unknown;
        mascot_mobile_enabled?: unknown;
        updated_by_username?: unknown;
      };
      return {
        new_year_theme_enabled:
          typeof data.new_year_theme_enabled === 'boolean' ? data.new_year_theme_enabled : true,
        auction_launch_effect:
          data.auction_launch_effect === 'shatter' ||
          data.auction_launch_effect === 'black_hole' ||
          data.auction_launch_effect === 'clapperboard'
            ? data.auction_launch_effect
            : 'black_hole',
        mascot_desktop_enabled:
          typeof data.mascot_desktop_enabled === 'boolean' ? data.mascot_desktop_enabled : true,
        mascot_mobile_enabled:
          typeof data.mascot_mobile_enabled === 'boolean' ? data.mascot_mobile_enabled : true,
        updated_by_username:
          typeof data.updated_by_username === 'string' ? data.updated_by_username : null,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, 'site_settings/appearance');
    }
  },

  subscribeSiteAppearanceSettings(
    onChange: (settings: SiteAppearanceSettingsDTO) => void
  ): () => void {
    if (!auth.currentUser) {
      return () => {};
    }
    const ref = doc(db, 'site_settings', 'appearance');
    return onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          onChange({
            new_year_theme_enabled: true,
            auction_launch_effect: 'black_hole',
            mascot_desktop_enabled: true,
            mascot_mobile_enabled: true,
            updated_by_username: null,
          });
          return;
        }
        const data = snap.data() as {
          new_year_theme_enabled?: unknown;
          auction_launch_effect?: unknown;
          mascot_desktop_enabled?: unknown;
          mascot_mobile_enabled?: unknown;
          updated_by_username?: unknown;
        };
        onChange({
          new_year_theme_enabled:
            typeof data.new_year_theme_enabled === 'boolean' ? data.new_year_theme_enabled : true,
          auction_launch_effect:
            data.auction_launch_effect === 'shatter' ||
            data.auction_launch_effect === 'black_hole' ||
            data.auction_launch_effect === 'clapperboard'
              ? data.auction_launch_effect
              : 'black_hole',
          mascot_desktop_enabled:
            typeof data.mascot_desktop_enabled === 'boolean' ? data.mascot_desktop_enabled : true,
          mascot_mobile_enabled:
            typeof data.mascot_mobile_enabled === 'boolean' ? data.mascot_mobile_enabled : true,
          updated_by_username:
            typeof data.updated_by_username === 'string' ? data.updated_by_username : null,
        });
      },
      (err) => {
        if (!auth.currentUser && err?.code === 'permission-denied') {
          return;
        }
        console.error('Firestore Error (site_settings/appearance):', err);
      }
    );
  },

  async updateSiteAppearanceSettings(
    payload:
      | boolean
      | {
          new_year_theme_enabled?: boolean;
          auction_launch_effect?: 'shatter' | 'black_hole' | 'clapperboard';
          mascot_desktop_enabled?: boolean;
          mascot_mobile_enabled?: boolean;
        }
  ): Promise<SiteAppearanceSettingsDTO> {
    const fbUser = requireFirebaseUser();
    const { data: me } = await getCurrentMemberRecord();
    assertAdmin(me);

    const updates: Record<string, unknown> =
      typeof payload === 'boolean' ? { new_year_theme_enabled: payload } : { ...payload };
    const ref = doc(db, 'site_settings', 'appearance');
    const safeUsername = me.username.trim().slice(0, 64) || 'Admin';

    let finalTheme = true;
    let finalEffect: 'shatter' | 'black_hole' | 'clapperboard' = 'black_hole';
    let finalMascotDesktop = true;
    let finalMascotMobile = true;

    try {
      const existingSnap = await getDoc(ref);
      const existingData = existingSnap.exists()
        ? (existingSnap.data() as {
            new_year_theme_enabled?: unknown;
            auction_launch_effect?: unknown;
            mascot_desktop_enabled?: unknown;
            mascot_mobile_enabled?: unknown;
          })
        : {};
      finalTheme =
        typeof updates.new_year_theme_enabled === 'boolean'
          ? updates.new_year_theme_enabled
          : typeof existingData.new_year_theme_enabled === 'boolean'
            ? existingData.new_year_theme_enabled
            : true;
      finalEffect =
        updates.auction_launch_effect === 'shatter' ||
        updates.auction_launch_effect === 'black_hole' ||
        updates.auction_launch_effect === 'clapperboard'
          ? updates.auction_launch_effect
          : existingData.auction_launch_effect === 'shatter' ||
              existingData.auction_launch_effect === 'black_hole' ||
              existingData.auction_launch_effect === 'clapperboard'
            ? existingData.auction_launch_effect
            : 'black_hole';
      finalMascotDesktop =
        typeof updates.mascot_desktop_enabled === 'boolean'
          ? updates.mascot_desktop_enabled
          : typeof existingData.mascot_desktop_enabled === 'boolean'
            ? existingData.mascot_desktop_enabled
            : true;
      finalMascotMobile =
        typeof updates.mascot_mobile_enabled === 'boolean'
          ? updates.mascot_mobile_enabled
          : typeof existingData.mascot_mobile_enabled === 'boolean'
            ? existingData.mascot_mobile_enabled
            : true;

      if (existingSnap.exists()) {
        await updateDoc(ref, {
          new_year_theme_enabled: finalTheme,
          auction_launch_effect: finalEffect,
          mascot_desktop_enabled: finalMascotDesktop,
          mascot_mobile_enabled: finalMascotMobile,
          updated_by_uid: fbUser.uid,
          updated_by_username: safeUsername,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          new_year_theme_enabled: finalTheme,
          auction_launch_effect: finalEffect,
          mascot_desktop_enabled: finalMascotDesktop,
          mascot_mobile_enabled: finalMascotMobile,
          updated_by_uid: fbUser.uid,
          updated_by_username: safeUsername,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'site_settings/appearance');
    }

    return {
      new_year_theme_enabled: finalTheme,
      auction_launch_effect: finalEffect,
      mascot_desktop_enabled: finalMascotDesktop,
      mascot_mobile_enabled: finalMascotMobile,
      updated_by_username: safeUsername,
    };
  },
};
