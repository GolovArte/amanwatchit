import fs from 'fs';
import path from 'path';
import type { AppDatabase } from '../db/database.ts';
import type {
  AudioOptimizationJobStatusDTO,
  AudioStorageSectionStatsDTO,
  AudioStorageStatsDTO,
} from '../../src/types/index.ts';
import {
  ALL_DISK_AUDIO_EXTENSIONS,
  AUDIO_MUSIC_BITRATE_KBPS,
  AUDIO_VOICE_BITRATE_KBPS,
  CONVERTIBLE_DISK_AUDIO_EXTENSIONS,
  checkFfmpegOpusAvailable,
  getCachedFfmpegOpusAvailable,
  isOggOpusFileSync,
  optimizeAudioBufferToOpus,
  optimizeDiskAudioFileToOpus,
} from './audioOptimizationService.ts';
import { runDatabaseVacuum } from './imageStorageMigrationService.ts';
import {
  createMediaMaintenanceConflictError,
  getActiveMediaMaintenanceTask,
  releaseMediaMaintenanceLock,
  tryAcquireMediaMaintenanceLock,
} from './mediaMaintenanceLock.ts';

const DEFAULT_DELAY_MS_BETWEEN_AUDIO = 150;
const DEFAULT_STARTUP_DELAY_MS = 6000;
const AUDIO_STATS_CACHE_TTL_MS = 45_000;
const UNCOMPRESSIBLE_DISK_AUDIO_SETTING_KEY = 'audio_uncompressible_files_json';

interface UncompressibleDiskAudioRecord {
  size: number;
  mtimeMs: number;
}

type UncompressibleDiskAudioMap = Record<string, UncompressibleDiskAudioRecord>;

interface CachedAudioStatsEntry {
  baseDir: string;
  diskSection: AudioStorageSectionStatsDTO;
  dbSection: AudioStorageSectionStatsDTO;
  cachedAtMs: number;
}

interface AudioRunnerContext {
  status: AudioOptimizationJobStatusDTO;
  activePromise: Promise<AudioOptimizationJobStatusDTO> | null;
  cachedStats: CachedAudioStatsEntry | null;
}

const runnerByDb = new WeakMap<AppDatabase, AudioRunnerContext>();

function createInitialAudioJobStatus(): AudioOptimizationJobStatusDTO {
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
    last_error: null,
  };
}

function getRunnerContext(db: AppDatabase): AudioRunnerContext {
  let ctx = runnerByDb.get(db);
  if (!ctx) {
    ctx = {
      status: createInitialAudioJobStatus(),
      activePromise: null,
      cachedStats: null,
    };
    runnerByDb.set(db, ctx);
  }
  return ctx;
}

export function invalidateAudioStorageStatsCache(db: AppDatabase): void {
  const ctx = runnerByDb.get(db);
  if (ctx) {
    ctx.cachedStats = null;
  }
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return new Promise((resolve) => setImmediate(resolve));
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getDefaultDiskAudioBaseDir(): string {
  return path.resolve(process.cwd(), 'public', 'assets');
}

function loadUncompressibleDiskAudioMap(db: AppDatabase): UncompressibleDiskAudioMap {
  if (!db.open) return {};
  try {
    const row = db
      .prepare('SELECT value FROM site_settings WHERE key = ?')
      .get(UNCOMPRESSIBLE_DISK_AUDIO_SETTING_KEY) as { value?: string } | undefined;
    if (!row?.value) return {};
    const parsed = JSON.parse(row.value) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: UncompressibleDiskAudioMap = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        val &&
        typeof val === 'object' &&
        typeof (val as { size?: unknown }).size === 'number' &&
        typeof (val as { mtimeMs?: unknown }).mtimeMs === 'number'
      ) {
        result[key] = {
          size: (val as { size: number }).size,
          mtimeMs: Math.round((val as { mtimeMs: number }).mtimeMs),
        };
      }
    }
    return result;
  } catch {
    return {};
  }
}

function saveUncompressibleDiskAudioMap(
  db: AppDatabase,
  map: UncompressibleDiskAudioMap
): void {
  if (!db.open) return;
  try {
    db.prepare(
      `INSERT INTO site_settings (key, value, updated_at)
       VALUES (?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`
    ).run(UNCOMPRESSIBLE_DISK_AUDIO_SETTING_KEY, JSON.stringify(map));
  } catch {
    // Non-critical persistence error
  }
}

