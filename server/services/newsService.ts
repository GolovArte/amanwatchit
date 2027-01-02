import crypto from 'crypto';
import type { AppDatabase } from '../db/database.ts';
import type {
  MarkNewsViewsResponseDTO,
  NewsImageUploadResponseDTO,
  NewsPostCommentDTO,
  NewsPostDTO,
  NewsSettingsDTO,
  NewsUnreadStatusDTO,
  ToggleNewsCommentLikeResponseDTO,
  ToggleNewsLikeResponseDTO,
  UserDTO,
  UserRole,
} from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';
import {
  fetchRemoteShopImage,
  type AllowedRasterMimeType,
  type ShopImageFetcher,
} from './shopImageCacheService.ts';
import { optimizeRasterImageToWebp } from './imageOptimizationService.ts';
import {
  NEWS_GIF_MAX_INPUT_BYTES,
  NEWS_MP4_CONTENT_TYPE,
  detectNewsAnimatedSourceType,
  optimizeNewsAnimationToMp4,
} from './videoOptimizationService.ts';

export const NEWS_IMAGE_PREFIX = '/api/v1/news/images/';
export const DEFAULT_MAX_NEWS_IMAGES_PER_POST = 4;
export const MAX_ALLOWED_NEWS_IMAGES_PER_POST = 20;
export const DEFAULT_NEWS_COINS_PER_LIKE = 1;
export const MAX_ALLOWED_NEWS_COINS_PER_LIKE = 1000;
export const MAX_DAILY_NEWS_LIKE_REWARD_COINS = 30;
export const DEFAULT_NEWS_DAILY_LIKE_REWARD_CAP = MAX_DAILY_NEWS_LIKE_REWARD_COINS;
export const MAX_ALLOWED_NEWS_DAILY_LIKE_REWARD_CAP = 10000;
export const MAX_NEWS_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MiB for static images
export const MAX_NEWS_GIF_BYTES = NEWS_GIF_MAX_INPUT_BYTES; // 15 MiB for GIF / MP4 before compression

const NEWS_SETTINGS_KEY = 'news_settings';
const VALID_NEWS_MEDIA_SEGMENT_RE = /^([a-f0-9]{32,64})(\.mp4)?$/;
const MAX_TITLE_LENGTH = 160;
const MAX_BODY_LENGTH = 8000;
const MAX_COMMENT_LENGTH = 2000;

interface StoredNewsSettings {
  max_images_per_post: number;
  coins_per_like: number;
  daily_like_reward_cap: number;
}

interface NewsPostRow {
  id: number;
  author_id: number;
  author_username: string;
  author_role: UserRole;
  title: string;
  body: string;
  image_urls_json: string;
  censored_image_urls_json?: string;
  is_pinned: number;
  collapsed_by_me?: number;
  likes_count: number;
  liked_by_me: number;
  comments_count: number;
  created_at: string;
  updated_at: string;
}

interface NewsPostCommentRow {
  id: number;
  post_id: number;
  parent_comment_id: number | null;
  author_id: number;
  author_username: string;
  author_role: UserRole;
  body: string;
  likes_count: number;
  liked_by_me: number;
  created_at: string;
}

export interface StoredNewsImageRow {
  id: string;
  uploaded_by_user_id: number | null;
  content_type: AllowedRasterMimeType | 'video/mp4';
  data: Buffer;
  size_bytes: number;
  created_at: string;
}

export function canUserPublishNews(user: Pick<UserDTO, 'role' | 'can_post_news'>): boolean {
  return user.role === 'admin' || Boolean(user.can_post_news);
}

function parseBoundedInt(raw: unknown, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num < min || num > max) {
    return fallback;
  }
  return num;
}

function assertBoundedInt(raw: unknown, label: string, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < min || raw > max) {
    throw new AppError(400, `Поле «${label}» должно быть целым числом от ${min} до ${max}.`);
  }
  return raw;
}

export function getNewsSettings(db: AppDatabase): NewsSettingsDTO {
  const row = db
    .prepare(
      `SELECT value, updated_by_username, updated_at
       FROM site_settings
       WHERE key = ?`
    )
    .get(NEWS_SETTINGS_KEY) as
    | { value: string; updated_by_username: string | null; updated_at: string | null }
    | undefined;

  if (!row) {
    return {
      max_images_per_post: DEFAULT_MAX_NEWS_IMAGES_PER_POST,
      coins_per_like: DEFAULT_NEWS_COINS_PER_LIKE,
      daily_like_reward_cap: DEFAULT_NEWS_DAILY_LIKE_REWARD_CAP,
      updated_by_username: null,
      updated_at: null,
    };
  }

  try {
    const parsed = JSON.parse(row.value) as Partial<StoredNewsSettings>;
    return {
      max_images_per_post: parseBoundedInt(
        parsed.max_images_per_post,
        DEFAULT_MAX_NEWS_IMAGES_PER_POST,
        0,
        MAX_ALLOWED_NEWS_IMAGES_PER_POST
      ),
      coins_per_like: parseBoundedInt(
        parsed.coins_per_like,
        DEFAULT_NEWS_COINS_PER_LIKE,
        0,
        MAX_ALLOWED_NEWS_COINS_PER_LIKE
      ),
      daily_like_reward_cap: parseBoundedInt(
        parsed.daily_like_reward_cap,
        DEFAULT_NEWS_DAILY_LIKE_REWARD_CAP,
        0,
        MAX_ALLOWED_NEWS_DAILY_LIKE_REWARD_CAP
      ),
      updated_by_username: row.updated_by_username,
      updated_at: row.updated_at,
    };
  } catch {
    return {
      max_images_per_post: DEFAULT_MAX_NEWS_IMAGES_PER_POST,
      coins_per_like: DEFAULT_NEWS_COINS_PER_LIKE,
      daily_like_reward_cap: DEFAULT_NEWS_DAILY_LIKE_REWARD_CAP,
      updated_by_username: row.updated_by_username,
      updated_at: row.updated_at,
    };
  }
}

