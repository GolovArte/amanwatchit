import type { AuctionType } from './auctionModes';

export * from './auctionModes';
export * from './minigames';
export * from './shop';
export * from './den';
export * from './idleRpg';
export * from './nyQuest';

export type UserRole = 'user' | 'premium' | 'admin';

export type TitleCategory =
  | 'movie'
  | 'series'
  | 'cartoon'
  | 'anime'
  | 'game'
  | 'manga'
  | 'comic'
  | 'other';

export type RequestStatus = 'pending' | 'approved' | 'rejected';

export type CatalogStatus = 'active' | 'archived';

export type AuctionStatus = 'draft' | 'active' | 'completed';

export type TransactionReason =
  | 'daily_bonus'
  | 'bet'
  | 'refund'
  | 'admin_grant'
  | 'minigame_reward'
  | 'watched_review_reward'
  | 'watched_milestone_bonus'
  | 'shop_purchase'
  | 'shop_sell'
  | 'inventory_passive_bonus'
  | 'item_trade'
  | 'news_like_reward'
  | 'year_recap_fill_reward'
  | 'year_recap_view_reward'
  | 'ny_quest_reward'
  | 'retro_playtime'
  | 'retro_challenge';

export type SpinStatus = 'pending' | 'completed';

export interface UserDTO {
  id: number;
  username: string;
  role: UserRole;
  premium_active: boolean;
  coins_balance: number;
  is_active: boolean;
  created_at: string;
  daily_bonus_claimed_today?: boolean;
  daily_coins_amount?: number;
  terms_accepted?: boolean;
  news_post_terms_accepted?: boolean;
  new_year_theme_enabled?: boolean;
  last_seen_release_id?: string | null;
  acknowledged_release_ids?: string[];
  can_post_news?: boolean;
  passive_bonus_require_prev_day_visit?: boolean;
}

export interface AdminPasswordResetResponseDTO {
  user: UserDTO;
  temporary_password: string;
  revoked_sessions: number;
}

export function hasActivePremiumPrivileges(user: UserDTO | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return user.role === 'premium' && user.premium_active;
}

export function canUserPostNews(user: UserDTO | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return Boolean(user.can_post_news);
}

export interface TitleSeasonDTO {
  season_number: number;
  name: string;
  episode_count: number;
}

export interface TitleDTO {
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
  authors?: string[];
  last_volume?: string | null;
  last_chapter?: string | null;
  publication_status?: string | null;
  genres: string[];
  platforms?: string[];
  seasons: TitleSeasonDTO[];
  created_at: string;
  updated_at: string;
}

export interface TmdbSearchResultDTO {
  tmdb_id: number;
  media_type: 'movie' | 'tv';
  name: string;
  original_name: string | null;
  overview: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  release_date: string | null;
  tmdb_rating: number | null;
  genre_ids: number[];
  genres: string[];
}

export interface IgdbSearchResultDTO {
  igdb_id: number;
  media_type: 'game';
  name: string;
  original_name: string | null;
  overview: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  release_date: string | null;
  igdb_rating: number | null;
  genres: string[];
  platforms: string[];
  igdb_url: string | null;
  steam_url: string | null;
}

export interface MangaDexSearchResultDTO {
  mangadex_id: string;
  media_type: 'manga';
  name: string;
  original_name: string | null;
  overview: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  release_date: string | null;
  genres: string[];
  authors: string[];
  publication_status: string | null;
  content_rating: string | null;
  last_volume: string | null;
  last_chapter: string | null;
  mangadex_url: string;
}

export interface ComicVineSearchResultDTO {
  comicvine_id: number;
  media_type: 'comic';
  name: string;
  original_name: string | null;
  overview: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  release_date: string | null;
  publisher: string | null;
  total_issues: number | null;
  comicvine_url: string | null;
}

export function isGameEntry(
  category?: TitleCategory | string | null,
  title?: Pick<TitleDTO, 'media_type' | 'igdb_id'> | null
): boolean {
  if (category === 'game') return true;
  if (title?.media_type === 'game') return true;
  if (typeof title?.igdb_id === 'number' && title.igdb_id > 0) return true;
  return false;
}

export function isMangaEntry(
  category?: TitleCategory | string | null,
  title?: Pick<TitleDTO, 'media_type' | 'mangadex_id'> | null
): boolean {
  if (category === 'manga') return true;
  if (title?.media_type === 'manga') return true;
  if (typeof title?.mangadex_id === 'string' && title.mangadex_id.trim().length > 0) return true;
  return false;
}

export function isComicEntry(
  category?: TitleCategory | string | null,
  title?: Pick<TitleDTO, 'media_type' | 'comicvine_id'> | null
): boolean {
  if (category === 'comic') return true;
  if (title?.media_type === 'comic') return true;
  if (typeof title?.comicvine_id === 'number' && title.comicvine_id > 0) return true;
  return false;
}

export function isReadingEntry(
  category?: TitleCategory | string | null,
  title?: Pick<TitleDTO, 'media_type' | 'mangadex_id' | 'comicvine_id'> | null
): boolean {
  return isMangaEntry(category, title) || isComicEntry(category, title);
}

