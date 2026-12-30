import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  pickWatchedCollectionGuardLine,
  pickWatchedRatingReaction,
  type WatchedMascotDomain,
} from './watchedMascotLogic';

export interface WatchedCollectionMascotPerchProps {
  collectionName: string;
  count: number;
  domain: WatchedMascotDomain;
  rating: number | null;
}

const BASE_SIT_FRAME: MascotAnimFrame = {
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

const BASE_LEAN_FRAME: MascotAnimFrame = {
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
 * Compact shelf-guard duo rendered atop an expanded WatchedCollectionCard.
 * Guards the collection shelf, reacts to clicks, and comments on high/low collection ratings.
 */
export const WatchedCollectionMascotPerch: React.FC<WatchedCollectionMascotPerchProps> = ({
  collectionName,
  count,
  domain,
  rating,
}) => {
  const { snezhokEnabled, ugolyokEnabled, prefersReducedMotion } = useMascotEnabled();
  const { unlocked: ugolyokUnlocked } = useUgolyokUnlocked();
  const { snezhokMissing, ugolyokCrying } = useNyQuest();

  const showSnezhok = snezhokEnabled && !snezhokMissing;
  const showUgolyok = ugolyokUnlocked && ugolyokEnabled && !ugolyokCrying;

  const sFrameRef = useRef<MascotAnimFrame>({ ...BASE_SIT_FRAME });
  const uFrameRef = useRef<MascotAnimFrame>({ ...BASE_LEAN_FRAME });
  const clickStartRef = useRef<{ who: 'snezhok' | 'ugolyok' | null; startMs: number }>({
    who: null,
    startMs: 0,
  });

  const [bubble, setBubble] = useState<{ who: 'snezhok' | 'ugolyok'; text: string } | null>(null);
  const [staticKey, setStaticKey] = useState(0);
  const timerRef = useRef<number | null>(null);
  const prevRatingRef = useRef<number | null>(rating);

  const showQuip = useCallback((who: 'snezhok' | 'ugolyok', text: string) => {
    setBubble({ who, text });
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setBubble(null), 4000);
  }, []);

  useEffect(() => {
    if (showSnezhok) preloadMascotSprites();
    if (showUgolyok) preloadMascotSpritesFor('ugolyok_v2', UGOLYOK_V2_MASCOT_SPRITE_URLS);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [showSnezhok, showUgolyok]);

  // React if the user changes the collection's own rating while it is expanded
  useEffect(() => {
    if (rating === prevRatingRef.current) return;
    prevRatingRef.current = rating;
    if (!rating) return;
    const tier = classifyWatchedRating(rating);
    if (!tier) return;
    const reaction = pickWatchedRatingReaction(rating, domain, collectionName);
    if (tier === 'low' && showUgolyok) {
      clickStartRef.current = { who: 'ugolyok', startMs: performance.now() };
      showQuip('ugolyok', reaction.ugolyok);
    } else if (showSnezhok) {
      clickStartRef.current = { who: 'snezhok', startMs: performance.now() };
      showQuip('snezhok', reaction.snezhok);
    } else if (showUgolyok) {
      clickStartRef.current = { who: 'ugolyok', startMs: performance.now() };
      showQuip('ugolyok', reaction.ugolyok);
    }
    setStaticKey((k) => k + 1);
  }, [collectionName, domain, rating, showQuip, showSnezhok, showUgolyok]);

  useEffect(() => {
    if (!showSnezhok && !showUgolyok) return;

    if (prefersReducedMotion) {
      sFrameRef.current = { ...BASE_SIT_FRAME, pose: 'sit_b' };
      uFrameRef.current = { ...BASE_LEAN_FRAME, pose: 'lean_b' };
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
      const cs = clickStartRef.current;
      const clickElapsed = (nowMs - cs.startMs) / 1000;
      const clickActive = cs.who !== null && clickElapsed < 0.7;

      if (showSnezhok) {
        let pose: MascotSpritePose = Math.floor(t * 1.1) % 2 === 0 ? 'sit_a' : 'sit_b';
        let bodyOffsetY = 0;
        let seatAnchorRatio = 0.64;
        if (clickActive && cs.who === 'snezhok') {
          pose = clickElapsed < 0.35 ? 'jump_air' : 'sign_b';
          seatAnchorRatio = 0.96;
          bodyOffsetY = -Math.sin((clickElapsed / 0.7) * Math.PI) * 9;
        }
        sFrameRef.current = {
          pose,
          frameIndex,
          sitLegSwingDeg: seatAnchorRatio === 0.64 ? Math.sin(t * 2.0) * 6 : 0,
          sitUpperTiltDeg: seatAnchorRatio === 0.64 ? Math.sin(t * 1.1) * 1.5 : 0,
          seatAnchorRatio,
          bodyOffsetX: 0,
          bodyOffsetY,
          bodyRotateDeg: 0,
          bodyScaleX: 1,
          bodyScaleY: 1,
        };
      }

      if (showUgolyok) {
        let pose: MascotSpritePose = Math.floor(t * 0.85) % 2 === 0 ? 'lean_a' : 'lean_b';
        let bodyOffsetY = Math.sin(t * 1.5) * 1.2;
        if (clickActive && cs.who === 'ugolyok') {
          pose = clickElapsed < 0.35 ? 'press_fist_bonk' : 'lean_b';
          bodyOffsetY = -Math.sin((clickElapsed / 0.7) * Math.PI) * 6;
        }
        uFrameRef.current = {
          pose,
          frameIndex,
          sitLegSwingDeg: 0,
          sitUpperTiltDeg: 0,
          seatAnchorRatio: 0.96,
          bodyOffsetX: 0,
          bodyOffsetY,
          bodyRotateDeg: Math.sin(t * 0.9) * 1.3,
          bodyScaleX: 1,
          bodyScaleY: 1,
        };
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [prefersReducedMotion, showSnezhok, showUgolyok]);

  if (!showSnezhok && !showUgolyok) return null;

  return (
    <div
      className="relative hidden sm:flex items-end gap-1 overflow-visible select-none shrink-0"
      aria-label={`Маскоты охраняют коллекцию ${collectionName}`}
    >
      {bubble && (
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none absolute -top-11 right-0 z-30 w-max max-w-[230px] rounded-xl px-2.5 py-1.5 text-[11px] leading-snug shadow-[0_8px_22px_rgba(0,0,0,0.7)] backdrop-blur-md ${
            bubble.who === 'ugolyok'
              ? 'border border-[#FB7185]/45 bg-[#191016]/94 text-[#FFE4E6]'
              : 'border border-[#D4A853]/50 bg-[#141419]/94 text-[#F5F3EE]'
          }`}
        >
          <span className="font-semibold text-[10px] opacity-80 mr-1">
            {bubble.who === 'ugolyok' ? 'Уголёк:' : 'Снежок:'}
          </span>
          <span>{bubble.text}</span>
        </div>
      )}

      {showSnezhok && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            clickStartRef.current = { who: 'snezhok', startMs: performance.now() };
            showQuip('snezhok', pickWatchedCollectionGuardLine('snezhok', collectionName, count, domain));
            setStaticKey((k) => k + 1);
          }}
          aria-label="Спросить Снежка про коллекцию"
          className="cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 rounded-md transition-transform duration-150 hover:-translate-y-0.5"
          style={{ width: 58, height: 58 }}
        >
          <SnezhokMascotCanvas
            frameRef={sFrameRef}
            facingLeft={false}
            sizePx={58}
            staticPoseKey={staticKey}
          />
        </button>
      )}

      {showUgolyok && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            clickStartRef.current = { who: 'ugolyok', startMs: performance.now() };
            showQuip('ugolyok', pickWatchedCollectionGuardLine('ugolyok', collectionName, count, domain));
            setStaticKey((k) => k + 1);
          }}
          aria-label="Спросить Уголька про коллекцию"
          className="cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FB7185]/70 rounded-md transition-transform duration-150 hover:-translate-y-0.5"
          style={{ width: 58, height: 58 }}
        >
          <SnezhokMascotCanvas
            frameRef={uFrameRef}
            facingLeft={true}
            sizePx={58}
            staticPoseKey={staticKey}
            cacheKey="ugolyok_v2"
            spriteUrls={UGOLYOK_V2_MASCOT_SPRITE_URLS}
          />
        </button>
      )}
    </div>
  );
};
