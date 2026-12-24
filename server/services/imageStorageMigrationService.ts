import fs from 'fs';
import type { AppDatabase } from '../db/database.ts';
import type {
  ImageOptimizationJobStatusDTO,
  ImageStorageSectionStatsDTO,
  ImageStorageStatsDTO,
} from '../../src/types/index.ts';
import { optimizeRasterImageToWebp } from './imageOptimizationService.ts';

type ImageTableName = 'news_images' | 'shop_cached_images' | 'den_custom_images';

const IMAGE_TABLES: ReadonlyArray<{
  key: 'news' | 'shop' | 'den';
  table: ImageTableName;
  label: string;
}> = [
  { key: 'news', table: 'news_images', label: 'Новости' },
  { key: 'shop', table: 'shop_cached_images', label: 'Магазин' },
  { key: 'den', table: 'den_custom_images', label: 'Берлога' },
];

const DEFAULT_DELAY_MS_BETWEEN_IMAGES = 40;
const AUTO_VACUUM_FREELIST_THRESHOLD_BYTES = 512 * 1024; // 512 KiB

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
  key: 'news' | 'shop' | 'den',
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

export interface StartOptimizationOptions {
  trigger: 'startup' | 'manual';
  vacuumOnly?: boolean;
  forceVacuum?: boolean;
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

      if (db.open) {
        const metricsBeforeVacuum = readDbSizeMetrics(db);
        const shouldVacuum =
          options.vacuumOnly ||
          options.forceVacuum ||
          ctx.status.saved_bytes > 0 ||
          (options.trigger === 'manual' &&
            metricsBeforeVacuum.reclaimableBytes >= AUTO_VACUUM_FREELIST_THRESHOLD_BYTES);

        if (shouldVacuum) {
          ctx.status.phase = 'vacuuming';
          await sleep(0);
          if (db.open) {
            const vacuumResult = runDatabaseVacuum(db);
            ctx.status.vacuum_ran = true;
            ctx.status.db_bytes_after = vacuumResult.db_bytes_after;
          }
        } else {
          ctx.status.db_bytes_after =
            metricsBeforeVacuum.dbFileBytes + metricsBeforeVacuum.walFileBytes;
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
