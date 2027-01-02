import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { UserDTO } from '../src/types/index.ts';
import { AppError, isAppError } from './core/errors.ts';
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  createLoginFailureGuard,
  createRateLimiter,
  hashSessionToken,
  isAllowedOriginUrl,
  setSessionCookie,
  verifyCsrfProtection,
} from './core/security.ts';
import type { AppDatabase } from './db/database.ts';
import { RetroRoomsHub } from './services/retroRoomsHub.ts';
import { ComicVineClient } from './integrations/comicvineClient.ts';
import { IgdbClient } from './integrations/igdbClient.ts';
import { MangaDexClient } from './integrations/mangadexClient.ts';
import { TmdbClient } from './integrations/tmdbClient.ts';
import {
  addAllMandatoryLots,
  addAuctionLot,
  addCoinsToAuctionLot,
  createAuction,
  getAuctionById,
  getAuctionResult,
  getOrCreateCurrentTemplateAuction,
  launchAndSpinAuction,
  listAuctions,
  listSpins,
  listWinners,
  removeAuctionLot,
  spinAuction,
  startAuction,
  updateAuctionMeta,
} from './services/auctionService.ts';
import {
  acceptNewsPostTerms,
  acceptUserTerms,
  acknowledgeUserRelease,
  bootstrapFirstAdmin,
  deleteSession,
  getSessionContextByToken,
  hasAnyAdmin,
  isEnvAdminConfigured,
  isNonexistentUserAuthError,
  listUsersForAdmin,
  loginUser,
  registerUser,
  resetUserPasswordForAdmin,
  updateUserNewYearTheme,
  updateUserStatusForAdmin,
} from './services/authService.ts';
import {
  adminGrantCoins,
  getDailyCoinsAmount,
  listAllTransactions,
  listUserTransactions,
} from './services/coinService.ts';
import {
  createNewsPost,
  createNewsPostComment,
  deleteNewsPost,
  deleteNewsPostComment,
  getNewsImageById,
  getNewsSettings,
  getUnreadNewsStatus,
  listNewsPostComments,
  countNewsPosts,
  getNewsPostById,
  listNewsPosts,
  markAllNewsPostsViewed,
  markNewsPostsViewed,
  saveRemoteNewsImage,
  saveUploadedNewsImage,
  setNewsPostCollapsed,
  toggleNewsPostCommentLike,
  toggleNewsPostLike,
  updateNewsPost,
  updateNewsSettings,
} from './services/newsService.ts';
import {
  addTitleDirectlyToCatalog,
  approveTitleRequest,
  createTitleRequest,
  getLuckyBetStats,
  getTitleById,
  getUserTotalCatalogStaked,
  listCatalogItemBets,
  listCatalogItems,
  listSiteCatalogTitles,
  listTitleRequests,
  listUserBets,
  placeCatalogBet,
  refundCatalogItemBets,
  rejectTitleRequest,
  updateCatalogItem,
} from './services/titleCatalogService.ts';
import {
  assertValidMediaDomain,
  assertValidWatchStatus,
  createCalendarEvent,
  createWatchedCollection,
  createWatchedEntry,
  deleteCalendarEvent,
  deleteWatchedCollection,
  deleteWatchedEntry,
  getSiteAppearanceSettings,
  listCalendarEvents,
  listWatchedCollections,
  listWatchedEntries,
  listWatchedReviewsForEntry,
  listWatchedUsers,
  promoteWatchedEntryToLot,
  updateSiteAppearanceSettings,
  updateWatchedCollection,
  updateWatchedEntry,
} from './services/clubScheduleService.ts';
import {
  createWatchRecommendation,
  deleteWatchRecommendation,
  fetchYouTubePreview,
  listWatchRecommendations,
  toggleWatchRecommendationLike,
  updateWatchRecommendation,
} from './services/watchRecommendationsService.ts';
import {
  deleteMiniGameRunForAdmin,
  deleteUserMiniGameRunsForAdmin,
  listMiniGameConfigsForAdmin,
  listMiniGameRunsForAdmin,
  listMiniGameSecurityEventsForAdmin,
  listMiniGamesForUser,
  recordMiniGameCheckpoint,
  startMiniGameSession,
  submitMiniGameRun,
  updateMiniGameConfigForAdmin,
} from './services/minigameService.ts';
import {
  equipSector13Totems,
  getSector13CampaignState,
  recordSector13EndlessResult,
  recordSector13GateResult,
  upgradeSector13Item,
} from './services/sector13CampaignService.ts';
import {
  deleteOrResetEldoriaEntity,
  getEldoriaAudioById,
  getEldoriaWorldRegistry,
  relocateEldoriaNpcGlobal,
  saveUploadedEldoriaAudio,
  upsertEldoriaEntity,
} from './services/idleRpgRegistryService.ts';
import {
  getUserWatchedRewardProgress,
  getWatchedReviewRewardSettings,
  updateWatchedReviewRewardSettings,
} from './services/watchedRewardService.ts';
import {
  claimYearRecapReward,
  createYearRecapYear,
  deleteYearRecapEntry,
  getYearRecapCoverImageById,
  getYearRecapOverview,
  recordYearRecapViews,
  saveYearRecapCoverImage,
  searchClubTitlesForYearRecap,
  setYearRecapCategoryPartial,
  setYearRecapRevealed,
  swapYearRecapRanks,
  upsertYearRecapEntry,
} from './services/yearRecapService.ts';
import {
  acceptItemTrade,
  cancelItemTrade,
  claimInventoryPassiveBonus,
  createCraftRecipeForAdmin,
  createItemTrade,
  createShopItemForAdmin,
  deleteCraftRecipeForAdmin,
  executeCraftRecipe,
  getInventoryPassiveBonusStatus,
  getUserInventoryOverview,
  getUserMiniGameCosmetics,
  grantShopItemForAdmin,
  listCraftRecipesForAdmin,
  listCraftRecipesForUser,
  listInventoryUsers,
  listShopItemsForAdmin,
  listShopItemsForUser,
  listTradePartners,
  listUserInventory,
  listUserTrades,
  purchaseShopItem,
  rejectItemTrade,
  sellInventoryItem,
  updateCraftRecipeForAdmin,
  updateShopItemForAdmin,
  useInventoryItem,
} from './services/shopService.ts';
import {
  detectRasterImageContentType,
  getCachedShopImage,
  resolveAndCacheShopImageUrl,
  saveUploadedShopImage,
  type ShopImageFetcher,
} from './services/shopImageCacheService.ts';
import {
  getImageStorageStats,
  startImageOptimizationJob,
} from './services/imageStorageMigrationService.ts';
import { checkFfmpegOpusAvailable } from './services/audioOptimizationService.ts';
import {
  getAudioStorageStats,
  startAudioOptimizationJob,
} from './services/audioStorageMigrationService.ts';
import {
  addDenWallPlacement,
  expandDenWallSegment,
  getDenCustomImageById,
  getDenSettings,
  getDenState,
  getPlayerDenState,
  listDenPlayers,
  removeDenWallPlacement,
  saveUploadedDenImage,
  updateDenSettings,
  updateDenWallPlacement,
} from './services/denService.ts';
import {
  acceptQuest,
  completeQuestSkirmish,
  startQuestSkirmish,
  buyNpcShopItem,
  createIdleRpgCharacter,
  dismissCompanion,
  enterBattleArena,
  equipCompanionItem,
  equipRpgItem,
  actCastleBlackjackHand,
  dealCastleBlackjackHand,
  getCastleBlackjackState,
  getCastleDicePokerState,
  getCastleSlotsState,
  rerollCastleDicePokerRound,
  spinCastleSlots,
  startCastleDicePokerRound,
  getIdleRpgFatigueSettings,
  getIdleRpgPlayerDetailForAdmin,
  getIdleRpgState,
  getTavernPatrons,
  leaveBattleArena,
  listIdleRpgPlayersForAdmin,
  listIdleRpgQuestRewardsForAdmin,
  recruitCompanion,
  relocateNpcForPlayer,
  resetIdleRpgQuestRewardsForAdmin,
  resolveQuestChoice,
  restAtPeacefulLocation,
  sellRpgItem,
  startCastleRoomConstruction,
  syncCastleConstruction,
  talkToNpc,
  tickIdleRpg,
  travelToLocation,
  unequipCompanionSlot,
  unequipRpgSlot,
  getIdleRpgSiteCoinsLimitSettings,
  updateIdleRpgFatigueSettings,
  updateIdleRpgQuestRewardsForAdmin,
  updateIdleRpgSiteCoinsLimitSettings,
  useRpgConsumable,
  wakeUpFromSleep,
} from './services/idleRpgService.ts';
import {
  clearShopAnnouncement,
  getActiveShopAnnouncement,
  getUserNotifications,
  markInventoryGrantsNotificationSeen,
  markNewsCommentsNotificationSeen,
  markShopNotificationSeen,
  markTradesNotificationSeen,
  markYearRecapRevealNotificationSeen,
  publishShopAnnouncement,
} from './services/notificationService.ts';
import { RealtimeHub } from './services/realtimeHub.ts';
import {
  getAdminVisitStats,
  getOnlinePresence,
  recordUserActivity,
} from './services/visitStatsService.ts';
import {
  claimNyQuestClueSpawn,
  getNyQuestAdminOverview,
  getNyQuestStateForUser,
  requestNyQuestClueSpawn,
  resetNyQuestForUser,
  solveNyQuest,
  startNewNyQuestCycle,
  updateNyQuestConfig,
} from './services/nyQuestService.ts';
import { getCurrentAppVersion, type AppVersionInfo } from './services/versionService.ts';
import {
  cleanupOrphanUploadedRoms,
  createRetroGame,
  deleteRetroGame,
  getRetroCoverById,
  listRetroGames,
  saveUploadedRetroCover,
  saveUploadedRetroRomStream,
  updateRetroGame,
} from './services/retroGamesService.ts';
import {
  deleteUserSaveState,
  listUserSaveStates,
  loadUserSaveState,
  saveUserSaveState,
} from './services/emulatorSaveStateService.ts';
import {
  canUserAccessRetro,
  endRetroPlaySession,
  getRetroConfigForUser,
  getRetroRewardsSettings,
  heartbeatRetroPlaySession,
  startRetroPlaySession,
  updateRetroRewardsSettings,
} from './services/retroRewardsService.ts';

export interface AuthenticatedRequest extends Request {
  currentUser?: UserDTO;
  sessionTokenHash?: string;
  sessionExpiresAtMs?: number;
}

export interface CreateAppOptions {
  tmdbClient?: TmdbClient;
  igdbClient?: IgdbClient;
  mangadexClient?: MangaDexClient;
  comicvineClient?: ComicVineClient;
  shopImageFetcher?: ShopImageFetcher;
  proxyFetchFn?: typeof fetch;
  realtimeHub?: RealtimeHub;
  retroRoomsHub?: RetroRoomsHub;
  getVersion?: () => AppVersionInfo;
  saveStatesRootDir?: string;
}

function parsePositiveIntParam(raw: string | string[] | undefined, label: string): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(400, `Некорректный идентификатор (${label}).`);
  }
  return num;
}

export function resolveTrustProxySetting(): boolean | number | string {
  const raw = process.env.TRUST_PROXY?.trim();
  if (!raw) return 'loopback';
  const lower = raw.toLowerCase();
  if (lower === 'false' || lower === '0') return false;
  if (lower === 'true') return true;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
}

const PROXY_MANGADEX_UUID_RE =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const PROXY_SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]{1,140}$/;
const PROXY_SAFE_COMICVINE_PATH_RE = /^[a-zA-Z0-9._/-]{1,256}$/;
const PROXY_USER_AGENT = 'WatchlistWheelClub/1.0 (+https://watchlistwheel.local)';
const MAX_PROXY_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_PROXY_REDIRECTS = 3;
const MANGADEX_PROXY_ALLOWED_HOSTS = ['uploads.mangadex.org', 'mangadex.org'] as const;
const COMICVINE_PROXY_ALLOWED_HOSTS = ['comicvine.gamespot.com', 'gamespot.com'] as const;
const ALLOWED_PROXY_RASTER_MIMES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

function isAllowedProxyRedirectTarget(rawUrl: string, allowedHosts: readonly string[]): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return allowedHosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

async function readProxyResponseBodyBounded(
  response: globalThis.Response,
  maxBytes: number
): Promise<Buffer | null> {
  const declaredLen = Number(response.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    return null;
  }

  if (!response.body) {
    const arrayBuf = await response.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > maxBytes) return null;
    return Buffer.from(arrayBuf);
  }

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // ignore cancel errors
        }
        return null;
      }
      chunks.push(Buffer.from(value));
    }
  }

  if (total === 0) return null;
  return Buffer.concat(chunks, total);
}

