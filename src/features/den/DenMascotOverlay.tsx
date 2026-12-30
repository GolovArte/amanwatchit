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
import { useUgolyokUnlocked } from '../mascot/ugolyokUnlock';
import { UGOLYOK_V2_MASCOT_SPRITE_URLS } from '../dev/ugolyokAssets';
import { UgolyokCryingOverlay } from '../mascot/UgolyokCryingOverlay';
import { useNyQuest } from '../nyQuest/NyQuestProvider';
import type { DenWallPlacementDTO } from '../../types';
import {
  DEN_AMBIENT_BANTER_PAIRS,
  DEN_SNEZHOK_CLICK_OWN_LINES,
  DEN_SNEZHOK_CUSTOM_ART_LINES,
  DEN_SNEZHOK_DRAG_PANIC_LINES,
  DEN_SNEZHOK_PAINTING_ADDED_LINES,
  DEN_SNEZHOK_WALL_EXPANDED_LINES,
  DEN_UGOLYOK_CLICK_OWN_LINES,
  DEN_UGOLYOK_CUSTOM_ART_LINES,
  DEN_UGOLYOK_DRAG_TEASE_LINES,
  DEN_UGOLYOK_GOLD_FRAME_LINES,
  DEN_UGOLYOK_NONE_FRAME_LINES,
  DEN_UGOLYOK_PAINTING_ADDED_LINES,
  DEN_UGOLYOK_WALL_EXPANDED_LINES,
  DEN_UGOLYOK_WOOD_FRAME_LINES,
  computeDenMascotSizePx,
  computeDenPaintingPerchAnchor,
  computeDenSnezhokMantelAnchor,
  computeDenUgolyokFireplaceAnchor,
  pickGuestInspectionLines,
  pickNextDenPaintingId,
  pickRandomLine,
  type DenAnchorPoint,
  type DenMascotReactionEvent,
} from './denMascotLogic';

export interface DenMascotOverlayProps {
  stageRef: React.RefObject<HTMLDivElement | null>;
  placements: readonly DenWallPlacementDTO[];
  ownPlacementsCount: number | null;
  baseRoomHeightPct: number;
  wallSegments: number;
  isViewingOwnDen: boolean;
  viewedOwnerUsername: string;
  isEditingWall: boolean;
  isPortalCameraActive: boolean;
  activeDraggingPlacementId: number | null;
  reactionEvent: DenMascotReactionEvent | null;
}

interface EmberSpark {
  id: number;
  x: number;
  y: number;
  dx: number;
  size: number;
  tone: 'gold' | 'crimson' | 'ice';
}

interface SpeechBubble {
  id: number;
  text: string;
}

type SnezhokAction = 'sit' | 'panic' | 'jump' | 'admire' | 'click';
type UgolyokAction = 'hearth_sit' | 'approve' | 'admire' | 'tease' | 'click';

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