export function getMediaDomainForEntry(
  category?: TitleCategory | string | null,
  title?: Pick<TitleDTO, 'media_type' | 'igdb_id' | 'mangadex_id' | 'comicvine_id'> | null
): WatchedMediaDomain {
  if (isGameEntry(category, title)) return 'game';
  if (isReadingEntry(category, title)) return 'reading';
  return 'video';
}

export interface TitleRequestDTO {
  id: number;
  title_id: number;
  proposed_by_user_id: number;
  proposed_by_username: string;
  status: RequestStatus;
  created_at: string;
  title: TitleDTO;
}

export interface CatalogItemDTO {
  id: number;
  title_id: number;
  category: TitleCategory;
  coins_total: number;
  status: CatalogStatus;
  added_by_user_id: number;
  added_by_username: string;
  created_at: string;
  my_bet_total: number;
  locked_in_auction_id: number | null;
  has_won?: boolean;
  win_count?: number;
  title: TitleDTO;
}

export interface WinnerDTO {
  spin_id: number;
  auction_id: number;
  auction_name: string;
  auction_type: AuctionType;
  catalog_item_id: number;
  category: TitleCategory;
  coins_total: number;
  admin_bonus_weight: number;
  effective_weight: number;
  total_weight: number;
  probability: number;
  initial_lots_count: number;
  rounds_count: number;
  elimination_history: EliminationHistoryEntryDTO[];
  won_at: string;
  created_by_admin_username: string;
  seed_hash: string;
  is_currently_in_lots: boolean;
  active_catalog_item_id: number | null;
  title_win_count: number;
  title: TitleDTO;
}

export type TitleLotStatus = 'none' | 'in_lots' | 'winner';

export interface SiteCatalogTitleDTO {
  id: number;
  title: TitleDTO;
  category: TitleCategory;
  lot_status: TitleLotStatus;
  coins_total: number;
  catalog_item_id: number | null;
  win_count: number;
}

export type WatchStatus = 'watched' | 'watching' | 'plan_to_watch';

export const WATCH_STATUS_LABELS: Record<WatchStatus, string> = {
  watched: 'Просмотрено',
  watching: 'Смотрю',
  plan_to_watch: 'Запланировано',
};

export const GAME_STATUS_LABELS: Record<WatchStatus, string> = {
  watched: 'Пройдено',
  watching: 'Играю',
  plan_to_watch: 'Запланировано',
};

export const READING_STATUS_LABELS: Record<WatchStatus, string> = {
  watched: 'Прочитано',
  watching: 'Читаю',
  plan_to_watch: 'Запланировано',
};

export function getWatchStatusLabel(
  status: WatchStatus,
  domainOrIsGame: boolean | WatchedMediaDomain = false
): string {
  if (domainOrIsGame === true || domainOrIsGame === 'game') {
    return GAME_STATUS_LABELS[status];
  }
  if (domainOrIsGame === 'reading') {
    return READING_STATUS_LABELS[status];
  }
  return WATCH_STATUS_LABELS[status];
}

export interface WatchedReviewRewardSettingsDTO {
  enabled: boolean;
  min_review_length: number;
  coins_per_review: number;
  milestone_every: number;
  milestone_bonus_coins: number;
  updated_by_username: string | null;
  updated_at: string | null;
}

export interface WatchedReviewRewardAwardDTO {
  coins_awarded: number;
  review_coins: number;
  milestone_bonus_coins: number;
  milestone_reached: number | null;
  rewarded_reviews_count: number;
  next_milestone_at: number | null;
  coins_balance: number;
  watch_status?: WatchStatus;
}

export interface WatchedReviewRewardProgressDTO {
  settings: WatchedReviewRewardSettingsDTO;
  rewarded_reviews_count: number;
  rewarded_title_ids: number[];
  milestone_title_ids?: number[];
  current_milestone_progress: number;
  reviews_until_milestone: number;
  next_milestone_at: number | null;
  total_coins_earned: number;
  coins_balance?: number;
  newly_awarded_coins?: number;
  newly_awarded_reviews?: number;
}

export interface WatchedEntryDTO {
  id: number;
  title_id: number | null;
  name: string;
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
  reviews_count: number;
  lot_status: TitleLotStatus;
  title: TitleDTO | null;
  reward?: WatchedReviewRewardAwardDTO | null;
}

export type WatchedMediaDomain = 'video' | 'game' | 'reading';

export type WatchedCollectionSortOrder = 'release_asc' | 'release_desc';

export interface WatchedCollectionDTO {
  id: number;
  user_id: number;
  username: string;
  media_domain: WatchedMediaDomain;
  name: string;
  rating: number | null;
  notes: string | null;
  sort_order: WatchedCollectionSortOrder;
  entry_ids: number[];
  created_at: string;
  updated_at: string;
}

export interface WatchedUserSummaryDTO {
  id: number;
  username: string;
  role: UserRole;
  watched_count: number;
  watching_count: number;
  plan_to_watch_count: number;
}

export type WatchRecommendationKind = 'youtube' | 'blogger' | 'stream' | 'other';

export const WATCH_RECOMMENDATION_KIND_LABELS: Record<WatchRecommendationKind, string> = {
  youtube: 'YouTube видео',
  blogger: 'Блогер / канал',
  stream: 'Стрим',
  other: 'Прочее',
};

