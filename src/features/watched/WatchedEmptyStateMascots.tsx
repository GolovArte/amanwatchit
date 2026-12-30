import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { useNyQuest } from '../nyQuest/NyQuestProvider';
import {
  pickWatchedEmptyStateLines,
  type WatchedMascotDomain,
} from './watchedMascotLogic';

export interface WatchedEmptyStateMascotsProps {
  kind: 'empty_list' | 'no_search_results';
  domain: WatchedMascotDomain;
  activeStatus: WatchStatus;
}

const DEFAULT_FRAME: MascotAnimFrame = {
  pose: 'sweep_1',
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
 * Living empty state for `/watched` lists and empty search results:
 * Snezhok sweeps/searches the empty shelf while Ugolyok leans skeptically beside her.
 * Returns null if mascots are disabled so the caller can render its fallback icon.
 */
export const WatchedEmptyStateMascots: React.FC<WatchedEmptyStateMascotsProps> = ({
  kind,
  domain,
  activeStatus,
}) => {
  const { snezhokEnabled, ugolyokEnabled, prefersReducedMotion } = useMascotEnabled();
  const { unlocked: ugolyokUnlocked } = useUgolyokUnlocked();
  const { snezhokMissing, ugolyokCrying } = useNyQuest();

  const showSnezhok = snezhokEnabled && !snezhokMissing;
  const showUgolyok = ugolyokUnlocked && ugolyokEnabled && !ugolyokCrying;

  const sFrameRef = useRef<MascotAnimFrame>({ ...DEFAULT_FRAME });
  const uFrameRef = useRef<MascotAnimFrame>({ ...DEFAULT_FRAME, pose: 'lean_b' });

  const initialLines = useMemo(
    () => pickWatchedEmptyStateLines(kind, domain, activeStatus, 0.15),
    [activeStatus, domain, kind]
  );

  const [quip, setQuip] = useState<{ who: 'snezhok' | 'ugolyok'; text: string } | null>(null);
  const [staticKey, setStaticKey] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setQuip(null);
  }, [kind, domain, activeStatus]);

  useEffect(() => {
    if (showSnezhok) preloadMascotSprites();
    if (showUgolyok) preloadMascotSpritesFor('ugolyok_v2', UGOLYOK_V2_MASCOT_SPRITE_URLS);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [showSnezhok, showUgolyok]);

  useEffect(() => {
    if (!showSnezhok && !showUgolyok) return;

    if (prefersReducedMotion) {
      sFrameRef.current = {
        ...DEFAULT_FRAME,
        pose: kind === 'no_search_results' ? 'gaze_normal' : 'sweep_1',
      };
      uFrameRef.current = { ...DEFAULT_FRAME, pose: 'lean_b' };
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

      if (showSnezhok) {
        let pose: MascotSpritePose;
        if (kind === 'no_search_results') {
          pose = Math.floor(t * 0.8) % 3 === 0 ? 'gaze_normal' : Math.floor(t * 1.6) % 2 === 0 ? 'sweep_1' : 'sweep_2';
        } else {
          pose = Math.floor(t * 1.8) % 2 === 0 ? 'sweep_1' : 'sweep_2';
        }
        sFrameRef.current = {
          ...DEFAULT_FRAME,
          pose,
          frameIndex,
          bodyOffsetX: Math.sin(t * 1.8) * 3,
          bodyRotateDeg: Math.sin(t * 1.8) * 2.2,
        };
      }

      if (showUgolyok) {
        const pose: MascotSpritePose = Math.floor(t * 0.75) % 2 === 0 ? 'lean_b' : 'gaze_normal';
        uFrameRef.current = {
          ...DEFAULT_FRAME,
          pose,
          frameIndex,
          bodyOffsetY: Math.sin(t * 1.3) * 1.2,
          bodyRotateDeg: Math.sin(t * 0.9) * 1.5,
        };
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [kind, prefersReducedMotion, showSnezhok, showUgolyok]);

  if (!showSnezhok && !showUgolyok) return null;

  const displayQuip =
    quip ??
    (showSnezhok
      ? { who: 'snezhok' as const, text: initialLines.snezhok }
      : { who: 'ugolyok' as const, text: initialLines.ugolyok });

  const handleTap = (who: 'snezhok' | 'ugolyok') => {
    const fresh = pickWatchedEmptyStateLines(kind, domain, activeStatus);
    setQuip({ who, text: who === 'snezhok' ? fresh.snezhok : fresh.ugolyok });
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setQuip(null), 5000);
  };

  return (
    <div className="flex flex-col items-center gap-2 select-none mb-2">
      <div className="flex items-end justify-center gap-2">
        {showSnezhok && (
          <button
            type="button"
            onClick={() => handleTap('snezhok')}
            aria-label="Нажать на Снежка"
            className="cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 rounded-lg transition-transform duration-150 hover:-translate-y-0.5"
            style={{ width: 84, height: 84 }}
          >
            <SnezhokMascotCanvas
              frameRef={sFrameRef}
              facingLeft={false}
              sizePx={84}
              staticPoseKey={staticKey}
            />
          </button>
        )}
        {showUgolyok && (
          <button
            type="button"
            onClick={() => handleTap('ugolyok')}
            aria-label="Нажать на Уголька"
            className="cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FB7185]/70 rounded-lg transition-transform duration-150 hover:-translate-y-0.5"
            style={{ width: 84, height: 84 }}
          >
            <SnezhokMascotCanvas
              frameRef={uFrameRef}
              facingLeft={true}
              sizePx={84}
              staticPoseKey={staticKey}
              cacheKey="ugolyok_v2"
              spriteUrls={UGOLYOK_V2_MASCOT_SPRITE_URLS}
            />
          </button>
        )}
      </div>

      <p className="text-xs text-[#D4D0C8] max-w-md text-center leading-relaxed">
        <span
          className={`font-semibold mr-1.5 ${
            displayQuip.who === 'ugolyok' ? 'text-[#FB7185]' : 'text-[#D4A853]'
          }`}
        >
          {displayQuip.who === 'ugolyok' ? 'Уголёк:' : 'Снежок:'}
        </span>
        <span>{displayQuip.text}</span>
      </p>
    </div>
  );
};
