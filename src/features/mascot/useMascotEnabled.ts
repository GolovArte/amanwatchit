import { useCallback, useEffect, useState } from 'react';
import { useSiteTheme } from '../../hooks/useSiteTheme';

const DESKTOP_MEDIA_QUERY = '(min-width: 768px)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const PRESENCE_STORAGE_KEY = 'aman_mascot_presence_mode_v1';
const PRESENCE_CHANGE_EVENT = 'aman-mascot-presence-change';

export type MascotPresenceMode = 'both' | 'snezhok' | 'ugolyok' | 'hidden';

export function isMascotPresenceMode(raw: unknown): raw is MascotPresenceMode {
  return raw === 'both' || raw === 'snezhok' || raw === 'ugolyok' || raw === 'hidden';
}

export function readStoredMascotPresenceMode(): MascotPresenceMode {
  if (typeof window === 'undefined') return 'both';
  try {
    const raw = window.localStorage.getItem(PRESENCE_STORAGE_KEY);
    if (isMascotPresenceMode(raw)) return raw;
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return 'both';
}

export function writeStoredMascotPresenceMode(mode: MascotPresenceMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PRESENCE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors
  }
  try {
    window.dispatchEvent(new CustomEvent<MascotPresenceMode>(PRESENCE_CHANGE_EVENT, { detail: mode }));
  } catch {
    // Ignore dispatch errors
  }
}

export function computeMascotCharacterVisibility(
  globalEnabled: boolean,
  presenceMode: MascotPresenceMode
): {
  enabled: boolean;
  snezhokEnabled: boolean;
  ugolyokEnabled: boolean;
} {
  if (!globalEnabled || presenceMode === 'hidden') {
    return { enabled: false, snezhokEnabled: false, ugolyokEnabled: false };
  }
  return {
    enabled: true,
    snezhokEnabled: presenceMode === 'both' || presenceMode === 'snezhok',
    ugolyokEnabled: presenceMode === 'both' || presenceMode === 'ugolyok',
  };
}

export function useMascotEnabled(): {
  enabled: boolean;
  globalEnabled: boolean;
  snezhokEnabled: boolean;
  ugolyokEnabled: boolean;
  presenceMode: MascotPresenceMode;
  setPresenceMode: (mode: MascotPresenceMode) => void;
  isDesktop: boolean;
  prefersReducedMotion: boolean;
} {
  const { mascotDesktopEnabled, mascotMobileEnabled } = useSiteTheme();

  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
  });

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia(REDUCED_MOTION_QUERY).matches;
  });

  const [presenceMode, setPresenceModeState] = useState<MascotPresenceMode>(() =>
    readStoredMascotPresenceMode()
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const desktopMq = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const motionMq = window.matchMedia(REDUCED_MOTION_QUERY);

    const syncDesktop = () => setIsDesktop(desktopMq.matches);
    const syncMotion = () => setPrefersReducedMotion(motionMq.matches);

    syncDesktop();
    syncMotion();

    desktopMq.addEventListener?.('change', syncDesktop);
    motionMq.addEventListener?.('change', syncMotion);
    return () => {
      desktopMq.removeEventListener?.('change', syncDesktop);
      motionMq.removeEventListener?.('change', syncMotion);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleCustom = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (isMascotPresenceMode(detail)) {
        setPresenceModeState(detail);
      } else {
        setPresenceModeState(readStoredMascotPresenceMode());
      }
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === PRESENCE_STORAGE_KEY) {
        setPresenceModeState(readStoredMascotPresenceMode());
      }
    };
    window.addEventListener(PRESENCE_CHANGE_EVENT, handleCustom);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(PRESENCE_CHANGE_EVENT, handleCustom);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const setPresenceMode = useCallback((mode: MascotPresenceMode) => {
    setPresenceModeState(mode);
    writeStoredMascotPresenceMode(mode);
  }, []);

  const globalEnabled = isDesktop ? mascotDesktopEnabled : mascotMobileEnabled;
  const { enabled, snezhokEnabled, ugolyokEnabled } = computeMascotCharacterVisibility(
    globalEnabled,
    presenceMode
  );

  return {
    enabled,
    globalEnabled,
    snezhokEnabled,
    ugolyokEnabled,
    presenceMode,
    setPresenceMode,
    isDesktop,
    prefersReducedMotion,
  };
}
