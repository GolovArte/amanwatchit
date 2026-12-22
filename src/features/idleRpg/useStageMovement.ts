import { useCallback, useEffect, useRef, useState } from 'react';
import { clampPointToWalkableBounds } from '../../idleRpg/stageSpec';
import { sampleLegPosition } from '../../idleRpg/npcMobility';
import type {
  NpcTransitLegDTO,
  RpgWalkableBounds,
  RpgWalkableObstacle,
} from '../../types/idleRpg';

export interface StageActorPose {
  x: number;
  y: number;
  facing: 'left' | 'right';
  isMoving: boolean;
}

export interface WalkHeroOptions {
  allowFullWidth?: boolean;
  speedMultiplier?: number;
  suppressMarker?: boolean;
}

interface UseStageMovementParams {
  sceneKey: string;
  bounds: RpgWalkableBounds;
  isHostile: boolean;
  companionIds: readonly string[];
  npcIds: readonly string[];
  pausedNpcId: string | null;
  disableKeyboard: boolean;
  speedScaleX?: number;
  speedScaleY?: number;
  initialSpawn?: { x: number; y: number };
  npcSpawnOverrides?: Readonly<Record<string, { x: number; y: number }>>;
  npcTransits?: Readonly<Record<string, NpcTransitLegDTO>>;
  serverTimeOffsetMs?: number;
  obstacles?: readonly RpgWalkableObstacle[];
  onManualMoveInput?: () => void;
  /** When 'autonomous' (e.g. inside Player Castle), party companions freely stroll around the room on their own instead of trailing behind the hero. */
  companionRoamMode?: 'follow' | 'autonomous';
}

interface InternalActorState {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  facing: 'left' | 'right';
  isMoving: boolean;
  nextDecisionAtMs: number;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const OBSTACLE_PAD_X = 0.7;
const OBSTACLE_PAD_Y = 0.7;

function isPointInObstacle(
  x: number,
  y: number,
  obstacles: readonly RpgWalkableObstacle[] | undefined
): boolean {
  if (!obstacles || obstacles.length === 0) return false;
  for (const o of obstacles) {
    if (
      x >= o.minX - OBSTACLE_PAD_X &&
      x <= o.maxX + OBSTACLE_PAD_X &&
      y >= o.minY - OBSTACLE_PAD_Y &&
      y <= o.maxY + OBSTACLE_PAD_Y
    ) {
      return true;
    }
  }
  return false;
}

function moveWithSlide(
  x: number,
  y: number,
  nextX: number,
  nextY: number,
  bounds: RpgWalkableBounds,
  obstacles: readonly RpgWalkableObstacle[] | undefined
): { x: number; y: number } {
  const clamped = clampPointToWalkableBounds(nextX, nextY, bounds);
  if (!obstacles || obstacles.length === 0) return clamped;
  if (!isPointInObstacle(clamped.x, clamped.y, obstacles)) return clamped;

  // Axis-separated wall sliding so pressing diagonally glides cleanly around buildings
  const tryX = clampPointToWalkableBounds(clamped.x, y, bounds);
  if (!isPointInObstacle(tryX.x, tryX.y, obstacles)) return tryX;

  const tryY = clampPointToWalkableBounds(x, clamped.y, bounds);
  if (!isPointInObstacle(tryY.x, tryY.y, obstacles)) return tryY;

  return { x, y };
}

function findNearestWalkable(
  x: number,
  y: number,
  bounds: RpgWalkableBounds,
  obstacles: readonly RpgWalkableObstacle[] | undefined
): { x: number; y: number } {
  const start = clampPointToWalkableBounds(x, y, bounds);
  if (!isPointInObstacle(start.x, start.y, obstacles)) return start;

  // Spiral search outward for the closest open cobblestone point
  for (let r = 1; r <= 24; r += 1) {
    const step = r * 1.1;
    const candidates = 16;
    for (let i = 0; i < candidates; i += 1) {
      const ang = (i / candidates) * Math.PI * 2;
      const cx = start.x + Math.cos(ang) * step;
      const cy = start.y + Math.sin(ang) * step;
      const pt = clampPointToWalkableBounds(cx, cy, bounds);
      if (!isPointInObstacle(pt.x, pt.y, obstacles)) return pt;
    }
  }
  return start;
}

/** Fast 80x45 grid A* pathfinder so click-to-walk routes cleanly around buildings and pools. */
function computeGridPath(
  sx: number,
  sy: number,
  gx: number,
  gy: number,
  bounds: RpgWalkableBounds,
  obstacles: readonly RpgWalkableObstacle[] | undefined
): Array<{ x: number; y: number }> {
  if (!obstacles || obstacles.length === 0) return [{ x: gx, y: gy }];

  const cols = 80;
  const rows = 45;
  const cellW = Math.max(0.1, (bounds.maxX - bounds.minX) / cols);
  const cellH = Math.max(0.1, (bounds.maxY - bounds.minY) / rows);

  const toCol = (x: number) => Math.max(0, Math.min(cols - 1, Math.floor((x - bounds.minX) / cellW)));
  const toRow = (y: number) => Math.max(0, Math.min(rows - 1, Math.floor((y - bounds.minY) / cellH)));
  const toX = (c: number) => bounds.minX + (c + 0.5) * cellW;
  const toY = (r: number) => bounds.minY + (r + 0.5) * cellH;

  const sc = toCol(sx);
  const sr = toRow(sy);
  const gc = toCol(gx);
  const gr = toRow(gy);
  if (sc === gc && sr === gr) return [{ x: gx, y: gy }];

  const total = cols * rows;
  const blocked = new Uint8Array(total);
  for (let r = 0; r < rows; r += 1) {
    const py = toY(r);
    for (let c = 0; c < cols; c += 1) {
      if (isPointInObstacle(toX(c), py, obstacles)) {
        blocked[r * cols + c] = 1;
      }
    }
  }
  blocked[sr * cols + sc] = 0;
  blocked[gr * cols + gc] = 0;

  const gScore = new Float32Array(total);
  gScore.fill(1e9);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const closed = new Uint8Array(total);
  const inOpen = new Uint8Array(total);
  const open: number[] = [];

  const startIdx = sr * cols + sc;
  const goalIdx = gr * cols + gc;
  gScore[startIdx] = 0;
  open.push(startIdx);
  inOpen[startIdx] = 1;

  const dirs: ReadonlyArray<[number, number, number]> = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.414],
    [-1, 1, 1.414],
    [1, -1, 1.414],
    [-1, -1, 1.414],
  ];

  const heur = (idx: number) => {
    const c = idx % cols;
    const r = (idx - c) / cols;
    return Math.hypot(gc - c, gr - r);
  };

  let found = false;
  let guard = 0;
  while (open.length > 0 && guard < 4000) {
    guard += 1;
    let bestPos = 0;
    let bestF = gScore[open[0]] + heur(open[0]);
    for (let i = 1; i < open.length; i += 1) {
      const f = gScore[open[i]] + heur(open[i]);
      if (f < bestF) {
        bestF = f;
        bestPos = i;
      }
    }
    const cur = open[bestPos];
    open.splice(bestPos, 1);
    inOpen[cur] = 0;
    if (cur === goalIdx) {
      found = true;
      break;
    }
    closed[cur] = 1;

    const cc = cur % cols;
    const cr = (cur - cc) / cols;
    for (const [dc, dr, cost] of dirs) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const nIdx = nr * cols + nc;
      if (closed[nIdx] || blocked[nIdx]) continue;
      // Prevent cutting corners diagonally through a wall
      if (dc !== 0 && dr !== 0) {
        if (blocked[cr * cols + nc] || blocked[nr * cols + cc]) continue;
      }
      const tentative = gScore[cur] + cost;
      if (tentative < gScore[nIdx]) {
        cameFrom[nIdx] = cur;
        gScore[nIdx] = tentative;
        if (!inOpen[nIdx]) {
          open.push(nIdx);
          inOpen[nIdx] = 1;
        }
      }
    }
  }

  if (!found) return [{ x: gx, y: gy }];

  const rawPts: Array<{ x: number; y: number }> = [];
  let trace = goalIdx;
  while (trace !== -1 && trace !== startIdx) {
    const c = trace % cols;
    const r = (trace - c) / cols;
    rawPts.push({ x: toX(c), y: toY(r) });
    trace = cameFrom[trace];
  }
  rawPts.reverse();
  if (rawPts.length > 0) {
    rawPts[rawPts.length - 1] = { x: gx, y: gy };
  }
  return rawPts;
}

