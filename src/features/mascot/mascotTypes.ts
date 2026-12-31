import type { LuckyMultiplier } from '../../types';

/** Target frame rate for all Snezhok mascot frame-by-frame animations. */
export const MASCOT_ANIMATION_FPS = 24;

/** Duration of a single mascot animation frame in milliseconds (~41.67ms). */
export const MASCOT_FRAME_MS = 1000 / MASCOT_ANIMATION_FPS;

/** Global speed multiplier (50% slower than baseline = 0.5x speed, 2x timing duration). */
export const MASCOT_SPEED_SCALE = 0.5;

/**
 * Fraction of the sitting sprite height below her hips/palms seat line (dangling legs).
 * Shifting the bottom-anchored sprite downward by this fraction places her seat & palms
 * physically flush onto the card's top edge with zero air gap.
 */
export const MASCOT_SIT_SEAT_DROP_RATIO = 0.36;

/** Baseline duration (ms, before MASCOT_SPEED_SCALE) for Snezhok's smooth rope rappel down to Auctions. */
export const MASCOT_ROPE_DESCEND_BASE_MS = 820;

/**
 * Exact normalized offset of Snezhok's outstretched RIGHT palm in snezhok_lean_a / snezhok_lean_b
 * (unflipped, facingLeft = false) relative to her bottom-center anchor (0.50, 1.00).
 * Palm extends to viewer's left (-X) at ~53.5% height from top (-0.465 Y from boots), matching the leaning reference photo.
 */
export const MASCOT_ROPE_LEAN_PALM_OFFSET_X_RATIO = 0.215;
export const MASCOT_ROPE_LEAN_PALM_OFFSET_Y_RATIO = 0.465;

export type MascotSpritePose =
  | 'sit_a'
  | 'sit_b'
  | 'lean_a'
  | 'lean_b'
  | 'stand'
  | 'crouch'
  | 'jump_air'
  | 'press_double_hand'
  | 'press_one_hand'
  | 'press_fist_bonk'
  | 'run_1'
  | 'run_2'
  | 'run_3'
  | 'run_4'
  | 'stumble'
  | 'fall_panic'
  | 'sign_a'
  | 'sign_b'
  | 'broom_walk_1'
  | 'broom_walk_2'
  | 'broom_walk_3'
  | 'sweep_1'
  | 'sweep_2'
  | 'gaze_normal'
  | 'gaze_shock'
  | 'pull_1'
  | 'pull_2'
  | 'pant_lying';

/**
 * Dedicated Snezhok chibi mascot frames (100% independent of Eldoria assets).
 */
export const MASCOT_SPRITE_URLS: Record<MascotSpritePose, string> = {
  sit_a: '/assets/mascot/snezhok_sit_a.webp',
  sit_b: '/assets/mascot/snezhok_sit_b.webp',
  lean_a: '/assets/mascot/snezhok_lean_a.webp',
  lean_b: '/assets/mascot/snezhok_lean_b.webp',
  stand: '/assets/mascot/snezhok_stand.webp',
  crouch: '/assets/mascot/snezhok_crouch.webp',
  jump_air: '/assets/mascot/snezhok_jump_air.webp',
  press_double_hand: '/assets/mascot/snezhok_press_double_hand.webp',
  press_one_hand: '/assets/mascot/snezhok_press_one_hand.webp',
  press_fist_bonk: '/assets/mascot/snezhok_press_fist_bonk.webp',
  run_1: '/assets/mascot/snezhok_run_1.webp',
  run_2: '/assets/mascot/snezhok_run_2.webp',
  run_3: '/assets/mascot/snezhok_run_3.webp',
  run_4: '/assets/mascot/snezhok_run_4.webp',
  stumble: '/assets/mascot/snezhok_stumble.webp',
  fall_panic: '/assets/mascot/snezhok_fall_panic.webp',
  sign_a: '/assets/mascot/snezhok_sign_a.webp?v=2',
  sign_b: '/assets/mascot/snezhok_sign_b.webp?v=2',
  broom_walk_1: '/assets/mascot/snezhok_broom_walk_1.webp?v=2',
  broom_walk_2: '/assets/mascot/snezhok_broom_walk_2.webp?v=2',
  broom_walk_3: '/assets/mascot/snezhok_broom_walk_3.webp',
  sweep_1: '/assets/mascot/snezhok_sweep_1.webp',
  sweep_2: '/assets/mascot/snezhok_sweep_2.webp',
  gaze_normal: '/assets/mascot/snezhok_gaze_normal.webp',
  gaze_shock: '/assets/mascot/snezhok_gaze_shock.webp',
  pull_1: '/assets/mascot/snezhok_pull_1.webp',
  pull_2: '/assets/mascot/snezhok_pull_2.webp',
  pant_lying: '/assets/mascot/snezhok_pant_lying.webp',
};

