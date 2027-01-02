import type {
  AdminPasswordResetResponseDTO,
  AdminRpgPlayerDetailDTO,
  AdminRpgPlayerSummaryDTO,
  AdminRpgQuestRewardDTO,
  AdminRpgQuestRewardsResponseDTO,
  AdminShopGrantResponseDTO,
  AdminShopItemDTO,
  AdminVisitStatsDTO,
  OnlinePresenceDTO,
  AuctionDTO,
  AuctionType,
  CalendarEventDTO,
  CalendarScope,
  CalendarSourceKind,
  CastleBlackjackAction,
  CastleBlackjackResponseDTO,
  CastleDicePokerResponseDTO,
  CastleSlotsResponseDTO,
  CatalogItemDTO,
  ClaimPassiveBonusResponseDTO,
  CoinTransactionDTO,
  ComicVineSearchResultDTO,
  DenCustomImageUploadResponseDTO,
  DenFrameStyle,
  DenPlayerSummaryDTO,
  DenRoomViewDTO,
  DenSettingsDTO,
  DenStateDTO,
  EldoriaAudioUploadResponseDTO,
  EquipmentSlot,
  IdleRpgEntityType,
  IdleRpgFatigueSettingsDTO,
  IdleRpgStateDTO,
  IdleRpgWorldRegistryDTO,
  IgdbSearchResultDTO,
  AudioStorageStatsDTO,
  ImageStorageStatsDTO,
  StartAudioOptimizationResponseDTO,
  InventoryPassiveBonusStatusDTO,
  InventoryUserSummaryDTO,
  ItemTradeDTO,
  LotBetDTO,
  LuckyBetStatsDTO,
  MangaDexSearchResultDTO,
  MarkNewsViewsResponseDTO,
  AdminMiniGameDeleteResultDTO,
  AdminMiniGameRunsResponseDTO,
  MiniGameCheckpointPayload,
  MiniGameCheckpointResponseDTO,
  MiniGameConfigDTO,
  MiniGameRunResultDTO,
  MiniGameRunTelemetry,
  MiniGameSecurityEventDTO,
  MiniGameSessionStartDTO,
  MiniGameSummaryDTO,
  NewsImageUploadResponseDTO,
  NewsPostCommentDTO,
  NewsPostDTO,
  NewsSettingsDTO,
  NewsUnreadStatusDTO,
  MascotPresetId,
  NyQuestAdminOverviewDTO,
  NyQuestClaimResponseDTO,
  NyQuestSolveResponseDTO,
  NyQuestSpawnRequestDTO,
  NyQuestSpawnResponseDTO,
  NyQuestStateDTO,
  PlaceBetResponseDTO,
  QuestCheckOutcomeDTO,
  QuestCompletionRewardDTO,
  RpgBackstoryId,
  RpgHeroGender,
  RpgStarterClassId,
  Sector13BonusId,
  Sector13CampaignStateDTO,
  Sector13TotemId,
  ShopAnnouncementDTO,
  ShopCraftExecuteResponseDTO,
  ShopCraftIngredientInput,
  StartImageOptimizationResponseDTO,
  ShopCraftRecipeDTO,
  ShopImageUploadResponseDTO,
  ShopItemCategory,
  ShopItemDTO,
  ShopItemEffectType,
  ShopPurchaseResponseDTO,
  ShopSellResponseDTO,
  ShopUseItemResponseDTO,
  SiteAppearanceSettingsDTO,
  SiteCatalogTitleDTO,
  SiteNotificationsDTO,
  SpinResultDTO,
  SpinStepResultDTO,
  TavernPatronsResponseDTO,
  TitleCategory,
  TitleRequestDTO,
  TmdbSearchResultDTO,
  ToggleNewsCommentLikeResponseDTO,
  ToggleNewsCollapsedResponseDTO,
  ToggleNewsLikeResponseDTO,
  TradePartnerDTO,
  UserDTO,
  UserInventoryItemDTO,
  UserInventoryOverviewDTO,
  UserMiniGameCosmeticsDTO,
  WatchedCollectionDTO,
  WatchedEntryDTO,
  WatchedMediaDomain,
  WatchedReviewRewardProgressDTO,
  WatchedReviewRewardSettingsDTO,
  WatchedUserSummaryDTO,
  WatchRecommendationDTO,
  WatchRecommendationKind,
  WatchStatus,
  WinnerDTO,
  YearRecapCategory,
  YearRecapCategoryPartialResultDTO,
  YearRecapClaimRewardResultDTO,
  YearRecapClubTitleSearchResultDTO,
  YearRecapEntryDTO,
  YearRecapImageUploadResponseDTO,
  YearRecapOverviewDTO,
  YearRecapRank,
  YearRecapRecordViewsResultDTO,
  YearRecapRewardGrantedDTO,
  YearRecapRewardType,
  YearRecapYearDTO,
  YouTubePreviewDTO,
  RetroConfigDTO,
  RetroCoverUploadResponseDTO,
  RetroEmulatorCoreDTO,
  RetroGameDTO,
  RetroPlaySessionEndDTO,
  RetroPlaySessionHeartbeatDTO,
  RetroPlaySessionStartDTO,
  RetroPlatformDTO,
  RetroRewardsSettingsDTO,
  RetroRomUploadResponseDTO,
} from '../types';

export class ApiError extends Error {
  public readonly status: number;
  public readonly detail: string;
  public readonly softReject: boolean;

  constructor(status: number, detail: string, softReject = false) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.softReject = softReject;
  }
}

export interface SetupStatusResponse {
  needs_admin_setup: boolean;
  tmdb_configured: boolean;
  igdb_configured?: boolean;
  mangadex_configured?: boolean;
  comicvine_configured?: boolean;
  daily_coins_amount: number;
}

const API_BASE = '/api/v1';

const UNAUTHORIZED_IGNORED_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/register-premium',
  '/auth/setup-admin',
  '/auth/logout',
]);

type UnauthorizedHandler = () => void;
const unauthorizedHandlers = new Set<UnauthorizedHandler>();

export function registerUnauthorizedHandler(handler: UnauthorizedHandler): () => void {
  unauthorizedHandlers.add(handler);
  return () => {
    unauthorizedHandlers.delete(handler);
  };
}

function notifyUnauthorized(path: string): void {
  if (UNAUTHORIZED_IGNORED_PATHS.has(path)) {
    return;
  }
  for (const handler of unauthorizedHandlers) {
    try {
      handler();
    } catch {
      // Never let a listener exception break ApiError propagation
    }
  }
}

async function parseApiResponse<T>(
  response: Response,
  path: string,
  fallbackErrorPrefix: string
): Promise<T> {
  const contentType = response.headers.get('content-type') ?? '';
  let parsed: unknown = null;
  if (contentType.includes('application/json')) {
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    if (response.status === 401) {
      notifyUnauthorized(path);
    }
    const parsedDetail =
      parsed &&
      typeof parsed === 'object' &&
      'detail' in parsed &&
      typeof (parsed as { detail?: unknown }).detail === 'string' &&
      (parsed as { detail: string }).detail.trim().length > 0
        ? (parsed as { detail: string }).detail.trim()
        : null;
    if (response.status === 429) {
      throw new ApiError(
        429,
        parsedDetail ??
          'Слишком много запросов к серверу (Rate exceeded). Подождите 10–15 секунд и повторите.'
      );
    }
    const detail = parsedDetail ?? `${fallbackErrorPrefix} (HTTP ${response.status}).`;
    const softReject = Boolean(
      parsed &&
        typeof parsed === 'object' &&
        'soft_reject' in parsed &&
        (parsed as { soft_reject?: unknown }).soft_reject === true
    );
    throw new ApiError(response.status, detail, softReject);
  }

  return parsed as T;
}

async function uploadBinary<T>(
  path: string,
  file: File,
  options: {
    extraHeaders?: Record<string, string>;
    networkErrorMessage: string;
    fallbackErrorPrefix: string;
  }
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': file.type || 'application/octet-stream',
        'X-Requested-With': 'XMLHttpRequest',
        ...options.extraHeaders,
      },
      body: file,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(0, options.networkErrorMessage);
  }

  return parseApiResponse<T>(response, path, options.fallbackErrorPrefix);
}

async function requestJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
  } = {}
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (method !== 'GET') {
    headers['X-Requested-With'] = 'XMLHttpRequest';
  }

  let body: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(0, 'Не удалось подключиться к серверу. Проверьте соединение и повторите попытку.');
  }

  return parseApiResponse<T>(response, path, 'Ошибка запроса');
}