export interface YouTubePreviewDTO {
  is_youtube: boolean;
  url: string;
  youtube_video_id: string | null;
  suggested_kind: WatchRecommendationKind;
  title: string | null;
  description: string | null;
  thumbnail_url: string | null;
  channel_name: string | null;
  channel_url: string | null;
  duration_seconds: number | null;
  view_count: number | null;
  published_at: string | null;
  is_live: boolean;
}

export interface WatchRecommendationDTO {
  id: number;
  kind: WatchRecommendationKind;
  url: string;
  title: string;
  description: string | null;
  comment: string | null;
  thumbnail_url: string | null;
  channel_name: string | null;
  channel_url: string | null;
  youtube_video_id: string | null;
  duration_seconds: number | null;
  view_count: number | null;
  published_at: string | null;
  likes_count: number;
  liked_by_me: boolean;
  added_by_user_id: number;
  added_by_username: string;
  created_at: string;
  updated_at: string;
}

export type CalendarScope = 'personal' | 'auction';

export type CalendarSourceKind = 'personal' | 'winner' | 'lot';

export interface CalendarEventDTO {
  id: number;
  calendar_scope: CalendarScope;
  source_kind: CalendarSourceKind | null;
  event_date: string;
  event_time: string | null;
  title: string;
  title_id: number | null;
  description: string | null;
  created_by_user_id: number;
  created_by_username: string;
  created_at: string;
  linked_title: TitleDTO | null;
}

export interface LotBetDTO {
  id: number;
  auction_id: number | null;
  catalog_item_id: number;
  lot_id: number | null;
  user_id: number;
  username: string;
  amount: number;
  is_lucky?: boolean;
  staked_amount?: number | null;
  luck_multiplier?: number | null;
  created_at: string;
  title_name?: string;
}

export const LUCKY_MULTIPLIERS = [0, 0.5, 0.75, 1, 2, 3, 4] as const;

export type LuckyMultiplier = (typeof LUCKY_MULTIPLIERS)[number];

/**
 * Symmetric bell-curve (normal-like) probability weights summing to 100:
 * ×1 most frequent (36%), ×0.75 & ×2 moderate (20% each),
 * ×0.5 & ×3 rare (9% each), ×0 & ×4 very rare (3% each).
 */
export const LUCKY_MULTIPLIER_WEIGHTS: ReadonlyArray<{
  multiplier: LuckyMultiplier;
  weight: number;
}> = [
  { multiplier: 0, weight: 3 },
  { multiplier: 0.5, weight: 9 },
  { multiplier: 0.75, weight: 20 },
  { multiplier: 1, weight: 36 },
  { multiplier: 2, weight: 20 },
  { multiplier: 3, weight: 9 },
  { multiplier: 4, weight: 3 },
];

export const LUCKY_TOTAL_WEIGHT = LUCKY_MULTIPLIER_WEIGHTS.reduce(
  (sum, entry) => sum + entry.weight,
  0
);

export function pickWeightedLuckyMultiplier(roll: number): LuckyMultiplier {
  const normalized = ((roll % LUCKY_TOTAL_WEIGHT) + LUCKY_TOTAL_WEIGHT) % LUCKY_TOTAL_WEIGHT;
  let cursor = 0;
  for (const entry of LUCKY_MULTIPLIER_WEIGHTS) {
    cursor += entry.weight;
    if (normalized < cursor) {
      return entry.multiplier;
    }
  }
  return 1;
}

export interface LuckyBetRollDTO {
  lucky: boolean;
  staked_amount: number;
  multiplier: LuckyMultiplier;
  final_amount: number;
}

export interface LuckyBetMultiplierStatDTO {
  multiplier: LuckyMultiplier;
  count: number;
  staked_sum: number;
  effective_sum: number;
}

export interface LuckyBetStatsDTO {
  total_bets: number;
  total_staked: number;
  total_effective: number;
  multipliers: LuckyBetMultiplierStatDTO[];
}

export interface PlaceBetResponseDTO {
  catalog_item: CatalogItemDTO;
  coins_balance: number;
  bet: LotBetDTO | null;
  lucky_roll?: LuckyBetRollDTO;
}

export interface CoinTransactionDTO {
  id: number;
  user_id: number;
  username?: string;
  amount: number;
  reason: TransactionReason;
  related_lot_id: number | null;
  related_catalog_item_id: number | null;
  related_title_name?: string | null;
  related_game_id?: string | null;
  related_game_title?: string | null;
  related_shop_item_id?: string | null;
  related_shop_item_name?: string | null;
  related_news_post_id?: number | null;
  related_news_post_title?: string | null;
  granted_date: string | null;
  created_at: string;
}

export interface AuctionLotDTO {
  id: number;
  auction_id: number;
  catalog_item_id: number;
  category: TitleCategory;
  coins_total: number;
  admin_bonus_weight: number;
  effective_weight: number;
  probability: number;
  wheel_weight?: number;
  wheel_probability?: number;
  elimination_order?: number | null;
  eliminated_at?: string | null;
  is_active: boolean;
  is_mandatory_min: boolean;
  created_at: string;
  title: TitleDTO;
}

export interface EliminationHistoryEntryDTO {
  round_number: number;
  lot_id: number;
  title_name: string;
  category: TitleCategory;
  coins_total: number;
  effective_weight: number;
  initial_probability: number | null;
  elimination_probability: number | null;
  remaining_after: number;
  eliminated_at: string | null;
}