export function updateNewsSettings(
  db: AppDatabase,
  adminUserId: number,
  adminUsername: string,
  payload: {
    max_images_per_post?: unknown;
    coins_per_like?: unknown;
    daily_like_reward_cap?: unknown;
  }
): NewsSettingsDTO {
  const current = getNewsSettings(db);

  const nextMaxImages =
    payload.max_images_per_post !== undefined
      ? assertBoundedInt(
          payload.max_images_per_post,
          'Максимум картинок в посте',
          0,
          MAX_ALLOWED_NEWS_IMAGES_PER_POST
        )
      : current.max_images_per_post;

  const nextCoinsPerLike =
    payload.coins_per_like !== undefined
      ? assertBoundedInt(
          payload.coins_per_like,
          'Е-баллов за 1 лайк',
          0,
          MAX_ALLOWED_NEWS_COINS_PER_LIKE
        )
      : current.coins_per_like;

  const nextDailyLikeRewardCap =
    payload.daily_like_reward_cap !== undefined
      ? assertBoundedInt(
          payload.daily_like_reward_cap,
          'Дневной лимит Е-баллов за лайки',
          0,
          MAX_ALLOWED_NEWS_DAILY_LIKE_REWARD_CAP
        )
      : current.daily_like_reward_cap;

  const serialized = JSON.stringify({
    max_images_per_post: nextMaxImages,
    coins_per_like: nextCoinsPerLike,
    daily_like_reward_cap: nextDailyLikeRewardCap,
  });

  db.prepare(
    `INSERT INTO site_settings (key, value, updated_by_user_id, updated_by_username, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_by_user_id = excluded.updated_by_user_id,
       updated_by_username = excluded.updated_by_username,
       updated_at = datetime('now')`
  ).run(NEWS_SETTINGS_KEY, serialized, adminUserId, adminUsername);

  return getNewsSettings(db);
}

function parseImageUrlsJson(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (u): u is string =>
        typeof u === 'string' &&
        u.startsWith(NEWS_IMAGE_PREFIX) &&
        VALID_NEWS_MEDIA_SEGMENT_RE.test(u.slice(NEWS_IMAGE_PREFIX.length))
    );
  } catch {
    return [];
  }
}

function loadViewerUsernamesByPostIds(
  db: AppDatabase,
  postIds: number[]
): Map<number, string[]> {
  const result = new Map<number, string[]>();
  if (postIds.length === 0) return result;

  const uniqueIds = Array.from(new Set(postIds));
  const placeholders = uniqueIds.map(() => '?').join(', ');
  const rows = db
    .prepare(
      `SELECT v.post_id, u.username
       FROM news_post_views v
       INNER JOIN users u ON u.id = v.user_id
       WHERE v.post_id IN (${placeholders})
       ORDER BY v.viewed_at ASC, u.username ASC`
    )
    .all(...uniqueIds) as Array<{ post_id: number; username: string }>;

  for (const row of rows) {
    const list = result.get(row.post_id);
    if (list) {
      list.push(row.username);
    } else {
      result.set(row.post_id, [row.username]);
    }
  }

  return result;
}

function loadLikerUsernamesByPostIds(
  db: AppDatabase,
  postIds: number[]
): Map<number, string[]> {
  const result = new Map<number, string[]>();
  if (postIds.length === 0) return result;

  const uniqueIds = Array.from(new Set(postIds));
  const placeholders = uniqueIds.map(() => '?').join(', ');
  const rows = db
    .prepare(
      `SELECT l.post_id, u.username
       FROM news_post_likes l
       INNER JOIN users u ON u.id = l.user_id
       WHERE l.post_id IN (${placeholders})
       ORDER BY l.created_at ASC, u.username ASC`
    )
    .all(...uniqueIds) as Array<{ post_id: number; username: string }>;

  for (const row of rows) {
    const list = result.get(row.post_id);
    if (list) {
      list.push(row.username);
    } else {
      result.set(row.post_id, [row.username]);
    }
  }

  return result;
}

