import type { DoomEnemyState } from './doomRenderer';

export interface DoorWalkState {
  openAmount: number;
}

export const ENEMY_RADIUS = 0.28;
export const BARREL_RADIUS = 0.24;

const WALKABLE_DOOR_THRESHOLD = 0.82;
const WALL_EPS = 0.004;

export function isCellWalkableForEnemy(
  grid: number[][],
  doors: Map<string, DoorWalkState>,
  gx: number,
  gy: number
): boolean {
  if (gy < 0 || gy >= grid.length || gx < 0 || gx >= grid[0].length) return false;
  const tile = grid[gy][gx];
  if (tile === 0 || tile === 9) return true;
  if (tile === 5 || tile === 7) {
    const d = doors.get(`${gx},${gy}`);
    return Boolean(d && d.openAmount >= WALKABLE_DOOR_THRESHOLD);
  }
  return false;
}

/**
 * Exact circle-vs-unit-grid-AABB wall clearance check.
 * Using circle collision instead of an AABB box prevents enemies from snagging
 * on 90-degree pillar and doorway corners and keeps their sprite body out of walls.
 */
export function isPositionClearOfWalls(
  grid: number[][],
  doors: Map<string, DoorWalkState>,
  x: number,
  y: number,
  radius = ENEMY_RADIUS
): boolean {
  const minGx = Math.floor(x - radius);
  const maxGx = Math.floor(x + radius);
  const minGy = Math.floor(y - radius);
  const maxGy = Math.floor(y + radius);
  const rSq = radius * radius;

  for (let gy = minGy; gy <= maxGy; gy += 1) {
    for (let gx = minGx; gx <= maxGx; gx += 1) {
      if (isCellWalkableForEnemy(grid, doors, gx, gy)) continue;
      const closestX = Math.max(gx, Math.min(x, gx + 1));
      const closestY = Math.max(gy, Math.min(y, gy + 1));
      const dx = x - closestX;
      const dy = y - closestY;
      if (dx * dx + dy * dy < rSq) {
        return false;
      }
    }
  }
  return true;
}

export function canEnemyOccupy(
  grid: number[][],
  doors: Map<string, DoorWalkState>,
  enemies: DoomEnemyState[],
  selfId: number,
  x: number,
  y: number,
  radius = ENEMY_RADIUS
): boolean {
  if (!isPositionClearOfWalls(grid, doors, x, y, radius)) return false;

  const minBarrelDist = radius + BARREL_RADIUS;
  const minBarrelDistSq = minBarrelDist * minBarrelDist;
  for (const other of enemies) {
    if (!other.alive || other.id === selfId || other.kind !== 'barrel') continue;
    const dx = x - other.x;
    const dy = y - other.y;
    if (dx * dx + dy * dy < minBarrelDistSq) {
      return false;
    }
  }
  return true;
}

/**
 * Depenetrates an enemy out of any overlapping wall/closed-door cell.
 * Guarantees enemies never remain stuck or embedded in walls after spawning
 * or when squeezed near a corner or closing doorway.
 */