interface DiskAudioEntry {
  absPath: string;
  relPath: string;
  ext: string;
  sizeBytes: number;
  mtimeMs: number;
  isOpus: boolean;
  needsOptimization: boolean;
}

function collectDiskAudioEntries(
  baseDir: string,
  uncompressibleMap: UncompressibleDiskAudioMap = {}
): DiskAudioEntry[] {
  const resolvedBase = path.resolve(baseDir);
  if (!fs.existsSync(resolvedBase)) return [];
  const entries: DiskAudioEntry[] = [];
  const stack: string[] = [resolvedBase];

  while (stack.length > 0) {
    const dir = stack.pop()!;
    let children: fs.Dirent[];
    try {
      children = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const child of children) {
      if (child.isSymbolicLink()) continue;
      const fullPath = path.join(dir, child.name);
      if (child.isDirectory()) {
        stack.push(fullPath);
        continue;
      }
      if (!child.isFile()) continue;

      const ext = path.extname(child.name).toLowerCase();
      if (!ALL_DISK_AUDIO_EXTENSIONS.has(ext)) continue;

      let sizeBytes = 0;
      let mtimeMs = 0;
      try {
        const stat = fs.statSync(fullPath);
        sizeBytes = stat.size;
        mtimeMs = Math.round(stat.mtimeMs);
      } catch {
        continue;
      }

      const relPath = path.relative(resolvedBase, fullPath).replace(/\\/g, '/');
      const isOpus = ext === '.ogg' ? isOggOpusFileSync(fullPath) : false;
      const recordedSkip = uncompressibleMap[relPath];
      const isKnownUncompressible =
        Boolean(recordedSkip) &&
        recordedSkip.size === sizeBytes &&
        recordedSkip.mtimeMs === mtimeMs;

      const needsOptimization =
        !isKnownUncompressible &&
        (CONVERTIBLE_DISK_AUDIO_EXTENSIONS.has(ext) || (ext === '.ogg' && !isOpus));

      entries.push({
        absPath: fullPath,
        relPath,
        ext,
        sizeBytes,
        mtimeMs,
        isOpus,
        needsOptimization,
      });
    }
  }

  return entries;
}

function summarizeDiskSectionStats(entries: DiskAudioEntry[]): AudioStorageSectionStatsDTO {
  let optimizedCount = 0;
  let pendingCount = 0;
  let opusCount = 0;
  let totalBytes = 0;

  for (const entry of entries) {
    totalBytes += entry.sizeBytes;
    if (entry.isOpus) {
      opusCount += 1;
      optimizedCount += 1;
    } else if (entry.needsOptimization) {
      pendingCount += 1;
    } else {
      optimizedCount += 1;
    }
  }

  return {
    key: 'disk',
    label: 'Диск (Элдория и музыка)',
    total_count: entries.length,
    optimized_count: optimizedCount,
    pending_count: pendingCount,
    failed_count: 0,
    opus_count: opusCount,
    total_bytes: totalBytes,
  };
}

function readDiskSectionStats(
  baseDir: string,
  uncompressibleMap: UncompressibleDiskAudioMap
): AudioStorageSectionStatsDTO {
  const entries = collectDiskAudioEntries(baseDir, uncompressibleMap);
  return summarizeDiskSectionStats(entries);
}

function readDatabaseAudioSectionStats(db: AppDatabase): AudioStorageSectionStatsDTO {
  const row = db
    .prepare(
      `SELECT
         COUNT(*) AS total_count,
         COALESCE(SUM(CASE WHEN is_optimized = 1 THEN 1 ELSE 0 END), 0) AS optimized_count,
         COALESCE(SUM(CASE WHEN is_optimized = 0 THEN 1 ELSE 0 END), 0) AS pending_count,
         COALESCE(SUM(CASE WHEN is_optimized = 2 THEN 1 ELSE 0 END), 0) AS failed_count,
         COALESCE(SUM(CASE WHEN content_type = 'audio/ogg' THEN 1 ELSE 0 END), 0) AS opus_count,
         COALESCE(SUM(size_bytes), 0) AS total_bytes
       FROM idle_rpg_audio`
    )
    .get() as {
    total_count: number;
    optimized_count: number;
    pending_count: number;
    failed_count: number;
    opus_count: number;
    total_bytes: number;
  };

  return {
    key: 'database',
    label: 'База данных (загрузки Элдории)',
    total_count: Number(row.total_count) || 0,
    optimized_count: Number(row.optimized_count) || 0,
    pending_count: Number(row.pending_count) || 0,
    failed_count: Number(row.failed_count) || 0,
    opus_count: Number(row.opus_count) || 0,
    total_bytes: Number(row.total_bytes) || 0,
  };
}

