import type {
  UserRole,
  WatchRecommendationDTO,
  WatchRecommendationKind,
  YouTubePreviewDTO,
} from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';
import type { AppDatabase } from '../db/database.ts';

const VALID_KINDS: ReadonlySet<WatchRecommendationKind> = new Set([
  'youtube',
  'blogger',
  'stream',
  'other',
]);

const YOUTUBE_HOSTS: ReadonlySet<string> = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'music.youtube.com',
]);

const STREAM_HOSTS: ReadonlySet<string> = new Set([
  'twitch.tv',
  'www.twitch.tv',
  'm.twitch.tv',
  'kick.com',
  'www.kick.com',
  'live.vkplay.ru',
  'live.vkvideo.ru',
  'trovo.live',
  'www.trovo.live',
]);

const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_CHANNEL_PATH_RE =
  /^\/(@[A-Za-z0-9_.-]{1,64}|channel\/UC[A-Za-z0-9_-]{20,30}|c\/[A-Za-z0-9_.-]{1,64}|user\/[A-Za-z0-9_.-]{1,64})$/;

const MAX_URL_LENGTH = 1000;
const MAX_TITLE_LENGTH = 240;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_COMMENT_LENGTH = 1200;
const MAX_CHANNEL_NAME_LENGTH = 160;
const FETCH_TIMEOUT_MS = 6000;
const MAX_OEMBED_BYTES = 64 * 1024;
const MAX_WATCH_HTML_BYTES = 1_500_000;

interface WatchRecommendationRow {
  id: number;
  kind: string;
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
  added_by_user_id: number;
  added_by_username: string;
  likes_count: number;
  liked_by_me: number;
  created_at: string;
  updated_at: string;
}

export function assertValidRecommendationKind(value: unknown): WatchRecommendationKind {
  if (typeof value !== 'string' || !VALID_KINDS.has(value as WatchRecommendationKind)) {
    throw new AppError(400, 'Недопустимый тип рекомендации.');
  }
  return value as WatchRecommendationKind;
}

export function normalizeSafeHttpUrl(raw: unknown, fieldName = 'url'): string {
  if (typeof raw !== 'string') {
    throw new AppError(400, `Поле ${fieldName} должно быть ссылкой.`);
  }
  let trimmed = raw.trim();
  if (!trimmed) {
    throw new AppError(400, 'Укажите ссылку.');
  }
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
      throw new AppError(400, 'Недопустимая схема ссылки.');
    }
    trimmed = `https://${trimmed}`;
  }
  if (trimmed.length > MAX_URL_LENGTH) {
    throw new AppError(400, 'Ссылка слишком длинная.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AppError(400, 'Некорректный формат ссылки.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new AppError(400, 'Разрешены только http/https ссылки.');
  }
  if (!parsed.hostname || !parsed.hostname.includes('.')) {
    throw new AppError(400, 'Некорректный домен в ссылке.');
  }
  return parsed.toString();
}

function normalizeOptionalSafeUrl(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return normalizeSafeHttpUrl(trimmed);
  } catch {
    return null;
  }
}

function normalizeOptionalText(raw: unknown, maxLength: number): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

function normalizeOptionalNonNegativeInt(raw: unknown, maxVal = 1_000_000_000_000): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.min(maxVal, Math.floor(num));
}

export interface ParsedYouTubeTarget {
  isYouTube: boolean;
  videoId: string | null;
  channelPath: string | null;
  isLivePath: boolean;
  canonicalUrl: string;
  isStreamHost: boolean;
  streamHandle: string | null;
}

