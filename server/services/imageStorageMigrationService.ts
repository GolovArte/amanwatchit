import fs from 'fs';
import type { AppDatabase } from '../db/database.ts';
import type {
  ImageOptimizationJobStatusDTO,
  ImageStorageSectionStatsDTO,
  ImageStorageStatsDTO,
} from '../../src/types/index.ts';
import { optimizeRasterImageToWebp } from './imageOptimizationService.ts';
import {
  createMediaMaintenanceConflictError,
  getActiveMediaMaintenanceTask,
  releaseMediaMaintenanceLock,
  tryAcquireMediaMaintenanceLock,
} from './mediaMaintenanceLock.ts';

type ImageTableName =
  | 'news_images'
  | 'shop_cached_images'
  | 'den_custom_images'
  | 'year_recap_images';

type ImageSectionKey = 'news' | 'shop' | 'den' | 'year_recap';

const IMAGE_TABLES: ReadonlyArray<{
  key: ImageSectionKey;
  table: ImageTableName;
  label: string;
}> = [
  { key: 'news', table: 'news_images', label: 'Новости' },
  { key: 'shop', table: 'shop_cached_images', label: 'Магазин' },
  { key: 'den', table: 'den_custom_images', label: 'Берлога' },
  { key: 'year_recap', table: 'year_recap_images', label: 'Итоги года' },
];

const DEFAULT_DELAY_MS_BETWEEN_IMAGES = 40;
const DEFAULT_ORPHAN_GRACE_PERIOD_HOURS = 24;
const NEWS_MEDIA_URL_ID_RE = /\/api\/v1\/news\/images\/([a-f0-9]{16,64})(?:\.mp4)?/gi;
const DEN_IMAGE_URL_ID_RE = /\/api\/v1\/den\/images\/([a-f0-9]{16,64})/gi;
const SHOP_IMAGE_URL_ID_RE = /\/api\/v1\/shop\/images\/([a-f0-9]{16,64})/gi;
const YEAR_RECAP_IMAGE_URL_ID_RE = /\/api\/v1\/year-recap\/images\/([a-f0-9]{64})/gi;
const RETRO_COVER_IMAGE_URL_ID_RE = /\/api\/v1\/retro\/covers\/([a-f0-9-]{8,64})/gi;

interface RunnerContext {
  status: ImageOptimizationJobStatusDTO;
  activePromise: Promise<ImageOptimizationJobStatusDTO> | null;
}

const runnerByDb = new WeakMap<AppDatabase, RunnerContext>();

function createInitialJobStatus(): ImageOptimizationJobStatusDTO {
  return {
    running: false,
    phase: 'idle',
    trigger: null,
    started_at: null,
    finished_at: null,
    total_candidates: 0,
    processed_count: 0,
    converted_count: 0,
    skipped_count: 0,
    failed_count: 0,
    bytes_before: 0,
    bytes_after: 0,
    saved_bytes: 0,
    vacuum_ran: false,
    db_bytes_before: null,
    db_bytes_after: null,
    last_error: null,
  };
}

