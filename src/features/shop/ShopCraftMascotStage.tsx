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
import { pickCraftReactionLines, pickShopClickLine } from './shopMascotLogic';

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

type BenchMood = 'sit' | 'pull' | 'ignite' | 'cheer' | 'warn' | 'click';

function sampleCraftFrame(
  frameIndex: number,
  mood: BenchMood,
  elapsedMs: number,
  reducedMotion: boolean
): MascotAnimFrame {
  if (reducedMotion) {
    const pose: MascotSpritePose =
      mood === 'pull'
        ? 'pull_1'
        : mood === 'ignite'
          ? 'press_one_hand'
          : mood === 'cheer'
            ? 'sign_a'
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

  if (mood === 'pull') {
    const tug = Math.sin(frameIndex * 0.55);
    return {
      ...BASE_FRAME,
      pose: Math.floor(frameIndex / 6) % 2 === 0 ? 'pull_1' : 'pull_2',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyOffsetX: tug * 4.5,
      bodyRotateDeg: tug * 4,
      bodyScaleX: 1 + Math.abs(tug) * 0.04,
      bodyScaleY: 1 - Math.abs(tug) * 0.03,
    };
  }

  if (mood === 'ignite') {
    const pulse = Math.abs(Math.sin(frameIndex * 0.35));
    return {
      ...BASE_FRAME,
      pose: Math.floor(frameIndex / 8) % 2 === 0 ? 'press_one_hand' : 'press_double_hand',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyOffsetY: -pulse * 5,
      bodyRotateDeg: Math.sin(frameIndex * 0.25) * 3,
      bodyScaleX: 1 + pulse * 0.05,
      bodyScaleY: 1 + pulse * 0.05,
    };
  }

  if (mood === 'cheer') {
    const hop = Math.abs(Math.sin(frameIndex * 0.32));
    return {
      ...BASE_FRAME,
      pose: hop > 0.45 ? 'jump_air' : 'sign_a',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyOffsetY: -hop * 12,
      bodyRotateDeg: Math.sin(frameIndex * 0.3) * 4,
    };
  }

  if (mood === 'warn') {
    const shake = elapsedMs < 650 ? Math.sin((elapsedMs / 160) * Math.PI) * 3 : 0;
    return {
      ...BASE_FRAME,
      pose: 'stumble',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyOffsetX: shake,
      bodyRotateDeg: shake,
    };
  }

  const cycle = 92;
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

export interface ShopCraftBenchMascotsProps {
  placedCount: number;
  lastAddedItemName: string | null;
  exactRecipeName: string | null;
  noMatchWarning: boolean;
}

interface ForgeSpark {
  id: number;
  x: number;
  y: number;
  dx: number;
  size: number;
}

/**
 * Perched right above the Crafting Bench ("Стол крафта"):
 * - Snezhok (left) hauls materials onto the bench (`pull_1/2`) whenever an item is added.
 * - Ugolyok (right, forge keeper) ignites golden embers whenever a recipe matches and is ready to forge.
 */
export const ShopCraftBenchMascots: React.FC<ShopCraftBenchMascotsProps> = ({
  placedCount,
  lastAddedItemName,
  exactRecipeName,
  noMatchWarning,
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

  const snezhokMoodRef = useRef<{ mood: BenchMood; startMs: number; durationMs: number }>({
    mood: 'sit',
    startMs: 0,
    durationMs: 0,
  });
  const ugolyokMoodRef = useRef<{ mood: BenchMood; startMs: number; durationMs: number }>({
    mood: 'sit',
    startMs: 0,
    durationMs: 0,
  });

  const [snezhokBubble, setSnezhokBubble] = useState<{ id: number; text: string } | null>(null);
  const [ugolyokBubble, setUgolyokBubble] = useState<{ id: number; text: string } | null>(null);
  const [sparks, setSparks] = useState<ForgeSpark[]>([]);

  const bubbleSeqRef = useRef(0);
  const sparkSeqRef = useRef(0);
  const snezhokTimerRef = useRef<number | null>(null);
  const ugolyokTimerRef = useRef<number | null>(null);
  const prevPlacedRef = useRef(placedCount);
  const prevRecipeRef = useRef<string | null>(exactRecipeName);
  const prevNoMatchRef = useRef(noMatchWarning);
  const lastSnezhokLineRef = useRef<string | null>(null);
  const lastUgolyokLineRef = useRef<string | null>(null);

  const saySnezhok = useCallback((text: string, durationMs = 3800) => {
    lastSnezhokLineRef.current = text;
    if (snezhokTimerRef.current !== null) window.clearTimeout(snezhokTimerRef.current);
    setSnezhokBubble({ id: ++bubbleSeqRef.current, text });
    snezhokTimerRef.current = window.setTimeout(() => {
      setSnezhokBubble(null);
      snezhokTimerRef.current = null;
    }, durationMs);
  }, []);

  const sayUgolyok = useCallback((text: string, durationMs = 4000) => {
    lastUgolyokLineRef.current = text;
    if (ugolyokTimerRef.current !== null) window.clearTimeout(ugolyokTimerRef.current);
    setUgolyokBubble({ id: ++bubbleSeqRef.current, text });
    ugolyokTimerRef.current = window.setTimeout(() => {
      setUgolyokBubble(null);
      ugolyokTimerRef.current = null;
    }, durationMs);
  }, []);

  const spawnForgeSparks = useCallback(
    (count = 5) => {
      if (prefersReducedMotion) return;
      const created: ForgeSpark[] = Array.from({ length: count }).map((_, i) => ({
        id: ++sparkSeqRef.current,
        x: 32 + (Math.random() - 0.5) * 28,
        y: 26 + (Math.random() - 0.5) * 18,
        dx: (i - count / 2) * 8 + (Math.random() - 0.5) * 12,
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
    if (showSnezhok) preloadMascotSpritesFor('snezhok', MASCOT_SPRITE_URLS);
    if (showUgolyok) preloadMascotSpritesFor('ugolyok_v2', UGOLYOK_V2_MASCOT_SPRITE_URLS);
  }, [showSnezhok, showUgolyok]);

  useEffect(() => {
    return () => {
      if (snezhokTimerRef.current !== null) window.clearTimeout(snezhokTimerRef.current);
      if (ugolyokTimerRef.current !== null) window.clearTimeout(ugolyokTimerRef.current);
    };
  }, []);

  // React to adding materials, matching a recipe, or hitting an invalid combination
  useEffect(() => {
    const now = performance.now();

    if (exactRecipeName && exactRecipeName !== prevRecipeRef.current) {
      prevRecipeRef.current = exactRecipeName;
      prevPlacedRef.current = placedCount;
      prevNoMatchRef.current = noMatchWarning;
      const lines = pickCraftReactionLines('recipe_ready', exactRecipeName);
      if (showSnezhok) {
        snezhokMoodRef.current = { mood: 'cheer', startMs: now, durationMs: 2600 };
        saySnezhok(lines.snezhok, 4000);
      }
      if (showUgolyok) {
        ugolyokMoodRef.current = { mood: 'ignite', startMs: now, durationMs: 3600 };
        spawnForgeSparks(7);
        sayUgolyok(lines.ugolyok, 4400);
      }
      return;
    }
    prevRecipeRef.current = exactRecipeName;

    if (noMatchWarning && !prevNoMatchRef.current) {
      prevNoMatchRef.current = true;
      prevPlacedRef.current = placedCount;
      const lines = pickCraftReactionLines('no_match');
      if (showSnezhok) {
        snezhokMoodRef.current = { mood: 'warn', startMs: now, durationMs: 1800 };
        saySnezhok(lines.snezhok, 3800);
      }
      if (showUgolyok) {
        ugolyokMoodRef.current = { mood: 'warn', startMs: now, durationMs: 2200 };
        sayUgolyok(lines.ugolyok, 4000);
      }
      return;
    }
    prevNoMatchRef.current = noMatchWarning;

    if (placedCount > prevPlacedRef.current) {
      const lines = pickCraftReactionLines('material_added', lastAddedItemName ?? undefined);
      if (showSnezhok) {
        snezhokMoodRef.current = { mood: 'pull', startMs: now, durationMs: 1400 };
        saySnezhok(lines.snezhok, 3200);
      }
      if (showUgolyok && placedCount === 1) {
        sayUgolyok(lines.ugolyok, 3400);
      }
    }
    prevPlacedRef.current = placedCount;
  }, [
    placedCount,
    lastAddedItemName,
    exactRecipeName,
    noMatchWarning,
    showSnezhok,
    showUgolyok,
    saySnezhok,
    sayUgolyok,
    spawnForgeSparks,
  ]);

  // Ambient forge embers while an exact recipe is ready
  useEffect(() => {
    if (!showUgolyok || !exactRecipeName || prefersReducedMotion) return;
    const id = window.setInterval(() => {
      if (!document.hidden) spawnForgeSparks(3);
    }, 3200);
    return () => window.clearInterval(id);
  }, [showUgolyok, exactRecipeName, prefersReducedMotion, spawnForgeSparks]);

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
          const sf = sampleCraftFrame(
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
          const uf = sampleCraftFrame(
            frameIndex + 24,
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

  return (
    <div
      className="pointer-events-none select-none absolute inset-x-4 sm:inset-x-6 top-0 z-20 flex items-end justify-between"
      style={{ transform: `translateY(calc(-100% + ${seatDropPx}px))` }}
    >
      {/* Snezhok (left): ingredient hauler */}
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
                  saySnezhok(pickShopClickLine('snezhok', 'crafts', lastSnezhokLineRef.current));
                }}
                aria-label="Пообщаться со Снежком у стола крафта"
                title="Снежок помогает подносить ингредиенты"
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

      {/* Ugolyok (right): forge master by the result anvil */}
      <div className="relative">
        {showUgolyok && (
          <>
            {exactRecipeName && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-[12%] rounded-full bg-amber-500/25 blur-lg"
              />
            )}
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
            <div ref={ugolyokWrapRef} className="will-change-transform origin-bottom">
              <button
                type="button"
                onClick={() => {
                  ugolyokMoodRef.current = {
                    mood: 'click',
                    startMs: performance.now(),
                    durationMs: 420,
                  };
                  spawnForgeSparks(4);
                  sayUgolyok(pickShopClickLine('ugolyok', 'crafts', lastUgolyokLineRef.current));
                }}
                aria-label="Пообщаться с Угольком у стола крафта"
                title="Уголёк разжигает искру крафта"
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

export interface ShopCraftCeremonyMascotsProps {
  phase: 'flying' | 'burst' | 'reveal';
  craftedItemName: string;
}

/**
 * Mini-scene inside CraftCeremonyModal:
 * - During `flying`: Snezhok pulls ingredients (`pull_1/2`) from the left while Ugolyok ignites (`press_one_hand`/`press_double_hand`) from the right.
 * - During `burst` & `reveal`: both celebrate the newly forged item!
 */
export const ShopCraftCeremonyMascots: React.FC<ShopCraftCeremonyMascotsProps> = ({
  phase,
  craftedItemName,
}) => {
  const { snezhokEnabled, ugolyokEnabled, prefersReducedMotion, isDesktop } = useMascotEnabled();
  const { unlocked: ugolyokUnlocked } = useUgolyokUnlocked();
  const { snezhokMissing, ugolyokCrying } = useNyQuest();

  const showSnezhok = snezhokEnabled && !snezhokMissing;
  const showUgolyok = ugolyokEnabled && ugolyokUnlocked && !ugolyokCrying;
  const sizePx = isDesktop ? 84 : 64;

  const snezhokFrameRef = useRef<MascotAnimFrame>({ ...BASE_FRAME });
  const ugolyokFrameRef = useRef<MascotAnimFrame>({ ...BASE_FRAME });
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
          const mood: BenchMood = phase === 'flying' ? 'pull' : 'cheer';
          const sf = sampleCraftFrame(frameIndex, mood, stepped, prefersReducedMotion);
          snezhokFrameRef.current = sf;
          if (snezhokWrapRef.current) {
            snezhokWrapRef.current.style.transform = `translate3d(${sf.bodyOffsetX.toFixed(1)}px, ${sf.bodyOffsetY.toFixed(1)}px, 0) rotate(${sf.bodyRotateDeg.toFixed(2)}deg)`;
          }
        }

        if (showUgolyok) {
          const mood: BenchMood = phase === 'flying' ? 'ignite' : 'cheer';
          const uf = sampleCraftFrame(frameIndex + 12, mood, stepped, prefersReducedMotion);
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
  }, [showSnezhok, showUgolyok, phase, prefersReducedMotion]);

  if (!showSnezhok && !showUgolyok) return null;

  const lines = pickCraftReactionLines(
    phase === 'reveal' ? 'ceremony_reveal' : 'ceremony_flying',
    craftedItemName
  );

  return (
    <div className="pointer-events-none select-none flex items-end justify-between gap-3 w-full max-w-md px-3 -mb-2 relative z-20">
      <div className="flex items-end min-w-0">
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
            <div className="ml-1 mb-4 max-w-[140px] sm:max-w-[165px] rounded-xl border border-[#D4A853]/45 bg-[#14100C]/95 px-2 py-1.5 text-[10.5px] leading-snug text-[#F7EFD9] shadow-lg backdrop-blur-md">
              <span className="block text-[9px] font-semibold text-[#E5BC6B] mb-0.5">Снежок</span>
              <span>{lines.snezhok}</span>
            </div>
          </>
        )}
      </div>

      <div className="flex items-end justify-end min-w-0">
        {showUgolyok && (
          <>
            <div className="mr-1 mb-4 max-w-[140px] sm:max-w-[165px] rounded-xl border border-[#FB7185]/45 bg-[#1B0D12]/95 px-2 py-1.5 text-[10.5px] leading-snug text-[#FFE4E6] shadow-lg backdrop-blur-md">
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