export interface SpinSectorSnapshot {
  lot_id: number;
  catalog_item_id: number;
  title_id: number;
  title_name: string;
  poster_url: string | null;
  category: TitleCategory;
  coins_total: number;
  admin_bonus_weight: number;
  effective_weight: number;
  wheel_weight?: number;
  probability: number;
  start_angle: number;
  end_angle: number;
}

export interface SpinResultPayload {
  sectors: SpinSectorSnapshot[];
  roll_value: number;
  target_angle: number;
  winner: SpinSectorSnapshot | null;
  eliminated?: SpinSectorSnapshot | null;
  picked?: SpinSectorSnapshot | null;
  remaining_count?: number;
  round_number?: number;
  rounds_count?: number;
  initial_total_weight?: number;
  initial_lots_count?: number;
  winner_initial_probability?: number;
  auction_type?: AuctionType;
}

export interface AuctionSpinRoundDTO {
  id: number;
  auction_id: number;
  round_number: number;
  auction_type: AuctionType;
  created_by_admin_id: number;
  created_by_admin_username?: string;
  total_weight: number;
  seed_hash: string;
  seed: string;
  picked_lot_id: number;
  eliminated_lot_id: number | null;
  eliminated_title_name: string | null;
  eliminated_poster_url: string | null;
  eliminated_category: TitleCategory | null;
  winner_lot_id: number | null;
  winner_title_name: string | null;
  winner_poster_url: string | null;
  winner_category: TitleCategory | null;
  remaining_lots_count: number;
  is_final: boolean;
  result_payload: SpinResultPayload;
  created_at: string;
}

export interface SpinResultDTO {
  id: number;
  auction_id: number;
  auction_name?: string;
  auction_type?: AuctionType;
  round_id?: number;
  round_number?: number;
  rounds_count?: number;
  is_final?: boolean;
  remaining_lots_count?: number;
  initial_total_weight?: number;
  initial_lots_count?: number;
  winner_initial_probability?: number;
  elimination_history?: EliminationHistoryEntryDTO[];
  created_by_admin_id: number;
  created_by_admin_username?: string;
  status: SpinStatus;
  total_weight: number;
  seed_hash: string;
  seed: string;
  winner_lot_id: number;
  winner_title_name: string;
  winner_poster_url: string | null;
  winner_category: TitleCategory;
  eliminated_lot_id?: number | null;
  eliminated_title_name?: string | null;
  eliminated_poster_url?: string | null;
  eliminated_category?: TitleCategory | null;
  result_payload: {
    sectors: SpinSectorSnapshot[];
    roll_value: number;
    target_angle: number;
    winner: SpinSectorSnapshot;
    eliminated?: SpinSectorSnapshot | null;
    picked?: SpinSectorSnapshot | null;
    remaining_count?: number;
    round_number?: number;
    rounds_count?: number;
    initial_total_weight?: number;
    initial_lots_count?: number;
    winner_initial_probability?: number;
    auction_type?: AuctionType;
  };
  created_at: string;
  completed_at: string | null;
}

export interface SpinEliminationStepDTO {
  id: number;
  round_id: number;
  round_number: number;
  auction_id: number;
  auction_name?: string;
  auction_type: AuctionType;
  is_final: false;
  remaining_lots_count: number;
  created_by_admin_id: number;
  created_by_admin_username?: string;
  status: SpinStatus;
  total_weight: number;
  seed_hash: string;
  seed: string;
  eliminated_lot_id: number;
  eliminated_title_name: string;
  eliminated_poster_url: string | null;
  eliminated_category: TitleCategory;
  winner_lot_id: null;
  winner_title_name: null;
  winner_poster_url: null;
  winner_category: null;
  result_payload: SpinResultPayload;
  created_at: string;
  completed_at: null;
}

export type SpinStepResultDTO = SpinResultDTO | SpinEliminationStepDTO;

export function isFinalSpinResult(spin: SpinStepResultDTO): spin is SpinResultDTO {
  return spin.is_final !== false && spin.winner_lot_id !== null;
}

export interface AuctionDTO {
  id: number;
  name: string;
  auction_type: AuctionType;
  categories: TitleCategory[];
  status: AuctionStatus;
  created_by_admin_id: number;
  created_by_admin_username: string;
  created_at: string;
  completed_at: string | null;
  total_effective_weight: number;
  lots_count: number;
  remaining_lots_count?: number;
  eliminated_lots_count?: number;
  lots?: AuctionLotDTO[];
  rounds?: AuctionSpinRoundDTO[];
  mandatory_missing_catalog_item_ids?: number[];
  min_coins_threshold?: number | null;
  spin?: SpinResultDTO | null;
}

export function normalizeTitleCategory(category: TitleCategory): TitleCategory {
  return category === 'anime' ? 'cartoon' : category;
}

export const CATEGORY_LABELS: Record<TitleCategory, string> = {
  movie: 'Фильмы',
  series: 'Сериалы',
  cartoon: 'Мультфильмы / Аниме',
  anime: 'Мультфильмы / Аниме',
  game: 'Игры',
  manga: 'Манга',
  comic: 'Комиксы',
  other: 'Другое',
};

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  pending: 'На рассмотрении',
  approved: 'В лотах',
  rejected: 'Отклонена',
};