export function parseYouTubeTarget(rawUrl: string): ParsedYouTubeTarget {
  const safeUrl = normalizeSafeHttpUrl(rawUrl);
  const parsed = new URL(safeUrl);
  const host = parsed.hostname.toLowerCase();

  if (YOUTUBE_HOSTS.has(host)) {
    let videoId: string | null = null;
    let isLivePath = false;

    if (host === 'youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
      if (YOUTUBE_VIDEO_ID_RE.test(seg)) {
        videoId = seg;
      }
    } else {
      const pathParts = parsed.pathname.split('/').filter(Boolean);
      if (parsed.pathname === '/watch') {
        const v = parsed.searchParams.get('v') ?? '';
        if (YOUTUBE_VIDEO_ID_RE.test(v)) {
          videoId = v;
        }
      } else if (
        pathParts.length >= 2 &&
        (pathParts[0] === 'shorts' || pathParts[0] === 'embed' || pathParts[0] === 'live')
      ) {
        if (YOUTUBE_VIDEO_ID_RE.test(pathParts[1])) {
          videoId = pathParts[1];
          isLivePath = pathParts[0] === 'live';
        }
      }
    }

    if (videoId) {
      return {
        isYouTube: true,
        videoId,
        channelPath: null,
        isLivePath,
        canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
        isStreamHost: false,
        streamHandle: null,
      };
    }

    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    const channelMatch = YOUTUBE_CHANNEL_PATH_RE.exec(cleanPath);
    if (channelMatch) {
      return {
        isYouTube: true,
        videoId: null,
        channelPath: cleanPath,
        isLivePath: false,
        canonicalUrl: `https://www.youtube.com${cleanPath}`,
        isStreamHost: false,
        streamHandle: null,
      };
    }

    return {
      isYouTube: true,
      videoId: null,
      channelPath: null,
      isLivePath: false,
      canonicalUrl: safeUrl,
      isStreamHost: false,
      streamHandle: null,
    };
  }

  const isStreamHost = STREAM_HOSTS.has(host);
  const firstSegment = parsed.pathname.split('/').filter(Boolean)[0] ?? null;
  return {
    isYouTube: false,
    videoId: null,
    channelPath: null,
    isLivePath: false,
    canonicalUrl: safeUrl,
    isStreamHost,
    streamHandle: isStreamHost && firstSegment ? firstSegment.slice(0, 64) : null,
  };
}

async function readResponseTextCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) {
    const txt = await res.text();
    return txt.slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const remaining = maxBytes - total;
      if (remaining <= 0) {
        await reader.cancel().catch(() => {});
        break;
      }
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/')
    .replace(/&nbsp;/g, ' ');
}

function extractMetaContent(html: string, key: string): string | null {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escapedKey}["'][^>]+content=["']([^"']*)["']`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escapedKey}["']`,
    'i'
  );
  const match = re1.exec(html) ?? re2.exec(html);
  if (!match || !match[1]) return null;
  const decoded = decodeHtmlEntities(match[1]).trim();
  return decoded || null;
}

function extractJsonStringField(html: string, fieldName: string): string | null {
  const escaped = fieldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`"${escaped}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`);
  const match = re.exec(html);
  if (!match) return null;
  try {
    const parsed = JSON.parse(`"${match[1]}"`);
    return typeof parsed === 'string' && parsed.trim() ? parsed.trim() : null;
  } catch {
    return null;
  }
}

