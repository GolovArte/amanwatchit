import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MASCOT_FRAME_MS,
  MASCOT_SPRITE_URLS,
  computeParabolicArcPoint,
  quantizeMsTo24Fps,
  scaleMascotDurationMs,
  type MascotSpritePose,
} from '../mascot/mascotTypes';
import type { MascotAnimFrame } from '../mascot/mascotAnimator';
import { SnezhokMascotCanvas, preloadMascotSpritesFor } from '../mascot/SnezhokMascotCanvas';
import { useMascotEnabled } from '../mascot/useMascotEnabled';
import { useNyQuest } from '../nyQuest/NyQuestProvider';
import type { ShopItemDTO } from '../../types';
import {
  computeShopCardPerchAnchor,
  isHighlightedShopItem,
  pickNextShopCardId,
  pickPurchaseCelebrationLines,
  pickShopClickLine,
  pickShopHoverWhisper,
  type ShopCardAnchor,
  type ShopMascotEvent,
} from './shopMascotLogic';

export interface ShopCatalogSnezhokOverlayProps {
  containerRef: React.RefObject<HTMLElement | null>;
  items: readonly ShopItemDTO[];
  availableBalance: number;
  event: ShopMascotEvent | null;
}

type SnezhokShopAction = 'sit' | 'jump' | 'wave' | 'cheer' | 'click';