export function resolveEnemyWallOverlap(
  grid: number[][],
  doors: Map<string, DoorWalkState>,
  x: number,
  y: number,
  radius = ENEMY_RADIUS
): { x: number; y: number } {
  let rx = x;
  let ry = y;

  // If the center itself is inside a solid cell (e.g. closed door), pull out to nearest walkable cell center
  const centerGx = Math.floor(rx);
  const centerGy = Math.floor(ry);
  if (!isCellWalkableForEnemy(grid, doors, centerGx, centerGy)) {
    const height = grid.length;
    const width = grid[0]?.length ?? 0;
    let bestDistSq = Infinity;
    let bestX = rx;
    let bestY = ry;

    for (let gy = Math.max(0, centerGy - 2); gy <= Math.min(height - 1, centerGy + 2); gy += 1) {
      for (let gx = Math.max(0, centerGx - 2); gx <= Math.min(width - 1, centerGx + 2); gx += 1) {
        if (!isCellWalkableForEnemy(grid, doors, gx, gy)) continue;
        const cx = gx + 0.5;
        const cy = gy + 0.5;
        const d2 = (cx - rx) * (cx - rx) + (cy - ry) * (cy - ry);
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestX = cx;
          bestY = cy;
        }
      }
    }
    rx = bestX;
    ry = bestY;
  }

  // Iteratively push circle away from all overlapping solid neighboring cells
  const targetRadius = radius + WALL_EPS;
  const targetRadiusSq = targetRadius * targetRadius;
  for (let iter = 0; iter < 4; iter += 1) {
    let pushed = false;
    const minGx = Math.floor(rx - targetRadius);
    const maxGx = Math.floor(rx + targetRadius);
    const minGy = Math.floor(ry - targetRadius);
    const maxGy = Math.floor(ry + targetRadius);

    for (let gy = minGy; gy <= maxGy; gy += 1) {
      for (let gx = minGx; gx <= maxGx; gx += 1) {
        if (isCellWalkableForEnemy(grid, doors, gx, gy)) continue;
        const closestX = Math.max(gx, Math.min(rx, gx + 1));
        const closestY = Math.max(gy, Math.min(ry, gy + 1));
        const dx = rx - closestX;
        const dy = ry - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq < targetRadiusSq) {
          pushed = true;
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const push = targetRadius - dist;
            rx += (dx / dist) * push;
            ry += (dy / dist) * push;
          } else {
            // Degenerate overlap: nudge toward current walkable cell center
            const fallbackCx = Math.floor(rx) + 0.5;
            const fallbackCy = Math.floor(ry) + 0.5;
            const fdx = fallbackCx - rx;
            const fdy = fallbackCy - ry;
            const fdist = Math.hypot(fdx, fdy);
            if (fdist > 1e-4) {
              rx += (fdx / fdist) * 0.05;
              ry += (fdy / fdist) * 0.05;
            }
          }
        }
      }
    }
    if (!pushed) break;
  }

  return { x: rx, y: ry };
}

/**
 * Checks whether a wide corridor of given radius is completely clear of walls
 * and barrels between (x0, y0) and (x1, y1).
 */
export function hasClearCorridor(
  grid: number[][],
  doors: Map<string, DoorWalkState>,
  enemies: DoomEnemyState[],
  selfId: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius = ENEMY_RADIUS * 0.96
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.05) return true;

  const steps = Math.max(2, Math.ceil(dist * 6));
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const sx = x0 + dx * t;
    const sy = y0 + dy * t;
    if (!canEnemyOccupy(grid, doors, enemies, selfId, sx, sy, radius)) {
      return false;
    }
  }
  return true;
}

const CARDINAL_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * 4-directional BFS on the compact DOOM grid to find the shortest walkable cell
 * path around pillars, walls, and through open doorways. If the player is behind
 * a closed door, returns the path toward the closest reachable walkable cell so
 * the enemy approaches naturally without slamming into walls.
 */
export function findGridPathToTarget(
  grid: number[][],
  doors: Map<string, DoorWalkState>,
  startGx: number,
  startGy: number,
  targetGx: number,
  targetGy: number
): Array<{ gx: number; gy: number }> {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  if (
    startGx < 0 ||
    startGx >= width ||
    startGy < 0 ||
    startGy >= height ||
    targetGx < 0 ||
    targetGx >= width ||
    targetGy < 0 ||
    targetGy >= height
  ) {
    return [];
  }
  if (startGx === targetGx && startGy === targetGy) {
    return [{ gx: startGx, gy: startGy }];
  }

  const total = width * height;
  const startIdx = startGy * width + startGx;
  const targetIdx = targetGy * width + targetGx;

  const parent = new Int32Array(total).fill(-1);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  visited[startIdx] = 1;
  queue[tail++] = startIdx;

  let reachedTarget = false;
  let bestFallbackIdx = startIdx;
  let bestFallbackDistSq =
    (startGx - targetGx) * (startGx - targetGx) + (startGy - targetGy) * (startGy - targetGy);

  while (head < tail) {
    const cur = queue[head++];
    if (cur === targetIdx) {
      reachedTarget = true;
      break;
    }
    const cx = cur % width;
    const cy = Math.floor(cur / width);

    for (const [ox, oy] of CARDINAL_DIRS) {
      const nx = cx + ox;
      const ny = cy + oy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (visited[nIdx]) continue;
      if (!isCellWalkableForEnemy(grid, doors, nx, ny)) continue;

      visited[nIdx] = 1;
      parent[nIdx] = cur;
      queue[tail++] = nIdx;

      const d2 = (nx - targetGx) * (nx - targetGx) + (ny - targetGy) * (ny - targetGy);
      if (d2 < bestFallbackDistSq) {
        bestFallbackDistSq = d2;
        bestFallbackIdx = nIdx;
      }
    }
  }

  const endIdx = reachedTarget ? targetIdx : bestFallbackIdx;
  if (endIdx === startIdx) {
    return [{ gx: startGx, gy: startGy }];
  }

  const reversed: Array<{ gx: number; gy: number }> = [];
  let trace = endIdx;
  while (trace !== -1) {
    reversed.push({ gx: trace % width, gy: Math.floor(trace / width) });
    if (trace === startIdx) break;
    trace = parent[trace];
  }
  reversed.reverse();
  return reversed;
}