function getRunnerContext(db: AppDatabase): RunnerContext {
  let ctx = runnerByDb.get(db);
  if (!ctx) {
    ctx = {
      status: createInitialJobStatus(),
      activePromise: null,
    };
    runnerByDb.set(db, ctx);
  }
  return ctx;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return new Promise((resolve) => setImmediate(resolve));
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readDbSizeMetrics(db: AppDatabase): {
  dbFileBytes: number;
  walFileBytes: number;
  reclaimableBytes: number;
} {
  const pageCount = Number(db.pragma('page_count', { simple: true }) ?? 0);
  const pageSize = Number(db.pragma('page_size', { simple: true }) ?? 4096);
  const freelistCount = Number(db.pragma('freelist_count', { simple: true }) ?? 0);

  let dbFileBytes = pageCount * pageSize;
  let walFileBytes = 0;

  try {
    const dbList = db.pragma('database_list') as Array<{ name: string; file: string }>;
    const mainDb = dbList.find((entry) => entry.name === 'main');
    if (mainDb?.file) {
      if (fs.existsSync(mainDb.file)) {
        dbFileBytes = fs.statSync(mainDb.file).size;
      }
      const walPath = `${mainDb.file}-wal`;
      if (fs.existsSync(walPath)) {
        walFileBytes = fs.statSync(walPath).size;
      }
    }
  } catch {
    // Fallback to pragma-derived byte estimate
  }

  return {
    dbFileBytes,
    walFileBytes,
    reclaimableBytes: freelistCount * pageSize,
  };
}

function readSectionStats(
  db: AppDatabase,
  table: ImageTableName,
  key: ImageSectionKey,
  label: string
): ImageStorageSectionStatsDTO {
  const row = db
    .prepare(
      `SELECT
         COUNT(*) AS total_count,
         COALESCE(SUM(CASE WHEN is_optimized = 1 THEN 1 ELSE 0 END), 0) AS optimized_count,
         COALESCE(SUM(CASE WHEN is_optimized = 0 THEN 1 ELSE 0 END), 0) AS pending_count,
         COALESCE(SUM(CASE WHEN is_optimized = 2 THEN 1 ELSE 0 END), 0) AS failed_count,
         COALESCE(SUM(CASE WHEN content_type = 'image/webp' THEN 1 ELSE 0 END), 0) AS webp_count,
         COALESCE(SUM(size_bytes), 0) AS total_bytes
       FROM ${table}
       WHERE content_type != 'video/mp4'`
    )
    .get() as {
    total_count: number;
    optimized_count: number;
    pending_count: number;
    failed_count: number;
    webp_count: number;
    total_bytes: number;
  };

  return {
    key,
    label,
    total_count: Number(row.total_count) || 0,
    optimized_count: Number(row.optimized_count) || 0,
    pending_count: Number(row.pending_count) || 0,
    failed_count: Number(row.failed_count) || 0,
    webp_count: Number(row.webp_count) || 0,
    total_bytes: Number(row.total_bytes) || 0,
  };
}

export function getImageStorageStats(db: AppDatabase): ImageStorageStatsDTO {
  const ctx = getRunnerContext(db);
  const { dbFileBytes, walFileBytes, reclaimableBytes } = readDbSizeMetrics(db);
  const sections = IMAGE_TABLES.map((entry) =>
    readSectionStats(db, entry.table, entry.key, entry.label)
  );

  const totalImages = sections.reduce((sum, s) => sum + s.total_count, 0);
  const optimizedImages = sections.reduce((sum, s) => sum + s.optimized_count, 0);
  const pendingImages = sections.reduce((sum, s) => sum + s.pending_count, 0);
  const totalImagesBytes = sections.reduce((sum, s) => sum + s.total_bytes, 0);

  return {
    db_file_bytes: dbFileBytes,
    wal_file_bytes: walFileBytes,
    reclaimable_bytes: reclaimableBytes,
    total_images: totalImages,
    optimized_images: optimizedImages,
    pending_images: pendingImages,
    total_images_bytes: totalImagesBytes,
    sections,
    job: { ...ctx.status },
  };
}

export function runDatabaseVacuum(db: AppDatabase): {
  db_bytes_before: number;
  db_bytes_after: number;
  freed_bytes: number;
} {
  const before = readDbSizeMetrics(db);
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
  } catch {
    // In-memory databases or non-WAL databases can ignore checkpoint errors
  }
  db.exec('VACUUM');
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
  } catch {
    // Ignore
  }
  const after = readDbSizeMetrics(db);
  const totalBefore = before.dbFileBytes + before.walFileBytes;
  const totalAfter = after.dbFileBytes + after.walFileBytes;
  return {
    db_bytes_before: totalBefore,
    db_bytes_after: totalAfter,
    freed_bytes: Math.max(0, totalBefore - totalAfter),
  };
}

