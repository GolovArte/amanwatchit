import type { AppDatabase } from '../db/database.ts';
import { purgeExpiredSessions } from '../services/authService.ts';
import { grantDailyBonusToAllActiveUsers } from '../services/coinService.ts';
import { grantInventoryPassiveBonusToAllActiveUsers } from '../services/shopService.ts';

const CHECK_INTERVAL_MS = 15 * 60 * 1000; // Every 15 minutes (idempotent per UTC calendar day)

/**
 * Starts a lightweight background worker that idempotently grants daily coins
 * and inventory passive bonuses to all active users once per calendar day,
 * and cleans up expired sessions.
 */
export function startDailyBonusScheduler(db: AppDatabase): () => void {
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
