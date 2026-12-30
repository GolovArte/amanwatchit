import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Coins } from 'lucide-react';
import type { WatchedReviewRewardProgressDTO } from '../../types';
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
import { useNyQuest } from '../nyQuest/NyQuestProvider';
import {
  classifyWatchedRating,
  computeReviewRewardProgress,
  pickWatchedReviewMotivatorLine,
  type ReviewMotivatorState,
  type WatchedMascotCharacter,
  type WatchedMascotDomain,
} from './watchedMascotLogic';

export interface WatchedReviewMotivatorMascotProps {
  text: string;
  rating: number | null;
  domain: WatchedMascotDomain;
  progress: WatchedReviewRewardProgressDTO | null | undefined;
  titleId?: number | null;
  onThresholdReached?: () => void;
}

interface BurstParticle {
  id: number;
  x: number;
  y: number;
  dx: number;
  kind: 'spark' | 'coin';
}

const BASE_FRAME: MascotAnimFrame = {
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

/**
 * Inline mascot companion perched directly on the review textarea block.
 * Tracks live character progress toward the review-length coin reward threshold,
 * bursts golden sparks & coins on crossing it, and reacts immediately to high (9-10)
 * or brutal (1-3) star ratings.
 */
export const WatchedReviewMotivatorMascot: React.FC<WatchedReviewMotivatorMascotProps> = ({
  text,
  rating,
  domain,
  progress,
  titleId = null,
  onThresholdReached,
}) => {
  const { snezhokEnabled, ugolyokEnabled, prefersReducedMotion } = useMascotEnabled();
  const { unlocked: ugolyokUnlocked } = useUgolyokUnlocked();
  const { snezhokMissing, ugolyokCrying } = useNyQuest();

  const canShowSnezhok = snezhokEnabled && !snezhokMissing;
  const canShowUgolyok = ugolyokUnlocked && ugolyokEnabled && !ugolyokCrying;

  const rewardSnap = useMemo(
    () => computeReviewRewardProgress(text, progress, titleId),
    [progress, text, titleId]
  );
  const ratingTier = classifyWatchedRating(rating);

  // Switch active companion to Ugolyok when the user picks a brutal 1..3 rating (or if Snezhok is unavailable)
  const activeWho: WatchedMascotCharacter | null = useMemo(() => {
    if (ratingTier === 'low' && canShowUgolyok) return 'ugolyok';
    if (canShowSnezhok) return 'snezhok';
    if (canShowUgolyok) return 'ugolyok';
    return null;
  }, [canShowSnezhok, canShowUgolyok, ratingTier]);

  const [celebrating, setCelebrating] = useState(false);
  const [burstParticles, setBurstParticles] = useState<BurstParticle[]>([]);
  const [staticKey, setStaticKey] = useState(0);

  const prevQualifiesRef = useRef<boolean>(rewardSnap.qualifies);
  const celebrateTimerRef = useRef<number | null>(null);
  const frameRef = useRef<MascotAnimFrame>({ ...BASE_FRAME });
  const moodStartRef = useRef<number>(0);

  useEffect(() => {
    if (canShowSnezhok) preloadMascotSprites();
    if (canShowUgolyok) preloadMascotSpritesFor('ugolyok_v2', UGOLYOK_V2_MASCOT_SPRITE_URLS);
  }, [canShowSnezhok, canShowUgolyok]);

  useEffect(() => {
    return () => {
      if (celebrateTimerRef.current) window.clearTimeout(celebrateTimerRef.current);
    };
  }, []);

  // Detect exact crossing into the coin reward threshold
  useEffect(() => {
    const prev = prevQualifiesRef.current;
    prevQualifiesRef.current = rewardSnap.qualifies;
    if (!prev && rewardSnap.qualifies && rewardSnap.active && !rewardSnap.alreadyRewarded) {
      moodStartRef.current = performance.now();
      setCelebrating(true);
      onThresholdReached?.();

      if (!prefersReducedMotion) {
        const now = Date.now();
        setBurstParticles([
          { id: now + 1, x: 18, y: 26, dx: -16, kind: 'spark' },
          { id: now + 2, x: 38, y: 12, dx: 4, kind: 'coin' },
          { id: now + 3, x: 64, y: 18, dx: 18, kind: 'spark' },
          { id: now + 4, x: 52, y: 8, dx: -8, kind: 'coin' },
          { id: now + 5, x: 76, y: 26, dx: 14, kind: 'spark' },
        ]);
      }

      if (celebrateTimerRef.current) window.clearTimeout(celebrateTimerRef.current);
      celebrateTimerRef.current = window.setTimeout(() => {
        setCelebrating(false);
        setBurstParticles([]);
      }, 2600);
      setStaticKey((k) => k + 1);
    }
  }, [
    onThresholdReached,
    prefersReducedMotion,
    rewardSnap.active,
    rewardSnap.alreadyRewarded,
    rewardSnap.qualifies,
  ]);

  const motivatorState: ReviewMotivatorState = useMemo(() => {
    if (celebrating || (rewardSnap.active && rewardSnap.qualifies)) {
      return 'celebrate';
    }
    if (ratingTier === 'low' && rewardSnap.trimmedLen === 0) {
      return 'low_rating';
    }
    if (ratingTier === 'high' && rewardSnap.trimmedLen === 0) {
      return 'high_rating';
    }
    if (rewardSnap.active && rewardSnap.alreadyRewarded) {
      return 'already_rewarded';
    }
    if (rewardSnap.active && rewardSnap.trimmedLen > 0) {
      if (rewardSnap.pct >= 72 || rewardSnap.remaining <= 15) {
        return 'almost';
      }
      return 'typing';
    }
    if (ratingTier === 'low') return 'low_rating';
    if (ratingTier === 'high') return 'high_rating';
    return 'idle';
  }, [
    celebrating,
    ratingTier,
    rewardSnap.active,
    rewardSnap.alreadyRewarded,
    rewardSnap.pct,
    rewardSnap.qualifies,
    rewardSnap.remaining,
    rewardSnap.trimmedLen,
  ]);

  const message = useMemo(() => {
    if (!activeWho) return '';
    return pickWatchedReviewMotivatorLine(
      activeWho,
      motivatorState,
      rewardSnap.remaining,
      domain,
      0.2
    );
  }, [activeWho, domain, motivatorState, rewardSnap.remaining]);

  // Quantized 24 FPS animation loop
  useEffect(() => {
    if (!activeWho) return;

    if (prefersReducedMotion) {
      const staticPose: MascotSpritePose =
        motivatorState === 'celebrate'
          ? 'sign_a'
          : motivatorState === 'low_rating'
            ? activeWho === 'ugolyok'
              ? 'press_fist_bonk'
              : 'gaze_shock'
            : motivatorState === 'almost'
              ? 'press_one_hand'
              : 'lean_b';
      frameRef.current = { ...BASE_FRAME, pose: staticPose };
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

      let pose: MascotSpritePose = Math.floor(t * 1.1) % 2 === 0 ? 'lean_a' : 'lean_b';
      let bodyOffsetY = Math.sin(t * 1.7) * 1.2;
      let bodyRotateDeg = Math.sin(t * 1.2) * 1.5;

      if (motivatorState === 'celebrate') {
        const elapsed = (nowMs - moodStartRef.current) / 1000;
        pose = elapsed < 0.6 ? 'jump_air' : Math.floor(t * 4.5) % 2 === 0 ? 'sign_a' : 'sign_b';
        bodyOffsetY = -Math.abs(Math.sin(t * 5.2)) * 8;
        bodyRotateDeg = Math.sin(t * 6.5) * 4;
      } else if (motivatorState === 'low_rating') {
        pose = activeWho === 'ugolyok'
          ? Math.floor(t * 2) % 2 === 0 ? 'press_fist_bonk' : 'lean_b'
          : 'gaze_shock';
        bodyRotateDeg = Math.sin(t * 6) * 2.5;
      } else if (motivatorState === 'high_rating') {
        pose = Math.floor(t * 3.4) % 2 === 0 ? 'jump_air' : 'sign_b';
        bodyOffsetY = -Math.abs(Math.sin(t * 3.6)) * 5;
      } else if (motivatorState === 'almost') {
        pose = Math.floor(t * 3.2) % 2 === 0 ? 'press_one_hand' : 'press_double_hand';
        bodyOffsetY = -Math.abs(Math.sin(t * 4.4)) * 3.5;
      } else if (motivatorState === 'typing') {
        pose = Math.floor(t * 2.2) % 2 === 0 ? 'lean_a' : 'press_one_hand';
        bodyOffsetY = Math.sin(t * 3.2) * 1.8;
      }

      frameRef.current = {
        ...BASE_FRAME,
        pose,
        frameIndex,
        bodyOffsetY,
        bodyRotateDeg,
      };
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeWho, motivatorState, prefersReducedMotion]);

  if (!activeWho) return null;

  const isUgolyok = activeWho === 'ugolyok';
  const showProgressBar = rewardSnap.active && !rewardSnap.alreadyRewarded;

  return (
    <div
      className={`relative mt-2 flex items-center gap-2.5 rounded-lg border px-2.5 py-1.5 overflow-visible transition-colors duration-200 ${
        motivatorState === 'celebrate'
          ? 'border-[#D4A853]/55 bg-[#D4A853]/[0.08]'
          : isUgolyok && motivatorState === 'low_rating'
            ? 'border-[#FB7185]/40 bg-[#FB7185]/[0.06]'
            : 'border-white/[0.08] bg-[#121218]/75'
      }`}
    >
      {/* Celebratory golden sparks & floating coins */}
      {burstParticles.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-20 overflow-visible" aria-hidden="true">
          {burstParticles.map((p) =>
            p.kind === 'coin' ? (
              <span
                key={p.id}
                className="mascot-vfx-spark absolute inline-flex items-center justify-center text-[#E5BC6B] drop-shadow-[0_0_8px_rgba(229,188,107,0.95)]"
                style={{
                  left: `${p.x}%`,
                  top: `${p.y}%`,
                  ['--dx' as string]: `${p.dx}px`,
                }}
              >
                <Coins className="w-3.5 h-3.5" />
              </span>
            ) : (
              <span
                key={p.id}
                className="mascot-vfx-spark absolute w-1.5 h-1.5 rounded-full bg-[#E5BC6B] shadow-[0_0_8px_rgba(229,188,107,0.95)]"
                style={{
                  left: `${p.x}%`,
                  top: `${p.y}%`,
                  ['--dx' as string]: `${p.dx}px`,
                }}
              />
            )
          )}
        </div>
      )}

      {/* Perched compact mascot */}
      <div
        className="relative shrink-0 -my-2 select-none"
        style={{ width: 54, height: 54 }}
        aria-hidden="true"
      >
        <SnezhokMascotCanvas
          frameRef={frameRef}
          facingLeft={false}
          sizePx={54}
          staticPoseKey={staticKey}
          cacheKey={isUgolyok ? 'ugolyok_v2' : 'snezhok'}
          spriteUrls={isUgolyok ? UGOLYOK_V2_MASCOT_SPRITE_URLS : undefined}
        />
      </div>

      {/* Live motivator copy & reward-threshold progress bar */}
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-[11px] leading-snug text-[#E8E4DB]">
          <span
            className={`font-semibold mr-1.5 ${
              isUgolyok ? 'text-[#FB7185]' : 'text-[#D4A853]'
            }`}
          >
            {isUgolyok ? 'Уголёк:' : 'Снежок:'}
          </span>
          <span>{message}</span>
        </p>

        {showProgressBar && (
          <div className="flex items-center gap-2">
            <div className="relative h-1.5 flex-1 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className={`h-full rounded-full transition-transform duration-200 origin-left ${
                  rewardSnap.qualifies ? 'bg-[#34D399]' : 'bg-[#D4A853]'
                }`}
                style={{
                  transform: `scaleX(${Math.max(0.02, rewardSnap.pct / 100)})`,
                }}
              />
            </div>
            <span className="font-mono text-[10px] tabular-nums text-[#9A968E] shrink-0">
              {rewardSnap.trimmedLen}/{rewardSnap.requiredLen}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