export const MASCOT_RUN_POSES: readonly MascotSpritePose[] = [
  'run_1',
  'run_2',
  'run_3',
  'run_4',
];

export const MASCOT_BROOM_WALK_POSES: readonly MascotSpritePose[] = [
  'broom_walk_1',
  'broom_walk_2',
  'broom_walk_3',
  'broom_walk_2',
];

export type NewsMascotPhase =
  | 'walk_in'
  | 'sweeping'
  | 'notice_turn'
  | 'amazed_stare';

export const NEWS_MASCOT_TIMINGS_MS = {
  walkInMs: 2800,
  sweepDurationMs: 4800,
  sweepStrokeMs: 800,
  noticeTurnMs: 1100,
  shockPopMs: 520,
} as const;

export type MascotButtonPressVariant =
  | 'double_hand'
  | 'one_hand'
  | 'fist_bonk'
  | 'foot_stomp';

export const MASCOT_BUTTON_PRESS_VARIANTS: readonly MascotButtonPressVariant[] = [
  'double_hand',
  'one_hand',
  'fist_bonk',
  'foot_stomp',
];

export type MascotCardEdgeSide = 'left' | 'right';

export type MascotCharacterId = 'snezhok' | 'ugolyok';

const mascotCardOccupancy: Record<
  MascotCharacterId,
  { cardId: string | null; side: MascotCardEdgeSide }
> = {
  snezhok: { cardId: null, side: 'right' },
  ugolyok: { cardId: null, side: 'left' },
};

export function setMascotCardOccupancy(
  who: MascotCharacterId,
  cardId: string | null,
  side: MascotCardEdgeSide
): void {
  mascotCardOccupancy[who] = { cardId, side };
}

export function clearMascotCardOccupancy(who: MascotCharacterId): void {
  mascotCardOccupancy[who] = { cardId: null, side: mascotCardOccupancy[who].side };
}

export function getOtherMascotCardOccupancy(who: MascotCharacterId): {
  cardId: string | null;
  side: MascotCardEdgeSide;
} {
  const other: MascotCharacterId = who === 'snezhok' ? 'ugolyok' : 'snezhok';
  return mascotCardOccupancy[other];
}

/**
 * Ensures Snezhok and Ugolyok never overlap on the exact same corner of the same card.
 * If the other mascot sits on `cardId` at `preferredSide`, flips to the opposite edge.
 */
export function resolveMascotCardEdgeSide(
  cardId: string,
  preferredSide: MascotCardEdgeSide,
  who: MascotCharacterId
): MascotCardEdgeSide {
  const other = getOtherMascotCardOccupancy(who);
  if (other.cardId === cardId && other.side === preferredSide) {
    return preferredSide === 'right' ? 'left' : 'right';
  }
  return preferredSide;
}

export type MascotPhase =
  | 'perched_card'
  | 'rope_descend'
  | 'auction_rope_lean'
  | 'modal_lean'
  | 'button_press'
  | 'lucky_ready'
  | 'roulette_run'
  | 'roulette_outcome';

