import { useEffect, useState } from 'react';
import { useSiteTheme } from '../../hooks/useSiteTheme';

const DESKTOP_MEDIA_QUERY = '(min-width: 768px)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export function useMascotEnabled(): {
  enabled: boolean;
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

  const enabled = isDesktop ? mascotDesktopEnabled : mascotMobileEnabled;
  return { enabled, isDesktop, prefersReducedMotion };
}
