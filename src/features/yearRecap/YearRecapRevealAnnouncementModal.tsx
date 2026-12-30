import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Gift, X } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import {
  YEAR_RECAP_VIEW_REWARD_COINS,
  type SiteNotificationsDTO,
} from '../../types';
import {
  FestiveCelebrationCanvas,
  type CelebrationCanvasHandle,
} from './FestiveCelebrationCanvas';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];
const LOCAL_SEEN_PREFIX = 'ww_year_recap_reveal_seen_v1';

export function buildYearRecapRevealSeenKey(
  userId: number,
  year: number,
  revealedAt: string
): string {
  return `${LOCAL_SEEN_PREFIX}:${userId}:${year}:${revealedAt}`;
}

function isLocallyMarkedSeen(userId: number, year: number, revealedAt: string): boolean {
  try {
    return window.localStorage.getItem(buildYearRecapRevealSeenKey(userId, year, revealedAt)) === '1';
  } catch {
    return false;
  }
}

function markLocallySeen(userId: number, year: number, revealedAt: string): void {
  try {
    window.localStorage.setItem(buildYearRecapRevealSeenKey(userId, year, revealedAt), '1');
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

function pluralizeRu(count: number, one: string, few: string, many: string): string {
  const mod100 = Math.abs(count) % 100;
  const mod10 = mod100 % 10;
  if (mod100 > 10 && mod100 < 20) return many;
  if (mod10 > 1 && mod10 < 5) return few;
  if (mod10 === 1) return one;
  return many;
}

/**
 * Full-screen ceremonial announcement displayed strictly once per user
 * whenever a Year Recap edition is opened (revealed) by an admin.
 */
export function YearRecapRevealAnnouncementModal() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const prefersReducedMotion = useReducedMotion();

  const celebrationRef = useRef<CelebrationCanvasHandle | null>(null);
  const celebratedKeyRef = useRef<string | null>(null);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  const notificationsQuery = useQuery({
    queryKey: ['site-notifications', user?.id ?? null],
    queryFn: api.getNotifications,
    enabled: Boolean(user),
    refetchInterval: 90_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });

  // Reset local dismissed key when switching accounts
  useEffect(() => {
    setDismissedKey(null);
    celebratedKeyRef.current = null;
  }, [user?.id]);

  // Refetch immediately when live SSE broadcasts a year_recap status change
  useEffect(() => {
    if (!user) return;
    const onStatusChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ is_revealed?: boolean; action?: string }>).detail;
      if (detail?.is_revealed || detail?.action === 'seen') {
        void queryClient.invalidateQueries({ queryKey: ['site-notifications'] });
      }
    };
    window.addEventListener('year-recap:status-changed', onStatusChanged);
    return () => window.removeEventListener('year-recap:status-changed', onStatusChanged);
  }, [user, queryClient]);

  const reveal = notificationsQuery.data?.year_recap_reveal_notification;
  const activeYear = reveal?.active && typeof reveal.year === 'number' ? reveal.year : null;
  const revealedAt = reveal?.revealed_at ?? null;
  const activeKey =
    user && activeYear !== null && revealedAt
      ? buildYearRecapRevealSeenKey(user.id, activeYear, revealedAt)
      : null;

  const isVisible = Boolean(
    user &&
      activeKey &&
      activeYear !== null &&
      revealedAt &&
      dismissedKey !== activeKey &&
      !isLocallyMarkedSeen(user.id, activeYear, revealedAt)
  );

  useBodyScrollLock(isVisible);

  // Trigger celebratory gold finale burst once when the announcement opens
  useEffect(() => {
    if (!isVisible || !activeKey || prefersReducedMotion) return;
    if (celebratedKeyRef.current === activeKey) return;
    celebratedKeyRef.current = activeKey;
    const timer = window.setTimeout(() => {
      celebrationRef.current?.triggerGrandFinale();
    }, 160);
    return () => window.clearTimeout(timer);
  }, [isVisible, activeKey, prefersReducedMotion]);

  const acknowledgeAndClose = useCallback(
    (shouldNavigateToRecap: boolean) => {
      if (!user || activeYear === null || !revealedAt || !activeKey) return;

      // 1. Synchronous local suppression so the overlay never re-appears or flickers
      markLocallySeen(user.id, activeYear, revealedAt);
      setDismissedKey(activeKey);

      // 2. Optimistically update cached notifications immediately
      queryClient.setQueryData<SiteNotificationsDTO>(
        ['site-notifications', user.id],
        (prev) =>
          prev
            ? {
                ...prev,
                year_recap_reveal_notification: {
                  active: false,
                  year: null,
                  revealed_at: null,
                  revealed_by_username: null,
                  participants_count: 0,
                  entries_count: 0,
                },
              }
            : prev
      );

      // 3. Persist seen state in SQLite across all devices & tabs
      void api
        .markYearRecapRevealNotificationSeen(activeYear)
        .then((updated) => {
          queryClient.setQueryData(['site-notifications', user.id], updated);
        })
        .catch(() => {
          // Local storage fallback already prevents re-showing on this browser
        });

      if (shouldNavigateToRecap) {
        navigate(`/year-recap?tab=members&year=${activeYear}`);
      }
    },
    [user, activeYear, revealedAt, activeKey, queryClient, navigate]
  );

  // Allow dismissing via Escape key
  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        acknowledgeAndClose(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVisible, acknowledgeAndClose]);

  if (typeof document === 'undefined') {
    return null;
  }

  const participantsCount = reveal?.participants_count ?? 0;
  const entriesCount = reveal?.entries_count ?? 0;
  const hasStats = participantsCount > 0 || entriesCount > 0;

  return createPortal(
    <AnimatePresence>
      {isVisible && activeYear !== null && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="year-recap-reveal-heading"
          aria-describedby="year-recap-reveal-description"
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0 }}
          transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
          className="fixed inset-0 z-[110] flex flex-col items-center justify-center bg-[#07070B]/95 backdrop-blur-2xl overflow-y-auto px-5 py-8 sm:px-8 sm:py-12"
        >
          {/* Ambient champagne-gold stage illumination */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_50%_28%,rgba(212,168,83,0.18)_0%,rgba(212,168,83,0.05)_36%,rgba(7,7,11,0)_72%)]"
          />

          {/* Full-screen festive confetti / spark canvas (respects prefers-reduced-motion) */}
          <FestiveCelebrationCanvas ref={celebrationRef} enabled={!prefersReducedMotion} />

          {/* Top-right accessible close button */}
          <button
            type="button"
            onClick={() => acknowledgeAndClose(false)}
            aria-label="Закрыть уведомление об итогах года"
            className="fixed top-4 right-4 sm:top-6 sm:right-6 z-20 inline-flex items-center justify-center w-11 h-11 rounded-lg border border-white/15 bg-[#121218]/80 text-[#D6D1C7] hover:border-[#D4A853] hover:text-[#D4A853] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Editorial full-viewport announcement stage */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 22, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.985 }}
            transition={{ duration: 0.42, ease: EASE_OUT_EXPO }}
            className="relative z-10 w-full max-w-2xl my-auto text-center"
          >
            {/* Subtle top & bottom museum-program hairline frame */}
            <div className="relative py-10 sm:py-14 px-4 sm:px-10 border-y border-[#D4A853]/28">
              {/* Quiet editorial kicker metadata (zero pills) */}
              <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs sm:text-[13px] tracking-[0.14em] text-[#D4A853] font-medium">
                <span>Aman Watch It</span>
                <span aria-hidden="true" className="text-[#D4A853]/45">
                  ·
                </span>
                <span>Итоги года</span>
                <span aria-hidden="true" className="text-[#D4A853]/45">
                  ·
                </span>
                <span className="font-mono tabular-nums">{activeYear}</span>
              </div>

              {/* Ceremonial centerpiece gift emblem */}
              <div className="mt-7 mb-6 flex justify-center">
                <div className="inline-flex items-center justify-center w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border border-[#D4A853]/40 bg-[#141319]/90 shadow-[0_0_48px_rgba(212,168,83,0.18)]">
                  <Gift className="w-8 h-8 sm:w-9 sm:h-9 text-[#E5BC6B]" strokeWidth={1.6} />
                </div>
              </div>

              {/* Dominant Editorial Display Headline */}
              <h1
                id="year-recap-reveal-heading"
                className="font-display font-semibold tracking-tight text-[#F5F3EE] leading-[1.08] [text-wrap:balance] text-[clamp(2.25rem,6vw,4.15rem)]"
              >
                Итоги {activeYear} года открыты
              </h1>

              {/* Hairline antique-gold accent rule */}
              <div aria-hidden="true" className="mx-auto my-6 w-16 h-px bg-[#D4A853]/65" />

              {/* Concise Editorial Deck */}
              <p
                id="year-recap-reveal-description"
                className="mx-auto max-w-xl text-sm sm:text-base text-[#D6D1C7] leading-relaxed"
              >
                Пришло время распаковать праздничные подарки: топы участников клуба по фильмам,
                сериалам, мультфильмам, играм и чтению теперь доступны, а общая сводка года уже
                собрана.
              </p>

              {/* Real club participation ledger (clean unboxed tabular figures) */}
              {hasStats && (
                <div className="mt-7 pt-6 border-t border-white/[0.08] flex flex-wrap items-center justify-center gap-x-8 gap-y-4">
                  {participantsCount > 0 && (
                    <div className="flex flex-col items-center">
                      <span className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#F5F3EE]">
                        {participantsCount.toLocaleString('ru-RU')}
                      </span>
                      <span className="mt-1 text-xs text-[#9A968E]">
                        {pluralizeRu(participantsCount, 'участник', 'участника', 'участников')}{' '}
                        поделились топами
                      </span>
                    </div>
                  )}

                  {participantsCount > 0 && entriesCount > 0 && (
                    <div
                      aria-hidden="true"
                      className="hidden sm:block w-px h-10 bg-white/[0.1]"
                    />
                  )}

                  {entriesCount > 0 && (
                    <div className="flex flex-col items-center">
                      <span className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#E5BC6B]">
                        {entriesCount.toLocaleString('ru-RU')}
                      </span>
                      <span className="mt-1 text-xs text-[#9A968E]">
                        {pluralizeRu(entriesCount, 'тайтл', 'тайтла', 'тайтлов')} в подарках
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Quiet reward note */}
              <p className="mt-6 text-xs sm:text-[13px] text-[#9A968E]">
                За просмотр итогов всех участников начисляется награда{' '}
                <span className="font-mono tabular-nums text-[#E5BC6B] font-medium">
                  +{YEAR_RECAP_VIEW_REWARD_COINS} Е
                </span>
                .
              </p>

              {/* Single Dominant Primary CTA + Calm Secondary Action */}
              <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => acknowledgeAndClose(true)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 min-h-[48px] px-7 py-3 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm font-semibold transition-colors shadow-[0_8px_32px_rgba(212,168,83,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5BC6B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070B] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Gift className="w-4 h-4 shrink-0" />
                  <span>Открыть итоги года</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => acknowledgeAndClose(false)}
                  className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-6 py-3 rounded-lg border border-white/15 bg-transparent hover:border-white/30 hover:bg-white/[0.04] text-[#D6D1C7] hover:text-[#F5F3EE] text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Позже</span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