export const api = {
  getSetupStatus(): Promise<SetupStatusResponse> {
    return requestJson<SetupStatusResponse>('/auth/setup-status');
  },

  setupFirstAdmin(username: string, password: string): Promise<UserDTO> {
    return requestJson<UserDTO>('/auth/setup-admin', {
      method: 'POST',
      body: { username, password },
    });
  },

  register(username: string, password: string): Promise<UserDTO> {
    return requestJson<UserDTO>('/auth/register', {
      method: 'POST',
      body: { username, password },
    });
  },

  registerPremium(username: string, password: string): Promise<UserDTO> {
    return requestJson<UserDTO>('/auth/register-premium', {
      method: 'POST',
      body: { username, password },
    });
  },

  login(username: string, password: string): Promise<UserDTO> {
    return requestJson<UserDTO>('/auth/login', {
      method: 'POST',
      body: { username, password },
    });
  },

  logout(): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>('/auth/logout', { method: 'POST' });
  },

  getMe(): Promise<UserDTO> {
    return requestJson<UserDTO>('/me');
  },

  async acceptTerms(): Promise<void> {
    await requestJson<UserDTO>('/me/accept-terms', { method: 'POST' });
  },

  acceptNewsPostTerms(): Promise<UserDTO> {
    return requestJson<UserDTO>('/me/accept-news-terms', { method: 'POST' });
  },

  acknowledgeRelease(releaseId: string): Promise<UserDTO> {
    return requestJson<UserDTO>('/me/ack-release', {
      method: 'POST',
      body: { release_id: releaseId },
    });
  },

  updatePersonalAppearance(newYearThemeEnabled: boolean): Promise<UserDTO> {
    return requestJson<UserDTO>('/me/appearance', {
      method: 'PATCH',
      body: { new_year_theme_enabled: newYearThemeEnabled },
    });
  },

  getMyTransactions(): Promise<CoinTransactionDTO[]> {
    return requestJson<CoinTransactionDTO[]>('/me/transactions');
  },

  getMyBets(): Promise<LotBetDTO[]> {
    return requestJson<LotBetDTO[]>('/me/bets');
  },

  getMyBetsWithSummary(): Promise<{ bets: LotBetDTO[]; total_staked: number }> {
    return requestJson<{ bets: LotBetDTO[]; total_staked: number }>('/me/bets?include_summary=1');
  },

  searchTmdb(query: string): Promise<{ results: TmdbSearchResultDTO[] }> {
    const params = new URLSearchParams({ q: query });
    return requestJson<{ results: TmdbSearchResultDTO[] }>(`/metadata/search?${params.toString()}`);
  },

  searchIgdb(query: string): Promise<{ results: IgdbSearchResultDTO[] }> {
    const params = new URLSearchParams({ q: query });
    return requestJson<{ results: IgdbSearchResultDTO[] }>(
      `/metadata/igdb/search?${params.toString()}`
    );
  },

  searchMangaDex(query: string): Promise<{ results: MangaDexSearchResultDTO[] }> {
    const params = new URLSearchParams({ q: query });
    return requestJson<{ results: MangaDexSearchResultDTO[] }>(
      `/metadata/mangadex/search?${params.toString()}`
    );
  },

  searchComicVine(query: string): Promise<{ results: ComicVineSearchResultDTO[] }> {
    const params = new URLSearchParams({ q: query });
    return requestJson<{ results: ComicVineSearchResultDTO[] }>(
      `/metadata/comicvine/search?${params.toString()}`
    );
  },

  listSiteTitles(searchQuery?: string): Promise<SiteCatalogTitleDTO[]> {
    const q = searchQuery?.trim();
    const qs = q ? `?${new URLSearchParams({ q }).toString()}` : '';
    return requestJson<SiteCatalogTitleDTO[]>(`/titles${qs}`);
  },

  listRequests(status?: string): Promise<TitleRequestDTO[]> {
    const qs = status ? `?${new URLSearchParams({ status }).toString()}` : '';
    return requestJson<TitleRequestDTO[]>(`/requests${qs}`);
  },

  createRequest(payload: {
    title_id?: number;
    tmdb_id?: number;
    igdb_id?: number;
    mangadex_id?: string;
    comicvine_id?: number;
    media_type?: string;
    name?: string;
    original_name?: string;
    overview?: string;
    why_watch?: string;
    release_date?: string;
    poster_url?: string;
    publisher?: string;
    total_issues?: number;
    genres?: string[];
    platforms?: string[];
  }): Promise<TitleRequestDTO> {
    return requestJson<TitleRequestDTO>('/requests', {
      method: 'POST',
      body: payload,
    });
  },

  approveRequest(
    requestId: number,
    category: TitleCategory
  ): Promise<{ request: TitleRequestDTO; catalog_item: CatalogItemDTO }> {
    return requestJson<{ request: TitleRequestDTO; catalog_item: CatalogItemDTO }>(
      `/requests/${requestId}/approve`,
      {
        method: 'POST',
        body: { category },
      }
    );
  },

  rejectRequest(requestId: number): Promise<TitleRequestDTO> {
    return requestJson<TitleRequestDTO>(`/requests/${requestId}/reject`, {
      method: 'POST',
    });
  },

  listCatalog(
    category?: TitleCategory | 'all',
    includeArchived = false
  ): Promise<CatalogItemDTO[]> {
    const params = new URLSearchParams();
    if (category && category !== 'all') {
      params.set('category', category);
    }
    if (includeArchived) {
      params.set('include_archived', 'true');
    }
    const qs = params.toString() ? `?${params.toString()}` : '';
    return requestJson<CatalogItemDTO[]>(`/catalog${qs}`);
  },

  getLuckyBetStats(): Promise<LuckyBetStatsDTO> {
    return requestJson<LuckyBetStatsDTO>('/catalog/lucky-stats');
  },

  addCatalogItem(payload: {
    title_id?: number;
    tmdb_id?: number;
    igdb_id?: number;
    mangadex_id?: string;
    comicvine_id?: number;
    media_type?: string;
    category?: TitleCategory;
    name?: string;
    original_name?: string;
    overview?: string;
    why_watch?: string;
    release_date?: string;
    poster_url?: string;
    publisher?: string;
    total_issues?: number;
    genres?: string[];
    platforms?: string[];
  }): Promise<{ request: TitleRequestDTO; catalog_item: CatalogItemDTO }> {
    return requestJson<{ request: TitleRequestDTO; catalog_item: CatalogItemDTO }>('/catalog', {
      method: 'POST',
      body: payload,
    });
  },

  updateCatalogItem(
    itemId: number,
    updates: { category?: TitleCategory; status?: 'active' | 'archived'; why_watch?: string | null }
  ): Promise<CatalogItemDTO> {
    return requestJson<CatalogItemDTO>(`/catalog/${itemId}`, {
      method: 'PATCH',
      body: updates,
    });
  },

  placeBet(
    itemId: number,
    amount: number,
    options?: { lucky?: boolean }
  ): Promise<PlaceBetResponseDTO> {
    return requestJson<PlaceBetResponseDTO>(
      `/catalog/${itemId}/bet`,
      {
        method: 'POST',
        body: options?.lucky ? { amount, lucky: true } : { amount },
      }
    );
  },

  listCatalogBets(itemId: number): Promise<LotBetDTO[]> {
    return requestJson<LotBetDTO[]>(`/catalog/${itemId}/bets`);
  },

  refundCatalogBets(
    itemId: number
  ): Promise<{ refunded_users: number; refunded_total: number; catalog_item: CatalogItemDTO }> {
    return requestJson<{
      refunded_users: number;
      refunded_total: number;
      catalog_item: CatalogItemDTO;
    }>(`/catalog/${itemId}/refund`, {
      method: 'POST',
    });
  },

  listAuctions(): Promise<AuctionDTO[]> {
    return requestJson<AuctionDTO[]>('/auctions');
  },

  getCurrentAuction(): Promise<AuctionDTO> {
    return requestJson<AuctionDTO>('/auctions/current');
  },

  getAuction(auctionId: number): Promise<AuctionDTO> {
    return requestJson<AuctionDTO>(`/auctions/${auctionId}`);
  },

  createAuction(
    name: string,
    categories: TitleCategory[],
    auctionType?: AuctionType
  ): Promise<AuctionDTO> {
    return requestJson<AuctionDTO>('/auctions', {
      method: 'POST',
      body: auctionType ? { name, categories, auction_type: auctionType } : { name, categories },
    });
  },

  updateAuction(
    auctionId: number,
    updates: { name?: string; categories?: TitleCategory[]; auction_type?: AuctionType }
  ): Promise<AuctionDTO> {
    return requestJson<AuctionDTO>(`/auctions/${auctionId}`, {
      method: 'PATCH',
      body: updates,
    });
  },

  launchAndSpinAuction(auctionId: number): Promise<SpinStepResultDTO> {
    return requestJson<SpinStepResultDTO>(`/auctions/${auctionId}/launch-and-spin`, {
      method: 'POST',
    });
  },

  addAuctionLot(
    auctionId: number,
    catalogItemId: number,
    adminBonusWeight = 0
  ): Promise<AuctionDTO> {
    return requestJson<AuctionDTO>(`/auctions/${auctionId}/lots`, {
      method: 'POST',
      body: {
        catalog_item_id: catalogItemId,
        admin_bonus_weight: adminBonusWeight,
      },
    });
  },

  addMandatoryLots(auctionId: number): Promise<AuctionDTO> {
    return requestJson<AuctionDTO>(`/auctions/${auctionId}/lots/mandatory`, {
      method: 'POST',
    });
  },

  removeAuctionLot(auctionId: number, lotId: number): Promise<AuctionDTO> {
    return requestJson<AuctionDTO>(`/auctions/${auctionId}/lots/${lotId}`, {
      method: 'DELETE',
    });
  },

  addCoinsToAuctionLot(
    auctionId: number,
    lotId: number,
    amount: number
  ): Promise<{ auction: AuctionDTO; coins_balance: number }> {
    return requestJson<{ auction: AuctionDTO; coins_balance: number }>(
      `/auctions/${auctionId}/lots/${lotId}/coins`,
      {
        method: 'POST',
        body: { amount },
      }
    );
  },

  startAuction(auctionId: number): Promise<AuctionDTO> {
    return requestJson<AuctionDTO>(`/auctions/${auctionId}/start`, {
      method: 'POST',
    });
  },

  spinAuction(auctionId: number): Promise<SpinStepResultDTO> {
    return requestJson<SpinStepResultDTO>(`/auctions/${auctionId}/spin`, {
      method: 'POST',
    });
  },

  getAuctionResult(auctionId: number): Promise<SpinResultDTO> {
    return requestJson<SpinResultDTO>(`/auctions/${auctionId}/result`);
  },

  listSpins(): Promise<SpinResultDTO[]> {
    return requestJson<SpinResultDTO[]>('/spins');
  },

  listWinners(): Promise<WinnerDTO[]> {
    return requestJson<WinnerDTO[]>('/winners');
  },

  returnWinnerToLots(
    titleId: number,
    category?: TitleCategory
  ): Promise<{ request: TitleRequestDTO; catalog_item: CatalogItemDTO }> {
    return requestJson<{ request: TitleRequestDTO; catalog_item: CatalogItemDTO }>(
      `/winners/${titleId}/return`,
      {
        method: 'POST',
        body: category ? { category } : {},
      }
    );
  },

  listWatchedUsers(): Promise<WatchedUserSummaryDTO[]> {
    return requestJson<WatchedUserSummaryDTO[]>('/watched/users');
  },

  listWatched(userId?: number, status?: WatchStatus, titleId?: number): Promise<WatchedEntryDTO[]> {
    const params = new URLSearchParams();
    if (userId !== undefined) {
      params.set('user_id', String(userId));
    }
    if (status) {
      params.set('status', status);
    }
    if (titleId !== undefined) {
      params.set('title_id', String(titleId));
    }
    const qs = params.toString() ? `?${params.toString()}` : '';
    return requestJson<WatchedEntryDTO[]>(`/watched${qs}`);
  },

  listWatchedReviews(entryId: number): Promise<WatchedEntryDTO[]> {
    return requestJson<WatchedEntryDTO[]>(`/watched/${entryId}/reviews`);
  },

  createWatched(payload: {
    title_id?: number;
    tmdb_id?: number;
    igdb_id?: number;
    mangadex_id?: string;
    comicvine_id?: number;
    media_type?: 'movie' | 'tv' | 'game' | 'manga' | 'comic';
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
    return requestJson<WatchedEntryDTO>('/watched', {
      method: 'POST',
      body: payload,
    });
  },

  updateWatched(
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
    return requestJson<WatchedEntryDTO>(`/watched/${entryId}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  promoteWatchedToLot(
    entryId: number
  ): Promise<{ catalog_item: CatalogItemDTO; entry: WatchedEntryDTO }> {
    return requestJson<{ catalog_item: CatalogItemDTO; entry: WatchedEntryDTO }>(
      `/watched/${entryId}/add-lot`,
      {
        method: 'POST',
      }
    );
  },

  deleteWatched(entryId: number): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(`/watched/${entryId}`, {
      method: 'DELETE',
    });
  },

  listWatchedCollections(
    userId?: number,
    mediaDomain?: WatchedMediaDomain
  ): Promise<WatchedCollectionDTO[]> {
    const params = new URLSearchParams();
    if (userId !== undefined) {
      params.set('user_id', String(userId));
    }
    if (mediaDomain) {
      params.set('media_domain', mediaDomain);
    }
    const qs = params.toString() ? `?${params.toString()}` : '';
    return requestJson<WatchedCollectionDTO[]>(`/watched/collections${qs}`);
  },

  createWatchedCollection(payload: {
    name: string;
    media_domain: WatchedMediaDomain;
    rating?: number | null;
    notes?: string | null;
    sort_order?: 'release_asc' | 'release_desc';
    entry_ids: number[];
  }): Promise<WatchedCollectionDTO> {
    return requestJson<WatchedCollectionDTO>('/watched/collections', {
      method: 'POST',
      body: payload,
    });
  },

  updateWatchedCollection(
    collectionId: number,
    payload: {
      name?: string;
      rating?: number | null;
      notes?: string | null;
      sort_order?: 'release_asc' | 'release_desc';
      entry_ids?: number[];
    }
  ): Promise<WatchedCollectionDTO> {
    return requestJson<WatchedCollectionDTO>(`/watched/collections/${collectionId}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  deleteWatchedCollection(collectionId: number): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(`/watched/collections/${collectionId}`, {
      method: 'DELETE',
    });
  },

  previewWatchRecommendationUrl(url: string): Promise<YouTubePreviewDTO> {
    return requestJson<YouTubePreviewDTO>('/watch-recommendations/preview', {
      method: 'POST',
      body: { url },
    });
  },

  listWatchRecommendations(): Promise<WatchRecommendationDTO[]> {
    return requestJson<WatchRecommendationDTO[]>('/watch-recommendations');
  },

  createWatchRecommendation(payload: {
    url: string;
    kind?: WatchRecommendationKind;
    title?: string;
    description?: string | null;
    comment?: string | null;
    thumbnail_url?: string | null;
    channel_name?: string | null;
    channel_url?: string | null;
    youtube_video_id?: string | null;
    duration_seconds?: number | null;
    view_count?: number | null;
    published_at?: string | null;
  }): Promise<WatchRecommendationDTO> {
    return requestJson<WatchRecommendationDTO>('/watch-recommendations', {
      method: 'POST',
      body: payload,
    });
  },

  updateWatchRecommendation(
    recommendationId: number,
    payload: {
      url?: string;
      kind?: WatchRecommendationKind;
      title?: string;
      description?: string | null;
      comment?: string | null;
      channel_name?: string | null;
      channel_url?: string | null;
      thumbnail_url?: string | null;
      duration_seconds?: number | null;
      view_count?: number | null;
      published_at?: string | null;
    }
  ): Promise<WatchRecommendationDTO> {
    return requestJson<WatchRecommendationDTO>(`/watch-recommendations/${recommendationId}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  deleteWatchRecommendation(recommendationId: number): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(`/watch-recommendations/${recommendationId}`, {
      method: 'DELETE',
    });
  },

  toggleWatchRecommendationLike(recommendationId: number): Promise<WatchRecommendationDTO> {
    return requestJson<WatchRecommendationDTO>(
      `/watch-recommendations/${recommendationId}/like`,
      { method: 'POST' }
    );
  },

  listCalendarEvents(): Promise<CalendarEventDTO[]> {
    return requestJson<CalendarEventDTO[]>('/calendar');
  },

  createCalendarEvent(payload: {
    calendar_scope?: CalendarScope;
    source_kind?: CalendarSourceKind;
    event_date: string;
    event_time?: string;
    title?: string;
    title_id?: number;
    tmdb_id?: number;
    igdb_id?: number;
    mangadex_id?: string;
    comicvine_id?: number;
    media_type?: 'movie' | 'tv' | 'game' | 'manga' | 'comic';
    description?: string;
  }): Promise<CalendarEventDTO> {
    return requestJson<CalendarEventDTO>('/calendar', {
      method: 'POST',
      body: payload,
    });
  },

  deleteCalendarEvent(eventId: number): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(`/calendar/${eventId}`, {
      method: 'DELETE',
    });
  },

  listAdminTransactions(options?: {
    date?: string;
    tzOffsetMinutes?: number;
  }): Promise<CoinTransactionDTO[]> {
    const params = new URLSearchParams();
    if (options?.date) {
      params.set('date', options.date);
      if (typeof options.tzOffsetMinutes === 'number') {
        params.set('tz_offset', String(options.tzOffsetMinutes));
      }
    }
    const qs = params.toString();
    return requestJson<CoinTransactionDTO[]>(`/admin/transactions${qs ? `?${qs}` : ''}`);
  },

  listAdminUsers(): Promise<UserDTO[]> {
    return requestJson<UserDTO[]>('/admin/users');
  },

  getAdminVisitStats(days = 14): Promise<AdminVisitStatsDTO> {
    return requestJson<AdminVisitStatsDTO>(`/admin/visit-stats?days=${encodeURIComponent(String(days))}`);
  },

  getOnlinePresence(): Promise<OnlinePresenceDTO> {
    return requestJson<OnlinePresenceDTO>('/online-presence');
  },

  updateAdminUser(
    userId: number,
    updates: {
      role?: 'user' | 'premium';
      premium_active?: boolean;
      can_post_news?: boolean;
      passive_bonus_require_prev_day_visit?: boolean;
    }
  ): Promise<UserDTO> {
    return requestJson<UserDTO>(`/admin/users/${userId}`, {
      method: 'PATCH',
      body: updates,
    });
  },

  resetAdminUserPassword(
    userId: number,
    newPassword?: string
  ): Promise<AdminPasswordResetResponseDTO> {
    return requestJson<AdminPasswordResetResponseDTO>(`/admin/users/${userId}/reset-password`, {
      method: 'POST',
      body: newPassword ? { new_password: newPassword } : {},
    });
  },

  adminGrantCoins(
    userId: number,
    amount: number
  ): Promise<{ user_id: number; coins_balance: number; amount: number }> {
    return requestJson<{ user_id: number; coins_balance: number; amount: number }>(
      '/admin/grant-coins',
      {
        method: 'POST',
        body: { user_id: userId, amount },
      }
    );
  },

  getSiteAppearanceSettings(): Promise<SiteAppearanceSettingsDTO> {
    return requestJson<SiteAppearanceSettingsDTO>('/settings/appearance');
  },

  subscribeSiteAppearanceSettings(
    onChange: (settings: SiteAppearanceSettingsDTO) => void
  ): () => void {
    let active = true;
    let lastSyncedAt = 0;

    const sync = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      lastSyncedAt = Date.now();
      api
        .getSiteAppearanceSettings()
        .then((settings) => {
          if (active) onChange(settings);
        })
        .catch(() => {
          // Ignore transient network errors while polling theme settings
        });
    };

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        if (lastSyncedAt === 0 || Date.now() - lastSyncedAt >= 15_000) {
          sync();
        }
      }
    };

    sync();
    const intervalId = window.setInterval(sync, 120_000);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      active = false;
      window.clearInterval(intervalId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  },

  updateSiteAppearanceSettings(
    payload:
      | boolean
      | {
          new_year_theme_enabled?: boolean;
          auction_launch_effect?: 'shatter' | 'black_hole' | 'clapperboard' | 'snezhok_drag' | 'random';
          mascot_desktop_enabled?: boolean;
          mascot_mobile_enabled?: boolean;
        }
  ): Promise<SiteAppearanceSettingsDTO> {
    const body = typeof payload === 'boolean' ? { new_year_theme_enabled: payload } : payload;
    return requestJson<SiteAppearanceSettingsDTO>('/settings/appearance', {
      method: 'PATCH',
      body,
    });
  },

  listMiniGames(): Promise<MiniGameSummaryDTO[]> {
    return requestJson<MiniGameSummaryDTO[]>('/minigames');
  },

  startMiniGameSession(gameId: string): Promise<MiniGameSessionStartDTO> {
    return requestJson<MiniGameSessionStartDTO>(`/minigames/${encodeURIComponent(gameId)}/sessions`, {
      method: 'POST',
    });
  },

  sendMiniGameCheckpoint(
    gameId: string,
    sessionToken: string,
    payload: MiniGameCheckpointPayload
  ): Promise<MiniGameCheckpointResponseDTO> {
    return requestJson<MiniGameCheckpointResponseDTO>(
      `/minigames/${encodeURIComponent(gameId)}/sessions/${encodeURIComponent(sessionToken)}/checkpoint`,
      {
        method: 'POST',
        body: payload,
      }
    );
  },

  submitMiniGameRun(
    gameId: string,
    payload: {
      session_token: string;
      score: number;
      duration_ms: number;
      telemetry?: MiniGameRunTelemetry;
    }
  ): Promise<MiniGameRunResultDTO> {
    return requestJson<MiniGameRunResultDTO>(`/minigames/${encodeURIComponent(gameId)}/runs`, {
      method: 'POST',
      body: payload,
    });
  },

  getSector13Campaign(): Promise<Sector13CampaignStateDTO> {
    return requestJson<Sector13CampaignStateDTO>('/minigames/sector13/campaign');
  },

  recordSector13GateResult(payload: {
    session_token: string;
    gate_id: number;
    victory: boolean;
    stars: number;
    score: number;
  }): Promise<Sector13CampaignStateDTO> {
    return requestJson<Sector13CampaignStateDTO>('/minigames/sector13/gate-result', {
      method: 'POST',
      body: payload,
    });
  },

  recordSector13EndlessResult(payload: {
    session_token: string;
    wave: number;
    score: number;
  }): Promise<Sector13CampaignStateDTO> {
    return requestJson<Sector13CampaignStateDTO>('/minigames/sector13/endless-result', {
      method: 'POST',
      body: payload,
    });
  },

  upgradeSector13Item(payload: {
    kind: 'totem' | 'bonus';
    id: Sector13TotemId | Sector13BonusId;
  }): Promise<Sector13CampaignStateDTO> {
    return requestJson<Sector13CampaignStateDTO>('/minigames/sector13/upgrade', {
      method: 'POST',
      body: payload,
    });
  },

  equipSector13Totems(totem_ids: Sector13TotemId[]): Promise<Sector13CampaignStateDTO> {
    return requestJson<Sector13CampaignStateDTO>('/minigames/sector13/equip-totems', {
      method: 'PUT',
      body: { totem_ids },
    });
  },

  listAdminMiniGames(): Promise<MiniGameConfigDTO[]> {
    return requestJson<MiniGameConfigDTO[]>('/admin/minigames');
  },

  updateAdminMiniGame(
    gameId: string,
    updates: {
      enabled?: boolean;
      score_per_coin?: number;
      coins_per_step?: number;
      min_score_for_reward?: number;
      max_coins_per_run?: number;
      daily_coins_limit?: number;
    }
  ): Promise<MiniGameConfigDTO> {
    return requestJson<MiniGameConfigDTO>(`/admin/minigames/${encodeURIComponent(gameId)}`, {
      method: 'PATCH',
      body: updates,
    });
  },

  listAdminMiniGameSecurityEvents(options?: {
    gameId?: string;
    limit?: number;
  }): Promise<MiniGameSecurityEventDTO[]> {
    const params = new URLSearchParams();
    if (options?.gameId) params.set('game_id', options.gameId);
    if (options?.limit) params.set('limit', String(options.limit));
    const qs = params.toString();
    return requestJson<MiniGameSecurityEventDTO[]>(
      `/admin/minigames/security-events${qs ? `?${qs}` : ''}`
    );
  },

  listAdminMiniGameRuns(gameId: string, limit = 50): Promise<AdminMiniGameRunsResponseDTO> {
    return requestJson<AdminMiniGameRunsResponseDTO>(
      `/admin/minigames/${encodeURIComponent(gameId)}/runs?limit=${encodeURIComponent(String(limit))}`
    );
  },

  deleteAdminMiniGameRun(gameId: string, runId: number): Promise<AdminMiniGameDeleteResultDTO> {
    return requestJson<AdminMiniGameDeleteResultDTO>(
      `/admin/minigames/${encodeURIComponent(gameId)}/runs/${encodeURIComponent(String(runId))}`,
      { method: 'DELETE' }
    );
  },

  deleteAdminMiniGameUserRuns(
    gameId: string,
    userId: number
  ): Promise<AdminMiniGameDeleteResultDTO> {
    return requestJson<AdminMiniGameDeleteResultDTO>(
      `/admin/minigames/${encodeURIComponent(gameId)}/users/${encodeURIComponent(String(userId))}`,
      { method: 'DELETE' }
    );
  },

  getWatchedRewardStatus(): Promise<WatchedReviewRewardProgressDTO> {
    return requestJson<WatchedReviewRewardProgressDTO>('/watched/reward-status');
  },

  getAdminWatchedRewards(): Promise<WatchedReviewRewardSettingsDTO> {
    return requestJson<WatchedReviewRewardSettingsDTO>('/admin/watched-rewards');
  },

  updateAdminWatchedRewards(updates: {
    enabled?: boolean;
    min_review_length?: number;
    coins_per_review?: number;
    milestone_every?: number;
    milestone_bonus_coins?: number;
  }): Promise<WatchedReviewRewardSettingsDTO> {
    return requestJson<WatchedReviewRewardSettingsDTO>('/admin/watched-rewards', {
      method: 'PATCH',
      body: updates,
    });
  },

  listShopItems(): Promise<ShopItemDTO[]> {
    return requestJson<ShopItemDTO[]>('/shop/items');
  },

  listUserInventory(): Promise<UserInventoryItemDTO[]> {
    return requestJson<UserInventoryItemDTO[]>('/shop/inventory');
  },

  listInventoryUsers(): Promise<InventoryUserSummaryDTO[]> {
    return requestJson<InventoryUserSummaryDTO[]>('/shop/inventory/users');
  },

  getUserInventoryOverview(userId: number): Promise<UserInventoryOverviewDTO> {
    return requestJson<UserInventoryOverviewDTO>(`/shop/inventory/users/${userId}`);
  },

  getUserMiniGameCosmetics(): Promise<UserMiniGameCosmeticsDTO> {
    return requestJson<UserMiniGameCosmeticsDTO>('/shop/cosmetics');
  },

  purchaseShopItem(itemId: string, quantity = 1): Promise<ShopPurchaseResponseDTO> {
    return requestJson<ShopPurchaseResponseDTO>('/shop/purchase', {
      method: 'POST',
      body: { item_id: itemId, quantity },
    });
  },

  useInventoryItem(
    itemId: string,
    payload?: Record<string, unknown>
  ): Promise<ShopUseItemResponseDTO> {
    return requestJson<ShopUseItemResponseDTO>(
      `/shop/inventory/${encodeURIComponent(itemId)}/use`,
      {
        method: 'POST',
        body: payload ?? {},
      }
    );
  },

  sellInventoryItem(itemId: string, quantity = 1): Promise<ShopSellResponseDTO> {
    return requestJson<ShopSellResponseDTO>(
      `/shop/inventory/${encodeURIComponent(itemId)}/sell`,
      {
        method: 'POST',
        body: { quantity },
      }
    );
  },

  getInventoryPassiveBonusStatus(): Promise<InventoryPassiveBonusStatusDTO> {
    return requestJson<InventoryPassiveBonusStatusDTO>('/shop/inventory/passive-bonus');
  },

  claimInventoryPassiveBonus(): Promise<ClaimPassiveBonusResponseDTO> {
    return requestJson<ClaimPassiveBonusResponseDTO>('/shop/inventory/claim-passive-bonus', {
      method: 'POST',
    });
  },

  listTradePartners(): Promise<TradePartnerDTO[]> {
    return requestJson<TradePartnerDTO[]>('/shop/trade-partners');
  },

  listUserTrades(): Promise<ItemTradeDTO[]> {
    return requestJson<ItemTradeDTO[]>('/shop/trades');
  },

  createItemTrade(payload: {
    recipient_user_id: number;
    offered_item_id?: string | null;
    offered_quantity?: number;
    offered_coins?: number;
    requested_item_id?: string | null;
    requested_quantity?: number;
    requested_coins?: number;
    note?: string;
  }): Promise<ItemTradeDTO> {
    return requestJson<ItemTradeDTO>('/shop/trades', {
      method: 'POST',
      body: payload,
    });
  },

  acceptItemTrade(tradeId: number): Promise<ItemTradeDTO> {
    return requestJson<ItemTradeDTO>(`/shop/trades/${tradeId}/accept`, {
      method: 'POST',
    });
  },

  rejectItemTrade(tradeId: number): Promise<ItemTradeDTO> {
    return requestJson<ItemTradeDTO>(`/shop/trades/${tradeId}/reject`, {
      method: 'POST',
    });
  },

  cancelItemTrade(tradeId: number): Promise<ItemTradeDTO> {
    return requestJson<ItemTradeDTO>(`/shop/trades/${tradeId}/cancel`, {
      method: 'POST',
    });
  },

  listAdminShopItems(): Promise<AdminShopItemDTO[]> {
    return requestJson<AdminShopItemDTO[]>('/admin/shop/items');
  },

  createAdminShopItem(payload: {
    id?: string;
    name: string;
    description?: string;
    category?: ShopItemCategory;
    icon_key?: string;
    icon_url?: string | null;
    price: number;
    max_per_user?: number | null;
    stock_remaining?: number | null;
    is_active?: boolean;
    sellable?: boolean;
    sell_price?: number;
    daily_passive_bonus?: number;
    tradable?: boolean;
    wall_mountable?: boolean;
    custom_wall_image?: boolean;
    eldoria_reward?: boolean;
    effect_type?: ShopItemEffectType;
    effect_payload?: Record<string, unknown>;
  }): Promise<AdminShopItemDTO> {
    return requestJson<AdminShopItemDTO>('/admin/shop/items', {
      method: 'POST',
      body: payload,
    });
  },

  updateAdminShopItem(
    itemId: string,
    updates: {
      name?: string;
      description?: string;
      category?: ShopItemCategory;
      icon_key?: string;
      icon_url?: string | null;
      is_active?: boolean;
      price?: number;
      max_per_user?: number | null;
      stock_remaining?: number | null;
      sellable?: boolean;
      sell_price?: number;
      daily_passive_bonus?: number;
      tradable?: boolean;
      wall_mountable?: boolean;
      custom_wall_image?: boolean;
      eldoria_reward?: boolean;
      effect_type?: ShopItemEffectType;
      effect_payload?: Record<string, unknown>;
    }
  ): Promise<AdminShopItemDTO> {
    return requestJson<AdminShopItemDTO>(`/admin/shop/items/${encodeURIComponent(itemId)}`, {
      method: 'PATCH',
      body: updates,
    });
  },

  grantAdminShopItem(
    itemId: string,
    payload: {
      user_id: number;
      quantity: number;
    }
  ): Promise<AdminShopGrantResponseDTO> {
    return requestJson<AdminShopGrantResponseDTO>(
      `/admin/shop/items/${encodeURIComponent(itemId)}/grant`,
      {
        method: 'POST',
        body: payload,
      }
    );
  },

  uploadAdminShopImage(file: File): Promise<ShopImageUploadResponseDTO> {
    return uploadBinary<ShopImageUploadResponseDTO>('/admin/shop/images', file, {
      networkErrorMessage: 'Не удалось загрузить изображение. Проверьте соединение.',
      fallbackErrorPrefix: 'Ошибка загрузки изображения',
    });
  },

  listShopCraftRecipes(): Promise<ShopCraftRecipeDTO[]> {
    return requestJson<ShopCraftRecipeDTO[]>('/shop/craft-recipes');
  },

  executeShopCraft(recipeId: number): Promise<ShopCraftExecuteResponseDTO> {
    return requestJson<ShopCraftExecuteResponseDTO>('/shop/craft', {
      method: 'POST',
      body: { recipe_id: recipeId },
    });
  },

  listAdminCraftRecipes(): Promise<ShopCraftRecipeDTO[]> {
    return requestJson<ShopCraftRecipeDTO[]>('/admin/shop/craft-recipes');
  },

  createAdminCraftRecipe(payload: {
    result_item_id: string;
    result_quantity?: number;
    ingredients: ShopCraftIngredientInput[];
    is_active?: boolean;
  }): Promise<ShopCraftRecipeDTO> {
    return requestJson<ShopCraftRecipeDTO>('/admin/shop/craft-recipes', {
      method: 'POST',
      body: payload,
    });
  },

  updateAdminCraftRecipe(
    recipeId: number,
    updates: {
      result_item_id?: string;
      result_quantity?: number;
      ingredients?: ShopCraftIngredientInput[];
      is_active?: boolean;
    }
  ): Promise<ShopCraftRecipeDTO> {
    return requestJson<ShopCraftRecipeDTO>(`/admin/shop/craft-recipes/${recipeId}`, {
      method: 'PATCH',
      body: updates,
    });
  },

  deleteAdminCraftRecipe(recipeId: number): Promise<{ deleted: boolean }> {
    return requestJson<{ deleted: boolean }>(`/admin/shop/craft-recipes/${recipeId}`, {
      method: 'DELETE',
    });
  },

  getNotifications(): Promise<SiteNotificationsDTO> {
    return requestJson<SiteNotificationsDTO>('/notifications');
  },

  markTradesNotificationSeen(): Promise<SiteNotificationsDTO> {
    return requestJson<SiteNotificationsDTO>('/notifications/trades/seen', {
      method: 'POST',
    });
  },

  markShopNotificationSeen(): Promise<SiteNotificationsDTO> {
    return requestJson<SiteNotificationsDTO>('/notifications/shop/seen', {
      method: 'POST',
    });
  },

  markNewsCommentsNotificationSeen(postId?: number): Promise<SiteNotificationsDTO> {
    return requestJson<SiteNotificationsDTO>('/notifications/news-comments/seen', {
      method: 'POST',
      body: postId !== undefined ? { post_id: postId } : {},
    });
  },

  markInventoryGrantsNotificationSeen(): Promise<SiteNotificationsDTO> {
    return requestJson<SiteNotificationsDTO>('/notifications/inventory-grants/seen', {
      method: 'POST',
    });
  },

  markYearRecapRevealNotificationSeen(year?: number): Promise<SiteNotificationsDTO> {
    return requestJson<SiteNotificationsDTO>('/notifications/year-recap-reveal/seen', {
      method: 'POST',
      body: year !== undefined ? { year } : {},
    });
  },

  getAdminShopAnnouncement(): Promise<{ announcement: ShopAnnouncementDTO | null }> {
    return requestJson<{ announcement: ShopAnnouncementDTO | null }>('/admin/notifications/shop');
  },

  publishAdminShopAnnouncement(message: string): Promise<{ announcement: ShopAnnouncementDTO }> {
    return requestJson<{ announcement: ShopAnnouncementDTO }>('/admin/notifications/shop', {
      method: 'POST',
      body: { message },
    });
  },

  clearAdminShopAnnouncement(): Promise<{ cleared: boolean }> {
    return requestJson<{ cleared: boolean }>('/admin/notifications/shop', {
      method: 'DELETE',
    });
  },

  getDenState(): Promise<DenStateDTO> {
    return requestJson<DenStateDTO>('/den');
  },

  getDenPlayers(): Promise<DenPlayerSummaryDTO[]> {
    return requestJson<DenPlayerSummaryDTO[]>('/den/players');
  },

  getPlayerDenState(userId: number): Promise<DenRoomViewDTO> {
    return requestJson<DenRoomViewDTO>(`/den/players/${userId}`);
  },

  addDenWallPlacement(payload: {
    item_id: string;
    x_percent?: number;
    y_percent?: number;
    width_percent?: number;
    frame_style?: DenFrameStyle;
    custom_image_url?: string | null;
  }): Promise<DenStateDTO> {
    return requestJson<DenStateDTO>('/den/wall', {
      method: 'POST',
      body: payload,
    });
  },

  updateDenWallPlacement(
    placementId: number,
    updates: {
      x_percent?: number;
      y_percent?: number;
      width_percent?: number;
      frame_style?: DenFrameStyle;
      bring_to_front?: boolean;
      custom_image_url?: string | null;
    }
  ): Promise<DenStateDTO> {
    return requestJson<DenStateDTO>(`/den/wall/${placementId}`, {
      method: 'PATCH',
      body: updates,
    });
  },

  removeDenWallPlacement(placementId: number): Promise<DenStateDTO> {
    return requestJson<DenStateDTO>(`/den/wall/${placementId}`, {
      method: 'DELETE',
    });
  },

  expandDenWall(): Promise<DenStateDTO> {
    return requestJson<DenStateDTO>('/den/wall/expand', {
      method: 'POST',
    });
  },

  uploadDenImage(file: File): Promise<DenCustomImageUploadResponseDTO> {
    return uploadBinary<DenCustomImageUploadResponseDTO>('/den/images', file, {
      networkErrorMessage: 'Не удалось загрузить изображение. Проверьте соединение.',
      fallbackErrorPrefix: 'Ошибка загрузки изображения',
    });
  },

  getAdminDenSettings(): Promise<DenSettingsDTO> {
    return requestJson<DenSettingsDTO>('/admin/den/settings');
  },

  updateAdminDenSettings(payload: { max_wall_segments: number }): Promise<DenSettingsDTO> {
    return requestJson<DenSettingsDTO>('/admin/den/settings', {
      method: 'PATCH',
      body: payload,
    });
  },

  // === Pixel Fantasy Idle RPG («Хроники Элдории») ===
  getIdleRpgWorld(): Promise<IdleRpgWorldRegistryDTO> {
    return requestJson<IdleRpgWorldRegistryDTO>('/idle-rpg/world');
  },

  getIdleRpgState(): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/state');
  },

  getIdleRpgTavernPatrons(): Promise<TavernPatronsResponseDTO> {
    return requestJson<TavernPatronsResponseDTO>('/idle-rpg/tavern-patrons');
  },

  createIdleRpgCharacter(payload: {
    character_name: string;
    gender: RpgHeroGender;
    starting_class: RpgStarterClassId;
    backstory_id: RpgBackstoryId;
  }): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/character', {
      method: 'POST',
      body: payload,
    });
  },

  tickIdleRpg(): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/tick', {
      method: 'POST',
    });
  },

  travelIdleRpg(location_id: string): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/travel', {
      method: 'POST',
      body: { location_id },
    });
  },

  equipIdleRpgItem(instance_id: string): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/equip', {
      method: 'POST',
      body: { instance_id },
    });
  },

  unequipIdleRpgSlot(slot: EquipmentSlot): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/unequip', {
      method: 'POST',
      body: { slot },
    });
  },

  sellIdleRpgItem(instance_id: string): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/sell', {
      method: 'POST',
      body: { instance_id },
    });
  },

  buyIdleRpgShopItem(npc_id: string, template_id: string): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/shop/buy', {
      method: 'POST',
      body: { npc_id, template_id },
    });
  },

  restIdleRpg(): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/rest', {
      method: 'POST',
    });
  },

  wakeIdleRpg(): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/wake', {
      method: 'POST',
    });
  },

  talkIdleRpgNpc(npc_id: string, is_ambient = false): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/talk', {
      method: 'POST',
      body: { npc_id, is_ambient },
    });
  },

  getCastleBlackjackState(): Promise<CastleBlackjackResponseDTO> {
    return requestJson<CastleBlackjackResponseDTO>('/idle-rpg/castle/blackjack/state');
  },

  dealCastleBlackjack(bet: number): Promise<CastleBlackjackResponseDTO> {
    return requestJson<CastleBlackjackResponseDTO>('/idle-rpg/castle/blackjack/deal', {
      method: 'POST',
      body: { bet },
    });
  },

  actCastleBlackjack(action: CastleBlackjackAction): Promise<CastleBlackjackResponseDTO> {
    return requestJson<CastleBlackjackResponseDTO>('/idle-rpg/castle/blackjack/action', {
      method: 'POST',
      body: { action },
    });
  },

  getCastleSlotsState(): Promise<CastleSlotsResponseDTO> {
    return requestJson<CastleSlotsResponseDTO>('/idle-rpg/castle/slots/state');
  },

  spinCastleSlots(bet: number): Promise<CastleSlotsResponseDTO> {
    return requestJson<CastleSlotsResponseDTO>('/idle-rpg/castle/slots/spin', {
      method: 'POST',
      body: { bet },
    });
  },

  getCastleDicePokerState(): Promise<CastleDicePokerResponseDTO> {
    return requestJson<CastleDicePokerResponseDTO>('/idle-rpg/castle/dice-poker/state');
  },

  startCastleDicePoker(bet: number): Promise<CastleDicePokerResponseDTO> {
    return requestJson<CastleDicePokerResponseDTO>('/idle-rpg/castle/dice-poker/start', {
      method: 'POST',
      body: { bet },
    });
  },

  rerollCastleDicePoker(
    reroll_indices: number[],
    host?: 'snezhok' | 'ugolyok'
  ): Promise<CastleDicePokerResponseDTO> {
    return requestJson<CastleDicePokerResponseDTO>('/idle-rpg/castle/dice-poker/reroll', {
      method: 'POST',
      body: { reroll_indices, ...(host ? { host } : {}) },
    });
  },

  startCastleConstruction(room_id: string): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/castle/construction/start', {
      method: 'POST',
      body: { room_id },
    });
  },

  syncCastleConstruction(): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/castle/construction/sync', {
      method: 'POST',
    });
  },

  enterIdleRpgBattleArena(enemy_id?: string | null): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/combat/enter', {
      method: 'POST',
      body: enemy_id ? { enemy_id } : {},
    });
  },

  leaveIdleRpgBattleArena(): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/combat/leave', {
      method: 'POST',
    });
  },

  relocateIdleRpgNpc(payload: {
    npc_id: string;
    location_id: string | null;
    zone_id?: string | null;
    greeting?: string | null;
  }): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/npcs/relocate', {
      method: 'POST',
      body: payload,
    });
  },

  recruitIdleRpgCompanion(npc_id: string): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/party/recruit', {
      method: 'POST',
      body: { npc_id },
    });
  },

  dismissIdleRpgCompanion(npc_id: string): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/party/dismiss', {
      method: 'POST',
      body: { npc_id },
    });
  },

  equipIdleRpgCompanionItem(npc_id: string, instance_id: string): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/party/equip', {
      method: 'POST',
      body: { npc_id, instance_id },
    });
  },

  unequipIdleRpgCompanionSlot(npc_id: string, slot: EquipmentSlot): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/party/unequip', {
      method: 'POST',
      body: { npc_id, slot },
    });
  },

  useIdleRpgConsumable(instance_id: string, target_npc_id?: string | null): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/use-item', {
      method: 'POST',
      body: { instance_id, ...(target_npc_id ? { target_npc_id } : {}) },
    });
  },

  acceptIdleRpgQuest(quest_id: string): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/quests/accept', {
      method: 'POST',
      body: { quest_id },
    });
  },

  chooseIdleRpgQuestOption(
    quest_id: string,
    choice_id: string
  ): Promise<{
    state: IdleRpgStateDTO;
    completion: QuestCompletionRewardDTO | null;
    outcome: QuestCheckOutcomeDTO;
    skirmish_session_token?: string | null;
    skirmish_started_at_ms?: number | null;
  }> {
    return requestJson<{
      state: IdleRpgStateDTO;
      completion: QuestCompletionRewardDTO | null;
      outcome: QuestCheckOutcomeDTO;
      skirmish_session_token?: string | null;
      skirmish_started_at_ms?: number | null;
    }>('/idle-rpg/quests/choose', {
      method: 'POST',
      body: { quest_id, choice_id },
    });
  },

  startIdleRpgQuestSkirmish(quest_id: string): Promise<{
    state: IdleRpgStateDTO;
    skirmish_session_token: string | null;
    started_at_ms: number | null;
    min_duration_ms: number;
  }> {
    return requestJson<{
      state: IdleRpgStateDTO;
      skirmish_session_token: string | null;
      started_at_ms: number | null;
      min_duration_ms: number;
    }>('/idle-rpg/quests/skirmish-start', {
      method: 'POST',
      body: { quest_id },
    });
  },

  completeIdleRpgQuestSkirmish(
    quest_id: string,
    session_token: string,
    summary: {
      rounds_cleared: number;
      enemies_defeated: number;
      total_damage_dealt: number;
      turns_played: number;
      typing_attempts: number;
    }
  ): Promise<IdleRpgStateDTO> {
    return requestJson<IdleRpgStateDTO>('/idle-rpg/quests/skirmish-complete', {
      method: 'POST',
      body: { quest_id, session_token, summary },
    });
  },

  listAdminIdleRpgQuests(): Promise<AdminRpgQuestRewardsResponseDTO> {
    return requestJson<AdminRpgQuestRewardsResponseDTO>('/admin/idle-rpg/quests');
  },

  listAdminIdleRpgPlayers(): Promise<AdminRpgPlayerSummaryDTO[]> {
    return requestJson<AdminRpgPlayerSummaryDTO[]>('/admin/idle-rpg/players');
  },

  getAdminIdleRpgPlayerDetail(userId: number): Promise<AdminRpgPlayerDetailDTO> {
    return requestJson<AdminRpgPlayerDetailDTO>(`/admin/idle-rpg/players/${userId}`);
  },

  updateAdminIdleRpgQuestRewards(
    questId: string,
    payload: {
      site_coins: number;
      site_inventory_item_id: string | null;
    }
  ): Promise<AdminRpgQuestRewardDTO> {
    return requestJson<AdminRpgQuestRewardDTO>(
      `/admin/idle-rpg/quests/${encodeURIComponent(questId)}/rewards`,
      {
        method: 'PATCH',
        body: payload,
      }
    );
  },

  resetAdminIdleRpgQuestRewards(questId: string): Promise<AdminRpgQuestRewardDTO> {
    return requestJson<AdminRpgQuestRewardDTO>(
      `/admin/idle-rpg/quests/${encodeURIComponent(questId)}/rewards`,
      {
        method: 'DELETE',
      }
    );
  },

  getAdminIdleRpgFatigueSettings(): Promise<IdleRpgFatigueSettingsDTO> {
    return requestJson<IdleRpgFatigueSettingsDTO>('/admin/idle-rpg/fatigue-settings');
  },

  updateAdminIdleRpgFatigueSettings(payload: {
    base_fatigue: number;
    dialogue_cost: number;
    quest_cost: number;
    battle_cost: number;
    trade_cost: number;
    sleep_duration_minutes: number;
    idle_recovery_per_tick: number;
    idle_recovery_cap_pct: number;
  }): Promise<IdleRpgFatigueSettingsDTO> {
    return requestJson<IdleRpgFatigueSettingsDTO>('/admin/idle-rpg/fatigue-settings', {
      method: 'PATCH',
      body: payload,
    });
  },

  getAdminIdleRpgSiteCoinsLimit(): Promise<{
    daily_limit: number;
    default_daily_limit: number;
    updated_by_username: string | null;
    updated_at: string | null;
  }> {
    return requestJson('/admin/idle-rpg/site-coins-limit');
  },

  updateAdminIdleRpgSiteCoinsLimit(payload: {
    daily_limit: number;
  }): Promise<{
    daily_limit: number;
    default_daily_limit: number;
    updated_by_username: string | null;
    updated_at: string | null;
  }> {
    return requestJson('/admin/idle-rpg/site-coins-limit', {
      method: 'PATCH',
      body: payload,
    });
  },

  upsertAdminIdleRpgEntity(
    entityType: IdleRpgEntityType,
    payload: unknown
  ): Promise<{ world: IdleRpgWorldRegistryDTO; entity_id: string }> {
    return requestJson<{ world: IdleRpgWorldRegistryDTO; entity_id: string }>(
      `/admin/idle-rpg/entities/${encodeURIComponent(entityType)}`,
      {
        method: 'POST',
        body: payload,
      }
    );
  },

  deleteAdminIdleRpgEntity(
    entityType: IdleRpgEntityType,
    entityId: string
  ): Promise<{ world: IdleRpgWorldRegistryDTO; action: 'reset' | 'deleted' }> {
    return requestJson<{ world: IdleRpgWorldRegistryDTO; action: 'reset' | 'deleted' }>(
      `/admin/idle-rpg/entities/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`,
      {
        method: 'DELETE',
      }
    );
  },

  relocateAdminIdleRpgNpc(
    npcId: string,
    payload: {
      location_id: string;
      zone_id?: string | null;
      greeting?: string | null;
    }
  ): Promise<{ world: IdleRpgWorldRegistryDTO; entity_id: string }> {
    return requestJson<{ world: IdleRpgWorldRegistryDTO; entity_id: string }>(
      `/admin/idle-rpg/npcs/${encodeURIComponent(npcId)}/relocate`,
      {
        method: 'POST',
        body: payload,
      }
    );
  },

  getNewsSettings(): Promise<NewsSettingsDTO> {
    return requestJson<NewsSettingsDTO>('/news/settings');
  },

  getAdminNewsSettings(): Promise<NewsSettingsDTO> {
    return requestJson<NewsSettingsDTO>('/admin/news/settings');
  },

  updateAdminNewsSettings(payload: {
    max_images_per_post?: number;
    coins_per_like?: number;
    daily_like_reward_cap?: number;
  }): Promise<NewsSettingsDTO> {
    return requestJson<NewsSettingsDTO>('/admin/news/settings', {
      method: 'PATCH',
      body: payload,
    });
  },

  getNewsUnreadStatus(): Promise<NewsUnreadStatusDTO> {
    return requestJson<NewsUnreadStatusDTO>('/news/unread');
  },

  markNewsPostsViewed(postIds: number[]): Promise<MarkNewsViewsResponseDTO> {
    return requestJson<MarkNewsViewsResponseDTO>('/news/views', {
      method: 'POST',
      body: { post_ids: postIds },
    });
  },

  markAllNewsPostsViewed(): Promise<{
    marked_count: number;
    unread_count: number;
    has_unread: boolean;
  }> {
    return requestJson('/news/views/all', {
      method: 'POST',
    });
  },

  listNewsPosts(limit = 100, beforeId?: number | null): Promise<NewsPostDTO[]> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (typeof beforeId === 'number' && Number.isInteger(beforeId) && beforeId > 0) {
      params.set('before_id', String(beforeId));
    }
    return requestJson<NewsPostDTO[]>(`/news?${params.toString()}`);
  },

  getNewsPost(postId: number): Promise<NewsPostDTO> {
    return requestJson<NewsPostDTO>(`/news/${postId}`);
  },

  createNewsPost(payload: {
    title?: string;
    body: string;
    image_urls?: string[];
    censored_image_urls?: string[];
    is_pinned?: boolean;
  }): Promise<NewsPostDTO> {
    return requestJson<NewsPostDTO>('/news', {
      method: 'POST',
      body: payload,
    });
  },

  updateNewsPost(
    postId: number,
    payload: {
      title?: string;
      body?: string;
      image_urls?: string[];
      censored_image_urls?: string[];
      is_pinned?: boolean;
    }
  ): Promise<NewsPostDTO> {
    return requestJson<NewsPostDTO>(`/news/${postId}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  deleteNewsPost(postId: number): Promise<{ deleted: true }> {
    return requestJson<{ deleted: true }>(`/news/${postId}`, {
      method: 'DELETE',
    });
  },

  toggleNewsPostLike(postId: number): Promise<ToggleNewsLikeResponseDTO> {
    return requestJson<ToggleNewsLikeResponseDTO>(`/news/${postId}/like`, {
      method: 'POST',
    });
  },

  setNewsPostCollapsed(
    postId: number,
    collapsed: boolean
  ): Promise<ToggleNewsCollapsedResponseDTO> {
    return requestJson<ToggleNewsCollapsedResponseDTO>(`/news/${postId}/collapsed`, {
      method: 'PUT',
      body: { collapsed },
    });
  },

  listNewsPostComments(postId: number): Promise<NewsPostCommentDTO[]> {
    return requestJson<NewsPostCommentDTO[]>(`/news/${postId}/comments`);
  },

  createNewsPostComment(
    postId: number,
    payload: { body: string; parent_comment_id?: number | null }
  ): Promise<{ comment: NewsPostCommentDTO; comments_count: number }> {
    return requestJson<{ comment: NewsPostCommentDTO; comments_count: number }>(
      `/news/${postId}/comments`,
      {
        method: 'POST',
        body: payload,
      }
    );
  },

  toggleNewsPostCommentLike(
    postId: number,
    commentId: number
  ): Promise<ToggleNewsCommentLikeResponseDTO> {
    return requestJson<ToggleNewsCommentLikeResponseDTO>(
      `/news/${postId}/comments/${commentId}/like`,
      {
        method: 'POST',
      }
    );
  },

  deleteNewsPostComment(
    postId: number,
    commentId: number
  ): Promise<{ deleted: true; comments_count: number }> {
    return requestJson<{ deleted: true; comments_count: number }>(
      `/news/${postId}/comments/${commentId}`,
      {
        method: 'DELETE',
      }
    );
  },

  uploadNewsImage(file: File): Promise<NewsImageUploadResponseDTO> {
    return uploadBinary<NewsImageUploadResponseDTO>('/news/images', file, {
      networkErrorMessage: 'Не удалось загрузить изображение. Проверьте соединение.',
      fallbackErrorPrefix: 'Ошибка загрузки изображения',
    });
  },

  uploadNewsImageFromUrl(url: string): Promise<NewsImageUploadResponseDTO> {
    return requestJson<NewsImageUploadResponseDTO>('/news/images/from-url', {
      method: 'POST',
      body: { url },
    });
  },

  uploadIdleRpgAudio(file: File): Promise<EldoriaAudioUploadResponseDTO> {
    return uploadBinary<EldoriaAudioUploadResponseDTO>('/admin/idle-rpg/audio', file, {
      extraHeaders: {
        'X-Audio-Filename': encodeURIComponent(file.name || 'track'),
      },
      networkErrorMessage: 'Не удалось загрузить аудиофайл. Проверьте соединение.',
      fallbackErrorPrefix: 'Ошибка загрузки аудио',
    });
  },

  getAdminImageStorageStats(): Promise<ImageStorageStatsDTO> {
    return requestJson<ImageStorageStatsDTO>('/admin/storage/images');
  },

  startAdminImageOptimization(options?: {
    vacuum_only?: boolean;
    force_vacuum?: boolean;
  }): Promise<StartImageOptimizationResponseDTO> {
    return requestJson<StartImageOptimizationResponseDTO>('/admin/storage/images/optimize', {
      method: 'POST',
      body: {
        vacuum_only: Boolean(options?.vacuum_only),
        force_vacuum: Boolean(options?.force_vacuum),
      },
    });
  },

  getAdminAudioStorageStats(forceRefresh = false): Promise<AudioStorageStatsDTO> {
    const query = forceRefresh ? '?refresh=1' : '';
    return requestJson<AudioStorageStatsDTO>(`/admin/storage/audio${query}`);
  },

  startAdminAudioOptimization(): Promise<StartAudioOptimizationResponseDTO> {
    return requestJson<StartAudioOptimizationResponseDTO>('/admin/storage/audio/optimize', {
      method: 'POST',
    });
  },

  // Club Year in Review ("Итоги года")
  getYearRecapOverview(year?: number): Promise<YearRecapOverviewDTO> {
    const query = typeof year === 'number' ? `?year=${encodeURIComponent(String(year))}` : '';
    return requestJson<YearRecapOverviewDTO>(`/year-recap${query}`);
  },

  searchYearRecapClubTitles(
    category: YearRecapCategory,
    q: string
  ): Promise<YearRecapClubTitleSearchResultDTO[]> {
    const params = new URLSearchParams({ category });
    if (q.trim()) {
      params.set('q', q.trim());
    }
    return requestJson<YearRecapClubTitleSearchResultDTO[]>(`/year-recap/search?${params.toString()}`);
  },

  upsertYearRecapEntry(payload: {
    year: number;
    category: YearRecapCategory;
    rank: YearRecapRank;
    club_title_id?: number | null;
    tmdb_id?: number | null;
    tmdb_media_type?: 'movie' | 'tv' | null;
    igdb_id?: number | null;
    mangadex_id?: string | null;
    comicvine_id?: number | null;
    title_name: string;
    release_year?: number | null;
    cover_url?: string | null;
    note?: string | null;
    add_to_watched?: boolean;
    watched_rating?: number | null;
  }): Promise<
    YearRecapEntryDTO & {
      added_to_watched?: boolean;
      already_in_watched?: boolean;
      reward_granted?: YearRecapRewardGrantedDTO | null;
    }
  > {
    return requestJson<
      YearRecapEntryDTO & {
        added_to_watched?: boolean;
        already_in_watched?: boolean;
        reward_granted?: YearRecapRewardGrantedDTO | null;
      }
    >('/year-recap/entry', {
      method: 'PUT',
      body: payload,
    });
  },

  deleteYearRecapEntry(payload: {
    year: number;
    category: YearRecapCategory;
    rank: YearRecapRank;
  }): Promise<{ deleted: boolean; partial_reset?: boolean }> {
    return requestJson<{ deleted: boolean; partial_reset?: boolean }>('/year-recap/entry', {
      method: 'DELETE',
      body: payload,
    });
  },

  swapYearRecapRanks(payload: {
    year: number;
    category: YearRecapCategory;
    from_rank: YearRecapRank;
    to_rank: YearRecapRank;
  }): Promise<YearRecapEntryDTO[]> {
    return requestJson<YearRecapEntryDTO[]>('/year-recap/swap', {
      method: 'POST',
      body: payload,
    });
  },

  setYearRecapCategoryPartial(payload: {
    year: number;
    category: YearRecapCategory;
    allow_partial: boolean;
  }): Promise<YearRecapCategoryPartialResultDTO> {
    return requestJson<YearRecapCategoryPartialResultDTO>('/year-recap/category-partial', {
      method: 'PUT',
      body: payload,
    });
  },

  recordYearRecapViews(payload: {
    year: number;
    target_user_id: number;
    category: YearRecapCategory;
    ranks: YearRecapRank[];
  }): Promise<YearRecapRecordViewsResultDTO> {
    return requestJson<YearRecapRecordViewsResultDTO>('/year-recap/views', {
      method: 'POST',
      body: payload,
    });
  },

  claimYearRecapReward(payload: {
    year: number;
    reward_type: YearRecapRewardType;
  }): Promise<YearRecapClaimRewardResultDTO> {
    return requestJson<YearRecapClaimRewardResultDTO>('/year-recap/rewards/claim', {
      method: 'POST',
      body: payload,
    });
  },

  uploadYearRecapCoverImage(file: File): Promise<YearRecapImageUploadResponseDTO> {
    return uploadBinary<YearRecapImageUploadResponseDTO>('/year-recap/images', file, {
      networkErrorMessage: 'Не удалось загрузить обложку. Проверьте соединение.',
      fallbackErrorPrefix: 'Ошибка загрузки обложки',
    });
  },

  createYearRecapYear(year: number): Promise<YearRecapYearDTO> {
    return requestJson<YearRecapYearDTO>('/admin/year-recap/years', {
      method: 'POST',
      body: { year },
    });
  },

  setYearRecapRevealed(year: number, isRevealed: boolean): Promise<YearRecapYearDTO> {
    return requestJson<YearRecapYearDTO>(
      `/admin/year-recap/years/${encodeURIComponent(String(year))}/reveal`,
      {
        method: 'PATCH',
        body: { is_revealed: isRevealed },
      }
    );
  },

  // New Year Quest ("Пропажа Снежка")
  getNyQuestState(): Promise<NyQuestStateDTO> {
    return requestJson<NyQuestStateDTO>('/ny-quest/state');
  },

  requestNyQuestClueSpawn(payload: NyQuestSpawnRequestDTO): Promise<NyQuestSpawnResponseDTO> {
    return requestJson<NyQuestSpawnResponseDTO>('/ny-quest/spawn', {
      method: 'POST',
      body: payload,
    });
  },

  claimNyQuestClueSpawn(token: string): Promise<NyQuestClaimResponseDTO> {
    return requestJson<NyQuestClaimResponseDTO>('/ny-quest/claim', {
      method: 'POST',
      body: { token },
    });
  },

  solveNyQuest(hypothesisId: string): Promise<NyQuestSolveResponseDTO> {
    return requestJson<NyQuestSolveResponseDTO>('/ny-quest/solve', {
      method: 'POST',
      body: { hypothesis_id: hypothesisId },
    });
  },

  getAdminNyQuestOverview(): Promise<NyQuestAdminOverviewDTO> {
    return requestJson<NyQuestAdminOverviewDTO>('/admin/ny-quest');
  },

  updateAdminNyQuestConfig(payload: {
    active_preset?: MascotPresetId;
    home_preset?: MascotPresetId;
    required_clues?: number;
    daily_clue_limit?: number;
    reward_coins?: number;
  }): Promise<NyQuestAdminOverviewDTO> {
    return requestJson<NyQuestAdminOverviewDTO>('/admin/ny-quest', {
      method: 'PATCH',
      body: payload,
    });
  },

  resetAdminNyQuestUser(
    userId: number,
    options?: { clear_badge?: boolean }
  ): Promise<NyQuestAdminOverviewDTO> {
    return requestJson<NyQuestAdminOverviewDTO>(
      `/admin/ny-quest/reset-user/${encodeURIComponent(String(userId))}`,
      {
        method: 'POST',
        body: options ?? {},
      }
    );
  },

  startAdminNewNyQuestCycle(): Promise<NyQuestAdminOverviewDTO> {
    return requestJson<NyQuestAdminOverviewDTO>('/admin/ny-quest/new-cycle', {
      method: 'POST',
    });
  },

  // Retro Console Emulator
  getRetroConfig(): Promise<RetroConfigDTO> {
    return requestJson<RetroConfigDTO>('/retro/config');
  },

  listRetroGames(): Promise<RetroGameDTO[]> {
    return requestJson<RetroGameDTO[]>('/retro/games');
  },

  startRetroSession(gameId: string): Promise<RetroPlaySessionStartDTO> {
    return requestJson<RetroPlaySessionStartDTO>('/retro/sessions/start', {
      method: 'POST',
      body: { gameId },
    });
  },

  heartbeatRetroSession(
    sessionId: string,
    payload: { hasInputActivity: boolean; frameHash: string; isFocused: boolean }
  ): Promise<RetroPlaySessionHeartbeatDTO> {
    return requestJson<RetroPlaySessionHeartbeatDTO>(
      `/retro/sessions/${encodeURIComponent(sessionId)}/heartbeat`,
      {
        method: 'POST',
        body: payload,
      }
    );
  },

  endRetroSession(sessionId: string, keepalive = false): Promise<RetroPlaySessionEndDTO | void> {
    if (keepalive && typeof fetch === 'function') {
      return fetch(`${API_BASE}/retro/sessions/${encodeURIComponent(sessionId)}/end`, {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'WatchlistWheel',
        },
        body: '{}',
      })
        .then(() => undefined)
        .catch(() => undefined);
    }
    return requestJson<RetroPlaySessionEndDTO>(
      `/retro/sessions/${encodeURIComponent(sessionId)}/end`,
      {
        method: 'POST',
      }
    );
  },

  getAdminRetroRewardsSettings(): Promise<RetroRewardsSettingsDTO> {
    return requestJson<RetroRewardsSettingsDTO>('/admin/retro/rewards-settings');
  },

  updateAdminRetroRewardsSettings(
    payload: Partial<RetroRewardsSettingsDTO>
  ): Promise<RetroRewardsSettingsDTO> {
    return requestJson<RetroRewardsSettingsDTO>('/admin/retro/rewards-settings', {
      method: 'PUT',
      body: payload,
    });
  },

  uploadRetroRom(
    file: File,
    core: RetroEmulatorCoreDTO,
    onProgress?: (percent: number) => void,
    platform?: string
  ): Promise<RetroRomUploadResponseDTO> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/admin/retro/roms/upload`, true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-Requested-With', 'WatchlistWheel');
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.setRequestHeader('X-Rom-Filename', encodeURIComponent(file.name || 'rom.zip'));
      xhr.setRequestHeader('X-Rom-Core', core);
      if (platform) {
        xhr.setRequestHeader('X-Rom-Platform', platform);
      }

      if (onProgress && xhr.upload) {
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
          }
        };
      }

      xhr.onerror = () => {
        reject(new ApiError(0, 'Не удалось загрузить ROM-файл. Проверьте соединение.'));
      };

      xhr.onload = () => {
        let parsed: Record<string, unknown> | null = null;
        try {
          parsed = xhr.responseText ? (JSON.parse(xhr.responseText) as Record<string, unknown>) : null;
        } catch {
          parsed = null;
        }

        if (xhr.status >= 200 && xhr.status < 300 && parsed) {
          resolve(parsed as unknown as RetroRomUploadResponseDTO);
          return;
        }
        if (xhr.status === 401) {
          notifyUnauthorized('/admin/retro/roms/upload');
        }
        const detail =
          (parsed && typeof parsed.detail === 'string' && parsed.detail) ||
          `Ошибка загрузки ROM (${xhr.status})`;
        reject(new ApiError(xhr.status, detail));
      };

      xhr.send(file);
    });
  },

  uploadRetroCover(file: File): Promise<RetroCoverUploadResponseDTO> {
    return uploadBinary<RetroCoverUploadResponseDTO>('/admin/retro/covers/upload', file, {
      networkErrorMessage: 'Не удалось загрузить обложку. Проверьте соединение.',
      fallbackErrorPrefix: 'Ошибка загрузки обложки',
    });
  },

  createRetroGame(payload: {
    title: string;
    platform: RetroPlatformDTO;
    core: RetroEmulatorCoreDTO;
    romPath: string;
    cover?: string;
    biosPath?: string;
    sizeMB?: number;
    year?: number;
    description?: string;
    maxPlayers?: number;
    netplaySupported?: boolean;
    coverName?: string;
    gameParentUrl?: string;
    controls?: Record<string, string>;
  }): Promise<RetroGameDTO> {
    return requestJson<RetroGameDTO>('/admin/retro/games', {
      method: 'POST',
      body: payload,
    });
  },

  updateRetroGame(
    gameId: string,
    payload: {
      title?: string;
      platform?: RetroPlatformDTO;
      core?: RetroEmulatorCoreDTO;
      cover?: string | null;
      biosPath?: string | null;
      year?: number | null;
      description?: string | null;
      maxPlayers?: number;
      netplaySupported?: boolean;
      coverName?: string | null;
      gameParentUrl?: string | null;
      controls?: Record<string, string> | null;
    }
  ): Promise<RetroGameDTO> {
    return requestJson<RetroGameDTO>(`/admin/retro/games/${encodeURIComponent(gameId)}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  deleteRetroGame(
    gameId: string
  ): Promise<{ ok: true; deleted_id: string; deleted_file: boolean; deleted_save_states?: number }> {
    return requestJson<{
      ok: true;
      deleted_id: string;
      deleted_file: boolean;
      deleted_save_states?: number;
    }>(`/admin/retro/games/${encodeURIComponent(gameId)}`, { method: 'DELETE' });
  },

  cleanupOrphanRetroRoms(): Promise<{
    ok: true;
    deleted_files: number;
    deleted_tmp: number;
    freed_bytes: number;
  }> {
    return requestJson<{
      ok: true;
      deleted_files: number;
      deleted_tmp: number;
      freed_bytes: number;
    }>('/admin/retro/roms/cleanup-orphans', { method: 'POST' });
  },
};
