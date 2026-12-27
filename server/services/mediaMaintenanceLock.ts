import type { AppDatabase } from '../db/database.ts';
import { AppError } from '../core/errors.ts';

export type MediaMaintenanceTask = 'image' | 'audio';

const activeTaskByDb = new WeakMap<AppDatabase, MediaMaintenanceTask>();

export function getActiveMediaMaintenanceTask(db: AppDatabase): MediaMaintenanceTask | null {
  return activeTaskByDb.get(db) ?? null;
}

export function isMediaMaintenanceRunning(db: AppDatabase): boolean {
  return activeTaskByDb.has(db);
}

export function tryAcquireMediaMaintenanceLock(
  db: AppDatabase,
  task: MediaMaintenanceTask
): boolean {
  if (activeTaskByDb.has(db)) {
    return false;
  }
  activeTaskByDb.set(db, task);
  return true;
}

export function releaseMediaMaintenanceLock(
  db: AppDatabase,
  task: MediaMaintenanceTask
): void {
  if (activeTaskByDb.get(db) === task) {
    activeTaskByDb.delete(db);
  }
}

export function createMediaMaintenanceConflictError(
  activeTask: MediaMaintenanceTask
): AppError {
  const label = activeTask === 'image' ? 'изображений' : 'аудио';
  return new AppError(
    409,
    `Уже выполняется оптимизация ${label}. Дождитесь её завершения.`
  );
}
