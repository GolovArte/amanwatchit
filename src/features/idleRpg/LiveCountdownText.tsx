import React, { memo, useEffect, useState } from 'react';

/**
 * Lightweight 1Hz local clock hook that pauses while the tab is hidden
 * and refreshes immediately on `visibilitychange`.
 */
export function useVisibleNowMs(enabled: boolean, intervalMs = 1000): number {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!enabled) return;

    const syncNow = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      setNowMs(Date.now());
    };

    syncNow();
    const id = window.setInterval(syncNow, intervalMs);
    const onVisibility = () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
        setNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, intervalMs]);

  return nowMs;
}

interface LiveCountdownTextProps {
  targetMs: number | null | undefined;
  offsetMs?: number;
  fallbackMs?: number;
  formatter: (remainingMs: number) => string;
}

/**
 * Memoized isolated countdown leaf so ticking timers never re-render parent screens.
 */
export const LiveCountdownText = memo(function LiveCountdownText({
  targetMs,
  offsetMs = 0,
  fallbackMs = 0,
  formatter,
}: LiveCountdownTextProps) {
  const hasTarget = typeof targetMs === 'number' && Number.isFinite(targetMs);
  const nowMs = useVisibleNowMs(hasTarget);
  const remainingMs = hasTarget
    ? Math.max(0, targetMs - (nowMs + offsetMs))
    : Math.max(0, fallbackMs);

  return <>{formatter(remainingMs)}</>;
});
