import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { LuckyMultiplier } from '../../types';
import {
  MASCOT_ROPE_DESCEND_BASE_MS,
  MASCOT_SPEED_SCALE,
  clearMascotCardOccupancy,
  computeAuctionRopeGeometry,
  computeCardSeatedCoords,
  computeParabolicArcPoint,
  computeRopeDescentPoint,
  getCardSeatFacingLeft,
  getMascotDisplaySizePx,
  getMultiplierReactionKind,
  pickCardEdgeSeatRatio,
  pickLastCatalogCardAnchor,
  pickNextButtonPressVariant,
  pickNextVisibleCardAnchor,
  quantizeMsTo24Fps,
  resolveMascotCardEdgeSide,
  scaleMascotDurationMs,
  setMascotCardOccupancy,
  type AuctionRopeGeometry,
  type MascotButtonPressVariant,
  type MascotCardEdgeSide,
  type MascotJumpPresetEvent,
  type MascotPhase,
  type MascotRouletteProgress,
  type MultiplierReactionKind,
  type VisibleCardCandidate,
} from './mascotTypes';
import { sampleMascotAnimFrame, type MascotAnimFrame } from './mascotAnimator';
import { SnezhokMascotCanvas, preloadMascotSprites } from './SnezhokMascotCanvas';
import { useMascotEnabled } from './useMascotEnabled';

export interface SnezhokMascotStageProps {
  /** Whether the Investment modal is currently open on the Home page. */
  isBetModalOpen: boolean;
  /** Whether a detail modal or watched modal is covering the catalog cards (hides card perch cleanly). */
  isOtherModalOpen: boolean;
  /** Whether the Lucky Bet toggle inside the Investment modal is turned on. */
  luckyMode: boolean;
  /** Triggered whenever the user clicks a +N or "Всё" button inside the Investment modal. */
  presetClickEvent: MascotJumpPresetEvent | null;
  /** Triggered when a standard (non-lucky) bet succeeds so Snezhok celebrates before hopping back. */
  regularBetSuccessSeq: number;
  /** Live roulette run velocity & final outcome multiplier from LuckyBetRoulette. */
  rouletteState: MascotRouletteProgress;
  /** Mutable 0..1 deceleration speed ref updated by LuckyBetRoulette at 60fps without React re-renders. */
  rouletteSpeedRef?: React.RefObject<number>;
  /** Dependency token that changes when catalog cards re-filter / re-sort / expand. */
  layoutVersion: string;
}

interface BurstEffect {
  id: number;
  x: number;
  y: number;
  kind: 'dust' | 'sparkle' | 'heart' | 'button_stomp' | 'confetti' | 'smoke';
}

interface ActiveJump {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  startMs: number;
  durationMs: number;
  arcHeight: number;
  targetKind:
    | 'card'
    | 'modal_lean'
    | 'button_press'
    | 'roulette_run'
    | 'rope_grab'
    | 'auction_rope_lean';
  targetCardId?: string;
  targetSeatRatio?: number;
  buttonElement?: HTMLElement | null;
  buttonPressVariant?: MascotButtonPressVariant;
}

interface ActiveRopeDescent {
  startMs: number;
  durationMs: number;
  lastCardId: string;
  currentY: number;
}

interface RopeFadeOut {
  startMs: number;
  durationMs: number;
}

interface AuctionLaunchAnchor {
  rect: DOMRect;
  isExactLaunchButton: boolean;
}

const INITIAL_ANIM_FRAME: MascotAnimFrame = {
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

export function queryVisibleLotCards(): VisibleCardCandidate[] {
  const nodes = document.querySelectorAll<HTMLElement>('[data-mascot-card-id]');
  const result: VisibleCardCandidate[] = [];
  nodes.forEach((el) => {
    const id = el.dataset.mascotCardId;
    if (!id) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    result.push({
      id,
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
      right: rect.right,
      width: rect.width,
      height: rect.height,
    });
  });
  return result;
}

function getModalLedgeCoords(isDesktop: boolean): { x: number; y: number; ledgeLeft: number } | null {
  const ledge = document.querySelector<HTMLElement>('[data-mascot-anchor="bet-modal-ledge"]');
  if (!ledge) return null;
  const rect = ledge.getBoundingClientRect();
  if (rect.width <= 0) return null;
  // Stand leaning casually with her left-side palm resting right on top of the brick wall pillar!
  return {
    x: rect.left + (isDesktop ? 62 : 48),
    y: rect.top + 3,
    ledgeLeft: rect.left,
  };
}

function getRouletteStageCoords(): { x: number; y: number; width: number; left: number; top: number } | null {
  const track = document.querySelector<HTMLElement>('[data-mascot-anchor="roulette-track"]');
  if (!track) return null;
  const rect = track.getBoundingClientRect();
  if (rect.width <= 0) return null;
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + 14,
    width: rect.width,
    left: rect.left,
    top: rect.top,
  };
}

export function queryAuctionLaunchAnchor(): AuctionLaunchAnchor | null {
  const launchBtn = document.querySelector<HTMLElement>('[data-mascot-anchor="auction-launch-btn"]');
  if (launchBtn) {
    const rect = launchBtn.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return { rect, isExactLaunchButton: true };
    }
  }
  const actionBar = document.querySelector<HTMLElement>('[data-mascot-anchor="auction-action-bar"]');
  if (actionBar) {
    const rect = actionBar.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return { rect, isExactLaunchButton: false };
    }
  }
  return null;
}

export function queryAuctionSectionRect(): DOMRect | null {
  const el = document.getElementById('auctions');
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 ? rect : null;
}

function queryAuctionRopeGeometry(spriteSizePx: number): {
  geom: AuctionRopeGeometry;
  lastCard: VisibleCardCandidate;
  launchAnchor: AuctionLaunchAnchor;
  auctionsRect: DOMRect | null;
} | null {
  const launchAnchor = queryAuctionLaunchAnchor();
  if (!launchAnchor) return null;
  const cards = queryVisibleLotCards();
  const lastCard = pickLastCatalogCardAnchor(cards);
  if (!lastCard) return null;

  const geom = computeAuctionRopeGeometry(
    lastCard,
    launchAnchor.rect,
    window.innerWidth,
    spriteSizePx,
    launchAnchor.isExactLaunchButton
  );
  return { geom, lastCard, launchAnchor, auctionsRect: queryAuctionSectionRect() };
}

/**
 * Triggers Snezhok's rope descent early — while the very last catalog title card is STILL visible —
 * as soon as the Auctions section enters the viewport from below (or the Launch button is visible).
 */
export function shouldTriggerAuctionRopeDescent(
  info: {
    lastCard: VisibleCardCandidate;
    launchAnchor: AuctionLaunchAnchor;
    auctionsRect: DOMRect | null;
  },
  viewportHeight: number
): boolean {
  const launchTop = info.launchAnchor.rect.top;
  if (launchTop < 88) return false;

  const launchVisible = launchTop <= viewportHeight - 30;
  const auctionsEntering =
    info.auctionsRect !== null && info.auctionsRect.top <= viewportHeight - 60;
  const lastCardReady = info.lastCard.bottom <= viewportHeight * 0.82;

  return launchVisible || (auctionsEntering && lastCardReady);
}

export function isAuctionOverlayCoveringPage(): boolean {
  return Boolean(
    document.querySelector('[data-auction-overlay-open="true"], [data-snezhok-drag-overlay="true"]')
  );
}

/**
 * Draws a crisp 16-bit pixel-art braided hemp rope segment matching Snezhok & Eldoria's exact palette
 * (#20131C pixel outline + #C99457 / #8F5C30 / #59331B braided core), clipped cleanly to the viewport.
 */
export function drawPixelRopeSegment(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  bendX: number,
  pxSize: number,
  viewportHeight: number
): void {
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  if (maxY < -20 || minY > viewportHeight + 20) return;

  const dist = Math.hypot(x1 - x0, y1 - y0);
  if (dist < pxSize * 1.2) return;

  const ctrlX = (x0 + x1) * 0.5 + bendX;
  const ctrlY = (y0 + y1) * 0.5;
  const steps = Math.max(4, Math.ceil(dist / pxSize));
  const p = pxSize;
  const snap = (v: number) => Math.round(v / p) * p;

  // Compute safe t range so tall off-screen spans above the viewport skip offscreen pixels cheaply
  let startIdx = 0;
  let endIdx = steps;
  if (y0 < -24 && y1 > -24 && y1 > y0) {
    startIdx = Math.max(0, Math.floor(((-24 - y0) / (y1 - y0)) * steps) - 2);
  }
  if (y1 > viewportHeight + 24 && y0 < viewportHeight + 24 && y1 > y0) {
    endIdx = Math.min(steps, Math.ceil(((viewportHeight + 24 - y0) / (y1 - y0)) * steps) + 2);
  }

  // Pass 1: Crisp 1px dark purplish-black pixel outline (#20131C) on left & right sides
  ctx.fillStyle = '#20131C';
  for (let i = startIdx; i <= endIdx; i += 1) {
    const t = i / steps;
    const inv = 1 - t;
    const px = snap(inv * inv * x0 + 2 * inv * t * ctrlX + t * t * x1);
    const py = snap(inv * inv * y0 + 2 * inv * t * ctrlY + t * t * y1);
    if (py < -20 || py > viewportHeight + 20) continue;
    ctx.fillRect(px - p, py, p, p);
    ctx.fillRect(px + p, py, p, p);
  }

  // Pass 2: Thin braided Eldoria hemp core pixels
  for (let i = startIdx; i <= endIdx; i += 1) {
    const t = i / steps;
    const inv = 1 - t;
    const px = snap(inv * inv * x0 + 2 * inv * t * ctrlX + t * t * x1);
    const py = snap(inv * inv * y0 + 2 * inv * t * ctrlY + t * t * y1);
    if (py < -20 || py > viewportHeight + 20) continue;

    const pattern = i % 4;
    if (pattern === 0) {
      ctx.fillStyle = '#C99457';
    } else if (pattern === 1 || pattern === 2) {
      ctx.fillStyle = '#8F5C30';
    } else {
      ctx.fillStyle = '#59331B';
    }
    ctx.fillRect(px, py, p, p);
  }
}

/**
 * Draws a crisp 16-bit pixel rope tie-off knot + tiny golden brass eyelet at the top (last title card)
 * or bottom (top border of the "Запустить" button).
 */