function toNewsPostDTO(
  row: NewsPostRow,
  viewerUsernames: string[] = [],
  likerUsernames: string[] = []
): NewsPostDTO {
  const imageUrls = parseImageUrlsJson(row.image_urls_json);
  const imageUrlSet = new Set(imageUrls);
  const censoredImageUrls = row.censored_image_urls_json
    ? parseImageUrlsJson(row.censored_image_urls_json).filter((u) => imageUrlSet.has(u))
    : [];

  return {
    id: row.id,
    author_id: row.author_id,
    author_username: row.author_username,
    author_role: row.author_role,
    title: row.title,
    body: row.body,
    image_urls: imageUrls,
    censored_image_urls: censoredImageUrls,
    is_pinned: Boolean(row.is_pinned),
    collapsed_by_me: Boolean(row.is_pinned && row.collapsed_by_me),
    likes_count: Number(row.likes_count) || 0,
    liked_by_me: Boolean(row.liked_by_me),
    liker_usernames: likerUsernames,
    comments_count: Number(row.comments_count) || 0,
    views_count: viewerUsernames.length,
    viewer_usernames: viewerUsernames,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function validateCensoredImageUrls(rawCensored: unknown, allowedImageUrls: string[]): string[] {
  if (rawCensored === undefined || rawCensored === null) {
    return [];
  }
  if (!Array.isArray(rawCensored)) {
    throw new AppError(400, 'Список скрытых изображений должен быть массивом.');
  }
  const allowedSet = new Set(allowedImageUrls);
  const allowedById = new Map<string, string>();
  for (const url of allowedImageUrls) {
    if (!url.startsWith(NEWS_IMAGE_PREFIX)) continue;
    const match = VALID_NEWS_MEDIA_SEGMENT_RE.exec(url.slice(NEWS_IMAGE_PREFIX.length));
    if (match) {
      allowedById.set(match[1], url);
    }
  }
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of rawCensored) {
    if (typeof item !== 'string') {
      throw new AppError(400, 'Некорректная ссылка на скрытое изображение.');
    }
    const trimmed = item.trim();
    let canonical = allowedSet.has(trimmed) ? trimmed : null;
    if (!canonical && trimmed.startsWith(NEWS_IMAGE_PREFIX)) {
      const match = VALID_NEWS_MEDIA_SEGMENT_RE.exec(trimmed.slice(NEWS_IMAGE_PREFIX.length));
      if (match) {
        canonical = allowedById.get(match[1]) ?? null;
      }
    }
    if (!canonical) {
      continue;
    }
    if (!seen.has(canonical)) {
      seen.add(canonical);
      result.push(canonical);
    }
  }
  return result;
}

function getNewsPostRowById(
  db: AppDatabase,
  postId: number,
  viewerUserId: number | null = null
): NewsPostRow | undefined {
  return db
    .prepare(
      `SELECT p.id, p.author_id, u.username AS author_username, u.role AS author_role,
              p.title, p.body, p.image_urls_json, p.censored_image_urls_json, p.is_pinned, p.created_at, p.updated_at,
              (SELECT COUNT(*) FROM news_post_likes l WHERE l.post_id = p.id) AS likes_count,
              (SELECT COUNT(*) FROM news_post_comments c WHERE c.post_id = p.id) AS comments_count,
              CASE
                WHEN ? IS NOT NULL AND EXISTS(
                  SELECT 1 FROM news_post_likes l WHERE l.post_id = p.id AND l.user_id = ?
                ) THEN 1
                ELSE 0
              END AS liked_by_me,
              CASE
                WHEN ? IS NOT NULL AND p.is_pinned = 1 AND EXISTS(
                  SELECT 1 FROM news_post_collapsed pc WHERE pc.post_id = p.id AND pc.user_id = ?
                ) THEN 1
                ELSE 0
              END AS collapsed_by_me
       FROM news_posts p
       INNER JOIN users u ON u.id = p.author_id
       WHERE p.id = ?`
    )
    .get(viewerUserId, viewerUserId, viewerUserId, viewerUserId, postId) as NewsPostRow | undefined;
}


function validateAndNormalizeImageUrls(
  db: AppDatabase,
  rawImages: unknown,
  options?: { allowAtLeast?: number }
): string[] {
  if (rawImages === undefined || rawImages === null) {
    return [];
  }
  if (!Array.isArray(rawImages)) {
    throw new AppError(400, 'Список изображений должен быть массивом.');
  }

  const maxImages = getNewsSettings(db).max_images_per_post;
  const effectiveMaxImages =
    options?.allowAtLeast !== undefined ? Math.max(maxImages, options.allowAtLeast) : maxImages;
  if (rawImages.length > effectiveMaxImages) {
    if (effectiveMaxImages === 0) {
      throw new AppError(400, 'Прикрепление изображений к постам сейчас отключено администратором.');
    }
    throw new AppError(
      400,
      `К одному посту можно прикрепить не более ${effectiveMaxImages} изображений.`
    );
  }

  const normalized: string[] = [];
  const seen = new Set<string>();
  const existsStmt = db.prepare('SELECT id, content_type FROM news_images WHERE id = ?');

  for (const item of rawImages) {
    if (typeof item !== 'string') {
      throw new AppError(400, 'Некорректная ссылка на медиафайл.');
    }
    const trimmed = item.trim();
    if (!trimmed.startsWith(NEWS_IMAGE_PREFIX)) {
      throw new AppError(400, 'Изображения и GIF должны быть предварительно загружены на сервер.');
    }
    const segment = trimmed.slice(NEWS_IMAGE_PREFIX.length);
    const match = VALID_NEWS_MEDIA_SEGMENT_RE.exec(segment);
    if (!match) {
      throw new AppError(400, 'Некорректный идентификатор медиафайла.');
    }
    const imageId = match[1];
    const found = existsStmt.get(imageId) as { id: string; content_type: string } | undefined;
    if (!found) {
      throw new AppError(400, 'Один из прикреплённых файлов не найден на сервере.');
    }
    const suffix = found.content_type === NEWS_MP4_CONTENT_TYPE ? '.mp4' : '';
    const canonicalUrl = `${NEWS_IMAGE_PREFIX}${found.id}${suffix}`;
    if (!seen.has(canonicalUrl)) {
      seen.add(canonicalUrl);
      normalized.push(canonicalUrl);
    }
  }

  return normalized;
}

function validatePostFields(
  db: AppDatabase,
  input: { title?: unknown; body?: unknown; image_urls?: unknown },
  options?: { allowAtLeastImages?: number }
): { title: string; body: string; imageUrls: string[] } {
  let title = '';
  if (input.title !== undefined && input.title !== null) {
    if (typeof input.title !== 'string') {
      throw new AppError(400, 'Заголовок должен быть строкой.');
    }
    title = input.title.trim();
    if (title.length > MAX_TITLE_LENGTH) {
      throw new AppError(400, `Заголовок не должен превышать ${MAX_TITLE_LENGTH} символов.`);
    }
  }

  let body = '';
  if (input.body !== undefined && input.body !== null) {
    if (typeof input.body !== 'string') {
      throw new AppError(400, 'Текст новости должен быть строкой.');
    }
    body = input.body.trim();
    if (body.length > MAX_BODY_LENGTH) {
      throw new AppError(400, `Текст новости не должен превышать ${MAX_BODY_LENGTH} символов.`);
    }
  }

  const imageUrls = validateAndNormalizeImageUrls(db, input.image_urls, {
    allowAtLeast: options?.allowAtLeastImages,
  });

  if (!body && imageUrls.length === 0) {
    throw new AppError(400, 'Добавьте текст новости или прикрепите хотя бы одну картинку.');
  }

  return { title, body, imageUrls };
}

export async function saveUploadedNewsImage(
  db: AppDatabase,
  user: UserDTO,
  rawBuffer: Buffer
): Promise<NewsImageUploadResponseDTO> {
  if (!canUserPublishNews(user)) {
    throw new AppError(403, 'У вас нет прав на публикацию новостей и загрузку изображений.');
  }
  if (getNewsSettings(db).max_images_per_post === 0) {
    throw new AppError(400, 'Прикрепление изображений к постам сейчас отключено администратором.');
  }
  if (!Buffer.isBuffer(rawBuffer) || rawBuffer.length === 0) {
    throw new AppError(400, 'Файл пустой.');
  }

  // GIFs, animated WebPs, and MP4 loops are transcoded into compact silent H.264 MP4 videos
  const animatedSourceType = await detectNewsAnimatedSourceType(rawBuffer);
  if (animatedSourceType) {
    if (rawBuffer.length > MAX_NEWS_GIF_BYTES) {
      throw new AppError(400, 'GIF/MP4 слишком большой (максимум 15 МБ).');
    }
    const optimizedVideo = await optimizeNewsAnimationToMp4(rawBuffer, animatedSourceType);
    const id = crypto.createHash('sha256').update(optimizedVideo.data).digest('hex');

    db.prepare(
      `INSERT INTO news_images (id, uploaded_by_user_id, content_type, data, size_bytes, is_optimized)
       VALUES (?, ?, ?, ?, ?, 1)
       ON CONFLICT(id) DO NOTHING`
    ).run(id, user.id, optimizedVideo.contentType, optimizedVideo.data, optimizedVideo.sizeBytes);

    return {
      id,
      url: `${NEWS_IMAGE_PREFIX}${id}.mp4`,
      content_type: optimizedVideo.contentType,
      size_bytes: optimizedVideo.sizeBytes,
    };
  }

  if (rawBuffer.length > MAX_NEWS_IMAGE_BYTES) {
    throw new AppError(400, 'Изображение слишком большое (максимум 5 МБ).');
  }

  const optimized = await optimizeRasterImageToWebp(rawBuffer);
  const id = crypto.createHash('sha256').update(optimized.data).digest('hex');

  db.prepare(
    `INSERT INTO news_images (id, uploaded_by_user_id, content_type, data, size_bytes, is_optimized)
     VALUES (?, ?, ?, ?, ?, 1)
     ON CONFLICT(id) DO NOTHING`
  ).run(id, user.id, optimized.contentType, optimized.data, optimized.sizeBytes);

  return {
    id,
    url: `${NEWS_IMAGE_PREFIX}${id}`,
    content_type: optimized.contentType,
    size_bytes: optimized.sizeBytes,
  };
}

export async function saveRemoteNewsImage(
  db: AppDatabase,
  user: UserDTO,
  rawUrl: unknown,
  options?: { imageFetcher?: ShopImageFetcher }
): Promise<NewsImageUploadResponseDTO> {
  if (!canUserPublishNews(user)) {
    throw new AppError(403, 'У вас нет прав на публикацию новостей и загрузку изображений.');
  }
  if (getNewsSettings(db).max_images_per_post === 0) {
    throw new AppError(400, 'Прикрепление изображений к постам сейчас отключено администратором.');
  }
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new AppError(400, 'Укажите ссылку на изображение или GIF (https://...).');
  }

  const downloaded = options?.imageFetcher
    ? await options.imageFetcher(rawUrl.trim())
    : await fetchRemoteShopImage(rawUrl.trim(), { maxBytes: MAX_NEWS_GIF_BYTES });
  return saveUploadedNewsImage(db, user, downloaded.data);
}

