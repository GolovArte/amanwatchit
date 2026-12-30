import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  MASCOT_FRAME_MS,
  MASCOT_SIT_SEAT_DROP_RATIO,
  MASCOT_SPRITE_URLS,
  quantizeMsTo24Fps,
  type MascotSpritePose,
} from '../mascot/mascotTypes';
import type { MascotAnimFrame } from '../mascot/mascotAnimator';
import { SnezhokMascotCanvas, preloadMascotSpritesFor } from '../mascot/SnezhokMascotCanvas';
import { useMascotEnabled } from '../mascot/useMascotEnabled';
import { useUgolyokUnlocked } from '../mascot/ugolyokUnlock';
import { UGOLYOK_V2_MASCOT_SPRITE_URLS } from '../dev/ugolyokAssets';
import { UgolyokCryingOverlay } from '../mascot/UgolyokCryingOverlay';
import { useNyQuest } from '../nyQuest/NyQuestProvider';
import {
  pickProfileClickLine,
  pickProfilePresenceReaction,
  pickProfileThemeReaction,
  type ProfileMascotEvent,
} from '../den/denMascotLogic';

export interface ProfileMascotPerchProps {
  event: ProfileMascotEvent | null;
  coinsBalance: number;
  betsCount: number;
  hasNyBadge: boolean;
  isPremium: boolean;
  newYearEnabled: boolean;
}

type PerchMood = 'sit' | 'cheer' | 'pout' | 'approve' | 'click';