export const AUCTION_STATUS_LABELS: Record<AuctionStatus, string> = {
  draft: 'Черновик',
  active: 'Готов к запуску',
  completed: 'Завершён',
};

export const TRANSACTION_REASON_LABELS: Record<TransactionReason, string> = {
  daily_bonus: 'Ежедневный бонус',
  bet: 'Инвестиция в лот',
  refund: 'Возврат е-баллов',
  admin_grant: 'Начисление админа',
  minigame_reward: 'Награда за мини-игру',
  watched_review_reward: 'Награда за отзыв',
  watched_milestone_bonus: 'Бонус за серию отзывов',
  shop_purchase: 'Покупка в магазине',
  shop_sell: 'Продажа из инвентаря',
  inventory_passive_bonus: 'Пассивный бонус инвентаря',
  item_trade: 'Обмен предметами',
  news_like_reward: 'Лайк на пост в новостях',
  year_recap_fill_reward: 'Итоги года: все категории заполнены',
  year_recap_view_reward: 'Итоги года: просмотр итогов участников',
  ny_quest_reward: 'Новогодний квест: возвращение Снежка',
  retro_playtime: 'Ретро-эмулятор: активная игра',
  retro_challenge: 'Ретро-эмулятор: испытание',
};

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  user: 'Обычный',
  premium: 'Премиум',
  admin: 'Администратор',
};

export const VIDEO_AUCTION_CATEGORIES: TitleCategory[] = ['movie', 'series', 'cartoon', 'anime'];
export const GAME_AUCTION_CATEGORIES: TitleCategory[] = ['game'];
export const READING_AUCTION_CATEGORIES: TitleCategory[] = ['manga', 'comic'];
export const ALL_AUCTION_CATEGORIES: TitleCategory[] = [
  'movie',
  'series',
  'cartoon',
  'anime',
  'game',
  'manga',
  'comic',
];

export function getAuctionContentFlags(categories: TitleCategory[]): {
  video: boolean;
  games: boolean;
  reading: boolean;
} {
  if (!Array.isArray(categories) || categories.length === 0) {
    return { video: true, games: true, reading: true };
  }
  const set = new Set(categories);
  const video = VIDEO_AUCTION_CATEGORIES.some((c) => set.has(c));
  const games = set.has('game');
  const reading = READING_AUCTION_CATEGORIES.some((c) => set.has(c));
  return { video, games, reading };
}

export function buildAuctionCategoriesFromFlags(
  video: boolean,
  games: boolean,
  reading = false
): TitleCategory[] {
  const result: TitleCategory[] = [];
  if (video) result.push(...VIDEO_AUCTION_CATEGORIES);
  if (games) result.push(...GAME_AUCTION_CATEGORIES);
  if (reading) result.push(...READING_AUCTION_CATEGORIES);
  return result;
}

export function isCategoryAllowedInAuction(
  category: TitleCategory,
  auctionCategories: TitleCategory[]
): boolean {
  if (!Array.isArray(auctionCategories) || auctionCategories.length === 0) {
    return true;
  }
  const flags = getAuctionContentFlags(auctionCategories);
  if (flags.video && flags.games && flags.reading) {
    return true;
  }
  return auctionCategories.includes(category);
}

export function formatAuctionCategoriesLabel(categories: TitleCategory[]): string {
  if (!Array.isArray(categories) || categories.length === 0) {
    return 'Видео · Игры · Манга и комиксы';
  }
  const set = new Set(categories);
  const hasAllVideo = VIDEO_AUCTION_CATEGORIES.every((c) => set.has(c));
  const hasGames = set.has('game');
  const hasAllReading = READING_AUCTION_CATEGORIES.every((c) => set.has(c));

  if (hasAllVideo && hasGames && hasAllReading) {
    return 'Видео · Игры · Манга и комиксы';
  }

  const parts: string[] = [];
  let accountedCount = 0;

  if (hasAllVideo) {
    parts.push('Видео');
    accountedCount += VIDEO_AUCTION_CATEGORIES.length;
  }
  if (hasGames) {
    parts.push('Игры');
    accountedCount += 1;
  }
  if (hasAllReading) {
    parts.push('Манга и комиксы');
    accountedCount += READING_AUCTION_CATEGORIES.length;
  }

  if (parts.length > 0 && accountedCount === set.size) {
    if (parts.length === 1 && hasAllVideo) {
      return 'Видео (Фильмы · Сериалы · Мультфильмы / Аниме)';
    }
    return parts.join(' · ');
  }

  return Array.from(new Set(categories.map((c) => CATEGORY_LABELS[c]))).join(' · ');
}

export type AuctionLaunchEffectVariant = 'shatter' | 'black_hole' | 'clapperboard' | 'snezhok_drag';
export type AuctionLaunchEffect = AuctionLaunchEffectVariant | 'random';

export interface SiteAppearanceSettingsDTO {
  new_year_theme_enabled: boolean;
  auction_launch_effect: AuctionLaunchEffect;
  mascot_desktop_enabled: boolean;
  mascot_mobile_enabled: boolean;
  updated_by_username: string | null;
}

