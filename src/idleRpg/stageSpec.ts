import type {
  LocationDefinition,
  LocationZoneDefinition,
  NpcDefinition,
  RpgWalkableBounds,
} from '../types/idleRpg.ts';

/**
 * Fixed canonical viewport specification for Eldoria game locations.
 * Future location and zone artwork should target 3:2 (e.g., 1500×1000 or 1264×848)
 * so scenes fill the expanded game window cleanly without cropping.
 * Any scene whose natural aspect ratio is wider/shorter than the expanded stage
 * automatically receives matching medieval ornamental RPG top/bottom frames.
 */
export const ELDORIA_STAGE_SPEC = {
  /** Canonical recommended artwork width in px for future Eldoria locations */
  canonicalWidth: 1500,
  /** Canonical recommended artwork height in px for future Eldoria locations */
  canonicalHeight: 1000,
  /** Canonical width / height aspect ratio (3:2 = 1.50) */
  canonicalAspectRatio: 1.5,
  /** Human-readable size spec displayed in Eldoria Studio location editor */
  recommendedSizeLabel: '1500×1000 (3:2)',
  /** Images wider than this ratio (e.g. 16:9 = 1.78, 21:9 = 2.33) auto-frame whenever shorter than stage */
  autoFrameAspectThreshold: 1.62,
  /** Responsive height classes for the expanded Eldoria diorama & internal overlays stage */
  stageHeightClassName: 'h-[480px] sm:h-[600px] lg:h-[700px] xl:h-[760px]',
} as const;

export interface StageBackdropLayout {
  /** True when the scene is shorter than the expanded stage and displays ornamental RPG borders */
  needsOrnamentalFrame: boolean;
  /** Top ornamental border height in pixels (0 when full-bleed) */
  topFramePx: number;
  /** Bottom ornamental border height in pixels (0 when full-bleed) */
  bottomFramePx: number;
  /** Exact vertical top offset of the uncropped artwork inside the stage */
  artworkTopPx: number;
  /** Exact rendered height of the artwork inside the stage */
  artworkHeightPx: number;
  /** Natural width/height aspect ratio of the loaded backdrop */
  imageAspectRatio: number;
}

export function computeStageBackdropLayout(params: {
  stageWidth: number;
  stageHeight: number;
  naturalWidth: number;
  naturalHeight: number;
}): StageBackdropLayout {
  const { stageWidth, stageHeight, naturalWidth, naturalHeight } = params;

  if (stageWidth <= 0 || stageHeight <= 0 || naturalWidth <= 0 || naturalHeight <= 0) {
    return {
      needsOrnamentalFrame: false,
      topFramePx: 0,
      bottomFramePx: 0,
      artworkTopPx: 0,
      artworkHeightPx: Math.max(0, stageHeight),
      imageAspectRatio: ELDORIA_STAGE_SPEC.canonicalAspectRatio,
    };
  }

  const imageAspectRatio = naturalWidth / naturalHeight;
  const fullWidthArtHeight = stageWidth / imageAspectRatio;
  const verticalGapPx = Math.max(0, stageHeight - fullWidthArtHeight);

  // Engage automatic ornamental RPG framing whenever:
  // 1) The image is wider/shorter than our canonical 3:2/16:10 format (e.g. 16:9 complete room interiors
  //    or 21:9 banners) and leaves vertical breathing space in the expanded game window, OR
  // 2) Even on narrower screens, vertical shortfall exceeds 14% so cropping would cut off scene composition.
  const isWiderThanCanonical = imageAspectRatio > ELDORIA_STAGE_SPEC.autoFrameAspectThreshold;
  const needsOrnamentalFrame =
    (isWiderThanCanonical && verticalGapPx >= 12) ||
    verticalGapPx >= stageHeight * 0.14;

  if (!needsOrnamentalFrame) {
    return {
      needsOrnamentalFrame: false,
      topFramePx: 0,
      bottomFramePx: 0,
      artworkTopPx: 0,
      artworkHeightPx: stageHeight,
      imageAspectRatio,
    };
  }

  const artworkHeightPx = Math.round(fullWidthArtHeight);
  const totalFramePx = Math.max(0, Math.round(stageHeight - artworkHeightPx));
  // Split cleanly top & bottom (slightly biasing bottom +1px on odd totals for grounded floor feel)
  const topFramePx = Math.floor(totalFramePx / 2);
  const bottomFramePx = totalFramePx - topFramePx;

  return {
    needsOrnamentalFrame: true,
    topFramePx,
    bottomFramePx,
    artworkTopPx: topFramePx,
    artworkHeightPx,
    imageAspectRatio,
  };
}