/**
 * Drives smooth 2.5D character movement strictly within the active scene's virtual walkable bounds.
 * - Hero walks to clicked/tapped points or via WASD/Arrow keys, always clamped inside `bounds`.
 * - Party companions trail smoothly behind the hero in formation inside `bounds`.
 * - Stationed NPCs gently patrol/stroll between waypoints inside `bounds` and pause when speaking.
 * - In hostile combat scenes, hero/companions hold the left flank and enemy holds the right flank
 *   strictly on the walkable road/floor (unless approaching an explicit doorway/exit target).
 */
export function useStageMovement({
  sceneKey,
  bounds,
  isHostile,
  companionIds,
  npcIds,
  pausedNpcId,
  disableKeyboard,
  speedScaleX = 1,
  speedScaleY = 1,
  initialSpawn,
  npcSpawnOverrides,
  npcTransits,
  serverTimeOffsetMs = 0,
  obstacles,
  onManualMoveInput,
  companionRoamMode = 'follow',
}: UseStageMovementParams) {
  const boundsRef = useRef<RpgWalkableBounds>(bounds);
  boundsRef.current = bounds;

  const isHostileRef = useRef(isHostile);
  isHostileRef.current = isHostile;

  const companionRoamModeRef = useRef(companionRoamMode);
  companionRoamModeRef.current = companionRoamMode;

  const pausedNpcIdRef = useRef(pausedNpcId);
  pausedNpcIdRef.current = pausedNpcId;

  const disableKeyboardRef = useRef(disableKeyboard);
  disableKeyboardRef.current = disableKeyboard;

  const speedScaleXRef = useRef(speedScaleX);
  speedScaleXRef.current = speedScaleX;

  const speedScaleYRef = useRef(speedScaleY);
  speedScaleYRef.current = speedScaleY;

  const initialSpawnRef = useRef(initialSpawn);
  initialSpawnRef.current = initialSpawn;

  const npcSpawnOverridesRef = useRef(npcSpawnOverrides);
  npcSpawnOverridesRef.current = npcSpawnOverrides;

  const npcTransitsRef = useRef<Readonly<Record<string, NpcTransitLegDTO>> | undefined>(npcTransits);
  npcTransitsRef.current = npcTransits;

  const serverTimeOffsetRef = useRef(serverTimeOffsetMs);
  serverTimeOffsetRef.current = serverTimeOffsetMs;

  const obstaclesRef = useRef<readonly RpgWalkableObstacle[] | undefined>(obstacles);
  obstaclesRef.current = obstacles;

  const heroPathRef = useRef<Array<{ x: number; y: number }>>([]);

  const onManualMoveInputRef = useRef(onManualMoveInput);
  onManualMoveInputRef.current = onManualMoveInput;

  const companionKey = companionIds.join(',');
  const npcKey = npcIds.join(',');

  const computeHeroInitial = useCallback(
    (b: RpgWalkableBounds, hostile: boolean): InternalActorState => {
      const spanX = b.maxX - b.minX;
      const spanY = b.maxY - b.minY;
      const spawn = initialSpawnRef.current;
      const startX =
        spawn && !hostile
          ? spawn.x
          : hostile
            ? b.minX + spanX * 0.25
            : b.minX + spanX * 0.22;
      const startY =
        spawn && !hostile ? spawn.y : b.minY + spanY * 0.56;
      const clamped = clampPointToWalkableBounds(startX, startY, b);
      return {
        x: clamped.x,
        y: clamped.y,
        targetX: clamped.x,
        targetY: clamped.y,
        facing: 'right',
        isMoving: false,
        nextDecisionAtMs: 0,
      };
    },
    []
  );

  const heroRef = useRef<InternalActorState>(computeHeroInitial(bounds, isHostile));
  const heroSpawnRef = useRef<{ x: number; y: number }>({
    x: heroRef.current.x,
    y: heroRef.current.y,
  });
  const heroAllowFullWidthRef = useRef(false);
  const heroSpeedMultRef = useRef(1);
  const hasMovedRef = useRef(false);

  const companionsRef = useRef<Record<string, InternalActorState>>({});
  const npcsRef = useRef<Record<string, InternalActorState>>({});
  const pressedKeysRef = useRef<Set<string>>(new Set());

  const [heroPos, setHeroPos] = useState<StageActorPose>(() => ({
    x: heroRef.current.x,
    y: heroRef.current.y,
    facing: heroRef.current.facing,
    isMoving: false,
  }));
  const [hasMoved, setHasMoved] = useState(false);
  const [companionPositions, setCompanionPositions] = useState<Record<string, StageActorPose>>({});
  const [npcPositions, setNpcPositions] = useState<Record<string, StageActorPose>>({});
  const [walkTargetMarker, setWalkTargetMarker] = useState<{
    x: number;
    y: number;
    id: number;
  } | null>(null);
  const markerCounterRef = useRef(1);

  // Reset positions cleanly when switching location or sub-zone
  useEffect(() => {
    const b = boundsRef.current;
    const h = computeHeroInitial(b, isHostile);
    heroRef.current = h;
    heroSpawnRef.current = { x: h.x, y: h.y };
    heroAllowFullWidthRef.current = false;
    heroSpeedMultRef.current = 1;
    heroPathRef.current = [];
    hasMovedRef.current = false;

    const spanX = b.maxX - b.minX;
    const spanY = b.maxY - b.minY;

    const now = performance.now();
    const autonomousComps = companionRoamModeRef.current === 'autonomous' && !isHostile;
    const nextComps: Record<string, InternalActorState> = {};
    companionIds.forEach((cid, idx) => {
      if (autonomousComps) {
        const seed = hashSeed(`${sceneKey}:comp:${cid}`);
        const frac =
          companionIds.length === 1
            ? 0.54
            : 0.24 + (idx / Math.max(1, companionIds.length - 1)) * 0.52;
        const yFrac = 0.22 + ((seed % 58) / 100);
        const pt = clampPointToWalkableBounds(
          b.minX + spanX * frac,
          b.minY + spanY * yFrac,
          b
        );
        nextComps[cid] = {
          x: pt.x,
          y: pt.y,
          targetX: pt.x,
          targetY: pt.y,
          facing: seed % 2 === 0 ? 'right' : 'left',
          isMoving: false,
          nextDecisionAtMs: now + 1200 + (seed % 3400) + idx * 650,
        };
        return;
      }
      const slotStepX = Math.min(8.5, spanX * 0.11) * speedScaleXRef.current;
      const offsetX = -(idx + 1) * slotStepX;
      const offsetY =
        (idx === 0 ? -spanY * 0.18 : idx === 1 ? spanY * 0.2 : -spanY * 0.05) *
        speedScaleYRef.current;
      const pt = clampPointToWalkableBounds(h.x + offsetX, h.y + offsetY, b);
      nextComps[cid] = {
        x: pt.x,
        y: pt.y,
        targetX: pt.x,
        targetY: pt.y,
        facing: 'right',
        isMoving: false,
        nextDecisionAtMs: 0,
      };
    });
    companionsRef.current = nextComps;
    const nextNpcs: Record<string, InternalActorState> = {};
    const npcCount = npcIds.length;
    const npcOverrides = npcSpawnOverridesRef.current;
    const obsList = obstaclesRef.current;
    const npcTransitsNow = npcTransitsRef.current;
    const serverNow = Date.now() + serverTimeOffsetRef.current;
    npcIds.forEach((nid, idx) => {
      const trLeg = npcTransitsNow?.[nid];
      if (trLeg) {
        const sampled = sampleLegPosition(trLeg, serverNow);
        nextNpcs[nid] = {
          x: sampled.x,
          y: sampled.y,
          targetX: sampled.x,
          targetY: sampled.y,
          facing: sampled.facing,
          isMoving: sampled.isMoving,
          nextDecisionAtMs: now + 3000,
        };
        return;
      }
      const ov = npcOverrides?.[nid];
      const frac =
        npcCount === 1
          ? 0.76
          : 0.56 + (idx / Math.max(1, npcCount - 1)) * 0.36;
      const seed = hashSeed(`${sceneKey}:${nid}`);
      const yFrac = 0.25 + ((seed % 55) / 100);
      const rawX = ov ? ov.x : b.minX + spanX * frac;
      const rawY = ov ? ov.y : b.minY + spanY * yFrac;
      const pt = obsList && obsList.length > 0
        ? findNearestWalkable(rawX, rawY, b, obsList)
        : clampPointToWalkableBounds(rawX, rawY, b);
      nextNpcs[nid] = {
        x: pt.x,
        y: pt.y,
        targetX: pt.x,
        targetY: pt.y,
        facing: 'left',
        isMoving: false,
        nextDecisionAtMs: now + 2600 + (seed % 4200),
      };
    });
    npcsRef.current = nextNpcs;

    setHasMoved(false);
    setHeroPos({ x: h.x, y: h.y, facing: h.facing, isMoving: false });
    setCompanionPositions(
      Object.fromEntries(
        Object.entries(nextComps).map(([id, a]) => [
          id,
          { x: a.x, y: a.y, facing: a.facing, isMoving: false },
        ])
      )
    );
    setNpcPositions(
      Object.fromEntries(
        Object.entries(nextNpcs).map(([id, a]) => [
          id,
          { x: a.x, y: a.y, facing: a.facing, isMoving: false },
        ])
      )
    );
    setWalkTargetMarker(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneKey, isHostile, computeHeroInitial]);

  // Keep companion & NPC maps in sync when party or stationed NPCs change without leaving the scene
  useEffect(() => {
    const b = boundsRef.current;
    const h = heroRef.current;
    const spanX = b.maxX - b.minX;
    const spanY = b.maxY - b.minY;

    const updatedComps: Record<string, InternalActorState> = {};
    companionIds.forEach((cid, idx) => {
      const existing = companionsRef.current[cid];
      if (existing) {
        const clamped = clampPointToWalkableBounds(existing.x, existing.y, b);
        updatedComps[cid] = { ...existing, x: clamped.x, y: clamped.y };
      } else if (companionRoamModeRef.current === 'autonomous' && !isHostile) {
        const seed = hashSeed(`${sceneKey}:enter:${cid}:${Math.round(h.x)}`);
        const enterFromLeft = seed % 2 === 0;
        const fracX = enterFromLeft ? 0.14 + (seed % 18) / 100 : 0.68 + (seed % 18) / 100;
        const fracY = 0.25 + ((seed % 52) / 100);
        const pt = clampPointToWalkableBounds(
          b.minX + spanX * fracX,
          b.minY + spanY * fracY,
          b
        );
        updatedComps[cid] = {
          x: pt.x,
          y: pt.y,
          targetX: pt.x,
          targetY: pt.y,
          facing: enterFromLeft ? 'right' : 'left',
          isMoving: false,
          nextDecisionAtMs: performance.now() + 900 + (seed % 1600),
        };
      } else {
        const offsetX = -(idx + 1) * Math.min(8.5, spanX * 0.11);
        const offsetY = idx === 0 ? -spanY * 0.18 : idx === 1 ? spanY * 0.2 : -spanY * 0.05;
        const pt = clampPointToWalkableBounds(h.x + offsetX, h.y + offsetY, b);
        updatedComps[cid] = {
          x: pt.x,
          y: pt.y,
          targetX: pt.x,
          targetY: pt.y,
          facing: h.facing,
          isMoving: false,
          nextDecisionAtMs: 0,
        };
      }
    });
    companionsRef.current = updatedComps;

    const now = performance.now();
    const updatedNpcs: Record<string, InternalActorState> = {};
    const npcCount = npcIds.length;
    const npcTransitsSync = npcTransitsRef.current;
    const serverNowSync = Date.now() + serverTimeOffsetRef.current;
    npcIds.forEach((nid, idx) => {
      const existing = npcsRef.current[nid];
      if (existing) {
        const clamped = clampPointToWalkableBounds(existing.x, existing.y, b);
        updatedNpcs[nid] = { ...existing, x: clamped.x, y: clamped.y };
      } else {
        const trLeg = npcTransitsSync?.[nid];
        if (trLeg) {
          const sampled = sampleLegPosition(trLeg, serverNowSync);
          updatedNpcs[nid] = {
            x: sampled.x,
            y: sampled.y,
            targetX: sampled.x,
            targetY: sampled.y,
            facing: sampled.facing,
            isMoving: sampled.isMoving,
            nextDecisionAtMs: now + 3000,
          };
          return;
        }
        const ov = npcSpawnOverridesRef.current?.[nid];
        const obsList = obstaclesRef.current;
        const frac =
          npcCount === 1 ? 0.76 : 0.56 + (idx / Math.max(1, npcCount - 1)) * 0.36;
        const seed = hashSeed(`${sceneKey}:${nid}`);
        const yFrac = 0.25 + ((seed % 55) / 100);
        const rawX = ov ? ov.x : b.minX + spanX * frac;
        const rawY = ov ? ov.y : b.minY + spanY * yFrac;
        const pt = obsList && obsList.length > 0
          ? findNearestWalkable(rawX, rawY, b, obsList)
          : clampPointToWalkableBounds(rawX, rawY, b);
        updatedNpcs[nid] = {
          x: pt.x,
          y: pt.y,
          targetX: pt.x,
          targetY: pt.y,
          facing: 'left',
          isMoving: false,
          nextDecisionAtMs: now + 2600 + (seed % 4200),
        };
      }
    });
    npcsRef.current = updatedNpcs;

    setCompanionPositions(
      Object.fromEntries(
        Object.entries(updatedComps).map(([id, a]) => [
          id,
          { x: a.x, y: a.y, facing: a.facing, isMoving: a.isMoving },
        ])
      )
    );
    setNpcPositions(
      Object.fromEntries(
        Object.entries(updatedNpcs).map(([id, a]) => [
          id,
          { x: a.x, y: a.y, facing: a.facing, isMoving: a.isMoving },
        ])
      )
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companionKey, npcKey, sceneKey]);

  // Immediately clamp all actors whenever virtual walkable bounds are dragged/resized
  useEffect(() => {
    const h = heroRef.current;
    const hc = clampPointToWalkableBounds(h.x, h.y, bounds);
    const ht = clampPointToWalkableBounds(h.targetX, h.targetY, bounds);
    h.x = hc.x;
    h.y = hc.y;
    h.targetX = ht.x;
    h.targetY = ht.y;
    setHeroPos({ x: h.x, y: h.y, facing: h.facing, isMoving: h.isMoving });

    const nextCompView: Record<string, StageActorPose> = {};
    for (const [id, c] of Object.entries(companionsRef.current)) {
      const cc = clampPointToWalkableBounds(c.x, c.y, bounds);
      const ct = clampPointToWalkableBounds(c.targetX, c.targetY, bounds);
      c.x = cc.x;
      c.y = cc.y;
      c.targetX = ct.x;
      c.targetY = ct.y;
      nextCompView[id] = { x: c.x, y: c.y, facing: c.facing, isMoving: c.isMoving };
    }
    setCompanionPositions(nextCompView);

    const nextNpcView: Record<string, StageActorPose> = {};
    for (const [id, n] of Object.entries(npcsRef.current)) {
      const nc = clampPointToWalkableBounds(n.x, n.y, bounds);
      const nt = clampPointToWalkableBounds(n.targetX, n.targetY, bounds);
      n.x = nc.x;
      n.y = nc.y;
      n.targetX = nt.x;
      n.targetY = nt.y;
      nextNpcView[id] = { x: n.x, y: n.y, facing: n.facing, isMoving: n.isMoving };
    }
    setNpcPositions(nextNpcView);
  }, [bounds.minX, bounds.maxX, bounds.minY, bounds.maxY]);

  // Keyboard movement listeners (WASD / Arrow keys)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (disableKeyboardRef.current) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const key = e.key.toLowerCase();
      if (
        key === 'w' ||
        key === 'a' ||
        key === 's' ||
        key === 'd' ||
        key === 'arrowup' ||
        key === 'arrowdown' ||
        key === 'arrowleft' ||
        key === 'arrowright' ||
        key === 'ц' ||
        key === 'ф' ||
        key === 'ы' ||
        key === 'в'
      ) {
        if (key.startsWith('arrow')) {
          e.preventDefault();
        }
        pressedKeysRef.current.add(key);
        onManualMoveInputRef.current?.();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      pressedKeysRef.current.delete(e.key.toLowerCase());
    };
    const onBlur = () => {
      pressedKeysRef.current.clear();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const walkHeroTo = useCallback((rawX: number, rawY: number, options?: WalkHeroOptions) => {
    const b = boundsRef.current;
    const obs = obstaclesRef.current;
    const allowFullWidth = Boolean(options?.allowFullWidth);
    heroAllowFullWidthRef.current = allowFullWidth;
    heroSpeedMultRef.current = options?.speedMultiplier ?? 1;

    // In hostile combat zones, normally keep the hero on the left side unless walking to a doorway/exit
    const effectiveMaxX =
      isHostileRef.current && !allowFullWidth
        ? b.minX + (b.maxX - b.minX) * 0.56
        : b.maxX;
    const moveBounds: RpgWalkableBounds = {
      ...b,
      maxX: Math.max(b.minX + 8, effectiveMaxX),
    };
    const snapped = findNearestWalkable(rawX, rawY, moveBounds, obs);
    if (obs && obs.length > 0) {
      const path = computeGridPath(heroRef.current.x, heroRef.current.y, snapped.x, snapped.y, moveBounds, obs);
      heroPathRef.current = path;
      const first = path[0] ?? snapped;
      heroRef.current.targetX = first.x;
      heroRef.current.targetY = first.y;
    } else {
      heroPathRef.current = [];
      heroRef.current.targetX = snapped.x;
      heroRef.current.targetY = snapped.y;
    }

    if (!options?.suppressMarker) {
      const nextId = ++markerCounterRef.current;
      setWalkTargetMarker({ x: snapped.x, y: snapped.y, id: nextId });
    }
  }, []);

  // Clear footstep target ripple after a brief fade
  useEffect(() => {
    if (!walkTargetMarker) return;
    const timer = window.setTimeout(() => {
      setWalkTargetMarker((prev) => (prev?.id === walkTargetMarker.id ? null : prev));
    }, 950);
    return () => window.clearTimeout(timer);
  }, [walkTargetMarker]);

  // Main animation loop (60fps smooth interpolation, state pushed ~25fps + instant commit on stop)
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let lastCommit = 0;
    let dirtyPending = false;

    const tick = (now: number) => {
      const dt = Math.min(0.08, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const b = boundsRef.current;
      const hostile = isHostileRef.current;
      const manualHeroMaxX = hostile ? b.minX + (b.maxX - b.minX) * 0.56 : b.maxX;
      const manualHeroBounds: RpgWalkableBounds = {
        ...b,
        maxX: Math.max(b.minX + 8, manualHeroMaxX),
      };
      const approachHeroBounds: RpgWalkableBounds = heroAllowFullWidthRef.current
        ? b
        : manualHeroBounds;

      let anyChanged = false;
      let anyJustStopped = false;

      // 1. Update Hero movement (keyboard overrides click target)
      const keys = pressedKeysRef.current;
      const h = heroRef.current;
      const hWasMoving = h.isMoving;
      let kx = 0;
      let ky = 0;
      if (!disableKeyboardRef.current && keys.size > 0) {
        if (keys.has('a') || keys.has('arrowleft') || keys.has('ф')) kx -= 1;
        if (keys.has('d') || keys.has('arrowright') || keys.has('в')) kx += 1;
        if (keys.has('w') || keys.has('arrowup') || keys.has('ц')) ky -= 1;
        if (keys.has('s') || keys.has('arrowdown') || keys.has('ы')) ky += 1;
      }

      const scaleX = speedScaleXRef.current;
      const scaleY = speedScaleYRef.current;
      const heroSpeedX = 24 * scaleX; // % width per second
      const heroSpeedY = 14 * scaleY; // % height per second

      const obs = obstaclesRef.current;
      if (kx !== 0 || ky !== 0) {
        heroAllowFullWidthRef.current = false;
        heroSpeedMultRef.current = 1;
        heroPathRef.current = [];
        const len = Math.hypot(kx, ky);
        const nx = h.x + (kx / len) * heroSpeedX * dt;
        const ny = h.y + (ky / len) * heroSpeedY * dt;
        const nextPt = moveWithSlide(h.x, h.y, nx, ny, manualHeroBounds, obs);
        if (Math.abs(nextPt.x - h.x) > 0.01 || Math.abs(nextPt.y - h.y) > 0.01) {
          if (kx < 0) h.facing = 'left';
          else if (kx > 0) h.facing = 'right';
          h.x = nextPt.x;
          h.y = nextPt.y;
          h.targetX = nextPt.x;
          h.targetY = nextPt.y;
          h.isMoving = true;
          anyChanged = true;
        } else if (h.isMoving) {
          h.isMoving = false;
          anyChanged = true;
        }
      } else {
        // Advance through A* waypoints when navigating around buildings
        const path = heroPathRef.current;
        if (path.length > 0) {
          h.targetX = path[0].x;
          h.targetY = path[0].y;
        }
        const dx = h.targetX - h.x;
        const dy = h.targetY - h.y;
        const normDist = Math.hypot(dx / Math.max(0.01, scaleX), dy / Math.max(0.01, scaleY));
        const dist = Math.hypot(dx, dy);
        if (dist > 0.35 && normDist > 0.01) {
          const mult = heroSpeedMultRef.current;
          const speed = 24 * mult * dt;
          const ratio = Math.min(1, speed / normDist);
          const nextPt = moveWithSlide(
            h.x,
            h.y,
            h.x + dx * ratio,
            h.y + dy * ratio,
            approachHeroBounds,
            obs
          );
          if (Math.abs(nextPt.x - h.x) > 0.005 || Math.abs(nextPt.y - h.y) > 0.005) {
            if (Math.abs(dx) > 0.2) {
              h.facing = dx < 0 ? 'left' : 'right';
            }
            h.x = nextPt.x;
            h.y = nextPt.y;
            h.isMoving = true;
            anyChanged = true;
          } else {
            // Blocked against a corner -> stop cleanly
            heroPathRef.current = [];
            h.targetX = h.x;
            h.targetY = h.y;
            h.isMoving = false;
            anyChanged = true;
          }
        } else if (path.length > 1) {
          path.shift();
          h.targetX = path[0].x;
          h.targetY = path[0].y;
          h.isMoving = true;
        } else if (h.isMoving) {
          heroPathRef.current = [];
          h.x = h.targetX;
          h.y = h.targetY;
          h.isMoving = false;
          heroAllowFullWidthRef.current = false;
          heroSpeedMultRef.current = 1;
          anyChanged = true;
        }
      }

      if (
        !hasMovedRef.current &&
        (h.isMoving ||
          Math.hypot(h.x - heroSpawnRef.current.x, h.y - heroSpawnRef.current.y) > 1.2)
      ) {
        hasMovedRef.current = true;
        setHasMoved(true);
      }

      // 2. Update Party Companions (smooth formation trailing behind hero, OR autonomous castle roaming)
      const compEntries = Object.entries(companionsRef.current);
      const spanX = b.maxX - b.minX;
      const spanY = b.maxY - b.minY;
      const dirSign = hostile ? -1 : h.facing === 'right' ? -1 : 1;
      const pausedIdForComps = pausedNpcIdRef.current;
      const autonomousCompsActive = companionRoamModeRef.current === 'autonomous' && !hostile;

      compEntries.forEach(([cid, comp], idx) => {
        const compWasMoving = comp.isMoving;
        if (autonomousCompsActive) {
          if (cid === pausedIdForComps) {
            const faceHero: 'left' | 'right' = h.x < comp.x ? 'left' : 'right';
            if (comp.isMoving || comp.facing !== faceHero) {
              comp.isMoving = false;
              comp.facing = faceHero;
              comp.targetX = comp.x;
              comp.targetY = comp.y;
              anyChanged = true;
              if (compWasMoving) anyJustStopped = true;
            }
            return;
          }

          const dx = comp.targetX - comp.x;
          const dy = comp.targetY - comp.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.45) {
            const strollSpeed = 8.4 * dt;
            const step = Math.min(dist, strollSpeed);
            const nextPt = moveWithSlide(
              comp.x,
              comp.y,
              comp.x + (dx / dist) * step,
              comp.y + (dy / dist) * step,
              b,
              obs
            );
            if (Math.hypot(nextPt.x - comp.x, nextPt.y - comp.y) > 0.01) {
              comp.x = nextPt.x;
              comp.y = nextPt.y;
              if (Math.abs(dx) > 0.2) {
                comp.facing = dx < 0 ? 'left' : 'right';
              }
              comp.isMoving = true;
              anyChanged = true;
            } else {
              comp.targetX = comp.x;
              comp.targetY = comp.y;
              comp.isMoving = false;
              comp.nextDecisionAtMs = now + 2600 + Math.random() * 2800;
              anyChanged = true;
              if (compWasMoving) anyJustStopped = true;
            }
          } else if (comp.isMoving) {
            comp.isMoving = false;
            comp.nextDecisionAtMs = now + 3200 + Math.random() * 4400;
            anyChanged = true;
            anyJustStopped = true;
          } else if (now >= comp.nextDecisionAtMs) {
            const roamMinX = b.minX + spanX * 0.06;
            const roamMaxX = b.maxX - spanX * 0.06;
            const rawTargetX = roamMinX + Math.random() * Math.max(6, roamMaxX - roamMinX);
            const rawTargetY = b.minY + Math.random() * Math.max(2, spanY);
            const deltaX = Math.max(-34, Math.min(34, rawTargetX - comp.x));
            const pt = clampPointToWalkableBounds(comp.x + deltaX, rawTargetY, b);
            comp.targetX = pt.x;
            comp.targetY = pt.y;
            comp.nextDecisionAtMs = now + 4200 + Math.random() * 4800;
          }
          return;
        }

        const slotSpacing = Math.min(8.8, spanX * 0.115) * scaleX;
        const desiredX = h.x + dirSign * (idx + 1) * slotSpacing;
        const desiredY =
          h.y +
          (idx === 0 ? -spanY * 0.16 : idx === 1 ? spanY * 0.2 : -spanY * 0.04) *
            scaleY;
        const clampedTarget = findNearestWalkable(desiredX, desiredY, approachHeroBounds, obs);
        comp.targetX = clampedTarget.x;
        comp.targetY = clampedTarget.y;

        const dx = comp.targetX - comp.x;
        const dy = comp.targetY - comp.y;
        const normDist = Math.hypot(dx / Math.max(0.01, scaleX), dy / Math.max(0.01, scaleY));
        const dist = Math.hypot(dx, dy);
        if (dist > 0.45 && normDist > 0.01) {
          const compSpeed = 20 * heroSpeedMultRef.current * dt;
          const ratio = Math.min(1, compSpeed / normDist);
          const nextPt = moveWithSlide(
            comp.x,
            comp.y,
            comp.x + dx * ratio,
            comp.y + dy * ratio,
            approachHeroBounds,
            obs
          );
          if (Math.abs(nextPt.x - comp.x) > 0.005 || Math.abs(nextPt.y - comp.y) > 0.005) {
            comp.x = nextPt.x;
            comp.y = nextPt.y;
            comp.facing = Math.abs(dx) > 0.4 ? (dx < 0 ? 'left' : 'right') : h.facing;
            comp.isMoving = true;
            anyChanged = true;
          } else {
            comp.isMoving = false;
            if (compWasMoving) {
              anyChanged = true;
              anyJustStopped = true;
            }
          }
        } else {
          const desiredFacing = hostile ? 'right' : h.facing;
          if (comp.isMoving || comp.facing !== desiredFacing) {
            comp.isMoving = false;
            comp.facing = desiredFacing;
            anyChanged = true;
            if (compWasMoving) anyJustStopped = true;
          }
        }
      });

      // 3. Update Stationed & Transiting NPCs
      const pausedId = pausedNpcIdRef.current;
      const npcEntries = Object.entries(npcsRef.current);
      const transitsActive = npcTransitsRef.current;
      const worldNowMs = Date.now() + serverTimeOffsetRef.current;
      if (!hostile) {
        for (const [nid, npc] of npcEntries) {
          const npcWasMoving = npc.isMoving;
          if (nid === pausedId) {
            // Stand still and face the hero while speaking
            const faceHero: 'left' | 'right' = h.x < npc.x ? 'left' : 'right';
            if (npc.isMoving || npc.facing !== faceHero) {
              npc.isMoving = false;
              npc.facing = faceHero;
              npc.targetX = npc.x;
              npc.targetY = npc.y;
              anyChanged = true;
              if (npcWasMoving) anyJustStopped = true;
            }
            continue;
          }

          // Physical multi-scene route follower (walks through doorways, avenues & gates)
          const trLeg = transitsActive?.[nid];
          if (trLeg) {
            const sampled = sampleLegPosition(trLeg, worldNowMs);
            if (
              Math.abs(sampled.x - npc.x) > 0.01 ||
              Math.abs(sampled.y - npc.y) > 0.01 ||
              sampled.facing !== npc.facing ||
              sampled.isMoving !== npc.isMoving
            ) {
              npc.x = sampled.x;
              npc.y = sampled.y;
              npc.targetX = sampled.x;
              npc.targetY = sampled.y;
              npc.facing = sampled.facing;
              npc.isMoving = sampled.isMoving;
              anyChanged = true;
              if (npcWasMoving && !sampled.isMoving) anyJustStopped = true;
            }
            continue;
          }

          const dx = npc.targetX - npc.x;
          const dy = npc.targetY - npc.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.45) {
            const npcSpeed = 7.5 * dt * (obs && obs.length > 0 ? Math.min(scaleX, scaleY) * 1.45 : 1);
            const step = Math.min(dist, npcSpeed);
            const nextPt = moveWithSlide(
              npc.x,
              npc.y,
              npc.x + (dx / dist) * step,
              npc.y + (dy / dist) * step,
              b,
              obs
            );
            const movedDist = Math.hypot(nextPt.x - npc.x, nextPt.y - npc.y);
            if (movedDist > 0.001) {
              npc.x = nextPt.x;
              npc.y = nextPt.y;
              if (Math.abs(dx) > 0.2) {
                npc.facing = dx < 0 ? 'left' : 'right';
              }
              npc.isMoving = true;
              anyChanged = true;
            } else {
              // Hit a building wall — stop and pick another street waypoint soon
              npc.targetX = npc.x;
              npc.targetY = npc.y;
              npc.isMoving = false;
              npc.nextDecisionAtMs = now + 2600 + Math.random() * 2400;
              anyChanged = true;
              if (npcWasMoving) anyJustStopped = true;
            }
          } else {
            if (npc.isMoving) {
              npc.isMoving = false;
              npc.nextDecisionAtMs = now + 3500 + Math.random() * 5200;
              anyChanged = true;
              anyJustStopped = true;
            } else if (now >= npc.nextDecisionAtMs) {
              if (obs && obs.length > 0) {
                // On scrollable districts, stroll gently near current street spot without crossing buildings
                const ov = npcSpawnOverridesRef.current?.[nid];
                const anchorX = ov ? ov.x : npc.x;
                const anchorY = ov ? ov.y : npc.y;
                const candX = anchorX + (Math.random() * 2 - 1) * 5.5;
                const candY = anchorY + (Math.random() * 2 - 1) * 3.0;
                const pt = clampPointToWalkableBounds(candX, candY, b);
                if (!isPointInObstacle(pt.x, pt.y, obs)) {
                  npc.targetX = pt.x;
                  npc.targetY = pt.y;
                }
              } else {
                // Pick a new gentle waypoint within the walkable bounds (prefer middle/right patrol zone)
                const patrolMinX = b.minX + spanX * 0.24;
                const patrolMaxX = b.maxX - spanX * 0.04;
                const rawTargetX =
                  patrolMinX + Math.random() * Math.max(4, patrolMaxX - patrolMinX);
                const rawTargetY = b.minY + Math.random() * Math.max(2, spanY);
                // Keep stroll legs short and natural (<= 22% horizontal hop)
                const deltaX = Math.max(-22, Math.min(22, rawTargetX - npc.x));
                const pt = clampPointToWalkableBounds(npc.x + deltaX, rawTargetY, b);
                npc.targetX = pt.x;
                npc.targetY = pt.y;
              }
              npc.nextDecisionAtMs = now + 4500 + Math.random() * 5000;
            }
          }
        }
      }

      const justStopped = anyJustStopped || (hWasMoving && !h.isMoving);
      if (anyChanged) dirtyPending = true;
      if (dirtyPending && (justStopped || now - lastCommit >= 40)) {
        dirtyPending = false;
        lastCommit = now;
        setHeroPos({ x: h.x, y: h.y, facing: h.facing, isMoving: h.isMoving });
        if (compEntries.length > 0) {
          const cObj: Record<string, StageActorPose> = {};
          for (const [id, c] of compEntries) {
            cObj[id] = { x: c.x, y: c.y, facing: c.facing, isMoving: c.isMoving };
          }
          setCompanionPositions(cObj);
        }
        if (npcEntries.length > 0) {
          const nObj: Record<string, StageActorPose> = {};
          for (const [id, n] of npcEntries) {
            nObj[id] = { x: n.x, y: n.y, facing: n.facing, isMoving: n.isMoving };
          }
          setNpcPositions(nObj);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const enemyPos = clampPointToWalkableBounds(
    bounds.minX + (bounds.maxX - bounds.minX) * 0.78,
    bounds.minY + (bounds.maxY - bounds.minY) * 0.56,
    bounds
  );

  return {
    heroPos,
    hasMoved,
    companionPositions,
    npcPositions,
    enemyPos,
    walkTargetMarker,
    walkHeroTo,
  };
}