export async function fetchYouTubePreview(rawUrl: string): Promise<YouTubePreviewDTO> {
  const target = parseYouTubeTarget(rawUrl);

  if (!target.isYouTube) {
    return {
      is_youtube: false,
      url: target.canonicalUrl,
      youtube_video_id: null,
      suggested_kind: target.isStreamHost ? 'stream' : 'other',
      title: null,
      description: null,
      thumbnail_url: null,
      channel_name: target.streamHandle,
      channel_url: target.isStreamHost ? target.canonicalUrl : null,
      duration_seconds: null,
      view_count: null,
      published_at: null,
      is_live: target.isStreamHost,
    };
  }

  // Case 1: YouTube video URL (validated 11-char videoId -> strictly reconstructed URL)
  if (target.videoId) {
    const canonicalWatchUrl = `https://www.youtube.com/watch?v=${target.videoId}`;
    const oEmbedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalWatchUrl)}&format=json`;
    const fallbackThumb = `https://i.ytimg.com/vi/${target.videoId}/hqdefault.jpg`;

    let title: string | null = null;
    let channelName: string | null = null;
    let channelUrl: string | null = null;
    let thumbnailUrl: string | null = fallbackThumb;
    let description: string | null = null;
    let durationSeconds: number | null = null;
    let viewCount: number | null = null;
    let publishedAt: string | null = null;
    let isLive = target.isLivePath;

    const [oEmbedRes, watchRes] = await Promise.allSettled([
      fetch(oEmbedUrl, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      }),
      fetch(canonicalWatchUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      }),
    ]);

    if (oEmbedRes.status === 'fulfilled' && oEmbedRes.value.ok) {
      try {
        const text = await readResponseTextCapped(oEmbedRes.value, MAX_OEMBED_BYTES);
        const data = JSON.parse(text) as {
          title?: unknown;
          author_name?: unknown;
          author_url?: unknown;
          thumbnail_url?: unknown;
        };
        if (typeof data.title === 'string' && data.title.trim()) {
          title = data.title.trim().slice(0, MAX_TITLE_LENGTH);
        }
        if (typeof data.author_name === 'string' && data.author_name.trim()) {
          channelName = data.author_name.trim().slice(0, MAX_CHANNEL_NAME_LENGTH);
        }
        if (typeof data.author_url === 'string') {
          channelUrl = normalizeOptionalSafeUrl(data.author_url);
        }
        if (typeof data.thumbnail_url === 'string') {
          thumbnailUrl = normalizeOptionalSafeUrl(data.thumbnail_url) ?? fallbackThumb;
        }
      } catch {
        // ignore oEmbed parse error; fallback to watch page
      }
    }

    if (watchRes.status === 'fulfilled' && watchRes.value.ok) {
      try {
        const html = await readResponseTextCapped(watchRes.value, MAX_WATCH_HTML_BYTES);

        const shortDesc = extractJsonStringField(html, 'shortDescription');
        const metaDesc = extractMetaContent(html, 'og:description') ?? extractMetaContent(html, 'description');
        const rawDesc = shortDesc ?? metaDesc;
        if (rawDesc) {
          description = rawDesc.slice(0, MAX_DESCRIPTION_LENGTH);
        }

        if (!title) {
          const ogTitle = extractMetaContent(html, 'og:title');
          if (ogTitle) {
            title = ogTitle.slice(0, MAX_TITLE_LENGTH);
          }
        }

        if (!channelName) {
          const author = extractJsonStringField(html, 'author');
          if (author) {
            channelName = author.slice(0, MAX_CHANNEL_NAME_LENGTH);
          }
        }

        const lenMatch = /"lengthSeconds"\s*:\s*"(\d+)"/.exec(html);
        if (lenMatch) {
          durationSeconds = normalizeOptionalNonNegativeInt(Number(lenMatch[1]), 86400 * 7);
        }

        const viewMatch = /"viewCount"\s*:\s*"(\d+)"/.exec(html);
        if (viewMatch) {
          viewCount = normalizeOptionalNonNegativeInt(Number(viewMatch[1]));
        }

        const pubMatch = /"publishDate"\s*:\s*"([0-9]{4}-[0-9]{2}-[0-9]{2}[^"]*)"/.exec(html);
        if (pubMatch) {
          publishedAt = pubMatch[1].slice(0, 10);
        }

        if (/"isLiveNow"\s*:\s*true/.test(html) || /"isLiveContent"\s*:\s*true/.test(html)) {
          isLive = true;
        }
      } catch {
        // ignore watch HTML parse error; oEmbed & fallback still work
      }
    }

    return {
      is_youtube: true,
      url: canonicalWatchUrl,
      youtube_video_id: target.videoId,
      suggested_kind: isLive ? 'stream' : 'youtube',
      title,
      description,
      thumbnail_url: thumbnailUrl,
      channel_name: channelName,
      channel_url: channelUrl,
      duration_seconds: durationSeconds,
      view_count: viewCount,
      published_at: publishedAt,
      is_live: isLive,
    };
  }

  // Case 2: YouTube channel URL (validated path -> strictly reconstructed URL)
  if (target.channelPath) {
    const canonicalChannelUrl = `https://www.youtube.com${target.channelPath}`;
    let title: string | null = null;
    let description: string | null = null;
    let thumbnailUrl: string | null = null;

    try {
      const res = await fetch(canonicalChannelUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.ok) {
        const html = await readResponseTextCapped(res, MAX_WATCH_HTML_BYTES);
        const ogTitle = extractMetaContent(html, 'og:title');
        const ogDesc = extractMetaContent(html, 'og:description');
        const ogImage = extractMetaContent(html, 'og:image');
        if (ogTitle) title = ogTitle.slice(0, MAX_TITLE_LENGTH);
        if (ogDesc) description = ogDesc.slice(0, MAX_DESCRIPTION_LENGTH);
        if (ogImage) thumbnailUrl = normalizeOptionalSafeUrl(ogImage);
      }
    } catch {
      // ignore network errors
    }

    return {
      is_youtube: true,
      url: canonicalChannelUrl,
      youtube_video_id: null,
      suggested_kind: 'blogger',
      title,
      description,
      thumbnail_url: thumbnailUrl,
      channel_name: title,
      channel_url: canonicalChannelUrl,
      duration_seconds: null,
      view_count: null,
      published_at: null,
      is_live: false,
    };
  }

  return {
    is_youtube: true,
    url: target.canonicalUrl,
    youtube_video_id: null,
    suggested_kind: 'youtube',
    title: null,
    description: null,
    thumbnail_url: null,
    channel_name: null,
    channel_url: null,
    duration_seconds: null,
    view_count: null,
    published_at: null,
    is_live: false,
  };
}

