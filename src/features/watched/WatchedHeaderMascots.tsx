import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { WatchStatus } from '../../types';
import {
  MASCOT_FRAME_MS,
  quantizeMsTo24Fps,
  type MascotSpritePose,
} from '../mascot/mascotTypes';
import type { MascotAnimFrame } from '../mascot/mascotAnimator';
import {
  SnezhokMascotCanvas,
  preloadMascotSprites,
  preloadMascotSpritesFor,
} from '../mascot/SnezhokMascotCanvas';
import { useMascotEnabled } from '../mascot/useMascotEnabled';
import { useUgolyokUnlocked } from '../mascot/ugolyokUnlock';
import { UGOLYOK_V2_MASCOT_SPRITE_URLS } from '../dev/ugolyokAssets';
import { UgolyokCryingOverlay } from '../mascot/UgolyokCryingOverlay';
import { useNyQuest } from '../nyQuest/NyQuestProvider';
import {
  classifyWatchedRating,
  getWatchedCompletionBadgeText,
  isBacklogOverloaded,
  pickWatchedBacklogRoast,
  pickWatchedClickLine,
  pickWatchedCollectionGuardLine,
  pickWatchedCompletionLines,
  pickWatchedDomainLines,
  pickWatchedRatingReaction,
  pickWatchedStatusChangeLines,
  type WatchedMascotDomain,
  type WatchedMascotEvent,
} from './watchedMascotLogic';

export interface WatchedHeaderMascotsProps {
  domain: WatchedMascotDomain;
  activeStatus: WatchStatus;
  planCount: number;
  event: WatchedMascotEvent | null;
}

type SnezhokMood = 'idle' | 'cheer' | 'sign' | 'shock' | 'click';
type UgolyokMood = 'idle' | 'note' | 'smirk' | 'roast' | 'click';

interface SparkDot {
  id: number;
  x: number;
  y: number;
  dx: number;
  size: number;
  color: 'gold' | 'rose';
}

const DEFAULT_SNEZHOK_FRAME: MascotAnimFrame = {
  pose: 'sit_a',
  frameIndex: 0,
  sitLegSwingDeg: 0,
  sitUpperTiltDeg: 0,
  seatAnchorRatio: 0.64,
  bodyOffsetX: 0,
  bodyOffsetY: 0,
  bodyRotateDeg: 0,
  bodyScaleX: 1,
  bodyScaleY: 1,
};

const DEFAULT_UGOLYOK_FRAME: MascotAnimFrame = {
  pose: 'lean_a',
  frameIndex: 0,
  sitLegSwingDeg: 0,
  sitUpperTiltDeg: 0,
  seatAnchorRatio: 0.96,
  bodyOffsetX: 0,
  bodyOffsetY: 0,
  bodyRotateDeg: 0,
  bodyScaleX: 1,
  bodyScaleY: 1,
};

/** Small crisp domain prop silhouette placed beside Snezhok (popcorn / gamepad / book / screen). */
function DomainPropIcon({ domain }: { domain: WatchedMascotDomain }) {
  if (domain === 'game') {
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="w-4 h-4 text-[#D4A853] drop-shadow-[0_2px_6px_rgba(212,168,83,0.45)]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 11h4M8 9v4M15 10h.01M17 12h.01" />
        <path d="M7.5 6h9a4.5 4.5 0 0 1 4.4 5.4l-.8 3.6a3 3 0 0 1-5.1 1.4L13.5 15h-3L9 16.4A3 3 0 0 1 3.9 15l-.8-3.6A4.5 4.5 0 0 1 7.5 6Z" />
      </svg>
    );
  }
  if (domain === 'reading') {
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="w-4 h-4 text-[#7DD3FC] drop-shadow-[0_2px_6px_rgba(125,211,252,0.4)]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v16H4.5A2.5 2.5 0 0 0 2 21.5Z" />
        <path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H12v16h7.5a2.5 2.5 0 0 1 2.5 2.5Z" />
      </svg>
    );
  }
  if (domain === 'also') {
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="w-4 h-4 text-[#D4A853] drop-shadow-[0_2px_6px_rgba(212,168,83,0.45)]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="3" y="6" width="18" height="12" rx="2" />
        <path d="m10 10 5 2-5 2v-4Z" fill="currentColor" />
      </svg>
    );
  }
  // Video domain: cozy striped popcorn bucket
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="w-4 h-4 text-[#E5BC6B] drop-shadow-[0_2px_6px_rgba(212,168,83,0.45)]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6.5 10 8 20h8l1.5-10Z" />
      <path d="M10.5 10 11 20M13.5 10 13 20" />
      <path d="M6.5 10a2.5 2.5 0 0 1 1-4.7 2.8 2.8 0 0 1 4.5-1.3 2.8 2.8 0 0 1 4.5 1.3 2.5 2.5 0 0 1 1 4.7" />
    </svg>
  );
}