export interface AdminDailyVisitPointDTO {
  date_key: string;
  unique_users: number;
  total_hits: number;
}

export interface AdminOnlineUserDTO {
  user_id: number;
  username: string;
  role: UserRole;
  is_active: boolean;
  is_live_sse: boolean;
  connections_count: number;
  connected_since_at: string | null;
  last_seen_at: string | null;
  hits_today: number;
}

export interface AdminUserVisitRowDTO {
  user_id: number;
  username: string;
  role: UserRole;
  is_active: boolean;
  is_online: boolean;
  is_live_sse: boolean;
  last_seen_at: string | null;
  visits_days_7d: number;
  visits_days_30d: number;
  total_visit_days: number;
  hits_today: number;
  total_hits: number;
  created_at: string;
}

export interface AdminVisitStatsDTO {
  online_count: number;
  online_connections: number;
  guest_connections: number;
  unique_today: number;
  unique_7d: number;
  unique_30d: number;
  total_users: number;
  active_users: number;
  days: number;
  daily_series: AdminDailyVisitPointDTO[];
  online_users: AdminOnlineUserDTO[];
  users: AdminUserVisitRowDTO[];
  generated_at: string;
}

export interface OnlinePresenceUserDTO {
  user_id: number;
  username: string;
  role: UserRole;
  is_live_sse: boolean;
  connections_count: number;
  last_seen_at: string | null;
}

export interface OnlinePresenceDTO {
  online_count: number;
  online_connections: number;
  online_users: OnlinePresenceUserDTO[];
  generated_at: string;
}

export interface ShopAnnouncementDTO {
  id: number;
  message: string;
  is_active: boolean;
  created_by_user_id: number;
  created_by_username: string;
  created_at: string;
}

export interface SiteNotificationsDTO {
  trade_notification: {
    active: boolean;
    pending_count: number;
    latest_trade_id: number | null;
    sender_usernames: string[];
    message: string;
  };
  shop_notification: {
    active: boolean;
    announcement: ShopAnnouncementDTO | null;
  };
  news_comment_notification: {
    active: boolean;
    unread_count: number;
    latest_notification_id: number | null;
    latest_post_id: number | null;
    latest_kind: 'post_comment' | 'comment_reply' | null;
    unread_post_ids: number[];
    actor_usernames: string[];
    message: string;
  };
  inventory_grant_notification: {
    active: boolean;
    unread_count: number;
    latest_notification_id: number | null;
    latest_item_id: string | null;
    latest_item_name: string | null;
    latest_quantity: number;
    message: string;
  };
  year_recap_reveal_notification: {
    active: boolean;
    year: number | null;
    revealed_at: string | null;
    revealed_by_username: string | null;
    participants_count: number;
    entries_count: number;
  };
}

export interface NewsPostDTO {
  id: number;
  author_id: number;
  author_username: string;
  author_role: UserRole;
  title: string;
  body: string;
  image_urls: string[];
  censored_image_urls?: string[];
  is_pinned: boolean;
  collapsed_by_me?: boolean;
  likes_count: number;
  liked_by_me: boolean;
  liker_usernames?: string[];
  comments_count: number;
  views_count: number;
  viewer_usernames: string[];
  created_at: string;
  updated_at: string;
}

export interface NewsPostCommentDTO {
  id: number;
  post_id: number;
  parent_comment_id: number | null;
  author_id: number;
  author_username: string;
  author_role: UserRole;
  body: string;
  likes_count: number;
  liked_by_me: boolean;
  created_at: string;
}

export interface ToggleNewsCommentLikeResponseDTO {
  comment: NewsPostCommentDTO;
  liked: boolean;
  likes_count: number;
}

export interface NewsUnreadStatusDTO {
  unread_count: number;
  has_unread: boolean;
  total_posts_count?: number;
}

export interface MarkNewsViewsResponseDTO {
  marked_count: number;
  unread_count: number;
  has_unread: boolean;
  views_by_post: Record<
    number,
    {
      views_count: number;
      viewer_usernames: string[];
    }
  >;
}

export interface NewsSettingsDTO {
  max_images_per_post: number;
  coins_per_like: number;
  daily_like_reward_cap: number;
  updated_by_username: string | null;
  updated_at: string | null;
}

export interface ToggleNewsLikeResponseDTO {
  post: NewsPostDTO;
  liked: boolean;
  likes_count: number;
  coins_awarded: number;
}

export interface ToggleNewsCollapsedResponseDTO {
  post_id: number;
  collapsed: boolean;
}

export interface NewsImageUploadResponseDTO {
  id: string;
  url: string;
  content_type: string;
  size_bytes: number;
}

export type ShopImageUploadResponseDTO = NewsImageUploadResponseDTO;

export interface ImageStorageSectionStatsDTO {
  key: 'news' | 'shop' | 'den' | 'year_recap';
  label: string;
  total_count: number;
  optimized_count: number;
  pending_count: number;
  failed_count: number;
  webp_count: number;
  total_bytes: number;
}

export interface ImageOptimizationJobStatusDTO {
  running: boolean;
  phase: 'idle' | 'converting' | 'vacuuming';
  trigger: 'startup' | 'manual' | null;
  started_at: string | null;
  finished_at: string | null;
  total_candidates: number;
  processed_count: number;
  converted_count: number;
  skipped_count: number;
  failed_count: number;
  bytes_before: number;
  bytes_after: number;
  saved_bytes: number;
  vacuum_ran: boolean;
  db_bytes_before: number | null;
  db_bytes_after: number | null;
  last_error: string | null;
}

