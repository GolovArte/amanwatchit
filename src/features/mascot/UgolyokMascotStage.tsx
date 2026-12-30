import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  MASCOT_ROPE_DESCEND_BASE_MS,
  clearMascotCardOccupancy,
  computeAuctionRopeGeometry,
  computeCardSeatedCoords,
  computeParabolicArcPoint,
  computeRopeDescentPoint,
  getCardSeatFacingLeft,
  getMascotDisplaySizePx,
  getOtherMascotCardOccupancy,
  pickCardEdgeSeatRatio,
  pickLastRowLeftCardAnchor,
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
  type VisibleCardCandidate,
} from './mascotTypes';
import { sampleMascotAnimFrame, type MascotAnimFrame } from './mascotAnimator';
import { SnezhokMascotCanvas, preloadMascotSpritesFor } from './SnezhokMascotCanvas';
import {
  PixelBrickWallProp,
  drawPixelRopeKnot,
  drawPixelRopeSegment,
  getButtonTargetOffset,
  isAuctionOverlayCoveringPage,
  queryAuctionLaunchAnchor,
  queryAuctionSectionRect,
  queryVisibleLotCards,
  shouldTriggerAuctionRopeDescent,
} from './SnezhokMascotStage';
import { useMascotEnabled } from './useMascotEnabled';
import { UGOLYOK_V2_MASCOT_SPRITE_URLS } from '../dev/ugolyokAssets';
import { UgolyokCryingOverlay } from './UgolyokCryingOverlay';

export interface UgolyokMascotStageProps {
  /** Whether the Investment modal is currently open on the Home page. */
  isBetModalOpen: boolean;
  /** Whether a detail modal or watched modal is covering the catalog cards. */
  isOtherModalOpen: boolean;
  /** Whether the Lucky multiplier toggle inside the Investment modal is turned on. */
  luckyMode: boolean;
  /** Triggered when the user clicks the Lucky switch or Confirm button inside the Investment modal. */
  buttonClickEvent: MascotJumpPresetEvent | null;
  /** Triggered when a standard (non-lucky) bet succeeds so Ugolyok celebrates too. */
  regularBetSuccessSeq: number;
  /** True while LuckyBetRoulette is actively running or showing the spin stage. */
  rouletteActive: boolean;
  /** Dependency token that changes when catalog cards re-filter / re-sort / expand. */
  layoutVersion: string;
  /** True during the New Year quest when Snezhok is missing and Ugolyok cries for help. */
  cryingMode?: boolean;
  /** Clue progress displayed inside Ugolyok's crying speech bubbles. */
  questProgress?: { collected: number; required: number };
}

interface BurstEffect {
  id: number;
  x: number;
  y: number;
  kind: 'dust' | 'sparkle' | 'heart' | 'button_stomp' | 'confetti';
}