export const MAX_PARTY_COMPANIONS = 3;

export function isNpcRecruitable(
  npc: Pick<NpcDefinition, 'id' | 'recruitable' | 'recruitUnlockQuestId'>,
  completedQuestIds?: ReadonlySet<string> | readonly string[]
): boolean {
  if (npc.recruitable === true) return true;
  if (!npc.recruitUnlockQuestId || !completedQuestIds) return false;
  if (completedQuestIds instanceof Set) {
    return completedQuestIds.has(npc.recruitUnlockQuestId);
  }
  return (completedQuestIds as readonly string[]).includes(npc.recruitUnlockQuestId);
}

/** Fallback road/floor walkable zone for expanded 3:2 outdoor panoramas. */
export const DEFAULT_PANORAMA_WALKABLE_BOUNDS: RpgWalkableBounds = {
  minX: 7,
  maxX: 93,
  minY: 69,
  maxY: 82,
};

/** Fallback floor walkable zone for complete 16:9 indoor rooms & close-up sub-zones. */
export const DEFAULT_INTERIOR_WALKABLE_BOUNDS: RpgWalkableBounds = {
  minX: 10,
  maxX: 90,
  minY: 74,
  maxY: 94,
};

function clampBoundsValue(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.round(Math.max(min, Math.min(max, val)) * 10) / 10;
}

export function normalizeWalkableBounds(
  raw: Partial<RpgWalkableBounds> | null | undefined,
  fallback: RpgWalkableBounds = DEFAULT_PANORAMA_WALKABLE_BOUNDS
): RpgWalkableBounds {
  if (!raw || typeof raw !== 'object') {
    return { ...fallback };
  }
  let minX = clampBoundsValue(typeof raw.minX === 'number' ? raw.minX : fallback.minX, 2, 90);
  let maxX = clampBoundsValue(typeof raw.maxX === 'number' ? raw.maxX : fallback.maxX, 10, 98);
  let minY = clampBoundsValue(typeof raw.minY === 'number' ? raw.minY : fallback.minY, 15, 92);
  let maxY = clampBoundsValue(typeof raw.maxY === 'number' ? raw.maxY : fallback.maxY, 22, 98);

  if (maxX - minX < 10) {
    maxX = Math.min(98, minX + 10);
    minX = Math.max(2, maxX - 10);
  }
  if (maxY - minY < 6) {
    maxY = Math.min(98, minY + 6);
    minY = Math.max(15, maxY - 6);
  }

  return { minX, maxX, minY, maxY };
}

export function resolveSceneWalkableBounds(
  location: LocationDefinition,
  activeZone: LocationZoneDefinition | null | undefined
): RpgWalkableBounds {
  if (activeZone?.walkableBounds) {
    return normalizeWalkableBounds(activeZone.walkableBounds, DEFAULT_INTERIOR_WALKABLE_BOUNDS);
  }
  if (activeZone?.backdropUrl) {
    return { ...DEFAULT_INTERIOR_WALKABLE_BOUNDS };
  }
  if (location.walkableBounds) {
    return normalizeWalkableBounds(location.walkableBounds, DEFAULT_PANORAMA_WALKABLE_BOUNDS);
  }
  return { ...DEFAULT_PANORAMA_WALKABLE_BOUNDS };
}

export function clampPointToWalkableBounds(
  x: number,
  y: number,
  bounds: RpgWalkableBounds
): { x: number; y: number } {
  return {
    x: Math.max(bounds.minX, Math.min(bounds.maxX, x)),
    y: Math.max(bounds.minY, Math.min(bounds.maxY, y)),
  };
}