/**
 * Interactive Snezhok & Ugolyok duo perched cleanly in the `/watched` header.
 * Reacts to active media domain (video/game/reading/also), status changes,
 * >30 backlog roasts, star ratings (9-10★ vs 1-3★), title/episode/chapter completion,
 * and direct playful clicks.
 */
export const WatchedHeaderMascots: React.FC<WatchedHeaderMascotsProps> = ({
  domain,
  activeStatus,
  planCount,
  event,
}) => {
  const {
    enabled: anyMascotEnabled,
    snezhokEnabled,
    ugolyokEnabled,
    prefersReducedMotion,
    isDesktop,
  } = useMascotEnabled();
  const { unlocked: ugolyokUnlocked } = useUgolyokUnlocked();
  const { snezhokMissing, ugolyokCrying, collectedCount, requiredClues } = useNyQuest();

  const showSnezhok = snezhokEnabled && !snezhokMissing;
  const showUgolyok =
    (ugolyokUnlocked || ugolyokCrying) &&
    (ugolyokCrying ? anyMascotEnabled : ugolyokEnabled);

  const sizePx = isDesktop ? 82 : 68;

  const sFrameRef = useRef<MascotAnimFrame>({ ...DEFAULT_SNEZHOK_FRAME });
  const uFrameRef = useRef<MascotAnimFrame>({ ...DEFAULT_UGOLYOK_FRAME });
  const sMoodRef = useRef<{ mood: SnezhokMood; startMs: number; durationMs: number }>({
    mood: 'idle',
    startMs: 0,
    durationMs: 0,
  });
  const uMoodRef = useRef<{ mood: UgolyokMood; startMs: number; durationMs: number }>({
    mood: 'idle',
    startMs: 0,
    durationMs: 0,
  });

  const [staticKey, setStaticKey] = useState(0);
  const [activeBubble, setActiveBubble] = useState<{
    who: 'snezhok' | 'ugolyok';
    text: string;
    tone: 'gold' | 'rose' | 'sky';
  } | null>(null);
  const [completionSign, setCompletionSign] = useState<string | null>(null);
  const [sparks, setSparks] = useState<SparkDot[]>([]);

  const bubbleTimerRef = useRef<number | null>(null);
  const signTimerRef = useRef<number | null>(null);
  const sparkTimerRef = useRef<number | null>(null);
  const lastEventSeqRef = useRef<number>(0);
  const lastBacklogKeyRef = useRef<string>('');

  const showBubble = useCallback(
    (
      who: 'snezhok' | 'ugolyok',
      text: string,
      tone: 'gold' | 'rose' | 'sky' = who === 'ugolyok' ? 'rose' : 'gold',
      durationMs = 4600
    ) => {
      if (who === 'snezhok' && !showSnezhok) return;
      if (who === 'ugolyok' && (!showUgolyok || ugolyokCrying)) return;
      setActiveBubble({ who, text, tone });
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      bubbleTimerRef.current = window.setTimeout(() => {
        setActiveBubble(null);
      }, durationMs);
    },
    [showSnezhok, showUgolyok, ugolyokCrying]
  );

  const burstSparks = useCallback(
    (color: 'gold' | 'rose' = 'gold') => {
      if (prefersReducedMotion) return;
      const now = Date.now();
      setSparks([
        { id: now + 1, x: 24, y: 18, dx: -16, size: 6, color },
        { id: now + 2, x: 46, y: 10, dx: 4, size: 7, color },
        { id: now + 3, x: 64, y: 20, dx: 18, size: 6, color },
        { id: now + 4, x: 36, y: 28, dx: -10, size: 5, color },
        { id: now + 5, x: 54, y: 24, dx: 12, size: 5, color },
      ]);
      if (sparkTimerRef.current) window.clearTimeout(sparkTimerRef.current);
      sparkTimerRef.current = window.setTimeout(() => setSparks([]), 850);
    },
    [prefersReducedMotion]
  );

  const triggerCompletionSign = useCallback((badgeText: string) => {
    setCompletionSign(badgeText);
    if (signTimerRef.current) window.clearTimeout(signTimerRef.current);
    signTimerRef.current = window.setTimeout(() => setCompletionSign(null), 4400);
  }, []);

  useEffect(() => {
    if (showSnezhok) preloadMascotSprites();
    if (showUgolyok) preloadMascotSpritesFor('ugolyok_v2', UGOLYOK_V2_MASCOT_SPRITE_URLS);
  }, [showSnezhok, showUgolyok]);

  useEffect(() => {
    return () => {
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      if (signTimerRef.current) window.clearTimeout(signTimerRef.current);
      if (sparkTimerRef.current) window.clearTimeout(sparkTimerRef.current);
    };
  }, []);

  // Automatically trigger Ugolyok's backlog roast when viewing "Запланировано" with > 30 titles
  useEffect(() => {
    if (!showUgolyok || ugolyokCrying) return;
    if (domain === 'also' || activeStatus !== 'plan_to_watch' || !isBacklogOverloaded(planCount)) {
      return;
    }
    const key = `${domain}:${planCount}`;
    if (lastBacklogKeyRef.current === key) return;
    lastBacklogKeyRef.current = key;
    uMoodRef.current = { mood: 'roast', startMs: performance.now(), durationMs: 3600 };
    showBubble('ugolyok', pickWatchedBacklogRoast(planCount, domain), 'rose', 5200);
    setStaticKey((k) => k + 1);
  }, [activeStatus, domain, planCount, showBubble, showUgolyok, ugolyokCrying]);

  // React to Watched page events
  useEffect(() => {
    if (!event || event.seq === lastEventSeqRef.current) return;
    lastEventSeqRef.current = event.seq;
    const now = performance.now();

    if (event.type === 'domain_changed') {
      const lines = pickWatchedDomainLines(event.domain);
      sMoodRef.current = { mood: 'click', startMs: now, durationMs: 1100 };
      uMoodRef.current = { mood: 'note', startMs: now, durationMs: 1400 };
      if (showSnezhok) {
        showBubble('snezhok', lines.snezhok, event.domain === 'reading' ? 'sky' : 'gold', 3800);
      } else if (showUgolyok && !ugolyokCrying) {
        showBubble('ugolyok', lines.ugolyok, 'rose', 3800);
      }
      setStaticKey((k) => k + 1);
      return;
    }

    if (event.type === 'status_changed') {
      const res = pickWatchedStatusChangeLines(event.status, event.domain, event.planCount);
      if (res.isBacklogRoast && showUgolyok && !ugolyokCrying) {
        lastBacklogKeyRef.current = `${event.domain}:${event.planCount}`;
        uMoodRef.current = { mood: 'roast', startMs: now, durationMs: 3600 };
        sMoodRef.current = { mood: 'shock', startMs: now, durationMs: 2200 };
        showBubble('ugolyok', res.ugolyok, 'rose', 5200);
      } else if (showSnezhok) {
        sMoodRef.current = { mood: 'click', startMs: now, durationMs: 1000 };
        showBubble('snezhok', res.snezhok, 'gold', 3800);
      } else if (showUgolyok && !ugolyokCrying) {
        uMoodRef.current = { mood: 'note', startMs: now, durationMs: 1400 };
        showBubble('ugolyok', res.ugolyok, 'rose', 3800);
      }
      setStaticKey((k) => k + 1);
      return;
    }

    if (event.type === 'rating_selected') {
      const reaction = pickWatchedRatingReaction(event.rating, event.domain, event.titleName);
      if (reaction.tier === 'high') {
        sMoodRef.current = { mood: 'cheer', startMs: now, durationMs: 2600 };
        uMoodRef.current = { mood: 'note', startMs: now, durationMs: 2600 };
        burstSparks('gold');
        if (showSnezhok) {
          showBubble('snezhok', reaction.snezhok, 'gold', 4200);
        } else {
          showBubble('ugolyok', reaction.ugolyok, 'gold', 4200);
        }
      } else if (reaction.tier === 'low') {
        sMoodRef.current = { mood: 'shock', startMs: now, durationMs: 2800 };
        uMoodRef.current = { mood: 'smirk', startMs: now, durationMs: 3200 };
        burstSparks('rose');
        if (showUgolyok && !ugolyokCrying) {
          showBubble('ugolyok', reaction.ugolyok, 'rose', 4800);
        } else {
          showBubble('snezhok', reaction.snezhok, 'sky', 4400);
        }
      } else {
        sMoodRef.current = { mood: 'click', startMs: now, durationMs: 1200 };
        if (showSnezhok) {
          showBubble('snezhok', reaction.snezhok, 'gold', 3400);
        } else {
          showBubble('ugolyok', reaction.ugolyok, 'rose', 3400);
        }
      }
      setStaticKey((k) => k + 1);
      return;
    }

    if (event.type === 'entry_completed') {
      const lines = pickWatchedCompletionLines(
        event.titleName,
        event.domain,
        event.rating,
        event.rewardCoins
      );
      sMoodRef.current = { mood: 'sign', startMs: now, durationMs: 4200 };
      const tier = classifyWatchedRating(event.rating);
      uMoodRef.current = {
        mood: tier === 'low' ? 'smirk' : 'note',
        startMs: now,
        durationMs: 3200,
      };
      burstSparks(tier === 'low' ? 'rose' : 'gold');
      if (showSnezhok) {
        triggerCompletionSign(lines.badgeText);
        showBubble('snezhok', lines.snezhok, 'gold', 5000);
      } else {
        showBubble('ugolyok', lines.ugolyok, 'rose', 4800);
      }
      setStaticKey((k) => k + 1);
      return;
    }

    if (event.type === 'progress_finale') {
      const badgeText = getWatchedCompletionBadgeText(event.domain);
      sMoodRef.current = { mood: 'sign', startMs: now, durationMs: 4200 };
      uMoodRef.current = { mood: 'note', startMs: now, durationMs: 2800 };
      burstSparks('gold');
      if (showSnezhok) {
        triggerCompletionSign(badgeText);
        showBubble(
          'snezhok',
          `${event.label} — финал! Пора переносить «${event.titleName}» в «${badgeText.replace('!', '')}»!`,
          'gold',
          5200
        );
      } else {
        showBubble(
          'ugolyok',
          `${event.label} отмечено. Достойно довели «${event.titleName}» до финала.`,
          'rose',
          4800
        );
      }
      setStaticKey((k) => k + 1);
      return;
    }

    if (event.type === 'review_saved') {
      const tier = classifyWatchedRating(event.rating);
      if (event.rewardCoins && event.rewardCoins > 0) {
        sMoodRef.current = { mood: 'cheer', startMs: now, durationMs: 3000 };
        burstSparks('gold');
        showBubble(
          showSnezhok ? 'snezhok' : 'ugolyok',
          `Отзыв сохранён! +${event.rewardCoins} монет уже в твоём кошельке!`,
          'gold',
          4800
        );
      } else if (tier === 'low' && showUgolyok && !ugolyokCrying) {
        uMoodRef.current = { mood: 'smirk', startMs: now, durationMs: 2800 };
        showBubble('ugolyok', 'Сочный разгромный отзыв. Критик доволен.', 'rose', 4200);
      } else {
        sMoodRef.current = { mood: 'cheer', startMs: now, durationMs: 2200 };
        showBubble(
          showSnezhok ? 'snezhok' : 'ugolyok',
          'Отзыв сохранён! Клубу точно будет интересно почитать!',
          'gold',
          4000
        );
      }
      setStaticKey((k) => k + 1);
      return;
    }

    if (event.type === 'review_threshold_reached') {
      sMoodRef.current = { mood: 'cheer', startMs: now, durationMs: 2600 };
      burstSparks('gold');
      showBubble(
        showSnezhok ? 'snezhok' : 'ugolyok',
        event.rewardSummary
          ? `Ура! Порог символов пробит — ${event.rewardSummary}!`
          : 'Ура! Порог символов пробит — отзыв принесёт монетки!',
        'gold',
        4400
      );
      setStaticKey((k) => k + 1);
      return;
    }

    if (event.type === 'collection_expanded') {
      sMoodRef.current = { mood: 'click', startMs: now, durationMs: 1400 };
      uMoodRef.current = { mood: 'note', startMs: now, durationMs: 1600 };
      if (showSnezhok) {
        showBubble(
          'snezhok',
          pickWatchedCollectionGuardLine('snezhok', event.collectionName, event.count, event.domain),
          'gold',
          4000
        );
      } else if (showUgolyok && !ugolyokCrying) {
        showBubble(
          'ugolyok',
          pickWatchedCollectionGuardLine('ugolyok', event.collectionName, event.count, event.domain),
          'rose',
          4000
        );
      }
      setStaticKey((k) => k + 1);
    }
  }, [burstSparks, event, showBubble, showSnezhok, showUgolyok, triggerCompletionSign, ugolyokCrying]);

  // Quantized 24 FPS animation loop
  useEffect(() => {
    if (!showSnezhok && !showUgolyok) return;

    if (prefersReducedMotion) {
      sFrameRef.current = {
        ...DEFAULT_SNEZHOK_FRAME,
        pose: sMoodRef.current.mood === 'sign' ? 'sign_a' : sMoodRef.current.mood === 'shock' ? 'gaze_shock' : 'sit_b',
        seatAnchorRatio: sMoodRef.current.mood === 'sign' || sMoodRef.current.mood === 'shock' ? 0.96 : 0.64,
      };
      uFrameRef.current = {
        ...DEFAULT_UGOLYOK_FRAME,
        pose: ugolyokCrying ? 'crouch' : uMoodRef.current.mood === 'smirk' ? 'press_fist_bonk' : 'lean_b',
      };
      setStaticKey((k) => k + 1);
      return;
    }

    let rafId = 0;
    let lastDrawMs = 0;

    const tick = (nowMs: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (nowMs - lastDrawMs < MASCOT_FRAME_MS * 0.92) return;
      lastDrawMs = nowMs;

      const qMs = quantizeMsTo24Fps(nowMs);
      const frameIndex = Math.floor(qMs / MASCOT_FRAME_MS);
      const t = qMs / 1000;

      // --- Snezhok frame ---
      if (showSnezhok) {
        const st = sMoodRef.current;
        if (st.mood !== 'idle' && nowMs - st.startMs > st.durationMs) {
          st.mood = 'idle';
        }
        const elapsed = (nowMs - st.startMs) / 1000;
        let pose: MascotSpritePose = Math.floor(t * 1.1) % 2 === 0 ? 'sit_a' : 'sit_b';
        let seatAnchorRatio = 0.64;
        let sitLegSwingDeg = Math.sin(t * 2.1) * 7;
        let sitUpperTiltDeg = Math.sin(t * 1.05) * 1.8;
        let bodyOffsetY = 0;
        let bodyRotateDeg = 0;
        let bodyScaleX = 1;
        let bodyScaleY = 1;

        if (st.mood === 'idle') {
          if (domain === 'game') {
            pose = Math.floor(t * 1.8) % 2 === 0 ? 'sit_a' : 'sit_b';
            sitLegSwingDeg = Math.sin(t * 3.1) * 9.5;
            sitUpperTiltDeg = Math.sin(t * 2.2) * 2.6;
          } else if (domain === 'reading') {
            pose = Math.floor(t * 0.9) % 2 === 0 ? 'lean_a' : 'sit_b';
            seatAnchorRatio = pose === 'sit_b' ? 0.64 : 0.96;
            sitLegSwingDeg = pose === 'sit_b' ? Math.sin(t * 1.5) * 4.5 : 0;
          }
        } else if (st.mood === 'cheer') {
          seatAnchorRatio = 0.96;
          sitLegSwingDeg = 0;
          const p = Math.min(1, elapsed / 0.55);
          pose = p < 0.55 ? 'jump_air' : Math.floor(t * 5) % 2 === 0 ? 'sign_a' : 'sign_b';
          bodyOffsetY = -Math.abs(Math.sin(elapsed * 5.2)) * 12;
          bodyRotateDeg = Math.sin(elapsed * 7) * 4.5;
        } else if (st.mood === 'sign') {
          seatAnchorRatio = 0.96;
          sitLegSwingDeg = 0;
          pose = Math.floor(t * 4.5) % 2 === 0 ? 'sign_a' : 'sign_b';
          bodyOffsetY = -Math.abs(Math.sin(elapsed * 4.2)) * 6;
          bodyRotateDeg = Math.sin(elapsed * 4.2) * 3.2;
        } else if (st.mood === 'shock') {
          seatAnchorRatio = 0.96;
          sitLegSwingDeg = 0;
          pose = elapsed < 1.2 ? 'gaze_shock' : 'stumble';
          bodyOffsetY = elapsed < 0.35 ? -Math.sin((elapsed / 0.35) * Math.PI) * 8 : 0;
          bodyRotateDeg = Math.sin(elapsed * 14) * 3.5;
        } else if (st.mood === 'click') {
          const p = Math.min(1, elapsed / 0.48);
          pose = p < 0.5 ? 'jump_air' : 'sit_b';
          seatAnchorRatio = p < 0.5 ? 0.96 : 0.64;
          bodyOffsetY = -Math.sin(p * Math.PI) * 11;
          bodyScaleX = 1 + Math.sin(p * Math.PI) * 0.05;
          bodyScaleY = 1 - Math.sin(p * Math.PI) * 0.04;
        }

        sFrameRef.current = {
          pose,
          frameIndex,
          sitLegSwingDeg,
          sitUpperTiltDeg,
          seatAnchorRatio,
          bodyOffsetX: 0,
          bodyOffsetY,
          bodyRotateDeg,
          bodyScaleX,
          bodyScaleY,
        };
      }

      // --- Ugolyok frame ---
      if (showUgolyok) {
        const ut = uMoodRef.current;
        if (ut.mood !== 'idle' && nowMs - ut.startMs > ut.durationMs) {
          ut.mood = 'idle';
        }
        const elapsed = (nowMs - ut.startMs) / 1000;
        let pose: MascotSpritePose = Math.floor(t * 0.85) % 2 === 0 ? 'lean_a' : 'lean_b';
        let seatAnchorRatio = 0.96;
        let sitLegSwingDeg = 0;
        let sitUpperTiltDeg = 0;
        let bodyOffsetY = Math.sin(t * 1.4) * 1.2;
        let bodyRotateDeg = Math.sin(t * 0.9) * 1.4;
        let bodyScaleX = 1;
        let bodyScaleY = 1;

        if (ugolyokCrying) {
          pose = Math.floor(t * 2) % 2 === 0 ? 'crouch' : 'stumble';
          bodyOffsetY = Math.abs(Math.sin(t * 4.2)) * 2.2;
          bodyRotateDeg = Math.sin(t * 3.1) * 2.8;
        } else if (ut.mood === 'idle' && domain === 'reading') {
          pose = Math.floor(t * 1.0) % 2 === 0 ? 'sit_a' : 'sit_b';
          seatAnchorRatio = 0.64;
          sitLegSwingDeg = Math.sin(t * 1.8 + 0.7) * 5.5;
          sitUpperTiltDeg = Math.sin(t * 1.1) * 1.5;
          bodyOffsetY = 0;
          bodyRotateDeg = 0;
        } else if (ut.mood === 'smirk') {
          pose = elapsed < 0.7 ? 'press_fist_bonk' : 'lean_b';
          bodyOffsetY = -Math.abs(Math.sin(elapsed * 4.5)) * 4;
          bodyRotateDeg = Math.sin(elapsed * 5.5) * 3.2;
        } else if (ut.mood === 'roast') {
          pose = Math.floor(t * 3.2) % 2 === 0 ? 'press_one_hand' : 'lean_a';
          bodyRotateDeg = Math.sin(elapsed * 4.5) * 3;
        } else if (ut.mood === 'note') {
          pose = elapsed < 0.8 ? 'press_one_hand' : 'lean_b';
          bodyOffsetY = Math.sin(elapsed * 3) * 1.5;
        } else if (ut.mood === 'click') {
          const p = Math.min(1, elapsed / 0.45);
          pose = p < 0.5 ? 'press_fist_bonk' : 'lean_b';
          bodyOffsetY = -Math.sin(p * Math.PI) * 7;
          bodyScaleX = 1 + Math.sin(p * Math.PI) * 0.04;
          bodyScaleY = 1 - Math.sin(p * Math.PI) * 0.04;
        }

        uFrameRef.current = {
          pose,
          frameIndex,
          sitLegSwingDeg,
          sitUpperTiltDeg,
          seatAnchorRatio,
          bodyOffsetX: 0,
          bodyOffsetY,
          bodyRotateDeg,
          bodyScaleX,
          bodyScaleY,
        };
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [domain, prefersReducedMotion, showSnezhok, showUgolyok, ugolyokCrying]);

  const handleSnezhokClick = () => {
    sMoodRef.current = { mood: 'click', startMs: performance.now(), durationMs: 900 };
    burstSparks('gold');
    showBubble(
      'snezhok',
      pickWatchedClickLine('snezhok', domain, activeStatus, planCount),
      domain === 'reading' ? 'sky' : 'gold',
      4200
    );
    setStaticKey((k) => k + 1);
  };

  const handleUgolyokClick = () => {
    if (ugolyokCrying) return;
    uMoodRef.current = { mood: 'click', startMs: performance.now(), durationMs: 900 };
    burstSparks('rose');
    showBubble(
      'ugolyok',
      pickWatchedClickLine('ugolyok', domain, activeStatus, planCount),
      'rose',
      4400
    );
    setStaticKey((k) => k + 1);
  };

  if (!showSnezhok && !showUgolyok) return null;

  return (
    <div
      className="relative flex items-end justify-end gap-3 overflow-visible select-none min-h-[72px] sm:min-h-[84px]"
      aria-label="Маскоты раздела Просмотр"
    >
      {/* Shared speech bubble anchored cleanly above the duo so it never clips or overlaps buttons */}
      {activeBubble && !ugolyokCrying && (
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none absolute -top-11 right-0 z-30 w-max max-w-[248px] sm:max-w-[276px] rounded-xl px-3 py-1.5 text-[11px] leading-snug shadow-[0_10px_28px_rgba(0,0,0,0.7)] backdrop-blur-md transition-opacity duration-200 ${
            activeBubble.tone === 'rose'
              ? 'border border-[#FB7185]/45 bg-[#191016]/94 text-[#FFE4E6]'
              : activeBubble.tone === 'sky'
                ? 'border border-[#7DD3FC]/45 bg-[#0F1724]/94 text-[#E0F2FE]'
                : 'border border-[#D4A853]/50 bg-[#141419]/94 text-[#F5F3EE]'
          }`}
        >
          <span className="font-semibold text-[10px] tracking-wide opacity-80 mr-1.5">
            {activeBubble.who === 'ugolyok' ? 'Уголёк:' : 'Снежок:'}
          </span>
          <span>{activeBubble.text}</span>
        </div>
      )}

      {/* Celebratory spark burst */}
      {sparks.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-20 overflow-visible" aria-hidden="true">
          {sparks.map((dot) => (
            <span
              key={dot.id}
              className="mascot-vfx-spark absolute rounded-full"
              style={{
                left: `${dot.x}%`,
                top: `${dot.y}%`,
                width: `${dot.size}px`,
                height: `${dot.size}px`,
                backgroundColor: dot.color === 'rose' ? '#FB7185' : '#E5BC6B',
                boxShadow:
                  dot.color === 'rose'
                    ? '0 0 8px rgba(251,113,133,0.9)'
                    : '0 0 8px rgba(229,188,107,0.95)',
                ['--dx' as string]: `${dot.dx}px`,
              }}
            />
          ))}
        </div>
      )}

      {/* Snezhok perch */}
      {showSnezhok && (
        <div className="relative flex flex-col items-center overflow-visible">
          {completionSign && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap rounded-md border border-[#D4A853]/70 bg-[#141419]/95 px-2 py-0.5 text-[10px] font-semibold text-[#E5BC6B] shadow-[0_6px_16px_rgba(0,0,0,0.6)]"
            >
              {completionSign}
            </div>
          )}

          <button
            type="button"
            onClick={handleSnezhokClick}
            aria-label="Поздороваться со Снежком"
            className="group relative flex items-end justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 rounded-lg transition-transform duration-150 hover:-translate-y-0.5"
            style={{ width: sizePx, height: sizePx }}
          >
            {/* Subtle domain micro-prop resting at Snezhok's side */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -left-2 bottom-1.5 z-10 flex items-center justify-center rounded-md bg-[#141419]/85 border border-white/10 p-1 shadow-md transition-transform duration-200 group-hover:scale-110"
            >
              <DomainPropIcon domain={domain} />
            </span>
            <SnezhokMascotCanvas
              frameRef={sFrameRef}
              facingLeft={false}
              sizePx={sizePx}
              staticPoseKey={staticKey}
            />
          </button>
        </div>
      )}

      {/* Ugolyok perch (with subtle stacked-books ledge in Reading domain, or NY crying overlay) */}
      {showUgolyok && (
        <div className="relative flex flex-col items-center overflow-visible">
          <button
            type="button"
            onClick={handleUgolyokClick}
            aria-label="Поговорить с Угольком"
            className="group relative flex items-end justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FB7185]/70 rounded-lg transition-transform duration-150 hover:-translate-y-0.5"
            style={{ width: sizePx, height: sizePx }}
          >
            <SnezhokMascotCanvas
              frameRef={uFrameRef}
              facingLeft={true}
              sizePx={sizePx}
              staticPoseKey={staticKey}
              cacheKey="ugolyok_v2"
              spriteUrls={UGOLYOK_V2_MASCOT_SPRITE_URLS}
            />
            {ugolyokCrying && (
              <UgolyokCryingOverlay
                variant="watched"
                collectedCount={collectedCount}
                requiredClues={requiredClues}
                bubbleAlign="right"
              />
            )}
          </button>

          {/* Miniature stacked-book spines under Ugolyok in the Reading domain */}
          {domain === 'reading' && !ugolyokCrying && (
            <div
              aria-hidden="true"
              className="pointer-events-none -mt-1.5 flex flex-col items-center gap-[1px]"
            >
              <span className="block w-11 h-[3px] rounded-xs bg-[#D4A853]/65" />
              <span className="block w-13 h-[3px] rounded-xs bg-[#FB7185]/55" />
              <span className="block w-12 h-[3px] rounded-xs bg-[#7DD3FC]/45" />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
