import crypto from 'crypto';
import dns from 'dns/promises';
import http from 'http';
import https from 'https';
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

function parseIpv6Hextets(raw: string): number[] | null {
  const ip = raw.trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!ip || ip.includes('%') || net.isIP(ip) !== 6) {
    return null;
  }

  const doubleColonParts = ip.split('::');
  if (doubleColonParts.length > 2) return null;

  const parseSegmentList = (segment: string): number[] | null => {
    if (!segment) return [];
    const tokens = segment.split(':');
    const result: number[] = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (!token) return null;
      if (token.includes('.')) {
        if (i !== tokens.length - 1) return null;
        const ipv4Int = ipv4ToInt(token);
        if (ipv4Int === null) return null;
        result.push((ipv4Int >>> 16) & 0xffff, ipv4Int & 0xffff);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
        result.push(parseInt(token, 16));
      }
    }
    return result;
  };

  if (doubleColonParts.length === 1) {
    const hextets = parseSegmentList(doubleColonParts[0]);
    return hextets && hextets.length === 8 ? hextets : null;
  }

  const left = parseSegmentList(doubleColonParts[0]);
  const right = parseSegmentList(doubleColonParts[1]);
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const h = parseIpv6Hextets(ip);
  if (!h) return true;

  // ::/128 (unspecified), ::1/128 (loopback), ::/96 (IPv4-compatible deprecated, e.g. ::127.0.0.1)
  if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) {
    return true;
  }
  // ::ffff:0:0/96 (IPv4-mapped IPv6)
  if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0xffff) {
    return true;
  }
  // 64:ff9b::/96 (NAT64 well-known prefix)
  if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) {
    return true;
  }
  // 64:ff9b:1::/48 (NAT64 local-use prefix)
  if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0x0001) {
    return true;
  }
  // 100::/64 (discard-only)
  if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) {
    return true;
  }
  // 2001::/23 (IETF protocol assignments, including Teredo 2001::/32 & benchmarking)
  if (h[0] === 0x2001 && (h[1] & 0xfe00) === 0x0000) {
    return true;
  }
  // 2001:db8::/32 (documentation)
  if (h[0] === 0x2001 && h[1] === 0x0db8) {
    return true;
  }
  // 2002::/16 (6to4)
  if (h[0] === 0x2002) {
    return true;
  }
  // fc00::/7 (unique local)
  if ((h[0] & 0xfe00) === 0xfc00) {
    return true;
  }
  // fe80::/10 (link-local)
  if ((h[0] & 0xffc0) === 0xfe80) {
    return true;
  }
  // fec0::/10 (deprecated site-local)
  if ((h[0] & 0xffc0) === 0xfec0) {
    return true;
  }
  // ff00::/8 (multicast)
  if ((h[0] & 0xff00) === 0xff00) {
    return true;
  }

  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '').toLowerCase();
  const ipType = net.isIP(ip);
  if (ipType === 4) {
    return isPrivateOrReservedIpv4(ip);
  }
  if (ipType === 6) {
    return isPrivateOrReservedIpv6(ip);
  }
  return true;
}

interface ResolvedRemoteTarget {
  url: URL;
  addresses: Array<{ address: string; family: 4 | 6 }>;
}

async function resolveSafeRemoteImageTarget(rawUrl: string): Promise<ResolvedRemoteTarget> {
  const parsed = await assertSafeRemoteImageUrl(rawUrl, { skipDnsLookup: true });
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const ipType = net.isIP(host);
  if (ipType === 4 || ipType === 6) {
    return {
      url: parsed,
      addresses: [{ address: host, family: ipType }],
    };
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new AppError(400, 'Не удалось определить адрес сервера для указанной ссылки на изображение.');
  }

  if (records.length === 0) {
    throw new AppError(400, 'Не удалось определить адрес сервера для указанной ссылки на изображение.');
  }

  const validated: Array<{ address: string; family: 4 | 6 }> = [];
  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new AppError(400, 'Загрузка изображений с приватных и внутренних адресов запрещена.');
    }
    const family = net.isIP(record.address);
    if (family === 4 || family === 6) {
      validated.push({ address: record.address, family });
    }
  }

  if (validated.length === 0) {
    throw new AppError(400, 'Не удалось определить корректный IP-адрес сервера.');
  }

  // Prefer IPv4 ahead of IPv6 so IPv4-only hosts connect immediately while keeping IPv6 fallback
  validated.sort((a, b) => a.family - b.family);

  return {
    url: parsed,
    addresses: validated,
  };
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

interface PinnedFetchResponse {
  statusCode: number;
  location: string | null;
  contentType: string | null;
  data: Buffer;
}

