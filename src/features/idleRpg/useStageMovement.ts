import { useCallback, useEffect, useRef, useState } from 'react';
import { clampPointToWalkableBounds } from '../../idleRpg/stageSpec';
import type { RpgWalkableBounds } from '../../types/idleRpg';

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
  onManualMoveInput?: () => void;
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
  onManualMoveInput,
}: UseStageMovementParams) {
  const boundsRef = useRef<RpgWalkableBounds>(bounds);
  boundsRef.current = bounds;

  const isHostileRef = useRef(isHostile);
  isHostileRef.current = isHostile;

  const pausedNpcIdRef = useRef(pausedNpcId);
  pausedNpcIdRef.current = pausedNpcId;

  const disableKeyboardRef = useRef(disableKeyboard);
  disableKeyboardRef.current = disableKeyboard;

  const onManualMoveInputRef = useRef(onManualMoveInput);
  onManualMoveInputRef.current = onManualMoveInput;

  const companionKey = companionIds.join(',');
  const npcKey = npcIds.join(',');

  const computeHeroInitial = useCallback(
    (b: RpgWalkableBounds, hostile: boolean): InternalActorState => {
      const spanX = b.maxX - b.minX;
      const spanY = b.maxY - b.minY;
      const startX = hostile ? b.minX + spanX * 0.25 : b.minX + spanX * 0.22;
      const startY = b.minY + spanY * 0.56;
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
    hasMovedRef.current = false;

    const spanX = b.maxX - b.minX;
    const spanY = b.maxY - b.minY;

    const nextComps: Record<string, InternalActorState> = {};
    companionIds.forEach((cid, idx) => {
      const offsetX = -(idx + 1) * Math.min(8.5, spanX * 0.11);
      const offsetY = idx === 0 ? -spanY * 0.18 : idx === 1 ? spanY * 0.2 : -spanY * 0.05;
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

    const now = performance.now();
    const nextNpcs: Record<string, InternalActorState> = {};
    const npcCount = npcIds.length;
    npcIds.forEach((nid, idx) => {
      const frac =
        npcCount === 1
          ? 0.76
          : 0.56 + (idx / Math.max(1, npcCount - 1)) * 0.36;
      const seed = hashSeed(`${sceneKey}:${nid}`);
      const yFrac = 0.25 + ((seed % 55) / 100);
      const pt = clampPointToWalkableBounds(b.minX + spanX * frac, b.minY + spanY * yFrac, b);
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
    npcIds.forEach((nid, idx) => {
      const existing = npcsRef.current[nid];
      if (existing) {
        const clamped = clampPointToWalkableBounds(existing.x, existing.y, b);
        updatedNpcs[nid] = { ...existing, x: clamped.x, y: clamped.y };
      } else {
        const frac =
          npcCount === 1 ? 0.76 : 0.56 + (idx / Math.max(1, npcCount - 1)) * 0.36;
        const seed = hashSeed(`${sceneKey}:${nid}`);
        const yFrac = 0.25 + ((seed % 55) / 100);
        const pt = clampPointToWalkableBounds(b.minX + spanX * frac, b.minY + spanY * yFrac, b);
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
    const allowFullWidth = Boolean(options?.allowFullWidth);
    heroAllowFullWidthRef.current = allowFullWidth;
    heroSpeedMultRef.current = options?.speedMultiplier ?? 1;

    // In hostile combat zones, normally keep the hero on the left side unless walking to a doorway/exit
    const effectiveMaxX =
      isHostileRef.current && !allowFullWidth
        ? b.minX + (b.maxX - b.minX) * 0.56
        : b.maxX;
    const clamped = clampPointToWalkableBounds(rawX, rawY, {
      ...b,
      maxX: Math.max(b.minX + 8, effectiveMaxX),
    });
    heroRef.current.targetX = clamped.x;
    heroRef.current.targetY = clamped.y;

    if (!options?.suppressMarker) {
      const nextId = ++markerCounterRef.current;
      setWalkTargetMarker({ x: clamped.x, y: clamped.y, id: nextId });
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

      const heroSpeedX = 24; // % width per second
      const heroSpeedY = 14; // % height per second

      if (kx !== 0 || ky !== 0) {
        heroAllowFullWidthRef.current = false;
        heroSpeedMultRef.current = 1;
        const len = Math.hypot(kx, ky);
        const nx = h.x + (kx / len) * heroSpeedX * dt;
        const ny = h.y + (ky / len) * heroSpeedY * dt;
        const clamped = clampPointToWalkableBounds(nx, ny, manualHeroBounds);
        if (Math.abs(clamped.x - h.x) > 0.01 || Math.abs(clamped.y - h.y) > 0.01) {
          if (kx < 0) h.facing = 'left';
          else if (kx > 0) h.facing = 'right';
          h.x = clamped.x;
          h.y = clamped.y;
          h.targetX = clamped.x;
          h.targetY = clamped.y;
          h.isMoving = true;
          anyChanged = true;
        } else if (h.isMoving) {
          h.isMoving = false;
          anyChanged = true;
        }
      } else {
        const dx = h.targetX - h.x;
        const dy = h.targetY - h.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.35) {
          const step = Math.min(dist, heroSpeedX * heroSpeedMultRef.current * dt);
          const nextPt = clampPointToWalkableBounds(
            h.x + (dx / dist) * step,
            h.y + (dy / dist) * step * 0.72,
            approachHeroBounds
          );
          if (Math.abs(dx) > 0.25) {
            h.facing = dx < 0 ? 'left' : 'right';
          }
          h.x = nextPt.x;
          h.y = nextPt.y;
          h.isMoving = true;
          anyChanged = true;
        } else if (h.isMoving) {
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

      // 2. Update Party Companions (smooth formation trailing behind hero inside bounds)
      const compEntries = Object.entries(companionsRef.current);
      const spanX = b.maxX - b.minX;
      const spanY = b.maxY - b.minY;
      const dirSign = hostile ? -1 : h.facing === 'right' ? -1 : 1;

      compEntries.forEach(([, comp], idx) => {
        const slotSpacing = Math.min(8.8, spanX * 0.115);
        const desiredX = h.x + dirSign * (idx + 1) * slotSpacing;
        const desiredY =
          h.y + (idx === 0 ? -spanY * 0.16 : idx === 1 ? spanY * 0.2 : -spanY * 0.04);
        const clampedTarget = clampPointToWalkableBounds(desiredX, desiredY, approachHeroBounds);
        comp.targetX = clampedTarget.x;
        comp.targetY = clampedTarget.y;

        const dx = comp.targetX - comp.x;
        const dy = comp.targetY - comp.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.6) {
          const compSpeed = 20 * heroSpeedMultRef.current * dt;
          const step = Math.min(dist, compSpeed);
          const nextPt = clampPointToWalkableBounds(
            comp.x + (dx / dist) * step,
            comp.y + (dy / dist) * step,
            approachHeroBounds
          );
          comp.x = nextPt.x;
          comp.y = nextPt.y;
          comp.facing = Math.abs(dx) > 0.4 ? (dx < 0 ? 'left' : 'right') : h.facing;
          comp.isMoving = true;
          anyChanged = true;
        } else {
          const desiredFacing = hostile ? 'right' : h.facing;
          if (comp.isMoving || comp.facing !== desiredFacing) {
            comp.isMoving = false;
            comp.facing = desiredFacing;
            anyChanged = true;
          }
        }
      });

      // 3. Update Stationed NPCs (gentle bounded strolling inside walkableBounds)
      const pausedId = pausedNpcIdRef.current;
      const npcEntries = Object.entries(npcsRef.current);
      if (!hostile) {
        for (const [nid, npc] of npcEntries) {
          if (nid === pausedId) {
            // Stand still and face the hero while speaking
            const faceHero: 'left' | 'right' = h.x < npc.x ? 'left' : 'right';
            if (npc.isMoving || npc.facing !== faceHero) {
              npc.isMoving = false;
              npc.facing = faceHero;
              npc.targetX = npc.x;
              npc.targetY = npc.y;
              anyChanged = true;
            }
            continue;
          }

          const dx = npc.targetX - npc.x;
          const dy = npc.targetY - npc.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.45) {
            const npcSpeed = 7.5 * dt;
            const step = Math.min(dist, npcSpeed);
            const nextPt = clampPointToWalkableBounds(
              npc.x + (dx / dist) * step,
              npc.y + (dy / dist) * step,
              b
            );
            npc.x = nextPt.x;
            npc.y = nextPt.y;
            if (Math.abs(dx) > 0.2) {
              npc.facing = dx < 0 ? 'left' : 'right';
            }
            npc.isMoving = true;
            anyChanged = true;
          } else {
            if (npc.isMoving) {
              npc.isMoving = false;
              npc.nextDecisionAtMs = now + 3500 + Math.random() * 5200;
              anyChanged = true;
            } else if (now >= npc.nextDecisionAtMs) {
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
              npc.nextDecisionAtMs = now + 4500 + Math.random() * 5000;
            }
          }
        }
      }

      const justStopped = hWasMoving && !h.isMoving;
      if (anyChanged && (justStopped || now - lastCommit >= 40)) {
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
