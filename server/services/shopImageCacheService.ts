import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import type { AppDatabase } from '../db/database.ts';
import { AppError } from '../core/errors.ts';
import { optimizeRasterImageToWebp } from './imageOptimizationService.ts';

export const CACHED_SHOP_IMAGE_PREFIX = '/api/v1/shop/images/';
const VALID_IMAGE_ID_RE = /^[a-f0-9]{32,64}$/;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MiB
const FETCH_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;

export type AllowedRasterMimeType =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/gif'
  | 'image/avif';

export interface DownloadedRemoteImage {
  data: Buffer;
  contentType?: string | null;
}

export type ShopImageFetcher = (url: string) => Promise<DownloadedRemoteImage>;

export interface CachedShopImageRow {
  id: string;
  source_url: string;
  content_type: AllowedRasterMimeType;
  data: Buffer;
  size_bytes: number;
  created_at: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = (value << 8) | n;
  }
  return value >>> 0;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const num = ipv4ToInt(ip);
  if (num === null) return true;
  const a = (num >>> 24) & 0xff;
  const b = (num >>> 16) & 0xff;
  const c = (num >>> 8) & 0xff;

  if (a === 0) return true; // 0.0.0.0/8 (this network)
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmark)
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '').toLowerCase();
  const ipType = net.isIP(ip);
  if (ipType === 4) {
    return isPrivateOrReservedIpv4(ip);
  }
  if (ipType === 6) {
    if (ip === '::' || ip === '::1') return true;
    // IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 or ::ffff:7f00:1
    if (ip.startsWith('::ffff:')) {
      const tail = ip.slice('::ffff:'.length);
      if (net.isIP(tail) === 4) {
        return isPrivateOrReservedIpv4(tail);
      }
      const hexParts = tail.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const ipv4 = `${(hi >>> 8) & 0xff}.${hi & 0xff}.${(lo >>> 8) & 0xff}.${lo & 0xff}`;
          return isPrivateOrReservedIpv4(ipv4);
        }
      }
      return true;
    }
    const firstHextet = parseInt(ip.split(':')[0] || '0', 16);
    if (Number.isNaN(firstHextet)) return true;
    // fc00::/7 unique local, fe80::/10 link-local, ff00::/8 multicast, fec0::/10 site-local
    if ((firstHextet & 0xfe00) === 0xfc00) return true;
    if ((firstHextet & 0xffc0) === 0xfe80) return true;
    if ((firstHextet & 0xffc0) === 0xfec0) return true;
    if ((firstHextet & 0xff00) === 0xff00) return true;
    // 2001:db8::/32 documentation
    if (ip.startsWith('2001:db8:')) return true;
    return false;
  }
  return true;
}

/**
 * Validates that an external URL uses http/https, has no embedded credentials,
 * does not target internal/localhost/metadata hostnames, and resolves only to public IPs.
 */
export async function assertSafeRemoteImageUrl(
  rawUrl: string,
  options?: { skipDnsLookup?: boolean }
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError(400, 'Укажите корректную ссылку на изображение (https://... или /assets/...).');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new AppError(400, 'Допустимы только ссылки http://, https:// или относительный путь /...');
  }

  if (parsed.username || parsed.password) {
    throw new AppError(400, 'Ссылка на изображение не должна содержать логин или пароль.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    throw new AppError(400, 'Некорректный адрес изображения.');
  }

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new AppError(400, 'Загрузка изображений с локальных и внутренних адресов запрещена.');
  }

  if (net.isIP(host) !== 0) {
    if (isPrivateOrReservedIp(host)) {
      throw new AppError(400, 'Загрузка изображений с приватных IP-адресов запрещена.');
    }
    return parsed;
  }

  if (!options?.skipDnsLookup) {
    let records: Array<{ address: string }>;
    try {
      records = await dns.lookup(host, { all: true });
    } catch {
      throw new AppError(400, 'Не удалось определить адрес сервера для указанной ссылки на изображение.');
    }

    if (records.length === 0) {
      throw new AppError(400, 'Не удалось определить адрес сервера для указанной ссылки на изображение.');
    }

    for (const record of records) {
      if (isPrivateOrReservedIp(record.address)) {
        throw new AppError(400, 'Загрузка изображений с приватных и внутренних адресов запрещена.');
      }
    }
  }

  return parsed;
}