export function getNewsImageById(db: AppDatabase, rawImageId: string): StoredNewsImageRow {
  const match = VALID_NEWS_MEDIA_SEGMENT_RE.exec(rawImageId.trim().toLowerCase());
  if (!match) {
    throw new AppError(404, 'Изображение не найдено.');
  }
  const imageId = match[1];
  const row = db
    .prepare(
      `SELECT id, uploaded_by_user_id, content_type, data, size_bytes, created_at
       FROM news_images
       WHERE id = ?`
    )
    .get(imageId) as StoredNewsImageRow | undefined;

  if (!row) {
    throw new AppError(404, 'Изображение не найдено.');
  }
  return row;
}

export function countNewsPosts(db: AppDatabase): number {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM news_posts').get() as
    | { cnt: number }
    | undefined;
  return Number(row?.cnt) || 0;
}

export function listNewsPosts(
  db: AppDatabase,
  limit = 100,
  viewerUserId: number | null = null,
  beforeId: number | null = null
): NewsPostDTO[] {
  const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit)));
  if (beforeId !== null && (!Number.isInteger(beforeId) || beforeId <= 0)) {
    throw new AppError(400, 'Параметр before_id должен быть положительным целым числом.');
  }

  const rows =
    beforeId !== null
      ? (db
          .prepare(
            `SELECT p.id, p.author_id, u.username AS author_username, u.role AS author_role,
                    p.title, p.body, p.image_urls_json, p.censored_image_urls_json, p.is_pinned, p.created_at, p.updated_at,
                    (SELECT COUNT(*) FROM news_post_likes l WHERE l.post_id = p.id) AS likes_count,
                    (SELECT COUNT(*) FROM news_post_comments c WHERE c.post_id = p.id) AS comments_count,
                    CASE
                      WHEN ? IS NOT NULL AND EXISTS(
                        SELECT 1 FROM news_post_likes l WHERE l.post_id = p.id AND l.user_id = ?
                      ) THEN 1
                      ELSE 0
                    END AS liked_by_me,
                    CASE
                      WHEN ? IS NOT NULL AND p.is_pinned = 1 AND EXISTS(
                        SELECT 1 FROM news_post_collapsed pc WHERE pc.post_id = p.id AND pc.user_id = ?
                      ) THEN 1
                      ELSE 0
                    END AS collapsed_by_me
             FROM news_posts p
             INNER JOIN users u ON u.id = p.author_id
             WHERE p.is_pinned = 0 AND p.id < ?
             ORDER BY p.id DESC
             LIMIT ?`
          )
          .all(viewerUserId, viewerUserId, viewerUserId, viewerUserId, beforeId, safeLimit) as NewsPostRow[])
      : (db
          .prepare(
            `SELECT p.id, p.author_id, u.username AS author_username, u.role AS author_role,
                    p.title, p.body, p.image_urls_json, p.censored_image_urls_json, p.is_pinned, p.created_at, p.updated_at,
                    (SELECT COUNT(*) FROM news_post_likes l WHERE l.post_id = p.id) AS likes_count,
                    (SELECT COUNT(*) FROM news_post_comments c WHERE c.post_id = p.id) AS comments_count,
                    CASE
                      WHEN ? IS NOT NULL AND EXISTS(
                        SELECT 1 FROM news_post_likes l WHERE l.post_id = p.id AND l.user_id = ?
                      ) THEN 1
                      ELSE 0
                    END AS liked_by_me,
                    CASE
                      WHEN ? IS NOT NULL AND p.is_pinned = 1 AND EXISTS(
                        SELECT 1 FROM news_post_collapsed pc WHERE pc.post_id = p.id AND pc.user_id = ?
                      ) THEN 1
                      ELSE 0
                    END AS collapsed_by_me
             FROM news_posts p
             INNER JOIN users u ON u.id = p.author_id
             ORDER BY p.is_pinned DESC, p.id DESC
             LIMIT ?`
          )
          .all(viewerUserId, viewerUserId, viewerUserId, viewerUserId, safeLimit) as NewsPostRow[]);

  const postIds = rows.map((r) => r.id);
  const viewersByPost = loadViewerUsernamesByPostIds(db, postIds);
  const likersByPost = loadLikerUsernamesByPostIds(db, postIds);
  return rows.map((row) =>
    toNewsPostDTO(row, viewersByPost.get(row.id) ?? [], likersByPost.get(row.id) ?? [])
  );
}