const INITIAL_FRAME: MascotAnimFrame = {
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

function sampleSnezhokCardFrame(
  frameIndex: number,
  action: SnezhokShopAction,
  elapsedMs: number,
  durationMs: number,
  reducedMotion: boolean,
  jumpTiltDeg: number
): MascotAnimFrame {
  if (action === 'jump' && durationMs > 0) {
    const p = Math.max(0, Math.min(1, elapsedMs / durationMs));
    if (p < 0.16) {
      const sq = Math.sin((p / 0.16) * Math.PI);
      return {
        ...INITIAL_FRAME,
        pose: 'crouch',
        frameIndex,
        seatAnchorRatio: 0.96,
        bodyOffsetY: sq * 3,
        bodyScaleX: 1 + sq * 0.11,
        bodyScaleY: 1 - sq * 0.11,
      };
    }
    if (p > 0.86) {
      const t = (p - 0.86) / 0.14;
      return {
        ...INITIAL_FRAME,
        pose: 'crouch',
        frameIndex,
        seatAnchorRatio: 0.96,
        bodyScaleX: 1 + t * 0.08,
        bodyScaleY: 1 - t * 0.08,
      };
    }
    return {
      ...INITIAL_FRAME,
      pose: 'jump_air',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyRotateDeg: jumpTiltDeg,
      bodyScaleX: 0.96,
      bodyScaleY: 1.06,
    };
  }

  if (reducedMotion) {
    const pose: MascotSpritePose =
      action === 'wave' || action === 'cheer' ? 'sign_a' : 'sit_b';
    return {
      ...INITIAL_FRAME,
      pose,
      frameIndex,
      seatAnchorRatio: action === 'sit' ? 0.64 : 0.96,
    };
  }

  if (action === 'cheer') {
    const hop = Math.abs(Math.sin((elapsedMs / 380) * Math.PI));
    return {
      ...INITIAL_FRAME,
      pose: hop > 0.35 ? 'jump_air' : 'sign_a',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyOffsetY: -hop * 14,
      bodyScaleX: 1 - hop * 0.05,
      bodyScaleY: 1 + hop * 0.08,
      bodyRotateDeg: Math.sin(frameIndex * 0.35) * 4,
    };
  }

  if (action === 'wave') {
    return {
      ...INITIAL_FRAME,
      pose: Math.floor(frameIndex / 10) % 2 === 0 ? 'sign_a' : 'sign_b',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyOffsetY: Math.sin(frameIndex * 0.25) * 2,
      bodyRotateDeg: Math.sin(frameIndex * 0.25) * 3.5,
    };
  }

  const cycle = 96;
  const f = frameIndex % cycle;
  const rad = (f / cycle) * Math.PI * 2;
  const breathe = Math.sin(rad);
  let clickY = 0;
  let clickSx = 1;
  let clickSy = 1;
  if (action === 'click' && durationMs > 0) {
    const p = Math.min(1, elapsedMs / durationMs);
    const bounce = Math.sin(Math.PI * p);
    clickY = -bounce * 10;
    clickSy = 1 + bounce * 0.1;
    clickSx = 1 - bounce * 0.06;
  }

  return {
    pose: f >= 54 && f < 80 ? 'sit_a' : 'sit_b',
    frameIndex,
    seatAnchorRatio: 0.64,
    sitLegSwingDeg: Math.sin(rad * 2) * 5,
    sitUpperTiltDeg: Math.sin(rad) * 1.4,
    bodyOffsetX: 0,
    bodyOffsetY: clickY,
    bodyRotateDeg: 0,
    bodyScaleX: clickSx * (1 - breathe * 0.01),
    bodyScaleY: clickSy * (1 + breathe * 0.014),
  };
}

/**
 * Snezhok exploring the Shop storefront: sits on top edges of product cards,
 * hops along parabolic arcs between items, enthusiastically waves on rare/income lots,
 * and reacts when hovering cards or completing purchases.
 */
export const ShopCatalogSnezhokOverlay: React.FC<ShopCatalogSnezhokOverlayProps> = ({
  containerRef,
  items,
  availableBalance,
  event,
}) => {
  const { snezhokEnabled, prefersReducedMotion, isDesktop } = useMascotEnabled();
  const { snezhokMissing } = useNyQuest();

  const showSnezhok = snezhokEnabled && !snezhokMissing && items.length > 0;
  const sizePx = isDesktop ? 72 : 58;

  const [containerWidth, setContainerWidth] = useState(0);
  const [facingLeft, setFacingLeft] = useState(false);
  const [bubble, setBubble] = useState<{ id: number; text: string } | null>(null);
  const [staticPoseKey, setStaticPoseKey] = useState(0);
  const [ready, setReady] = useState(false);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<MascotAnimFrame>({ ...INITIAL_FRAME });
  const posRef = useRef<ShopCardAnchor>({ x: 0, y: 0, facingLeft: false });
  const cardIdRef = useRef<string | null>(null);
  const sideRef = useRef<'left' | 'right'>('right');

  const actionRef = useRef<{
    kind: SnezhokShopAction;
    startMs: number;
    durationMs: number;
    fromX?: number;
    fromY?: number;
    toX?: number;
    toY?: number;
    targetCardId?: string;
    targetSide?: 'left' | 'right';
    afterJump?: 'sit' | 'wave';
  }>({ kind: 'sit', startMs: 0, durationMs: 0 });

  const bubbleSeqRef = useRef(0);
  const bubbleTimerRef = useRef<number | null>(null);
  const lastLineRef = useRef<string | null>(null);
  const lastEventSeqRef = useRef(0);

  const itemsRef = useRef(items);
  itemsRef.current = items;

  const highlightedIds = useMemo(
    () => items.filter((it) => isHighlightedShopItem(it)).map((it) => it.id),
    [items]
  );
  const highlightedIdsRef = useRef(highlightedIds);
  highlightedIdsRef.current = highlightedIds;

  const itemIdsKey = useMemo(() => items.map((it) => it.id).join(','), [items]);

  const say = useCallback((text: string, durationMs = 4000) => {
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

  useEffect(() => {
    if (showSnezhok) {
      preloadMascotSpritesFor('snezhok', MASCOT_SPRITE_URLS);
    }
  }, [showSnezhok]);

  useEffect(() => {
    return () => {
      if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !showSnezhok) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      setContainerWidth((prev) => (Math.abs(prev - w) > 1 ? w : prev));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [containerRef, showSnezhok]);

  const getCardAnchor = useCallback(
    (itemId: string, preferSide: 'left' | 'right' = 'right'): ShopCardAnchor | null => {
      const container = containerRef.current;
      if (!container) return null;
      const card = container.querySelector<HTMLElement>(`[data-shop-card-id="${itemId}"]`);
      if (!card) return null;
      const cRect = container.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      if (cRect.width < 100 || cardRect.width < 40) return null;
      return computeShopCardPerchAnchor(cardRect, cRect, sizePx, preferSide);
    },
    [containerRef, sizePx]
  );

  const jumpToCard = useCallback(
    (
      targetId: string,
      options?: { afterJump?: 'sit' | 'wave'; preferSide?: 'left' | 'right' }
    ) => {
      const side = options?.preferSide ?? (Math.random() < 0.5 ? 'left' : 'right');
      const targetAnchor = getCardAnchor(targetId, side);
      if (!targetAnchor) return;

      const cur = posRef.current;
      const fromX = cur.x > 0 ? cur.x : targetAnchor.x;
      const fromY = cur.y > 0 ? cur.y : targetAnchor.y;

      cardIdRef.current = targetId;
      sideRef.current = side;

      const dist = Math.hypot(targetAnchor.x - fromX, targetAnchor.y - fromY);
      if (prefersReducedMotion || dist < 10) {
        posRef.current = targetAnchor;
        setFacingLeft(targetAnchor.facingLeft);
        actionRef.current = {
          kind: options?.afterJump === 'wave' ? 'wave' : 'sit',
          startMs: performance.now(),
          durationMs: options?.afterJump === 'wave' ? 2800 : 0,
        };
        setReady(true);
        setStaticPoseKey((k) => k + 1);
        return;
      }

      setFacingLeft(targetAnchor.x < fromX);
      actionRef.current = {
        kind: 'jump',
        startMs: performance.now(),
        durationMs: scaleMascotDurationMs(Math.min(680, Math.max(400, Math.round(dist * 0.72)))),
        fromX,
        fromY,
        toX: targetAnchor.x,
        toY: targetAnchor.y,
        targetCardId: targetId,
        targetSide: side,
        afterJump: options?.afterJump ?? 'sit',
      };
      setReady(true);
    },
    [getCardAnchor, prefersReducedMotion]
  );

  // Initial card placement when items load or resize
  useEffect(() => {
    if (!showSnezhok || containerWidth <= 0) return;
    const allIds = itemsRef.current.map((it) => it.id);
    if (allIds.length === 0) return;
    if (!cardIdRef.current || !allIds.includes(cardIdRef.current)) {
      const startId = pickNextShopCardId(allIds, null, highlightedIdsRef.current) ?? allIds[0];
      const anchor = getCardAnchor(startId, 'right');
      if (anchor) {
        cardIdRef.current = startId;
        sideRef.current = 'right';
        posRef.current = anchor;
        setFacingLeft(anchor.facingLeft);
        setReady(true);
      }
    }
  }, [showSnezhok, containerWidth, itemIdsKey, getCardAnchor]);

  // Periodic exploration hops across visible storefront cards
  useEffect(() => {
    if (!showSnezhok || prefersReducedMotion || items.length <= 1) return;

    const timer = window.setInterval(() => {
      if (document.hidden) return;
      if (actionRef.current.kind !== 'sit') return;

      const container = containerRef.current;
      if (!container) return;
      // Prefer cards currently visible in the viewport so Snezhok stays near the user
      const visibleIds: string[] = [];
      for (const it of itemsRef.current) {
        const el = container.querySelector<HTMLElement>(`[data-shop-card-id="${it.id}"]`);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.top >= 48 && r.bottom <= window.innerHeight + 120) {
          visibleIds.push(it.id);
        }
      }
      const pool = visibleIds.length > 0 ? visibleIds : itemsRef.current.map((it) => it.id);
      const nextId = pickNextShopCardId(pool, cardIdRef.current, highlightedIdsRef.current);
      if (nextId) {
        const isRare = highlightedIdsRef.current.includes(nextId);
        jumpToCard(nextId, { afterJump: isRare ? 'wave' : 'sit' });
      }
    }, 10500);

    return () => window.clearInterval(timer);
  }, [showSnezhok, prefersReducedMotion, items.length, containerRef, jumpToCard]);

  // React to hovered cards & purchase celebrations
  useEffect(() => {
    if (!showSnezhok || !event || event.seq === lastEventSeqRef.current) return;
    lastEventSeqRef.current = event.seq;
    const now = performance.now();

    if (event.type === 'hover_item') {
      const whisper = pickShopHoverWhisper(event.item, availableBalance);
      const isHighlight = isHighlightedShopItem({
        daily_passive_bonus: event.item.daily_passive_bonus,
        stock_remaining: event.item.stock_remaining,
        max_per_user: event.item.max_per_user,
        price: event.item.price,
        stock_sold_out: Boolean(event.item.stock_sold_out),
        max_reached: Boolean(event.item.max_reached),
      });
      if (cardIdRef.current !== event.item.id) {
        jumpToCard(event.item.id, { afterJump: isHighlight ? 'wave' : 'sit' });
      } else if (isHighlight) {
        actionRef.current = { kind: 'wave', startMs: now, durationMs: 2600 };
      }
      if (whisper && whisper.who === 'snezhok') {
        say(whisper.text, 3500);
      }
      return;
    }

    if (event.type === 'purchase_success') {
      const { snezhok } = pickPurchaseCelebrationLines(
        event.itemName,
        event.spentCoins,
        event.dailyPassiveBonus
      );
      actionRef.current = { kind: 'cheer', startMs: now, durationMs: 2800 };
      say(snezhok, 4400);
      setStaticPoseKey((k) => k + 1);
    }
  }, [showSnezhok, event, availableBalance, jumpToCard, say]);

  // 24 FPS animation loop
  useEffect(() => {
    if (!showSnezhok || !ready) return;
    let rafId = 0;
    let lastStepped = -1;
    let disposed = false;

    const tick = (nowMs: number) => {
      if (disposed) return;
      const stepped = quantizeMsTo24Fps(nowMs);
      if (stepped !== lastStepped) {
        lastStepped = stepped;
        const frameIndex = Math.floor(stepped / MASCOT_FRAME_MS);
        const act = actionRef.current;
        let pos = posRef.current;
        let tiltDeg = 0;

        if (act.kind === 'jump' && act.durationMs > 0) {
          const p = Math.min(1, (stepped - act.startMs) / act.durationMs);
          const arc = computeParabolicArcPoint(
            act.fromX ?? pos.x,
            act.fromY ?? pos.y,
            act.toX ?? pos.x,
            act.toY ?? pos.y,
            p,
            56
          );
          pos = {
            x: arc.x,
            y: arc.y,
            facingLeft: (act.toX ?? pos.x) < (act.fromX ?? pos.x),
          };
          tiltDeg = arc.tiltDeg;
          posRef.current = pos;

          if (p >= 1) {
            const landed =
              act.targetCardId
                ? getCardAnchor(act.targetCardId, act.targetSide ?? 'right')
                : null;
            if (landed) {
              pos = landed;
              posRef.current = landed;
              setFacingLeft(landed.facingLeft);
            }
            actionRef.current =
              act.afterJump === 'wave'
                ? { kind: 'wave', startMs: stepped, durationMs: 2600 }
                : { kind: 'sit', startMs: stepped, durationMs: 0 };
          }
        } else {
          if (cardIdRef.current) {
            const live = getCardAnchor(cardIdRef.current, sideRef.current);
            if (live) {
              pos = live;
              posRef.current = live;
            }
          }
          if (
            act.kind !== 'sit' &&
            act.durationMs > 0 &&
            stepped - act.startMs >= act.durationMs
          ) {
            actionRef.current = { kind: 'sit', startMs: stepped, durationMs: 0 };
          }
        }

        const currentAct = actionRef.current;
        const frame = sampleSnezhokCardFrame(
          frameIndex,
          currentAct.kind,
          stepped - currentAct.startMs,
          currentAct.durationMs,
          prefersReducedMotion,
          tiltDeg
        );
        frameRef.current = frame;

        if (wrapRef.current) {
          wrapRef.current.style.transform = `translate3d(${Math.round(pos.x + frame.bodyOffsetX)}px, ${Math.round(pos.y + frame.bodyOffsetY)}px, 0) translate(-50%, -100%) rotate(${frame.bodyRotateDeg.toFixed(2)}deg) scale(${frame.bodyScaleX.toFixed(3)}, ${frame.bodyScaleY.toFixed(3)})`;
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
  }, [showSnezhok, ready, prefersReducedMotion, getCardAnchor]);

  if (!showSnezhok || !ready) return null;

  const bubbleAlignClass =
    containerWidth > 0 && posRef.current.x < containerWidth * 0.24
      ? 'left-0 translate-x-0'
      : containerWidth > 0 && posRef.current.x > containerWidth * 0.76
        ? 'right-0 translate-x-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <div className="pointer-events-none select-none absolute inset-0 z-20 overflow-visible">
      <div
        ref={wrapRef}
        style={{
          left: 0,
          top: 0,
          transform: `translate3d(${posRef.current.x}px, ${posRef.current.y}px, 0) translate(-50%, -100%)`,
          transformOrigin: '50% 100%',
        }}
        className="absolute will-change-transform"
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            actionRef.current = { kind: 'click', startMs: performance.now(), durationMs: 420 };
            const currentItem = itemsRef.current.find((it) => it.id === cardIdRef.current);
            if (currentItem && Math.random() < 0.55) {
              say(
                `Присматриваю «${currentItem.name}»! ${
                  currentItem.daily_passive_bonus > 0
                    ? `+${currentItem.daily_passive_bonus} Е каждый день!`
                    : 'Красивая вещь!'
                }`,
                4200
              );
            } else {
              say(pickShopClickLine('snezhok', 'shop', lastLineRef.current), 4100);
            }
          }}
          aria-label="Пообщаться со Снежком на витрине"
          title="Снежок осматривает витрину"
          className="pointer-events-auto cursor-pointer block bg-transparent border-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 rounded-full"
        >
          <SnezhokMascotCanvas
            frameRef={frameRef}
            facingLeft={facingLeft}
            sizePx={sizePx}
            staticPoseKey={staticPoseKey}
            cacheKey="snezhok"
            spriteUrls={MASCOT_SPRITE_URLS}
          />
        </button>

        {bubble && (
          <div
            key={bubble.id}
            role="status"
            aria-live="polite"
            className={`pointer-events-none absolute bottom-full ${bubbleAlignClass} mb-1.5 w-max max-w-[205px] rounded-xl border border-[#D4A853]/45 bg-[#14100C]/95 px-2.5 py-1.5 text-[11px] leading-snug text-[#F7EFD9] shadow-[0_10px_24px_rgba(0,0,0,0.72)] backdrop-blur-md`}
          >
            <span className="block text-[9px] font-semibold text-[#E5BC6B] mb-0.5">Снежок</span>
            <span>{bubble.text}</span>
          </div>
        )}
      </div>
    </div>
  );
};