export interface ImageStorageStatsDTO {
  db_file_bytes: number;
  wal_file_bytes: number;
  reclaimable_bytes: number;
  total_images: number;
  optimized_images: number;
  pending_images: number;
  total_images_bytes: number;
  sections: ImageStorageSectionStatsDTO[];
  job: ImageOptimizationJobStatusDTO;
}

export interface StartImageOptimizationResponseDTO {
  started: boolean;
  status: ImageOptimizationJobStatusDTO;
}

export interface AudioStorageSectionStatsDTO {
  key: 'disk' | 'database';
  label: string;
  total_count: number;
  optimized_count: number;
  pending_count: number;
  failed_count: number;
  opus_count: number;
  total_bytes: number;
}

export interface AudioOptimizationJobStatusDTO {
  running: boolean;
  phase: 'idle' | 'converting' | 'vacuuming';
  trigger: 'startup' | 'manual' | null;
  started_at: string | null;
  finished_at: string | null;
  total_candidates: number;
  processed_count: number;
  converted_count: number;
  skipped_count: number;
  failed_count: number;
  bytes_before: number;
  bytes_after: number;
  saved_bytes: number;
  vacuum_ran: boolean;
  last_error: string | null;
}

export interface AudioStorageStatsDTO {
  ffmpeg_available: boolean;
  voice_bitrate_kbps: number;
  music_bitrate_kbps: number;
  total_files: number;
  optimized_files: number;
  pending_files: number;
  total_audio_bytes: number;
  sections: AudioStorageSectionStatsDTO[];
  job: AudioOptimizationJobStatusDTO;
}

export interface StartAudioOptimizationResponseDTO {
  started: boolean;
  status: AudioOptimizationJobStatusDTO;
}

// ---------------------------------------------------------------------------
// Club Year in Review ("Итоги года")
// ---------------------------------------------------------------------------

export type YearRecapCategory = 'movie' | 'series' | 'cartoon' | 'game' | 'reading';

export const YEAR_RECAP_CATEGORY_ORDER: YearRecapCategory[] = [
  'movie',
  'series',
  'cartoon',
  'game',
  'reading',
];

export const YEAR_RECAP_CATEGORY_LABELS: Record<YearRecapCategory, string> = {
  movie: 'Фильмы',
  series: 'Сериалы',
  cartoon: 'Мультфильмы / Аниме',
  game: 'Игры',
  reading: 'Манга / Комиксы',
};

export const YEAR_RECAP_CATEGORY_SHORT_LABELS: Record<YearRecapCategory, string> = {
  movie: 'Фильмы',
  series: 'Сериалы',
  cartoon: 'Мульты / Аниме',
  game: 'Игры',
  reading: 'Манга / Комиксы',
};

export const YEAR_RECAP_MAX_RANK = 5;
export const YEAR_RECAP_MAX_SLOTS = YEAR_RECAP_CATEGORY_ORDER.length * YEAR_RECAP_MAX_RANK;
export const YEAR_RECAP_FILL_REWARD_COINS = 1000;
export const YEAR_RECAP_VIEW_REWARD_COINS = 1000;

export type YearRecapRank = 1 | 2 | 3 | 4 | 5;
export type YearRecapRewardType = 'fill_all' | 'view_all';

export interface YearRecapYearDTO {
  year: number;
  is_revealed: boolean;
  revealed_at: string | null;
  revealed_by_username: string | null;
  created_at: string;
}

export interface YearRecapEntryDTO {
  id: number;
  year: number;
  user_id: number;
  category: YearRecapCategory;
  rank: YearRecapRank;
  club_title_id: number | null;
  title_name: string;
  release_year: number | null;
  cover_url: string | null;
  note: string | null;
  updated_at: string;
  is_watched?: boolean;
}

export interface YearRecapMemberProgressDTO {
  user_id: number;
  username: string;
  role: UserRole;
  total_filled: number;
  max_slots: number;
  category_counts: Record<YearRecapCategory, number>;
  partial_categories: Record<YearRecapCategory, boolean>;
  completed_categories_count: number;
  last_updated_at: string | null;
}

export interface YearRecapRewardGrantedDTO {
  reward_type: YearRecapRewardType;
  amount: number;
  coins_balance: number;
}

export interface YearRecapRewardsStatusDTO {
  fill_all: {
    reward_coins: number;
    completed_categories: number;
    total_categories: number;
    eligible: boolean;
    claimed: boolean;
    claimed_at: string | null;
  };
  view_all: {
    reward_coins: number;
    is_revealed: boolean;
    viewed_members: number;
    total_other_members: number;
    viewed_entries: number;
    total_other_entries: number;
    eligible: boolean;
    claimed: boolean;
    claimed_at: string | null;
  };
}

export interface YearRecapClubSummaryPickDTO {
  user_id: number;
  username: string;
  rank: YearRecapRank;
  note: string | null;
}

