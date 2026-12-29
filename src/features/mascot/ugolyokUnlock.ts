import type { UserDTO } from '../../types';
import { useAuth } from '../../hooks/useAuth';

export const UGOLYOK_GIFT_RELEASE_ID = 'ugolyok_gift_v1';

const LOCAL_STORAGE_PREFIX = 'aman_ugolyok_unlocked_v1:';

function getStorageKey(userId: number): string {
  return `${LOCAL_STORAGE_PREFIX}${userId}`;
}

export function readLocalUgolyokUnlocked(userId: number | null | undefined): boolean {
  if (!userId || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(getStorageKey(userId)) === '1';
  } catch {
    return false;
  }
}

export function writeLocalUgolyokUnlocked(userId: number | null | undefined): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(userId), '1');
  } catch {
    // Ignore storage access errors in restricted browser contexts
  }
}

export function isUgolyokUnlockedForUser(user: UserDTO | null | undefined): boolean {
  if (!user) return false;
  if (user.last_seen_release_id === UGOLYOK_GIFT_RELEASE_ID) return true;
  if (
    Array.isArray(user.acknowledged_release_ids) &&
    user.acknowledged_release_ids.includes(UGOLYOK_GIFT_RELEASE_ID)
  ) {
    return true;
  }
  return readLocalUgolyokUnlocked(user.id);
}

export function shouldShowUgolyokGift(user: UserDTO | null | undefined): boolean {
  if (!user) return false;
  if (user.terms_accepted === false) return false;
  return !isUgolyokUnlockedForUser(user);
}

export function useUgolyokUnlocked(): {
  unlocked: boolean;
  isLoading: boolean;
} {
  const { user, isLoading } = useAuth();
  return {
    unlocked: isUgolyokUnlockedForUser(user),
    isLoading,
  };
}
