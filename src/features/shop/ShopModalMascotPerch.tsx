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
import type { ShopItemCategory } from '../../types';
import {
  pickInventorySelectLine,
  pickPurchaseModalLines,
  pickSellModalLines,
  pickShopClickLine,
} from './shopMascotLogic';

const BASE_SIT: MascotAnimFrame = {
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

function sampleModalPoseFrame(
  frameIndex: number,
  mode: 'sit' | 'shock' | 'approve' | 'cheer' | 'click',
  elapsedMs: number,
  reducedMotion: boolean
): MascotAnimFrame {
  if (reducedMotion) {
    const pose: MascotSpritePose =
      mode === 'shock'
        ? 'gaze_shock'
        : mode === 'approve'
          ? 'lean_a'
          : mode === 'cheer'
            ? 'sign_a'
            : 'sit_b';
    return {
      ...BASE_SIT,
      pose,
      frameIndex,
      seatAnchorRatio: mode === 'sit' ? 0.64 : 0.96,
    };
  }

  if (mode === 'shock') {
    const shiver = Math.sin(frameIndex * 0.75) * 1.8;
    return {
      ...BASE_SIT,
      pose: frameIndex % 32 < 22 ? 'gaze_shock' : 'stumble',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyOffsetX: shiver,
      bodyRotateDeg: shiver * 1.1,
    };
  }

  if (mode === 'approve') {
    return {
      ...BASE_SIT,
      pose: Math.floor(frameIndex / 22) % 2 === 0 ? 'lean_a' : 'lean_b',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyOffsetY: Math.sin(frameIndex * 0.14) * 1.2,
    };
  }

  if (mode === 'cheer') {
    const hop = Math.abs(Math.sin(frameIndex * 0.22));
    return {
      ...BASE_SIT,
      pose: Math.floor(frameIndex / 14) % 2 === 0 ? 'sign_a' : 'sign_b',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyOffsetY: -hop * 5,
    };
  }

  const cycle = 92;
  const f = frameIndex % cycle;
  const rad = (f / cycle) * Math.PI * 2;
  const clickBounce =
    mode === 'click' && elapsedMs < 420 ? Math.sin((elapsedMs / 420) * Math.PI) : 0;

  return {
    pose: f >= 54 && f < 78 ? 'sit_a' : 'sit_b',
    frameIndex,
    seatAnchorRatio: 0.64,
    sitLegSwingDeg: Math.sin(rad * 2) * 4.5,
    sitUpperTiltDeg: Math.sin(rad) * 1.2,
    bodyOffsetX: 0,
    bodyOffsetY: -clickBounce * 10,
    bodyRotateDeg: 0,
    bodyScaleX: 1 - clickBounce * 0.06,
    bodyScaleY: 1 + clickBounce * 0.1,
  };
}

/**
 * Snezhok perched on top of the Inventory Item Inspector panel.
 * Reacts whenever the user selects a different item in the 6×N grid or visits a club member's backpack.
 */
export interface ShopInventoryInspectorSnezhokProps {
  selectedItemId: string | null;
  selectedItemName: string | null;
  selectedItemCategory: ShopItemCategory | null;
  selectedDailyPassive: number;
  isOtherUser: boolean;
  ownerUsername?: string;
  isEmptyInventory: boolean;
}

export const ShopInventoryInspectorSnezhok: React.FC<ShopInventoryInspectorSnezhokProps> = ({
  selectedItemId,
  selectedItemName,
  selectedItemCategory,
  selectedDailyPassive,
  isOtherUser,
  ownerUsername,
  isEmptyInventory,
}) => {
  const { snezhokEnabled, prefersReducedMotion, isDesktop } = useMascotEnabled();
  const { snezhokMissing } = useNyQuest();

  const showSnezhok = snezhokEnabled && !snezhokMissing;
  const sizePx = isDesktop ? 68 : 58;
  const seatDropPx = Math.round(sizePx * MASCOT_SIT_SEAT_DROP_RATIO);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<MascotAnimFrame>({ ...BASE_SIT });
  const modeRef = useRef<{ mode: 'sit' | 'click'; startMs: number }>({
    mode: 'sit',
    startMs: 0,
  });

  const [bubble, setBubble] = useState<{ id: number; text: string } | null>(null);
  const bubbleSeqRef = useRef(0);
  const bubbleTimerRef = useRef<number | null>(null);
  const lastSelectedIdRef = useRef<string | null>(null);
  const lastLineRef = useRef<string | null>(null);

  const say = useCallback((text: string, durationMs = 3800) => {
    if (!text) return;
    lastLineRef.current = text;
    if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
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

  // React to selecting a new item in the inventory grid
  useEffect(() => {
    if (!showSnezhok) return;
    const key = `${isOtherUser ? ownerUsername ?? 'other' : 'self'}:${selectedItemId ?? 'empty'}`;
    if (lastSelectedIdRef.current === null) {
      lastSelectedIdRef.current = key;
      if (isEmptyInventory) {
        say(
          isOtherUser
            ? `У ${ownerUsername ?? 'участника'} рюкзак пока пуст…`
            : 'В рюкзаке пока пусто — заглянем на витрину?',
          4200
        );
      }
      return;
    }
    if (lastSelectedIdRef.current === key) return;
    lastSelectedIdRef.current = key;

    if (selectedItemName && selectedItemCategory) {
      modeRef.current = { mode: 'click', startMs: performance.now() };
      say(
        pickInventorySelectLine(
          selectedItemName,
          selectedItemCategory,
          selectedDailyPassive,
          isOtherUser,
          ownerUsername
        ),
        3800
      );
    }
  }, [
    showSnezhok,
    selectedItemId,
    selectedItemName,
    selectedItemCategory,
    selectedDailyPassive,
    isOtherUser,
    ownerUsername,
    isEmptyInventory,
    say,
  ]);

  useEffect(() => {
    if (!showSnezhok) return;
    let rafId = 0;
    let lastStepped = -1;
    let disposed = false;

    const tick = (nowMs: number) => {
      if (disposed) return;
      const stepped = quantizeMsTo24Fps(nowMs);
      if (stepped !== lastStepped) {
        lastStepped = stepped;
        const frameIndex = Math.floor(stepped / MASCOT_FRAME_MS);
        const elapsed = stepped - modeRef.current.startMs;
        if (modeRef.current.mode === 'click' && elapsed >= 420) {
          modeRef.current = { mode: 'sit', startMs: stepped };
        }
        const frame = sampleModalPoseFrame(
          frameIndex,
          modeRef.current.mode,
          elapsed,
          prefersReducedMotion
        );
        frameRef.current = frame;
        if (wrapRef.current) {
          wrapRef.current.style.transform = `translate3d(${frame.bodyOffsetX.toFixed(1)}px, ${frame.bodyOffsetY.toFixed(1)}px, 0) scale(${frame.bodyScaleX.toFixed(3)}, ${frame.bodyScaleY.toFixed(3)})`;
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
  }, [showSnezhok, prefersReducedMotion]);

  if (!showSnezhok) return null;

  return (
    <div
      className="pointer-events-none select-none absolute right-4 top-0 z-20"
      style={{ transform: `translateY(calc(-100% + ${seatDropPx}px))` }}
    >
      <div ref={wrapRef} className="will-change-transform origin-bottom">
        <button
          type="button"
          onClick={() => {
            modeRef.current = { mode: 'click', startMs: performance.now() };
            say(pickShopClickLine('snezhok', 'inventory', lastLineRef.current), 4000);
          }}
          aria-label="Пообщаться со Снежком в инвентаре"
          title="Снежок осматривает инвентарь"
          className="pointer-events-auto cursor-pointer block bg-transparent border-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 rounded-full"
        >
          <SnezhokMascotCanvas
            frameRef={frameRef}
            facingLeft={true}
            sizePx={sizePx}
            cacheKey="snezhok"
            spriteUrls={MASCOT_SPRITE_URLS}
          />
        </button>
      </div>

      {bubble && (
        <div
          key={bubble.id}
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute bottom-full right-0 mb-1.5 w-max max-w-[215px] rounded-xl border border-[#D4A853]/45 bg-[#14100C]/95 px-2.5 py-1.5 text-[11px] leading-snug text-[#F7EFD9] shadow-[0_10px_24px_rgba(0,0,0,0.72)] backdrop-blur-md"
        >
          <span className="block text-[9px] font-semibold text-[#E5BC6B] mb-0.5">Снежок</span>
          <span>{bubble.text}</span>
        </div>
      )}
    </div>
  );
};

/**
 * Duo perched on top of PurchaseConfirmModal or SellItemModal.
 * - On Sell: Snezhok reacts with `gaze_shock` reluctant to part with the item while Ugolyok counts the coins.
 * - On Purchase: Both cheer/evaluate the deal right above the modal header.
 */
export interface ShopModalMascotPerchProps {
  mode: 'sell' | 'purchase';
  itemName: string;
  coinsAmount: number;
  canAfford?: boolean;
}

export const ShopModalMascotPerch: React.FC<ShopModalMascotPerchProps> = ({
  mode,
  itemName,
  coinsAmount,
  canAfford = true,
}) => {
  const { snezhokEnabled, ugolyokEnabled, prefersReducedMotion, isDesktop } = useMascotEnabled();
  const { unlocked: ugolyokUnlocked } = useUgolyokUnlocked();
  const { snezhokMissing, ugolyokCrying } = useNyQuest();

  const showSnezhok = snezhokEnabled && !snezhokMissing;
  const showUgolyok = ugolyokEnabled && ugolyokUnlocked && !ugolyokCrying;

  const sizePx = isDesktop ? 70 : 58;
  const snezhokFrameRef = useRef<MascotAnimFrame>({ ...BASE_SIT });
  const ugolyokFrameRef = useRef<MascotAnimFrame>({ ...BASE_SIT });
  const snezhokWrapRef = useRef<HTMLDivElement | null>(null);
  const ugolyokWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (showSnezhok) preloadMascotSpritesFor('snezhok', MASCOT_SPRITE_URLS);
    if (showUgolyok) preloadMascotSpritesFor('ugolyok_v2', UGOLYOK_V2_MASCOT_SPRITE_URLS);
  }, [showSnezhok, showUgolyok]);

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
          const sMode = mode === 'sell' ? 'shock' : canAfford ? 'cheer' : 'shock';
          const sf = sampleModalPoseFrame(frameIndex, sMode, stepped, prefersReducedMotion);
          snezhokFrameRef.current = sf;
          if (snezhokWrapRef.current) {
            snezhokWrapRef.current.style.transform = `translate3d(${sf.bodyOffsetX.toFixed(1)}px, ${sf.bodyOffsetY.toFixed(1)}px, 0) rotate(${sf.bodyRotateDeg.toFixed(2)}deg)`;
          }
        }

        if (showUgolyok) {
          const uMode = mode === 'sell' ? 'approve' : canAfford ? 'approve' : 'shock';
          const uf = sampleModalPoseFrame(frameIndex + 20, uMode, stepped, prefersReducedMotion);
          ugolyokFrameRef.current = uf;
          if (ugolyokWrapRef.current) {
            ugolyokWrapRef.current.style.transform = `translate3d(${uf.bodyOffsetX.toFixed(1)}px, ${uf.bodyOffsetY.toFixed(1)}px, 0) rotate(${uf.bodyRotateDeg.toFixed(2)}deg)`;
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
  }, [showSnezhok, showUgolyok, mode, canAfford, prefersReducedMotion]);

  if (!showSnezhok && !showUgolyok) return null;

  const lines =
    mode === 'sell'
      ? pickSellModalLines(itemName, coinsAmount)
      : pickPurchaseModalLines(itemName, coinsAmount, canAfford);

  return (
    <div className="pointer-events-none select-none flex items-end justify-between gap-2 px-3 sm:px-4 -mb-2.5 relative z-10">
      <div className="relative flex items-end min-w-0">
        {showSnezhok && (
          <>
            <div ref={snezhokWrapRef} className="will-change-transform origin-bottom shrink-0">
              <SnezhokMascotCanvas
                frameRef={snezhokFrameRef}
                facingLeft={false}
                sizePx={sizePx}
                cacheKey="snezhok"
                spriteUrls={MASCOT_SPRITE_URLS}
              />
            </div>
            <div className="ml-1 mb-3.5 max-w-[140px] sm:max-w-[168px] rounded-xl border border-[#D4A853]/45 bg-[#14100C]/95 px-2 py-1.5 text-[10.5px] leading-snug text-[#F7EFD9] shadow-lg backdrop-blur-md">
              <span className="block text-[9px] font-semibold text-[#E5BC6B] mb-0.5">Снежок</span>
              <span>{lines.snezhok}</span>
            </div>
          </>
        )}
      </div>

      <div className="relative flex items-end justify-end min-w-0">
        {showUgolyok && (
          <>
            <div className="mr-1 mb-3.5 max-w-[140px] sm:max-w-[168px] rounded-xl border border-[#FB7185]/45 bg-[#1B0D12]/95 px-2 py-1.5 text-[10.5px] leading-snug text-[#FFE4E6] shadow-lg backdrop-blur-md">
              <span className="block text-[9px] font-semibold text-[#FDA4AF] mb-0.5">Уголёк</span>
              <span>{lines.ugolyok}</span>
            </div>
            <div ref={ugolyokWrapRef} className="will-change-transform origin-bottom shrink-0">
              <SnezhokMascotCanvas
                frameRef={ugolyokFrameRef}
                facingLeft={true}
                sizePx={sizePx}
                cacheKey="ugolyok_v2"
                spriteUrls={UGOLYOK_V2_MASCOT_SPRITE_URLS}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
};