function buildAudioStorageStatsDto(
  diskSection: AudioStorageSectionStatsDTO,
  dbSection: AudioStorageSectionStatsDTO,
  jobStatus: AudioOptimizationJobStatusDTO
): AudioStorageStatsDTO {
  return {
    ffmpeg_available: getCachedFfmpegOpusAvailable(),
    voice_bitrate_kbps: AUDIO_VOICE_BITRATE_KBPS,
    music_bitrate_kbps: AUDIO_MUSIC_BITRATE_KBPS,
    total_files: diskSection.total_count + dbSection.total_count,
    optimized_files: diskSection.optimized_count + dbSection.optimized_count,
    pending_files: diskSection.pending_count + dbSection.pending_count,
    total_audio_bytes: diskSection.total_bytes + dbSection.total_bytes,
    sections: [{ ...diskSection }, { ...dbSection }],
    job: { ...jobStatus },
  };
}

export function getAudioStorageStats(
  db: AppDatabase,
  options?: { diskAudioBaseDir?: string; forceRefresh?: boolean }
): AudioStorageStatsDTO {
  const ctx = getRunnerContext(db);
  const diskBaseDir = path.resolve(options?.diskAudioBaseDir ?? getDefaultDiskAudioBaseDir());
  const now = Date.now();

  // While an optimization job is actively running, return cached/in-memory stats
  // without synchronously scanning disk headers on every 2s UI poll.
  if (ctx.status.running) {
    if (ctx.cachedStats && ctx.cachedStats.baseDir === diskBaseDir) {
      return buildAudioStorageStatsDto(
        ctx.cachedStats.diskSection,
        ctx.cachedStats.dbSection,
        ctx.status
      );
    }
    const emptyDiskSection: AudioStorageSectionStatsDTO = {
      key: 'disk',
      label: 'Диск (Элдория и музыка)',
      total_count: 0,
      optimized_count: 0,
      pending_count: 0,
      failed_count: 0,
      opus_count: 0,
      total_bytes: 0,
    };
    const dbSection = readDatabaseAudioSectionStats(db);
    return buildAudioStorageStatsDto(emptyDiskSection, dbSection, ctx.status);
  }

  if (
    !options?.forceRefresh &&
    ctx.cachedStats &&
    ctx.cachedStats.baseDir === diskBaseDir &&
    now - ctx.cachedStats.cachedAtMs < AUDIO_STATS_CACHE_TTL_MS
  ) {
    return buildAudioStorageStatsDto(
      ctx.cachedStats.diskSection,
      ctx.cachedStats.dbSection,
      ctx.status
    );
  }

  const uncompressibleMap = loadUncompressibleDiskAudioMap(db);
  const diskSection = readDiskSectionStats(diskBaseDir, uncompressibleMap);
  const dbSection = readDatabaseAudioSectionStats(db);

  ctx.cachedStats = {
    baseDir: diskBaseDir,
    diskSection,
    dbSection,
    cachedAtMs: now,
  };

  return buildAudioStorageStatsDto(diskSection, dbSection, ctx.status);
}

export interface StartAudioOptimizationOptions {
  trigger: 'startup' | 'manual';
  delayMsBetweenFiles?: number;
  diskAudioBaseDir?: string;
  includeDisk?: boolean;
}