function createIdleSitFrame(
  frameIndex: number,
  phaseOffset: number,
  reducedMotion: boolean,
  clickProgress: number
): MascotAnimFrame {
  if (reducedMotion) {
    return { ...INITIAL_FRAME, pose: 'sit_b', frameIndex };
  }
  const cycleFrames = 96;
  const f = (((frameIndex + phaseOffset) % cycleFrames) + cycleFrames) % cycleFrames;
  const rad = (f / cycleFrames) * Math.PI * 2;
  const pose: MascotSpritePose = f >= 56 && f < 82 ? 'sit_a' : 'sit_b';
  const breathe = Math.sin(rad);

  let clickOffsetY = 0;
  let clickScaleX = 1;
  let clickScaleY = 1;
  if (clickProgress >= 0 && clickProgress <= 1) {
    const bounce = Math.sin(Math.PI * clickProgress);
    clickOffsetY = -bounce * 11;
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

function createAdmireFrame(
  frameIndex: number,
  elapsedMs: number,
  reducedMotion: boolean
): MascotAnimFrame {
  if (reducedMotion) {
    return {
      ...INITIAL_FRAME,
      pose: 'gaze_shock',
      frameIndex,
      seatAnchorRatio: 0.96,
    };
  }
  const isShock = elapsedMs >= 680;
  const shockPopT = isShock ? Math.min(1, (elapsedMs - 680) / 360) : 0;
  const popLift = isShock && shockPopT < 1 ? Math.sin(Math.PI * shockPopT) * 10 : 0;
  const breathe = Math.sin((elapsedMs / 1000) * 2.6);
  return {
    pose: isShock ? 'gaze_shock' : 'gaze_normal',
    frameIndex,
    seatAnchorRatio: 0.96,
    sitLegSwingDeg: 0,
    sitUpperTiltDeg: 0,
    bodyOffsetX: 0,
    bodyOffsetY: -popLift + breathe * 1.2,
    bodyRotateDeg: isShock ? 2.4 : -1.5,
    bodyScaleX: 1 + (popLift > 0 ? 0.05 : -breathe * 0.008),
    bodyScaleY: 1 + (popLift > 0 ? 0.07 : breathe * 0.014),
  };
}

function createPanicFrame(frameIndex: number, elapsedMs: number): MascotAnimFrame {
  const shiver = Math.sin(frameIndex * 1.55) * 4.2;
  return {
    pose: frameIndex % 4 < 2 ? 'fall_panic' : 'stumble',
    frameIndex,
    seatAnchorRatio: 0.96,
    sitLegSwingDeg: 0,
    sitUpperTiltDeg: 0,
    bodyOffsetX: shiver,
    bodyOffsetY: -6 - Math.abs(Math.sin(elapsedMs / 90)) * 6,
    bodyRotateDeg: shiver * 1.8,
    bodyScaleX: 0.96,
    bodyScaleY: 1.06,
  };
}

function createJumpFrame(
  frameIndex: number,
  progress: number,
  tiltDeg: number
): MascotAnimFrame {
  const p = Math.max(0, Math.min(1, progress));
  if (p < 0.16) {
    const t = p / 0.16;
    const sq = Math.sin(Math.PI * t);
    return {
      ...INITIAL_FRAME,
      pose: 'crouch',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyOffsetY: sq * 3,
      bodyScaleX: 1 + sq * 0.12,
      bodyScaleY: 1 - sq * 0.12,
      bodyRotateDeg: tiltDeg * 0.3,
    };
  }
  if (p > 0.86) {
    const t = (p - 0.86) / 0.14;
    return {
      ...INITIAL_FRAME,
      pose: 'crouch',
      frameIndex,
      seatAnchorRatio: 0.96,
      bodyScaleX: 1 + t * 0.09,
      bodyScaleY: 1 - t * 0.09,
      bodyRotateDeg: tiltDeg * (1 - t),
    };
  }
  const airT = (p - 0.16) / 0.7;
  const stretch = Math.sin(Math.PI * airT) * 0.08;
  return {
    ...INITIAL_FRAME,
    pose: 'jump_air',
    frameIndex,
    seatAnchorRatio: 0.96,
    bodyRotateDeg: tiltDeg,
    bodyScaleX: 1 - stretch * 0.6,
    bodyScaleY: 1 + stretch,
  };
}

function createLeanApproveFrame(
  frameIndex: number,
  elapsedMs: number,
  reducedMotion: boolean
): MascotAnimFrame {
  if (reducedMotion) {
    return {
      ...INITIAL_FRAME,
      pose: 'lean_a',
      frameIndex,
      seatAnchorRatio: 0.96,
    };
  }
  const nod = elapsedMs < 520 ? Math.sin((elapsedMs / 520) * Math.PI * 2) * 3.5 : 0;
  const breathe = Math.sin((elapsedMs / 1000) * 2.2);
  const wink = elapsedMs % 2400 < 950;
  return {
    pose: wink ? 'lean_a' : 'lean_b',
    frameIndex,
    seatAnchorRatio: 0.96,
    sitLegSwingDeg: 0,
    sitUpperTiltDeg: 0,
    bodyOffsetX: 0,
    bodyOffsetY: Math.abs(nod) * 0.4,
    bodyRotateDeg: nod,
    bodyScaleX: 1 - breathe * 0.01,
    bodyScaleY: 1 + breathe * 0.016,
  };
}

export const DenMascotOverlay: React.FC<DenMascotOverlayProps> = ({
  stageRef,
  placements,
  ownPlacementsCount,
  baseRoomHeightPct,
  wallSegments,
  isViewingOwnDen,
  viewedOwnerUsername,
  isEditingWall,
  isPortalCameraActive,
  activeDraggingPlacementId,
  reactionEvent,
}) => {
  const {
    enabled: anyMascotEnabled,
    snezhokEnabled,
    ugolyokEnabled,
    prefersReducedMotion,
  } = useMascotEnabled();
  const { unlocked: ugolyokUnlocked } = useUgolyokUnlocked();
  const { snezhokMissing, ugolyokCrying, collectedCount, requiredClues } = useNyQuest();

  const showSnezhok = snezhokEnabled && !snezhokMissing;
  const showUgolyok =
    (ugolyokUnlocked || ugolyokCrying) &&
    (ugolyokCrying ? anyMascotEnabled : ugolyokEnabled);

  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const spriteSizePx = useMemo(
    () => computeDenMascotSizePx(stageSize.width),
    [stageSize.width]
  );

  // Measure Den stage smoothly on resize or wall segment change
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      setStageSize((prev) =>
        Math.abs(prev.width - rect.width) > 0.5 || Math.abs(prev.height - rect.height) > 0.5
          ? { width: rect.width, height: rect.height }
          : prev
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [stageRef, wallSegments]);

  // Preload sprites whenever mascots are active
  useEffect(() => {
    if (showSnezhok) {
      preloadMascotSpritesFor('snezhok', MASCOT_SPRITE_URLS);
    }
    if (showUgolyok) {
      preloadMascotSpritesFor('ugolyok_v2', UGOLYOK_V2_MASCOT_SPRITE_URLS);
    }
  }, [showSnezhok, showUgolyok]);

  // Speech bubbles & spark particles
  const [snezhokBubble, setSnezhokBubble] = useState<SpeechBubble | null>(null);
  const [ugolyokBubble, setUgolyokBubble] = useState<SpeechBubble | null>(null);
  const [sparks, setSparks] = useState<EmberSpark[]>([]);
  const [staticPoseKey, setStaticPoseKey] = useState(0);

  const bubbleSeqRef = useRef(0);
  const sparkSeqRef = useRef(0);
  const snezhokBubbleTimerRef = useRef<number | null>(null);
  const ugolyokBubbleTimerRef = useRef<number | null>(null);
  const lastSnezhokLineRef = useRef<string | null>(null);
  const lastUgolyokLineRef = useRef<string | null>(null);

  const showSnezhokSay = useCallback((text: string, durationMs = 4300) => {
    if (!text) return;
    lastSnezhokLineRef.current = text;
    if (snezhokBubbleTimerRef.current !== null) {
      window.clearTimeout(snezhokBubbleTimerRef.current);
    }
    setSnezhokBubble({ id: ++bubbleSeqRef.current, text });
    snezhokBubbleTimerRef.current = window.setTimeout(() => {
      setSnezhokBubble(null);
      snezhokBubbleTimerRef.current = null;
    }, durationMs);
  }, []);

  const showUgolyokSay = useCallback((text: string, durationMs = 4500) => {
    if (!text) return;
    lastUgolyokLineRef.current = text;
    if (ugolyokBubbleTimerRef.current !== null) {
      window.clearTimeout(ugolyokBubbleTimerRef.current);
    }
    setUgolyokBubble({ id: ++bubbleSeqRef.current, text });
    ugolyokBubbleTimerRef.current = window.setTimeout(() => {
      setUgolyokBubble(null);
      ugolyokBubbleTimerRef.current = null;
    }, durationMs);
  }, []);

  const spawnSparks = useCallback(
    (x: number, y: number, tone: 'gold' | 'crimson' | 'ice', count = 4) => {
      if (prefersReducedMotion) return;
      const created: EmberSpark[] = Array.from({ length: count }).map((_, i) => ({
        id: ++sparkSeqRef.current,
        x: x + (Math.random() - 0.5) * 26,
        y: y - 14 - Math.random() * 24,
        dx: (Math.random() - 0.5) * 28 + (i - count / 2) * 4,
        size: 4 + Math.floor(Math.random() * 4),
        tone,
      }));
      setSparks((prev) => [...prev.slice(-14), ...created]);
      window.setTimeout(() => {
        const ids = new Set(created.map((s) => s.id));
        setSparks((prev) => prev.filter((s) => !ids.has(s.id)));
      }, 1150);
    },
    [prefersReducedMotion]
  );

  useEffect(() => {
    return () => {
      if (snezhokBubbleTimerRef.current !== null) window.clearTimeout(snezhokBubbleTimerRef.current);
      if (ugolyokBubbleTimerRef.current !== null) window.clearTimeout(ugolyokBubbleTimerRef.current);
    };
  }, []);

  // Painting anchor lookup in stage-local pixels
  const getPaintingAnchor = useCallback(
    (placementId: number, preferSide: 'left' | 'right' = 'right'): DenAnchorPoint | null => {
      const stageEl = stageRef.current;
      if (!stageEl || stageSize.width <= 0 || stageSize.height <= 0) return null;
      const artEl = stageEl.querySelector<HTMLElement>(
        `[data-den-placement-id="${placementId}"]`
      );
      if (!artEl) return null;
      const stageRect = stageEl.getBoundingClientRect();
      const artRect = artEl.getBoundingClientRect();
      if (artRect.width < 20 || artRect.height < 20) return null;
      return computeDenPaintingPerchAnchor(artRect, stageRect, spriteSizePx, preferSide);
    },
    [stageRef, stageSize.width, stageSize.height, spriteSizePx]
  );

  const ugolyokHomeAnchor = useMemo(
    () =>
      computeDenUgolyokFireplaceAnchor(
        stageSize.width,
        stageSize.height,
        baseRoomHeightPct,
        spriteSizePx
      ),
    [stageSize.width, stageSize.height, baseRoomHeightPct, spriteSizePx]
  );

  const snezhokMantelAnchor = useMemo(
    () =>
      computeDenSnezhokMantelAnchor(
        stageSize.width,
        stageSize.height,
        baseRoomHeightPct,
        spriteSizePx
      ),
    [stageSize.width, stageSize.height, baseRoomHeightPct, spriteSizePx]
  );

  // Refs for smooth 24 FPS animation loop without React re-render churn
  const snezhokWrapRef = useRef<HTMLDivElement | null>(null);
  const ugolyokWrapRef = useRef<HTMLDivElement | null>(null);
  const snezhokFrameRef = useRef<MascotAnimFrame>({ ...INITIAL_FRAME });
  const ugolyokFrameRef = useRef<MascotAnimFrame>({ ...INITIAL_FRAME });

  const [snezhokFacingLeft, setSnezhokFacingLeft] = useState(false);
  const [ugolyokFacingLeft, setUgolyokFacingLeft] = useState(true);

  const snezhokPosRef = useRef<DenAnchorPoint>({ x: 0, y: 0, facingLeft: false });
  const snezhokPlacementIdRef = useRef<number | null>(null);
  const snezhokPerchSideRef = useRef<'left' | 'right'>('right');
  const snezhokActionRef = useRef<{
    kind: SnezhokAction;
    startMs: number;
    durationMs: number;
    fromX?: number;
    fromY?: number;
    toX?: number;
    toY?: number;
    targetPlacementId?: number | null;
    targetSide?: 'left' | 'right';
    nextActionAfterJump?: 'sit' | 'admire';
  }>({ kind: 'sit', startMs: 0, durationMs: 0 });

  const ugolyokActionRef = useRef<{
    kind: UgolyokAction;
    startMs: number;
    durationMs: number;
  }>({ kind: 'hearth_sit', startMs: 0, durationMs: 0 });

  const placementIdsKey = useMemo(
    () => placements.map((p) => p.id).join(','),
    [placements]
  );
  const placementsRef = useRef(placements);
  placementsRef.current = placements;

  // Start a parabolic jump for Snezhok to either a target painting or the mantelpiece
  const startSnezhokJump = useCallback(
    (
      targetPlacementId: number | null,
      options?: {
        preferSide?: 'left' | 'right';
        afterJump?: 'sit' | 'admire';
        fromPanic?: boolean;
      }
    ) => {
      const side = options?.preferSide ?? (Math.random() < 0.5 ? 'left' : 'right');
      const targetAnchor =
        targetPlacementId !== null
          ? getPaintingAnchor(targetPlacementId, side) ?? snezhokMantelAnchor
          : snezhokMantelAnchor;

      const cur = snezhokPosRef.current;
      const fromX = cur.x > 0 ? cur.x : targetAnchor.x;
      const fromY = cur.y > 0 ? cur.y : targetAnchor.y;

      snezhokPlacementIdRef.current = targetPlacementId;
      snezhokPerchSideRef.current = side;

      if (prefersReducedMotion || Math.hypot(targetAnchor.x - fromX, targetAnchor.y - fromY) < 8) {
        snezhokPosRef.current = targetAnchor;
        setSnezhokFacingLeft(targetAnchor.facingLeft);
        snezhokActionRef.current = {
          kind: options?.afterJump === 'admire' ? 'admire' : 'sit',
          startMs: performance.now(),
          durationMs: options?.afterJump === 'admire' ? 4200 : 0,
        };
        setStaticPoseKey((k) => k + 1);
        return;
      }

      const now = performance.now();
      const baseDur = options?.fromPanic ? 420 : 520;
      setSnezhokFacingLeft(targetAnchor.x < fromX);
      snezhokActionRef.current = {
        kind: 'jump',
        startMs: now,
        durationMs: scaleMascotDurationMs(baseDur),
        fromX,
        fromY,
        toX: targetAnchor.x,
        toY: targetAnchor.y,
        targetPlacementId,
        targetSide: side,
        nextActionAfterJump: options?.afterJump ?? 'sit',
      };
    },
    [getPaintingAnchor, snezhokMantelAnchor, prefersReducedMotion]
  );

  // Sync Snezhok's initial/valid perch when stage measures or paintings list changes
  useEffect(() => {
    if (!showSnezhok || stageSize.width <= 0 || stageSize.height <= 0) return;

    const ids = placementsRef.current.map((p) => p.id);
    const currentId = snezhokPlacementIdRef.current;

    if (ids.length === 0) {
      if (currentId !== null || snezhokPosRef.current.x === 0) {
        snezhokPlacementIdRef.current = null;
        snezhokPosRef.current = snezhokMantelAnchor;
        setSnezhokFacingLeft(snezhokMantelAnchor.facingLeft);
      }
      return;
    }

    if (currentId === null || !ids.includes(currentId)) {
      const nextId = pickNextDenPaintingId(ids, null);
      const side: 'left' | 'right' = Math.random() < 0.5 ? 'left' : 'right';
      const anchor =
        (nextId !== null ? getPaintingAnchor(nextId, side) : null) ?? snezhokMantelAnchor;
      snezhokPlacementIdRef.current = nextId;
      snezhokPerchSideRef.current = side;
      snezhokPosRef.current = anchor;
      setSnezhokFacingLeft(anchor.facingLeft);
    }
  }, [showSnezhok, stageSize.width, stageSize.height, placementIdsKey, getPaintingAnchor, snezhokMantelAnchor]);

  // Periodic painting exploration hops for Snezhok (when viewing and not dragging)
  useEffect(() => {
    if (!showSnezhok || isEditingWall || prefersReducedMotion) return;
    if (placements.length <= 1) return;

    const timer = window.setInterval(() => {
      if (document.hidden) return;
      if (snezhokActionRef.current.kind !== 'sit') return;
      const ids = placementsRef.current.map((p) => p.id);
      if (ids.length <= 1) return;
      const nextId = pickNextDenPaintingId(ids, snezhokPlacementIdRef.current);
      if (nextId !== null) {
        startSnezhokJump(nextId);
      }
    }, 12500);

    return () => window.clearInterval(timer);
  }, [showSnezhok, isEditingWall, prefersReducedMotion, placements.length, startSnezhokJump]);

  // Periodic golden ember sparks from Ugolyok by the hearth
  useEffect(() => {
    if (!showUgolyok || ugolyokCrying || prefersReducedMotion || stageSize.width <= 0) return;

    const timer = window.setInterval(() => {
      if (document.hidden) return;
      spawnSparks(ugolyokHomeAnchor.x - spriteSizePx * 0.14, ugolyokHomeAnchor.y - spriteSizePx * 0.34, 'gold', 3);
    }, 4400);

    return () => window.clearInterval(timer);
  }, [showUgolyok, ugolyokCrying, prefersReducedMotion, stageSize.width, ugolyokHomeAnchor, spriteSizePx, spawnSparks]);

  // Ambient duo banter when both girls are chilling in the Den
  useEffect(() => {
    if (!showSnezhok || !showUgolyok || ugolyokCrying || isEditingWall || !isViewingOwnDen) return;

    let followUpTimer: number | null = null;
    const interval = window.setInterval(() => {
      if (document.hidden) return;
      const pair = DEN_AMBIENT_BANTER_PAIRS[
        Math.floor(Math.random() * DEN_AMBIENT_BANTER_PAIRS.length)
      ];
      const ugolyokFirst = Math.random() < 0.5;
      if (ugolyokFirst) {
        showUgolyokSay(pair.ugolyok, 4200);
        spawnSparks(ugolyokHomeAnchor.x, ugolyokHomeAnchor.y - spriteSizePx * 0.4, 'gold', 3);
        followUpTimer = window.setTimeout(() => {
          showSnezhokSay(pair.snezhok, 4200);
        }, 2200);
      } else {
        showSnezhokSay(pair.snezhok, 4200);
        followUpTimer = window.setTimeout(() => {
          showUgolyokSay(pair.ugolyok, 4200);
          spawnSparks(ugolyokHomeAnchor.x, ugolyokHomeAnchor.y - spriteSizePx * 0.4, 'gold', 3);
        }, 2200);
      }
    }, 34000);

    return () => {
      window.clearInterval(interval);
      if (followUpTimer !== null) window.clearTimeout(followUpTimer);
    };
  }, [
    showSnezhok,
    showUgolyok,
    ugolyokCrying,
    isEditingWall,
    isViewingOwnDen,
    showSnezhokSay,
    showUgolyokSay,
    spawnSparks,
    ugolyokHomeAnchor,
    spriteSizePx,
  ]);

  // Guest inspection reaction whenever switching to another player's Den
  const lastInspectedRoomKeyRef = useRef<string>('');
  useEffect(() => {
    if (isViewingOwnDen) {
      lastInspectedRoomKeyRef.current = 'own';
      return;
    }
    const roomKey = `guest:${viewedOwnerUsername}:${placements.length}`;
    if (lastInspectedRoomKeyRef.current === roomKey) return;
    lastInspectedRoomKeyRef.current = roomKey;

    const goldCount = placements.filter((p) => p.frame_style === 'gold').length;
    const customCount = placements.filter((p) => Boolean(p.custom_image_url)).length;
    const { snezhok, ugolyok } = pickGuestInspectionLines(
      viewedOwnerUsername,
      placements.length,
      ownPlacementsCount,
      goldCount,
      customCount
    );

    let t2: number | null = null;
    const t1 = window.setTimeout(() => {
      if (showSnezhok) {
        snezhokActionRef.current = {
          kind: 'admire',
          startMs: performance.now(),
          durationMs: 3600,
        };
        showSnezhokSay(snezhok, 4600);
      }
      if (showUgolyok && !ugolyokCrying) {
        t2 = window.setTimeout(
          () => {
            ugolyokActionRef.current = {
              kind: 'approve',
              startMs: performance.now(),
              durationMs: 3400,
            };
            showUgolyokSay(ugolyok, 4800);
          },
          showSnezhok ? 1600 : 120
        );
      }
    }, 350);

    return () => {
      window.clearTimeout(t1);
      if (t2 !== null) window.clearTimeout(t2);
    };
  }, [
    isViewingOwnDen,
    viewedOwnerUsername,
    placements,
    ownPlacementsCount,
    showSnezhok,
    showUgolyok,
    ugolyokCrying,
    showSnezhokSay,
    showUgolyokSay,
  ]);

  // React immediately when user starts dragging the painting Snezhok is sitting on!
  const lastPanicDragIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (activeDraggingPlacementId === null) {
      lastPanicDragIdRef.current = null;
      return;
    }
    if (!showSnezhok) return;
    if (snezhokPlacementIdRef.current !== activeDraggingPlacementId) return;
    if (lastPanicDragIdRef.current === activeDraggingPlacementId) return;
    lastPanicDragIdRef.current = activeDraggingPlacementId;

    const now = performance.now();
    snezhokActionRef.current = {
      kind: 'panic',
      startMs: now,
      durationMs: prefersReducedMotion ? 100 : 520,
    };
    showSnezhokSay(pickRandomLine(DEN_SNEZHOK_DRAG_PANIC_LINES, lastSnezhokLineRef.current), 3600);
    spawnSparks(snezhokPosRef.current.x, snezhokPosRef.current.y - spriteSizePx * 0.6, 'ice', 5);

    if (showUgolyok && !ugolyokCrying) {
      ugolyokActionRef.current = {
        kind: 'tease',
        startMs: now,
        durationMs: 3600,
      };
      showUgolyokSay(pickRandomLine(DEN_UGOLYOK_DRAG_TEASE_LINES, lastUgolyokLineRef.current), 4400);
    }

    const escapeTimer = window.setTimeout(() => {
      const ids = placementsRef.current.map((p) => p.id);
      const safeId = pickNextDenPaintingId(ids, activeDraggingPlacementId, activeDraggingPlacementId);
      startSnezhokJump(safeId, { fromPanic: true });
    }, prefersReducedMotion ? 40 : 480);

    return () => window.clearTimeout(escapeTimer);
  }, [
    activeDraggingPlacementId,
    showSnezhok,
    showUgolyok,
    ugolyokCrying,
    prefersReducedMotion,
    showSnezhokSay,
    showUgolyokSay,
    spawnSparks,
    spriteSizePx,
    startSnezhokJump,
  ]);

  // Handle explicit Den mutation events (frame style, custom upload, painting added/removed, wall expanded)
  const lastHandledEventSeqRef = useRef<number>(0);
  useEffect(() => {
    if (!reactionEvent || reactionEvent.seq === lastHandledEventSeqRef.current) return;
    lastHandledEventSeqRef.current = reactionEvent.seq;
    const now = performance.now();

    if (reactionEvent.type === 'frame_change') {
      if (showUgolyok && !ugolyokCrying) {
        ugolyokActionRef.current = {
          kind: 'approve',
          startMs: now,
          durationMs: 3400,
        };
        if (reactionEvent.frameStyle === 'gold') {
          showUgolyokSay(
            pickRandomLine(DEN_UGOLYOK_GOLD_FRAME_LINES, lastUgolyokLineRef.current),
            4400
          );
          spawnSparks(
            ugolyokHomeAnchor.x,
            ugolyokHomeAnchor.y - spriteSizePx * 0.48,
            'gold',
            7
          );
        } else if (reactionEvent.frameStyle === 'wood') {
          showUgolyokSay(
            pickRandomLine(DEN_UGOLYOK_WOOD_FRAME_LINES, lastUgolyokLineRef.current),
            3800
          );
        } else {
          showUgolyokSay(
            pickRandomLine(DEN_UGOLYOK_NONE_FRAME_LINES, lastUgolyokLineRef.current),
            3800
          );
        }
      }
      return;
    }

    if (reactionEvent.type === 'custom_image_uploaded') {
      if (showSnezhok) {
        if (reactionEvent.placementId !== null) {
          startSnezhokJump(reactionEvent.placementId, { afterJump: 'admire' });
        } else {
          snezhokActionRef.current = { kind: 'admire', startMs: now, durationMs: 4200 };
        }
        showSnezhokSay(
          pickRandomLine(DEN_SNEZHOK_CUSTOM_ART_LINES, lastSnezhokLineRef.current),
          4600
        );
        spawnSparks(
          snezhokPosRef.current.x,
          snezhokPosRef.current.y - spriteSizePx * 0.55,
          'ice',
          6
        );
      }
      if (showUgolyok && !ugolyokCrying) {
        ugolyokActionRef.current = {
          kind: 'admire',
          startMs: now,
          durationMs: 4400,
        };
        showUgolyokSay(
          pickRandomLine(DEN_UGOLYOK_CUSTOM_ART_LINES, lastUgolyokLineRef.current),
          4800
        );
        spawnSparks(
          ugolyokHomeAnchor.x,
          ugolyokHomeAnchor.y - spriteSizePx * 0.5,
          'gold',
          6
        );
      }
      return;
    }

    if (reactionEvent.type === 'painting_added') {
      const isCustom = Boolean(reactionEvent.hasCustomImage);
      if (showSnezhok) {
        window.setTimeout(() => {
          if (reactionEvent.placementId !== null) {
            startSnezhokJump(reactionEvent.placementId, {
              afterJump: isCustom ? 'admire' : 'sit',
            });
          }
        }, 120);
        showSnezhokSay(
          pickRandomLine(
            isCustom ? DEN_SNEZHOK_CUSTOM_ART_LINES : DEN_SNEZHOK_PAINTING_ADDED_LINES,
            lastSnezhokLineRef.current
          ),
          4400
        );
      }
      if (showUgolyok && !ugolyokCrying) {
        ugolyokActionRef.current = {
          kind: isCustom ? 'admire' : 'approve',
          startMs: now,
          durationMs: 4000,
        };
        showUgolyokSay(
          pickRandomLine(
            isCustom ? DEN_UGOLYOK_CUSTOM_ART_LINES : DEN_UGOLYOK_PAINTING_ADDED_LINES,
            lastUgolyokLineRef.current
          ),
          4600
        );
        spawnSparks(
          ugolyokHomeAnchor.x,
          ugolyokHomeAnchor.y - spriteSizePx * 0.45,
          'gold',
          5
        );
      }
      return;
    }

    if (reactionEvent.type === 'painting_removed') {
      if (showSnezhok && snezhokPlacementIdRef.current === reactionEvent.placementId) {
        const ids = placementsRef.current
          .map((p) => p.id)
          .filter((id) => id !== reactionEvent.placementId);
        const safeId = pickNextDenPaintingId(ids, null);
        startSnezhokJump(safeId, { fromPanic: true });
        showSnezhokSay('Ой, картину сняли! Перебираюсь на другое место!', 3800);
      }
      return;
    }

    if (reactionEvent.type === 'wall_expanded') {
      if (showSnezhok) {
        snezhokActionRef.current = { kind: 'admire', startMs: now, durationMs: 3600 };
        showSnezhokSay(
          pickRandomLine(DEN_SNEZHOK_WALL_EXPANDED_LINES, lastSnezhokLineRef.current),
          4200
        );
      }
      if (showUgolyok && !ugolyokCrying) {
        ugolyokActionRef.current = { kind: 'approve', startMs: now, durationMs: 3400 };
        showUgolyokSay(
          pickRandomLine(DEN_UGOLYOK_WALL_EXPANDED_LINES, lastUgolyokLineRef.current),
          4400
        );
      }
    }
  }, [
    reactionEvent,
    showSnezhok,
    showUgolyok,
    ugolyokCrying,
    showSnezhokSay,
    showUgolyokSay,
    spawnSparks,
    ugolyokHomeAnchor,
    spriteSizePx,
    startSnezhokJump,
  ]);

  // 24 FPS unified animation loop for both Den mascots
  useEffect(() => {
    if ((!showSnezhok && !showUgolyok) || stageSize.width <= 0 || stageSize.height <= 0) {
      return;
    }

    let rafId = 0;
    let lastStepped = -1;
    let disposed = false;

    const tick = (nowMs: number) => {
      if (disposed) return;
      const stepped = quantizeMsTo24Fps(nowMs);
      if (stepped !== lastStepped) {
        lastStepped = stepped;
        const frameIndex = Math.floor(stepped / MASCOT_FRAME_MS);

        // --- Snezhok update ---
        if (showSnezhok && snezhokWrapRef.current) {
          const act = snezhokActionRef.current;
          let pos = snezhokPosRef.current;
          let frame: MascotAnimFrame;

          if (act.kind === 'jump' && act.durationMs > 0) {
            const p = Math.min(1, (stepped - act.startMs) / act.durationMs);
            const arc = computeParabolicArcPoint(
              act.fromX ?? pos.x,
              act.fromY ?? pos.y,
              act.toX ?? pos.x,
              act.toY ?? pos.y,
              p,
              64
            );
            pos = { x: arc.x, y: arc.y, facingLeft: (act.toX ?? pos.x) < (act.fromX ?? pos.x) };
            snezhokPosRef.current = pos;
            frame = createJumpFrame(frameIndex, p, arc.tiltDeg);
            if (p >= 1) {
              const landedAnchor =
                act.targetPlacementId !== null && act.targetPlacementId !== undefined
                  ? getPaintingAnchor(act.targetPlacementId, act.targetSide ?? 'right') ??
                    snezhokMantelAnchor
                  : snezhokMantelAnchor;
              snezhokPosRef.current = landedAnchor;
              setSnezhokFacingLeft(landedAnchor.facingLeft);
              snezhokActionRef.current =
                act.nextActionAfterJump === 'admire'
                  ? { kind: 'admire', startMs: stepped, durationMs: 3800 }
                  : { kind: 'sit', startMs: stepped, durationMs: 0 };
            }
          } else {
            // Keep locked to live painting position (handles resize, width slider, and neighboring moves)
            if (snezhokPlacementIdRef.current !== null) {
              const live = getPaintingAnchor(
                snezhokPlacementIdRef.current,
                snezhokPerchSideRef.current
              );
              if (live) {
                pos = live;
                snezhokPosRef.current = live;
              }
            } else {
              pos = snezhokMantelAnchor;
              snezhokPosRef.current = snezhokMantelAnchor;
            }

            if (act.kind === 'panic') {
              frame = createPanicFrame(frameIndex, stepped - act.startMs);
            } else if (act.kind === 'admire') {
              const elapsed = stepped - act.startMs;
              frame = createAdmireFrame(frameIndex, elapsed, prefersReducedMotion);
              if (elapsed >= act.durationMs) {
                snezhokActionRef.current = { kind: 'sit', startMs: stepped, durationMs: 0 };
              }
            } else {
              const clickP =
                act.kind === 'click' && act.durationMs > 0
                  ? (stepped - act.startMs) / act.durationMs
                  : -1;
              if (clickP >= 1) {
                snezhokActionRef.current = { kind: 'sit', startMs: stepped, durationMs: 0 };
              }
              frame = createIdleSitFrame(frameIndex, 0, prefersReducedMotion, clickP);
            }
          }

          snezhokFrameRef.current = frame;
          snezhokWrapRef.current.style.transform = `translate3d(${Math.round(pos.x + frame.bodyOffsetX)}px, ${Math.round(pos.y + frame.bodyOffsetY)}px, 0) translate(-50%, -100%) rotate(${frame.bodyRotateDeg.toFixed(2)}deg) scale(${frame.bodyScaleX.toFixed(3)}, ${frame.bodyScaleY.toFixed(3)})`;
        }

        // --- Ugolyok update ---
        if (showUgolyok && ugolyokWrapRef.current) {
          const act = ugolyokActionRef.current;
          let frame: MascotAnimFrame;

          if (ugolyokCrying) {
            const shiver = prefersReducedMotion ? 0 : Math.sin(frameIndex * 0.45) * 1.4;
            frame = {
              ...INITIAL_FRAME,
              pose: 'sit_a',
              frameIndex,
              seatAnchorRatio: 0.64,
              sitLegSwingDeg: prefersReducedMotion ? 0 : Math.sin(frameIndex * 0.14) * 2.2,
              bodyOffsetX: shiver,
              bodyRotateDeg: shiver * 0.6,
            };
          } else if (act.kind === 'admire') {
            const elapsed = stepped - act.startMs;
            frame = createAdmireFrame(frameIndex, elapsed, prefersReducedMotion);
            if (elapsed >= act.durationMs) {
              ugolyokActionRef.current = { kind: 'hearth_sit', startMs: stepped, durationMs: 0 };
            }
          } else if (act.kind === 'approve' || act.kind === 'tease') {
            const elapsed = stepped - act.startMs;
            frame = createLeanApproveFrame(frameIndex, elapsed, prefersReducedMotion);
            if (elapsed >= act.durationMs) {
              ugolyokActionRef.current = { kind: 'hearth_sit', startMs: stepped, durationMs: 0 };
            }
          } else {
            const clickP =
              act.kind === 'click' && act.durationMs > 0
                ? (stepped - act.startMs) / act.durationMs
                : -1;
            if (clickP >= 1) {
              ugolyokActionRef.current = { kind: 'hearth_sit', startMs: stepped, durationMs: 0 };
            }
            frame = createIdleSitFrame(frameIndex, 38, prefersReducedMotion, clickP);
          }

          ugolyokFrameRef.current = frame;
          ugolyokWrapRef.current.style.transform = `translate3d(${Math.round(ugolyokHomeAnchor.x + frame.bodyOffsetX)}px, ${Math.round(ugolyokHomeAnchor.y + frame.bodyOffsetY)}px, 0) translate(-50%, -100%) rotate(${frame.bodyRotateDeg.toFixed(2)}deg) scale(${frame.bodyScaleX.toFixed(3)}, ${frame.bodyScaleY.toFixed(3)})`;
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
  }, [
    showSnezhok,
    showUgolyok,
    ugolyokCrying,
    stageSize.width,
    stageSize.height,
    prefersReducedMotion,
    getPaintingAnchor,
    snezhokMantelAnchor,
    ugolyokHomeAnchor,
  ]);

  const handleClickSnezhok = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      const now = performance.now();
      snezhokActionRef.current = { kind: 'click', startMs: now, durationMs: 420 };
      spawnSparks(snezhokPosRef.current.x, snezhokPosRef.current.y - spriteSizePx * 0.5, 'ice', 5);

      const sittingOn = placementsRef.current.find((p) => p.id === snezhokPlacementIdRef.current);
      if (sittingOn && Math.random() < 0.6) {
        const line = isViewingOwnDen
          ? `Сижу на «${sittingOn.item_name}»! Отличный обзор на весь зал!`
          : `Рассматриваю «${sittingOn.item_name}» в Берлоге ${viewedOwnerUsername}!`;
        showSnezhokSay(line, 4200);
      } else {
        showSnezhokSay(
          pickRandomLine(DEN_SNEZHOK_CLICK_OWN_LINES, lastSnezhokLineRef.current),
          4200
        );
      }
    },
    [isViewingOwnDen, viewedOwnerUsername, showSnezhokSay, spawnSparks, spriteSizePx]
  );

  const handleClickUgolyok = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (ugolyokCrying) return;
      const now = performance.now();
      ugolyokActionRef.current = { kind: 'click', startMs: now, durationMs: 440 };
      setUgolyokFacingLeft(true);
      spawnSparks(
        ugolyokHomeAnchor.x - spriteSizePx * 0.12,
        ugolyokHomeAnchor.y - spriteSizePx * 0.45,
        'gold',
        6
      );
      showUgolyokSay(
        pickRandomLine(DEN_UGOLYOK_CLICK_OWN_LINES, lastUgolyokLineRef.current),
        4400
      );
    },
    [ugolyokCrying, showUgolyokSay, spawnSparks, ugolyokHomeAnchor, spriteSizePx]
  );

  if ((!showSnezhok && !showUgolyok) || stageSize.width <= 0 || stageSize.height <= 0) {
    return null;
  }

  const interactiveEnabled = !isEditingWall && !isPortalCameraActive;

  // Smart alignment for Snezhok's speech bubble so it never clips at left, right, or top stage edges
  const snezhokRenderX = snezhokPosRef.current.x || snezhokMantelAnchor.x;
  const snezhokRenderY = snezhokPosRef.current.y || snezhokMantelAnchor.y;
  const snezhokBubbleAlignClass =
    snezhokRenderX < stageSize.width * 0.24
      ? 'left-0 translate-x-0'
      : snezhokRenderX > stageSize.width * 0.76
        ? 'right-0 translate-x-0'
        : 'left-1/2 -translate-x-1/2';
  const snezhokBubbleVerticalClass =
    snezhokRenderY < spriteSizePx * 1.65 ? 'top-full mt-1' : 'bottom-full mb-1.5';

  return (
    <div
      className={`absolute inset-0 z-[24] pointer-events-none select-none overflow-hidden transition-opacity duration-300 ${
        isPortalCameraActive ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Rising ember & sparkle bursts */}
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
            background:
              spark.tone === 'gold'
                ? 'radial-gradient(circle, #FEF08A 0%, #F59E0B 70%, transparent 100%)'
                : spark.tone === 'crimson'
                  ? 'radial-gradient(circle, #FDA4AF 0%, #F43F5E 70%, transparent 100%)'
                  : 'radial-gradient(circle, #F0F9FF 0%, #7DD3FC 70%, transparent 100%)',
            boxShadow:
              spark.tone === 'gold'
                ? '0 0 8px rgba(251, 191, 36, 0.85)'
                : spark.tone === 'ice'
                  ? '0 0 8px rgba(125, 211, 252, 0.85)'
                  : '0 0 8px rgba(244, 63, 94, 0.85)',
          }}
        />
      ))}

      {/* Ugolyok by the Fireplace */}
      {showUgolyok && (
        <div
          ref={ugolyokWrapRef}
          style={{
            left: 0,
            top: 0,
            transform: `translate3d(${ugolyokHomeAnchor.x}px, ${ugolyokHomeAnchor.y}px, 0) translate(-50%, -100%)`,
            transformOrigin: '50% 100%',
          }}
          className="absolute will-change-transform"
        >
          {/* Warm firelight glow reflected from the hearth directly below */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-[14%] rounded-full bg-amber-500/20 blur-lg"
          />

          <button
            type="button"
            onClick={handleClickUgolyok}
            aria-label="Пообщаться с Угольком у камина"
            title="Уголёк греется у камина"
            tabIndex={interactiveEnabled ? 0 : -1}
            className={`relative block bg-transparent border-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FB7185]/70 rounded-full ${
              interactiveEnabled ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'
            }`}
          >
            <SnezhokMascotCanvas
              frameRef={ugolyokFrameRef}
              facingLeft={ugolyokFacingLeft}
              sizePx={spriteSizePx}
              staticPoseKey={staticPoseKey}
              cacheKey="ugolyok_v2"
              spriteUrls={UGOLYOK_V2_MASCOT_SPRITE_URLS}
            />
          </button>

          {ugolyokCrying ? (
            <UgolyokCryingOverlay
              variant="den"
              collectedCount={collectedCount}
              requiredClues={requiredClues}
              bubbleAlign="center"
            />
          ) : (
            ugolyokBubble && (
              <div
                key={ugolyokBubble.id}
                role="status"
                aria-live="polite"
                className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 w-max max-w-[200px] sm:max-w-[230px] rounded-xl border border-[#FB7185]/45 bg-[#1B0D12]/94 px-2.5 py-1.5 text-[11px] leading-snug text-[#FFE4E6] shadow-[0_10px_28px_rgba(0,0,0,0.72)] backdrop-blur-md"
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

      {/* Snezhok exploring paintings on the wall */}
      {showSnezhok && (
        <div
          ref={snezhokWrapRef}
          style={{
            left: 0,
            top: 0,
            transform: `translate3d(${snezhokRenderX}px, ${snezhokRenderY}px, 0) translate(-50%, -100%)`,
            transformOrigin: '50% 100%',
          }}
          className="absolute will-change-transform"
        >
          <button
            type="button"
            onClick={handleClickSnezhok}
            aria-label="Погладить Снежка в Берлоге"
            title="Снежок осматривает Берлогу"
            tabIndex={interactiveEnabled ? 0 : -1}
            className={`relative block bg-transparent border-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 rounded-full ${
              interactiveEnabled ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'
            }`}
          >
            <SnezhokMascotCanvas
              frameRef={snezhokFrameRef}
              facingLeft={snezhokFacingLeft}
              sizePx={spriteSizePx}
              staticPoseKey={staticPoseKey}
              cacheKey="snezhok"
              spriteUrls={MASCOT_SPRITE_URLS}
            />
          </button>

          {snezhokBubble && (
            <div
              key={snezhokBubble.id}
              role="status"
              aria-live="polite"
              className={`pointer-events-none absolute ${snezhokBubbleVerticalClass} ${snezhokBubbleAlignClass} w-max max-w-[195px] sm:max-w-[225px] rounded-xl border border-[#D4A853]/45 bg-[#14100C]/94 px-2.5 py-1.5 text-[11px] leading-snug text-[#F7EFD9] shadow-[0_10px_28px_rgba(0,0,0,0.72)] backdrop-blur-md`}
            >
              <span className="block text-[9px] font-semibold text-[#E5BC6B] mb-0.5">
                Снежок
              </span>
              <span>{snezhokBubble.text}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