export interface OrphanMediaCleanupResult {
  news_deleted: number;
  den_deleted: number;
  shop_deleted: number;
  year_recap_deleted: number;
  retro_covers_deleted: number;
  freed_bytes: number;
}

function collectRegexIds(text: string | null | undefined, regex: RegExp, target: Set<string>): void {
  if (!text) return;
  regex.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    target.add(match[1].toLowerCase());
  }
}

/**
 * Safely deletes unreferenced BLOBs older than `gracePeriodHours` (default 24h)
 * from `news_images`, `den_custom_images`, `shop_cached_images`, `year_recap_images`,
 * and `retro_cover_images` after checking every active reference.
 */
export function cleanupOrphanMediaBlobs(
  db: AppDatabase,
  options?: { gracePeriodHours?: number }
): OrphanMediaCleanupResult {
  const graceHours = Math.max(0, Math.floor(options?.gracePeriodHours ?? DEFAULT_ORPHAN_GRACE_PERIOD_HOURS));
  const cutoffModifier = `-${graceHours} hours`;

  const result: OrphanMediaCleanupResult = {
    news_deleted: 0,
    den_deleted: 0,
    shop_deleted: 0,
    year_recap_deleted: 0,
    retro_covers_deleted: 0,
    freed_bytes: 0,
  };

  const tx = db.transaction(() => {
    // 1. news_images referenced in news_posts.image_urls_json
    const referencedNewsIds = new Set<string>();
    const postRows = db
      .prepare('SELECT image_urls_json FROM news_posts')
      .all() as Array<{ image_urls_json: string | null }>;
    for (const row of postRows) {
      collectRegexIds(row.image_urls_json, NEWS_MEDIA_URL_ID_RE, referencedNewsIds);
    }

    const oldNewsRows = db
      .prepare(
        `SELECT id, size_bytes FROM news_images WHERE created_at <= datetime('now', ?)`
      )
      .all(cutoffModifier) as Array<{ id: string; size_bytes: number }>;
    const deleteNewsStmt = db.prepare('DELETE FROM news_images WHERE id = ?');
    for (const row of oldNewsRows) {
      if (!referencedNewsIds.has(row.id.toLowerCase())) {
        const info = deleteNewsStmt.run(row.id);
        if (info.changes > 0) {
          result.news_deleted += 1;
          result.freed_bytes += Number(row.size_bytes) || 0;
        }
      }
    }

    // 2. den_custom_images referenced in den_wall_placements.custom_image_url
    const referencedDenIds = new Set<string>();
    const denRows = db
      .prepare('SELECT custom_image_url FROM den_wall_placements WHERE custom_image_url IS NOT NULL')
      .all() as Array<{ custom_image_url: string | null }>;
    for (const row of denRows) {
      collectRegexIds(row.custom_image_url, DEN_IMAGE_URL_ID_RE, referencedDenIds);
    }

    const oldDenRows = db
      .prepare(
        `SELECT id, size_bytes FROM den_custom_images WHERE created_at <= datetime('now', ?)`
      )
      .all(cutoffModifier) as Array<{ id: string; size_bytes: number }>;
    const deleteDenStmt = db.prepare('DELETE FROM den_custom_images WHERE id = ?');
    for (const row of oldDenRows) {
      if (!referencedDenIds.has(row.id.toLowerCase())) {
        const info = deleteDenStmt.run(row.id);
        if (info.changes > 0) {
          result.den_deleted += 1;
          result.freed_bytes += Number(row.size_bytes) || 0;
        }
      }
    }

    // 3. shop_cached_images referenced in shop_items.icon_url or site_settings
    const referencedShopIds = new Set<string>();
    const shopItemRows = db
      .prepare('SELECT icon_url FROM shop_items WHERE icon_url IS NOT NULL')
      .all() as Array<{ icon_url: string | null }>;
    for (const row of shopItemRows) {
      collectRegexIds(row.icon_url, SHOP_IMAGE_URL_ID_RE, referencedShopIds);
    }
    const settingRows = db
      .prepare(`SELECT value FROM site_settings WHERE value LIKE '%/api/v1/shop/images/%'`)
      .all() as Array<{ value: string | null }>;
    for (const row of settingRows) {
      collectRegexIds(row.value, SHOP_IMAGE_URL_ID_RE, referencedShopIds);
    }

    const oldShopRows = db
      .prepare(
        `SELECT id, size_bytes FROM shop_cached_images WHERE created_at <= datetime('now', ?)`
      )
      .all(cutoffModifier) as Array<{ id: string; size_bytes: number }>;
    const deleteShopStmt = db.prepare('DELETE FROM shop_cached_images WHERE id = ?');
    for (const row of oldShopRows) {
      if (!referencedShopIds.has(row.id.toLowerCase())) {
        const info = deleteShopStmt.run(row.id);
        if (info.changes > 0) {
          result.shop_deleted += 1;
          result.freed_bytes += Number(row.size_bytes) || 0;
        }
      }
    }

    // 4. year_recap_images referenced in year_recap_entries.cover_url
    const referencedYearRecapIds = new Set<string>();
    const yearRecapRows = db
      .prepare('SELECT cover_url FROM year_recap_entries WHERE cover_url IS NOT NULL')
      .all() as Array<{ cover_url: string | null }>;
    for (const row of yearRecapRows) {
      collectRegexIds(row.cover_url, YEAR_RECAP_IMAGE_URL_ID_RE, referencedYearRecapIds);
    }

    const oldYearRecapRows = db
      .prepare(
        `SELECT id, size_bytes FROM year_recap_images WHERE created_at <= datetime('now', ?)`
      )
      .all(cutoffModifier) as Array<{ id: string; size_bytes: number }>;
    const deleteYearRecapStmt = db.prepare('DELETE FROM year_recap_images WHERE id = ?');
    for (const row of oldYearRecapRows) {
      if (!referencedYearRecapIds.has(row.id.toLowerCase())) {
        const info = deleteYearRecapStmt.run(row.id);
        if (info.changes > 0) {
          result.year_recap_deleted += 1;
          result.freed_bytes += Number(row.size_bytes) || 0;
        }
      }
    }

    // 5. retro_cover_images referenced in retro_games.cover_url
    const referencedRetroCoverIds = new Set<string>();
    const retroGameRows = db
      .prepare('SELECT cover_url FROM retro_games WHERE cover_url IS NOT NULL')
      .all() as Array<{ cover_url: string | null }>;
    for (const row of retroGameRows) {
      collectRegexIds(row.cover_url, RETRO_COVER_IMAGE_URL_ID_RE, referencedRetroCoverIds);
    }

    const oldRetroCoverRows = db
      .prepare(
        `SELECT id, size_bytes FROM retro_cover_images WHERE created_at <= datetime('now', ?)`
      )
      .all(cutoffModifier) as Array<{ id: string; size_bytes: number }>;
    const deleteRetroCoverStmt = db.prepare('DELETE FROM retro_cover_images WHERE id = ?');
    for (const row of oldRetroCoverRows) {
      if (!referencedRetroCoverIds.has(row.id.toLowerCase())) {
        const info = deleteRetroCoverStmt.run(row.id);
        if (info.changes > 0) {
          result.retro_covers_deleted += 1;
          result.freed_bytes += Number(row.size_bytes) || 0;
        }
      }
    }
  });

  tx.immediate();
  return result;
}