export function drawPixelRopeKnot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  pxSize: number,
  variant: 'top_card' | 'bottom_button'
): void {
  const p = pxSize;
  const sx = Math.round(x / p) * p;
  const sy = Math.round(y / p) * p;

  if (variant === 'top_card') {
    // Tiny brass loop clamped to the bottom edge of the last catalog title card
    ctx.fillStyle = '#20131C';
    ctx.fillRect(sx - 2 * p, sy - 2 * p, 5 * p, 4 * p);
    ctx.fillStyle = '#C99438';
    ctx.fillRect(sx - p, sy - p, 3 * p, 2 * p);
    ctx.fillStyle = '#F3D27A';
    ctx.fillRect(sx - p, sy - p, 2 * p, p);
    // Braided knot right underneath loop
    ctx.fillStyle = '#20131C';
    ctx.fillRect(sx - 2 * p, sy + p, 5 * p, 3 * p);
    ctx.fillStyle = '#996436';
    ctx.fillRect(sx - p, sy + 2 * p, 3 * p, p);
    ctx.fillStyle = '#C99457';
    ctx.fillRect(sx - p, sy + 2 * p, p, p);
    return;
  }

  // Bottom knot neatly anchored onto the top border of the "Запустить" button + short curled tail
  ctx.fillStyle = '#20131C';
  ctx.fillRect(sx - 2 * p, sy - 2 * p, 5 * p, 4 * p);
  ctx.fillStyle = '#8F5C30';
  ctx.fillRect(sx - p, sy - p, 3 * p, 2 * p);
  ctx.fillStyle = '#C99457';
  ctx.fillRect(sx - p, sy - p, 2 * p, p);
  // Tiny 2-block frayed tail curling subtly to the left
  ctx.fillStyle = '#20131C';
  ctx.fillRect(sx - 3 * p, sy, 2 * p, 2 * p);
  ctx.fillStyle = '#8F5C30';
  ctx.fillRect(sx - 2 * p, sy + p, p, p);
}

export function getButtonTargetOffset(
  rect: DOMRect,
  variant: MascotButtonPressVariant,
  spriteSizePx: number,
  mirrored = false
): { x: number; y: number } {
  if (variant === 'one_hand') {
    const dir = mirrored ? -1 : 1;
    // Offset so the extended poking finger lands right on the button center
    return {
      x: rect.left + rect.width / 2 + Math.round(spriteSizePx * 0.16) * dir,
      y: rect.top + Math.round(spriteSizePx * 0.2),
    };
  }
  if (variant === 'double_hand') {
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + Math.round(spriteSizePx * 0.16),
    };
  }
  if (variant === 'fist_bonk') {
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + Math.round(spriteSizePx * 0.14),
    };
  }
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + 8,
  };
}

/**
 * Crisp 16-bit pixel-art brick wall pillar that rises from the Investment modal bottom ledge
 * directly beneath the mascot's outstretched leaning hand so she physically leans on bricks!
 */
export const PixelBrickWallProp: React.FC<{ widthPx: number; heightPx: number }> = ({
  widthPx,
  heightPx,
}) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 16 44"
    width={widthPx}
    height={heightPx}
    shapeRendering="crispEdges"
    className="block drop-shadow-[0_3px_6px_rgba(0,0,0,0.85)]"
  >
    {/* Stone cap coping slab on top where Snezhok's palm rests flat */}
    <rect x="0" y="0" width="16" height="5" fill="#2A2429" />
    <rect x="1" y="1" width="14" height="3" fill="#6E646C" />
    <rect x="1" y="1" width="14" height="1" fill="#A6999E" />
    <rect x="1" y="3" width="14" height="1" fill="#463E44" />

    {/* Outer dark pixel outline & mortar background */}
    <rect x="1" y="5" width="14" height="39" fill="#1E171B" />
    <rect x="2" y="5" width="12" height="38" fill="#35282C" />

    {/* Row 1 full brick */}
    <rect x="2" y="6" width="12" height="5" fill="#8C3B34" />
    <rect x="2" y="6" width="12" height="1" fill="#B5584E" />
    <rect x="2" y="10" width="12" height="1" fill="#5D2421" />

    {/* Row 2 split bricks */}
    <rect x="2" y="12" width="5" height="5" fill="#78302B" />
    <rect x="2" y="12" width="5" height="1" fill="#9E4940" />
    <rect x="8" y="12" width="6" height="5" fill="#96423A" />
    <rect x="8" y="12" width="6" height="1" fill="#BD5F54" />
    <rect x="8" y="16" width="6" height="1" fill="#632724" />

    {/* Row 3 full brick */}
    <rect x="2" y="18" width="12" height="5" fill="#833630" />
    <rect x="2" y="18" width="12" height="1" fill="#AA5147" />
    <rect x="2" y="22" width="12" height="1" fill="#58211E" />

    {/* Row 4 split bricks */}
    <rect x="2" y="24" width="6" height="5" fill="#8E3D36" />
    <rect x="2" y="24" width="6" height="1" fill="#B55A4F" />
    <rect x="9" y="24" width="5" height="5" fill="#78302B" />
    <rect x="9" y="24" width="5" height="1" fill="#9E4840" />

    {/* Row 5 full brick */}
    <rect x="2" y="30" width="12" height="5" fill="#8B3B34" />
    <rect x="2" y="30" width="12" height="1" fill="#B0554B" />
    <rect x="2" y="34" width="12" height="1" fill="#56201D" />

    {/* Row 6 base split bricks */}
    <rect x="2" y="36" width="5" height="7" fill="#6E2B27" />
    <rect x="2" y="36" width="5" height="1" fill="#92423B" />
    <rect x="8" y="36" width="6" height="7" fill="#7A322C" />
    <rect x="8" y="36" width="6" height="1" fill="#9F4A42" />

    {/* Subtle warm gold rim glint along right face */}
    <rect x="13" y="6" width="1" height="37" fill="#D4A853" fillOpacity="0.28" />
  </svg>
);

/**
 * Interactive 24 FPS frame-by-frame chibi pixel-art mascot stage for Snezhok on the Home page.
 * Renders at crisp 320x320 supersampled clarity, 50% slowed cadence, with flush lot-card seating,
 * brick wall leaning prop in Investment modal, 4 varied hand/foot button presses, and 2.4x enlarged roulette sprint!
 */
