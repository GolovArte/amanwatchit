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
import { useNyQuest } from '../nyQuest/NyQuestProvider';
import {
  pickShopClickLine,
  pickTradeNotaryLines,
  type ShopMascotEvent,
} from './shopMascotLogic';

export interface ShopTradesMascotBannerProps {
  incomingCount: number;
  outgoingCount: number;
  totalTradesCount: number;
  event: ShopMascotEvent | null;
}

type NotaryMood = 'sit' | 'toss' | 'approve' | 'warn' | 'click';

const BASE_FRAME: MascotAnimFrame = {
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

function sampleNotaryFrame(
  frameIndex: number,
  mood: NotaryMood,
  elapsedMs: number,
  reducedMotion: boolean
): MascotAnimFrame {
  if (reducedMotion) {
    const pose: MascotSpritePose =
      mood === 'toss'
        ? 'sign_a'
        : mood === 'approve'
          ? 'lean_a'
          : mood === 'warn'
            ? 'stumble'
            : 'sit_b';
    return {
      ...BASE_FRAME,
      pose,
      frameIndex,
      seatAnchorRatio: mood === 'sit' ? 0.64 : 0.96,
    };
  }

  if (mood === 'toss') {
    const hop = Math.abs(Math.sin((elapsedMs / 380) * Math.PI));
    return {
      ...BASE_FRAME,
      pose: hop > 0.45 ? 'jump_air' : 'sign_a',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyOffsetY: -hop * 12,
      bodyRotateDeg: Math.sin(frameIndex * 0.35) * 4,
    };
  }

  if (mood === 'approve') {
    return {
      ...BASE_FRAME,
      pose: Math.floor(frameIndex / 14) % 2 === 0 ? 'lean_a' : 'lean_b',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyOffsetY: Math.sin(frameIndex * 0.2) * 1.4,
    };
  }

  if (mood === 'warn') {
    const shake = elapsedMs < 600 ? Math.sin((elapsedMs / 150) * Math.PI) * 3 : 0;
    return {
      ...BASE_FRAME,
      pose: 'stumble',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyOffsetX: shake,
      bodyRotateDeg: shake,
    };
  }

  const cycle = 96;
  const f = frameIndex % cycle;
  const rad = (f / cycle) * Math.PI * 2;
  const clickBounce =
    mood === 'click' && elapsedMs < 420 ? Math.sin((elapsedMs / 420) * Math.PI) : 0;

  return {
    pose: f >= 54 && f < 80 ? 'sit_a' : 'sit_b',
    frameIndex,
    seatAnchorRatio: 0.64,
    sitLegSwingDeg: Math.sin(rad * 2) * 4.5,
    sitUpperTiltDeg: Math.sin(rad) * 1.3,
    bodyOffsetX: 0,
    bodyOffsetY: -clickBounce * 10,
    bodyRotateDeg: 0,
    bodyScaleX: 1 - clickBounce * 0.06,
    bodyScaleY: 1 + clickBounce * 0.1,
  };
}

/**
 * Snezhok (sender's advocate, left) & Ugolyok (deal notary, right) perched on top of the Trades toolbar.
 * When a trade is accepted, they toss glowing exchange parcels back and forth in celebration!
 */
export const ShopTradesMascotBanner: React.FC<ShopTradesMascotBannerProps> = ({
  incomingCount,
  outgoingCount,
  totalTradesCount,
  event,
}) => {
  const { snezhokEnabled, ugolyokEnabled, prefersReducedMotion, isDesktop } = useMascotEnabled();
  const { unlocked: ugolyokUnlocked } = useUgolyokUnlocked();
  const { snezhokMissing, ugolyokCrying } = useNyQuest();

  const showSnezhok = snezhokEnabled && !snezhokMissing;
  const showUgolyok = ugolyokEnabled && ugolyokUnlocked && !ugolyokCrying;

  const sizePx = isDesktop ? 72 : 58;
  const seatDropPx = Math.round(sizePx * MASCOT_SIT_SEAT_DROP_RATIO);

  const snezhokWrapRef = useRef<HTMLDivElement | null>(null);
  const ugolyokWrapRef = useRef<HTMLDivElement | null>(null);
  const snezhokFrameRef = useRef<MascotAnimFrame>({ ...BASE_FRAME });
  const ugolyokFrameRef = useRef<MascotAnimFrame>({ ...BASE_FRAME });

  const snezhokMoodRef = useRef<{ mood: NotaryMood; startMs: number; durationMs: number }>({
    mood: 'sit',
    startMs: 0,
    durationMs: 0,
  });
  const ugolyokMoodRef = useRef<{ mood: NotaryMood; startMs: number; durationMs: number }>({
    mood: 'sit',
    startMs: 0,
    durationMs: 0,
  });

  const [snezhokBubble, setSnezhokBubble] = useState<{ id: number; text: string } | null>(null);
  const [ugolyokBubble, setUgolyokBubble] = useState<{ id: number; text: string } | null>(null);
  const [tossProgress, setTossProgress] = useState<number | null>(null);

  const bubbleSeqRef = useRef(0);
  const snezhokTimerRef = useRef<number | null>(null);
  const ugolyokTimerRef = useRef<number | null>(null);
  const lastEventSeqRef = useRef(0);
  const didGreetRef = useRef(false);
  const lastSnezhokLineRef = useRef<string | null>(null);
  const lastUgolyokLineRef = useRef<string | null>(null);

  const saySnezhok = useCallback((text: string, durationMs = 4200) => {
    lastSnezhokLineRef.current = text;
    if (snezhokTimerRef.current !== null) window.clearTimeout(snezhokTimerRef.current);
    setSnezhokBubble({ id: ++bubbleSeqRef.current, text });
    snezhokTimerRef.current = window.setTimeout(() => {
      setSnezhokBubble(null);
      snezhokTimerRef.current = null;
    }, durationMs);
  }, []);

  const sayUgolyok = useCallback((text: string, durationMs = 4400) => {
    lastUgolyokLineRef.current = text;
    if (ugolyokTimerRef.current !== null) window.clearTimeout(ugolyokTimerRef.current);
    setUgolyokBubble({ id: ++bubbleSeqRef.current, text });
    ugolyokTimerRef.current = window.setTimeout(() => {
      setUgolyokBubble(null);
      ugolyokTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    if (showSnezhok) preloadMascotSpritesFor('snezhok', MASCOT_SPRITE_URLS);
    if (showUgolyok) preloadMascotSpritesFor('ugolyok_v2', UGOLYOK_V2_MASCOT_SPRITE_URLS);
  }, [showSnezhok, showUgolyok]);

  useEffect(() => {
    return () => {
      if (snezhokTimerRef.current !== null) window.clearTimeout(snezhokTimerRef.current);
      if (ugolyokTimerRef.current !== null) window.clearTimeout(ugolyokTimerRef.current);
    };
  }, []);

  // Subtle initial notary greeting when entering the Trades tab
  useEffect(() => {
    if (didGreetRef.current || (!showSnezhok && !showUgolyok)) return;
    didGreetRef.current = true;
    const kind =
      incomingCount > 0
        ? 'idle_incoming'
        : outgoingCount > 0
          ? 'idle_outgoing'
          : totalTradesCount === 0
            ? 'idle_empty'
            : null;
    if (!kind) return;
    const lines = pickTradeNotaryLines(kind, { count: incomingCount });
    const t = window.setTimeout(() => {
      if (showSnezhok) saySnezhok(lines.snezhok, 4400);
      else if (showUgolyok) sayUgolyok(lines.ugolyok, 4400);
    }, 350);
    return () => window.clearTimeout(t);
  }, [incomingCount, outgoingCount, totalTradesCount, showSnezhok, showUgolyok, saySnezhok, sayUgolyok]);

  // React to live trade actions
  useEffect(() => {
    if (!event || event.seq === lastEventSeqRef.current) return;
    if (
      event.type !== 'trade_created' &&
      event.type !== 'trade_accepted' &&
      event.type !== 'trade_rejected' &&
      event.type !== 'trade_cancelled'
    ) {
      return;
    }
    lastEventSeqRef.current = event.seq;
    const now = performance.now();

    if (event.type === 'trade_accepted') {
      const lines = pickTradeNotaryLines('accepted', { partner: event.senderUsername });
      if (showSnezhok) {
        snezhokMoodRef.current = { mood: 'toss', startMs: now, durationMs: 2800 };
        saySnezhok(lines.snezhok, 4600);
      }
      if (showUgolyok) {
        ugolyokMoodRef.current = { mood: 'toss', startMs: now, durationMs: 2800 };
        sayUgolyok(lines.ugolyok, 4600);
      }

      // Animate glowing item exchange arcs flying between Snezhok and Ugolyok
      if (!prefersReducedMotion && showSnezhok && showUgolyok) {
        let animId = 0;
        const start = performance.now();
        const duration = 1250;
        const step = (ts: number) => {
          const p = Math.min(1, (ts - start) / duration);
          setTossProgress(p);
          if (p < 1) {
            animId = window.requestAnimationFrame(step);
          } else {
            setTossProgress(null);
          }
        };
        animId = window.requestAnimationFrame(step);
        return () => window.cancelAnimationFrame(animId);
      }
      return;
    }

    if (event.type === 'trade_created') {
      const lines = pickTradeNotaryLines('created', {
        partner: event.recipientUsername,
        isGift: event.isGift,
      });
      if (showSnezhok) {
        snezhokMoodRef.current = { mood: 'toss', startMs: now, durationMs: 1800 };
        saySnezhok(lines.snezhok, 4200);
      }
      if (showUgolyok) {
        ugolyokMoodRef.current = { mood: 'approve', startMs: now, durationMs: 2400 };
        sayUgolyok(lines.ugolyok, 4400);
      }
      return;
    }

    if (event.type === 'trade_rejected') {
      const lines = pickTradeNotaryLines('rejected');
      if (showSnezhok) {
        snezhokMoodRef.current = { mood: 'warn', startMs: now, durationMs: 1600 };
        saySnezhok(lines.snezhok, 3800);
      }
      if (showUgolyok) {
        ugolyokMoodRef.current = { mood: 'approve', startMs: now, durationMs: 2000 };
        sayUgolyok(lines.ugolyok, 4000);
      }
      return;
    }

    if (event.type === 'trade_cancelled') {
      const lines = pickTradeNotaryLines('cancelled');
      if (showSnezhok) saySnezhok(lines.snezhok, 3800);
      if (showUgolyok) sayUgolyok(lines.ugolyok, 4000);
    }
  }, [event, showSnezhok, showUgolyok, prefersReducedMotion, saySnezhok, sayUgolyok]);

  // 24 FPS animation loop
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

        if (showSnezhok) {
          const cur = snezhokMoodRef.current;
          if (cur.mood !== 'sit' && cur.durationMs > 0 && stepped - cur.startMs >= cur.durationMs) {
            snezhokMoodRef.current = { mood: 'sit', startMs: stepped, durationMs: 0 };
          }
          const active = snezhokMoodRef.current;
          const sf = sampleNotaryFrame(
            frameIndex,
            active.mood,
            stepped - active.startMs,
            prefersReducedMotion
          );
          snezhokFrameRef.current = sf;
          if (snezhokWrapRef.current) {
            snezhokWrapRef.current.style.transform = `translate3d(${sf.bodyOffsetX.toFixed(1)}px, ${sf.bodyOffsetY.toFixed(1)}px, 0) rotate(${sf.bodyRotateDeg.toFixed(2)}deg) scale(${sf.bodyScaleX.toFixed(3)}, ${sf.bodyScaleY.toFixed(3)})`;
          }
        }

        if (showUgolyok) {
          const cur = ugolyokMoodRef.current;
          if (cur.mood !== 'sit' && cur.durationMs > 0 && stepped - cur.startMs >= cur.durationMs) {
            ugolyokMoodRef.current = { mood: 'sit', startMs: stepped, durationMs: 0 };
          }
          const active = ugolyokMoodRef.current;
          const uf = sampleNotaryFrame(
            frameIndex + 28,
            active.mood,
            stepped - active.startMs,
            prefersReducedMotion
          );
          ugolyokFrameRef.current = uf;
          if (ugolyokWrapRef.current) {
            ugolyokWrapRef.current.style.transform = `translate3d(${uf.bodyOffsetX.toFixed(1)}px, ${uf.bodyOffsetY.toFixed(1)}px, 0) rotate(${uf.bodyRotateDeg.toFixed(2)}deg) scale(${uf.bodyScaleX.toFixed(3)}, ${uf.bodyScaleY.toFixed(3)})`;
          }
        }
      }

      if (!prefersReducedMotion && !document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    tick(performance.now());
    if (!prefersReducedMotion) rafId = window.requestAnimationFrame(tick);
    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [showSnezhok, showUgolyok, prefersReducedMotion]);

  if (!showSnezhok && !showUgolyok) return null;

  // Parabolic arc offsets for exchanged glowing parcels flying between Snezhok & Ugolyok on trade acceptance
  const arcLift = tossProgress !== null ? -Math.sin(Math.PI * tossProgress) * 44 : 0;

  return (
    <div
      className="pointer-events-none select-none absolute inset-x-4 sm:inset-x-6 top-0 z-20 flex items-end justify-between"
      style={{ transform: `translateY(calc(-100% + ${seatDropPx}px))` }}
    >
      {/* Animated flying parcel orbs exchanged on trade acceptance */}
      {tossProgress !== null && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-12 bottom-6 h-12"
        >
          <span
            className="absolute top-1/2 w-3.5 h-3.5 rounded-full bg-[#FDE68A] shadow-[0_0_14px_rgba(251,191,36,0.95)]"
            style={{
              left: `${(tossProgress * 100).toFixed(1)}%`,
              transform: `translate(-50%, ${arcLift.toFixed(1)}px)`,
            }}
          />
          <span
            className="absolute top-1/2 w-3 h-3 rounded-full bg-[#FDA4AF] shadow-[0_0_12px_rgba(251,113,133,0.95)]"
            style={{
              left: `${((1 - tossProgress) * 100).toFixed(1)}%`,
              transform: `translate(-50%, ${(arcLift * 0.72).toFixed(1)}px)`,
            }}
          />
        </div>
      )}

      {/* Snezhok (left): sender's advocate */}
      <div className="relative">
        {showSnezhok && (
          <>
            <div ref={snezhokWrapRef} className="will-change-transform origin-bottom">
              <button
                type="button"
                onClick={() => {
                  snezhokMoodRef.current = {
                    mood: 'click',
                    startMs: performance.now(),
                    durationMs: 420,
                  };
                  saySnezhok(pickShopClickLine('snezhok', 'trades', lastSnezhokLineRef.current));
                }}
                aria-label="Пообщаться со Снежком в обменах"
                title="Снежок — курьер обменов"
                className="pointer-events-auto cursor-pointer block bg-transparent border-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 rounded-full"
              >
                <SnezhokMascotCanvas
                  frameRef={snezhokFrameRef}
                  facingLeft={false}
                  sizePx={sizePx}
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
                className="pointer-events-none absolute bottom-full left-0 mb-1.5 w-max max-w-[210px] rounded-xl border border-[#D4A853]/45 bg-[#14100C]/95 px-2.5 py-1.5 text-[11px] leading-snug text-[#F7EFD9] shadow-xl backdrop-blur-md"
              >
                <span className="block text-[9px] font-semibold text-[#E5BC6B] mb-0.5">Снежок</span>
                <span>{snezhokBubble.text}</span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Ugolyok (right): deal notary */}
      <div className="relative">
        {showUgolyok && (
          <>
            <div ref={ugolyokWrapRef} className="will-change-transform origin-bottom">
              <button
                type="button"
                onClick={() => {
                  ugolyokMoodRef.current = {
                    mood: 'click',
                    startMs: performance.now(),
                    durationMs: 420,
                  };
                  sayUgolyok(pickShopClickLine('ugolyok', 'trades', lastUgolyokLineRef.current));
                }}
                aria-label="Пообщаться с Угольком в обменах"
                title="Уголёк — нотариус сделок"
                className="pointer-events-auto cursor-pointer block bg-transparent border-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FB7185]/70 rounded-full"
              >
                <SnezhokMascotCanvas
                  frameRef={ugolyokFrameRef}
                  facingLeft={true}
                  sizePx={sizePx}
                  cacheKey="ugolyok_v2"
                  spriteUrls={UGOLYOK_V2_MASCOT_SPRITE_URLS}
                />
              </button>
            </div>
            {ugolyokBubble && (
              <div
                key={ugolyokBubble.id}
                role="status"
                aria-live="polite"
                className="pointer-events-none absolute bottom-full right-0 mb-1.5 w-max max-w-[215px] rounded-xl border border-[#FB7185]/45 bg-[#1B0D12]/95 px-2.5 py-1.5 text-[11px] leading-snug text-[#FFE4E6] shadow-xl backdrop-blur-md"
              >
                <span className="block text-[9px] font-semibold text-[#FDA4AF] mb-0.5">Уголёк</span>
                <span>{ugolyokBubble.text}</span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