export interface StartOptimizationOptions {
  trigger: 'startup' | 'manual';
  vacuumOnly?: boolean;
  forceVacuum?: boolean;
  vacuum?: boolean;
  delayMsBetweenImages?: number;
}

export function startImageOptimizationJob(
  db: AppDatabase,
  options: StartOptimizationOptions
): { started: boolean; status: ImageOptimizationJobStatusDTO } {
  const ctx = getRunnerContext(db);
  if (ctx.status.running) {
    return { started: false, status: { ...ctx.status } };
  }

  if (!tryAcquireMediaMaintenanceLock(db, 'image')) {
    const activeTask = getActiveMediaMaintenanceTask(db);
    if (options.trigger === 'manual') {
      throw createMediaMaintenanceConflictError(activeTask ?? 'audio');
    }
    return { started: false, status: { ...ctx.status } };
  }

  const delayMs = options.delayMsBetweenImages ?? DEFAULT_DELAY_MS_BETWEEN_IMAGES;
  const initialDbSize = readDbSizeMetrics(db);

  ctx.status = {
    running: true,
    phase: options.vacuumOnly ? 'vacuuming' : 'converting',
    trigger: options.trigger,
    started_at: new Date().toISOString(),
    finished_at: null,
    total_candidates: 0,
    processed_count: 0,
    converted_count: 0,
    skipped_count: 0,
    failed_count: 0,
    bytes_before: 0,
    bytes_after: 0,
    saved_bytes: 0,
    vacuum_ran: false,
    db_bytes_before: initialDbSize.dbFileBytes + initialDbSize.walFileBytes,
    db_bytes_after: null,
    last_error: null,
  };

  ctx.activePromise = (async () => {
    try {
      if (!options.vacuumOnly) {
        // Collect only lightweight IDs first so we never load all BLOBs into memory at once
        const candidates: Array<{ table: ImageTableName; id: string }> = [];
        for (const entry of IMAGE_TABLES) {
          if (!db.open) break;
          const idRows = db
            .prepare(
              `SELECT id FROM ${entry.table} WHERE is_optimized = 0 AND content_type != 'video/mp4' ORDER BY created_at ASC`
            )
            .all() as Array<{ id: string }>;
          for (const row of idRows) {
            candidates.push({ table: entry.table, id: row.id });
          }
        }

        ctx.status.total_candidates = candidates.length;

        for (const candidate of candidates) {
          if (!db.open) break;

          const row = db
            .prepare(
              `SELECT id, content_type, data, size_bytes
               FROM ${candidate.table}
               WHERE id = ? AND is_optimized = 0`
            )
            .get(candidate.id) as
            | { id: string; content_type: string; data: Buffer; size_bytes: number }
            | undefined;

          if (!row) {
            ctx.status.processed_count += 1;
            continue;
          }

          const rawBuf = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
          const originalBytes = rawBuf.length;

          try {
            const optimized = await optimizeRasterImageToWebp(rawBuf);
            if (!db.open) break;

            const shouldUpdateBlob =
              optimized.converted &&
              (row.content_type !== 'image/webp' || optimized.sizeBytes < originalBytes);

            if (shouldUpdateBlob) {
              db.prepare(
                `UPDATE ${candidate.table}
                 SET content_type = ?, data = ?, size_bytes = ?, is_optimized = 1
                 WHERE id = ?`
              ).run(optimized.contentType, optimized.data, optimized.sizeBytes, row.id);

              ctx.status.converted_count += 1;
              ctx.status.bytes_before += originalBytes;
              ctx.status.bytes_after += optimized.sizeBytes;
              ctx.status.saved_bytes = Math.max(
                0,
                ctx.status.bytes_before - ctx.status.bytes_after
              );
            } else {
              db.prepare(
                `UPDATE ${candidate.table}
                 SET is_optimized = 1
                 WHERE id = ?`
              ).run(row.id);

              ctx.status.skipped_count += 1;
              ctx.status.bytes_before += originalBytes;
              ctx.status.bytes_after += originalBytes;
            }
          } catch {
            if (!db.open) break;
            // Mark unreadable/unsupported legacy blob with status 2 so startup won't endlessly retry it
            db.prepare(
              `UPDATE ${candidate.table}
               SET is_optimized = 2
               WHERE id = ?`
            ).run(row.id);
            ctx.status.failed_count += 1;
          }

          ctx.status.processed_count += 1;
          await sleep(delayMs);
        }
      }

      if (db.open && !options.vacuumOnly) {
        try {
          cleanupOrphanMediaBlobs(db);
        } catch {
          // Never fail optimization job because of orphan cleanup
        }
      }

      if (db.open) {
        const metricsBeforeVacuum = readDbSizeMetrics(db);
        // Never run blocking synchronous VACUUM automatically on server startup / background sweeps.
        // Only run full VACUUM when explicitly requested by an administrator.
        const shouldVacuum = Boolean(
          options.vacuumOnly || options.forceVacuum || options.vacuum
        );

        if (shouldVacuum) {
          ctx.status.phase = 'vacuuming';
          await sleep(0);
          if (db.open) {
            const vacuumResult = runDatabaseVacuum(db);
            ctx.status.vacuum_ran = true;
            ctx.status.db_bytes_after = vacuumResult.db_bytes_after;
          }
        } else {
          if (ctx.status.saved_bytes > 0) {
            try {
              db.pragma('incremental_vacuum(128)');
            } catch {
              // Ignore if auto_vacuum is not set to incremental
            }
          }
          const metricsAfter = readDbSizeMetrics(db);
          ctx.status.db_bytes_after = metricsAfter.dbFileBytes + metricsAfter.walFileBytes;
        }
      }
    } catch (err) {
      ctx.status.last_error =
        err instanceof Error ? err.message : 'Ошибка во время оптимизации изображений.';
    } finally {
      ctx.status.running = false;
      ctx.status.phase = 'idle';
      ctx.status.finished_at = new Date().toISOString();
      ctx.activePromise = null;
      releaseMediaMaintenanceLock(db, 'image');

      if (ctx.status.converted_count > 0 || ctx.status.vacuum_ran) {
        const savedMb = (ctx.status.saved_bytes / (1024 * 1024)).toFixed(2);
        console.log(
          `[ImageOptimizer] Завершено (${ctx.status.trigger}): конвертировано ${ctx.status.converted_count}, пропущено ${ctx.status.skipped_count}, ошибок ${ctx.status.failed_count}, экономия ${savedMb} МБ${ctx.status.vacuum_ran ? ', VACUUM выполнен' : ''}.`
        );
      }
    }

    return { ...ctx.status };
  })();

  return { started: true, status: { ...ctx.status } };
}