function requestWithPinnedIp(
  target: ResolvedRemoteTarget,
  maxBytes: number,
  timeoutMs: number
): Promise<PinnedFetchResponse> {
  const maxMbLabel = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
  const isHttps = target.url.protocol === 'https:';
  const transport = isHttps ? https : http;
  const host = target.url.hostname.replace(/^\[|\]$/g, '');

  return new Promise<PinnedFetchResponse>((resolve, reject) => {
    let settled = false;
    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    };
    const finishOk = (value: PinnedFetchResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };

    const pinnedLookup: http.RequestOptions['lookup'] = (
      _hostname,
      lookupOpts,
      callback
    ) => {
      if (typeof lookupOpts === 'object' && lookupOpts !== null && lookupOpts.all) {
        (
          callback as (
            err: NodeJS.ErrnoException | null,
            addresses: Array<{ address: string; family: number }>
          ) => void
        )(null, target.addresses.map((entry) => ({ address: entry.address, family: entry.family })));
        return;
      }
      const primary = target.addresses[0];
      callback(null, primary.address, primary.family);
    };

    const reqOptions: https.RequestOptions = {
      protocol: target.url.protocol,
      hostname: host,
      port: target.url.port ? Number(target.url.port) : isHttps ? 443 : 80,
      path: `${target.url.pathname}${target.url.search}`,
      method: 'GET',
      agent: false,
      headers: {
        Host: target.url.host,
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,video/mp4,*/*;q=0.5',
        'User-Agent': 'WatchlistWheel-ShopImageCache/1.0',
      },
      lookup: pinnedLookup,
      ...(isHttps && net.isIP(host) === 0 ? { servername: host } : {}),
    };

    const req = transport.request(reqOptions, (res) => {
      const statusCode = res.statusCode ?? 0;
      const rawLocation = res.headers.location;
      const location = Array.isArray(rawLocation) ? rawLocation[0] ?? null : rawLocation ?? null;
      const rawContentType = res.headers['content-type'];
      const contentType = Array.isArray(rawContentType)
        ? rawContentType[0] ?? null
        : rawContentType ?? null;

      if (statusCode >= 300 && statusCode < 400) {
        res.resume();
        finishOk({ statusCode, location, contentType, data: Buffer.alloc(0) });
        return;
      }

      if (statusCode < 200 || statusCode >= 300) {
        res.resume();
        finishError(
          new AppError(
            400,
            'Не удалось загрузить изображение по указанной ссылке. Проверьте доступность файла.'
          )
        );
        return;
      }

      const rawLength = res.headers['content-length'];
      const declaredLen = Array.isArray(rawLength) ? Number(rawLength[0]) : Number(rawLength);
      if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
        req.destroy();
        finishError(new AppError(400, `Файл слишком большой (максимум ${maxMbLabel} МБ).`));
        return;
      }

      const chunks: Buffer[] = [];
      let total = 0;

      res.on('data', (chunk: Buffer | string) => {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buf.byteLength;
        if (total > maxBytes) {
          req.destroy();
          finishError(new AppError(400, `Файл слишком большой (максимум ${maxMbLabel} МБ).`));
          return;
        }
        chunks.push(buf);
      });

      res.on('end', () => {
        finishOk({
          statusCode,
          location,
          contentType,
          data: Buffer.concat(chunks, total),
        });
      });

      res.on('error', () => {
        finishError(new AppError(400, 'Не удалось загрузить изображение по указанной ссылке.'));
      });
    });

    const timer = setTimeout(() => {
      req.destroy();
      finishError(
        new AppError(400, 'Превышено время ожидания при загрузке изображения по ссылке.')
      );
    }, timeoutMs);

    req.on('error', () => {
      finishError(new AppError(400, 'Не удалось загрузить изображение по указанной ссылке.'));
    });

    req.end();
  });
}

/**
 * Downloads a remote image/GIF/MP4 with SSRF checks, pinned IP connection (DNS rebinding safe),
 * manual redirect validation, timeout across headers + body, and streaming size cap.
 */
export async function fetchRemoteShopImage(
  rawUrl: string,
  options?: { maxBytes?: number }
): Promise<DownloadedRemoteImage> {
  const maxBytes = options?.maxBytes ?? MAX_IMAGE_BYTES;
  let currentTarget = await resolveSafeRemoteImageTarget(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await requestWithPinnedIp(currentTarget, maxBytes, FETCH_TIMEOUT_MS);

    if (response.statusCode >= 300 && response.statusCode < 400) {
      if (!response.location || hop === MAX_REDIRECTS) {
        throw new AppError(400, 'Слишком много перенаправлений при загрузке изображения.');
      }
      let nextUrl: string;
      try {
        nextUrl = new URL(response.location, currentTarget.url.toString()).toString();
      } catch {
        throw new AppError(400, 'Некорректный адрес перенаправления при загрузке изображения.');
      }
      currentTarget = await resolveSafeRemoteImageTarget(nextUrl);
      continue;
    }

    return {
      data: response.data,
      contentType: response.contentType,
    };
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
