import type { AppDatabase } from '../db/database.ts';
import { purgeExpiredSessions } from '../services/authService.ts';
import { getTodayDateKey, grantDailyBonusToAllActiveUsers } from '../services/coinService.ts';
import {
  cleanupOrphanMediaBlobs,
  type OrphanMediaCleanupResult,
} from '../services/imageStorageMigrationService.ts';
import { grantInventoryPassiveBonusToAllActiveUsers } from '../services/shopService.ts';

const CHECK_INTERVAL_MS = 15 * 60 * 1000; // Every 15 minutes (idempotent per UTC calendar day)
const MINIGAME_SESSION_RETENTION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MINIGAME_SECURITY_EVENT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface DailyMaintenanceCleanupResult {
  expired_trade_cooldowns_deleted: number;
  old_minigame_sessions_deleted: number;
  old_minigame_checkpoints_deleted: number;
  old_minigame_security_events_deleted: number;
  orphan_media: OrphanMediaCleanupResult;
}

/**
 * Cleans up growing housekeeping tables and unreferenced media BLOBs without
 * triggering a blocking synchronous SQLite VACUUM.
 */
export function runDailyMaintenanceCleanup(
  db: AppDatabase,
  now = new Date()
): DailyMaintenanceCleanupResult {
  const todayKey = getTodayDateKey(now);
  const nowMs = now.getTime();
  const sessionCutoffMs = nowMs - MINIGAME_SESSION_RETENTION_MS;
  const securityCutoffMs = nowMs - MINIGAME_SECURITY_EVENT_RETENTION_MS;

  const tx = db.transaction(() => {
    const cooldownInfo = db
      .prepare('DELETE FROM inventory_trade_passive_cooldown WHERE date_key < ?')
      .run(todayKey);

    // Deleting old completed/invalidated (or abandoned >7d) sessions cascades to minigame_session_checkpoints
    const sessionsInfo = db
      .prepare(
        `DELETE FROM minigame_sessions
         WHERE started_at_ms < ?
           AND (completed_at IS NOT NULL OR invalidated_at IS NOT NULL OR started_at_ms < ?)`
      )
      .run(sessionCutoffMs, sessionCutoffMs);

    const checkpointsInfo = db
      .prepare('DELETE FROM minigame_session_checkpoints WHERE received_at_ms < ?')
      .run(sessionCutoffMs);

    const securityEventsInfo = db
      .prepare('DELETE FROM minigame_security_events WHERE created_at_ms < ?')
      .run(securityCutoffMs);

    return {
      expired_trade_cooldowns_deleted: Number(cooldownInfo.changes) || 0,
      old_minigame_sessions_deleted: Number(sessionsInfo.changes) || 0,
      old_minigame_checkpoints_deleted: Number(checkpointsInfo.changes) || 0,
      old_minigame_security_events_deleted: Number(securityEventsInfo.changes) || 0,
    };
  });

  const tableStats = tx.immediate();
  const orphanMedia = cleanupOrphanMediaBlobs(db);

  return {
    ...tableStats,
    orphan_media: orphanMedia,
  };
}

/**
 * Starts a lightweight background worker that idempotently grants daily coins
 * and inventory passive bonuses to all active users once per calendar day,
 * cleans up expired sessions, and runs once-daily housekeeping cleanup.
 */
export function startDailyBonusScheduler(db: AppDatabase): () => void {
  let lastMaintenanceDateKey: string | null = null;

  const runTick = () => {
    try {
      purgeExpiredSessions(db);
      const result = grantDailyBonusToAllActiveUsers(db);
      if (result.grantedCount > 0) {
        console.log(
          `[daily-bonus] Начислен ежедневный бонус ${result.grantedCount} из ${result.processedUsers} активных пользователей.`
        );
      }
      const passiveResult = grantInventoryPassiveBonusToAllActiveUsers(db);
      if (passiveResult.grantedCount > 0) {
        console.log(
          `[daily-bonus] Начислен пассивный бонус инвентаря ${passiveResult.grantedCount} из ${passiveResult.processedUsers} владельцев.`
        );
      }

      const todayKey = getTodayDateKey();
      if (lastMaintenanceDateKey !== todayKey) {
        lastMaintenanceDateKey = todayKey;
        const cleanup = runDailyMaintenanceCleanup(db);
        const totalOrphans =
          cleanup.orphan_media.news_deleted +
          cleanup.orphan_media.den_deleted +
          cleanup.orphan_media.shop_deleted +
          cleanup.orphan_media.year_recap_deleted +
          cleanup.orphan_media.retro_covers_deleted;
        if (
          cleanup.expired_trade_cooldowns_deleted > 0 ||
          cleanup.old_minigame_sessions_deleted > 0 ||
          cleanup.old_minigame_checkpoints_deleted > 0 ||
          cleanup.old_minigame_security_events_deleted > 0 ||
          totalOrphans > 0
        ) {
          console.log(
            `[daily-maintenance] Очищено: cooldown=${cleanup.expired_trade_cooldowns_deleted}, sessions=${cleanup.old_minigame_sessions_deleted}, checkpoints=${cleanup.old_minigame_checkpoints_deleted}, security_events=${cleanup.old_minigame_security_events_deleted}, orphan_media=${totalOrphans}.`
          );
        }
      }
    } catch (err) {
      console.error('[daily-bonus] Ошибка ежедневного начисления:', err);
    }
  };

  runTick();
  const timer = setInterval(runTick, CHECK_INTERVAL_MS);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return () => clearInterval(timer);
}
