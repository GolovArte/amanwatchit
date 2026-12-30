import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  MASCOT_FRAME_MS,
  MASCOT_SIT_SEAT_DROP_RATIO,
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
  pickPurchaseCelebrationLines,
  pickSellReactionLines,
  pickShopClickLine,
  pickShopHoverWhisper,
  type ShopMascotEvent,
  type ShopMascotTab,
} from './shopMascotLogic';

export interface ShopBalanceUgolyokPerchProps {
  activeTab: ShopMascotTab;
  availableBalance: number;
  event: ShopMascotEvent | null;
}

type UgolyokMood = 'sit' | 'warn' | 'stamp' | 'approve' | 'click';

interface SparkDot {
  id: number;
  x: number;
  y: number;
  dx: number;
  size: number;
}

const BASE_FRAME: MascotAnimFrame = {
  pose: 'lean_a',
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

function sampleUgolyokHeaderFrame(
  frameIndex: number,
  mood: UgolyokMood,
  elapsedMs: number,
  durationMs: number,
  reducedMotion: boolean,
  crying: boolean
): MascotAnimFrame {
  if (crying) {
    const shiver = reducedMotion ? 0 : Math.sin(frameIndex * 0.45) * 1.4;
    return {
      ...BASE_FRAME,
      pose: 'sit_a',
      frameIndex,
      seatAnchorRatio: 0.64,
      sitLegSwingDeg: reducedMotion ? 0 : Math.sin(frameIndex * 0.14) * 2,
      bodyOffsetX: shiver,
      bodyRotateDeg: shiver * 0.6,
    };
  }

  if (reducedMotion) {
    const pose: MascotSpritePose =
      mood === 'stamp'
        ? 'sign_a'
        : mood === 'warn'
          ? 'stumble'
          : mood === 'approve'
            ? 'lean_a'
            : 'sit_b';
    return {
      ...BASE_FRAME,
      pose,
      frameIndex,
      seatAnchorRatio: mood === 'sit' ? 0.64 : 0.96,
    };
  }

  if (mood === 'stamp') {
    const p = Math.min(1, elapsedMs / Math.max(1, durationMs));
    const pop = p < 0.25 ? Math.sin((p / 0.25) * Math.PI) : 0;
    return {
      ...BASE_FRAME,
      pose: Math.floor(frameIndex / 10) % 2 === 0 ? 'sign_a' : 'sign_b',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyOffsetY: -pop * 11,
      bodyScaleX: 1 + pop * 0.08,
      bodyScaleY: 1 + pop * 0.09,
      bodyRotateDeg: Math.sin(frameIndex * 0.25) * 2.5,
    };
  }

  if (mood === 'warn') {
    const shake = elapsedMs < 720 ? Math.sin((elapsedMs / 180) * Math.PI) * 3.4 : 0;
    return {
      ...BASE_FRAME,
      pose: elapsedMs < 550 ? 'stumble' : 'lean_b',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyOffsetX: shake,
      bodyRotateDeg: shake * 1.1,
    };
  }

  if (mood === 'approve') {
    const nod = elapsedMs < 520 ? Math.sin((elapsedMs / 260) * Math.PI) * 3.2 : 0;
    return {
      ...BASE_FRAME,
      pose: Math.floor(frameIndex / 14) % 2 === 0 ? 'lean_a' : 'lean_b',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyRotateDeg: nod,
      bodyOffsetY: Math.abs(nod) * 0.35,
    };
  }

  const cycle = 96;
  const f = frameIndex % cycle;
  const rad = (f / cycle) * Math.PI * 2;
  const breathe = Math.sin(rad);

  let clickOffsetY = 0;
  let clickScaleX = 1;
  let clickScaleY = 1;
  if (mood === 'click' && durationMs > 0) {
    const p = Math.min(1, elapsedMs / durationMs);
    const bounce = Math.sin(Math.PI * p);
    clickOffsetY = -bounce * 10;
    clickScaleY = 1 + bounce * 0.1;
    clickScaleX = 1 - bounce * 0.06;
  }

  return {
    pose: f >= 56 && f < 82 ? 'sit_a' : 'sit_b',
    frameIndex,
    seatAnchorRatio: 0.64,
    sitLegSwingDeg: Math.sin(rad * 2) * 4.5,
    sitUpperTiltDeg: Math.sin(rad) * 1.3,
    bodyOffsetX: 0,
    bodyOffsetY: clickOffsetY,
    bodyRotateDeg: 0,
    bodyScaleX: clickScaleX * (1 - breathe * 0.01),
    bodyScaleY: clickScaleY * (1 + breathe * 0.014),
  };
}

/**
 * Ugolyok sitting on top of the "Ваш баланс" card in the Shop header as the deal expert.
 * Reacts to insufficient coins, passive income items, purchases (with a golden spark burst),
 * sales, passive bonus claims, and direct clicks.
 */
export const ShopBalanceUgolyokPerch: React.FC<ShopBalanceUgolyokPerchProps> = ({
  activeTab,
  availableBalance,
  event,
}) => {
  const {
    enabled: anyMascotEnabled,
    ugolyokEnabled,
    prefersReducedMotion,
    isDesktop,
  } = useMascotEnabled();
  const { unlocked: ugolyokUnlocked } = useUgolyokUnlocked();
  const { ugolyokCrying, collectedCount, requiredClues } = useNyQuest();

  const showUgolyok =
    (ugolyokUnlocked || ugolyokCrying) &&
    (ugolyokCrying ? anyMascotEnabled : ugolyokEnabled);

  const sizePx = isDesktop ? 72 : 60;
  const seatDropPx = Math.round(sizePx * MASCOT_SIT_SEAT_DROP_RATIO);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<MascotAnimFrame>({ ...BASE_FRAME });
  const moodRef = useRef<{ mood: UgolyokMood; startMs: number; durationMs: number }>({
    mood: 'sit',
    startMs: 0,
    durationMs: 0,
  });

  const [bubble, setBubble] = useState<{ id: number; text: string } | null>(null);
  const [sparks, setSparks] = useState<SparkDot[]>([]);
  const [staticPoseKey, setStaticPoseKey] = useState(0);

  const bubbleSeqRef = useRef(0);
  const sparkSeqRef = useRef(0);
  const bubbleTimerRef = useRef<number | null>(null);
  const lastLineRef = useRef<string | null>(null);
  const lastEventSeqRef = useRef<number>(0);

  const say = useCallback((text: string, durationMs = 4200) => {
    if (!text) return;
    lastLineRef.current = text;
    if (bubbleTimerRef.current !== null) {
      window.clearTimeout(bubbleTimerRef.current);
    }
    setBubble({ id: ++bubbleSeqRef.current, text });
    bubbleTimerRef.current = window.setTimeout(() => {
      setBubble(null);
      bubbleTimerRef.current = null;
    }, durationMs);
  }, []);

  const spawnSparks = useCallback(
    (count = 6) => {
      if (prefersReducedMotion) return;
      const created: SparkDot[] = Array.from({ length: count }).map((_, i) => ({
        id: ++sparkSeqRef.current,
        x: 34 + (Math.random() - 0.5) * 30,
        y: 26 + (Math.random() - 0.5) * 18,
        dx: (i - count / 2) * 8 + (Math.random() - 0.5) * 14,
        size: 4 + Math.floor(Math.random() * 4),
      }));
      setSparks((prev) => [...prev.slice(-10), ...created]);
      window.setTimeout(() => {
        const ids = new Set(created.map((s) => s.id));
        setSparks((prev) => prev.filter((s) => !ids.has(s.id)));
      }, 1050);
    },
    [prefersReducedMotion]
  );

  useEffect(() => {
    if (showUgolyok) {
      preloadMascotSpritesFor('ugolyok_v2', UGOLYOK_V2_MASCOT_SPRITE_URLS);
    }
  }, [showUgolyok]);

  useEffect(() => {
    return () => {
      if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
    };
  }, []);

  // React to shop-wide events
  useEffect(() => {
    if (!showUgolyok || ugolyokCrying || !event || event.seq === lastEventSeqRef.current) {
      return;
    }
    lastEventSeqRef.current = event.seq;
    const now = performance.now();

    if (event.type === 'hover_item') {
      const whisper = pickShopHoverWhisper(event.item, availableBalance);
      if (whisper && whisper.who === 'ugolyok') {
        moodRef.current = {
          mood: whisper.mood === 'warn' ? 'warn' : 'approve',
          startMs: now,
          durationMs: 2600,
        };
        say(whisper.text, 3400);
        setStaticPoseKey((k) => k + 1);
      }
      return;
    }

    if (event.type === 'purchase_success') {
      const { ugolyok } = pickPurchaseCelebrationLines(
        event.itemName,
        event.spentCoins,
        event.dailyPassiveBonus
      );
      moodRef.current = { mood: 'stamp', startMs: now, durationMs: 3200 };
      spawnSparks(7);
      say(ugolyok, 4600);
      setStaticPoseKey((k) => k + 1);
      return;
    }

    if (event.type === 'sell_success') {
      const { ugolyok } = pickSellReactionLines(
        event.itemName,
        event.quantity,
        event.earnedCoins
      );
      moodRef.current = { mood: 'approve', startMs: now, durationMs: 2800 };
      spawnSparks(5);
      say(ugolyok, 4400);
      setStaticPoseKey((k) => k + 1);
      return;
    }

    if (event.type === 'claim_passive') {
      moodRef.current = { mood: 'stamp', startMs: now, durationMs: 2800 };
      spawnSparks(6);
      say(
        `+${event.amount.toLocaleString('ru-RU')} Е пассивного дохода зачислены. Вот как работают деньги.`,
        4400
      );
      setStaticPoseKey((k) => k + 1);
      return;
    }

    if (event.type === 'use_item') {
      moodRef.current = { mood: 'approve', startMs: now, durationMs: 2200 };
      say(
        event.isCosmetic
          ? `«${event.itemName}» — недурной штрих к образу.`
          : `«${event.itemName}» пущен в дело.`,
        3600
      );
      setStaticPoseKey((k) => k + 1);
    }
  }, [showUgolyok, ugolyokCrying, event, availableBalance, say, spawnSparks]);

  // 24 FPS animation loop
  useEffect(() => {
    if (!showUgolyok) return;
    let rafId = 0;
    let lastStepped = -1;
    let disposed = false;

    const tick = (nowMs: number) => {
      if (disposed) return;
      const stepped = quantizeMsTo24Fps(nowMs);
      if (stepped !== lastStepped) {
        lastStepped = stepped;
        const frameIndex = Math.floor(stepped / MASCOT_FRAME_MS);
        const cur = moodRef.current;
        const elapsed = stepped - cur.startMs;
        if (cur.mood !== 'sit' && cur.durationMs > 0 && elapsed >= cur.durationMs) {
          moodRef.current = { mood: 'sit', startMs: stepped, durationMs: 0 };
        }
        const active = moodRef.current;
        const frame = sampleUgolyokHeaderFrame(
          frameIndex,
          active.mood,
          stepped - active.startMs,
          active.durationMs,
          prefersReducedMotion,
          ugolyokCrying
        );
        frameRef.current = frame;
        if (wrapRef.current) {
          wrapRef.current.style.transform = `translate3d(${frame.bodyOffsetX.toFixed(1)}px, ${frame.bodyOffsetY.toFixed(1)}px, 0) rotate(${frame.bodyRotateDeg.toFixed(2)}deg) scale(${frame.bodyScaleX.toFixed(3)}, ${frame.bodyScaleY.toFixed(3)})`;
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
  }, [showUgolyok, prefersReducedMotion, ugolyokCrying]);

  if (!showUgolyok) return null;

  return (
    <div
      className="pointer-events-none select-none absolute right-2 top-0 z-20"
      style={{ transform: `translateY(calc(-100% + ${seatDropPx}px))` }}
    >
      {/* Golden sparks on deal seal */}
      {sparks.map((spark) => (
        <span
          key={spark.id}
          aria-hidden="true"
          className="mascot-vfx-spark pointer-events-none absolute rounded-full"
          style={{
            left: `${spark.x}px`,
            top: `${spark.y}px`,
            width: `${spark.size}px`,
            height: `${spark.size}px`,
            transform: `translate3d(${spark.dx}px, 0, 0)`,
            background: 'radial-gradient(circle, #FEF08A 0%, #F59E0B 70%, transparent 100%)',
            boxShadow: '0 0 8px rgba(251, 191, 36, 0.85)',
          }}
        />
      ))}

      <div ref={wrapRef} className="will-change-transform origin-bottom">
        <button
          type="button"
          onClick={() => {
            if (ugolyokCrying) return;
            moodRef.current = { mood: 'click', startMs: performance.now(), durationMs: 420 };
            spawnSparks(4);
            say(pickShopClickLine('ugolyok', activeTab, lastLineRef.current), 4300);
          }}
          aria-label="Пообщаться с Угольком в магазине"
          title="Уголёк — эксперт по сделкам"
          className="pointer-events-auto cursor-pointer block bg-transparent border-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FB7185]/70 rounded-full"
        >
          <SnezhokMascotCanvas
            frameRef={frameRef}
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
          variant="shop"
          collectedCount={collectedCount}
          requiredClues={requiredClues}
          bubbleAlign="right"
        />
      ) : (
        bubble && (
          <div
            key={bubble.id}
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute bottom-full right-0 mb-1.5 w-max max-w-[225px] rounded-xl border border-[#FB7185]/45 bg-[#1B0D12]/95 px-2.5 py-1.5 text-[11px] leading-snug text-[#FFE4E6] shadow-[0_10px_24px_rgba(0,0,0,0.72)] backdrop-blur-md"
          >
            <span className="block text-[9px] font-semibold text-[#FDA4AF] mb-0.5">Уголёк</span>
            <span>{bubble.text}</span>
          </div>
        )
      )}
    </div>
  );
};