/**
 * Inspects binary magic bytes to verify the buffer is a real raster image.
 * Explicitly excludes SVG and HTML to eliminate stored XSS risks.
 */
export function detectRasterImageContentType(buffer: Buffer): AllowedRasterMimeType | null {
  if (buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // GIF87a / GIF89a
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return 'image/gif';
  }

  // WEBP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'image/webp';
  }

  // AVIF: ....ftypavif / ....ftypavis
  if (
    buffer[4] === 0x66 &&
    buffer[5] === 0x74 &&
    buffer[6] === 0x79 &&
    buffer[7] === 0x70
  ) {
    const brand = buffer.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis') {
      return 'image/avif';
    }
  }

  return null;
}

async function readResponseWithSizeLimit(response: Response, maxBytes: number): Promise<Buffer> {
  const maxMbLabel = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
  const declaredLen = response.headers.get('content-length');
  if (declaredLen) {
    const parsedLen = Number(declaredLen);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      throw new AppError(400, `Файл слишком большой (максимум ${maxMbLabel} МБ).`);
    }
  }

  if (!response.body) {
    const arr = await response.arrayBuffer();
    if (arr.byteLength > maxBytes) {
      throw new AppError(400, `Файл слишком большой (максимум ${maxMbLabel} МБ).`);
    }
    return Buffer.from(arr);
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
        throw new AppError(400, `Файл слишком большой (максимум ${maxMbLabel} МБ).`);
      }
      chunks.push(Buffer.from(value));
    }
  }

  return Buffer.concat(chunks, total);
}

/**
 * Downloads a remote image/GIF/MP4 with SSRF checks, manual redirect validation, timeout, and size cap.
 */
export async function fetchRemoteShopImage(
  rawUrl: string,
  options?: { maxBytes?: number }
): Promise<DownloadedRemoteImage> {
  const maxBytes = options?.maxBytes ?? MAX_IMAGE_BYTES;
  let currentUrl = (await assertSafeRemoteImageUrl(rawUrl)).toString();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,video/mp4,*/*;q=0.5',
          'User-Agent': 'WatchlistWheel-ShopImageCache/1.0',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === 'AbortError') {
        throw new AppError(400, 'Превышено время ожидания при загрузке изображения по ссылке.');
      }
      throw new AppError(400, 'Не удалось загрузить изображение по указанной ссылке.');
    }

    if (response.status >= 300 && response.status < 400) {
      clearTimeout(timer);
      const location = response.headers.get('location');
      if (!location || hop === MAX_REDIRECTS) {
        throw new AppError(400, 'Слишком много перенаправлений при загрузке изображения.');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = (await assertSafeRemoteImageUrl(nextUrl)).toString();
      continue;
    }

    if (!response.ok) {
      clearTimeout(timer);
      throw new AppError(
        400,
        `Сервер изображения вернул ошибку HTTP ${response.status}. Проверьте ссылку.`
      );
    }

    try {
      const data = await readResponseWithSizeLimit(response, maxBytes);
      clearTimeout(timer);
      return {
        data,
        contentType: response.headers.get('content-type'),
      };
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  }

  throw new AppError(400, 'Не удалось загрузить изображение по указанной ссылке.');
}

/**
 * Resolves an admin-submitted `icon_url`:
 * - null / empty -> null
 * - already cached `/api/v1/shop/images/<id>` -> verifies existence and keeps it
 * - local `/assets/...` -> keeps safe relative path
 * - remote `http(s)://...` -> downloads onto the server with SSRF protection,
 *   caches in SQLite `shop_cached_images`, and returns `/api/v1/shop/images/<hash>`.
 */
export async function resolveAndCacheShopImageUrl(
  db: AppDatabase,
  rawUrl: unknown,
  options?: { imageFetcher?: ShopImageFetcher }
): Promise<string | null> {
  if (rawUrl === undefined || rawUrl === null) {
    return null;
  }
  if (typeof rawUrl !== 'string') {
    throw new AppError(400, 'Ссылка на изображение должна быть строкой.');
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > 500) {
    throw new AppError(400, 'Ссылка на изображение слишком длинная (максимум 500 символов).');
  }
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) {
    throw new AppError(400, 'Ссылка на изображение содержит недопустимые символы.');
  }

  // Relative local paths
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.includes('..')) {
      throw new AppError(400, 'Некорректная относительная ссылка на изображение.');
    }
    if (trimmed.startsWith(CACHED_SHOP_IMAGE_PREFIX)) {
      const imageId = trimmed.slice(CACHED_SHOP_IMAGE_PREFIX.length);
      if (!VALID_IMAGE_ID_RE.test(imageId)) {
        throw new AppError(400, 'Некорректный идентификатор кэшированного изображения.');
      }
      const existing = db
        .prepare('SELECT id FROM shop_cached_images WHERE id = ?')
        .get(imageId) as { id: string } | undefined;
      if (!existing) {
        throw new AppError(404, 'Кэшированное изображение не найдено на сервере.');
      }
    }
    return trimmed;
  }

  // Remote URL -> always enforce SSRF check before checking cache or downloading
  const validatedUrl = await assertSafeRemoteImageUrl(trimmed, {
    skipDnsLookup: Boolean(options?.imageFetcher),
  });
  const normalizedUrl = validatedUrl.toString();

  // Reuse already-cached image for the exact same remote URL
  const cachedByUrl = db
    .prepare('SELECT id FROM shop_cached_images WHERE source_url = ?')
    .get(normalizedUrl) as { id: string } | undefined;
  if (cachedByUrl) {
    return `${CACHED_SHOP_IMAGE_PREFIX}${cachedByUrl.id}`;
  }

  const fetcher = options?.imageFetcher ?? fetchRemoteShopImage;
  const downloaded = await fetcher(normalizedUrl);
  const buffer = Buffer.isBuffer(downloaded.data)
    ? downloaded.data
    : Buffer.from(downloaded.data);

  if (buffer.length === 0) {
    throw new AppError(400, 'По указанной ссылке получен пустой файл.');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new AppError(400, 'Изображение слишком большое (максимум 5 МБ).');
  }

  const optimized = await optimizeRasterImageToWebp(buffer);
  const hashId = crypto.createHash('sha256').update(optimized.data).digest('hex').slice(0, 32);

  db.prepare(
    `INSERT OR IGNORE INTO shop_cached_images (id, source_url, content_type, data, size_bytes, is_optimized)
     VALUES (?, ?, ?, ?, ?, 1)`
  ).run(hashId, normalizedUrl, optimized.contentType, optimized.data, optimized.sizeBytes);

  return `${CACHED_SHOP_IMAGE_PREFIX}${hashId}`;
}