function mapRow(row: WatchRecommendationRow): WatchRecommendationDTO {
  return {
    id: row.id,
    kind: VALID_KINDS.has(row.kind as WatchRecommendationKind)
      ? (row.kind as WatchRecommendationKind)
      : 'other',
    url: row.url,
    title: row.title,
    description: row.description,
    comment: row.comment,
    thumbnail_url: row.thumbnail_url,
    channel_name: row.channel_name,
    channel_url: row.channel_url,
    youtube_video_id: row.youtube_video_id,
    duration_seconds: row.duration_seconds,
    view_count: row.view_count,
    published_at: row.published_at,
    likes_count: Number(row.likes_count ?? 0),
    liked_by_me: Boolean(row.liked_by_me),
    added_by_user_id: row.added_by_user_id,
    added_by_username: row.added_by_username,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function getRecommendationById(
  db: AppDatabase,
  id: number,
  currentUserId: number
): WatchRecommendationDTO | null {
  const row = db
    .prepare(
      `SELECT
         r.*,
         u.username AS added_by_username,
         (SELECT COUNT(*) FROM watch_recommendation_likes l WHERE l.recommendation_id = r.id) AS likes_count,
         EXISTS(
           SELECT 1 FROM watch_recommendation_likes l
           WHERE l.recommendation_id = r.id AND l.user_id = ?
         ) AS liked_by_me
       FROM watch_recommendations r
       JOIN users u ON u.id = r.added_by_user_id
       WHERE r.id = ?`
    )
    .get(currentUserId, id) as WatchRecommendationRow | undefined;

  return row ? mapRow(row) : null;
}

export function listWatchRecommendations(
  db: AppDatabase,
  currentUserId: number
): WatchRecommendationDTO[] {
  const rows = db
    .prepare(
      `SELECT
         r.*,
         u.username AS added_by_username,
         (SELECT COUNT(*) FROM watch_recommendation_likes l WHERE l.recommendation_id = r.id) AS likes_count,
         EXISTS(
           SELECT 1 FROM watch_recommendation_likes l
           WHERE l.recommendation_id = r.id AND l.user_id = ?
         ) AS liked_by_me
       FROM watch_recommendations r
       JOIN users u ON u.id = r.added_by_user_id
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 300`
    )
    .all(currentUserId) as WatchRecommendationRow[];

  return rows.map(mapRow);
}

export interface CreateWatchRecommendationPayload {
  kind?: unknown;
  url?: unknown;
  title?: unknown;
  description?: unknown;
  comment?: unknown;
  thumbnail_url?: unknown;
  channel_name?: unknown;
  channel_url?: unknown;
  youtube_video_id?: unknown;
  duration_seconds?: unknown;
  view_count?: unknown;
  published_at?: unknown;
}

export async function createWatchRecommendation(
  db: AppDatabase,
  currentUserId: number,
  payload: CreateWatchRecommendationPayload
): Promise<WatchRecommendationDTO> {
  const safeUrl = normalizeSafeHttpUrl(payload.url);
  const parsedTarget = parseYouTubeTarget(safeUrl);

  let title = normalizeOptionalText(payload.title, MAX_TITLE_LENGTH);
  let description = normalizeOptionalText(payload.description, MAX_DESCRIPTION_LENGTH);
  let thumbnailUrl = normalizeOptionalSafeUrl(payload.thumbnail_url);
  let channelName = normalizeOptionalText(payload.channel_name, MAX_CHANNEL_NAME_LENGTH);
  let channelUrl = normalizeOptionalSafeUrl(payload.channel_url);
  let youtubeVideoId =
    typeof payload.youtube_video_id === 'string' &&
    YOUTUBE_VIDEO_ID_RE.test(payload.youtube_video_id.trim())
      ? payload.youtube_video_id.trim()
      : parsedTarget.videoId;
  let durationSeconds = normalizeOptionalNonNegativeInt(payload.duration_seconds, 86400 * 7);
  let viewCount = normalizeOptionalNonNegativeInt(payload.view_count);
  let publishedAt = normalizeOptionalText(payload.published_at, 32);
  let kind: WatchRecommendationKind =
    payload.kind !== undefined && payload.kind !== null && payload.kind !== ''
      ? assertValidRecommendationKind(payload.kind)
      : parsedTarget.isYouTube
        ? parsedTarget.channelPath
          ? 'blogger'
          : parsedTarget.isLivePath
            ? 'stream'
            : 'youtube'
        : parsedTarget.isStreamHost
          ? 'stream'
          : 'other';

  // Auto-enrich YouTube URLs on submit if title or thumbnail is missing
  if (parsedTarget.isYouTube && (!title || !thumbnailUrl || (!description && parsedTarget.videoId))) {
    try {
      const preview = await fetchYouTubePreview(safeUrl);
      if (!title && preview.title) title = preview.title;
      if (!description && preview.description) description = preview.description;
      if (!thumbnailUrl && preview.thumbnail_url) thumbnailUrl = preview.thumbnail_url;
      if (!channelName && preview.channel_name) channelName = preview.channel_name;
      if (!channelUrl && preview.channel_url) channelUrl = preview.channel_url;
      if (!youtubeVideoId && preview.youtube_video_id) youtubeVideoId = preview.youtube_video_id;
      if (durationSeconds === null && preview.duration_seconds !== null) {
        durationSeconds = preview.duration_seconds;
      }
      if (viewCount === null && preview.view_count !== null) {
        viewCount = preview.view_count;
      }
      if (!publishedAt && preview.published_at) {
        publishedAt = preview.published_at;
      }
      if (!payload.kind && preview.suggested_kind) {
        kind = preview.suggested_kind;
      }
    } catch {
      // keep user-provided data if YouTube enrichment fails
    }
  }

  if (!title) {
    throw new AppError(400, 'Укажите название видео, канала или ссылки.');
  }

  const comment = normalizeOptionalText(payload.comment, MAX_COMMENT_LENGTH);
  const finalUrl = parsedTarget.isYouTube ? parsedTarget.canonicalUrl : safeUrl;

  const info = db
    .prepare(
      `INSERT INTO watch_recommendations (
         kind, url, title, description, comment,
         thumbnail_url, channel_name, channel_url, youtube_video_id,
         duration_seconds, view_count, published_at, added_by_user_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      kind,
      finalUrl,
      title,
      description,
      comment,
      thumbnailUrl,
      channelName,
      channelUrl,
      youtubeVideoId,
      durationSeconds,
      viewCount,
      publishedAt,
      currentUserId
    );

  const created = getRecommendationById(db, Number(info.lastInsertRowid), currentUserId);
  if (!created) {
    throw new AppError(500, 'Не удалось сохранить рекомендацию.');
  }
  return created;
}

export function updateWatchRecommendation(
  db: AppDatabase,
  id: number,
  currentUserId: number,
  role: UserRole,
  payload: Partial<CreateWatchRecommendationPayload>
): WatchRecommendationDTO {
  const existing = db
    .prepare('SELECT id, added_by_user_id, url FROM watch_recommendations WHERE id = ?')
    .get(id) as { id: number; added_by_user_id: number; url: string } | undefined;

  if (!existing) {
    throw new AppError(404, 'Рекомендация не найдена.');
  }
  if (existing.added_by_user_id !== currentUserId && role !== 'admin') {
    throw new AppError(403, 'Можно редактировать только свои рекомендации.');
  }

  const updates: string[] = [];
  const params: unknown[] = [];
  let urlChanged = false;

  if (payload.kind !== undefined) {
    updates.push('kind = ?');
    params.push(assertValidRecommendationKind(payload.kind));
  }
  if (payload.url !== undefined) {
    const safeUrl = normalizeSafeHttpUrl(payload.url);
    const parsed = parseYouTubeTarget(safeUrl);
    const nextUrl = parsed.isYouTube ? parsed.canonicalUrl : safeUrl;
    urlChanged = nextUrl !== existing.url;
    updates.push('url = ?');
    params.push(nextUrl);
    updates.push('youtube_video_id = ?');
    params.push(parsed.videoId);
  }
  if (payload.duration_seconds !== undefined) {
    updates.push('duration_seconds = ?');
    params.push(normalizeOptionalNonNegativeInt(payload.duration_seconds, 86400 * 7));
  } else if (urlChanged) {
    updates.push('duration_seconds = ?');
    params.push(null);
  }
  if (payload.view_count !== undefined) {
    updates.push('view_count = ?');
    params.push(normalizeOptionalNonNegativeInt(payload.view_count));
  } else if (urlChanged) {
    updates.push('view_count = ?');
    params.push(null);
  }
  if (payload.published_at !== undefined) {
    updates.push('published_at = ?');
    params.push(normalizeOptionalText(payload.published_at, 32));
  } else if (urlChanged) {
    updates.push('published_at = ?');
    params.push(null);
  }
  if (payload.title !== undefined) {
    const title = normalizeOptionalText(payload.title, MAX_TITLE_LENGTH);
    if (!title) {
      throw new AppError(400, 'Название не может быть пустым.');
    }
    updates.push('title = ?');
    params.push(title);
  }
  if (payload.description !== undefined) {
    updates.push('description = ?');
    params.push(normalizeOptionalText(payload.description, MAX_DESCRIPTION_LENGTH));
  }
  if (payload.comment !== undefined) {
    updates.push('comment = ?');
    params.push(normalizeOptionalText(payload.comment, MAX_COMMENT_LENGTH));
  }
  if (payload.channel_name !== undefined) {
    updates.push('channel_name = ?');
    params.push(normalizeOptionalText(payload.channel_name, MAX_CHANNEL_NAME_LENGTH));
  }
  if (payload.channel_url !== undefined) {
    updates.push('channel_url = ?');
    params.push(normalizeOptionalSafeUrl(payload.channel_url));
  }
  if (payload.thumbnail_url !== undefined) {
    updates.push('thumbnail_url = ?');
    params.push(normalizeOptionalSafeUrl(payload.thumbnail_url));
  }

  if (updates.length > 0) {
    updates.push("updated_at = datetime('now')");
    params.push(id);
    db.prepare(`UPDATE watch_recommendations SET ${updates.join(', ')} WHERE id = ?`).run(
      ...params
    );
  }

  const updated = getRecommendationById(db, id, currentUserId);
  if (!updated) {
    throw new AppError(404, 'Рекомендация не найдена.');
  }
  return updated;
}

export function deleteWatchRecommendation(
  db: AppDatabase,
  id: number,
  currentUserId: number,
  role: UserRole
): { ok: true } {
  const existing = db
    .prepare('SELECT id, added_by_user_id FROM watch_recommendations WHERE id = ?')
    .get(id) as { id: number; added_by_user_id: number } | undefined;

  if (!existing) {
    throw new AppError(404, 'Рекомендация не найдена.');
  }
  if (existing.added_by_user_id !== currentUserId && role !== 'admin') {
    throw new AppError(403, 'Можно удалять только свои рекомендации.');
  }

  db.prepare('DELETE FROM watch_recommendations WHERE id = ?').run(id);
  return { ok: true };
}

export function toggleWatchRecommendationLike(
  db: AppDatabase,
  id: number,
  currentUserId: number
): WatchRecommendationDTO {
  const existing = db
    .prepare('SELECT id FROM watch_recommendations WHERE id = ?')
    .get(id) as { id: number } | undefined;

  if (!existing) {
    throw new AppError(404, 'Рекомендация не найдена.');
  }

  const liked = db
    .prepare(
      'SELECT 1 FROM watch_recommendation_likes WHERE recommendation_id = ? AND user_id = ?'
    )
    .get(id, currentUserId);

  if (liked) {
    db.prepare(
      'DELETE FROM watch_recommendation_likes WHERE recommendation_id = ? AND user_id = ?'
    ).run(id, currentUserId);
  } else {
    db.prepare(
      'INSERT OR IGNORE INTO watch_recommendation_likes (recommendation_id, user_id) VALUES (?, ?)'
    ).run(id, currentUserId);
  }

  const updated = getRecommendationById(db, id, currentUserId);
  if (!updated) {
    throw new AppError(404, 'Рекомендация не найдена.');
  }
  return updated;
}