export function startAudioOptimizationJob(
  db: AppDatabase,
  options: StartAudioOptimizationOptions
): { started: boolean; status: AudioOptimizationJobStatusDTO } {
  const ctx = getRunnerContext(db);
  if (ctx.status.running) {
    return { started: false, status: { ...ctx.status } };
  }

  if (!tryAcquireMediaMaintenanceLock(db, 'audio')) {
    const activeTask = getActiveMediaMaintenanceTask(db);
    if (options.trigger === 'manual') {
      throw createMediaMaintenanceConflictError(activeTask ?? 'image');
    }
    return { started: false, status: { ...ctx.status } };
  }

  const delayMs = options.delayMsBetweenFiles ?? DEFAULT_DELAY_MS_BETWEEN_AUDIO;
  const diskBaseDir = path.resolve(options.diskAudioBaseDir ?? getDefaultDiskAudioBaseDir());
  const includeDisk = options.includeDisk !== false;

  ctx.status = {
    running: true,
    phase: 'converting',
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
    last_error: null,
  };

  ctx.activePromise = (async () => {
    let savedDbBytes = 0;

    try {
      const ffmpegReady = await checkFfmpegOpusAvailable();
      if (!ffmpegReady) {
        ctx.status.last_error = 'Кодек ffmpeg (libopus) недоступен на сервере.';
        return { ...ctx.status };
      }

      // 1. Collect lightweight IDs for pending SQLite audio BLOBs
      const dbCandidates = db.open
        ? (db
            .prepare('SELECT id FROM idle_rpg_audio WHERE is_optimized = 0 ORDER BY created_at ASC')
            .all() as Array<{ id: string }>)
        : [];

      // 2. Collect pending non-Opus static files on disk (if enabled)
      const uncompressibleMap = loadUncompressibleDiskAudioMap(db);
      let uncompressibleDirty = false;
      const diskEntries = includeDisk ? collectDiskAudioEntries(diskBaseDir, uncompressibleMap) : [];
      const diskCandidates = diskEntries.filter((entry) => entry.needsOptimization);

      // Snapshot section stats once at job start so 2s UI polling never rescans disk
      if (db.open) {
        ctx.cachedStats = {
          baseDir: diskBaseDir,
          diskSection: summarizeDiskSectionStats(diskEntries),
          dbSection: readDatabaseAudioSectionStats(db),
          cachedAtMs: Date.now(),
        };
      }

      ctx.status.total_candidates = dbCandidates.length + diskCandidates.length;

      // Process SQLite audio uploads one by one with event-loop pacing
      for (const candidate of dbCandidates) {
        if (!db.open) break;

        const row = db
          .prepare(
            `SELECT id, content_type, original_name, data, size_bytes
             FROM idle_rpg_audio
             WHERE id = ? AND is_optimized = 0`
          )
          .get(candidate.id) as
          | {
              id: string;
              content_type: string;
              original_name: string;
              data: Buffer;
              size_bytes: number;
            }
          | undefined;

        if (!row) {
          ctx.status.processed_count += 1;
          continue;
        }

        const rawBuf = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
        const originalBytes = rawBuf.length;

        try {
          const optimized = await optimizeAudioBufferToOpus(rawBuf, {
            originalName: row.original_name,
            contentTypeHint: row.content_type,
          });
          if (!db.open) break;

          if (optimized.converted && optimized.sizeBytes < originalBytes) {
            db.prepare(
              `UPDATE idle_rpg_audio
               SET content_type = ?, data = ?, size_bytes = ?, is_optimized = 1
               WHERE id = ?`
            ).run(optimized.contentType, optimized.data, optimized.sizeBytes, row.id);

            ctx.status.converted_count += 1;
            ctx.status.bytes_before += originalBytes;
            ctx.status.bytes_after += optimized.sizeBytes;
            savedDbBytes += originalBytes - optimized.sizeBytes;
            ctx.status.saved_bytes = Math.max(0, ctx.status.bytes_before - ctx.status.bytes_after);
          } else {
            db.prepare('UPDATE idle_rpg_audio SET is_optimized = 1 WHERE id = ?').run(row.id);
            ctx.status.skipped_count += 1;
            ctx.status.bytes_before += originalBytes;
            ctx.status.bytes_after += originalBytes;
          }
        } catch {
          if (!db.open) break;
          db.prepare('UPDATE idle_rpg_audio SET is_optimized = 2 WHERE id = ?').run(row.id);
          ctx.status.failed_count += 1;
        }

        ctx.status.processed_count += 1;
        await sleep(delayMs);
      }

      // Process any pending disk audio files one by one with event-loop pacing
      for (const entry of diskCandidates) {
        if (!db.open) break;
        if (!fs.existsSync(entry.absPath)) {
          ctx.status.processed_count += 1;
          continue;
        }

        try {
          const res = await optimizeDiskAudioFileToOpus(entry.absPath, {
            baseDir: diskBaseDir,
            removeSourceOnSuccess: true,
          });

          if (res.converted) {
            ctx.status.converted_count += 1;
            ctx.status.bytes_before += res.bytesBefore;
            ctx.status.bytes_after += res.bytesAfter;
            ctx.status.saved_bytes = Math.max(0, ctx.status.bytes_before - ctx.status.bytes_after);
            if (uncompressibleMap[entry.relPath]) {
              delete uncompressibleMap[entry.relPath];
              uncompressibleDirty = true;
            }
          } else {
            ctx.status.skipped_count += 1;
            ctx.status.bytes_before += res.bytesBefore;
            ctx.status.bytes_after += res.bytesAfter;
            if (res.reason === 'uncompressible' || res.reason === 'target_exists') {
              uncompressibleMap[entry.relPath] = {
                size: entry.sizeBytes,
                mtimeMs: entry.mtimeMs,
              };
              uncompressibleDirty = true;
            }
          }
        } catch {
          ctx.status.failed_count += 1;
        }

        ctx.status.processed_count += 1;
        await sleep(delayMs);
      }

      if (db.open && uncompressibleDirty) {
        saveUncompressibleDiskAudioMap(db, uncompressibleMap);
      }

      // Never run blocking synchronous VACUUM automatically on server startup.
      // Only run full VACUUM when explicitly requested by an administrator.
      if (db.open && savedDbBytes > 0) {
        if (options.trigger === 'manual') {
          ctx.status.phase = 'vacuuming';
          await sleep(0);
          if (db.open) {
            runDatabaseVacuum(db);
            ctx.status.vacuum_ran = true;
          }
        } else {
          try {
            db.pragma('incremental_vacuum(128)');
          } catch {
            // Ignore if auto_vacuum is not set to incremental
          }
        }
      }
    } catch (err) {
      ctx.status.last_error =
        err instanceof Error ? err.message : 'Ошибка во время оптимизации аудио в Opus.';
    } finally {
      ctx.status.running = false;
      ctx.status.phase = 'idle';
      ctx.status.finished_at = new Date().toISOString();
      ctx.activePromise = null;
      ctx.cachedStats = null;
      releaseMediaMaintenanceLock(db, 'audio');

      if (ctx.status.converted_count > 0 || ctx.status.vacuum_ran) {
        const savedMb = (ctx.status.saved_bytes / (1024 * 1024)).toFixed(2);
        console.log(
          `[AudioOptimizer] Завершено (${ctx.status.trigger}): конвертировано ${ctx.status.converted_count}, пропущено ${ctx.status.skipped_count}, ошибок ${ctx.status.failed_count}, экономия ${savedMb} МБ${ctx.status.vacuum_ran ? ', VACUUM выполнен' : ''}.`
        );
      }
    }

    return { ...ctx.status };
  })();

  return { started: true, status: { ...ctx.status } };
}