export interface UploadedShopImageResult {
  id: string;
  url: string;
  content_type: AllowedRasterMimeType;
  size_bytes: number;
}

/**
 * Validates, optimizes to WebP, and stores a direct raster image upload (from disk or clipboard)
 * into `shop_cached_images`, returning its canonical `/api/v1/shop/images/<id>` URL.
 */
export async function saveUploadedShopImage(
  db: AppDatabase,
  rawBuffer: Buffer
): Promise<UploadedShopImageResult> {
  if (!Buffer.isBuffer(rawBuffer) || rawBuffer.length === 0) {
    throw new AppError(400, 'Файл изображения пустой.');
  }
  if (rawBuffer.length > MAX_IMAGE_BYTES) {
    throw new AppError(400, 'Изображение слишком большое (максимум 5 МБ).');
  }

  const optimized = await optimizeRasterImageToWebp(rawBuffer);
  const hashId = crypto.createHash('sha256').update(optimized.data).digest('hex').slice(0, 32);

  db.prepare(
    `INSERT OR IGNORE INTO shop_cached_images (id, source_url, content_type, data, size_bytes, is_optimized)
     VALUES (?, ?, ?, ?, ?, 1)`
  ).run(hashId, `upload://${hashId}`, optimized.contentType, optimized.data, optimized.sizeBytes);

  return {
    id: hashId,
    url: `${CACHED_SHOP_IMAGE_PREFIX}${hashId}`,
    content_type: optimized.contentType,
    size_bytes: optimized.sizeBytes,
  };
}

export function getCachedShopImage(db: AppDatabase, rawImageId: string): CachedShopImageRow {
  const imageId = rawImageId.trim().toLowerCase();
  if (!VALID_IMAGE_ID_RE.test(imageId)) {
    throw new AppError(404, 'Изображение не найдено.');
  }

  const row = db
    .prepare(
      `SELECT id, source_url, content_type, data, size_bytes, created_at
       FROM shop_cached_images
       WHERE id = ?`
    )
    .get(imageId) as CachedShopImageRow | undefined;

  if (!row) {
    throw new AppError(404, 'Изображение не найдено.');
  }

  return row;
}