export const SnezhokMascotStage: React.FC<SnezhokMascotStageProps> = ({
  isBetModalOpen,
  isOtherModalOpen,
  luckyMode,
  presetClickEvent,
  regularBetSuccessSeq,
  rouletteState,
  rouletteSpeedRef,
  layoutVersion,
}) => {
  const { snezhokEnabled: enabled, isDesktop, prefersReducedMotion } = useMascotEnabled();

  const [facingLeft, setFacingLeft] = useState<boolean>(false);
  const [phase, setPhase] = useState<MascotPhase>('perched_card');
  const [isJumpingState, setIsJumpingState] = useState<boolean>(false);
  const [visible, setVisible] = useState<boolean>(false);
  const [activeReaction, setActiveReaction] = useState<MultiplierReactionKind | null>(null);
  const [activeMultiplier, setActiveMultiplier] = useState<LuckyMultiplier | null>(null);
  const [pitOpen, setPitOpen] = useState<boolean>(false);
  const [pitDropped, setPitDropped] = useState<boolean>(false);
  const [bursts, setBursts] = useState<BurstEffect[]>([]);
  const [showSweatDrop, setShowSweatDrop] = useState<boolean>(false);
  const [showDizzyStars, setShowDizzyStars] = useState<boolean>(false);

  const actorWrapRef = useRef<HTMLDivElement | null>(null);
  const spriteInnerRef = useRef<HTMLDivElement | null>(null);
  const brickWallRef = useRef<HTMLDivElement | null>(null);
  const ropeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<MascotAnimFrame>(INITIAL_ANIM_FRAME);
  const posRef = useRef<{ x: number; y: number; initialized: boolean }>({
    x: 200,
    y: 260,
    initialized: false,
  });
  const currentCardIdRef = useRef<string | null>(null);
  const seatSideRef = useRef<MascotCardEdgeSide>('right');
  const seatRatioRef = useRef<number>(pickCardEdgeSeatRatio('right', 0.45));
  const phaseRef = useRef<MascotPhase>('perched_card');
  const jumpRef = useRef<ActiveJump | null>(null);
  const ropeDescentRef = useRef<ActiveRopeDescent | null>(null);
  const ropeFadeOutRef = useRef<RopeFadeOut | null>(null);
  const lastRopeSparkMsRef = useRef<number>(0);
  const buttonPressVariantRef = useRef<MascotButtonPressVariant>('double_hand');
  const stompHoldStartRef = useRef<number>(0);
  const stompHoldUntilRef = useRef<number>(0);
  const stompReturnScheduledRef = useRef<boolean>(false);
  const clickBounceStartRef = useRef<number>(0);
  const clickBounceUntilRef = useRef<number>(0);
  const luckyPerkStartRef = useRef<number>(0);
  const luckyPerkUntilRef = useRef<number>(0);
  const stridePhaseRef = useRef<number>(0);
  const lastRunDustMsRef = useRef<number>(0);
  const outcomeStartMsRef = useRef<number>(0);
  const outcomeKindRef = useRef<MultiplierReactionKind | null>(null);
  const pitDroppedRef = useRef<boolean>(false);
  const lastBurstIdRef = useRef<number>(0);
  const prevBetModalOpenRef = useRef<boolean>(false);
  const prevLuckyModeRef = useRef<boolean>(false);
  const prevPresetSeqRef = useRef<number>(0);
  const prevRegularSuccessSeqRef = useRef<number>(0);
  const prevRouletteSpinSeqRef = useRef<number>(0);
  const prevRouletteOutcomeKeyRef = useRef<string>('');
  const timeoutIdsRef = useRef<Set<number>>(new Set());
  const rafIdsRef = useRef<Set<number>>(new Set());
  const ropeCanvasDirtyRef = useRef<boolean>(false);
  const layoutDirtyRef = useRef<boolean>(true);
  const lastSeatedCoordsRef = useRef<{ cardId: string | null; x: number; y: number } | null>(null);
  const rouletteRef = useRef<MascotRouletteProgress>(rouletteState);
  rouletteRef.current = rouletteState;

  const isDesktopRef = useRef<boolean>(isDesktop);
  isDesktopRef.current = isDesktop;
  const lastReducedPoseRef = useRef<string>('');
  const [reducedMotionPoseKey, setReducedMotionPoseKey] = useState<number>(0);
  const reducedMotionKickRef = useRef<(() => void) | null>(null);
  const reducedMotionRef = useRef<boolean>(prefersReducedMotion);
  reducedMotionRef.current = prefersReducedMotion;

  const spriteSizePx = getMascotDisplaySizePx(phase, activeReaction, isDesktop);
  const cardSpriteSizePx = getMascotDisplaySizePx('perched_card', null, isDesktop);
  const cardSpriteSizeRef = useRef<number>(cardSpriteSizePx);
  cardSpriteSizeRef.current = cardSpriteSizePx;

  const scheduleTimeout = useCallback((fn: () => void, delayMs: number) => {
    const timerId = window.setTimeout(() => {
      timeoutIdsRef.current.delete(timerId);
      fn();
    }, delayMs);
    timeoutIdsRef.current.add(timerId);
    return timerId;
  }, []);

  const scheduleRaf = useCallback((fn: () => void) => {
    const id = window.requestAnimationFrame(() => {
      rafIdsRef.current.delete(id);
      fn();
    });
    rafIdsRef.current.add(id);
    return id;
  }, []);

  useEffect(() => {
    const timeouts = timeoutIdsRef.current;
    const rafs = rafIdsRef.current;
    return () => {
      for (const timerId of timeouts) {
        window.clearTimeout(timerId);
      }
      timeouts.clear();
      for (const rafId of rafs) {
        window.cancelAnimationFrame(rafId);
      }
      rafs.clear();
      clearMascotCardOccupancy('snezhok');
    };
  }, []);

  useEffect(() => {
    layoutDirtyRef.current = true;
    if (!enabled) return;

    const markDirty = () => {
      layoutDirtyRef.current = true;
    };

    window.addEventListener('scroll', markDirty, { passive: true });
    window.addEventListener('resize', markDirty, { passive: true });
    const bodyResizeObserver =
      typeof ResizeObserver !== 'undefined' && document.body
        ? new ResizeObserver(markDirty)
        : null;
    if (bodyResizeObserver && document.body) {
      bodyResizeObserver.observe(document.body);
    }

    return () => {
      window.removeEventListener('scroll', markDirty);
      window.removeEventListener('resize', markDirty);
      bodyResizeObserver?.disconnect();
    };
  }, [enabled, layoutVersion, isBetModalOpen, isOtherModalOpen]);

  const updatePhase = useCallback((next: MascotPhase) => {
    phaseRef.current = next;
    layoutDirtyRef.current = true;
    if (next !== 'perched_card') {
      clearMascotCardOccupancy('snezhok');
    }
    setPhase(next);
  }, []);

  const spawnBurst = useCallback(
    (x: number, y: number, kind: BurstEffect['kind']) => {
      if (reducedMotionRef.current && kind !== 'confetti') return;
      const id = ++lastBurstIdRef.current;
      setBursts((prev) => [...prev.slice(-7), { id, x, y, kind }]);
      scheduleTimeout(() => {
        setBursts((prev) => prev.filter((b) => b.id !== id));
      }, kind === 'confetti' ? 1300 : 760);
    },
    [scheduleTimeout]
  );

  const launchJump = useCallback(
    (
      toX: number,
      toY: number,
      targetKind: ActiveJump['targetKind'],
      options?: {
        baseDurationMs?: number;
        arcHeight?: number;
        targetCardId?: string;
        targetSeatRatio?: number;
        buttonElement?: HTMLElement | null;
        buttonPressVariant?: MascotButtonPressVariant;
      }
    ) => {
      const fromX = posRef.current.initialized ? posRef.current.x : toX;
      const fromY = posRef.current.initialized ? posRef.current.y : toY - 60;
      const dx = toX - fromX;
      if (Math.abs(dx) > 6) {
        setFacingLeft(dx < 0);
      }
      spawnBurst(
        fromX,
        fromY - (phaseRef.current === 'perched_card' ? cardSpriteSizeRef.current * 0.34 : 0),
        'dust'
      );

      if (reducedMotionRef.current) {
        posRef.current = { x: toX, y: toY, initialized: true };
        jumpRef.current = null;
        setIsJumpingState(false);
        if (targetKind === 'card') {
          currentCardIdRef.current = options?.targetCardId ?? currentCardIdRef.current;
          if (typeof options?.targetSeatRatio === 'number') {
            seatRatioRef.current = options.targetSeatRatio;
            setFacingLeft(getCardSeatFacingLeft(options.targetSeatRatio));
          }
          updatePhase('perched_card');
        } else if (targetKind === 'rope_grab' || targetKind === 'auction_rope_lean') {
          ropeDescentRef.current = null;
          updatePhase('auction_rope_lean');
          setFacingLeft(false);
        } else if (targetKind === 'modal_lean') {
          updatePhase('modal_lean');
          setFacingLeft(false);
        } else if (targetKind === 'roulette_run') {
          updatePhase('roulette_run');
          setFacingLeft(false);
        } else if (targetKind === 'button_press') {
          updatePhase('modal_lean');
          setFacingLeft(false);
          spawnBurst(toX, toY, 'button_stomp');
        }
        return;
      }

      const durationMs = scaleMascotDurationMs(options?.baseDurationMs ?? 420);
      jumpRef.current = {
        fromX,
        fromY,
        toX,
        toY,
        startMs: quantizeMsTo24Fps(performance.now()),
        durationMs,
        arcHeight: options?.arcHeight ?? 72,
        targetKind,
        targetCardId: options?.targetCardId,
        targetSeatRatio: options?.targetSeatRatio,
        buttonElement: options?.buttonElement,
        buttonPressVariant: options?.buttonPressVariant,
      };
      setIsJumpingState(true);
    },
    [spawnBurst, updatePhase]
  );

  // Preload all dedicated chibi mascot sprites once enabled
  useEffect(() => {
    if (!enabled) return;
    preloadMascotSprites();
  }, [enabled]);

  // Helper to perch directly onto a visible lot card's left or right edge
  const perchOnVisibleCard = useCallback(
    (animateJump: boolean, preferRandom = false) => {
      const cards = queryVisibleLotCards();
      const picked = pickNextVisibleCardAnchor(
        cards,
        window.innerWidth,
        window.innerHeight,
        animateJump ? currentCardIdRef.current : null,
        preferRandom
      );
      if (!picked) {
        setVisible(false);
        return false;
      }
      const cardEl = document.querySelector<HTMLElement>(
        `[data-mascot-card-id="${CSS.escape(picked.id)}"]`
      );
      if (!cardEl) return false;

      const preferredSide: MascotCardEdgeSide = animateJump
        ? Math.random() < 0.65
          ? seatSideRef.current === 'right'
            ? 'left'
            : 'right'
          : seatSideRef.current
        : Math.random() < 0.5
          ? 'right'
          : 'left';

      const nextSide = resolveMascotCardEdgeSide(picked.id, preferredSide, 'snezhok');
      seatSideRef.current = nextSide;
      const nextSeatRatio = pickCardEdgeSeatRatio(nextSide);
      seatRatioRef.current = nextSeatRatio;
      setMascotCardOccupancy('snezhok', picked.id, nextSide);

      const target = computeCardSeatedCoords(
        cardEl.getBoundingClientRect(),
        nextSeatRatio,
        cardSpriteSizeRef.current
      );
      setVisible(true);

      if (animateJump && posRef.current.initialized) {
        launchJump(target.x, target.y, 'card', {
          baseDurationMs: 460,
          arcHeight: 84,
          targetCardId: picked.id,
          targetSeatRatio: nextSeatRatio,
        });
      } else {
        currentCardIdRef.current = picked.id;
        posRef.current = { x: target.x, y: target.y, initialized: true };
        updatePhase('perched_card');
        setFacingLeft(target.facingLeft);
      }
      return true;
    },
    [launchJump, updatePhase]
  );

  // Helper to initiate Snezhok's smooth rope descent from the very last catalog card down to Auctions
  const startRopeDescentToAuctions = useCallback(
    (steppedNowMs: number): boolean => {
      const info = queryAuctionRopeGeometry(cardSpriteSizeRef.current);
      if (!info) return false;
      const { geom, lastCard } = info;
      const vh = window.innerHeight;

      setVisible(true);
      currentCardIdRef.current = lastCard.id;

      if (reducedMotionRef.current) {
        ropeDescentRef.current = null;
        jumpRef.current = null;
        setIsJumpingState(false);
        posRef.current = { x: geom.leanX, y: geom.leanY, initialized: true };
        updatePhase('auction_rope_lean');
        setFacingLeft(false);
        return true;
      }

      const startPoint = computeRopeDescentPoint(
        geom.ropeTopX,
        geom.ropeTopY,
        geom.descentEndX,
        geom.descentEndY,
        0,
        cardSpriteSizeRef.current
      );

      ropeFadeOutRef.current = null;

      // If Snezhok is visibly perched elsewhere and the last catalog card is currently on screen,
      // do a crisp hop onto the last title card's rope top first before sliding down!
      const lastCardBottomVisible = geom.ropeTopY >= 40 && geom.ropeTopY <= vh - 56;
      const distToRopeTop = Math.hypot(
        posRef.current.x - geom.ropeTopX,
        posRef.current.y - (geom.ropeTopY + 14)
      );

      if (
        posRef.current.initialized &&
        phaseRef.current === 'perched_card' &&
        lastCardBottomVisible &&
        distToRopeTop > 38
      ) {
        ropeDescentRef.current = null;
        launchJump(geom.ropeTopX, geom.ropeTopY + 14, 'rope_grab', {
          baseDurationMs: 260,
          arcHeight: 54,
          targetCardId: lastCard.id,
        });
        return true;
      }

      // Already at the last card or scrolled directly into Auctions: begin smooth rappel right away!
      jumpRef.current = null;
      setIsJumpingState(false);
      posRef.current = { x: startPoint.x, y: startPoint.y, initialized: true };
      ropeDescentRef.current = {
        startMs: steppedNowMs,
        durationMs: scaleMascotDurationMs(MASCOT_ROPE_DESCEND_BASE_MS),
        lastCardId: lastCard.id,
        currentY: startPoint.y,
      };
      updatePhase('rope_descend');
      setFacingLeft(false);
      if (geom.ropeTopY >= 0 && geom.ropeTopY <= vh) {
        spawnBurst(geom.ropeTopX, geom.ropeTopY + 6, 'dust');
      }
      return true;
    },
    [launchJump, spawnBurst, updatePhase]
  );

  // Initial card mount & re-anchor when catalog filters/sorting/mobile categories change
  useEffect(() => {
    if (!enabled) {
      setVisible(false);
      return;
    }
    if (isBetModalOpen || isOtherModalOpen) return;

    const tryAttach = () => {
      if (
        phaseRef.current === 'rope_descend' ||
        phaseRef.current === 'auction_rope_lean'
      ) {
        const info = queryAuctionRopeGeometry(cardSpriteSizeRef.current);
        if (info && shouldTriggerAuctionRopeDescent(info, window.innerHeight)) {
          setVisible(true);
          return;
        }
        ropeDescentRef.current = null;
      }

      if (currentCardIdRef.current) {
        const curEl = document.querySelector<HTMLElement>(
          `[data-mascot-card-id="${CSS.escape(currentCardIdRef.current)}"]`
        );
        if (curEl) {
          const r = curEl.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && r.bottom > 80 && r.top < window.innerHeight - 40) {
            setVisible(true);
            return;
          }
        }
      }
      const perched = perchOnVisibleCard(posRef.current.initialized, false);
      if (!perched) {
        const info = queryAuctionRopeGeometry(cardSpriteSizeRef.current);
        if (info && shouldTriggerAuctionRopeDescent(info, window.innerHeight)) {
          startRopeDescentToAuctions(quantizeMsTo24Fps(performance.now()));
        }
      }
      if (reducedMotionRef.current) {
        reducedMotionKickRef.current?.();
      }
    };

    const raf = window.requestAnimationFrame(tryAttach);
    const timer = window.setTimeout(tryAttach, 260);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [
    enabled,
    isBetModalOpen,
    isOtherModalOpen,
    layoutVersion,
    perchOnVisibleCard,
    startRopeDescentToAuctions,
  ]);

  // Transition between Lot Card <-> Investment Modal Brick Wall Ledge
  useEffect(() => {
    if (!enabled) return;

    if (isBetModalOpen && !prevBetModalOpenRef.current) {
      prevBetModalOpenRef.current = true;
      ropeDescentRef.current = null;
      setActiveReaction(null);
      setActiveMultiplier(null);
      setPitOpen(false);
      pitDroppedRef.current = false;
      setPitDropped(false);
      setShowSweatDrop(false);
      setShowDizzyStars(false);
      outcomeKindRef.current = null;

      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          const ledge = getModalLedgeCoords(isDesktopRef.current);
          if (!ledge) return;
          setVisible(true);
          launchJump(ledge.x, ledge.y, 'modal_lean', {
            baseDurationMs: 470,
            arcHeight: 96,
          });
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
      };
    }

    if (!isBetModalOpen && prevBetModalOpenRef.current) {
      prevBetModalOpenRef.current = false;
      setActiveReaction(null);
      setActiveMultiplier(null);
      setPitOpen(false);
      pitDroppedRef.current = false;
      setPitDropped(false);
      setShowSweatDrop(false);
      setShowDizzyStars(false);
      outcomeKindRef.current = null;
      stompReturnScheduledRef.current = false;

      if (!isOtherModalOpen) {
        const rafId = scheduleRaf(() => {
          const perched = perchOnVisibleCard(true, true);
          if (!perched) {
            startRopeDescentToAuctions(quantizeMsTo24Fps(performance.now()));
          }
        });
        return () => {
          window.cancelAnimationFrame(rafId);
          rafIdsRef.current.delete(rafId);
        };
      }
    }
  }, [
    enabled,
    isBetModalOpen,
    isOtherModalOpen,
    launchJump,
    perchOnVisibleCard,
    scheduleRaf,
    startRopeDescentToAuctions,
  ]);

  // Lucky mode toggle perk reaction (50% slower)
  useEffect(() => {
    if (!enabled || !isBetModalOpen) {
      luckyPerkUntilRef.current = 0;
      prevLuckyModeRef.current = luckyMode;
      return;
    }
    if (luckyMode && !prevLuckyModeRef.current && !rouletteState.active) {
      const now = performance.now();
      luckyPerkStartRef.current = now;
      luckyPerkUntilRef.current = now + scaleMascotDurationMs(650);
      spawnBurst(posRef.current.x, posRef.current.y - 44, 'sparkle');
    }
    prevLuckyModeRef.current = luckyMode;
  }, [enabled, isBetModalOpen, luckyMode, rouletteState.active, spawnBurst]);

  // Preset (+N / "Всё") button press jump with varied hand / fist / foot animations!
  useEffect(() => {
    if (!enabled || !isBetModalOpen || !presetClickEvent || rouletteState.active) return;
    if (presetClickEvent.seq === prevPresetSeqRef.current) return;
    prevPresetSeqRef.current = presetClickEvent.seq;

    const btn = presetClickEvent.element;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nextVariant = pickNextButtonPressVariant(buttonPressVariantRef.current);
    buttonPressVariantRef.current = nextVariant;

    const target = getButtonTargetOffset(rect, nextVariant, cardSpriteSizeRef.current);

    luckyPerkUntilRef.current = 0;
    stompReturnScheduledRef.current = false;
    updatePhase('button_press');
    launchJump(target.x, target.y, 'button_press', {
      baseDurationMs: 215,
      arcHeight: 48,
      buttonElement: btn,
      buttonPressVariant: nextVariant,
    });
  }, [enabled, isBetModalOpen, presetClickEvent, rouletteState.active, launchJump, updatePhase]);

  // Standard bet celebration burst
  useEffect(() => {
    if (!enabled) return;
    if (regularBetSuccessSeq <= 0 || regularBetSuccessSeq === prevRegularSuccessSeqRef.current) {
      return;
    }
    prevRegularSuccessSeqRef.current = regularBetSuccessSeq;
    spawnBurst(posRef.current.x, posRef.current.y - 42, 'confetti');
  }, [enabled, regularBetSuccessSeq, spawnBurst]);

  // Lucky Roulette start -> jump onto roulette track & sprint at 2.4x size; Outcome -> 24fps multiplier reaction!
  useEffect(() => {
    if (!enabled || !isBetModalOpen) return;

    if (rouletteState.active && rouletteState.outcomeMultiplier === null) {
      if (rouletteState.spinSeq !== prevRouletteSpinSeqRef.current) {
        prevRouletteSpinSeqRef.current = rouletteState.spinSeq;
        prevRouletteOutcomeKeyRef.current = '';
        outcomeKindRef.current = null;
        luckyPerkUntilRef.current = 0;
        setActiveReaction(null);
        setActiveMultiplier(null);
        setPitOpen(false);
        pitDroppedRef.current = false;
        setPitDropped(false);
        setShowSweatDrop(false);
        setShowDizzyStars(false);
        stridePhaseRef.current = 0;

        let raf2 = 0;
        const raf1 = window.requestAnimationFrame(() => {
          raf2 = window.requestAnimationFrame(() => {
            const stage = getRouletteStageCoords();
            if (!stage) return;
            setVisible(true);
            setFacingLeft(false);
            updatePhase('roulette_run');
            launchJump(stage.x, stage.y, 'roulette_run', {
              baseDurationMs: 270,
              arcHeight: 54,
            });
          });
        });
        return () => {
          window.cancelAnimationFrame(raf1);
          window.cancelAnimationFrame(raf2);
        };
      }
      return;
    }

    // Roulette landed on a multiplier!
    if (rouletteState.active && rouletteState.outcomeMultiplier !== null) {
      const key = `${rouletteState.spinSeq}:${rouletteState.outcomeMultiplier}`;
      if (key !== prevRouletteOutcomeKeyRef.current) {
        prevRouletteOutcomeKeyRef.current = key;
        const mult = rouletteState.outcomeMultiplier;
        const kind = getMultiplierReactionKind(mult);
        outcomeKindRef.current = kind;
        outcomeStartMsRef.current = quantizeMsTo24Fps(performance.now());
        jumpRef.current = null;
        setIsJumpingState(false);

        updatePhase('roulette_outcome');
        setActiveReaction(kind);
        setActiveMultiplier(mult);
        setFacingLeft(false);

        const stage = getRouletteStageCoords();
        const fxX = stage ? stage.x : posRef.current.x;
        const fxY = stage ? stage.y : posRef.current.y;

        if (kind === 'pitfall_0') {
          setPitOpen(true);
          pitDroppedRef.current = false;
          setPitDropped(false);
          setShowDizzyStars(false);
          setShowSweatDrop(false);
          scheduleTimeout(() => {
            if (outcomeKindRef.current === 'pitfall_0') {
              spawnBurst(fxX, fxY - 12, 'smoke');
            }
          }, 840);
        } else if (kind === 'stumble_05') {
          setPitOpen(false);
          setShowSweatDrop(false);
          setShowDizzyStars(true);
          spawnBurst(fxX - 18, fxY - 8, 'dust');
        } else if (kind === 'slip_075') {
          setPitOpen(false);
          setShowDizzyStars(false);
          setShowSweatDrop(true);
          spawnBurst(fxX, fxY - 8, 'dust');
        } else if (kind === 'calm_1') {
          setPitOpen(false);
          setShowDizzyStars(false);
          setShowSweatDrop(false);
          spawnBurst(fxX, fxY - 56, 'sparkle');
        } else if (kind === 'hop_2') {
          setPitOpen(false);
          setShowDizzyStars(false);
          setShowSweatDrop(false);
          spawnBurst(fxX, fxY - 64, 'sparkle');
          scheduleTimeout(() => {
            if (outcomeKindRef.current === 'hop_2') {
              spawnBurst(fxX, fxY - 82, 'confetti');
            }
          }, 520);
        } else if (kind === 'sign_3' || kind === 'sign_4') {
          setPitOpen(false);
          setShowDizzyStars(false);
          setShowSweatDrop(false);
          spawnBurst(fxX, fxY - 90, 'confetti');
          if (kind === 'sign_4') {
            scheduleTimeout(() => {
              if (outcomeKindRef.current === 'sign_4') {
                spawnBurst(fxX, fxY - 105, 'confetti');
              }
            }, 680);
          }
        }
      }
      return;
    }

    // "Вложить ещё" inside modal: roulette deactivated while modal stays open -> hop back to brick wall!
    if (!rouletteState.active && (phaseRef.current === 'roulette_run' || phaseRef.current === 'roulette_outcome')) {
      setActiveReaction(null);
      setActiveMultiplier(null);
      setPitOpen(false);
      pitDroppedRef.current = false;
      setPitDropped(false);
      setShowSweatDrop(false);
      setShowDizzyStars(false);
      outcomeKindRef.current = null;

      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          const ledge = getModalLedgeCoords(isDesktopRef.current);
          if (!ledge) return;
          updatePhase('modal_lean');
          launchJump(ledge.x, ledge.y, 'modal_lean', {
            baseDurationMs: 380,
            arcHeight: 72,
          });
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
      };
    }
  }, [
    enabled,
    isBetModalOpen,
    rouletteState.active,
    rouletteState.outcomeMultiplier,
    rouletteState.spinSeq,
    launchJump,
    spawnBurst,
    updatePhase,
  ]);

  // Direct click on Snezhok: happy hop reaction (+ parabolic leap to another lot card when perched on catalog!)
  const handleMascotClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (
        !enabled ||
        isBetModalOpen ||
        (phaseRef.current !== 'perched_card' && phaseRef.current !== 'auction_rope_lean')
      ) {
        return;
      }

      const now = performance.now();
      const bounceDuration = scaleMascotDurationMs(200);
      clickBounceStartRef.current = now;
      clickBounceUntilRef.current = now + bounceDuration;
      spawnBurst(posRef.current.x, posRef.current.y - cardSpriteSizeRef.current * 0.72, 'heart');

      if (phaseRef.current === 'perched_card') {
        scheduleTimeout(() => {
          if (phaseRef.current === 'perched_card' && !prevBetModalOpenRef.current) {
            perchOnVisibleCard(true, true);
          }
        }, Math.round(bounceDuration * 0.72));
      }
    },
    [enabled, isBetModalOpen, perchOnVisibleCard, scheduleTimeout, spawnBurst]
  );

  // Main unified 24 FPS animation sampler + live DOM anchor tracking loop
  useEffect(() => {
    if (!enabled) return;

    let rafId = 0;
    let disposed = false;
    let lastNow = performance.now();
    let lastOffscreenCheckMs = 0;

    const tick = (now: number) => {
      if (disposed || (typeof document !== 'undefined' && document.hidden)) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.004, (now - lastNow) / 1000));
      lastNow = now;

      const steppedNow = quantizeMsTo24Fps(now);

      // Keep the miniature brick wall anchored to the Investment modal bottom ledge whenever visible
      if (brickWallRef.current) {
        const showWall = isBetModalOpen && !rouletteRef.current.active && !isOtherModalOpen;
        if (showWall) {
          const ledge = getModalLedgeCoords(isDesktopRef.current);
          if (ledge) {
            // Align slim brick wall top coping directly beneath Snezhok's outstretched palm (zero gap!)
            const wallRightOffset = Math.round(cardSpriteSizeRef.current * 0.11);
            const wallX = ledge.x - wallRightOffset;
            brickWallRef.current.style.transform = `translate3d(${wallX.toFixed(1)}px, ${ledge.y.toFixed(1)}px, 0)`;
            brickWallRef.current.style.opacity = '1';
          } else {
            brickWallRef.current.style.opacity = '0';
          }
        } else {
          brickWallRef.current.style.opacity = '0';
        }
      }

      let x = posRef.current.x;
      let y = posRef.current.y;
      const auctionOverlayOpen = isAuctionOverlayCoveringPage();
      let shouldShow = !isOtherModalOpen && !auctionOverlayOpen;
      let isJumping = false;
      let jumpProgress = 0;
      let jumpTiltDeg = 0;
      let ropeDescentProgress = 0;
      let ropeTiltDeg = 0;
      let activeRopeGeom: AuctionRopeGeometry | null = null;
      let ropeAlpha = 0;
      let ropeRecoilPx = 0;
      let ropeMidX: number | null = null;
      let ropeMidY: number | null = null;
      let ropeElasticSwayPx = 0;

      const activeJump = jumpRef.current;

      if (activeJump) {
        isJumping = true;
        let destX = activeJump.toX;
        let destY = activeJump.toY;
        if (activeJump.targetKind === 'card' && activeJump.targetCardId) {
          const el = document.querySelector<HTMLElement>(
            `[data-mascot-card-id="${CSS.escape(activeJump.targetCardId)}"]`
          );
          if (el) {
            const p = computeCardSeatedCoords(
              el.getBoundingClientRect(),
              activeJump.targetSeatRatio ?? seatRatioRef.current,
              cardSpriteSizeRef.current
            );
            destX = p.x;
            destY = p.y;
          }
        } else if (activeJump.targetKind === 'rope_grab') {
          const info = queryAuctionRopeGeometry(cardSpriteSizeRef.current);
          if (info) {
            activeRopeGeom = info.geom;
            destX = info.geom.ropeTopX;
            destY = info.geom.ropeTopY + 14;
          }
        } else if (activeJump.targetKind === 'auction_rope_lean') {
          const info = queryAuctionRopeGeometry(cardSpriteSizeRef.current);
          if (info) {
            destX = info.geom.leanX;
            destY = info.geom.leanY;
          }
        } else if (activeJump.targetKind === 'modal_lean') {
          const ledge = getModalLedgeCoords(isDesktopRef.current);
          if (ledge) {
            destX = ledge.x;
            destY = ledge.y;
          }
        } else if (activeJump.targetKind === 'roulette_run') {
          const stage = getRouletteStageCoords();
          if (stage) {
            destX = stage.x;
            destY = stage.y;
          }
        } else if (activeJump.targetKind === 'button_press' && activeJump.buttonElement) {
          const r = activeJump.buttonElement.getBoundingClientRect();
          if (r.width > 0) {
            const offset = getButtonTargetOffset(
              r,
              activeJump.buttonPressVariant ?? buttonPressVariantRef.current,
              cardSpriteSizeRef.current
            );
            destX = offset.x;
            destY = offset.y;
          }
        }

        const rawT = (steppedNow - activeJump.startMs) / activeJump.durationMs;
        const pt = computeParabolicArcPoint(
          activeJump.fromX,
          activeJump.fromY,
          destX,
          destY,
          rawT,
          activeJump.arcHeight
        );

        x = pt.x;
        y = pt.y;
        jumpProgress = pt.t;
        jumpTiltDeg = pt.tiltDeg;

        if (activeJump.targetKind === 'rope_grab' && activeRopeGeom) {
          ropeAlpha = Math.min(1, pt.t * 1.35);
        }

        if (rawT >= 1) {
          jumpRef.current = null;
          setIsJumpingState(false);
          isJumping = false;
          x = destX;
          y = destY;

          if (activeJump.targetKind === 'card') {
            currentCardIdRef.current = activeJump.targetCardId ?? currentCardIdRef.current;
            const landedRatio = activeJump.targetSeatRatio ?? seatRatioRef.current;
            seatRatioRef.current = landedRatio;
            seatSideRef.current = getCardSeatFacingLeft(landedRatio) ? 'left' : 'right';
            setMascotCardOccupancy('snezhok', currentCardIdRef.current, seatSideRef.current);
            updatePhase('perched_card');
            setFacingLeft(getCardSeatFacingLeft(landedRatio));
            spawnBurst(x, y - cardSpriteSizeRef.current * 0.34, 'dust');
          } else if (activeJump.targetKind === 'rope_grab') {
            // Grabbed the rope at the bottom of the very last catalog card -> smoothly rappel down!
            ropeDescentRef.current = {
              startMs: steppedNow,
              durationMs: scaleMascotDurationMs(MASCOT_ROPE_DESCEND_BASE_MS),
              lastCardId: activeJump.targetCardId ?? currentCardIdRef.current ?? '',
              currentY: y,
            };
            updatePhase('rope_descend');
            setFacingLeft(false);
            spawnBurst(x, y - 10, 'dust');
          } else if (activeJump.targetKind === 'auction_rope_lean') {
            // Landed to the RIGHT of the "Запустить" button -> lean casually onto it with her RIGHT hand!
            updatePhase('auction_rope_lean');
            setFacingLeft(false);
            spawnBurst(x, y - 2, 'dust');
          } else if (activeJump.targetKind === 'modal_lean') {
            updatePhase('modal_lean');
            setFacingLeft(false);
            spawnBurst(x, y, 'dust');
          } else if (activeJump.targetKind === 'roulette_run') {
            updatePhase('roulette_run');
            setFacingLeft(false);
            spawnBurst(x, y, 'dust');
          } else if (activeJump.targetKind === 'button_press') {
            const holdMs = scaleMascotDurationMs(170);
            stompHoldStartRef.current = steppedNow;
            stompHoldUntilRef.current = steppedNow + holdMs;
            stompReturnScheduledRef.current = true;
            // Face the right orientation for the chosen hand-press strike!
            setFacingLeft(false);
            const btnRect = activeJump.buttonElement?.getBoundingClientRect();
            const burstX = btnRect ? btnRect.left + btnRect.width / 2 : x;
            const burstY = btnRect ? btnRect.top + 4 : y - 4;
            spawnBurst(burstX, burstY, 'button_stomp');

            if (activeJump.buttonElement && !reducedMotionRef.current) {
              try {
                activeJump.buttonElement.animate(
                  [
                    { transform: 'translateY(0px) scale(1)' },
                    { transform: 'translateY(3.5px) scale(0.95, 0.92)' },
                    { transform: 'translateY(0px) scale(1)' },
                  ],
                  { duration: scaleMascotDurationMs(220), easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
                );
              } catch {
                // Ignore Web Animations API fallback
              }
            }
          }
        }
      } else if (phaseRef.current === 'rope_descend') {
        if (isBetModalOpen || isOtherModalOpen || auctionOverlayOpen) {
          shouldShow = false;
        } else {
          const info = queryAuctionRopeGeometry(cardSpriteSizeRef.current);
          const descent = ropeDescentRef.current;
          const vh = window.innerHeight;
          const scrolledBackToCatalog =
            info &&
            info.auctionsRect !== null &&
            info.auctionsRect.top > vh - 30 &&
            info.launchAnchor.rect.top > vh - 16;

          if (!info || !descent) {
            ropeDescentRef.current = null;
            perchOnVisibleCard(false, false);
          } else if (scrolledBackToCatalog) {
            // User scrolled back up above Auctions mid-descent -> fade rope out & hop cleanly back to catalog cards
            ropeDescentRef.current = null;
            ropeFadeOutRef.current = { startMs: steppedNow, durationMs: 280 };
            perchOnVisibleCard(true, false);
          } else if (info.launchAnchor.rect.top < 72) {
            // User scrolled way past the Launch button -> fade cleanly until scrolled back
            shouldShow = false;
          } else {
            activeRopeGeom = info.geom;
            ropeAlpha = 1;
            const elapsedP = Math.min(
              1,
              (steppedNow - descent.startMs) / Math.max(1, descent.durationMs)
            );
            const timePt = computeRopeDescentPoint(
              info.geom.ropeTopX,
              info.geom.ropeTopY,
              info.geom.descentEndX,
              info.geom.descentEndY,
              elapsedP,
              cardSpriteSizeRef.current
            );

            // Keep Snezhok smoothly paced inside the visible viewport while scrolling through a tall auction lot list;
            // once the "Запустить" button enters view, glide cleanly all the way down to right above the button!
            const launchVisible = info.geom.descentEndY <= vh - 20;
            const maxVisibleY = vh - Math.round(cardSpriteSizeRef.current * 0.68);
            const desiredY = launchVisible
              ? Math.min(info.geom.descentEndY, timePt.y)
              : Math.min(timePt.y, Math.min(info.geom.descentEndY, maxVisibleY));
            const minStartY = Math.max(
              -Math.round(cardSpriteSizeRef.current * 0.35),
              info.geom.ropeTopY + 12
            );
            const clampedDesiredY = Math.max(minStartY, Math.min(info.geom.descentEndY, desiredY));
            descent.currentY += (clampedDesiredY - descent.currentY) * Math.min(1, dt * 8.5);
            descent.currentY = Math.max(minStartY, Math.min(info.geom.descentEndY, descent.currentY));

            const spanY = Math.max(1, info.geom.descentEndY - info.geom.ropeTopY);
            const lineFrac = Math.max(
              0,
              Math.min(1, (descent.currentY - info.geom.ropeTopY) / spanY)
            );
            const lineX = info.geom.ropeTopX + (info.geom.descentEndX - info.geom.ropeTopX) * lineFrac;
            const swayEnvelope = launchVisible ? Math.sin(Math.PI * Math.min(1, elapsedP)) : 0.75;
            const swayOffsetX = Math.sin((steppedNow / 1000) * 3.8) * 4.5 * swayEnvelope;

            x = lineX + swayOffsetX;
            y = descent.currentY;
            ropeDescentProgress = lineFrac;
            ropeTiltDeg = timePt.swayDeg;

            // Route the rope right through Snezhok's gripped hands as she slides down
            ropeMidX = x + Math.round(cardSpriteSizeRef.current * 0.03);
            ropeMidY = y - Math.round(cardSpriteSizeRef.current * 0.44);

            // Subtle golden rope-friction sparkles while actively gliding downward
            const stillMovingDown = Math.abs(clampedDesiredY - descent.currentY) > 4;
            if (
              stillMovingDown &&
              lineFrac > 0.08 &&
              lineFrac < 0.92 &&
              now - lastRopeSparkMsRef.current > 360
            ) {
              lastRopeSparkMsRef.current = now;
              spawnBurst(ropeMidX, ropeMidY, 'sparkle');
            }

            if (
              launchVisible &&
              elapsedP >= 0.8 &&
              Math.abs(descent.currentY - info.geom.descentEndY) <= 14
            ) {
              ropeDescentRef.current = null;
              // Begin rope fade-out & upward retraction as soon as Snezhok lets go to hop to the button!
              ropeFadeOutRef.current = { startMs: steppedNow, durationMs: 320 };
              spawnBurst(x, y - 8, 'dust');
              // Hop cleanly from above the button to stand to the RIGHT of the "Запустить" button!
              launchJump(info.geom.leanX, info.geom.leanY, 'auction_rope_lean', {
                baseDurationMs: 240,
                arcHeight: 42,
              });
            }
          }
        }
      } else if (phaseRef.current === 'auction_rope_lean') {
        if (isBetModalOpen || isOtherModalOpen || auctionOverlayOpen) {
          shouldShow = false;
        } else {
          const info = queryAuctionRopeGeometry(cardSpriteSizeRef.current);
          if (!info) {
            shouldShow = false;
          } else {
            const vh = window.innerHeight;
            const launchTop = info.launchAnchor.rect.top;
            if (launchTop > vh - 16) {
              // User scrolled back up away from "Запустить": hop back onto catalog cards if visible
              const hasVisibleCard = queryVisibleLotCards().some(
                (c) => c.bottom > 80 && c.top < vh - 40
              );
              if (hasVisibleCard) {
                const backToCard = perchOnVisibleCard(true, false);
                if (!backToCard) shouldShow = false;
              } else {
                shouldShow = false;
              }
            } else if (launchTop < 72) {
              // Scrolled far below the Auctions launch button -> fade cleanly until back in view
              shouldShow = false;
            } else {
              // Standing cleanly to the RIGHT of the "Запустить" button leaning her RIGHT palm onto it (no rope!)
              x = info.geom.leanX;
              y = info.geom.leanY;
            }
          }
        }
      } else if (phaseRef.current === 'perched_card') {
        if (isBetModalOpen || isOtherModalOpen || auctionOverlayOpen) {
          shouldShow = false;
        } else {
          const cachedSeated = lastSeatedCoordsRef.current;
          const needsDomCheck =
            layoutDirtyRef.current ||
            !cachedSeated ||
            cachedSeated.cardId !== currentCardIdRef.current;

          if (!needsDomCheck && cachedSeated) {
            x = cachedSeated.x;
            y = cachedSeated.y;
          } else {
            const vh = window.innerHeight;
            // Trigger rope descent early while the very last catalog title card is STILL visible!
            let startedRopeDescent = false;
            let ranAuctionRopeCheck = false;
            const elapsedSinceOffscreenCheck = now - lastOffscreenCheckMs;
            if (elapsedSinceOffscreenCheck > 100) {
              ranAuctionRopeCheck = true;
              lastOffscreenCheckMs = now;
              const auctionInfo = queryAuctionRopeGeometry(cardSpriteSizeRef.current);
              if (auctionInfo && shouldTriggerAuctionRopeDescent(auctionInfo, vh)) {
                startedRopeDescent = startRopeDescentToAuctions(steppedNow);
              }
            } else if (reducedMotionRef.current && offscreenRetryTimer === null) {
              offscreenRetryTimer = window.setTimeout(() => {
                offscreenRetryTimer = null;
                layoutDirtyRef.current = true;
                scheduleSingleFrame();
              }, Math.max(20, 110 - elapsedSinceOffscreenCheck));
            }

            if (!startedRopeDescent) {
              const cardEl = currentCardIdRef.current
                ? document.querySelector<HTMLElement>(
                    `[data-mascot-card-id="${CSS.escape(currentCardIdRef.current)}"]`
                  )
                : null;

              if (cardEl) {
                const rect = cardEl.getBoundingClientRect();
                const isOffscreen =
                  rect.width <= 0 ||
                  rect.height <= 0 ||
                  rect.top < 54 ||
                  rect.top > vh - 60;

                if (isOffscreen) {
                  lastSeatedCoordsRef.current = null;
                  const auctionInfo = queryAuctionRopeGeometry(cardSpriteSizeRef.current);
                  if (auctionInfo && shouldTriggerAuctionRopeDescent(auctionInfo, vh)) {
                    lastOffscreenCheckMs = now;
                    startRopeDescentToAuctions(steppedNow);
                  } else {
                    if (now - lastOffscreenCheckMs > 240) {
                      lastOffscreenCheckMs = now;
                      const found = perchOnVisibleCard(false, false);
                      if (!found) {
                        shouldShow = false;
                        layoutDirtyRef.current = false;
                      }
                    } else {
                      if (reducedMotionRef.current && offscreenRetryTimer === null) {
                        offscreenRetryTimer = window.setTimeout(() => {
                          offscreenRetryTimer = null;
                          layoutDirtyRef.current = true;
                          scheduleSingleFrame();
                        }, Math.max(20, 250 - (now - lastOffscreenCheckMs)));
                      }
                      if (rect.bottom < 64 || rect.top > vh - 40) {
                        // Never freeze sitting in mid-air over the Auctions header when the card is already off-screen
                        shouldShow = false;
                      }
                    }
                  }
                } else {
                  const seated = computeCardSeatedCoords(
                    rect,
                    seatRatioRef.current,
                    cardSpriteSizeRef.current
                  );
                  x = seated.x;
                  y = seated.y;
                  lastSeatedCoordsRef.current = {
                    cardId: currentCardIdRef.current,
                    x: seated.x,
                    y: seated.y,
                  };
                  if (ranAuctionRopeCheck) {
                    layoutDirtyRef.current = false;
                  }
                }
              } else {
                lastSeatedCoordsRef.current = null;
                const auctionInfo = queryAuctionRopeGeometry(cardSpriteSizeRef.current);
                if (
                  auctionInfo &&
                  shouldTriggerAuctionRopeDescent(auctionInfo, vh) &&
                  startRopeDescentToAuctions(steppedNow)
                ) {
                  // Started rope descent directly into Auctions
                } else {
                  shouldShow = false;
                  layoutDirtyRef.current = false;
                }
              }
            }
          }
        }
      } else if (phaseRef.current === 'modal_lean' || phaseRef.current === 'lucky_ready') {
        const ledge = getModalLedgeCoords(isDesktopRef.current);
        if (ledge) {
          x = ledge.x;
          y = ledge.y;
        } else if (!isBetModalOpen) {
          shouldShow = false;
        }
      } else if (phaseRef.current === 'button_press') {
        if (steppedNow >= stompHoldUntilRef.current && stompReturnScheduledRef.current) {
          stompReturnScheduledRef.current = false;
          const ledge = getModalLedgeCoords(isDesktopRef.current);
          if (ledge) {
            launchJump(ledge.x, ledge.y, 'modal_lean', {
              baseDurationMs: 260,
              arcHeight: 54,
            });
          } else {
            updatePhase('modal_lean');
          }
        }
      } else if (phaseRef.current === 'roulette_run') {
        const stage = getRouletteStageCoords();
        if (stage) {
          const liveSpeed = rouletteSpeedRef?.current ?? rouletteRef.current.speedRatio;
          const speed = Math.max(0.08, Math.min(1, liveSpeed));
          stridePhaseRef.current += dt * (4.5 + speed * 14.5) * MASCOT_SPEED_SCALE;

          const surgeX = (speed - 0.2) * 18 + Math.sin(stridePhaseRef.current * Math.PI) * 3.5;
          x = stage.x + surgeX;
          y = stage.y;

          if (now - lastRunDustMsRef.current > Math.max(240, 620 - speed * 380)) {
            lastRunDustMsRef.current = now;
            spawnBurst(x - 32, y - 4, 'dust');
          }
        } else {
          shouldShow = false;
        }
      } else if (phaseRef.current === 'roulette_outcome') {
        const stage = getRouletteStageCoords();
        if (stage) {
          x = stage.x;
          y = stage.y;
          const elapsed = Math.max(0, steppedNow - outcomeStartMsRef.current);
          if (outcomeKindRef.current === 'pitfall_0' && elapsed >= 1350 && !pitDroppedRef.current) {
            pitDroppedRef.current = true;
            setPitDropped(true);
          }
        } else {
          shouldShow = false;
        }
      }

      // Handle smooth rope fade-out & upward retraction right after Snezhok hops off the rope
      const fadeOut = ropeFadeOutRef.current;
      if (!activeRopeGeom && fadeOut) {
        const fadeP = (steppedNow - fadeOut.startMs) / Math.max(1, fadeOut.durationMs);
        if (fadeP >= 1) {
          ropeFadeOutRef.current = null;
        } else {
          const info = queryAuctionRopeGeometry(cardSpriteSizeRef.current);
          if (info) {
            activeRopeGeom = info.geom;
            const easedFade = 1 - Math.pow(1 - Math.max(0, fadeP), 2);
            ropeAlpha = Math.max(0, 1 - easedFade);
            ropeRecoilPx = easedFade * 46;
            ropeElasticSwayPx = Math.sin(fadeP * Math.PI * 2.5) * 5 * (1 - fadeP);
          }
        }
      }

      // Render or clear the pixel-art braided rappel rope canvas behind Snezhok
      const ropeCanvas = ropeCanvasRef.current;
      const shouldDrawRope = Boolean(activeRopeGeom && ropeAlpha > 0.01 && shouldShow);
      if (ropeCanvas && (shouldDrawRope || ropeCanvasDirtyRef.current)) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.round(vw * dpr);
        const targetH = Math.round(vh * dpr);
        if (ropeCanvas.width !== targetW || ropeCanvas.height !== targetH) {
          ropeCanvas.width = targetW;
          ropeCanvas.height = targetH;
        }
        const rCtx = ropeCanvas.getContext('2d');
        if (rCtx) {
          rCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          rCtx.clearRect(0, 0, vw, vh);
          rCtx.imageSmoothingEnabled = false;

          if (shouldDrawRope && activeRopeGeom) {
            ropeCanvasDirtyRef.current = true;
            const pxSize = isDesktopRef.current ? 2.5 : 2;
            const { ropeTopX, ropeTopY, ropeBottomX } = activeRopeGeom;
            const ropeBottomY = activeRopeGeom.ropeBottomY - ropeRecoilPx;

            rCtx.save();
            rCtx.globalAlpha = ropeAlpha;

            if (ropeMidX !== null && ropeMidY !== null) {
              // Upper segment: last catalog card -> Snezhok's gripping hands
              drawPixelRopeSegment(
                rCtx,
                ropeTopX,
                ropeTopY,
                ropeMidX,
                ropeMidY,
                ropeElasticSwayPx * 0.5,
                pxSize,
                vh
              );
              // Lower segment: Snezhok's hands -> dangling end above the "Запустить" button
              drawPixelRopeSegment(
                rCtx,
                ropeMidX,
                ropeMidY,
                ropeBottomX,
                ropeBottomY,
                ropeElasticSwayPx * 0.35,
                pxSize,
                vh
              );
            } else {
              drawPixelRopeSegment(
                rCtx,
                ropeTopX,
                ropeTopY,
                ropeBottomX,
                ropeBottomY,
                ropeElasticSwayPx,
                pxSize,
                vh
              );
            }

            if (ropeTopY >= -16 && ropeTopY <= vh + 16) {
              drawPixelRopeKnot(rCtx, ropeTopX, ropeTopY, pxSize, 'top_card');
            }
            if (ropeBottomY >= -16 && ropeBottomY <= vh + 16) {
              drawPixelRopeKnot(rCtx, ropeBottomX, ropeBottomY, pxSize, 'bottom_button');
            }

            rCtx.restore();
          } else {
            ropeCanvasDirtyRef.current = false;
          }
        }
      }

      const stompHoldProgress =
        phaseRef.current === 'button_press' && steppedNow < stompHoldUntilRef.current
          ? (steppedNow - stompHoldStartRef.current) /
            Math.max(1, stompHoldUntilRef.current - stompHoldStartRef.current)
          : -1;

      const clickBounceProgress =
        steppedNow < clickBounceUntilRef.current
          ? (steppedNow - clickBounceStartRef.current) /
            Math.max(1, clickBounceUntilRef.current - clickBounceStartRef.current)
          : -1;

      const luckyPerkProgress =
        steppedNow < luckyPerkUntilRef.current
          ? (steppedNow - luckyPerkStartRef.current) /
            Math.max(1, luckyPerkUntilRef.current - luckyPerkStartRef.current)
          : -1;

      const liveRouletteSpeed = rouletteSpeedRef?.current ?? rouletteRef.current.speedRatio;

      const sampled = sampleMascotAnimFrame({
        phase: phaseRef.current,
        steppedNowMs: steppedNow,
        isJumping,
        jumpProgress,
        jumpTiltDeg,
        buttonPressVariant: buttonPressVariantRef.current,
        stompHoldProgress,
        clickBounceProgress,
        luckyPerkProgress,
        stridePhase: stridePhaseRef.current,
        rouletteSpeed: liveRouletteSpeed,
        outcomeKind: outcomeKindRef.current,
        outcomeElapsedMs: Math.max(0, steppedNow - outcomeStartMsRef.current),
        ropeDescentProgress,
        ropeTiltDeg,
        reducedMotion: reducedMotionRef.current,
      });

      animFrameRef.current = sampled;

      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        x = posRef.current.x;
        y = posRef.current.y;
      } else {
        posRef.current.x = x;
        posRef.current.y = y;
      }

      if (actorWrapRef.current) {
        actorWrapRef.current.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        actorWrapRef.current.style.opacity = shouldShow ? '1' : '0';
        actorWrapRef.current.style.visibility = shouldShow ? 'visible' : 'hidden';
      }

      if (spriteInnerRef.current) {
        spriteInnerRef.current.style.transform = `translate3d(${sampled.bodyOffsetX.toFixed(1)}px, ${sampled.bodyOffsetY.toFixed(1)}px, 0) rotate(${sampled.bodyRotateDeg.toFixed(2)}deg) scale(${sampled.bodyScaleX.toFixed(3)}, ${sampled.bodyScaleY.toFixed(3)})`;
      }

      if (reducedMotionRef.current) {
        const poseSig = `${sampled.pose}:${shouldShow ? 1 : 0}`;
        if (poseSig !== lastReducedPoseRef.current) {
          lastReducedPoseRef.current = poseSig;
          setReducedMotionPoseKey((k) => k + 1);
        }
        rafId = 0;
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    let offscreenRetryTimer: number | null = null;
    const clearOffscreenRetryTimer = () => {
      if (offscreenRetryTimer !== null) {
        window.clearTimeout(offscreenRetryTimer);
        offscreenRetryTimer = null;
      }
    };

    const scheduleSingleFrame = () => {
      if (disposed || rafId !== 0) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      lastNow = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      clearOffscreenRetryTimer();
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        stopLoop();
      } else {
        scheduleSingleFrame();
      }
    };

    if (prefersReducedMotion) {
      reducedMotionKickRef.current = scheduleSingleFrame;
      tick(performance.now());
      window.addEventListener('scroll', scheduleSingleFrame, { passive: true });
      window.addEventListener('resize', scheduleSingleFrame, { passive: true });
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleVisibilityChange);
      }
      return () => {
        disposed = true;
        reducedMotionKickRef.current = null;
        stopLoop();
        window.removeEventListener('scroll', scheduleSingleFrame);
        window.removeEventListener('resize', scheduleSingleFrame);
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', handleVisibilityChange);
        }
      };
    }

    reducedMotionKickRef.current = null;
    scheduleSingleFrame();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    return () => {
      disposed = true;
      stopLoop();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [
    enabled,
    isBetModalOpen,
    isOtherModalOpen,
    launchJump,
    perchOnVisibleCard,
    prefersReducedMotion,
    rouletteSpeedRef,
    spawnBurst,
    startRopeDescentToAuctions,
    updatePhase,
  ]);

  useEffect(() => {
    if (!enabled || !prefersReducedMotion) return;
    reducedMotionKickRef.current?.();
  }, [enabled, prefersReducedMotion, phase, activeReaction, pitDropped, isJumpingState, facingLeft]);

  if (!enabled) return null;

  const isSignOutcome = activeReaction === 'sign_3' || activeReaction === 'sign_4';
  const isJackpotSign = activeReaction === 'sign_4';
  const isPitfall = activeReaction === 'pitfall_0' && pitOpen;
  const isRouletteHeroSize = phase === 'roulette_run' || phase === 'roulette_outcome';
  const isSeatedOnCard = phase === 'perched_card' && !isJumpingState;
  const isRappelling = phase === 'rope_descend';
  const isLeaningOnAuctionRope = phase === 'auction_rope_lean' && !isJumpingState;
  const isClickablePerch =
    (isSeatedOnCard || isLeaningOnAuctionRope) && !isBetModalOpen && !isOtherModalOpen && visible;

  // Slim brick wall pillar (half width, ~9% shorter) so Snezhok's palm rests flat directly on the top cap
  const brickWallWidthPx = Math.round(cardSpriteSizePx * 0.17);
  const brickWallHeightPx = Math.round(cardSpriteSizePx * 0.435);

  return (
    <div
      aria-hidden={!isClickablePerch}
      data-mascot-stage="snezhok"
      data-mascot-phase={phase}
      className="fixed inset-0 z-[60] isolate pointer-events-none overflow-hidden select-none"
    >
      {/* Crisp 16-bit braided pixel rope connecting the very last catalog title card down to above Auctions "Запустить" */}
      <canvas
        ref={ropeCanvasRef}
        aria-hidden="true"
        data-mascot-prop="auction-rope"
        className="fixed inset-0 w-full h-full pointer-events-none"
      />

      {/* Miniature pixel-art brick wall pillar in Investment modal for Snezhok to physically lean against */}
      <div
        ref={brickWallRef}
        data-mascot-prop="brick-wall"
        className="fixed top-0 left-0 will-change-transform transition-opacity duration-200 pointer-events-none opacity-0"
      >
        <div className="relative -translate-x-full -translate-y-full">
          <PixelBrickWallProp widthPx={brickWallWidthPx} heightPx={brickWallHeightPx} />
        </div>
      </div>

      {/* Transient particle VFX bursts (dust, sparkles, hearts, button press glow, confetti, pitfall smoke) */}
      {bursts.map((b) => (
        <div
          key={b.id}
          style={{ transform: `translate3d(${b.x.toFixed(0)}px, ${b.y.toFixed(0)}px, 0)` }}
          className="fixed top-0 left-0 pointer-events-none will-change-transform"
        >
          {b.kind === 'dust' && (
            <div className="relative -translate-x-1/2 -translate-y-1/2">
              <span className="mascot-vfx-dust absolute -left-3 top-0 w-2.5 h-2.5 rounded-full bg-[#D6C6A8]/70 blur-[1px]" />
              <span
                className="mascot-vfx-dust absolute left-1 -top-1 w-2 h-2 rounded-full bg-[#E8D8B8]/60 blur-[1px]"
                style={{ animationDelay: '60ms' }}
              />
              <span
                className="mascot-vfx-dust absolute -left-1 top-1 w-2 h-2 rounded-full bg-[#BFA986]/55 blur-[1px]"
                style={{ animationDelay: '110ms' }}
              />
            </div>
          )}

          {b.kind === 'smoke' && (
            <div className="relative -translate-x-1/2 -translate-y-1/2">
              <span className="mascot-vfx-smoke absolute -left-8 -top-3 w-10 h-10 rounded-full bg-[#C4B8A8]/55 blur-[3px]" />
              <span
                className="mascot-vfx-smoke absolute left-0 -top-6 w-12 h-12 rounded-full bg-[#E2D9CC]/45 blur-[4px]"
                style={{ animationDelay: '70ms' }}
              />
              <span
                className="mascot-vfx-smoke absolute -left-3 -top-2 w-9 h-9 rounded-full bg-[#9E9488]/50 blur-[3px]"
                style={{ animationDelay: '130ms' }}
              />
            </div>
          )}

          {b.kind === 'button_stomp' && (
            <div className="relative -translate-x-1/2 -translate-y-1/2">
              <span className="mascot-vfx-ring absolute -left-7 -top-3.5 w-14 h-7 rounded-full border-2 border-[#FCE199]/85" />
              <span className="mascot-vfx-spark absolute -left-6 -top-5 text-sm font-bold text-[#FCE199]">
                ✦
              </span>
              <span
                className="mascot-vfx-spark absolute left-3.5 -top-6 text-xs font-bold text-[#D4A853]"
                style={{ animationDelay: '60ms' }}
              >
                ✦
              </span>
            </div>
          )}

          {b.kind === 'sparkle' && (
            <div className="relative -translate-x-1/2 -translate-y-1/2">
              <span className="mascot-vfx-spark absolute -left-6 -top-4 text-base text-[#FDE047]">
                ✦
              </span>
              <span
                className="mascot-vfx-spark absolute left-4 -top-6 text-sm text-[#86EFAC]"
                style={{ animationDelay: '90ms' }}
              >
                ✧
              </span>
              <span
                className="mascot-vfx-spark absolute -left-1 -top-9 text-sm text-[#FCE199]"
                style={{ animationDelay: '150ms' }}
              >
                ✦
              </span>
            </div>
          )}

          {b.kind === 'heart' && (
            <div className="relative -translate-x-1/2 -translate-y-1/2">
              <span className="mascot-vfx-spark absolute -left-4 -top-4 text-base text-[#FB7185] drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                ♥
              </span>
              <span
                className="mascot-vfx-spark absolute left-3 -top-6 text-sm text-[#FDE047] drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]"
                style={{ animationDelay: '80ms' }}
              >
                ✦
              </span>
            </div>
          )}

          {b.kind === 'confetti' && (
            <div className="relative -translate-x-1/2 -translate-y-1/2">
              {[
                { dx: -40, dy: -28, color: '#FCE199', delay: '0ms' },
                { dx: -18, dy: -46, color: '#FB7185', delay: '50ms' },
                { dx: 16, dy: -48, color: '#86EFAC', delay: '80ms' },
                { dx: 40, dy: -30, color: '#38BDF8', delay: '110ms' },
                { dx: -26, dy: -16, color: '#F59E0B', delay: '140ms' },
                { dx: 28, dy: -18, color: '#FDE047', delay: '170ms' },
              ].map((c, idx) => (
                <span
                  key={idx}
                  className="mascot-vfx-confetti absolute w-2.5 h-2.5 rounded-[2px]"
                  style={{
                    left: `${c.dx}px`,
                    top: `${c.dy}px`,
                    backgroundColor: c.color,
                    animationDelay: c.delay,
                    boxShadow: `0 0 8px ${c.color}`,
                  }}
                />
              ))}
            </div>
          )}
        </div>
      ))}

      {/* Main anchored mascot actor (bottom-center aligned to posRef.x / posRef.y) */}
      <div
        ref={actorWrapRef}
        className="fixed top-0 left-0 will-change-transform opacity-0 invisible"
      >
        <div className="relative -translate-x-1/2 -translate-y-full flex flex-col items-center">
          {/* Cartoon dark pitfall hole directly under enlarged Snezhok on ×0 */}
          {isPitfall && (
            <div
              aria-hidden="true"
              className={`mascot-pit-open absolute -bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black border-2 border-[#3F2A2A] shadow-[0_0_24px_rgba(0,0,0,0.95),inset_0_4px_12px_rgba(248,113,113,0.4)] z-0 ${
                isDesktop ? 'w-[128px] h-[30px]' : 'w-[98px] h-[24px]'
              }`}
            />
          )}

          {/* Pitfall portal clip mask sized to fit 2.4x enlarged Snezhok cleanly plunging inside the hole on ×0 */}
          <div
            className={`relative z-10 flex items-end justify-center ${
              isPitfall ? 'overflow-hidden pb-1.5' : 'overflow-visible'
            }`}
            style={
              isPitfall
                ? {
                    height: isDesktop ? '212px' : '162px',
                    width: isDesktop ? '224px' : '172px',
                  }
                : undefined
            }
          >
            <div
              ref={spriteInnerRef}
              style={{ transformOrigin: isSeatedOnCard ? '50% 64%' : '50% 92%' }}
              className="relative will-change-transform flex items-end justify-center"
            >
              {/* Jackpot golden halo behind enlarged Snezhok on ×4 */}
              {isJackpotSign && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(252,225,153,0.42)_0%,rgba(212,168,83,0.16)_52%,transparent_72%)] blur-md scale-125 animate-pulse"
                />
              )}

              {/* Grounded contact shadow: hidden while hanging mid-air on the rope; sits under seat on cards or boots when standing/leaning */}
              {!isPitfall && !isRappelling && (
                <div
                  aria-hidden="true"
                  className={`absolute left-1/2 -translate-x-1/2 rounded-full bg-black/75 blur-[3px] transition-all duration-150 ${
                    isJumpingState
                      ? 'bottom-0.5 w-7 h-2 opacity-30'
                      : isSeatedOnCard
                        ? 'bottom-[34%] w-12 h-2 opacity-85'
                        : isRouletteHeroSize
                          ? isDesktop
                            ? 'bottom-1 w-24 h-3.5 opacity-75'
                            : 'bottom-1 w-18 h-3 opacity-75'
                          : 'bottom-0.5 w-12 h-2 opacity-75'
                  }`}
                />
              )}

              {/* Orbiting dizzy stars overhead on ×0.5 stumble */}
              {showDizzyStars && (
                <div
                  aria-hidden="true"
                  className={`mascot-dizzy-orbit absolute -top-2 left-1/2 -translate-x-1/2 pointer-events-none z-30 ${
                    isDesktop ? 'w-28 h-8' : 'w-22 h-6'
                  }`}
                >
                  <span className="absolute left-0 top-1 text-base text-[#FDBA74] drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                    ★
                  </span>
                  <span className="absolute right-0 top-0 text-sm text-[#FDE047] drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                    ✦
                  </span>
                  <span className="absolute left-1/2 -translate-x-1/2 -top-1 text-xs text-[#FB923C] drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                    ★
                  </span>
                </div>
              )}

              {/* Anime comic sweat drop on ×0.75 mild slip */}
              {showSweatDrop && (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 22"
                  className={`mascot-sweat-drop absolute top-3 right-3 z-30 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] ${
                    isDesktop ? 'w-6 h-8' : 'w-5 h-7'
                  }`}
                >
                  <path
                    d="M8 1 C8 1 14 9 14 14 A6 6 0 1 1 2 14 C2 9 8 1 8 1 Z"
                    fill="#7DD3FC"
                    stroke="#0C4A6E"
                    strokeWidth="1.5"
                  />
                  <ellipse cx="6" cy="13" rx="1.4" ry="2.2" fill="#E0F2FE" />
                </svg>
              )}

              {/* Multiplier numeral mounted cleanly in the upper half of the 2x taller chalkboard well above Snezhok's head */}
              {isSignOutcome && activeMultiplier !== null && (
                <div
                  aria-hidden="true"
                  className={`absolute top-[9.5%] left-1/2 -translate-x-1/2 z-30 flex items-center justify-center font-mono font-extrabold tabular-nums leading-none tracking-tight whitespace-nowrap pointer-events-none ${
                    isJackpotSign
                      ? isDesktop
                        ? 'text-[34px] text-[#FFF3CA] drop-shadow-[0_2px_10px_rgba(252,225,153,0.85)]'
                        : 'text-[26px] text-[#FFF3CA] drop-shadow-[0_2px_8px_rgba(252,225,153,0.85)]'
                      : isDesktop
                        ? 'text-[30px] text-[#FDE047] drop-shadow-[0_2px_8px_rgba(212,168,83,0.7)]'
                        : 'text-[23px] text-[#FDE047] drop-shadow-[0_2px_6px_rgba(212,168,83,0.7)]'
                  }`}
                >
                  ×{activeMultiplier}!
                </div>
              )}

              {/* Interactive button wrapper when perched on a card; pure visual layer inside modals */}
              {isClickablePerch ? (
                <button
                  type="button"
                  onClick={handleMascotClick}
                  title="Снежок"
                  aria-label={
                    isLeaningOnAuctionRope
                      ? 'Снежок опирается правой рукой на кнопку запуска аукциона'
                      : 'Снежок — нажмите, чтобы она перепрыгнула на другую карточку'
                  }
                  className="relative pointer-events-auto cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] rounded-full transition-transform hover:scale-105 active:scale-95"
                >
                  <SnezhokMascotCanvas
                    frameRef={animFrameRef}
                    facingLeft={facingLeft}
                    sizePx={spriteSizePx}
                    staticPoseKey={reducedMotionPoseKey}
                  />
                </button>
              ) : (
                <div className="relative pointer-events-none">
                  <SnezhokMascotCanvas
                    frameRef={animFrameRef}
                    facingLeft={facingLeft}
                    sizePx={spriteSizePx}
                    staticPoseKey={reducedMotionPoseKey}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Lingering comic indicator above the dark pit once enlarged Snezhok has plummeted inside on ×0 */}
          {isPitfall && pitDropped && (
            <div
              aria-hidden="true"
              className="mascot-dizzy-orbit absolute -top-2 left-1/2 -translate-x-1/2 text-base text-[#FCA5A5] font-bold drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] z-20"
            >
              ×0
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