export type MultiplierReactionKind =
  | 'pitfall_0'
  | 'stumble_05'
  | 'slip_075'
  | 'calm_1'
  | 'hop_2'
  | 'sign_3'
  | 'sign_4';

export interface MascotJumpPresetEvent {
  seq: number;
  element: HTMLElement | null;
}

export interface MascotRouletteProgress {
  active: boolean;
  /** 0..1 normalized deceleration speed ratio from LuckyBetRoulette */
  speedRatio: number;
  /** 0..1 overall spin progress */
  progress: number;
  /** Set once the roulette stops on the final multiplier */
  outcomeMultiplier: LuckyMultiplier | null;
  /** Incremented for each distinct spin */
  spinSeq: number;
}

export function getMultiplierReactionKind(multiplier: LuckyMultiplier): MultiplierReactionKind {
  switch (multiplier) {
    case 0:
      return 'pitfall_0';
    case 0.5:
      return 'stumble_05';
    case 0.75:
      return 'slip_075';
    case 1:
      return 'calm_1';
    case 2:
      return 'hop_2';
    case 3:
      return 'sign_3';
    case 4:
      return 'sign_4';
  }
}

/**
 * Picks the next varied button-press animation (never repeating the same style twice in a row),
 * showcasing Snezhok pressing buttons with two hands, one playful finger, a fist bonk, or foot stomp.
 */
export function pickNextButtonPressVariant(
  previous: MascotButtonPressVariant | null,
  random01 = Math.random()
): MascotButtonPressVariant {
  const pool = previous
    ? MASCOT_BUTTON_PRESS_VARIANTS.filter((v) => v !== previous)
    : MASCOT_BUTTON_PRESS_VARIANTS;
  const idx = Math.min(pool.length - 1, Math.floor(Math.max(0, Math.min(0.9999, random01)) * pool.length));
  return pool[idx];
}

/**
 * Returns the visual CSS pixel size for Snezhok across her phases:
 * - Crisp larger chibi size on lot cards & investment modal (92px desktop / 72px mobile)
 * - 2.4x enlarged hero size during Lucky Roulette run & multiplier reactions (184px desktop / 138px mobile)
 */
export function getMascotDisplaySizePx(
  phase: MascotPhase,
  activeReaction: MultiplierReactionKind | null,
  isDesktop: boolean
): number {
  const isSignOutcome = activeReaction === 'sign_3' || activeReaction === 'sign_4';
  if (phase === 'roulette_run' || phase === 'roulette_outcome') {
    if (isSignOutcome) {
      return isDesktop ? 246 : 188;
    }
    return isDesktop ? 184 : 138;
  }
  return isDesktop ? 92 : 72;
}

/**
 * Quantizes any timestamp (ms) onto the strict 24 FPS animation timeline.
 */
export function quantizeMsTo24Fps(ms: number): number {
  const frameIndex = Math.floor((ms * MASCOT_ANIMATION_FPS) / 1000);
  return (frameIndex * 1000) / MASCOT_ANIMATION_FPS;
}

/**
 * Scales a baseline duration (ms) by MASCOT_SPEED_SCALE (0.5 -> 2x slower, twice the frames).
 */
export function scaleMascotDurationMs(baseMs: number): number {
  return Math.round(baseMs / MASCOT_SPEED_SCALE);
}

/**
 * Determines which side of a lot card Snezhok is sitting on and enforces her facing rule:
 * - Seated on the right edge (seatRatio >= 0.5) -> faces right (facingLeft = false).
 * - Seated on the left edge (seatRatio < 0.5) -> faces left (facingLeft = true).
 */
export function getCardSeatFacingLeft(seatRatio: number): boolean {
  return seatRatio < 0.5;
}

/**
 * Picks a natural perch ratio along either the left edge (~0.17..0.25) or right edge (~0.75..0.83)
 * of a lot card so Snezhok always perches cleanly near a corner rather than covering card text.
 */