export function getNewsPostById(
  db: AppDatabase,
  postId: number,
  viewerUserId: number | null = null
): NewsPostDTO {
  const row = getNewsPostRowById(db, postId, viewerUserId);
  if (!row) {
    throw new AppError(404, 'Новость не найдена.');
  }
  const viewers = loadViewerUsernamesByPostIds(db, [postId]).get(postId) ?? [];
  const likers = loadLikerUsernamesByPostIds(db, [postId]).get(postId) ?? [];
  return toNewsPostDTO(row, viewers, likers);
}

export function createNewsPost(
  db: AppDatabase,
  actor: UserDTO,
  input: {
    title?: unknown;
    body?: unknown;
    image_urls?: unknown;
    censored_image_urls?: unknown;
    is_pinned?: unknown;
  }
): NewsPostDTO {
  if (!canUserPublishNews(actor)) {
    throw new AppError(403, 'Публиковать новости могут только администратор и избранные авторы.');
  }
  if (actor.role !== 'admin' && !actor.news_post_terms_accepted) {
    throw new AppError(403, 'Перед публикацией новости необходимо принять правила размещения публикаций.');
  }

  const { title, body, imageUrls } = validatePostFields(db, input);
  const censoredImageUrls = validateCensoredImageUrls(input.censored_image_urls, imageUrls);
  const isPinned = actor.role === 'admin' && input.is_pinned === true ? 1 : 0;

  const result = db
    .prepare(
      `INSERT INTO news_posts (author_id, title, body, image_urls_json, censored_image_urls_json, is_pinned)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      actor.id,
      title,
      body,
      JSON.stringify(imageUrls),
      JSON.stringify(censoredImageUrls),
      isPinned
    );

  const createdId = Number(result.lastInsertRowid);
  // Author has inherently seen their own newly published post
  db.prepare(
    `INSERT OR IGNORE INTO news_post_views (post_id, user_id)
     VALUES (?, ?)`
  ).run(createdId, actor.id);

  const created = getNewsPostRowById(db, createdId, actor.id);
  if (!created) {
    throw new AppError(500, 'Не удалось сохранить новость.');
  }
  const viewers = loadViewerUsernamesByPostIds(db, [createdId]).get(createdId) ?? [];
  return toNewsPostDTO(created, viewers);
}

export function updateNewsPost(
  db: AppDatabase,
  actor: UserDTO,
  postId: number,
  input: {
    title?: unknown;
    body?: unknown;
    image_urls?: unknown;
    censored_image_urls?: unknown;
    is_pinned?: unknown;
  }
): NewsPostDTO {
  const existing = getNewsPostRowById(db, postId, actor.id);
  if (!existing) {
    throw new AppError(404, 'Новость не найдена.');
  }

  const isAdmin = actor.role === 'admin';
  const isOwnerWithRights = existing.author_id === actor.id && canUserPublishNews(actor);
  if (!isAdmin && !isOwnerWithRights) {
    throw new AppError(403, 'Недостаточно прав для редактирования этой новости.');
  }

  const existingImageUrls = parseImageUrlsJson(existing.image_urls_json);
  const nextTitleInput = input.title !== undefined ? input.title : existing.title;
  const nextBodyInput = input.body !== undefined ? input.body : existing.body;
  const nextImagesInput =
    input.image_urls !== undefined ? input.image_urls : existingImageUrls;

  // Do not block editing or pinning an existing post when max_images_per_post was lowered
  const allowAtLeastImages =
    input.image_urls === undefined ||
    (Array.isArray(input.image_urls) && input.image_urls.length <= existingImageUrls.length)
      ? existingImageUrls.length
      : undefined;

  const { title, body, imageUrls } = validatePostFields(
    db,
    {
      title: nextTitleInput,
      body: nextBodyInput,
      image_urls: nextImagesInput,
    },
    { allowAtLeastImages }
  );

  const rawExistingCensored = existing.censored_image_urls_json
    ? parseImageUrlsJson(existing.censored_image_urls_json)
    : [];
  const nextCensoredInput =
    input.censored_image_urls !== undefined ? input.censored_image_urls : rawExistingCensored;
  const censoredImageUrls = validateCensoredImageUrls(nextCensoredInput, imageUrls);

  let nextPinned = existing.is_pinned;
  if (input.is_pinned !== undefined) {
    if (!isAdmin) {
      throw new AppError(403, 'Закреплять новости может только администратор.');
    }
    if (typeof input.is_pinned !== 'boolean') {
      throw new AppError(400, 'Поле is_pinned должно быть логическим значением.');
    }
    nextPinned = input.is_pinned ? 1 : 0;
  }

  const nextImageUrlsJson = JSON.stringify(imageUrls);
  const nextCensoredJson = JSON.stringify(censoredImageUrls);
  const existingCensoredJson = JSON.stringify(rawExistingCensored);
  const contentChanged =
    title !== existing.title ||
    body !== existing.body ||
    nextImageUrlsJson !== existing.image_urls_json ||
    nextCensoredJson !== existingCensoredJson;

  if (contentChanged) {
    db.prepare(
      `UPDATE news_posts
       SET title = ?, body = ?, image_urls_json = ?, censored_image_urls_json = ?, is_pinned = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(title, body, nextImageUrlsJson, nextCensoredJson, nextPinned, postId);
  } else {
    db.prepare(
      `UPDATE news_posts
       SET is_pinned = ?
       WHERE id = ?`
    ).run(nextPinned, postId);
  }

  const updated = getNewsPostRowById(db, postId, actor.id);
  if (!updated) {
    throw new AppError(404, 'Новость не найдена.');
  }
  const viewers = loadViewerUsernamesByPostIds(db, [postId]).get(postId) ?? [];
  const likers = loadLikerUsernamesByPostIds(db, [postId]).get(postId) ?? [];
  return toNewsPostDTO(updated, viewers, likers);
}

export function deleteNewsPost(
  db: AppDatabase,
  actor: UserDTO,
  postId: number
): { deleted: true; notified_user_ids: number[] } {
  const tx = db.transaction(() => {
    const existing = getNewsPostRowById(db, postId, actor.id);
    if (!existing) {
      throw new AppError(404, 'Новость не найдена.');
    }

    if (actor.role !== 'admin' && existing.author_id !== actor.id) {
      throw new AppError(403, 'Недостаточно прав для удаления этой новости.');
    }

    const recipientRows = db
      .prepare(
        `SELECT DISTINCT recipient_user_id
         FROM news_comment_notifications
         WHERE post_id = ? AND is_read = 0`
      )
      .all(postId) as Array<{ recipient_user_id: number }>;

    db.prepare('DELETE FROM news_posts WHERE id = ?').run(postId);
    return {
      deleted: true as const,
      notified_user_ids: recipientRows.map((row) => row.recipient_user_id),
    };
  });

  return tx.immediate();
}