/**
 * Picks the smoothest immediate steering waypoint for an alerted enemy:
 * - Direct player position when a full-radius corridor is completely unobstructed.
 * - Otherwise, the farthest string-pulled tile center along the BFS shortest path
 *   so enemies flow cleanly around pillars, corners, and through doorways.
 */
function pickNavigationWaypoint(
  grid: number[][],
  doors: Map<string, DoorWalkState>,
  enemies: DoomEnemyState[],
  enemy: DoomEnemyState,
  playerX: number,
  playerY: number
): { x: number; y: number } | null {
  if (
    hasClearCorridor(
      grid,
      doors,
      enemies,
      enemy.id,
      enemy.x,
      enemy.y,
      playerX,
      playerY,
      ENEMY_RADIUS * 0.96
    )
  ) {
    return { x: playerX, y: playerY };
  }

  const startGx = Math.floor(enemy.x);
  const startGy = Math.floor(enemy.y);
  const targetGx = Math.floor(playerX);
  const targetGy = Math.floor(playerY);

  const path = findGridPathToTarget(grid, doors, startGx, startGy, targetGx, targetGy);
  if (path.length === 0) return null;

  // If the enemy is already on the closest reachable cell (e.g., player is behind a closed door)
  if (path.length === 1) {
    if (startGx === targetGx && startGy === targetGy) {
      return { x: playerX, y: playerY };
    }
    // Settle neatly toward the center of the closest reachable cell instead of grinding on the door
    const cx = startGx + 0.5;
    const cy = startGy + 0.5;
    if (Math.hypot(cx - enemy.x, cy - enemy.y) < 0.08) return null;
    return { x: cx, y: cy };
  }

  // String-pull: choose the farthest cell center on the BFS path with a wide clear corridor
  const maxLookahead = Math.min(path.length - 1, 6);
  for (let i = maxLookahead; i >= 1; i -= 1) {
    const wpX = path[i].gx + 0.5;
    const wpY = path[i].gy + 0.5;
    if (
      hasClearCorridor(
        grid,
        doors,
        enemies,
        enemy.id,
        enemy.x,
        enemy.y,
        wpX,
        wpY,
        ENEMY_RADIUS * 0.92
      )
    ) {
      return { x: wpX, y: wpY };
    }
  }

  // If currently off-center in start cell so even path[1] clips a door jamb, center inside start cell first
  const nextCell = path[1];
  const nextWpX = nextCell.gx + 0.5;
  const nextWpY = nextCell.gy + 0.5;
  const curCenterX = startGx + 0.5;
  const curCenterY = startGy + 0.5;

  if (Math.hypot(curCenterX - enemy.x, curCenterY - enemy.y) > 0.14) {
    return { x: curCenterX, y: curCenterY };
  }
  return { x: nextWpX, y: nextWpY };
}

export interface StepEnemyMovementParams {
  grid: number[][];
  doors: Map<string, DoorWalkState>;
  enemies: DoomEnemyState[];
  enemy: DoomEnemyState;
  playerX: number;
  playerY: number;
  speed: number;
  dt: number;
  desiredDist: number;
  canSeePlayer: boolean;
}

const SLIDE_PROBE_ANGLES = [
  Math.PI / 6,
  -Math.PI / 6,
  Math.PI / 3,
  -Math.PI / 3,
  Math.PI / 2,
  -Math.PI / 2,
];

/**
 * Advances a single alerted enemy's position for one frame with:
 * 1. Automatic wall depenetration (never stuck inside walls or closing doors)
 * 2. Grid BFS + string-pulled navigation around walls, pillars, and doorways
 * 3. Soft separation from nearby living enemies
 * 4. Radius-aware sliding and tangent corner-assist collision
 */