export async function waitForImageOptimizationJob(
  db: AppDatabase
): Promise<ImageOptimizationJobStatusDTO> {
  const ctx = getRunnerContext(db);
  if (ctx.activePromise) {
    return ctx.activePromise;
  }
  return { ...ctx.status };
}

/**
 * Schedules a gentle, non-blocking background WebP migration shortly after server start
 * whenever there are unoptimized legacy images in SQLite.
 */
export function scheduleStartupImageOptimization(
  db: AppDatabase,
  initialDelayMs = 3000
): NodeJS.Timeout {
  const timer = setTimeout(() => {
    if (!db.open) return;
    try {
      const cleanup = cleanupOrphanMediaBlobs(db);
      const totalDeleted =
        cleanup.news_deleted +
        cleanup.den_deleted +
        cleanup.shop_deleted +
        cleanup.year_recap_deleted +
        cleanup.retro_covers_deleted;
      if (totalDeleted > 0) {
        const freedKb = (cleanup.freed_bytes / 1024).toFixed(1);
        console.log(
          `[ImageOptimizer] Удалено неиспользуемых медиафайлов старше 24ч: ${totalDeleted} (${freedKb} КБ).`
        );
      }

      const stats = getImageStorageStats(db);
      if (stats.pending_images > 0) {
        console.log(
          `[ImageOptimizer] Найдено ${stats.pending_images} неоптимизированных изображений — запускаем фоновую конвертацию в WebP...`
        );
        startImageOptimizationJob(db, {
          trigger: 'startup',
          delayMsBetweenImages: DEFAULT_DELAY_MS_BETWEEN_IMAGES,
        });
      }
    } catch (err) {
      console.error('[ImageOptimizer] Ошибка запуска фоновой оптимизации:', err);
    }
  }, initialDelayMs);
  timer.unref();
  return timer;
}