async function fetchProxiedImage(
  initialUrl: string,
  allowedHosts: readonly string[],
  fetchFn: typeof fetch = fetch
): Promise<{ contentType: string; buffer: Buffer } | null> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_PROXY_REDIRECTS; hop += 1) {
    if (!isAllowedProxyRedirectTarget(currentUrl, allowedHosts)) {
      return null;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    try {
      const upstream = await fetchFn(currentUrl, {
        method: 'GET',
        headers: {
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif',
          'User-Agent': PROXY_USER_AGENT,
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get('location');
        if (!location || hop === MAX_PROXY_REDIRECTS) {
          return null;
        }
        let nextUrl: string;
        try {
          nextUrl = new URL(location, currentUrl).toString();
        } catch {
          return null;
        }
        if (!isAllowedProxyRedirectTarget(nextUrl, allowedHosts)) {
          return null;
        }
        currentUrl = nextUrl;
        continue;
      }

      if (!upstream.ok) return null;

      const rawContentType = (upstream.headers.get('content-type') ?? '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      if (rawContentType && !ALLOWED_PROXY_RASTER_MIMES.has(rawContentType)) {
        return null;
      }

      const buffer = await readProxyResponseBodyBounded(upstream, MAX_PROXY_IMAGE_BYTES);
      if (!buffer) return null;

      const detectedType = detectRasterImageContentType(buffer);
      if (!detectedType) return null;

      return { contentType: detectedType, buffer };
    } catch {
      return null;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return null;
}

/**
 * Builds the Express API application with `/api/v1` endpoints, RBAC guards,
 * strict origin/CSRF checks, and unified `{ detail }` error responses.
 */
export function createApiApp(db: AppDatabase, options: CreateAppOptions = {}): express.Express {
  const app = express();
  const tmdbClient = options.tmdbClient ?? new TmdbClient();
  const igdbClient = options.igdbClient ?? new IgdbClient();
  const mangadexClient = options.mangadexClient ?? new MangaDexClient();
  const comicvineClient = options.comicvineClient ?? new ComicVineClient();
  const proxyFetchFn = options.proxyFetchFn ?? fetch;
  const getVersion = options.getVersion ?? getCurrentAppVersion;
  const realtimeHub = options.realtimeHub ?? new RealtimeHub(getVersion);
  const retroRoomsHub = options.retroRoomsHub ?? new RetroRoomsHub({ db });
  const saveStatesRootDir = options.saveStatesRootDir;

  app.disable('x-powered-by');
  app.set('trust proxy', resolveTrustProxySetting());
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    if (process.env.NODE_ENV === 'production' && (req.secure || req.protocol === 'https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  const loginRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 10,
    message: 'Слишком много попыток входа. Повторите через минуту.',
  });

  const registerRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 5,
    message: 'Слишком много попыток регистрации. Повторите позже.',
  });

  const loginFailureGuard = createLoginFailureGuard({
    windowMs: 10 * 60 * 1000,
    maxFailures: 10,
  });

  const watchedCreateRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 20,
    message: 'Слишком много добавлений в «Просмотренное». Подождите минуту.',
  });

  const imageProxyRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 120,
    message: 'Превышен лимит загрузки обложек. Подождите немного.',
  });

  const metadataRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 60,
    message: 'Превышен лимит поисковых запросов. Подождите немного.',
  });

  const yearRecapEntryRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 40,
    message: 'Слишком много сохранений в Итогах года. Подождите немного.',
  });

  const catalogBetRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 30,
    message: 'Слишком много ставок за минуту. Подождите немного.',
    keyGenerator: (req) => {
      const authReq = req as AuthenticatedRequest;
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      return authReq.currentUser?.id ? `user:${authReq.currentUser.id}:${ip}` : `ip:${ip}`;
    },
  });

  const newsPostRateLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    maxRequests: 25,
    message: 'Слишком много публикаций за короткое время. Подождите немного.',
  });

  const newsUploadRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 30,
    message: 'Слишком много загрузок изображений. Подождите минуту.',
  });

  const newsLikeRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 60,
    message: 'Слишком много реакций за минуту. Подождите немного.',
  });

  const newsViewsRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 120,
    message: 'Слишком много запросов отметки просмотров. Подождите немного.',
  });

  const newsCommentRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 30,
    message: 'Слишком много комментариев за минуту. Подождите немного.',
  });

  const sector13ProgressRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 30,
    message: 'Слишком много отправок прогресса Сектора 13. Подождите минуту.',
  });

  const minigameCheckpointRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 60,
    message: 'Слишком частая отправка контрольных точек. Подождите немного.',
  });

  const rpgSkirmishRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 30,
    message: 'Слишком много запросов к сюжетной стычке. Подождите минуту.',
  });

  const rpgCastleRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 90,
    message: 'Слишком много запросов к играм Замка. Подождите немного.',
  });

  const emulatorSaveStateRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 60,
    message: 'Слишком много операций с облачными сохранениями. Подождите немного.',
  });

  const retroRomUploadRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 20,
    message: 'Слишком много загрузок ROM. Подождите минуту.',
  });

  const retroSessionRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 30,
    message: 'Слишком частые запросы игровой сессии ретро-эмулятора. Подождите немного.',
    keyGenerator: (req) => {
      const authReq = req as AuthenticatedRequest;
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      return authReq.currentUser?.id ? `retro:user:${authReq.currentUser.id}:${ip}` : `retro:ip:${ip}`;
    },
  });

  // Strict CORS restricted to allowed origin (no wildcard on authenticated API)
  const apiCorsAndCsrfMiddleware = (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && isAllowedOriginUrl(origin, req)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, X-Requested-With, X-Audio-Filename, X-Rom-Filename, X-Rom-Core, X-Rom-Platform, X-Game-Title, X-Game-Platform'
      );
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    if (!verifyCsrfProtection(req)) {
      res.status(403).json({ detail: 'Запрос отклонён политикой безопасности (CSRF/Origin).' });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    next();
  };

  app.use('/api/v1', apiCorsAndCsrfMiddleware);
  app.use('/api/emulator', apiCorsAndCsrfMiddleware);
  app.use('/api/rooms', apiCorsAndCsrfMiddleware);

  // Attach authenticated user from HttpOnly session cookie
  const attachUser = (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const sessionCtx = getSessionContextByToken(db, token);
    req.currentUser = sessionCtx?.user;
    req.sessionTokenHash = sessionCtx?.tokenHash;
    req.sessionExpiresAtMs = sessionCtx?.expiresAtMs;
    if (req.currentUser) {
      recordUserActivity(db, req.currentUser.id);
    }
    next();
  };

  const isTermsExemptRequest = (req: Request): boolean => {
    const p = req.path;
    if (p === '/health' || p === '/version' || p === '/events') return true;
    if (p.startsWith('/auth/')) return true;
    if (p === '/site-settings' || p === '/settings/appearance') return true;
    if (req.method === 'GET' && p === '/me') return true;
    if (req.method === 'POST' && (p === '/me/accept-terms' || p === '/users/me/accept-terms')) {
      return true;
    }
    return false;
  };

  const requireTermsAccepted = (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    if (!req.currentUser) {
      next();
      return;
    }
    if (req.currentUser.terms_accepted === false && !isTermsExemptRequest(req)) {
      next(
        new AppError(
          403,
          'Необходимо принять правила клуба, чтобы пользоваться сайтом.'
        )
      );
      return;
    }
    next();
  };

  const requireAuth = (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    if (!req.currentUser) {
      next(new AppError(401, 'Требуется авторизация. Войдите в аккаунт.'));
      return;
    }
    next();
  };

  const requireAdmin = (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    if (!req.currentUser) {
      next(new AppError(401, 'Требуется авторизация.'));
      return;
    }
    if (req.currentUser.role !== 'admin') {
      next(new AppError(403, 'Недостаточно прав. Действие доступно только администратору.'));
      return;
    }
    next();
  };

  const requireRetroAccess = (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    if (!req.currentUser) {
      next(new AppError(401, 'Требуется авторизация.'));
      return;
    }
    if (!canUserAccessRetro(db, req.currentUser)) {
      next(new AppError(403, 'Доступ к ретро-эмулятору открыт только администратору.'));
      return;
    }
    next();
  };

  const requirePremiumOrAdmin = (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    if (!req.currentUser) {
      next(new AppError(401, 'Требуется авторизация.'));
      return;
    }
    if (req.currentUser.role === 'admin') {
      next();
      return;
    }
    if (req.currentUser.role === 'premium') {
      if (!req.currentUser.premium_active) {
        next(
          new AppError(
            403,
            'Привилегии статуса «Премиум» сейчас неактивны. Обратитесь к администратору.'
          )
        );
        return;
      }
      next();
      return;
    }
    next(
      new AppError(
        403,
        'Недостаточно прав. Управлять аукционом и запускать колесо могут только премиум-пользователи и администратор.'
      )
    );
  };

  const router = express.Router();
  router.use(attachUser);
  router.use(requireTermsAccepted);

  // Healthcheck
  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      tmdb_configured: tmdbClient.isConfigured(),
      igdb_configured: igdbClient.isConfigured(),
      mangadex_configured: mangadexClient.isConfigured(),
      comicvine_configured: comicvineClient.isConfigured(),
      daily_coins_amount: getDailyCoinsAmount(),
    });
  });

  // Authoritative build/deploy version endpoint (always uncached)
  router.get('/version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.json(getVersion());
  });

  // Real-time Server-Sent Events stream (deploy version sync + live notifications)
  router.get('/events', (req: AuthenticatedRequest, res) => {
    const sseUser =
      req.currentUser && req.currentUser.terms_accepted !== false ? req.currentUser : null;
    if (sseUser) {
      recordUserActivity(db, sseUser.id, Date.now(), true);
    }
    realtimeHub.attachClient(req, res, sseUser?.id ?? null, {
      tokenHash: sseUser ? (req.sessionTokenHash ?? null) : null,
      expiresAtMs: sseUser ? (req.sessionExpiresAtMs ?? null) : null,
    });
  });

  // Setup status for first-run admin bootstrap
  router.get('/auth/setup-status', (_req, res) => {
    const needsAdminSetup = !hasAnyAdmin(db) && !isEnvAdminConfigured();
    res.json({
      needs_admin_setup: needsAdminSetup,
      tmdb_configured: tmdbClient.isConfigured(),
      igdb_configured: igdbClient.isConfigured(),
      mangadex_configured: mangadexClient.isConfigured(),
      comicvine_configured: comicvineClient.isConfigured(),
      daily_coins_amount: getDailyCoinsAmount(),
    });
  });

  router.post('/auth/setup-admin', registerRateLimiter, (req, res, next) => {
    try {
      const { username, password } = req.body ?? {};
      const { user, token } = bootstrapFirstAdmin(db, String(username ?? ''), String(password ?? ''));
      recordUserActivity(db, user.id, Date.now(), true);
      setSessionCookie(res, token, req);
      res.status(201).json(user);
    } catch (err) {
      next(err);
    }
  });

  // Authentication
  router.post('/auth/register', registerRateLimiter, (req, res, next) => {
    try {
      const { username, password } = req.body ?? {};
      const { user, token } = registerUser(db, String(username ?? ''), String(password ?? ''), 'user');
      recordUserActivity(db, user.id, Date.now(), true);
      setSessionCookie(res, token, req);
      res.status(201).json(user);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/register-premium', registerRateLimiter, (req, res, next) => {
    try {
      const { username, password } = req.body ?? {};
      const { user, token } = registerUser(
        db,
        String(username ?? ''),
        String(password ?? ''),
        'premium'
      );
      recordUserActivity(db, user.id, Date.now(), true);
      setSessionCookie(res, token, req);
      res.status(201).json(user);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/login', loginRateLimiter, (req, res, next) => {
    const rawUsername = String(req.body?.username ?? '');
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const lockState = loginFailureGuard.checkLocked(rawUsername, clientIp);
    if (lockState.locked) {
      res.setHeader('Retry-After', String(lockState.retryAfterSec));
      res.status(429).json({
        detail: 'Слишком много неудачных попыток входа в этот аккаунт. Повторите позже.',
      });
      return;
    }
    try {
      const { password } = req.body ?? {};
      const { user, token } = loginUser(db, rawUsername, String(password ?? ''));
      loginFailureGuard.reset(rawUsername, clientIp);
      recordUserActivity(db, user.id, Date.now(), true);
      setSessionCookie(res, token, req);
      res.json(user);
    } catch (err) {
      if (isAppError(err) && err.statusCode === 401 && !isNonexistentUserAuthError(err)) {
        loginFailureGuard.recordFailure(rawUsername, clientIp);
      }
      next(err);
    }
  });

  router.post('/auth/logout', (req: AuthenticatedRequest, res) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (token) {
      deleteSession(db, token);
      realtimeHub.disconnectSession(hashSessionToken(token));
    }
    clearSessionCookie(res, req);
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json(req.currentUser);
  });

  router.post('/me/accept-terms', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = acceptUserTerms(db, req.currentUser!.id);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post('/me/accept-news-terms', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = acceptNewsPostTerms(db, req.currentUser!.id);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post('/me/ack-release', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = acknowledgeUserRelease(db, req.currentUser!.id, req.body?.release_id);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/me/appearance', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = updateUserNewYearTheme(
        db,
        req.currentUser!.id,
        req.body?.new_year_theme_enabled
      );
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.get('/me/transactions', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json(listUserTransactions(db, req.currentUser!.id));
  });

  router.get('/me/bets', requireAuth, (req: AuthenticatedRequest, res) => {
    const bets = listUserBets(db, req.currentUser!.id);
    if (req.query.include_summary === '1' || req.query.include_summary === 'true') {
      res.json({
        bets,
        total_staked: getUserTotalCatalogStaked(db, req.currentUser!.id),
      });
      return;
    }
    res.json(bets);
  });

  // TMDB Metadata proxy (stateless server-side proxy keeping TMDB credentials strictly on server)
  router.get('/metadata/search', requireAuth, metadataRateLimiter, async (req, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const results = await tmdbClient.searchMulti(q);
      res.json({ results });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/metadata/tmdb/:mediaType/:tmdbId',
    requireAuth,
    metadataRateLimiter,
    async (req, res, next) => {
      try {
        const mediaTypeRaw = String(req.params.mediaType ?? '');
        if (mediaTypeRaw !== 'movie' && mediaTypeRaw !== 'tv') {
          throw new AppError(400, 'Неверный media_type. Допустимы: movie или tv.');
        }
        const tmdbId = parsePositiveIntParam(req.params.tmdbId, 'tmdb_id');
        const details = await tmdbClient.fetchTitleDetails(tmdbId, mediaTypeRaw);
        const rawSeasons = Array.isArray((details.raw_payload as { seasons?: unknown[] })?.seasons)
          ? ((details.raw_payload as { seasons: Array<Record<string, unknown>> }).seasons)
              .map((s) => {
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
              .filter(
                (s): s is { season_number: number; name: string; episode_count: number } =>
                  s !== null
              )
              .sort((a, b) => a.season_number - b.season_number)
          : [];
        res.json({
          tmdb_id: details.tmdb_id,
          media_type: details.media_type,
          name: details.name,
          original_name: details.original_name,
          overview: details.overview,
          poster_url: details.poster_url,
          backdrop_url: details.backdrop_url,
          release_date: details.release_date,
          tmdb_rating: details.tmdb_rating,
          imdb_id: details.imdb_id,
          genres: details.genres,
          seasons: rawSeasons,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // IGDB Metadata proxy (stateless server-side proxy keeping Twitch/IGDB credentials strictly on server)
  router.get('/metadata/igdb/search', requireAuth, metadataRateLimiter, async (req, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const results = await igdbClient.searchGames(q);
      res.json({ results });
    } catch (err) {
      next(err);
    }
  });

  router.get('/metadata/igdb/:igdbId', requireAuth, metadataRateLimiter, async (req, res, next) => {
    try {
      const igdbId = parsePositiveIntParam(req.params.igdbId, 'igdb_id');
      const details = await igdbClient.fetchGameDetails(igdbId);
      res.json(details);
    } catch (err) {
      next(err);
    }
  });

  // MangaDex Metadata proxy (server-side proxy with RU->EN fallback and cover art rewriting)
  router.get(
    '/metadata/mangadex/search',
    requireAuth,
    metadataRateLimiter,
    async (req, res, next) => {
      try {
        const q = typeof req.query.q === 'string' ? req.query.q : '';
        const results = await mangadexClient.searchManga(q);
        res.json({ results });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/metadata/mangadex/:mangadexId',
    requireAuth,
    metadataRateLimiter,
    async (req, res, next) => {
      try {
        const mangadexId = Array.isArray(req.params.mangadexId)
          ? req.params.mangadexId[0]
          : String(req.params.mangadexId ?? '');
        const details = await mangadexClient.fetchMangaDetails(mangadexId);
        res.json(details);
      } catch (err) {
        next(err);
      }
    }
  );

  // Comic Vine Metadata proxy (keeps COMICVINE_API_KEY strictly on server)
  router.get(
    '/metadata/comicvine/search',
    requireAuth,
    metadataRateLimiter,
    async (req, res, next) => {
      try {
        const q = typeof req.query.q === 'string' ? req.query.q : '';
        const results = await comicvineClient.searchVolumes(q);
        res.json({ results });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/metadata/comicvine/:comicvineId',
    requireAuth,
    metadataRateLimiter,
    async (req, res, next) => {
      try {
        const comicvineId = parsePositiveIntParam(req.params.comicvineId, 'comicvine_id');
        const details = await comicvineClient.fetchVolumeDetails(comicvineId);
        res.json(details);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/metadata/titles/:titleId', requireAuth, (req, res, next) => {
    try {
      const titleId = parsePositiveIntParam(req.params.titleId, 'title_id');
      res.json(getTitleById(db, titleId));
    } catch (err) {
      next(err);
    }
  });

  // Site-wide title catalog (all titles from lots, winners, requests, and watched lists)
  router.get('/titles', requireAuth, (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    res.json(listSiteCatalogTitles(db, q));
  });

  // Title requests
  router.get('/requests', requireAuth, (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    res.json(listTitleRequests(db, status));
  });

  router.post('/requests', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const created = await createTitleRequest(
        db,
        tmdbClient,
        req.currentUser!.id,
        req.body ?? {},
        igdbClient,
        mangadexClient,
        comicvineClient
      );
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.post('/requests/:requestId/approve', requireAdmin, (req, res, next) => {
    try {
      const requestId = parsePositiveIntParam(req.params.requestId, 'request_id');
      const result = approveTitleRequest(db, requestId, req.body?.category);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/requests/:requestId/reject', requireAdmin, (req, res, next) => {
    try {
      const requestId = parsePositiveIntParam(req.params.requestId, 'request_id');
      const result = rejectTitleRequest(db, requestId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Catalog & betting
  router.get('/catalog/lucky-stats', requireAuth, (_req, res) => {
    res.json(getLuckyBetStats(db));
  });

  router.get('/catalog', requireAuth, (req: AuthenticatedRequest, res) => {
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const includeArchived =
      req.query.include_archived === 'true' && req.currentUser?.role === 'admin';
    res.json(listCatalogItems(db, req.currentUser!.id, category, includeArchived));
  });

  router.post('/catalog', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const created = await addTitleDirectlyToCatalog(
        db,
        tmdbClient,
        req.currentUser!.id,
        req.body ?? {},
        igdbClient,
        mangadexClient,
        comicvineClient
      );
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/catalog/:itemId', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const itemId = parsePositiveIntParam(req.params.itemId, 'item_id');
      const updated = updateCatalogItem(db, itemId, req.body ?? {}, {
        id: req.currentUser!.id,
        role: req.currentUser!.role,
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/catalog/:itemId/bet',
    requireAuth,
    catalogBetRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const itemId = parsePositiveIntParam(req.params.itemId, 'item_id');
        const result = placeCatalogBet(db, req.currentUser!.id, itemId, req.body?.amount, {
          lucky: req.body?.lucky === true,
        });
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/catalog/:itemId/bets', requireAuth, (req, res, next) => {
    try {
      const itemId = parsePositiveIntParam(req.params.itemId, 'item_id');
      res.json(listCatalogItemBets(db, itemId));
    } catch (err) {
      next(err);
    }
  });

  router.post('/catalog/:itemId/refund', requireAdmin, (req, res, next) => {
    try {
      const itemId = parsePositiveIntParam(req.params.itemId, 'item_id');
      res.json(refundCatalogItemBets(db, itemId));
    } catch (err) {
      next(err);
    }
  });

  // Auctions & wheel spins (Premium & Admin can manage lots and launch wheel)
  router.post('/auctions', requirePremiumOrAdmin, (req: AuthenticatedRequest, res, next) => {
    try {
      const created = createAuction(
        db,
        req.currentUser!.id,
        req.body?.name,
        req.body?.categories,
        req.body?.auction_type
      );
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.get('/auctions', requireAuth, (_req, res) => {
    res.json(listAuctions(db));
  });

  router.get('/auctions/current', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getOrCreateCurrentTemplateAuction(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.get('/auctions/:auctionId', requireAuth, (req, res, next) => {
    try {
      const auctionId = parsePositiveIntParam(req.params.auctionId, 'auction_id');
      res.json(getAuctionById(db, auctionId));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/auctions/:auctionId', requirePremiumOrAdmin, (req, res, next) => {
    try {
      const auctionId = parsePositiveIntParam(req.params.auctionId, 'auction_id');
      res.json(updateAuctionMeta(db, auctionId, req.body ?? {}));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/auctions/:auctionId/launch-and-spin',
    requirePremiumOrAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const auctionId = parsePositiveIntParam(req.params.auctionId, 'auction_id');
        const result = launchAndSpinAuction(db, auctionId, req.currentUser!.id);
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/auctions/:auctionId/lots',
    requirePremiumOrAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const auctionId = parsePositiveIntParam(req.params.auctionId, 'auction_id');
        const requestedBonus = Number(req.body?.admin_bonus_weight ?? 0);
        if (req.currentUser!.role !== 'admin' && requestedBonus !== 0) {
          throw new AppError(
            403,
            'Премиум-пользователи могут добавлять в лоты только е-баллы со своего баланса.'
          );
        }
        const updated = addAuctionLot(
          db,
          auctionId,
          req.body?.catalog_item_id,
          req.currentUser!.role === 'admin' ? requestedBonus : 0
        );
        res.status(201).json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/auctions/:auctionId/lots/:lotId/coins',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const auctionId = parsePositiveIntParam(req.params.auctionId, 'auction_id');
        const lotId = parsePositiveIntParam(req.params.lotId, 'lot_id');
        const result = addCoinsToAuctionLot(
          db,
          auctionId,
          lotId,
          req.currentUser!.id,
          req.body?.amount
        );
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/auctions/:auctionId/lots/mandatory', requirePremiumOrAdmin, (req, res, next) => {
    try {
      const auctionId = parsePositiveIntParam(req.params.auctionId, 'auction_id');
      const updated = addAllMandatoryLots(db, auctionId);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/auctions/:auctionId/lots/:lotId', requirePremiumOrAdmin, (req, res, next) => {
    try {
      const auctionId = parsePositiveIntParam(req.params.auctionId, 'auction_id');
      const lotId = parsePositiveIntParam(req.params.lotId, 'lot_id');
      res.json(removeAuctionLot(db, auctionId, lotId));
    } catch (err) {
      next(err);
    }
  });

  router.post('/auctions/:auctionId/start', requirePremiumOrAdmin, (req, res, next) => {
    try {
      const auctionId = parsePositiveIntParam(req.params.auctionId, 'auction_id');
      res.json(startAuction(db, auctionId));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/auctions/:auctionId/spin',
    requirePremiumOrAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const auctionId = parsePositiveIntParam(req.params.auctionId, 'auction_id');
        const result = spinAuction(db, auctionId, req.currentUser!.id);
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/auctions/:auctionId/result', requireAuth, (req, res, next) => {
    try {
      const auctionId = parsePositiveIntParam(req.params.auctionId, 'auction_id');
      res.json(getAuctionResult(db, auctionId));
    } catch (err) {
      next(err);
    }
  });

  router.get('/spins', requireAuth, (_req, res) => {
    res.json(listSpins(db));
  });

  router.get('/winners', requireAuth, (_req, res) => {
    res.json(listWinners(db));
  });

  router.post(
    '/winners/:titleId/return',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const titleId = parsePositiveIntParam(req.params.titleId, 'title_id');
        const created = await addTitleDirectlyToCatalog(
          db,
          tmdbClient,
          req.currentUser!.id,
          {
            title_id: titleId,
            category: req.body?.category,
          },
          igdbClient,
          mangadexClient,
          comicvineClient
        );
        res.status(201).json(created);
      } catch (err) {
        next(err);
      }
    }
  );

  // Watched list (per-user lists + club user summaries + multi-user reviews + review rewards)
  router.get('/watched/reward-status', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json(getUserWatchedRewardProgress(db, req.currentUser!.id));
  });

  router.get('/watched/users', requireAuth, (_req, res) => {
    res.json(listWatchedUsers(db));
  });

  router.get('/watched/collections', requireAuth, (req, res, next) => {
    try {
      const rawUserId = typeof req.query.user_id === 'string' ? req.query.user_id.trim() : '';
      const filterUserId = rawUserId ? parsePositiveIntParam(rawUserId, 'user_id') : undefined;
      const rawDomain =
        typeof req.query.media_domain === 'string' ? req.query.media_domain.trim() : '';
      const filterDomain = rawDomain ? assertValidMediaDomain(rawDomain) : undefined;
      res.json(listWatchedCollections(db, filterUserId, filterDomain));
    } catch (err) {
      next(err);
    }
  });

  router.post('/watched/collections', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const created = createWatchedCollection(db, req.currentUser!.id, req.body ?? {});
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/watched/collections/:collectionId',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const collectionId = parsePositiveIntParam(req.params.collectionId, 'collection_id');
        const updated = updateWatchedCollection(
          db,
          collectionId,
          req.currentUser!.id,
          req.currentUser!.role,
          req.body ?? {}
        );
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/watched/collections/:collectionId',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const collectionId = parsePositiveIntParam(req.params.collectionId, 'collection_id');
        res.json(
          deleteWatchedCollection(db, collectionId, req.currentUser!.id, req.currentUser!.role)
        );
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/watched', requireAuth, (req, res, next) => {
    try {
      const rawUserId = typeof req.query.user_id === 'string' ? req.query.user_id.trim() : '';
      const filterUserId = rawUserId ? parsePositiveIntParam(rawUserId, 'user_id') : undefined;
      const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const filterStatus = rawStatus ? assertValidWatchStatus(rawStatus) : undefined;
      const rawTitleId = typeof req.query.title_id === 'string' ? req.query.title_id.trim() : '';
      const filterTitleId = rawTitleId ? parsePositiveIntParam(rawTitleId, 'title_id') : undefined;
      res.json(listWatchedEntries(db, filterUserId, filterStatus, filterTitleId));
    } catch (err) {
      next(err);
    }
  });

  router.get('/watched/:entryId/reviews', requireAuth, (req, res, next) => {
    try {
      const entryId = parsePositiveIntParam(req.params.entryId, 'entry_id');
      res.json(listWatchedReviewsForEntry(db, entryId));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/watched',
    requireAuth,
    watchedCreateRateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const created = await createWatchedEntry(
          db,
          tmdbClient,
          req.currentUser!.id,
          req.body ?? {},
          igdbClient,
          mangadexClient,
          comicvineClient
        );
        res.status(201).json(created);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch('/watched/:entryId', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const entryId = parsePositiveIntParam(req.params.entryId, 'entry_id');
      const updated = updateWatchedEntry(
        db,
        entryId,
        req.currentUser!.id,
        req.currentUser!.role,
        req.body ?? {}
      );
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post('/watched/:entryId/add-lot', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const entryId = parsePositiveIntParam(req.params.entryId, 'entry_id');
      const result = promoteWatchedEntryToLot(db, entryId, req.currentUser!.id);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/watched/:entryId', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const entryId = parsePositiveIntParam(req.params.entryId, 'entry_id');
      res.json(deleteWatchedEntry(db, entryId, req.currentUser!.id, req.currentUser!.role));
    } catch (err) {
      next(err);
    }
  });

  // Watch recommendations ("Че ещё взглянуть" — shared YouTube videos, bloggers, streams, links)
  router.post(
    '/watch-recommendations/preview',
    requireAuth,
    metadataRateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
        const preview = await fetchYouTubePreview(rawUrl);
        res.json(preview);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/watch-recommendations', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(listWatchRecommendations(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/watch-recommendations',
    requireAuth,
    metadataRateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const created = await createWatchRecommendation(db, req.currentUser!.id, req.body ?? {});
        res.status(201).json(created);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/watch-recommendations/:recommendationId',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const recommendationId = parsePositiveIntParam(
          req.params.recommendationId,
          'recommendation_id'
        );
        const updated = updateWatchRecommendation(
          db,
          recommendationId,
          req.currentUser!.id,
          req.currentUser!.role,
          req.body ?? {}
        );
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/watch-recommendations/:recommendationId',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const recommendationId = parsePositiveIntParam(
          req.params.recommendationId,
          'recommendation_id'
        );
        res.json(
          deleteWatchRecommendation(
            db,
            recommendationId,
            req.currentUser!.id,
            req.currentUser!.role
          )
        );
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/watch-recommendations/:recommendationId/like',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const recommendationId = parsePositiveIntParam(
          req.params.recommendationId,
          'recommendation_id'
        );
        res.json(toggleWatchRecommendationLike(db, recommendationId, req.currentUser!.id));
      } catch (err) {
        next(err);
      }
    }
  );

  // Watch calendar
  router.get('/calendar', requireAuth, (_req, res) => {
    res.json(listCalendarEvents(db));
  });

  router.post('/calendar', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const created = await createCalendarEvent(db, req.currentUser!.id, req.body ?? {}, {
        tmdbClient,
        igdbClient,
        mangadexClient,
        comicvineClient,
        actorRole: req.currentUser!.role,
        actorPremiumActive: req.currentUser!.premium_active,
      });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/calendar/:eventId', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const eventId = parsePositiveIntParam(req.params.eventId, 'event_id');
      res.json(
        deleteCalendarEvent(
          db,
          eventId,
          req.currentUser!.id,
          req.currentUser!.role,
          req.currentUser!.premium_active
        )
      );
    } catch (err) {
      next(err);
    }
  });

  // Global site appearance settings (e.g. New Year theme toggle)
  router.get('/settings/appearance', (_req, res) => {
    res.json(getSiteAppearanceSettings(db));
  });

  router.patch('/settings/appearance', requireAdmin, (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = updateSiteAppearanceSettings(
        db,
        req.currentUser!.id,
        req.currentUser!.username,
        req.body ?? {}
      );
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  // Admin audit & user management
  router.get('/admin/transactions', requireAdmin, (req, res, next) => {
    try {
      const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
      const rawTz = typeof req.query.tz_offset === 'string' ? req.query.tz_offset.trim() : '';
      const tzOffsetMinutes = rawTz !== '' ? Number(rawTz) : 0;
      if (rawTz !== '' && !Number.isInteger(tzOffsetMinutes)) {
        throw new AppError(400, 'Некорректное смещение часового пояса.');
      }
      res.json(
        listAllTransactions(db, {
          date: rawDate || undefined,
          tzOffsetMinutes,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/users', requireAdmin, (_req, res) => {
    res.json(listUsersForAdmin(db));
  });

  router.get('/admin/visit-stats', requireAdmin, (req, res, next) => {
    try {
      const rawDays = req.query.days;
      const days =
        typeof rawDays === 'string' && rawDays.trim() !== '' ? Number(rawDays) : 14;
      res.json(getAdminVisitStats(db, realtimeHub, days));
    } catch (err) {
      next(err);
    }
  });

  router.get('/online-presence', requireAuth, (_req, res, next) => {
    try {
      res.json(getOnlinePresence(db, realtimeHub));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/users/:userId', requireAdmin, (req, res, next) => {
    try {
      const userId = parsePositiveIntParam(req.params.userId, 'user_id');
      const updated = updateUserStatusForAdmin(db, userId, {
        role: req.body?.role,
        premium_active: req.body?.premium_active,
        can_post_news: req.body?.can_post_news,
        passive_bonus_require_prev_day_visit: req.body?.passive_bonus_require_prev_day_visit,
        is_active: req.body?.is_active,
      });
      if (!updated.is_active) {
        realtimeHub.disconnectUser(userId);
      }
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/users/:userId/reset-password', requireAdmin, (req, res, next) => {
    try {
      const userId = parsePositiveIntParam(req.params.userId, 'user_id');
      const result = resetUserPasswordForAdmin(db, userId, req.body?.new_password);
      realtimeHub.disconnectUser(userId);
      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/grant-coins', requireAdmin, (req, res, next) => {
    try {
      const userId = Number(req.body?.user_id);
      const amount = Number(req.body?.amount);
      if (!Number.isInteger(userId) || userId <= 0) {
        throw new AppError(400, 'Укажите корректный user_id.');
      }
      res.status(201).json(adminGrantCoins(db, userId, amount));
    } catch (err) {
      next(err);
    }
  });

  // Mini-games (Earn Coins arcade + admin reward settings)
  router.get('/minigames', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(listMiniGamesForUser(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  const getClientIp = (req: express.Request): string => {
    return (req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
  };

  router.post(
    '/minigames/:gameId/sessions',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const gameId = Array.isArray(req.params.gameId) ? req.params.gameId[0] : req.params.gameId;
        res.status(201).json(startMiniGameSession(db, req.currentUser!.id, gameId));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/minigames/:gameId/sessions/:token/checkpoint',
    requireAuth,
    minigameCheckpointRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const gameId = Array.isArray(req.params.gameId) ? req.params.gameId[0] : req.params.gameId;
        const token = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;
        res.json(
          recordMiniGameCheckpoint(
            db,
            req.currentUser!.id,
            req.currentUser!.username,
            gameId,
            token,
            req.body ?? {},
            getClientIp(req)
          )
        );
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/minigames/:gameId/runs', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const gameId = Array.isArray(req.params.gameId) ? req.params.gameId[0] : req.params.gameId;
      res
        .status(201)
        .json(
          submitMiniGameRun(
            db,
            req.currentUser!.id,
            req.currentUser!.username,
            gameId,
            req.body ?? {},
            getClientIp(req)
          )
        );
    } catch (err) {
      next(err);
    }
  });

  // Sector 13 Match-3 campaign progression (per-account SQLite persistence)
  router.get('/minigames/sector13/campaign', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getSector13CampaignState(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/minigames/sector13/gate-result',
    requireAuth,
    sector13ProgressRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(
          recordSector13GateResult(db, req.currentUser!.id, req.body ?? {}, {
            username: req.currentUser!.username,
            clientIp: getClientIp(req),
          })
        );
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/minigames/sector13/endless-result',
    requireAuth,
    sector13ProgressRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(
          recordSector13EndlessResult(db, req.currentUser!.id, req.body ?? {}, {
            username: req.currentUser!.username,
            clientIp: getClientIp(req),
          })
        );
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/minigames/sector13/upgrade', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(upgradeSector13Item(db, req.currentUser!.id, req.body ?? {}));
    } catch (err) {
      next(err);
    }
  });

  router.put(
    '/minigames/sector13/equip-totems',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const body = req.body as { totem_ids?: unknown } | undefined;
        res.json(equipSector13Totems(db, req.currentUser!.id, body?.totem_ids));
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/admin/minigames', requireAdmin, (_req, res) => {
    res.json(listMiniGameConfigsForAdmin(db));
  });

  router.get('/admin/minigames/security-events', requireAdmin, (req, res, next) => {
    try {
      const gameId =
        typeof req.query.game_id === 'string' && req.query.game_id.trim()
          ? req.query.game_id.trim()
          : undefined;
      const limit = req.query.limit !== undefined ? Number(req.query.limit) : 100;
      res.json(
        listMiniGameSecurityEventsForAdmin(db, {
          gameId,
          limit: Number.isFinite(limit) ? limit : 100,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/minigames/:gameId/runs', requireAdmin, (req, res, next) => {
    try {
      const gameId = Array.isArray(req.params.gameId) ? req.params.gameId[0] : req.params.gameId;
      const limit = req.query.limit !== undefined ? Number(req.query.limit) : 50;
      res.json(listMiniGameRunsForAdmin(db, gameId, Number.isFinite(limit) ? limit : 50));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/admin/minigames/:gameId/runs/:runId', requireAdmin, (req, res, next) => {
    try {
      const gameId = Array.isArray(req.params.gameId) ? req.params.gameId[0] : req.params.gameId;
      const rawRunId = Array.isArray(req.params.runId) ? req.params.runId[0] : req.params.runId;
      const runId = Number(rawRunId);
      res.json(deleteMiniGameRunForAdmin(db, gameId, runId));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/admin/minigames/:gameId/users/:userId', requireAdmin, (req, res, next) => {
    try {
      const gameId = Array.isArray(req.params.gameId) ? req.params.gameId[0] : req.params.gameId;
      const rawUserId = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
      const targetUserId = Number(rawUserId);
      res.json(deleteUserMiniGameRunsForAdmin(db, gameId, targetUserId));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/minigames/:gameId', requireAdmin, (req: AuthenticatedRequest, res, next) => {
    try {
      const gameId = Array.isArray(req.params.gameId) ? req.params.gameId[0] : req.params.gameId;
      const updated = updateMiniGameConfigForAdmin(
        db,
        gameId,
        req.currentUser!.id,
        req.currentUser!.username,
        req.body ?? {}
      );
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  // Watched review rewards configuration (admin only)
  router.get('/admin/watched-rewards', requireAdmin, (_req, res) => {
    res.json(getWatchedReviewRewardSettings(db));
  });

  router.patch('/admin/watched-rewards', requireAdmin, (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = updateWatchedReviewRewardSettings(
        db,
        req.currentUser!.id,
        req.currentUser!.username,
        req.body ?? {}
      );
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  // Shop & user inventory
  router.get('/shop/items', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(listShopItemsForUser(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.get('/shop/inventory', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(listUserInventory(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.get('/shop/cosmetics', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getUserMiniGameCosmetics(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.get('/shop/inventory/users', requireAuth, (_req: AuthenticatedRequest, res, next) => {
    try {
      res.json(listInventoryUsers(db));
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/shop/inventory/users/:userId',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const targetUserId = parsePositiveIntParam(req.params.userId, 'user_id');
        res.json(getUserInventoryOverview(db, targetUserId));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/shop/purchase', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res
        .status(201)
        .json(
          purchaseShopItem(
            db,
            req.currentUser!.id,
            req.body?.item_id,
            req.body?.quantity
          )
        );
    } catch (err) {
      next(err);
    }
  });

  router.post('/shop/inventory/:itemId/use', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const itemId = Array.isArray(req.params.itemId) ? req.params.itemId[0] : req.params.itemId;
      res.json(useInventoryItem(db, req.currentUser!.id, itemId, req.body ?? {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/shop/inventory/:itemId/sell', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const itemId = Array.isArray(req.params.itemId) ? req.params.itemId[0] : req.params.itemId;
      res.json(sellInventoryItem(db, req.currentUser!.id, itemId, req.body?.quantity));
    } catch (err) {
      next(err);
    }
  });

  router.get('/shop/inventory/passive-bonus', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getInventoryPassiveBonusStatus(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/shop/inventory/claim-passive-bonus',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(claimInventoryPassiveBonus(db, req.currentUser!.id));
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/shop/trade-partners', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(listTradePartners(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.get('/shop/trades', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(listUserTrades(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/shop/trades', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const created = createItemTrade(db, req.currentUser!.id, req.body ?? {});
      realtimeHub.notifyUsers([created.recipient_id, created.sender_id], {
        scope: 'trades',
        action: 'created',
        trade_id: created.id,
      });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.post('/shop/trades/:tradeId/accept', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const tradeId = parsePositiveIntParam(req.params.tradeId, 'trade_id');
      const updated = acceptItemTrade(db, req.currentUser!.id, tradeId);
      realtimeHub.notifyUsers([updated.sender_id, updated.recipient_id], {
        scope: 'trades',
        action: 'updated',
        trade_id: updated.id,
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post('/shop/trades/:tradeId/reject', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const tradeId = parsePositiveIntParam(req.params.tradeId, 'trade_id');
      const updated = rejectItemTrade(db, req.currentUser!.id, tradeId);
      realtimeHub.notifyUsers([updated.sender_id, updated.recipient_id], {
        scope: 'trades',
        action: 'updated',
        trade_id: updated.id,
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post('/shop/trades/:tradeId/cancel', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const tradeId = parsePositiveIntParam(req.params.tradeId, 'trade_id');
      const updated = cancelItemTrade(db, req.currentUser!.id, tradeId);
      realtimeHub.notifyUsers([updated.sender_id, updated.recipient_id], {
        scope: 'trades',
        action: 'updated',
        trade_id: updated.id,
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  // Serve server-cached shop item images directly from our server
  router.get('/shop/images/:imageId', requireAuth, (req, res, next) => {
    try {
      const imageId = Array.isArray(req.params.imageId) ? req.params.imageId[0] : req.params.imageId;
      const image = getCachedShopImage(db, imageId ?? '');
      res.setHeader('Content-Type', image.content_type);
      res.setHeader('Content-Length', String(image.size_bytes));
      res.setHeader('ETag', `"${image.id}-${image.size_bytes}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      res.send(image.data);
    } catch (err) {
      next(err);
    }
  });

  // Upload shop item image directly from disk or clipboard (admin only)
  router.post(
    '/admin/shop/images',
    requireAdmin,
    newsUploadRateLimiter,
    express.raw({
      type: [
        'image/png',
        'image/jpeg',
        'image/webp',
        'image/gif',
        'image/avif',
        'application/octet-stream',
      ],
      limit: '5mb',
    }),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const saved = await saveUploadedShopImage(db, buffer);
        res.status(201).json(saved);
      } catch (err) {
        next(err);
      }
    }
  );

  // Admin shop item creation, availability, pricing, description, selling, passive bonus & trading management
  router.get('/admin/shop/items', requireAdmin, (_req, res) => {
    res.json(listShopItemsForAdmin(db));
  });

  router.post('/admin/shop/items', requireAdmin, async (req, res, next) => {
    try {
      const body = { ...(req.body ?? {}) };
      if (body.icon_url !== undefined) {
        body.icon_url = await resolveAndCacheShopImageUrl(db, body.icon_url, {
          imageFetcher: options.shopImageFetcher,
        });
      }
      res.status(201).json(createShopItemForAdmin(db, body));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/shop/items/:itemId', requireAdmin, async (req, res, next) => {
    try {
      const itemId = Array.isArray(req.params.itemId) ? req.params.itemId[0] : req.params.itemId;
      const body = { ...(req.body ?? {}) };
      if (body.icon_url !== undefined) {
        body.icon_url = await resolveAndCacheShopImageUrl(db, body.icon_url, {
          imageFetcher: options.shopImageFetcher,
        });
      }
      res.json(updateShopItemForAdmin(db, itemId, body));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/admin/shop/items/:itemId/grant',
    requireAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const itemId = Array.isArray(req.params.itemId) ? req.params.itemId[0] : req.params.itemId;
        const result = grantShopItemForAdmin(
          db,
          itemId,
          {
            user_id: req.body?.user_id,
            quantity: req.body?.quantity,
          },
          req.currentUser!.id
        );
        realtimeHub.notifyUsers([result.user.id], {
          scope: 'inventory_grants',
          action: 'created',
        });
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // Collectible crafting recipes & fusion execution
  router.get('/shop/craft-recipes', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(listCraftRecipesForUser(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/shop/craft', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const result = executeCraftRecipe(db, req.currentUser!.id, {
        recipe_id: req.body?.recipe_id,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/shop/craft-recipes', requireAdmin, (_req, res, next) => {
    try {
      res.json(listCraftRecipesForAdmin(db));
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/shop/craft-recipes', requireAdmin, (req, res, next) => {
    try {
      res.status(201).json(createCraftRecipeForAdmin(db, req.body ?? {}));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/shop/craft-recipes/:recipeId', requireAdmin, (req, res, next) => {
    try {
      const recipeId = Number(req.params.recipeId);
      res.json(updateCraftRecipeForAdmin(db, recipeId, req.body ?? {}));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/admin/shop/craft-recipes/:recipeId', requireAdmin, (req, res, next) => {
    try {
      const recipeId = Number(req.params.recipeId);
      res.json(deleteCraftRecipeForAdmin(db, recipeId));
    } catch (err) {
      next(err);
    }
  });

  // Personal Den («Берлога») gallery wall & visiting other players' rooms
  router.get('/den', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getDenState(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.get('/den/players', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(listDenPlayers(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.get('/den/players/:userId', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const targetUserId = parsePositiveIntParam(req.params.userId, 'user_id');
      res.json(getPlayerDenState(db, req.currentUser!.id, targetUserId));
    } catch (err) {
      next(err);
    }
  });

  router.post('/den/wall', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.status(201).json(addDenWallPlacement(db, req.currentUser!.id, req.body ?? {}));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/den/wall/:placementId', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const placementId = parsePositiveIntParam(req.params.placementId, 'placement_id');
      res.json(updateDenWallPlacement(db, req.currentUser!.id, placementId, req.body ?? {}));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/den/wall/:placementId', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const placementId = parsePositiveIntParam(req.params.placementId, 'placement_id');
      res.json(removeDenWallPlacement(db, req.currentUser!.id, placementId));
    } catch (err) {
      next(err);
    }
  });

  router.post('/den/wall/expand', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(expandDenWallSegment(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  // Custom images uploaded by owners of shapeshifter paintings («Картина «Перевёртыш»»)
  router.post(
    '/den/images',
    requireAuth,
    newsUploadRateLimiter,
    express.raw({
      type: [
        'image/png',
        'image/jpeg',
        'image/webp',
        'image/gif',
        'image/avif',
        'application/octet-stream',
      ],
      limit: '5mb',
    }),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const saved = await saveUploadedDenImage(db, req.currentUser!.id, buffer);
        res.status(201).json(saved);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/den/images/:imageId', requireAuth, (req, res, next) => {
    try {
      const imageId = Array.isArray(req.params.imageId)
        ? req.params.imageId[0]
        : req.params.imageId;
      const image = getDenCustomImageById(db, imageId);
      if (!image) {
        throw new AppError(404, 'Изображение не найдено.');
      }
      res.setHeader('Content-Type', image.content_type);
      res.setHeader('Content-Length', String(image.size_bytes));
      res.setHeader('ETag', `"${image.id}-${image.size_bytes}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      res.send(image.data);
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/den/settings', requireAdmin, (_req, res, next) => {
    try {
      res.json(getDenSettings(db));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/den/settings', requireAdmin, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(
        updateDenSettings(db, req.body ?? {}, {
          id: req.currentUser!.id,
          username: req.currentUser!.username,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // Site-wide marquee notifications (incoming trades + admin shop assortment announcements)
  router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getUserNotifications(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/notifications/trades/seen', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = markTradesNotificationSeen(db, req.currentUser!.id);
      realtimeHub.notifyUsers([req.currentUser!.id], { scope: 'trades', action: 'seen' });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post('/notifications/shop/seen', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = markShopNotificationSeen(db, req.currentUser!.id);
      realtimeHub.notifyUsers([req.currentUser!.id], { scope: 'shop', action: 'seen' });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/notifications/inventory-grants/seen',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const updated = markInventoryGrantsNotificationSeen(db, req.currentUser!.id);
        realtimeHub.notifyUsers([req.currentUser!.id], {
          scope: 'inventory_grants',
          action: 'seen',
        });
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/notifications/news-comments/seen',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const rawPostId = req.body?.post_id;
        let postId: number | null = null;
        if (rawPostId !== undefined && rawPostId !== null && rawPostId !== '') {
          const parsed = Number(rawPostId);
          if (!Number.isInteger(parsed) || parsed <= 0) {
            throw new AppError(400, 'Некорректный идентификатор поста.');
          }
          postId = parsed;
        }
        const updated = markNewsCommentsNotificationSeen(db, req.currentUser!.id, postId);
        realtimeHub.notifyUsers([req.currentUser!.id], {
          scope: 'news_comments',
          action: 'seen',
          ...(postId !== null ? { post_id: postId } : {}),
        });
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/notifications/year-recap-reveal/seen',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const rawYear = req.body?.year;
        let parsedYear: number | null = null;
        if (rawYear !== undefined && rawYear !== null && rawYear !== '') {
          const num = Number(rawYear);
          if (!Number.isInteger(num) || num < 2000 || num > 2100) {
            throw new AppError(400, 'Некорректный год итогов.');
          }
          parsedYear = num;
        }
        const updated = markYearRecapRevealNotificationSeen(db, req.currentUser!.id, parsedYear);
        realtimeHub.notifyUsers([req.currentUser!.id], {
          scope: 'year_recap',
          action: 'seen',
          ...(parsedYear !== null ? { year: parsedYear } : {}),
        });
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/admin/notifications/shop', requireAdmin, (_req, res, next) => {
    try {
      res.json({ announcement: getActiveShopAnnouncement(db) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/notifications/shop', requireAdmin, (req: AuthenticatedRequest, res, next) => {
    try {
      const announcement = publishShopAnnouncement(db, req.currentUser!.id, req.body?.message);
      realtimeHub.notifyAllAuthenticated({
        scope: 'shop',
        action: 'published',
        announcement_id: announcement.id,
      });
      res.status(201).json({ announcement });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/admin/notifications/shop', requireAdmin, (_req, res, next) => {
    try {
      const result = clearShopAnnouncement(db);
      realtimeHub.notifyAllAuthenticated({
        scope: 'shop',
        action: 'cleared',
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // === Pixel Fantasy Idle RPG («Хроники Элдории») ===
  router.get('/idle-rpg/world', requireAuth, (_req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getEldoriaWorldRegistry(db).toDto());
    } catch (err) {
      next(err);
    }
  });

  router.get('/idle-rpg/state', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getIdleRpgState(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.get('/idle-rpg/tavern-patrons', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getTavernPatrons(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/character', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.status(201).json(createIdleRpgCharacter(db, req.currentUser!.id, req.body ?? {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/tick', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(tickIdleRpg(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/travel', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(travelToLocation(db, req.currentUser!.id, req.body?.location_id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/equip', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(equipRpgItem(db, req.currentUser!.id, req.body?.instance_id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/unequip', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(unequipRpgSlot(db, req.currentUser!.id, req.body?.slot));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/sell', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(sellRpgItem(db, req.currentUser!.id, req.body?.instance_id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/shop/buy', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(
        buyNpcShopItem(db, req.currentUser!.id, req.body?.npc_id, req.body?.template_id)
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/rest', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(restAtPeacefulLocation(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/wake', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(wakeUpFromSleep(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/talk', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(talkToNpc(db, req.currentUser!.id, req.body?.npc_id, Boolean(req.body?.is_ambient)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/combat/enter', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(enterBattleArena(db, req.currentUser!.id, req.body?.enemy_id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/combat/leave', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(leaveBattleArena(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/npcs/relocate', requireAdmin, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(
        relocateNpcForPlayer(db, req.currentUser!.id, {
          npc_id: req.body?.npc_id,
          location_id: req.body?.location_id,
          zone_id: req.body?.zone_id,
          greeting: req.body?.greeting,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/party/recruit', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(recruitCompanion(db, req.currentUser!.id, req.body?.npc_id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/party/dismiss', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(dismissCompanion(db, req.currentUser!.id, req.body?.npc_id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/party/equip', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(equipCompanionItem(db, req.currentUser!.id, req.body?.npc_id, req.body?.instance_id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/party/unequip', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(unequipCompanionSlot(db, req.currentUser!.id, req.body?.npc_id, req.body?.slot));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/use-item', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(
        useRpgConsumable(
          db,
          req.currentUser!.id,
          req.body?.instance_id,
          Date.now(),
          req.body?.target_npc_id
        )
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/quests/accept', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(acceptQuest(db, req.currentUser!.id, req.body?.quest_id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/idle-rpg/quests/choose', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const result = resolveQuestChoice(
        db,
        req.currentUser!.id,
        req.body?.quest_id,
        req.body?.choice_id
      );
      if (result.completion && (result.completion.site_coins_awarded > 0 || result.completion.site_item_awarded)) {
        realtimeHub.notifyUsers([req.currentUser!.id], { scope: 'shop', action: 'updated' });
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/idle-rpg/quests/skirmish-start',
    requireAuth,
    rpgSkirmishRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(startQuestSkirmish(db, req.currentUser!.id, req.body?.quest_id));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/idle-rpg/quests/skirmish-complete',
    requireAuth,
    rpgSkirmishRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(
          completeQuestSkirmish(
            db,
            req.currentUser!.id,
            req.body?.quest_id,
            req.body?.session_token,
            req.body?.summary
          )
        );
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/idle-rpg/castle/blackjack/state',
    requireAuth,
    rpgCastleRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(getCastleBlackjackState(db, req.currentUser!.id));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/idle-rpg/castle/blackjack/deal',
    requireAuth,
    rpgCastleRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(dealCastleBlackjackHand(db, req.currentUser!.id, req.body?.bet));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/idle-rpg/castle/blackjack/action',
    requireAuth,
    rpgCastleRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(actCastleBlackjackHand(db, req.currentUser!.id, req.body?.action));
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/idle-rpg/castle/slots/state',
    requireAuth,
    rpgCastleRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(getCastleSlotsState(db, req.currentUser!.id));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/idle-rpg/castle/slots/spin',
    requireAuth,
    rpgCastleRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(spinCastleSlots(db, req.currentUser!.id, req.body?.bet));
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/idle-rpg/castle/dice-poker/state',
    requireAuth,
    rpgCastleRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(getCastleDicePokerState(db, req.currentUser!.id));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/idle-rpg/castle/dice-poker/start',
    requireAuth,
    rpgCastleRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(startCastleDicePokerRound(db, req.currentUser!.id, req.body?.bet));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/idle-rpg/castle/dice-poker/reroll',
    requireAuth,
    rpgCastleRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(
          rerollCastleDicePokerRound(
            db,
            req.currentUser!.id,
            req.body?.reroll_indices,
            Date.now(),
            req.body?.host
          )
        );
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/idle-rpg/castle/construction/start',
    requireAuth,
    rpgCastleRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(startCastleRoomConstruction(db, req.currentUser!.id, req.body?.room_id));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/idle-rpg/castle/construction/sync',
    requireAuth,
    rpgCastleRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(syncCastleConstruction(db, req.currentUser!.id));
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/admin/idle-rpg/players', requireAdmin, (_req: AuthenticatedRequest, res, next) => {
    try {
      res.json(listIdleRpgPlayersForAdmin(db));
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/admin/idle-rpg/players/:userId',
    requireAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(getIdleRpgPlayerDetailForAdmin(db, req.params.userId));
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/admin/idle-rpg/quests', requireAdmin, (_req: AuthenticatedRequest, res, next) => {
    try {
      res.json(listIdleRpgQuestRewardsForAdmin(db));
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/admin/idle-rpg/quests/:questId/rewards',
    requireAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const updated = updateIdleRpgQuestRewardsForAdmin(
          db,
          req.params.questId,
          {
            site_coins: req.body?.site_coins,
            site_inventory_item_id: req.body?.site_inventory_item_id,
          },
          { id: req.currentUser!.id, username: req.currentUser!.username }
        );
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/admin/idle-rpg/quests/:questId/rewards',
    requireAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const reset = resetIdleRpgQuestRewardsForAdmin(db, req.params.questId);
        res.json(reset);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/admin/idle-rpg/fatigue-settings',
    requireAdmin,
    (_req: AuthenticatedRequest, res, next) => {
      try {
        res.json(getIdleRpgFatigueSettings(db));
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/admin/idle-rpg/fatigue-settings',
    requireAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const updated = updateIdleRpgFatigueSettings(db, req.body ?? {}, {
          id: req.currentUser!.id,
          username: req.currentUser!.username,
        });
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/admin/idle-rpg/site-coins-limit',
    requireAdmin,
    (_req: AuthenticatedRequest, res, next) => {
      try {
        res.json(getIdleRpgSiteCoinsLimitSettings(db));
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/admin/idle-rpg/site-coins-limit',
    requireAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const updated = updateIdleRpgSiteCoinsLimitSettings(db, req.body ?? {}, {
          id: req.currentUser!.id,
          username: req.currentUser!.username,
        });
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/admin/idle-rpg/entities/:entityType',
    requireAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const result = upsertEldoriaEntity(db, req.params.entityType, req.body, {
          id: req.currentUser!.id,
          username: req.currentUser!.username,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/admin/idle-rpg/entities/:entityType/:entityId',
    requireAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const result = deleteOrResetEldoriaEntity(
          db,
          req.params.entityType,
          req.params.entityId
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/admin/idle-rpg/npcs/:npcId/relocate',
    requireAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const result = relocateEldoriaNpcGlobal(
          db,
          req.params.npcId,
          {
            location_id: req.body?.location_id,
            zone_id: req.body?.zone_id,
            greeting: req.body?.greeting,
          },
          { id: req.currentUser!.id, username: req.currentUser!.username }
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/admin/idle-rpg/audio',
    requireAdmin,
    express.raw({
      type: [
        'audio/wav',
        'audio/wave',
        'audio/x-wav',
        'audio/mpeg',
        'audio/mp3',
        'audio/ogg',
        'audio/webm',
        'audio/mp4',
        'audio/aac',
        'audio/flac',
        'audio/*',
        'application/octet-stream',
      ],
      limit: '8mb',
    }),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        let rawFilename = '';
        if (typeof req.headers['x-audio-filename'] === 'string') {
          try {
            rawFilename = decodeURIComponent(req.headers['x-audio-filename']);
          } catch {
            throw new AppError(400, 'Некорректное имя аудиофайла в заголовке.');
          }
        }
        const saved = await saveUploadedEldoriaAudio(
          db,
          { id: req.currentUser!.id, username: req.currentUser!.username },
          buffer,
          req.headers['content-type'],
          rawFilename
        );
        res.status(201).json(saved);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/idle-rpg/audio/:audioId', requireAuth, (req, res, next) => {
    try {
      const audioId = Array.isArray(req.params.audioId)
        ? req.params.audioId[0]
        : req.params.audioId;
      const audio = getEldoriaAudioById(db, audioId ?? '');
      res.setHeader('Content-Type', audio.content_type);
      res.setHeader('Content-Length', String(audio.size_bytes));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; media-src 'self'; sandbox");
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      res.send(audio.data);
    } catch (err) {
      next(err);
    }
  });

  // News Feed (admin & selected users can publish posts with attached raster images)
  router.get('/news/settings', requireAuth, (_req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getNewsSettings(db));
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/news/settings', requireAdmin, (_req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getNewsSettings(db));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/news/settings', requireAdmin, (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = updateNewsSettings(db, req.currentUser!.id, req.currentUser!.username, {
        max_images_per_post: req.body?.max_images_per_post,
        coins_per_like: req.body?.coins_per_like,
        daily_like_reward_cap: req.body?.daily_like_reward_cap,
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.get('/news/unread', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getUnreadNewsStatus(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/news/views',
    requireAuth,
    newsViewsRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(markNewsPostsViewed(db, req.currentUser!, req.body?.post_ids));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/news/views/all',
    requireAuth,
    newsViewsRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(markAllNewsPostsViewed(db, req.currentUser!));
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/news', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const rawLimit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 100;
      const limit = Number.isFinite(rawLimit) ? rawLimit : 100;
      let beforeId: number | null = null;
      if (typeof req.query.before_id === 'string' && req.query.before_id.trim() !== '') {
        beforeId = parsePositiveIntParam(req.query.before_id, 'before_id');
      }
      const totalCount = countNewsPosts(db);
      res.setHeader('X-Total-Count', String(totalCount));
      res.json(listNewsPosts(db, limit, req.currentUser!.id, beforeId));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/news',
    requireAuth,
    newsPostRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const created = createNewsPost(db, req.currentUser!, {
          title: req.body?.title,
          body: req.body?.body,
          image_urls: req.body?.image_urls,
          censored_image_urls: req.body?.censored_image_urls,
          is_pinned: req.body?.is_pinned,
        });
        res.status(201).json(created);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/news/:postId', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const postId = parsePositiveIntParam(req.params.postId, 'post_id');
      res.json(getNewsPostById(db, postId, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/news/:postId', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const postId = parsePositiveIntParam(req.params.postId, 'post_id');
      const updated = updateNewsPost(db, req.currentUser!, postId, {
        title: req.body?.title,
        body: req.body?.body,
        image_urls: req.body?.image_urls,
        censored_image_urls: req.body?.censored_image_urls,
        is_pinned: req.body?.is_pinned,
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/news/:postId', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const postId = parsePositiveIntParam(req.params.postId, 'post_id');
      const { deleted, notified_user_ids } = deleteNewsPost(db, req.currentUser!, postId);
      if (notified_user_ids.length > 0) {
        realtimeHub.notifyUsers(notified_user_ids, {
          scope: 'news_comments',
          action: 'deleted',
          post_id: postId,
        });
      }
      res.json({ deleted });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/news/:postId/like',
    requireAuth,
    newsLikeRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const postId = parsePositiveIntParam(req.params.postId, 'post_id');
        res.json(toggleNewsPostLike(db, req.currentUser!, postId));
      } catch (err) {
        next(err);
      }
    }
  );

  router.put('/news/:postId/collapsed', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const postId = parsePositiveIntParam(req.params.postId, 'post_id');
      res.json(setNewsPostCollapsed(db, req.currentUser!.id, postId, req.body?.collapsed));
    } catch (err) {
      next(err);
    }
  });

  router.get('/news/:postId/comments', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const postId = parsePositiveIntParam(req.params.postId, 'post_id');
      res.json(listNewsPostComments(db, postId, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/news/:postId/comments',
    requireAuth,
    newsCommentRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const postId = parsePositiveIntParam(req.params.postId, 'post_id');
        const { comment, comments_count, notified_user_ids } = createNewsPostComment(
          db,
          req.currentUser!,
          postId,
          {
            body: req.body?.body,
            parent_comment_id: req.body?.parent_comment_id,
          }
        );
        if (notified_user_ids.length > 0) {
          realtimeHub.notifyUsers(notified_user_ids, {
            scope: 'news_comments',
            action: 'created',
            post_id: postId,
          });
        }
        res.status(201).json({ comment, comments_count });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/news/:postId/comments/:commentId/like',
    requireAuth,
    newsLikeRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const postId = parsePositiveIntParam(req.params.postId, 'post_id');
        const commentId = parsePositiveIntParam(req.params.commentId, 'comment_id');
        res.json(toggleNewsPostCommentLike(db, req.currentUser!, postId, commentId));
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/news/:postId/comments/:commentId',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const postId = parsePositiveIntParam(req.params.postId, 'post_id');
        const commentId = parsePositiveIntParam(req.params.commentId, 'comment_id');
        const { deleted, comments_count, notified_user_ids } = deleteNewsPostComment(
          db,
          req.currentUser!,
          postId,
          commentId
        );
        if (notified_user_ids.length > 0) {
          realtimeHub.notifyUsers(notified_user_ids, {
            scope: 'news_comments',
            action: 'deleted',
            post_id: postId,
          });
        }
        res.json({ deleted, comments_count });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/news/images',
    requireAuth,
    newsUploadRateLimiter,
    express.raw({
      type: [
        'image/png',
        'image/jpeg',
        'image/webp',
        'image/gif',
        'image/avif',
        'video/mp4',
        'application/octet-stream',
      ],
      limit: '15mb',
    }),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const saved = await saveUploadedNewsImage(db, req.currentUser!, buffer);
        res.status(201).json(saved);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/news/images/from-url',
    requireAuth,
    newsUploadRateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const saved = await saveRemoteNewsImage(db, req.currentUser!, req.body?.url, {
          imageFetcher: options.shopImageFetcher,
        });
        res.status(201).json(saved);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/news/images/:imageId', requireAuth, (req, res, next) => {
    try {
      const imageId = Array.isArray(req.params.imageId) ? req.params.imageId[0] : req.params.imageId;
      const image = getNewsImageById(db, imageId ?? '');
      const totalBytes = image.data.length;

      res.setHeader('Content-Type', image.content_type);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('ETag', `"${image.id}-${totalBytes}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; media-src 'self'; sandbox");
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');

      const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
      if (rangeHeader && totalBytes > 0) {
        const rangeMatch = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
        if (!rangeMatch || (!rangeMatch[1] && !rangeMatch[2])) {
          res.setHeader('Content-Range', `bytes */${totalBytes}`);
          res.status(416).end();
          return;
        }

        let start: number;
        let end: number;
        if (!rangeMatch[1]) {
          const suffixLen = Number(rangeMatch[2]);
          if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
            res.setHeader('Content-Range', `bytes */${totalBytes}`);
            res.status(416).end();
            return;
          }
          start = Math.max(0, totalBytes - suffixLen);
          end = totalBytes - 1;
        } else {
          start = Number(rangeMatch[1]);
          end = rangeMatch[2] ? Math.min(totalBytes - 1, Number(rangeMatch[2])) : totalBytes - 1;
        }

        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= totalBytes) {
          res.setHeader('Content-Range', `bytes */${totalBytes}`);
          res.status(416).end();
          return;
        }

        const chunk = image.data.subarray(start, end + 1);
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${totalBytes}`);
        res.setHeader('Content-Length', String(chunk.length));
        res.send(chunk);
        return;
      }

      res.setHeader('Content-Length', String(totalBytes));
      res.send(image.data);
    } catch (err) {
      next(err);
    }
  });

  // Club Year in Review ("Итоги года")
  router.get('/year-recap', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getYearRecapOverview(db, req.currentUser!, req.query.year));
    } catch (err) {
      next(err);
    }
  });

  router.get('/year-recap/search', requireAuth, metadataRateLimiter, async (req: AuthenticatedRequest, res, next) => {
    try {
      const results = await searchClubTitlesForYearRecap(
        db,
        req.currentUser!,
        req.query.category,
        req.query.q,
        {
          tmdbClient,
          igdbClient,
          mangadexClient,
          comicvineClient,
        }
      );
      res.json(results);
    } catch (err) {
      next(err);
    }
  });

  router.put('/year-recap/entry', requireAuth, yearRecapEntryRateLimiter, async (req: AuthenticatedRequest, res, next) => {
    try {
      const saved = await upsertYearRecapEntry(
        db,
        req.currentUser!,
        {
          year: req.body?.year,
          category: req.body?.category,
          rank: req.body?.rank,
          club_title_id: req.body?.club_title_id,
          tmdb_id: req.body?.tmdb_id,
          tmdb_media_type: req.body?.tmdb_media_type,
          igdb_id: req.body?.igdb_id,
          mangadex_id: req.body?.mangadex_id,
          comicvine_id: req.body?.comicvine_id,
          title_name: req.body?.title_name,
          release_year: req.body?.release_year,
          cover_url: req.body?.cover_url,
          note: req.body?.note,
          add_to_watched: req.body?.add_to_watched,
          watched_rating: req.body?.watched_rating,
        },
        {
          tmdbClient,
          igdbClient,
          mangadexClient,
          comicvineClient,
        }
      );
      res.json(saved);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/year-recap/entry', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const result = deleteYearRecapEntry(
        db,
        req.currentUser!,
        req.body?.year ?? req.query.year,
        req.body?.category ?? req.query.category,
        req.body?.rank ?? req.query.rank
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/year-recap/swap', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const entries = swapYearRecapRanks(
        db,
        req.currentUser!,
        req.body?.year,
        req.body?.category,
        req.body?.from_rank,
        req.body?.to_rank
      );
      res.json(entries);
    } catch (err) {
      next(err);
    }
  });

  router.put(
    '/year-recap/category-partial',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const result = setYearRecapCategoryPartial(
          db,
          req.currentUser!,
          req.body?.year,
          req.body?.category,
          req.body?.allow_partial
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/year-recap/views',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const result = recordYearRecapViews(
          db,
          req.currentUser!,
          req.body?.year,
          req.body?.target_user_id,
          req.body?.category,
          req.body?.ranks
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/year-recap/rewards/claim',
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const result = claimYearRecapReward(
          db,
          req.currentUser!,
          req.body?.year,
          req.body?.reward_type
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/year-recap/images',
    requireAuth,
    newsUploadRateLimiter,
    express.raw({
      type: [
        'image/png',
        'image/jpeg',
        'image/webp',
        'image/gif',
        'image/avif',
        'application/octet-stream',
      ],
      limit: '6mb',
    }),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const saved = await saveYearRecapCoverImage(db, req.currentUser!, buffer);
        res.status(201).json(saved);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/year-recap/images/:imageId', requireAuth, (req, res, next) => {
    try {
      const imageId = Array.isArray(req.params.imageId) ? req.params.imageId[0] : req.params.imageId;
      const image = getYearRecapCoverImageById(db, imageId ?? '');
      const etag = `"${image.id}-${image.size_bytes}"`;

      res.setHeader('Content-Type', image.content_type);
      res.setHeader('ETag', etag);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');

      if (req.headers['if-none-match'] === etag) {
        res.status(304).end();
        return;
      }

      res.send(image.data);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/admin/year-recap/years',
    requireAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const created = createYearRecapYear(db, req.body?.year);
        realtimeHub.notifyAllAuthenticated({
          scope: 'year_recap',
          action: 'created',
          year: created.year,
          is_revealed: created.is_revealed,
        });
        res.status(201).json(created);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/admin/year-recap/years/:year/reveal',
    requireAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const isRevealed = Boolean(req.body?.is_revealed);
        const updated = setYearRecapRevealed(db, req.params.year, isRevealed, req.currentUser!);
        realtimeHub.notifyAllAuthenticated({
          scope: 'year_recap',
          action: 'updated',
          year: updated.year,
          is_revealed: updated.is_revealed,
        });
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  // Admin: DB image storage stats & WebP migration + SQLite VACUUM trigger
  router.get('/admin/storage/images', requireAdmin, (_req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getImageStorageStats(db));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/admin/storage/images/optimize',
    requireAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const vacuumOnly = req.body?.vacuum_only === true;
        const forceVacuum = req.body?.force_vacuum === true || req.body?.vacuum === true;
        const result = startImageOptimizationJob(db, {
          trigger: 'manual',
          vacuumOnly,
          forceVacuum,
        });
        res.status(result.started ? 202 : 200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // Admin: Audio storage stats & single-worker Opus migration trigger
  router.get('/admin/storage/audio', requireAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      await checkFfmpegOpusAvailable();
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      res.json(getAudioStorageStats(db, { forceRefresh }));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/admin/storage/audio/optimize',
    requireAdmin,
    (_req: AuthenticatedRequest, res, next) => {
      try {
        const result = startAudioOptimizationJob(db, {
          trigger: 'manual',
        });
        res.status(result.started ? 202 : 200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // -------------------------------------------------------------------------
  // New Year Quest ("Пропажа Снежка") & Mascot Arrangement Presets
  // -------------------------------------------------------------------------
  const nyQuestActionRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 60,
    message: 'Слишком частые запросы к новогоднему квесту. Попробуйте через пару секунд.',
  });

  router.get('/ny-quest/state', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getNyQuestStateForUser(db, req.currentUser!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/ny-quest/spawn',
    requireAuth,
    nyQuestActionRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const result = requestNyQuestClueSpawn(db, req.currentUser!.id, {
          surface_id: req.body?.surface_id,
          surface_label: req.body?.surface_label,
          source_type: req.body?.source_type,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/ny-quest/claim',
    requireAuth,
    nyQuestActionRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const result = claimNyQuestClueSpawn(db, req.currentUser!.id, req.body?.token);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/ny-quest/solve',
    requireAuth,
    nyQuestActionRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const result = solveNyQuest(db, req.currentUser!.id, req.body?.hypothesis_id);
        if (result.solved && !result.already_completed) {
          realtimeHub.notifyUsers([req.currentUser!.id], {
            scope: 'ny_quest',
            action: 'updated',
          });
        }
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/admin/ny-quest', requireAdmin, (_req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getNyQuestAdminOverview(db));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/ny-quest', requireAdmin, (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = updateNyQuestConfig(db, req.currentUser!, {
        active_preset: req.body?.active_preset,
        home_preset: req.body?.home_preset,
        required_clues: req.body?.required_clues,
        daily_clue_limit: req.body?.daily_clue_limit,
        reward_coins: req.body?.reward_coins,
      });
      realtimeHub.notifyAllAuthenticated({
        scope: 'ny_quest',
        action: 'updated',
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/admin/ny-quest/reset-user/:userId',
    requireAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const targetUserId = parsePositiveIntParam(req.params.userId, 'userId');
        const clearBadge = req.body?.clear_badge === true;
        const updated = resetNyQuestForUser(db, targetUserId, { clearBadge });
        realtimeHub.notifyUsers([targetUserId], {
          scope: 'ny_quest',
          action: 'updated',
        });
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/admin/ny-quest/new-cycle',
    requireAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const updated = startNewNyQuestCycle(db, req.currentUser!);
        realtimeHub.notifyAllAuthenticated({
          scope: 'ny_quest',
          action: 'updated',
        });
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  // Retro Console Emulator config, catalog, playtime rewards & admin management
  router.get('/retro/config', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(getRetroConfigForUser(db, req.currentUser!));
    } catch (err) {
      next(err);
    }
  });

  router.get('/retro/games', requireRetroAccess, (_req, res) => {
    res.json(listRetroGames(db));
  });

  router.get('/retro/rooms', requireRetroAccess, (_req, res) => {
    res.json({ rooms: retroRoomsHub.listRooms() });
  });

  router.get('/retro/covers/:coverId', requireRetroAccess, (req, res, next) => {
    try {
      const coverId = Array.isArray(req.params.coverId)
        ? req.params.coverId[0]
        : String(req.params.coverId ?? '');
      const cover = getRetroCoverById(db, coverId);
      res.setHeader('Content-Type', cover.content_type);
      res.setHeader('Content-Length', String(cover.size_bytes));
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.send(cover.data);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/retro/sessions/start',
    requireRetroAccess,
    retroSessionRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const result = startRetroPlaySession(db, req.currentUser!.id, req.body?.gameId);
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/retro/sessions/:sessionId/heartbeat',
    requireRetroAccess,
    retroSessionRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const sessionId = Array.isArray(req.params.sessionId)
          ? req.params.sessionId[0]
          : String(req.params.sessionId ?? '');
        const result = heartbeatRetroPlaySession(db, req.currentUser!.id, sessionId, {
          hasInputActivity: req.body?.hasInputActivity,
          frameHash: req.body?.frameHash,
          isFocused: req.body?.isFocused,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/retro/sessions/:sessionId/end',
    requireRetroAccess,
    retroSessionRateLimiter,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const sessionId = Array.isArray(req.params.sessionId)
          ? req.params.sessionId[0]
          : String(req.params.sessionId ?? '');
        const result = endRetroPlaySession(db, req.currentUser!.id, sessionId);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/admin/retro/rewards-settings', requireAdmin, (_req, res, next) => {
    try {
      res.json(getRetroRewardsSettings(db));
    } catch (err) {
      next(err);
    }
  });

  router.put(
    '/admin/retro/rewards-settings',
    requireAdmin,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const updated = updateRetroRewardsSettings(db, req.currentUser!, req.body ?? {});
        realtimeHub.notifyAllAuthenticated({
          scope: 'retro_config',
          action: 'updated',
        });
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/admin/retro/roms/upload',
    requireAdmin,
    retroRomUploadRateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const rawContentType = String(req.headers['content-type'] ?? '')
          .split(';')[0]
          .trim()
          .toLowerCase();
        if (
          rawContentType &&
          (rawContentType === 'application/json' ||
            rawContentType.endsWith('+json') ||
            rawContentType.startsWith('text/') ||
            rawContentType.startsWith('multipart/') ||
            rawContentType === 'application/x-www-form-urlencoded')
        ) {
          throw new AppError(
            400,
            'Неподдерживаемый Content-Type. Отправляйте ROM-файл бинарным потоком (application/octet-stream).'
          );
        }
        if (req.readableEnded) {
          throw new AppError(400, 'Загруженный файл пуст или тело запроса уже было прочитано.');
        }

        let rawFilename = 'rom.zip';
        if (typeof req.headers['x-rom-filename'] === 'string') {
          try {
            rawFilename = decodeURIComponent(req.headers['x-rom-filename']);
          } catch {
            throw new AppError(400, 'Некорректное имя ROM-файла в заголовке.');
          }
        }
        const rawCore =
          typeof req.headers['x-rom-core'] === 'string' ? req.headers['x-rom-core'].trim() : '';
        const rawPlatform =
          typeof req.headers['x-rom-platform'] === 'string'
            ? req.headers['x-rom-platform'].trim()
            : undefined;
        const declaredLen = req.headers['content-length']
          ? Number(req.headers['content-length'])
          : undefined;

        const saved = await saveUploadedRetroRomStream(req, {
          core: rawCore,
          platform: rawPlatform,
          originalFilename: rawFilename,
          declaredContentLength: declaredLen,
          db,
        });
        res.status(201).json(saved);
      } catch (err) {
        if (isAppError(err) && err.statusCode === 413) {
          if (!res.headersSent) {
            res.setHeader('Connection', 'close');
            res.status(413).json({ detail: err.detail });
          }
          res.once('finish', () => {
            try {
              req.destroy();
            } catch {
              // ignore stream destroy errors after response flush
            }
          });
          return;
        }
        next(err);
      }
    }
  );

  router.post(
    '/admin/retro/roms/cleanup-orphans',
    requireAdmin,
    (_req: AuthenticatedRequest, res, next) => {
      try {
        const result = cleanupOrphanUploadedRoms(db);
        res.json({ ok: true, ...result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/admin/retro/covers/upload',
    requireAdmin,
    retroRomUploadRateLimiter,
    express.raw({
      type: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'application/octet-stream'],
      limit: '6mb',
    }),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const saved = await saveUploadedRetroCover(db, req.currentUser!.id, buffer);
        res.status(201).json(saved);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/admin/retro/games', requireAdmin, (req: AuthenticatedRequest, res, next) => {
    try {
      const created = createRetroGame(db, req.currentUser!.id, req.body ?? {});
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/retro/games/:gameId', requireAdmin, (req: AuthenticatedRequest, res, next) => {
    try {
      const gameId = Array.isArray(req.params.gameId)
        ? req.params.gameId[0]
        : String(req.params.gameId ?? '');
      const updated = updateRetroGame(db, gameId, req.body ?? {});
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/admin/retro/games/:gameId', requireAdmin, (req: AuthenticatedRequest, res, next) => {
    try {
      const gameId = Array.isArray(req.params.gameId)
        ? req.params.gameId[0]
        : String(req.params.gameId ?? '');
      const deleted = deleteRetroGame(db, gameId, undefined, saveStatesRootDir);
      res.json(deleted);
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/v1', router);

  // Cloud Emulator Save States API (`/api/emulator/states*`)
  // Uses the same session-cookie authentication (`requireAuth` -> 401 when unauthenticated)
  // and strict CSRF/Origin guard mounted on `/api/emulator`.
  const emulatorStatesRouter = express.Router();
  emulatorStatesRouter.use(attachUser);
  emulatorStatesRouter.use(requireTermsAccepted);

  emulatorStatesRouter.get(
    '/states',
    requireAuth,
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rawGameId =
          typeof req.query.gameId === 'string' && req.query.gameId.trim().length > 0
            ? req.query.gameId.trim()
            : undefined;
        const result = listUserSaveStates(db, req.currentUser!.id, rawGameId);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  emulatorStatesRouter.put(
    '/states/:gameId/:slot',
    requireAuth,
    emulatorSaveStateRateLimiter,
    express.raw({
      type: 'application/octet-stream',
      limit: '25mb',
    }),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const gameId = Array.isArray(req.params.gameId)
          ? req.params.gameId[0]
          : String(req.params.gameId ?? '');
        const slot = Array.isArray(req.params.slot)
          ? req.params.slot[0]
          : String(req.params.slot ?? '');

        const headerTitle = req.headers['x-game-title'];
        const queryTitle = typeof req.query.gameTitle === 'string' ? req.query.gameTitle : undefined;
        const rawTitle =
          typeof headerTitle === 'string' && headerTitle.trim().length > 0
            ? headerTitle
            : queryTitle;

        const headerPlatform = req.headers['x-game-platform'];
        const queryPlatform =
          typeof req.query.platform === 'string' ? req.query.platform : undefined;
        const rawPlatform =
          typeof headerPlatform === 'string' && headerPlatform.trim().length > 0
            ? headerPlatform
            : queryPlatform;

        const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const saved = await saveUserSaveState(db, {
          userId: req.currentUser!.id,
          gameId,
          slot,
          gameTitle: rawTitle,
          platform: rawPlatform,
          rawBuffer: rawBody,
          saveStatesRootDir,
        });
        res.json(saved);
      } catch (err) {
        if (isAppError(err) && err.statusCode === 409) {
          res.status(409).json({ error: err.detail, detail: err.detail });
          return;
        }
        next(err);
      }
    }
  );

  emulatorStatesRouter.get(
    '/states/:gameId/:slot',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const gameId = Array.isArray(req.params.gameId)
          ? req.params.gameId[0]
          : String(req.params.gameId ?? '');
        const slot = Array.isArray(req.params.slot)
          ? req.params.slot[0]
          : String(req.params.slot ?? '');

        const { buffer } = await loadUserSaveState(db, {
          userId: req.currentUser!.id,
          gameId,
          slot,
          saveStatesRootDir,
        });
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Length', String(buffer.byteLength));
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.status(200).send(buffer);
      } catch (err) {
        next(err);
      }
    }
  );

  emulatorStatesRouter.delete(
    '/states/:gameId/:slot',
    requireAuth,
    emulatorSaveStateRateLimiter,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const gameId = Array.isArray(req.params.gameId)
          ? req.params.gameId[0]
          : String(req.params.gameId ?? '');
        const slot = Array.isArray(req.params.slot)
          ? req.params.slot[0]
          : String(req.params.slot ?? '');

        const deleted = await deleteUserSaveState(db, {
          userId: req.currentUser!.id,
          gameId,
          slot,
          saveStatesRootDir,
        });
        res.json(deleted);
      } catch (err) {
        next(err);
      }
    }
  );

  app.use('/api/emulator', emulatorStatesRouter);
  app.use('/api/emulator', (_req, res) => {
    res.status(404).json({ detail: 'Запрошенный API endpoint эмулятора не найден.' });
  });

  // Active P2P WebRTC multiplayer rooms (in-memory registry, protected by retro access)
  app.get(
    '/api/rooms',
    attachUser,
    requireTermsAccepted,
    requireRetroAccess,
    (_req, res) => {
      res.json({ rooms: retroRoomsHub.listRooms() });
    }
  );

  // SSRF-hardened cover image proxies for MangaDex & Comic Vine (strict host + path + magic-bytes allowlists)
  app.get(
    '/img/mangadex/:mangaId/:fileName',
    imageProxyRateLimiter,
    async (req: Request, res: Response) => {
      try {
        const mangaId = Array.isArray(req.params.mangaId)
          ? req.params.mangaId[0]
          : req.params.mangaId;
        const fileName = Array.isArray(req.params.fileName)
          ? req.params.fileName[0]
          : req.params.fileName;
        if (
          !mangaId ||
          !fileName ||
          !PROXY_MANGADEX_UUID_RE.test(mangaId) ||
          !PROXY_SAFE_FILENAME_RE.test(fileName) ||
          fileName.includes('..')
        ) {
          res.status(400).end();
          return;
        }

        let img = await fetchProxiedImage(
          `https://uploads.mangadex.org/covers/${mangaId}/${fileName}`,
          MANGADEX_PROXY_ALLOWED_HOSTS,
          proxyFetchFn
        );
        if (!img && fileName.endsWith('.512.jpg')) {
          const originalFileName = fileName.slice(0, -'.512.jpg'.length);
          if (PROXY_SAFE_FILENAME_RE.test(originalFileName) && !originalFileName.includes('..')) {
            img = await fetchProxiedImage(
              `https://uploads.mangadex.org/covers/${mangaId}/${originalFileName}`,
              MANGADEX_PROXY_ALLOWED_HOSTS,
              proxyFetchFn
            );
          }
        }
        if (!img) {
          res.status(404).end();
          return;
        }

        res.setHeader('Content-Type', img.contentType);
        res.setHeader('Content-Length', String(img.buffer.byteLength));
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
        res.send(img.buffer);
      } catch {
        res.status(502).end();
      }
    }
  );

  app.use('/img/comicvine', imageProxyRateLimiter, async (req: Request, res: Response) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.status(405).end();
        return;
      }
      const rawRel = req.path.replace(/^\/+/, '');
      if (!rawRel || rawRel.includes('..') || !PROXY_SAFE_COMICVINE_PATH_RE.test(rawRel)) {
        res.status(400).end();
        return;
      }

      const img = await fetchProxiedImage(
        `https://comicvine.gamespot.com/a/uploads/${rawRel}`,
        COMICVINE_PROXY_ALLOWED_HOSTS,
        proxyFetchFn
      );
      if (!img) {
        res.status(404).end();
        return;
      }

      res.setHeader('Content-Type', img.contentType);
      res.setHeader('Content-Length', String(img.buffer.byteLength));
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.send(img.buffer);
    } catch {
      res.status(502).end();
    }
  });

  // Fallback for unknown API routes
  app.use('/api/v1', (_req, res) => {
    res.status(404).json({ detail: 'Запрошенный API endpoint не найден.' });
  });

  // Unified error handler returning { detail: string }
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (isAppError(err)) {
      res.status(err.statusCode).json(
        err.softReject ? { detail: err.detail, soft_reject: true } : { detail: err.detail }
      );
      return;
    }
    if (
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      (err as { type?: unknown }).type === 'entity.too.large'
    ) {
      res.status(413).json({ detail: 'Размер запроса или файла превышает допустимый лимит.' });
      return;
    }
    console.error('[api-error]', err);
    res.status(500).json({ detail: 'Внутренняя ошибка сервера. Попробуйте позже.' });
  });

  return app;
}