export function stepEnemyMovement({
  grid,
  doors,
  enemies,
  enemy,
  playerX,
  playerY,
  speed,
  dt,
  desiredDist,
  canSeePlayer,
}: StepEnemyMovementParams): void {
  // Always guarantee wall clearance first (fixes spawns or closed doors)
  const resolved = resolveEnemyWallOverlap(grid, doors, enemy.x, enemy.y, ENEMY_RADIUS);
  enemy.x = resolved.x;
  enemy.y = resolved.y;

  const distToPlayer = Math.hypot(playerX - enemy.x, playerY - enemy.y);
  // Stop advancing only if we already have clear line of sight AND are within desired range
  if (canSeePlayer && distToPlayer <= desiredDist) {
    return;
  }

  const step = Math.min(0.24, speed * dt);
  if (step <= 0) return;

  const waypoint = pickNavigationWaypoint(grid, doors, enemies, enemy, playerX, playerY);
  if (!waypoint) return;

  let dirX = waypoint.x - enemy.x;
  let dirY = waypoint.y - enemy.y;
  const wpDist = Math.hypot(dirX, dirY);
  if (wpDist < 1e-4) return;
  dirX /= wpDist;
  dirY /= wpDist;

  // Soft separation from other living non-barrel enemies so squads spread out naturally
  let sepX = 0;
  let sepY = 0;
  const sepRange = ENEMY_RADIUS * 2.25;
  for (const other of enemies) {
    if (!other.alive || other.id === enemy.id || other.kind === 'barrel') continue;
    const ox = enemy.x - other.x;
    const oy = enemy.y - other.y;
    const od = Math.hypot(ox, oy);
    if (od > 1e-4 && od < sepRange) {
      const weight = ((sepRange - od) / sepRange) * 0.65;
      sepX += (ox / od) * weight;
      sepY += (oy / od) * weight;
    }
  }

  let moveX = dirX + sepX;
  let moveY = dirY + sepY;
  const moveMag = Math.hypot(moveX, moveY);
  if (moveMag > 1e-4) {
    moveX /= moveMag;
    moveY /= moveMag;
  } else {
    moveX = dirX;
    moveY = dirY;
  }

  const moveStep = Math.min(step, wpDist);
  const startX = enemy.x;
  const startY = enemy.y;

  const canStepTo = (nx: number, ny: number): boolean => {
    if (!canEnemyOccupy(grid, doors, enemies, enemy.id, nx, ny, ENEMY_RADIUS)) {
      return false;
    }
    // Keep enemy from walking directly into the player's camera origin
    if (Math.hypot(nx - playerX, ny - playerY) < 0.54 && distToPlayer >= 0.54) {
      return false;
    }
    return true;
  };

  // 1. Try direct combined step
  const candX = startX + moveX * moveStep;
  const candY = startY + moveY * moveStep;
  if (canStepTo(candX, candY)) {
    enemy.x = candX;
    enemy.y = candY;
    return;
  }

  // 2. Try axis-separated sliding
  let slideX = startX;
  let slideY = startY;
  if (canStepTo(startX + moveX * moveStep, startY)) {
    slideX = startX + moveX * moveStep;
  }
  if (canStepTo(slideX, startY + moveY * moveStep)) {
    slideY = startY + moveY * moveStep;
  }

  const slideProgress = Math.hypot(slideX - startX, slideY - startY);
  if (slideProgress >= moveStep * 0.35) {
    enemy.x = slideX;
    enemy.y = slideY;
    return;
  }

  // 3. Corner / barrel tangent assist: probe angled steering directions and pick
  //    the walkable candidate that gets closest to the waypoint
  let bestX = slideX;
  let bestY = slideY;
  let bestWpDistSq = (waypoint.x - slideX) * (waypoint.x - slideX) + (waypoint.y - slideY) * (waypoint.y - slideY);

  for (const angle of SLIDE_PROBE_ANGLES) {
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const rx = moveX * cosA - moveY * sinA;
    const ry = moveX * sinA + moveY * cosA;
    const px = startX + rx * moveStep;
    const py = startY + ry * moveStep;
    if (!canStepTo(px, py)) continue;
    const d2 = (waypoint.x - px) * (waypoint.x - px) + (waypoint.y - py) * (waypoint.y - py);
    if (d2 < bestWpDistSq - 1e-6) {
      bestWpDistSq = d2;
      bestX = px;
      bestY = py;
    }
  }

  enemy.x = bestX;
  enemy.y = bestY;

  // Hard invariant: never end a frame penetrating a wall
  const finalResolved = resolveEnemyWallOverlap(grid, doors, enemy.x, enemy.y, ENEMY_RADIUS);
  enemy.x = finalResolved.x;
  enemy.y = finalResolved.y;
}