export async function waitForAudioOptimizationJob(
  db: AppDatabase
): Promise<AudioOptimizationJobStatusDTO> {
  const ctx = getRunnerContext(db);
  if (ctx.activePromise) {
    return ctx.activePromise;
  }
  return { ...ctx.status };
}

/**
 * Schedules a gentle, non-blocking background Opus check shortly after server startup
 * (staggered 6s after boot so it does not compete with the 3s image WebP optimizer).
 */
export function scheduleStartupAudioOptimization(
  db: AppDatabase,
  initialDelayMs = DEFAULT_STARTUP_DELAY_MS
): NodeJS.Timeout {
  const timer = setTimeout(() => {
    if (!db.open) return;
    void (async () => {
      try {
        const ffmpegReady = await checkFfmpegOpusAvailable();
        if (!ffmpegReady || !db.open) return;
        const stats = getAudioStorageStats(db);
        if (stats.pending_files > 0) {
          console.log(
            `[AudioOptimizer] Найдено ${stats.pending_files} неоптимизированных аудиофайлов — запускаем щадящую фоновую конвертацию в Opus...`
          );
          startAudioOptimizationJob(db, {
            trigger: 'startup',
            delayMsBetweenFiles: DEFAULT_DELAY_MS_BETWEEN_AUDIO,
          });
        }
      } catch (err) {
        console.error('[AudioOptimizer] Ошибка запуска фоновой оптимизации аудио:', err);
      }
    })();
  }, initialDelayMs);
  timer.unref();
  return timer;
}
