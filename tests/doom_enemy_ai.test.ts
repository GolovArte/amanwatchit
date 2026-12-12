import { describe, expect, it } from 'vitest';
import { DOOM_LEVELS } from '../src/features/minigames/games/doom/doomAssets';
import type { DoomEnemyState } from '../src/features/minigames/games/doom/doomRenderer';
import {
  ENEMY_RADIUS,
  isPositionClearOfWalls,
  resolveEnemyWallOverlap,
  stepEnemyMovement,
  type DoorWalkState,
} from '../src/features/minigames/games/doom/doomEnemyAi';

function makeEnemy(id: number, x: number, y: number, kind: DoomEnemyState['kind'] = 'imp'): DoomEnemyState {
  return {
    id,
    kind,
    x,
    y,
    hp: 65,
    maxHp: 65,
    alive: true,
    hurtTimer: 0,
    attackTimer: 0,
    cooldown: 1,
    deathTimer: 0,
    alert: true,
    animSeed: 0,
  };
}

function makeClosedDoors(grid: number[][], openAll = false): Map<string, DoorWalkState> {
  const doors = new Map<string, DoorWalkState>();
  for (let y = 0; y < grid.length; y += 1) {
    for (let x = 0; x < grid[y].length; x += 1) {
      if (grid[y][x] === 5 || grid[y][x] === 7) {
        doors.set(`${x},${y}`, { openAmount: openAll ? 1 : 0 });
      }
    }
  }
  return doors;
}

describe('DOOM enemy AI & wall collision', () => {
  it('guarantees full ENEMY_RADIUS wall clearance for every non-barrel spawn across all DOOM levels', () => {
    for (const level of DOOM_LEVELS) {
      const doors = makeClosedDoors(level.grid, false);
      for (const sp of level.enemies) {
        if (sp.kind === 'barrel') continue;
        const resolved = resolveEnemyWallOverlap(level.grid, doors, sp.x, sp.y, ENEMY_RADIUS);
        expect(
          isPositionClearOfWalls(level.grid, doors, resolved.x, resolved.y, ENEMY_RADIUS)
        ).toBe(true);
      }
    }
  });

  it('navigates around a central pillar without sticking to walls and maintains wall clearance on every tick', () => {
    // 7x7 room with a 1-tile pillar right in the center (3, 3)
    const grid = [
      [1, 1, 1, 1, 1, 1, 1],
      [1, 0, 0, 0, 0, 0, 1],
      [1, 0, 0, 0, 0, 0, 1],
      [1, 0, 0, 2, 0, 0, 1],
      [1, 0, 0, 0, 0, 0, 1],
      [1, 0, 0, 0, 0, 0, 1],
      [1, 1, 1, 1, 1, 1, 1],
    ];
    const doors = new Map<string, DoorWalkState>();
    const enemy = makeEnemy(1, 3.5, 1.5, 'pinky');
    const enemies = [enemy];
    const playerX = 3.5;
    const playerY = 5.5;

    for (let i = 0; i < 360; i += 1) {
      stepEnemyMovement({
        grid,
        doors,
        enemies,
        enemy,
        playerX,
        playerY,
        speed: 2.25,
        dt: 1 / 60,
        desiredDist: 0.72,
        canSeePlayer: false,
      });
      expect(isPositionClearOfWalls(grid, doors, enemy.x, enemy.y, ENEMY_RADIUS)).toBe(true);
    }

    // Should have rounded the pillar and reached close combat range
    expect(Math.hypot(enemy.x - playerX, enemy.y - playerY)).toBeLessThan(1.0);
  });

  it('passes cleanly through a 1-tile open doorway even when starting off-center against the wall', () => {
    const grid = [
      [1, 1, 1, 1, 1, 1, 1],
      [1, 0, 0, 1, 0, 0, 1],
      [1, 0, 0, 5, 0, 0, 1],
      [1, 0, 0, 1, 0, 0, 1],
      [1, 1, 1, 1, 1, 1, 1],
    ];
    const doors = makeClosedDoors(grid, true);
    // Start enemy tucked near the upper wall of the left room
    const enemy = makeEnemy(1, 2.68, 1.32, 'imp');
    const enemies = [enemy];
    const playerX = 5.5;
    const playerY = 1.5;

    for (let i = 0; i < 360; i += 1) {
      stepEnemyMovement({
        grid,
        doors,
        enemies,
        enemy,
        playerX,
        playerY,
        speed: 1.45,
        dt: 1 / 60,
        desiredDist: 2.3,
        canSeePlayer: false,
      });
      expect(isPositionClearOfWalls(grid, doors, enemy.x, enemy.y, ENEMY_RADIUS)).toBe(true);
    }

    // Must have crossed through doorway column 3 into the right room
    expect(enemy.x).toBeGreaterThan(4.0);
  });

  it('keeps moving around a dividing wall when player is close (< desiredDist) on the other side', () => {
    const grid = [
      [1, 1, 1, 1, 1, 1],
      [1, 0, 0, 0, 0, 1],
      [1, 0, 2, 2, 0, 1],
      [1, 0, 0, 0, 0, 1],
      [1, 1, 1, 1, 1, 1],
    ];
    const doors = new Map<string, DoorWalkState>();
    // Distance is 2.0 < desiredDist (2.3), separated by wall at row 2
    const enemy = makeEnemy(1, 2.5, 1.5, 'zombieman');
    const enemies = [enemy];
    const playerX = 2.5;
    const playerY = 3.5;

    for (let i = 0; i < 360; i += 1) {
      stepEnemyMovement({
        grid,
        doors,
        enemies,
        enemy,
        playerX,
        playerY,
        speed: 1.4,
        dt: 1 / 60,
        desiredDist: 2.3,
        canSeePlayer: false,
      });
      expect(isPositionClearOfWalls(grid, doors, enemy.x, enemy.y, ENEMY_RADIUS)).toBe(true);
    }

    // Should have walked around the dividing wall to row 3
    expect(enemy.y).toBeGreaterThan(2.8);
  });

  it('depenetrates an enemy trapped inside a wall edge or closed door cell back into walkable space', () => {
    const grid = [
      [1, 1, 1, 1, 1],
      [1, 0, 5, 0, 1],
      [1, 1, 1, 1, 1],
    ];
    const doors = makeClosedDoors(grid, false); // door at (2, 1) is closed!
    const trapped = resolveEnemyWallOverlap(grid, doors, 2.5, 1.5, ENEMY_RADIUS);

    expect(isPositionClearOfWalls(grid, doors, trapped.x, trapped.y, ENEMY_RADIUS)).toBe(true);
    expect(Math.floor(trapped.x) === 1 || Math.floor(trapped.x) === 3).toBe(true);
  });
});
