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

const DEFAULT_DELAY_MS_BETWEEN_AUDIO = 150;
const DEFAULT_STARTUP_DELAY_MS = 6000;

interface AudioRunnerContext {
  status: AudioOptimizationJobStatusDTO;
  activePromise: Promise<AudioOptimizationJobStatusDTO> | null;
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

export function getDefaultDiskAudioBaseDir(): string {
  return path.resolve(process.cwd(), 'public', 'assets');
}

interface DiskAudioEntry {
  absPath: string;
  ext: string;
  sizeBytes: number;
  isOpus: boolean;
  needsOptimization: boolean;
}

function collectDiskAudioEntries(baseDir: string): DiskAudioEntry[] {
  if (!fs.existsSync(baseDir)) return [];
  const entries: DiskAudioEntry[] = [];
  const stack: string[] = [baseDir];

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
      try {
        sizeBytes = fs.statSync(fullPath).size;
      } catch {
        continue;
      }

      const isOpus = ext === '.ogg' ? isOggOpusFileSync(fullPath) : false;
      const needsOptimization =
        CONVERTIBLE_DISK_AUDIO_EXTENSIONS.has(ext) || (ext === '.ogg' && !isOpus);

      entries.push({
        absPath: fullPath,
        ext,
        sizeBytes,
        isOpus,
        needsOptimization,
      });
    }
  }

  return entries;
}

function readDiskSectionStats(baseDir: string): AudioStorageSectionStatsDTO {
  const entries = collectDiskAudioEntries(baseDir);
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

export function getAudioStorageStats(
  db: AppDatabase,
  options?: { diskAudioBaseDir?: string }
): AudioStorageStatsDTO {
  const ctx = getRunnerContext(db);
  const diskBaseDir = options?.diskAudioBaseDir ?? getDefaultDiskAudioBaseDir();
  const diskSection = readDiskSectionStats(diskBaseDir);
  const dbSection = readDatabaseAudioSectionStats(db);
  const sections = [diskSection, dbSection];

  return {
    ffmpeg_available: getCachedFfmpegOpusAvailable(),
    voice_bitrate_kbps: AUDIO_VOICE_BITRATE_KBPS,
    music_bitrate_kbps: AUDIO_MUSIC_BITRATE_KBPS,
    total_files: diskSection.total_count + dbSection.total_count,
    optimized_files: diskSection.optimized_count + dbSection.optimized_count,
    pending_files: diskSection.pending_count + dbSection.pending_count,
    total_audio_bytes: diskSection.total_bytes + dbSection.total_bytes,
    sections,
    job: { ...ctx.status },
  };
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

  const delayMs = options.delayMsBetweenFiles ?? DEFAULT_DELAY_MS_BETWEEN_AUDIO;
  const diskBaseDir = options.diskAudioBaseDir ?? getDefaultDiskAudioBaseDir();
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
      const diskCandidates = includeDisk
        ? collectDiskAudioEntries(diskBaseDir).filter((entry) => entry.needsOptimization)
        : [];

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
          } else {
            ctx.status.skipped_count += 1;
            ctx.status.bytes_before += res.bytesBefore;
            ctx.status.bytes_after += res.bytesAfter;
          }
        } catch {
          ctx.status.failed_count += 1;
        }

        ctx.status.processed_count += 1;
        await sleep(delayMs);
      }

      // Gently VACUUM SQLite if DB audio rows shrank noticeably
      if (db.open && savedDbBytes > 0) {
        ctx.status.phase = 'vacuuming';
        await sleep(0);
        if (db.open) {
          runDatabaseVacuum(db);
          ctx.status.vacuum_ran = true;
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