const BASE_SIT_FRAME: MascotAnimFrame = {
  pose: 'sit_b',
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

function samplePerchFrame(
  frameIndex: number,
  phaseOffset: number,
  mood: PerchMood,
  elapsedMs: number,
  durationMs: number,
  reducedMotion: boolean
): MascotAnimFrame {
  if (reducedMotion) {
    const pose: MascotSpritePose =
      mood === 'cheer'
        ? 'sign_a'
        : mood === 'pout'
          ? 'stumble'
          : mood === 'approve'
            ? 'lean_a'
            : 'sit_b';
    return {
      ...BASE_SIT_FRAME,
      pose,
      frameIndex,
      seatAnchorRatio: mood === 'sit' ? 0.64 : 0.96,
    };
  }

  if (mood === 'cheer') {
    const hop = Math.abs(Math.sin((elapsedMs / 420) * Math.PI));
    return {
      ...BASE_SIT_FRAME,
      pose: hop > 0.35 ? 'jump_air' : 'sit_a',
      frameIndex,
      seatAnchorRatio: hop > 0.35 ? 0.96 : 0.64,
      bodyOffsetY: -hop * 12,
      bodyScaleX: 1 - hop * 0.05,
      bodyScaleY: 1 + hop * 0.07,
    };
  }

  if (mood === 'pout') {
    const sway = Math.sin((elapsedMs / 320) * Math.PI) * 3.5;
    return {
      ...BASE_SIT_FRAME,
      pose: elapsedMs < 700 ? 'stumble' : 'sit_b',
      frameIndex,
      seatAnchorRatio: elapsedMs < 700 ? 0.96 : 0.64,
      bodyRotateDeg: sway,
    };
  }

  if (mood === 'approve') {
    const nod = elapsedMs < 560 ? Math.sin((elapsedMs / 560) * Math.PI * 2) * 3.2 : 0;
    return {
      ...BASE_SIT_FRAME,
      pose: elapsedMs % 1800 < 850 ? 'sit_a' : 'sit_b',
      frameIndex,
      seatAnchorRatio: 0.64,
      sitLegSwingDeg: Math.sin((frameIndex + phaseOffset) * 0.16) * 4.5,
      sitUpperTiltDeg: nod,
    };
  }

  const cycleFrames = 96;
  const f = (((frameIndex + phaseOffset) % cycleFrames) + cycleFrames) % cycleFrames;
  const rad = (f / cycleFrames) * Math.PI * 2;
  const pose: MascotSpritePose = f >= 58 && f < 82 ? 'sit_a' : 'sit_b';
  const breathe = Math.sin(rad);

  let clickOffsetY = 0;
  let clickScaleX = 1;
  let clickScaleY = 1;
  if (mood === 'click' && durationMs > 0) {
    const c = Math.min(1, elapsedMs / durationMs);
    const bounce = Math.sin(Math.PI * c);
    clickOffsetY = -bounce * 10;
    clickScaleY = 1 + bounce * 0.11;
    clickScaleX = 1 - bounce * 0.07;
  }

  return {
    pose,
    frameIndex,
    seatAnchorRatio: 0.64,
    sitLegSwingDeg: Math.sin(rad * 2) * 4.8,
    sitUpperTiltDeg: Math.sin(rad) * 1.4,
    bodyOffsetX: 0,
    bodyOffsetY: clickOffsetY,
    bodyRotateDeg: 0,
    bodyScaleX: clickScaleX * (1 - breathe * 0.01),
    bodyScaleY: clickScaleY * (1 + breathe * 0.014),
  };
}

/**
 * Compact sitting perch for Snezhok & Ugolyok along the top edge of the Profile appearance card.
 * Reacts live to New Year theme toggles, mascot presence changes, tab switches, and user clicks.
 */
export const ProfileMascotPerch: React.FC<ProfileMascotPerchProps> = ({
  event,
  coinsBalance,
  betsCount,
  hasNyBadge,
  isPremium,
  newYearEnabled,
}) => {
  const {
    enabled: anyMascotEnabled,
    snezhokEnabled,
    ugolyokEnabled,
    isDesktop,
    prefersReducedMotion,
  } = useMascotEnabled();
  const { unlocked: ugolyokUnlocked } = useUgolyokUnlocked();
  const { snezhokMissing, ugolyokCrying, collectedCount, requiredClues } = useNyQuest();

  const showSnezhok = snezhokEnabled && !snezhokMissing;
  const showUgolyok =
    (ugolyokUnlocked || ugolyokCrying) &&
    (ugolyokCrying ? anyMascotEnabled : ugolyokEnabled);

  const sizePx = isDesktop ? 76 : 62;
  const seatDropPx = Math.round(sizePx * MASCOT_SIT_SEAT_DROP_RATIO);

  const snezhokFrameRef = useRef<MascotAnimFrame>({ ...BASE_SIT_FRAME });
  const ugolyokFrameRef = useRef<MascotAnimFrame>({ ...BASE_SIT_FRAME });
  const snezhokWrapRef = useRef<HTMLDivElement | null>(null);
  const ugolyokWrapRef = useRef<HTMLDivElement | null>(null);

  const snezhokMoodRef = useRef<{ mood: PerchMood; startMs: number; durationMs: number }>({
    mood: 'sit',
    startMs: 0,
    durationMs: 0,
  });
  const ugolyokMoodRef = useRef<{ mood: PerchMood; startMs: number; durationMs: number }>({
    mood: 'sit',
    startMs: 0,
    durationMs: 0,
  });

  const [snezhokBubble, setSnezhokBubble] = useState<{ id: number; text: string } | null>(null);
  const [ugolyokBubble, setUgolyokBubble] = useState<{ id: number; text: string } | null>(null);
  const [staticPoseKey, setStaticPoseKey] = useState(0);

  const seqRef = useRef(0);
  const snezhokTimerRef = useRef<number | null>(null);
  const ugolyokTimerRef = useRef<number | null>(null);
  const lastSnezhokLineRef = useRef<string | null>(null);
  const lastUgolyokLineRef = useRef<string | null>(null);

  const saySnezhok = useCallback((text: string, durationMs = 4200) => {
    lastSnezhokLineRef.current = text;
    if (snezhokTimerRef.current !== null) window.clearTimeout(snezhokTimerRef.current);
    setSnezhokBubble({ id: ++seqRef.current, text });
    snezhokTimerRef.current = window.setTimeout(() => {
      setSnezhokBubble(null);
      snezhokTimerRef.current = null;
    }, durationMs);
  }, []);

  const sayUgolyok = useCallback((text: string, durationMs = 4400) => {
    lastUgolyokLineRef.current = text;
    if (ugolyokTimerRef.current !== null) window.clearTimeout(ugolyokTimerRef.current);
    setUgolyokBubble({ id: ++seqRef.current, text });
    ugolyokTimerRef.current = window.setTimeout(() => {
      setUgolyokBubble(null);
      ugolyokTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (snezhokTimerRef.current !== null) window.clearTimeout(snezhokTimerRef.current);
      if (ugolyokTimerRef.current !== null) window.clearTimeout(ugolyokTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (showSnezhok) preloadMascotSpritesFor('snezhok', MASCOT_SPRITE_URLS);
    if (showUgolyok) preloadMascotSpritesFor('ugolyok_v2', UGOLYOK_V2_MASCOT_SPRITE_URLS);
  }, [showSnezhok, showUgolyok]);

  // Handle Profile events (theme toggle, mascot presence toggle, tab switch)
  const lastEventSeqRef = useRef<number>(0);
  useEffect(() => {
    if (!event || event.seq === lastEventSeqRef.current) return;
    lastEventSeqRef.current = event.seq;
    const now = performance.now();

    if (event.type === 'theme_toggle') {
      const { snezhok, ugolyok } = pickProfileThemeReaction(event.enabled);
      if (showSnezhok) {
        snezhokMoodRef.current = {
          mood: event.enabled ? 'cheer' : 'pout',
          startMs: now,
          durationMs: 1450,
        };
        saySnezhok(snezhok, 4400);
      }
      if (showUgolyok && !ugolyokCrying) {
        ugolyokMoodRef.current = {
          mood: 'approve',
          startMs: now,
          durationMs: 1800,
        };
        window.setTimeout(
          () => {
            sayUgolyok(ugolyok, 4400);
          },
          showSnezhok ? 1100 : 80
        );
      }
      setStaticPoseKey((k) => k + 1);
      return;
    }

    if (event.type === 'presence_change') {
      const reaction = pickProfilePresenceReaction(event.mode);
      if (!reaction) return;
      if (reaction.who === 'snezhok' && showSnezhok) {
        snezhokMoodRef.current = { mood: 'cheer', startMs: now, durationMs: 1100 };
        saySnezhok(reaction.text, 4000);
      } else if (reaction.who === 'ugolyok' && showUgolyok && !ugolyokCrying) {
        ugolyokMoodRef.current = { mood: 'approve', startMs: now, durationMs: 1400 };
        sayUgolyok(reaction.text, 4000);
      }
      setStaticPoseKey((k) => k + 1);
      return;
    }

    if (event.type === 'tab_switch') {
      if (showSnezhok) {
        snezhokMoodRef.current = { mood: 'click', startMs: now, durationMs: 360 };
      }
      if (showUgolyok && !ugolyokCrying) {
        ugolyokMoodRef.current = { mood: 'approve', startMs: now, durationMs: 900 };
      }
    }
  }, [event, showSnezhok, showUgolyok, ugolyokCrying, saySnezhok, sayUgolyok]);

  // 24 FPS sitting animation loop
  useEffect(() => {
    if (!showSnezhok && !showUgolyok) return;
    let rafId = 0;
    let lastStepped = -1;
    let disposed = false;

    const tick = (nowMs: number) => {
      if (disposed) return;
      const stepped = quantizeMsTo24Fps(nowMs);
      if (stepped !== lastStepped) {
        lastStepped = stepped;
        const frameIndex = Math.floor(stepped / MASCOT_FRAME_MS);

        if (showSnezhok && snezhokWrapRef.current) {
          const st = snezhokMoodRef.current;
          const elapsed = stepped - st.startMs;
          if (st.mood !== 'sit' && st.durationMs > 0 && elapsed >= st.durationMs) {
            snezhokMoodRef.current = { mood: 'sit', startMs: stepped, durationMs: 0 };
          }
          const frame = samplePerchFrame(
            frameIndex,
            0,
            snezhokMoodRef.current.mood,
            stepped - snezhokMoodRef.current.startMs,
            snezhokMoodRef.current.durationMs,
            prefersReducedMotion
          );
          snezhokFrameRef.current = frame;
          snezhokWrapRef.current.style.transform = `translate3d(${frame.bodyOffsetX.toFixed(1)}px, ${frame.bodyOffsetY.toFixed(1)}px, 0) rotate(${frame.bodyRotateDeg.toFixed(2)}deg) scale(${frame.bodyScaleX.toFixed(3)}, ${frame.bodyScaleY.toFixed(3)})`;
        }

        if (showUgolyok && ugolyokWrapRef.current) {
          const st = ugolyokMoodRef.current;
          const elapsed = stepped - st.startMs;
          if (st.mood !== 'sit' && st.durationMs > 0 && elapsed >= st.durationMs) {
            ugolyokMoodRef.current = { mood: 'sit', startMs: stepped, durationMs: 0 };
          }
          const frame = ugolyokCrying
            ? {
                ...BASE_SIT_FRAME,
                pose: 'sit_a' as MascotSpritePose,
                frameIndex,
                bodyOffsetX: prefersReducedMotion ? 0 : Math.sin(frameIndex * 0.45) * 1.2,
              }
            : samplePerchFrame(
                frameIndex,
                42,
                ugolyokMoodRef.current.mood,
                stepped - ugolyokMoodRef.current.startMs,
                ugolyokMoodRef.current.durationMs,
                prefersReducedMotion
              );
          ugolyokFrameRef.current = frame;
          ugolyokWrapRef.current.style.transform = `translate3d(${frame.bodyOffsetX.toFixed(1)}px, ${frame.bodyOffsetY.toFixed(1)}px, 0) rotate(${frame.bodyRotateDeg.toFixed(2)}deg) scale(${frame.bodyScaleX.toFixed(3)}, ${frame.bodyScaleY.toFixed(3)})`;
        }
      }

      if (!prefersReducedMotion && !document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    tick(performance.now());
    if (!prefersReducedMotion) {
      rafId = window.requestAnimationFrame(tick);
    }

    const onVisibility = () => {
      if (!document.hidden && !prefersReducedMotion && !disposed) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [showSnezhok, showUgolyok, ugolyokCrying, prefersReducedMotion]);

  if (!showSnezhok && !showUgolyok) return null;

  const profileCtx = {
    coinsBalance,
    betsCount,
    hasNyBadge,
    isPremium,
    newYearEnabled,
  };

  return (
    <div
      className="pointer-events-none select-none absolute right-3 sm:right-5 top-0 z-20 flex items-end gap-1 sm:gap-2"
      style={{
        transform: `translateY(calc(-100% + ${seatDropPx}px))`,
      }}
    >
      {showSnezhok && (
        <div className="relative">
          <div ref={snezhokWrapRef} className="will-change-transform origin-bottom">
            <button
              type="button"
              onClick={() => {
                snezhokMoodRef.current = {
                  mood: 'click',
                  startMs: performance.now(),
                  durationMs: 420,
                };
                saySnezhok(
                  pickProfileClickLine('snezhok', profileCtx, lastSnezhokLineRef.current),
                  4300
                );
              }}
              aria-label="Пообщаться со Снежком в профиле"
              title="Снежок присматривает за профилем"
              className="pointer-events-auto cursor-pointer block bg-transparent border-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 rounded-full"
            >
              <SnezhokMascotCanvas
                frameRef={snezhokFrameRef}
                facingLeft={false}
                sizePx={sizePx}
                staticPoseKey={staticPoseKey}
                cacheKey="snezhok"
                spriteUrls={MASCOT_SPRITE_URLS}
              />
            </button>
          </div>

          {snezhokBubble && (
            <div
              key={snezhokBubble.id}
              role="status"
              aria-live="polite"
              className="pointer-events-none absolute bottom-full right-0 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 mb-1.5 w-max max-w-[205px] rounded-xl border border-[#D4A853]/45 bg-[#14100C]/95 px-2.5 py-1.5 text-[11px] leading-snug text-[#F7EFD9] shadow-[0_10px_24px_rgba(0,0,0,0.7)] backdrop-blur-md"
            >
              <span className="block text-[9px] font-semibold text-[#E5BC6B] mb-0.5">
                Снежок
              </span>
              <span>{snezhokBubble.text}</span>
            </div>
          )}
        </div>
      )}

      {showUgolyok && (
        <div className="relative">
          <div ref={ugolyokWrapRef} className="will-change-transform origin-bottom">
            <button
              type="button"
              onClick={() => {
                if (ugolyokCrying) return;
                ugolyokMoodRef.current = {
                  mood: 'click',
                  startMs: performance.now(),
                  durationMs: 420,
                };
                sayUgolyok(
                  pickProfileClickLine('ugolyok', profileCtx, lastUgolyokLineRef.current),
                  4400
                );
              }}
              aria-label="Пообщаться с Угольком в профиле"
              title="Уголёк оценивает ваш профиль"
              className="pointer-events-auto cursor-pointer block bg-transparent border-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FB7185]/70 rounded-full"
            >
              <SnezhokMascotCanvas
                frameRef={ugolyokFrameRef}
                facingLeft={true}
                sizePx={sizePx}
                staticPoseKey={staticPoseKey}
                cacheKey="ugolyok_v2"
                spriteUrls={UGOLYOK_V2_MASCOT_SPRITE_URLS}
              />
            </button>
          </div>

          {ugolyokCrying ? (
            <UgolyokCryingOverlay
              variant="profile"
              collectedCount={collectedCount}
              requiredClues={requiredClues}
              bubbleAlign="right"
            />
          ) : (
            ugolyokBubble && (
              <div
                key={ugolyokBubble.id}
                role="status"
                aria-live="polite"
                className="pointer-events-none absolute bottom-full right-0 mb-1.5 w-max max-w-[210px] rounded-xl border border-[#FB7185]/45 bg-[#1B0D12]/95 px-2.5 py-1.5 text-[11px] leading-snug text-[#FFE4E6] shadow-[0_10px_24px_rgba(0,0,0,0.7)] backdrop-blur-md"
              >
                <span className="block text-[9px] font-semibold text-[#FDA4AF] mb-0.5">
                  Уголёк
                </span>
                <span>{ugolyokBubble.text}</span>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
};