export interface YearRecapClubSummaryItemDTO {
  key: string;
  category: YearRecapCategory;
  club_title_id: number | null;
  title_name: string;
  release_year: number | null;
  cover_url: string | null;
  points: number;
  mentions: number;
  first_place_count: number;
  picks: YearRecapClubSummaryPickDTO[];
}

export interface YearRecapClubSummaryDTO {
  year: number;
  participants_count: number;
  total_entries_count: number;
  unique_titles_count: number;
  overall_top: YearRecapClubSummaryItemDTO[];
  by_category: Record<YearRecapCategory, YearRecapClubSummaryItemDTO[]>;
}

export interface YearRecapOverviewDTO {
  selected_year: YearRecapYearDTO;
  available_years: YearRecapYearDTO[];
  my_entries: YearRecapEntryDTO[];
  my_partial_categories: Record<YearRecapCategory, boolean>;
  members: YearRecapMemberProgressDTO[];
  can_view_others: boolean;
  member_entries: Record<number, YearRecapEntryDTO[]> | null;
  my_viewed_entries: Record<number, Record<YearRecapCategory, YearRecapRank[]>> | null;
  club_summary: YearRecapClubSummaryDTO | null;
  rewards: YearRecapRewardsStatusDTO;
}

export interface YearRecapCategoryPartialResultDTO {
  year: number;
  category: YearRecapCategory;
  allow_partial: boolean;
  rewards: YearRecapRewardsStatusDTO;
  reward_granted?: YearRecapRewardGrantedDTO | null;
}

export interface YearRecapRecordViewsResultDTO {
  year: number;
  target_user_id: number;
  category: YearRecapCategory;
  viewed_ranks: YearRecapRank[];
  rewards: YearRecapRewardsStatusDTO;
  reward_granted?: YearRecapRewardGrantedDTO | null;
}

export interface YearRecapClaimRewardResultDTO {
  granted: boolean;
  already_claimed: boolean;
  reward_type: YearRecapRewardType;
  amount: number;
  coins_balance: number;
  rewards: YearRecapRewardsStatusDTO;
}

export interface YearRecapClubTitleSearchResultDTO {
  club_title_id: number | null;
  title_name: string;
  original_name: string | null;
  category: YearRecapCategory;
  release_year: number | null;
  cover_url: string | null;
  source: 'watched' | 'catalog' | 'title' | 'tmdb' | 'igdb' | 'mangadex' | 'comicvine';
  user_rating: number | null;
  tmdb_id?: number | null;
  tmdb_media_type?: 'movie' | 'tv' | null;
  igdb_id?: number | null;
  mangadex_id?: string | null;
  comicvine_id?: number | null;
  is_watched?: boolean;
}

export interface YearRecapImageUploadResponseDTO {
  id: string;
  url: string;
  content_type: string;
  size_bytes: number;
}

export type RetroEmulatorCoreDTO =
  | 'nes'
  | 'snes'
  | 'segaMD'
  | 'gb'
  | 'gba'
  | 'n64'
  | 'psx'
  | 'fbneo'
  | 'segaSaturn';

export type RetroPlatformDTO =
  | 'NES'
  | 'SNES'
  | 'Sega Mega Drive'
  | 'Game Boy / Color'
  | 'GBA'
  | 'Nintendo 64'
  | 'PS1'
  | 'Neo Geo'
  | 'Capcom Arcade'
  | 'Sega Saturn';

export interface RetroGameDTO {
  id: string;
  gameId: number;
  title: string;
  platform: RetroPlatformDTO;
  core: RetroEmulatorCoreDTO;
  romPath: string;
  maxPlayers?: number;
  netplaySupported?: boolean;
  romSet?: string;
  coverName?: string;
  gameParentUrl?: string;
  cover?: string;
  biosPath?: string;
  sizeMB?: number;
  year?: number;
  description?: string;
  controls?: Record<string, string>;
  source: 'admin' | 'builtin';
  file_exists: boolean;
  created_at?: string;
}

export interface RetroRomUploadResponseDTO {
  rom_path: string;
  size_mb: number;
  original_name: string;
  auto_zipped: boolean;
  suggested_title: string;
}

export interface RetroCoverUploadResponseDTO {
  id: string;
  cover_url: string;
  content_type: string;
  size_bytes: number;
}

export interface RetroRewardsSettingsDTO {
  publicAccessEnabled: boolean;
  playtimeRewardsEnabled: boolean;
  playtimeIntervalMinutes: number;
  playtimeCoinsPerInterval: number;
  playtimeDailyCapCoins: number;
}

export interface RetroConfigDTO extends RetroRewardsSettingsDTO {
  retroPublicAccessEnabled: boolean;
  canAccessRetro: boolean;
  todayEarnedCoins: number;
}

export interface RetroPlaySessionStartDTO {
  sessionId: string;
  settings: RetroRewardsSettingsDTO;
  todayEarnedCoins: number;
  dailyCapCoins: number;
}

export interface RetroPlaySessionHeartbeatDTO {
  activeSeconds: number;
  coinsAwardedNow: number;
  sessionCoinsAwarded: number;
  todayEarnedCoins: number;
  dailyCapCoins: number;
  nextRewardInSeconds: number;
  credited: boolean;
  coinsBalance?: number;
}

export interface RetroPlaySessionEndDTO {
  ok: true;
  sessionId: string;
  status: 'ended';
}