export function pickCardEdgeSeatRatio(side: MascotCardEdgeSide, random01 = Math.random()): number {
  const clamped = Math.max(0, Math.min(1, random01));
  if (side === 'left') {
    return 0.17 + clamped * 0.08;
  }
  return 0.75 + clamped * 0.08;
}

/**
 * Computes exact screen-space anchor coordinates for sitting flush on a lot card's top border.
 * Her seat & palms touch cardRect.top directly while her dangling legs hang down over the card.
 */
export function computeCardSeatedCoords(
  cardRect: { left: number; right: number; top: number; width: number },
  seatRatio: number,
  spriteSizePx: number
): { x: number; y: number; facingLeft: boolean } {
  const marginX = Math.min(38, Math.max(22, cardRect.width * 0.15));
  const clampedX = Math.max(
    cardRect.left + marginX,
    Math.min(cardRect.right - marginX, cardRect.left + cardRect.width * seatRatio)
  );
  const seatDropPx = Math.round(spriteSizePx * MASCOT_SIT_SEAT_DROP_RATIO);
  return {
    x: clampedX,
    y: cardRect.top + seatDropPx,
    facingLeft: getCardSeatFacingLeft(seatRatio),
  };
}

export interface ArcPoint {
  x: number;
  y: number;
  /** Smooth 0..1 progress */
  t: number;
  /** Vertical arc height offset (<= 0, apex at t=0.5) */
  arcLift: number;
  /** Subtle bank tilt in degrees along jump trajectory */
  tiltDeg: number;
}

/**
 * Pure parabolic jump interpolator between two screen-space anchor points.
 * Uses smooth quad ease-in-out on X and a true parabolic arc on Y so jumps feel weighty.
 */
export function computeParabolicArcPoint(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  rawProgress: number,
  arcHeight = 76
): ArcPoint {
  const clamped = Math.max(0, Math.min(1, rawProgress));
  const eased =
    clamped < 0.5
      ? 2 * clamped * clamped
      : 1 - Math.pow(-2 * clamped + 2, 2) / 2;

  const dx = toX - fromX;
  const dy = toY - fromY;
  const dynamicArc = Math.max(arcHeight, Math.min(160, Math.hypot(dx, dy) * 0.28 + 38));
  const arcLift = -4 * dynamicArc * clamped * (1 - clamped);
  const dirSign = dx === 0 ? 1 : Math.sign(dx);
  const tiltDeg = Math.sin(Math.PI * clamped) * dirSign * 9;

  return {
    x: fromX + dx * eased,
    y: fromY + dy * eased + arcLift,
    t: clamped,
    arcLift,
    tiltDeg,
  };
}