/**
 * Toggles a like on a news post for the authenticated user.
 * - Blocks self-likes server-side (403).
 * - Atomically awards configured coins_per_like to the post author AT MOST ONCE
 *   per (post_id, liker_user_id) via news_post_like_rewards, preventing like/unlike farming.
 */
export function toggleNewsPostLike(
  db: AppDatabase,
  actor: UserDTO,
  postId: number
): ToggleNewsLikeResponseDTO {
  const tx = db.transaction(() => {
    const postRow = db
      .prepare('SELECT id, author_id FROM news_posts WHERE id = ?')
      .get(postId) as { id: number; author_id: number } | undefined;

    if (!postRow) {
      throw new AppError(404, 'Новость не найдена.');
    }

    if (postRow.author_id === actor.id) {
      throw new AppError(403, 'Нельзя ставить лайк на свой собственный пост.');
    }

    const existingLike = db
      .prepare('SELECT 1 AS ok FROM news_post_likes WHERE post_id = ? AND user_id = ?')
      .get(postId, actor.id) as { ok: number } | undefined;

    let liked: boolean;
    let coinsAwarded = 0;

    if (existingLike) {
      db.prepare('DELETE FROM news_post_likes WHERE post_id = ? AND user_id = ?').run(
        postId,
        actor.id
      );
      liked = false;
    } else {
      db.prepare('INSERT INTO news_post_likes (post_id, user_id) VALUES (?, ?)').run(
        postId,
        actor.id
      );
      liked = true;

      const settings = getNewsSettings(db);
      if (settings.coins_per_like > 0) {
        const alreadyRewarded = db
          .prepare(
            'SELECT 1 AS ok FROM news_post_like_rewards WHERE post_id = ? AND liker_user_id = ?'
          )
          .get(postId, actor.id) as { ok: number } | undefined;

        if (!alreadyRewarded) {
          const now = new Date();
          const todayStartUtc = `${now.toISOString().slice(0, 10)} 00:00:00`;
          const tomorrowStartUtc = `${new Date(
            Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
          )
            .toISOString()
            .slice(0, 10)} 00:00:00`;

          // Anti-abuse: if a rewarded post from this author liked by this user was already deleted today,
          // block further like rewards for this (author, liker) pair today even when daily_like_reward_cap = 0.
          const deletedRewardedTodayRow = db
            .prepare(
              `SELECT COUNT(*) AS cnt
               FROM news_post_like_rewards
               WHERE author_id = ? AND liker_user_id = ? AND post_id IS NULL
                 AND created_at >= ? AND created_at < ?`
            )
            .get(postRow.author_id, actor.id, todayStartUtc, tomorrowStartUtc) as
            | { cnt: number }
            | undefined;

          let grantAmount =
            (deletedRewardedTodayRow?.cnt ?? 0) > 0 ? 0 : settings.coins_per_like;

          if (grantAmount > 0 && settings.daily_like_reward_cap > 0) {
            const todayEarnedRow = db
              .prepare(
                `SELECT COALESCE(SUM(amount), 0) AS earned_today
                 FROM coin_transactions
                 WHERE user_id = ? AND reason = 'news_like_reward'
                   AND created_at >= ? AND created_at < ?`
              )
              .get(postRow.author_id, todayStartUtc, tomorrowStartUtc) as { earned_today: number };
            const remainingDailyAllowance = Math.max(
              0,
              settings.daily_like_reward_cap - (todayEarnedRow?.earned_today ?? 0)
            );
            grantAmount = Math.min(grantAmount, remainingDailyAllowance);
          }

          if (grantAmount > 0) {
            db.prepare(
              `INSERT INTO news_post_like_rewards (post_id, liker_user_id, author_id, coins_awarded)
               VALUES (?, ?, ?, ?)`
            ).run(postId, actor.id, postRow.author_id, grantAmount);

            db.prepare('UPDATE users SET coins_balance = coins_balance + ? WHERE id = ?').run(
              grantAmount,
              postRow.author_id
            );

            db.prepare(
              `INSERT INTO coin_transactions (user_id, amount, reason, related_news_post_id)
               VALUES (?, ?, 'news_like_reward', ?)`
            ).run(postRow.author_id, grantAmount, postId);

            coinsAwarded = grantAmount;
          }
        }
      }
    }

    const updatedPostRow = getNewsPostRowById(db, postId, actor.id);
    if (!updatedPostRow) {
      throw new AppError(404, 'Новость не найдена.');
    }

    const viewers = loadViewerUsernamesByPostIds(db, [postId]).get(postId) ?? [];
    const likers = loadLikerUsernamesByPostIds(db, [postId]).get(postId) ?? [];
    const post = toNewsPostDTO(updatedPostRow, viewers, likers);
    return {
      post,
      liked,
      likes_count: post.likes_count,
      coins_awarded: coinsAwarded,
    };
  });

  return tx.immediate();
}

export function setNewsPostCollapsed(
  db: AppDatabase,
  userId: number,
  postId: number,
  collapsed: unknown
): { post_id: number; collapsed: boolean } {
  if (typeof collapsed !== 'boolean') {
    throw new AppError(400, 'Поле collapsed должно быть логическим значением.');
  }

  const postRow = db
    .prepare('SELECT id, is_pinned FROM news_posts WHERE id = ?')
    .get(postId) as { id: number; is_pinned: number } | undefined;

  if (!postRow) {
    throw new AppError(404, 'Новость не найдена.');
  }
  if (postRow.is_pinned !== 1) {
    throw new AppError(400, 'Сворачивать можно только закреплённые публикации.');
  }

  if (collapsed) {
    db.prepare(
      `INSERT OR IGNORE INTO news_post_collapsed (post_id, user_id)
       VALUES (?, ?)`
    ).run(postId, userId);
  } else {
    db.prepare('DELETE FROM news_post_collapsed WHERE post_id = ? AND user_id = ?').run(
      postId,
      userId
    );
  }

  return { post_id: postId, collapsed };
}