interface ActiveJump {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  startMs: number;
  durationMs: number;
  arcHeight: number;
  targetKind: 'card' | 'rope_grab' | 'auction_rope_lean' | 'modal_lean' | 'button_press';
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

const INITIAL_ANIM_FRAME: MascotAnimFrame = {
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

const CACHE_KEY = 'ugolyok_v2';

/**
 * Right-side Investment modal ledge coordinates directly opposite Snezhok (left side).
 * Ugolyok stands with facingLeft=true so her outstretched palm rests on her right-side brick wall pillar.
 */
function getUgolyokModalLedgeCoords(isDesktop: boolean): { x: number; y: number } | null {
  const ledge = document.querySelector<HTMLElement>('[data-mascot-anchor="bet-modal-ledge"]');
  if (!ledge) return null;
  const rect = ledge.getBoundingClientRect();
  if (rect.width <= 0) return null;
  return {
    x: rect.right - (isDesktop ? 62 : 48),
    y: rect.top + 3,
  };
}

/**
 * Computes where Ugolyok should land to press either the Lucky switch (right pill)
 * or the Confirm submit button (center), mirroring Snezhok's varied press animations.
 */
function getUgolyokButtonTarget(
  btn: HTMLElement,
  rect: DOMRect,
  variant: MascotButtonPressVariant,
  spriteSizePx: number
): { x: number; y: number } {
  if (btn.getAttribute('role') === 'switch') {
    const dirOffset = variant === 'one_hand' ? -Math.round(spriteSizePx * 0.14) : 0;
    return {
      x: Math.max(rect.left + 28, rect.right - 34 + dirOffset),
      y: rect.top + Math.round(rect.height * 0.5) + Math.round(spriteSizePx * 0.1),
    };
  }
  return getButtonTargetOffset(rect, variant, spriteSizePx, true);
}

function queryUgolyokAuctionRopeGeometry(spriteSizePx: number): {
  geom: AuctionRopeGeometry;
  lastCard: VisibleCardCandidate;
  launchAnchor: { rect: DOMRect; isExactLaunchButton: boolean };
  auctionsRect: DOMRect | null;
} | null {
  const launchAnchor = queryAuctionLaunchAnchor();
  if (!launchAnchor) return null;
  const cards = queryVisibleLotCards();
  const lastCard = pickLastRowLeftCardAnchor(cards);
  if (!lastCard) return null;

  const geom = computeAuctionRopeGeometry(
    lastCard,
    launchAnchor.rect,
    window.innerWidth,
    spriteSizePx,
    launchAnchor.isExactLaunchButton,
    'left'
  );
  return { geom, lastCard, launchAnchor, auctionsRect: queryAuctionSectionRect() };
}

/**
 * Picks a visible lot card for Ugolyok v2 alongside Snezhok:
 * - They may sit on different cards OR on opposite corners of the same card.
 * - If only 1 card is visible, Ugolyok naturally takes the opposite edge of Snezhok's card.
 */
function pickUgolyokCardAnchor(
  cards: readonly VisibleCardCandidate[],
  viewportWidth: number,
  viewportHeight: number,
  currentCardId: string | null,
  preferRandom: boolean
): VisibleCardCandidate | null {
  const snezhokOcc = getOtherMascotCardOccupancy('ugolyok');
  const visible = cards.filter(
    (c) =>
      c.width >= 80 &&
      c.height >= 40 &&
      c.top >= 64 &&
      c.top <= viewportHeight - 80 &&
      c.right >= 40 &&
      c.left <= viewportWidth - 40
  );

  // When only 1 card is visible, share it on the opposite corner.
  if (visible.length === 1) {
    return visible[0];
  }

  // Usually pick a different card from Snezhok, while still allowing both sides of the same card.
  const avoidSnezhokCard =
    snezhokOcc.cardId && visible.length > 1 && Math.random() < 0.65
      ? visible.filter((c) => c.id !== snezhokOcc.cardId && c.id !== currentCardId)
      : [];

  if (avoidSnezhokCard.length > 0) {
    if (preferRandom) {
      const sorted = [...avoidSnezhokCard].sort((a, b) => a.top - b.top);
      const topBand = sorted.slice(0, Math.min(8, sorted.length));
      return topBand[Math.floor(Math.random() * topBand.length)];
    }
    const sorted = [...avoidSnezhokCard].sort((a, b) => {
      const rowDiff = Math.round(a.top / 60) - Math.round(b.top / 60);
      if (rowDiff !== 0) return rowDiff;
      return a.left - b.left;
    });
    // Prefer the second or right-side card so both mascots spread naturally across the top row.
    return sorted[Math.min(1, sorted.length - 1)];
  }

  return pickNextVisibleCardAnchor(cards, viewportWidth, viewportHeight, currentCardId, preferRandom);
}

/**
 * Interactive Ugolyok v2 chibi mascot stage for the Home Page ("Каталог" + "Аукционы"):
 * - Perches on visible catalog cards alongside Snezhok (different cards or opposite sides of the same card).
 * - Clicking Ugolyok spawns a heart burst and hops her to another visible card.
 * - Descends on a braided pixel rope tied to the bottom-left catalog card and stands on the LEFT side
 *   of the Auction launch button, leaning her outstretched palm onto its top-left edge.
 */
export const UgolyokMascotStage: React.FC<UgolyokMascotStageProps> = ({
  isBetModalOpen,
  isOtherModalOpen,
  luckyMode,
  buttonClickEvent,
  regularBetSuccessSeq,
  rouletteActive,
  layoutVersion,
  cryingMode = false,
  questProgress,
}) => {
  const { enabled: anyMascotEnabled, ugolyokEnabled, isDesktop, prefersReducedMotion } =
    useMascotEnabled();
  const enabled = cryingMode ? anyMascotEnabled : ugolyokEnabled;

  const [phase, setPhase] = useState<MascotPhase>('perched_card');
  const [facingLeft, setFacingLeft] = useState<boolean>(true);
  const [visible, setVisible] = useState<boolean>(false);
  const [isJumpingState, setIsJumpingState] = useState<boolean>(false);
  const [bursts, setBursts] = useState<BurstEffect[]>([]);
  const [reducedMotionPoseKey, setReducedMotionPoseKey] = useState<number>(0);

  const actorWrapRef = useRef<HTMLDivElement | null>(null);
  const spriteInnerRef = useRef<HTMLDivElement | null>(null);
  const brickWallRef = useRef<HTMLDivElement | null>(null);
  const ropeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<MascotAnimFrame>(INITIAL_ANIM_FRAME);
  const posRef = useRef<{ x: number; y: number; initialized: boolean }>({
    x: 120,
    y: 260,
    initialized: false,
  });

  const currentCardIdRef = useRef<string | null>(null);
  const seatSideRef = useRef<MascotCardEdgeSide>('left');
  const seatRatioRef = useRef<number>(pickCardEdgeSeatRatio('left', 0.45));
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
  const prevBetModalOpenRef = useRef<boolean>(false);
  const prevLuckyModeRef = useRef<boolean>(false);
  const prevButtonSeqRef = useRef<number>(0);
  const prevRegularSuccessSeqRef = useRef<number>(0);
  const rouletteActiveRef = useRef<boolean>(rouletteActive);
  rouletteActiveRef.current = rouletteActive;
  const isBetModalOpenRef = useRef<boolean>(isBetModalOpen);
  isBetModalOpenRef.current = isBetModalOpen;
  const isOtherModalOpenRef = useRef<boolean>(isOtherModalOpen);
  isOtherModalOpenRef.current = isOtherModalOpen;
  const lastBurstIdRef = useRef<number>(0);
  const timeoutIdsRef = useRef<Set<number>>(new Set());
  const ropeCanvasDirtyRef = useRef<boolean>(false);
  const layoutDirtyRef = useRef<boolean>(true);
  const lastSeatedCoordsRef = useRef<{ cardId: string | null; x: number; y: number } | null>(null);
  const isDesktopRef = useRef<boolean>(isDesktop);
  isDesktopRef.current = isDesktop;
  const reducedMotionRef = useRef<boolean>(prefersReducedMotion);
  reducedMotionRef.current = prefersReducedMotion;
  const lastReducedPoseRef = useRef<string>('');
  const reducedMotionKickRef = useRef<(() => void) | null>(null);

  const spriteSizePx = getMascotDisplaySizePx('perched_card', null, isDesktop);
  const spriteSizeRef = useRef<number>(spriteSizePx);
  spriteSizeRef.current = spriteSizePx;

  const scheduleTimeout = useCallback((fn: () => void, delayMs: number) => {
    const timerId = window.setTimeout(() => {
      timeoutIdsRef.current.delete(timerId);
      fn();
    }, delayMs);
    timeoutIdsRef.current.add(timerId);
    return timerId;
  }, []);

  useEffect(() => {
    const timeouts = timeoutIdsRef.current;
    return () => {
      for (const timerId of timeouts) {
        window.clearTimeout(timerId);
      }
      timeouts.clear();
      clearMascotCardOccupancy('ugolyok');
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    preloadMascotSpritesFor(CACHE_KEY, UGOLYOK_V2_MASCOT_SPRITE_URLS);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const markDirty = () => {
      layoutDirtyRef.current = true;
    };
    markDirty();
    window.addEventListener('scroll', markDirty, { passive: true });
    window.addEventListener('resize', markDirty, { passive: true });
    let bodyResizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && document.body) {
      bodyResizeObserver = new ResizeObserver(markDirty);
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
      clearMascotCardOccupancy('ugolyok');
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
        fromY - (phaseRef.current === 'perched_card' ? spriteSizeRef.current * 0.34 : 0),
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
            seatSideRef.current = getCardSeatFacingLeft(options.targetSeatRatio) ? 'left' : 'right';
            setFacingLeft(getCardSeatFacingLeft(options.targetSeatRatio));
          }
          setMascotCardOccupancy('ugolyok', currentCardIdRef.current, seatSideRef.current);
          updatePhase('perched_card');
        } else if (targetKind === 'rope_grab' || targetKind === 'auction_rope_lean') {
          ropeDescentRef.current = null;
          updatePhase('auction_rope_lean');
          setFacingLeft(true);
        } else if (targetKind === 'modal_lean') {
          updatePhase('modal_lean');
          setFacingLeft(true);
        } else if (targetKind === 'button_press') {
          updatePhase('modal_lean');
          setFacingLeft(true);
          spawnBurst(toX, toY, 'button_stomp');
        }
        return;
      }

      jumpRef.current = {
        fromX,
        fromY,
        toX,
        toY,
        startMs: quantizeMsTo24Fps(performance.now()),
        durationMs: scaleMascotDurationMs(options?.baseDurationMs ?? 420),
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

  const perchOnVisibleCard = useCallback(
    (animateJump: boolean, preferRandom = false) => {
      const cards = queryVisibleLotCards();
      const picked = pickUgolyokCardAnchor(
        cards,
        window.innerWidth,
        window.innerHeight,
        animateJump ? currentCardIdRef.current : null,
        preferRandom
      );
      if (!picked) {
        setVisible(false);
        clearMascotCardOccupancy('ugolyok');
        return false;
      }
      const cardEl = document.querySelector<HTMLElement>(
        `[data-mascot-card-id="${CSS.escape(picked.id)}"]`
      );
      if (!cardEl) return false;

      const snezhokOcc = getOtherMascotCardOccupancy('ugolyok');
      const preferredSide: MascotCardEdgeSide =
        snezhokOcc.cardId === picked.id
          ? snezhokOcc.side === 'right'
            ? 'left'
            : 'right'
          : animateJump
            ? Math.random() < 0.65
              ? seatSideRef.current === 'left'
                ? 'right'
                : 'left'
              : seatSideRef.current
            : Math.random() < 0.5
              ? 'left'
              : 'right';

      const nextSide = resolveMascotCardEdgeSide(picked.id, preferredSide, 'ugolyok');
      seatSideRef.current = nextSide;
      const nextSeatRatio = pickCardEdgeSeatRatio(nextSide);
      seatRatioRef.current = nextSeatRatio;
      setMascotCardOccupancy('ugolyok', picked.id, nextSide);

      const target = computeCardSeatedCoords(
        cardEl.getBoundingClientRect(),
        nextSeatRatio,
        spriteSizeRef.current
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

  const startRopeDescentToAuctions = useCallback(
    (steppedNowMs: number): boolean => {
      const info = queryUgolyokAuctionRopeGeometry(spriteSizeRef.current);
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
        setFacingLeft(true);
        return true;
      }

      const startPoint = computeRopeDescentPoint(
        geom.ropeTopX,
        geom.ropeTopY,
        geom.descentEndX,
        geom.descentEndY,
        0,
        spriteSizeRef.current
      );

      ropeFadeOutRef.current = null;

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
      setFacingLeft(true);
      if (geom.ropeTopY >= 0 && geom.ropeTopY <= vh) {
        spawnBurst(geom.ropeTopX, geom.ropeTopY + 6, 'dust');
      }
      return true;
    },
    [launchJump, spawnBurst, updatePhase]
  );

  // Initial card mount & re-anchor when filters/layout change (delayed slightly so Snezhok reserves first)
  useEffect(() => {
    if (!enabled) {
      setVisible(false);
      clearMascotCardOccupancy('ugolyok');
      return;
    }
    if (isBetModalOpen || isOtherModalOpen) {
      return;
    }

    const tryAttach = () => {
      if (
        phaseRef.current === 'rope_descend' ||
        phaseRef.current === 'auction_rope_lean'
      ) {
        const info = queryUgolyokAuctionRopeGeometry(spriteSizeRef.current);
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
            const safeSide = resolveMascotCardEdgeSide(
              currentCardIdRef.current,
              seatSideRef.current,
              'ugolyok'
            );
            if (safeSide !== seatSideRef.current) {
              seatSideRef.current = safeSide;
              seatRatioRef.current = pickCardEdgeSeatRatio(safeSide);
              setFacingLeft(getCardSeatFacingLeft(seatRatioRef.current));
              lastSeatedCoordsRef.current = null;
              layoutDirtyRef.current = true;
            }
            setMascotCardOccupancy('ugolyok', currentCardIdRef.current, seatSideRef.current);
            setVisible(true);
            return;
          }
        }
      }

      const perched = perchOnVisibleCard(posRef.current.initialized, false);
      if (!perched) {
        const info = queryUgolyokAuctionRopeGeometry(spriteSizeRef.current);
        if (info && shouldTriggerAuctionRopeDescent(info, window.innerHeight)) {
          startRopeDescentToAuctions(quantizeMsTo24Fps(performance.now()));
        }
      }
      if (reducedMotionRef.current) {
        reducedMotionKickRef.current?.();
      }
    };

    const timer1 = window.setTimeout(tryAttach, 60);
    const timer2 = window.setTimeout(tryAttach, 320);
    return () => {
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
    };
  }, [
    enabled,
    isBetModalOpen,
    isOtherModalOpen,
    layoutVersion,
    perchOnVisibleCard,
    startRopeDescentToAuctions,
  ]);

  // Transition between Lot Card <-> Investment Modal Right-Side Brick Wall Ledge (opposite Snezhok)
  useEffect(() => {
    if (!enabled) return;

    if (isBetModalOpen && !prevBetModalOpenRef.current) {
      prevBetModalOpenRef.current = true;
      ropeDescentRef.current = null;
      stompReturnScheduledRef.current = false;

      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          const ledge = getUgolyokModalLedgeCoords(isDesktopRef.current);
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
      stompReturnScheduledRef.current = false;

      if (!isOtherModalOpen) {
        const rafId = window.requestAnimationFrame(() => {
          const perched = perchOnVisibleCard(true, true);
          if (!perched) {
            startRopeDescentToAuctions(quantizeMsTo24Fps(performance.now()));
          }
        });
        return () => {
          window.cancelAnimationFrame(rafId);
        };
      }
    }
  }, [
    enabled,
    isBetModalOpen,
    isOtherModalOpen,
    launchJump,
    perchOnVisibleCard,
    startRopeDescentToAuctions,
  ]);

  // Lucky mode toggle perk sparkle reaction
  useEffect(() => {
    if (!enabled || !isBetModalOpen) {
      luckyPerkUntilRef.current = 0;
      prevLuckyModeRef.current = luckyMode;
      return;
    }
    if (luckyMode && !prevLuckyModeRef.current && !rouletteActive) {
      const now = performance.now();
      luckyPerkStartRef.current = now;
      luckyPerkUntilRef.current = now + scaleMascotDurationMs(650);
      spawnBurst(posRef.current.x, posRef.current.y - 44, 'sparkle');
    }
    prevLuckyModeRef.current = luckyMode;
  }, [enabled, isBetModalOpen, luckyMode, rouletteActive, spawnBurst]);

  // Lucky toggle & Confirm button press jump (never presses bet amount preset buttons!)
  useEffect(() => {
    if (!enabled || !isBetModalOpen || !buttonClickEvent || rouletteActive) return;
    if (buttonClickEvent.seq === prevButtonSeqRef.current) return;
    prevButtonSeqRef.current = buttonClickEvent.seq;

    const btn = buttonClickEvent.element;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nextVariant = pickNextButtonPressVariant(buttonPressVariantRef.current);
    buttonPressVariantRef.current = nextVariant;

    const target = getUgolyokButtonTarget(btn, rect, nextVariant, spriteSizeRef.current);

    luckyPerkUntilRef.current = 0;
    stompReturnScheduledRef.current = false;
    updatePhase('button_press');
    launchJump(target.x, target.y, 'button_press', {
      baseDurationMs: 215,
      arcHeight: 48,
      buttonElement: btn,
      buttonPressVariant: nextVariant,
    });
  }, [enabled, isBetModalOpen, buttonClickEvent, rouletteActive, launchJump, updatePhase]);

  // Standard bet celebration confetti burst
  useEffect(() => {
    if (!enabled) return;
    if (regularBetSuccessSeq <= 0 || regularBetSuccessSeq === prevRegularSuccessSeqRef.current) {
      return;
    }
    prevRegularSuccessSeqRef.current = regularBetSuccessSeq;
    spawnBurst(posRef.current.x, posRef.current.y - 42, 'confetti');
  }, [enabled, regularBetSuccessSeq, spawnBurst]);

  // Cancel any in-flight button press animation immediately when the roulette takes over
  useEffect(() => {
    if (!enabled || !rouletteActive) return;
    stompReturnScheduledRef.current = false;
    stompHoldUntilRef.current = 0;
    if (jumpRef.current?.targetKind === 'button_press') {
      jumpRef.current = null;
      setIsJumpingState(false);
    }
    if (phaseRef.current === 'button_press') {
      updatePhase('modal_lean');
    }
  }, [enabled, rouletteActive, updatePhase]);

  const handleMascotClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (
        !enabled ||
        isBetModalOpenRef.current ||
        isOtherModalOpenRef.current ||
        (phaseRef.current !== 'perched_card' && phaseRef.current !== 'auction_rope_lean')
      ) {
        return;
      }

      const now = performance.now();
      const bounceDuration = scaleMascotDurationMs(200);
      clickBounceStartRef.current = now;
      clickBounceUntilRef.current = now + bounceDuration;
      spawnBurst(posRef.current.x, posRef.current.y - spriteSizeRef.current * 0.72, 'heart');

      if (phaseRef.current === 'perched_card') {
        scheduleTimeout(() => {
          if (
            phaseRef.current === 'perched_card' &&
            !isBetModalOpenRef.current &&
            !isOtherModalOpenRef.current
          ) {
            perchOnVisibleCard(true, true);
          }
        }, Math.round(bounceDuration * 0.72));
      }
    },
    [enabled, perchOnVisibleCard, scheduleTimeout, spawnBurst]
  );

  // Main unified 24 FPS animation sampler + live DOM anchor tracking loop
  useEffect(() => {
    if (!enabled) return;

    let rafId = 0;
    let disposed = false;
    let lastNow = performance.now();
    let lastOffscreenCheckMs = 0;
    let offscreenRetryTimer: number | null = null;
    const clearOffscreenRetryTimer = () => {
      if (offscreenRetryTimer !== null) {
        window.clearTimeout(offscreenRetryTimer);
        offscreenRetryTimer = null;
      }
    };

    const tick = (now: number) => {
      if (disposed || (typeof document !== 'undefined' && document.hidden)) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.004, (now - lastNow) / 1000));
      lastNow = now;
      const steppedNow = quantizeMsTo24Fps(now);

      // Keep Ugolyok's mirrored brick wall anchored to the right side of the Investment modal bottom ledge
      if (brickWallRef.current) {
        const showWall = isBetModalOpen && !rouletteActiveRef.current && !isOtherModalOpen;
        if (showWall) {
          const ledge = getUgolyokModalLedgeCoords(isDesktopRef.current);
          if (ledge) {
            const wallLeftOffset = Math.round(spriteSizeRef.current * 0.11);
            const wallX = ledge.x + wallLeftOffset;
            brickWallRef.current.style.transform = `translate3d(${wallX.toFixed(1)}px, ${ledge.y.toFixed(1)}px, 0)`;
            brickWallRef.current.style.opacity = '1';
          } else {
            brickWallRef.current.style.opacity = '0';
          }
        } else {
          brickWallRef.current.style.opacity = '0';
        }
      }

      const auctionOverlayOpen = isAuctionOverlayCoveringPage();
      let shouldShow = isBetModalOpen
        ? !isOtherModalOpen && !rouletteActiveRef.current
        : !isOtherModalOpen && !auctionOverlayOpen;
      let isJumping = false;
      let jumpProgress = 0;
      let jumpTiltDeg = 0;
      let x = posRef.current.x;
      let y = posRef.current.y;
      let activeRopeGeom: AuctionRopeGeometry | null = null;
      let ropeAlpha = 0;
      let ropeRecoilPx = 0;
      let ropeElasticSwayPx = 0;
      let ropeMidX: number | null = null;
      let ropeMidY: number | null = null;
      let ropeDescentProgress = 0;
      let ropeTiltDeg = 0;

      const activeJump = jumpRef.current;
      if (activeJump) {
        isJumping = true;
        const rawT = Math.max(
          0,
          Math.min(1, (steppedNow - activeJump.startMs) / Math.max(1, activeJump.durationMs))
        );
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
              spriteSizeRef.current
            );
            destX = p.x;
            destY = p.y;
          }
        } else if (activeJump.targetKind === 'rope_grab') {
          const info = queryUgolyokAuctionRopeGeometry(spriteSizeRef.current);
          if (info) {
            destX = info.geom.ropeTopX;
            destY = info.geom.ropeTopY + 14;
            activeRopeGeom = info.geom;
            ropeAlpha = 1;
          }
        } else if (activeJump.targetKind === 'auction_rope_lean') {
          const info = queryUgolyokAuctionRopeGeometry(spriteSizeRef.current);
          if (info) {
            destX = info.geom.leanX;
            destY = info.geom.leanY;
          }
        } else if (activeJump.targetKind === 'modal_lean') {
          const ledge = getUgolyokModalLedgeCoords(isDesktopRef.current);
          if (ledge) {
            destX = ledge.x;
            destY = ledge.y;
          }
        } else if (activeJump.targetKind === 'button_press' && activeJump.buttonElement) {
          const r = activeJump.buttonElement.getBoundingClientRect();
          if (r.width > 0) {
            const offset = getUgolyokButtonTarget(
              activeJump.buttonElement,
              r,
              activeJump.buttonPressVariant ?? buttonPressVariantRef.current,
              spriteSizeRef.current
            );
            destX = offset.x;
            destY = offset.y;
          }
        }