export interface VisibleCardCandidate {
  id: string;
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

/**
 * Selects a good visible lot card for Snezhok to perch on (excluding currentCardId when hopping).
 * Prefers cards clearly visible in the upper-middle viewport so Snezhok never perches off-screen.
 */
export function pickNextVisibleCardAnchor(
  candidates: readonly VisibleCardCandidate[],
  viewportWidth: number,
  viewportHeight: number,
  currentCardId: string | null,
  preferRandom = false
): VisibleCardCandidate | null {
  const visible = candidates.filter(
    (c) =>
      c.width >= 80 &&
      c.height >= 40 &&
      c.top >= 64 &&
      c.top <= viewportHeight - 80 &&
      c.right >= 40 &&
      c.left <= viewportWidth - 40
  );

  if (visible.length === 0) {
    const partial = candidates.filter(
      (c) => c.width >= 60 && c.height >= 30 && c.bottom > 80 && c.top < viewportHeight - 40
    );
    if (partial.length === 0) return null;
    const other = partial.filter((c) => c.id !== currentCardId);
    return (other.length > 0 ? other : partial)[0];
  }

  const others = currentCardId ? visible.filter((c) => c.id !== currentCardId) : visible;
  const pool = others.length > 0 ? others : visible;

  if (preferRandom && pool.length > 1) {
    const sortedByComfort = [...pool].sort((a, b) => a.top - b.top);
    const topBand = sortedByComfort.slice(0, Math.min(8, sortedByComfort.length));
    return topBand[Math.floor(Math.random() * topBand.length)];
  }

  const sorted = [...pool].sort((a, b) => {
    const rowDiff = Math.round(a.top / 60) - Math.round(b.top / 60);
    if (rowDiff !== 0) return rowDiff;
    return a.left - b.left;
  });
  return sorted[0];
}

/**
 * Selects the very last catalog title card Snezhok can perch on (bottom-most row, last card on that row).
 * Used as the top tie-off anchor for Snezhok's rope descent down to the Auctions section.
 */
export function pickLastCatalogCardAnchor(
  candidates: readonly VisibleCardCandidate[]
): VisibleCardCandidate | null {
  const valid = candidates.filter((c) => c.width >= 60 && c.height >= 30);
  if (valid.length === 0) return null;

  const sorted = [...valid].sort((a, b) => {
    const bottomRowDiff = Math.round(b.bottom / 48) - Math.round(a.bottom / 48);
    if (bottomRowDiff !== 0) return bottomRowDiff;
    return b.right - a.right;
  });
  return sorted[0];
}

/**
 * Selects the leftmost card on the bottom-most catalog row.
 * Used as the top tie-off anchor for Ugolyok's rope descent so left and right ropes don't cross awkwardly.
 */
export function pickLastRowLeftCardAnchor(
  candidates: readonly VisibleCardCandidate[]
): VisibleCardCandidate | null {
  const valid = candidates.filter((c) => c.width >= 60 && c.height >= 30);
  if (valid.length === 0) return null;

  const sorted = [...valid].sort((a, b) => {
    const bottomRowDiff = Math.round(b.bottom / 48) - Math.round(a.bottom / 48);
    if (bottomRowDiff !== 0) return bottomRowDiff;
    return a.left - b.left;
  });
  return sorted[0];
}

export interface AuctionRopeGeometry {
  /** Top tie-off anchor on the bottom border of the very last catalog title card */
  ropeTopX: number;
  ropeTopY: number;
  /** Bottom tie-off knot right above the Auction "Запустить" button (aligned with mascot's outstretched palm) */
  ropeBottomX: number;
  ropeBottomY: number;
  /** Bottom of the rope slide where the mascot releases & hops over to her leaning stance */
  descentEndX: number;
  descentEndY: number;
  /** Standing-lean bottom-center anchor beside the "Запустить" button */
  leanX: number;
  leanY: number;
  /** Exact world coordinate where the mascot's outstretched palm rests on the button */
  palmContactX: number;
  palmContactY: number;
}

/**
 * Computes live screen-space geometry connecting the bottom of the anchor catalog card
 * via a braided rope down to the area directly above the Auctions "Запустить" button,
 * and positions the mascot on either the RIGHT side (Snezhok, default) or LEFT side (Ugolyok)
 * leaning her outstretched palm onto the top corner of the button.
 */
export function computeAuctionRopeGeometry(
  lastCardRect: { left: number; right: number; top: number; bottom: number; width: number },
  launchTargetRect: { left: number; right: number; top: number; bottom: number; width: number },
  viewportWidth: number,
  spriteSizePx: number,
  isExactLaunchButton = true,
  side: MascotCardEdgeSide = 'right'
): AuctionRopeGeometry {
  const safeViewport = Math.max(320, viewportWidth);
  const palmOffsetX = spriteSizePx * MASCOT_ROPE_LEAN_PALM_OFFSET_X_RATIO;
  const palmOffsetY = spriteSizePx * MASCOT_ROPE_LEAN_PALM_OFFSET_Y_RATIO;
  const isLeft = side === 'left';

  const rawLeanX = isLeft
    ? isExactLaunchButton
      ? launchTargetRect.left - Math.round(palmOffsetX)
      : launchTargetRect.left + Math.max(spriteSizePx * 0.45, 42)
    : isExactLaunchButton
      ? launchTargetRect.right + Math.round(palmOffsetX)
      : launchTargetRect.right - Math.max(spriteSizePx * 0.45, 42);

  const minLeanX = isLeft
    ? Math.round(spriteSizePx * 0.38)
    : Math.round(spriteSizePx * 0.56);
  const maxLeanX = isLeft
    ? Math.max(minLeanX, safeViewport - Math.round(spriteSizePx * 0.56))
    : Math.max(minLeanX, safeViewport - Math.round(spriteSizePx * 0.38));
  const leanX = Math.max(minLeanX, Math.min(maxLeanX, rawLeanX));

  // Align boots so her outstretched palm (at leanY - palmOffsetY) rests flush on the top edge of the button
  const leanY = Math.round(launchTargetRect.top + palmOffsetY + 2);

  // During descent, the rope hangs down from the last catalog card into the area right ABOVE the "Запустить" button
  const rawRopeBottomX = isLeft
    ? isExactLaunchButton
      ? launchTargetRect.left + launchTargetRect.width * 0.22
      : Math.max(24, leanX + palmOffsetX)
    : isExactLaunchButton
      ? launchTargetRect.left + launchTargetRect.width * 0.78
      : Math.max(24, leanX - palmOffsetX);
  const ropeBottomX = Math.max(20, Math.min(safeViewport - 24, rawRopeBottomX));
  const ropeBottomY = launchTargetRect.top - 10;

  // Tie top of rope onto the bottom edge of the anchor catalog title card, aligned cleanly toward the button
  const cardMarginX = Math.min(34, Math.max(18, lastCardRect.width * 0.14));
  const minTopX = lastCardRect.left + cardMarginX;
  const maxTopX = Math.max(minTopX, lastCardRect.right - cardMarginX);
  const ropeTopX = Math.max(minTopX, Math.min(maxTopX, ropeBottomX));
  const ropeTopY = lastCardRect.bottom - 1;

  // End of smooth rope slide sits right in the area above the "Запустить" button before she hops to its side
  const descentEndX = ropeBottomX;
  const descentEndY = ropeBottomY - Math.round(spriteSizePx * 0.06);

  return {
    ropeTopX,
    ropeTopY,
    ropeBottomX,
    ropeBottomY,
    descentEndX,
    descentEndY,
    leanX,
    leanY,
    palmContactX: isLeft ? leanX + palmOffsetX : leanX - palmOffsetX,
    palmContactY: leanY - palmOffsetY,
  };
}

export interface RopeDescentPoint {
  x: number;
  y: number;
  /** 0..1 clamped raw progress */
  t: number;
  /** Gentle damped pendulum sway in degrees as Snezhok rappels down */
  swayDeg: number;
}

/**
 * Smoothly interpolates Snezhok's position as she slides down the rope from the last catalog card
 * to the Auctions launch area. Clamps the effective visible start Y so even after a fast scroll
 * she enters smoothly along the rope rather than spending half the animation off-screen above.
 */
export function computeRopeDescentPoint(
  ropeTopX: number,
  ropeTopY: number,
  descentEndX: number,
  descentEndY: number,
  rawProgress: number,
  spriteSizePx: number
): RopeDescentPoint {
  const t = Math.max(0, Math.min(1, rawProgress));
  // Smooth ease-in-out with gentle braking right before hopping off the rope
  const sineEase = 0.5 - 0.5 * Math.cos(Math.PI * t);
  const brakeEase = 1 - Math.pow(1 - t, 2.4);
  const eased = sineEase * 0.65 + brakeEase * 0.35;

  const minVisibleStartY = -Math.round(spriteSizePx * 0.35);
  const totalDy = descentEndY - ropeTopY;
  let startX = ropeTopX;
  let startY = ropeTopY + Math.round(spriteSizePx * 0.18);

  if (ropeTopY < minVisibleStartY && totalDy > 24) {
    const frac = Math.max(0, Math.min(0.85, (minVisibleStartY - ropeTopY) / totalDy));
    startX = ropeTopX + (descentEndX - ropeTopX) * frac;
    startY = minVisibleStartY;
  }

  const baseX = startX + (descentEndX - startX) * eased;
  const baseY = startY + (descentEndY - startY) * eased;

  // Subtle rope pendulum sway that settles cleanly to 0 right as she arrives at the bottom
  const envelope = Math.sin(Math.PI * t) * (1 - t * 0.35);
  const swayOffsetX = Math.sin(t * Math.PI * 2.5) * 6 * envelope;
  const ropeAngleDeg = Math.max(
    -14,
    Math.min(14, (Math.atan2(descentEndX - startX, Math.max(60, descentEndY - startY)) * 180) / Math.PI)
  );
  const swayDeg = -ropeAngleDeg * 0.45 + Math.sin(t * Math.PI * 2.5) * 5.5 * envelope;

  return {
    x: baseX + swayOffsetX,
    y: baseY,
    t,
    swayDeg,
  };
}

/**
 * Computes which of the 4 dedicated mascot run frames to show from accumulated stride phase.
 */
export function computeRunFrameIndex(stridePhase: number): number {
  const idx = Math.floor(Math.abs(stridePhase)) % MASCOT_RUN_POSES.length;
  return Number.isFinite(idx) ? idx : 0;
}

/**
 * Returns Snezhok's visual size on the News Feed — matching her Lucky Roulette run size
 * (184px desktop / 138px mobile).
 */
export function getNewsMascotDisplaySizePx(isDesktop: boolean): number {
  return getMascotDisplaySizePx('roulette_run', null, isDesktop);
}

/**
 * Computes Snezhok's stopping X coordinate on the News Feed:
 * walks from the right screen edge right-to-left until she covers half of the free space
 * between the right screen edge (`viewportWidth`) and the right border of the posts (`postsRight`).
 * Clamps safely inside the viewport on narrow/compact layouts so she is never clipped off-screen.
 */
export function computeNewsMascotGutterX(
  postsRight: number,
  viewportWidth: number,
  spriteSizePx: number
): number {
  const safeViewport = Math.max(320, viewportWidth);
  const clampedPostsRight = Math.max(0, Math.min(safeViewport, postsRight));
  const freeGutter = Math.max(0, safeViewport - clampedPostsRight);
  const midpointX = clampedPostsRight + freeGutter * 0.5;

  const maxRightX = safeViewport - Math.max(24, Math.round(spriteSizePx * 0.38));
  const minLeftX = Math.max(Math.round(spriteSizePx * 0.5), Math.round(safeViewport * 0.55));

  if (freeGutter >= spriteSizePx * 0.5) {
    return Math.round(Math.min(maxRightX, midpointX));
  }
  return Math.round(Math.min(maxRightX, Math.max(minLeftX, midpointX)));
}

/**
 * Computes Ugolyok's stopping X coordinate on the left side of the News Feed:
 * walks from the left screen edge left-to-right until she covers half of the free space
 * between `0` and the left border of the posts (`postsLeft`).
 */
export function computeNewsLeftMascotGutterX(
  postsLeft: number,
  viewportWidth: number,
  spriteSizePx: number
): number {
  const safeViewport = Math.max(320, viewportWidth);
  const clampedPostsLeft = Math.max(0, Math.min(safeViewport, postsLeft));
  const freeGutter = Math.max(0, clampedPostsLeft);
  const midpointX = freeGutter * 0.5;

  const minLeftX = Math.max(24, Math.round(spriteSizePx * 0.38));
  const maxRightX = Math.min(
    safeViewport - Math.round(spriteSizePx * 0.5),
    Math.round(safeViewport * 0.45)
  );

  if (freeGutter >= spriteSizePx * 0.5) {
    return Math.round(Math.max(minLeftX, midpointX));
  }
  return Math.round(Math.max(minLeftX, Math.min(maxRightX, midpointX)));
}