export function getUnreadNewsStatus(db: AppDatabase, userId: number): NewsUnreadStatusDTO {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS unread_count
       FROM news_posts p
       WHERE p.author_id != ?
         AND NOT EXISTS (
           SELECT 1 FROM news_post_views v
           WHERE v.post_id = p.id AND v.user_id = ?
         )`
    )
    .get(userId, userId) as { unread_count: number } | undefined;

  const unreadCount = Number(row?.unread_count) || 0;
  return {
    unread_count: unreadCount,
    has_unread: unreadCount > 0,
    total_posts_count: countNewsPosts(db),
  };
}

export function markNewsPostsViewed(
  db: AppDatabase,
  actor: UserDTO,
  rawPostIds: unknown
): MarkNewsViewsResponseDTO {
  if (!Array.isArray(rawPostIds)) {
    throw new AppError(400, 'Список идентификаторов постов должен быть массивом.');
  }

  const normalizedIds: number[] = [];
  const seen = new Set<number>();
  for (const raw of rawPostIds) {
    if (normalizedIds.length >= 100) break;
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'Идентификатор поста должен быть положительным целым числом.');
    }
    if (!seen.has(id)) {
      seen.add(id);
      normalizedIds.push(id);
    }
  }

  if (normalizedIds.length === 0) {
    const status = getUnreadNewsStatus(db, actor.id);
    return {
      marked_count: 0,
      unread_count: status.unread_count,
      has_unread: status.has_unread,
      views_by_post: {},
    };
  }

  const tx = db.transaction(() => {
    const placeholders = normalizedIds.map(() => '?').join(', ');
    const existingRows = db
      .prepare(`SELECT id FROM news_posts WHERE id IN (${placeholders})`)
      .all(...normalizedIds) as Array<{ id: number }>;

    const existingIds = existingRows.map((r) => r.id);
    const insertStmt = db.prepare(
      `INSERT OR IGNORE INTO news_post_views (post_id, user_id)
       VALUES (?, ?)`
    );

    let markedCount = 0;
    for (const postId of existingIds) {
      const res = insertStmt.run(postId, actor.id);
      if (res.changes > 0) {
        markedCount += 1;
      }
    }

    const viewersByPost = loadViewerUsernamesByPostIds(db, existingIds);
    const viewsByPostRecord: MarkNewsViewsResponseDTO['views_by_post'] = {};
    for (const postId of existingIds) {
      const usernames = viewersByPost.get(postId) ?? [];
      viewsByPostRecord[postId] = {
        views_count: usernames.length,
        viewer_usernames: usernames,
      };
    }

    const status = getUnreadNewsStatus(db, actor.id);
    return {
      marked_count: markedCount,
      unread_count: status.unread_count,
      has_unread: status.has_unread,
      views_by_post: viewsByPostRecord,
    };
  });

  return tx.immediate();
}

export function markAllNewsPostsViewed(
  db: AppDatabase,
  actor: UserDTO
): { marked_count: number; unread_count: number; has_unread: boolean } {
  const info = db
    .prepare(
      `INSERT OR IGNORE INTO news_post_views (post_id, user_id)
       SELECT p.id, ?
       FROM news_posts p
       WHERE p.author_id != ?
         AND NOT EXISTS (
           SELECT 1 FROM news_post_views v
           WHERE v.post_id = p.id AND v.user_id = ?
         )`
    )
    .run(actor.id, actor.id, actor.id);

  return {
    marked_count: info.changes,
    unread_count: 0,
    has_unread: false,
  };
}

function toNewsPostCommentDTO(row: NewsPostCommentRow): NewsPostCommentDTO {
  return {
    id: row.id,
    post_id: row.post_id,
    parent_comment_id: row.parent_comment_id ?? null,
    author_id: row.author_id,
    author_username: row.author_username,
    author_role: row.author_role,
    body: row.body,
    likes_count: Number(row.likes_count) || 0,
    liked_by_me: Boolean(row.liked_by_me),
    created_at: row.created_at,
  };
}

function getNewsPostCommentRowById(
  db: AppDatabase,
  commentId: number,
  viewerUserId: number | null = null
): NewsPostCommentRow | undefined {
  return db
    .prepare(
      `SELECT c.id, c.post_id, c.parent_comment_id, c.author_id,
              u.username AS author_username, u.role AS author_role,
              c.body, c.created_at,
              (SELECT COUNT(*) FROM news_post_comment_likes l WHERE l.comment_id = c.id) AS likes_count,
              CASE
                WHEN ? IS NOT NULL AND EXISTS(
                  SELECT 1 FROM news_post_comment_likes l WHERE l.comment_id = c.id AND l.user_id = ?
                ) THEN 1
                ELSE 0
              END AS liked_by_me
       FROM news_post_comments c
       INNER JOIN users u ON u.id = c.author_id
       WHERE c.id = ?`
    )
    .get(viewerUserId, viewerUserId, commentId) as NewsPostCommentRow | undefined;
}

export function listNewsPostComments(
  db: AppDatabase,
  postId: number,
  viewerUserId: number | null = null
): NewsPostCommentDTO[] {
  const postExists = db.prepare('SELECT id FROM news_posts WHERE id = ?').get(postId) as
    | { id: number }
    | undefined;
  if (!postExists) {
    throw new AppError(404, 'Новость не найдена.');
  }

  const rows = db
    .prepare(
      `SELECT c.id, c.post_id, c.parent_comment_id, c.author_id,
              u.username AS author_username, u.role AS author_role,
              c.body, c.created_at,
              (SELECT COUNT(*) FROM news_post_comment_likes l WHERE l.comment_id = c.id) AS likes_count,
              CASE
                WHEN ? IS NOT NULL AND EXISTS(
                  SELECT 1 FROM news_post_comment_likes l WHERE l.comment_id = c.id AND l.user_id = ?
                ) THEN 1
                ELSE 0
              END AS liked_by_me
       FROM news_post_comments c
       INNER JOIN users u ON u.id = c.author_id
       WHERE c.post_id = ?
       ORDER BY c.id ASC`
    )
    .all(viewerUserId, viewerUserId, postId) as NewsPostCommentRow[];

  return rows.map(toNewsPostCommentDTO);
}

export function createNewsPostComment(
  db: AppDatabase,
  actor: UserDTO,
  postId: number,
  input: { body?: unknown; parent_comment_id?: unknown }
): { comment: NewsPostCommentDTO; comments_count: number; notified_user_ids: number[] } {
  if (typeof input.body !== 'string') {
    throw new AppError(400, 'Текст комментария должен быть строкой.');
  }
  const body = input.body.trim();
  if (!body) {
    throw new AppError(400, 'Введите текст комментария.');
  }
  if (body.length > MAX_COMMENT_LENGTH) {
    throw new AppError(400, `Комментарий не должен превышать ${MAX_COMMENT_LENGTH} символов.`);
  }

  let parentCommentId: number | null = null;
  if (input.parent_comment_id !== undefined && input.parent_comment_id !== null) {
    const parsedParent = Number(input.parent_comment_id);
    if (!Number.isInteger(parsedParent) || parsedParent <= 0) {
      throw new AppError(400, 'Некорректный идентификатор родительского комментария.');
    }
    parentCommentId = parsedParent;
  }

  const tx = db.transaction(() => {
    const postRow = db
      .prepare('SELECT id, author_id FROM news_posts WHERE id = ?')
      .get(postId) as { id: number; author_id: number } | undefined;
    if (!postRow) {
      throw new AppError(404, 'Новость не найдена.');
    }

    let parentAuthorId: number | null = null;
    if (parentCommentId !== null) {
      const parentRow = db
        .prepare('SELECT id, post_id, author_id FROM news_post_comments WHERE id = ?')
        .get(parentCommentId) as { id: number; post_id: number; author_id: number } | undefined;
      if (!parentRow || parentRow.post_id !== postId) {
        throw new AppError(404, 'Комментарий для ответа не найден.');
      }
      parentAuthorId = parentRow.author_id;
    }

    const res = db
      .prepare(
        `INSERT INTO news_post_comments (post_id, parent_comment_id, author_id, body)
         VALUES (?, ?, ?, ?)`
      )
      .run(postId, parentCommentId, actor.id, body);

    const createdId = Number(res.lastInsertRowid);

    // Record site-wide notifications:
    // 1. Reply to a comment -> notify parent comment's author (unless replying to self)
    // 2. New comment on a post -> notify post's author (unless commenting on own post or already notified as parent author)
    const notifiedUserIds: number[] = [];
    const insertNotifStmt = db.prepare(
      `INSERT OR IGNORE INTO news_comment_notifications
         (recipient_user_id, post_id, comment_id, actor_user_id, kind)
       VALUES (?, ?, ?, ?, ?)`
    );

    if (parentAuthorId !== null && parentAuthorId !== actor.id) {
      insertNotifStmt.run(parentAuthorId, postId, createdId, actor.id, 'comment_reply');
      notifiedUserIds.push(parentAuthorId);
    }

    if (postRow.author_id !== actor.id && postRow.author_id !== parentAuthorId) {
      insertNotifStmt.run(postRow.author_id, postId, createdId, actor.id, 'post_comment');
      notifiedUserIds.push(postRow.author_id);
    }

    const createdRow = getNewsPostCommentRowById(db, createdId, actor.id);
    if (!createdRow) {
      throw new AppError(500, 'Не удалось сохранить комментарий.');
    }

    const countRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM news_post_comments WHERE post_id = ?')
      .get(postId) as { cnt: number } | undefined;

    return {
      comment: toNewsPostCommentDTO(createdRow),
      comments_count: Number(countRow?.cnt) || 0,
      notified_user_ids: notifiedUserIds,
    };
  });

  return tx.immediate();
}

export function toggleNewsPostCommentLike(
  db: AppDatabase,
  actor: UserDTO,
  postId: number,
  commentId: number
): ToggleNewsCommentLikeResponseDTO {
  const tx = db.transaction(() => {
    const existing = db
      .prepare('SELECT id, post_id FROM news_post_comments WHERE id = ? AND post_id = ?')
      .get(commentId, postId) as { id: number; post_id: number } | undefined;

    if (!existing) {
      throw new AppError(404, 'Комментарий не найден.');
    }

    const alreadyLiked = db
      .prepare('SELECT 1 AS ok FROM news_post_comment_likes WHERE comment_id = ? AND user_id = ?')
      .get(commentId, actor.id) as { ok: number } | undefined;

    let liked: boolean;
    if (alreadyLiked) {
      db.prepare('DELETE FROM news_post_comment_likes WHERE comment_id = ? AND user_id = ?').run(
        commentId,
        actor.id
      );
      liked = false;
    } else {
      db.prepare('INSERT INTO news_post_comment_likes (comment_id, user_id) VALUES (?, ?)').run(
        commentId,
        actor.id
      );
      liked = true;
    }

    const updatedRow = getNewsPostCommentRowById(db, commentId, actor.id);
    if (!updatedRow) {
      throw new AppError(404, 'Комментарий не найден.');
    }

    const comment = toNewsPostCommentDTO(updatedRow);
    return {
      comment,
      liked,
      likes_count: comment.likes_count,
    };
  });

  return tx.immediate();
}

export function deleteNewsPostComment(
  db: AppDatabase,
  actor: UserDTO,
  postId: number,
  commentId: number
): { deleted: true; comments_count: number; notified_user_ids: number[] } {
  const tx = db.transaction(() => {
    const existing = db
      .prepare('SELECT id, post_id, author_id FROM news_post_comments WHERE id = ? AND post_id = ?')
      .get(commentId, postId) as { id: number; post_id: number; author_id: number } | undefined;

    if (!existing) {
      throw new AppError(404, 'Комментарий не найден.');
    }

    if (actor.role !== 'admin' && existing.author_id !== actor.id) {
      throw new AppError(403, 'Недостаточно прав для удаления этого комментария.');
    }

    const recipientRows = db
      .prepare(
        `WITH RECURSIVE subtree(id) AS (
           SELECT id FROM news_post_comments WHERE id = ? AND post_id = ?
           UNION ALL
           SELECT c.id FROM news_post_comments c
           INNER JOIN subtree s ON c.parent_comment_id = s.id
         )
         SELECT DISTINCT n.recipient_user_id
         FROM news_comment_notifications n
         INNER JOIN subtree s ON n.comment_id = s.id
         WHERE n.is_read = 0`
      )
      .all(commentId, postId) as Array<{ recipient_user_id: number }>;

    db.prepare('DELETE FROM news_post_comments WHERE id = ? AND post_id = ?').run(commentId, postId);

    const countRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM news_post_comments WHERE post_id = ?')
      .get(postId) as { cnt: number } | undefined;

    return {
      deleted: true as const,
      comments_count: Number(countRow?.cnt) || 0,
      notified_user_ids: recipientRows.map((row) => row.recipient_user_id),
    };
  });

  return tx.immediate();
}