        const arc = computeParabolicArcPoint(
          activeJump.fromX,
          activeJump.fromY,
          destX,
          destY,
          rawT,
          activeJump.arcHeight
        );
        x = arc.x;
        y = arc.y;
        jumpProgress = arc.t;
        jumpTiltDeg = arc.tiltDeg;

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
            setMascotCardOccupancy('ugolyok', currentCardIdRef.current, seatSideRef.current);
            updatePhase('perched_card');
            setFacingLeft(getCardSeatFacingLeft(landedRatio));
            spawnBurst(x, y - spriteSizeRef.current * 0.34, 'dust');
          } else if (activeJump.targetKind === 'rope_grab') {
            ropeDescentRef.current = {
              startMs: steppedNow,
              durationMs: scaleMascotDurationMs(MASCOT_ROPE_DESCEND_BASE_MS),
              lastCardId: activeJump.targetCardId ?? currentCardIdRef.current ?? '',
              currentY: y,
            };
            updatePhase('rope_descend');
            setFacingLeft(true);
            spawnBurst(x, y - 10, 'dust');
          } else if (activeJump.targetKind === 'auction_rope_lean') {
            updatePhase('auction_rope_lean');
            setFacingLeft(true);
            spawnBurst(x, y - 2, 'dust');
          } else if (activeJump.targetKind === 'modal_lean') {
            updatePhase('modal_lean');
            setFacingLeft(true);
            spawnBurst(x, y, 'dust');
          } else if (activeJump.targetKind === 'button_press') {
            if (rouletteActiveRef.current) {
              stompReturnScheduledRef.current = false;
              updatePhase('modal_lean');
            } else {
              const holdMs = scaleMascotDurationMs(170);
              stompHoldStartRef.current = steppedNow;
              stompHoldUntilRef.current = steppedNow + holdMs;
              stompReturnScheduledRef.current = true;
              setFacingLeft(true);
              const btn = activeJump.buttonElement;
              const btnRect = btn?.getBoundingClientRect();
              const isSwitch = btn?.getAttribute('role') === 'switch';
              const burstX = btnRect
                ? isSwitch
                  ? btnRect.right - 34
                  : btnRect.left + btnRect.width / 2
                : x;
              const burstY = btnRect ? btnRect.top + (isSwitch ? btnRect.height * 0.5 : 4) : y - 4;
              spawnBurst(burstX, burstY, 'button_stomp');

              if (btn && !reducedMotionRef.current) {
                try {
                  btn.animate(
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
        }
      } else if (phaseRef.current === 'modal_lean' || phaseRef.current === 'lucky_ready') {
        const ledge = getUgolyokModalLedgeCoords(isDesktopRef.current);
        if (ledge && isBetModalOpen && !rouletteActiveRef.current) {
          x = ledge.x;
          y = ledge.y;
        } else if (!isBetModalOpen || rouletteActiveRef.current) {
          shouldShow = false;
        }
      } else if (phaseRef.current === 'button_press') {
        if (steppedNow >= stompHoldUntilRef.current && stompReturnScheduledRef.current) {
          stompReturnScheduledRef.current = false;
          const ledge = getUgolyokModalLedgeCoords(isDesktopRef.current);
          if (ledge && isBetModalOpen && !rouletteActiveRef.current) {
            launchJump(ledge.x, ledge.y, 'modal_lean', {
              baseDurationMs: 260,
              arcHeight: 54,
            });
          } else {
            updatePhase('modal_lean');
          }
        }
      } else if (phaseRef.current === 'rope_descend') {
        if (isBetModalOpen || isOtherModalOpen || auctionOverlayOpen) {
          shouldShow = false;
        } else {
          const info = queryUgolyokAuctionRopeGeometry(spriteSizeRef.current);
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
            ropeDescentRef.current = null;
            ropeFadeOutRef.current = { startMs: steppedNow, durationMs: 280 };
            perchOnVisibleCard(true, false);
          } else if (info.launchAnchor.rect.top < 72) {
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
              spriteSizeRef.current
            );

            const launchVisible = info.geom.descentEndY <= vh - 20;
            const maxVisibleY = vh - Math.round(spriteSizeRef.current * 0.68);
            const desiredY = launchVisible
              ? Math.min(info.geom.descentEndY, timePt.y)
              : Math.min(timePt.y, Math.min(info.geom.descentEndY, maxVisibleY));
            const minStartY = Math.max(
              -Math.round(spriteSizeRef.current * 0.35),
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
            const swayOffsetX = Math.sin((steppedNow / 1000) * 3.8 + 0.7) * 4.5 * swayEnvelope;

            x = lineX + swayOffsetX;
            y = descent.currentY;
            ropeDescentProgress = lineFrac;
            ropeTiltDeg = timePt.swayDeg;

            // Route the rope right through Ugolyok's gripped hands (mirrored horizontally)
            ropeMidX = x - Math.round(spriteSizeRef.current * 0.03);
            ropeMidY = y - Math.round(spriteSizeRef.current * 0.44);

            const stillMovingDown = Math.abs(clampedDesiredY - descent.currentY) > 4;
            if (
              stillMovingDown &&
              lineFrac > 0.08 &&
              lineFrac < 0.92 &&
              now - lastRopeSparkMsRef.current > 380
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
              ropeFadeOutRef.current = { startMs: steppedNow, durationMs: 320 };
              spawnBurst(x, y - 8, 'dust');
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
          const info = queryUgolyokAuctionRopeGeometry(spriteSizeRef.current);
          if (!info) {
            shouldShow = false;
          } else {
            const vh = window.innerHeight;
            const launchTop = info.launchAnchor.rect.top;
            if (launchTop > vh - 16) {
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
              shouldShow = false;
            } else {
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
            let startedRopeDescent = false;
            let ranAuctionRopeCheck = false;
            const elapsedSinceOffscreenCheck = now - lastOffscreenCheckMs;
            if (elapsedSinceOffscreenCheck > 100) {
              ranAuctionRopeCheck = true;
              lastOffscreenCheckMs = now;
              const auctionInfo = queryUgolyokAuctionRopeGeometry(spriteSizeRef.current);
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
                  const auctionInfo = queryUgolyokAuctionRopeGeometry(spriteSizeRef.current);
                  if (auctionInfo && shouldTriggerAuctionRopeDescent(auctionInfo, vh)) {
                    lastOffscreenCheckMs = now;
                    startRopeDescentToAuctions(steppedNow);
                  } else if (now - lastOffscreenCheckMs > 240) {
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
                      shouldShow = false;
                    }
                  }
                } else {
                  // Guard against Snezhok landing on the exact same corner dynamically
                  const safeSide = currentCardIdRef.current
                    ? resolveMascotCardEdgeSide(
                        currentCardIdRef.current,
                        seatSideRef.current,
                        'ugolyok'
                      )
                    : seatSideRef.current;
                  if (safeSide !== seatSideRef.current) {
                    seatSideRef.current = safeSide;
                    seatRatioRef.current = pickCardEdgeSeatRatio(safeSide);
                    setFacingLeft(getCardSeatFacingLeft(seatRatioRef.current));
                  }
                  if (currentCardIdRef.current) {
                    setMascotCardOccupancy('ugolyok', currentCardIdRef.current, seatSideRef.current);
                  }

                  const seated = computeCardSeatedCoords(
                    rect,
                    seatRatioRef.current,
                    spriteSizeRef.current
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
                const auctionInfo = queryUgolyokAuctionRopeGeometry(spriteSizeRef.current);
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
      }

      posRef.current.x = x;
      posRef.current.y = y;

      // Rope fade-out & elastic recoil right after releasing onto the button
      const fadeOut = ropeFadeOutRef.current;
      if (!activeRopeGeom && fadeOut) {
        const ft = (steppedNow - fadeOut.startMs) / Math.max(1, fadeOut.durationMs);
        if (ft >= 1) {
          ropeFadeOutRef.current = null;
        } else {
          const info = queryUgolyokAuctionRopeGeometry(spriteSizeRef.current);
          if (info) {
            activeRopeGeom = info.geom;
            const span = Math.max(40, info.geom.ropeBottomY - info.geom.ropeTopY);
            ropeAlpha = Math.max(0, 1 - ft * 1.15);
            ropeRecoilPx = ft * Math.min(84, span * 0.35);
            ropeElasticSwayPx = Math.sin(ft * Math.PI * 3) * 14 * (1 - ft);
          } else {
            ropeFadeOutRef.current = null;
          }
        }
      }

      // Render or clear the pixel-art braided rappel rope canvas behind Ugolyok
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
        stridePhase: 0,
        rouletteSpeed: 0,
        outcomeKind: null,
        outcomeElapsedMs: 0,
        ropeDescentProgress,
        ropeTiltDeg,
        reducedMotion: reducedMotionRef.current,
      });

      animFrameRef.current = sampled;

      if (reducedMotionRef.current) {
        const poseSig = `${sampled.pose}:${phaseRef.current}`;
        if (poseSig !== lastReducedPoseRef.current) {
          lastReducedPoseRef.current = poseSig;
          setReducedMotionPoseKey((k) => k + 1);
        }
      }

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
        spriteInnerRef.current.style.transform = `translate3d(${sampled.bodyOffsetX.toFixed(
          1
        )}px, ${sampled.bodyOffsetY.toFixed(1)}px, 0) rotate(${sampled.bodyRotateDeg.toFixed(
          2
        )}deg) scale(${sampled.bodyScaleX.toFixed(3)}, ${sampled.bodyScaleY.toFixed(3)})`;
      }

      if (!reducedMotionRef.current) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const scheduleSingleFrame = () => {
      if (disposed || rafId !== 0) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      rafId = window.requestAnimationFrame(tick);
    };

    reducedMotionKickRef.current = scheduleSingleFrame;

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
        lastNow = performance.now();
        layoutDirtyRef.current = true;
        scheduleSingleFrame();
      }
    };

    const handleReducedMotionAnchorEvent = () => {
      if (!reducedMotionRef.current) return;
      layoutDirtyRef.current = true;
      scheduleSingleFrame();
    };

    scheduleSingleFrame();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    if (reducedMotionRef.current) {
      window.addEventListener('scroll', handleReducedMotionAnchorEvent, { passive: true });
      window.addEventListener('resize', handleReducedMotionAnchorEvent, { passive: true });
    }

    return () => {
      disposed = true;
      reducedMotionKickRef.current = null;
      stopLoop();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      window.removeEventListener('scroll', handleReducedMotionAnchorEvent);
      window.removeEventListener('resize', handleReducedMotionAnchorEvent);
    };
  }, [
    enabled,
    isBetModalOpen,
    isOtherModalOpen,
    prefersReducedMotion,
    launchJump,
    perchOnVisibleCard,
    spawnBurst,
    startRopeDescentToAuctions,
    updatePhase,
  ]);

  useEffect(() => {
    if (!enabled || !prefersReducedMotion) return;
    reducedMotionKickRef.current?.();
  }, [enabled, prefersReducedMotion, phase, isJumpingState, facingLeft, rouletteActive]);

  if (!enabled) return null;

  const isSeatedOnCard = phase === 'perched_card' && !isJumpingState;
  const isRappelling = phase === 'rope_descend';
  const isLeaningOnAuctionRope = phase === 'auction_rope_lean' && !isJumpingState;
  const isClickablePerch =
    (isSeatedOnCard || isLeaningOnAuctionRope) && !isBetModalOpen && !isOtherModalOpen && visible;

  const brickWallWidthPx = Math.round(spriteSizePx * 0.17);
  const brickWallHeightPx = Math.round(spriteSizePx * 0.435);

  return (
    <div
      aria-hidden={!isClickablePerch}
      data-mascot-stage="ugolyok"
      data-mascot-phase={phase}
      className="fixed inset-0 z-[59] isolate pointer-events-none overflow-hidden select-none"
    >
      {/* Crisp 16-bit braided pixel rope connecting the bottom-left catalog card down to above Auctions "Запустить" */}
      <canvas
        ref={ropeCanvasRef}
        aria-hidden="true"
        data-mascot-prop="ugolyok-auction-rope"
        className="fixed inset-0 w-full h-full pointer-events-none"
      />

      {/* Miniature pixel-art brick wall pillar in Investment modal opposite Snezhok for Ugolyok to physically lean against */}
      <div
        ref={brickWallRef}
        data-mascot-prop="ugolyok-brick-wall"
        className="fixed top-0 left-0 will-change-transform transition-opacity duration-200 pointer-events-none opacity-0"
      >
        <div className="relative -translate-y-full scale-x-[-1]">
          <PixelBrickWallProp widthPx={brickWallWidthPx} heightPx={brickWallHeightPx} />
        </div>
      </div>

      {/* Transient particle VFX bursts (dust, sparkles, hearts, button press glow, confetti) */}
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

          {b.kind === 'sparkle' && (
            <div className="relative -translate-x-1/2 -translate-y-1/2">
              <span className="mascot-vfx-spark absolute -left-6 -top-4 text-base text-[#FDE047]">
                ✦
              </span>
              <span
                className="mascot-vfx-spark absolute left-4 -top-6 text-sm text-[#FB923C]"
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

      {/* Main anchored Ugolyok v2 actor (bottom-center aligned to posRef.x / posRef.y) */}
      <div
        ref={actorWrapRef}
        className="fixed top-0 left-0 will-change-transform opacity-0 invisible"
      >
        <div className="relative -translate-x-1/2 -translate-y-full flex flex-col items-center">
          <div
            ref={spriteInnerRef}
            style={{ transformOrigin: isSeatedOnCard ? '50% 64%' : '50% 92%' }}
            className="relative will-change-transform flex items-end justify-center"
          >
            {!isRappelling && (
              <div
                aria-hidden="true"
                className={`absolute left-1/2 -translate-x-1/2 rounded-full bg-black/75 blur-[3px] transition-all duration-150 ${
                  isJumpingState
                    ? 'bottom-0.5 w-7 h-2 opacity-30'
                    : isSeatedOnCard
                      ? 'bottom-[34%] w-12 h-2 opacity-85'
                      : 'bottom-0.5 w-12 h-2 opacity-75'
                }`}
              />
            )}

            {isClickablePerch ? (
              <button
                type="button"
                onClick={handleMascotClick}
                title={cryingMode ? 'Уголёк скучает по Снежку' : 'Уголёк'}
                aria-label={
                  cryingMode
                    ? 'Уголёк плачет из-за пропажи Снежка — помогите найти улики'
                    : isLeaningOnAuctionRope
                      ? 'Уголёк опирается рукой на кнопку запуска аукциона'
                      : 'Уголёк — нажмите, чтобы она перепрыгнула на другую карточку'
                }
                className="relative pointer-events-auto cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] rounded-full transition-transform hover:scale-105 active:scale-95"
              >
                <SnezhokMascotCanvas
                  frameRef={animFrameRef}
                  facingLeft={facingLeft}
                  sizePx={spriteSizePx}
                  staticPoseKey={reducedMotionPoseKey}
                  cacheKey={CACHE_KEY}
                  spriteUrls={UGOLYOK_V2_MASCOT_SPRITE_URLS}
                />
                {cryingMode && (
                  <UgolyokCryingOverlay
                    variant="catalog"
                    collectedCount={questProgress?.collected ?? 0}
                    requiredClues={questProgress?.required ?? 7}
                  />
                )}
              </button>
            ) : (
              <div className="relative pointer-events-none">
                <SnezhokMascotCanvas
                  frameRef={animFrameRef}
                  facingLeft={facingLeft}
                  sizePx={spriteSizePx}
                  staticPoseKey={reducedMotionPoseKey}
                  cacheKey={CACHE_KEY}
                  spriteUrls={UGOLYOK_V2_MASCOT_SPRITE_URLS}
                />
                {cryingMode && (
                  <UgolyokCryingOverlay
                    variant="catalog"
                    collectedCount={questProgress?.collected ?? 0}
                    requiredClues={questProgress?.required ?? 7}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
