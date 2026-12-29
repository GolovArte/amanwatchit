import type { Sector13BonusId, Sector13TotemId } from '../../../../types';
import { GEM_COLORS, SECTOR13_TOTEMS, type GemColorId, type GateSpec } from './sector13Data';

export const BOARD_SIZE = 8;
/** Radius-4 diamond blast for Bomb power-ups created from 4-in-a-row matches. */
export const BOMB_BLAST_RADIUS = 4;

export type TileSpecial = 'none' | 'bomb' | 'lightning' | 'cross' | 'hourglass';

export interface Tile {
  id: number;
  color: GemColorId;
  special: TileSpecial;
  hasCrystal: boolean;
  /** Visual drop offset in grid cell units (animated smoothly to 0 in canvas). */
  yOffset: number;
  /** Visual spawn scale (0..1). */
  spawnScale: number;
}

export interface CellState {
  row: number;
  col: number;
  playable: boolean;
  /** Stone obstacle HP (0 = none, 1..2 = blocks cell until broken by adjacent matches/bombs). */
  stoneHp: number;
  /** Chain lock around tile (broken when matched or hit by bomb/lightning/totem). */
  locked: boolean;
  /** Frost/ice layer over cell (0..1). */
  iceHp: number;
  tile: Tile | null;
}

export type BoardGrid = CellState[][];

export interface GridCoord {
  row: number;
  col: number;
}

export interface MatchGroup {
  cells: GridCoord[];
  color: GemColorId;
  shape: 'line3' | 'line4' | 'line5' | 'crossLT';
  spawnSpecial: TileSpecial;
}

export interface VfxExplosion {
  row: number;
  col: number;
  radius: number;
  color: string;
}

export interface VfxLightningArc {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  color: string;
}

export interface VfxCrossBeam {
  row: number;
  col: number;
  color: string;
}

export interface VfxClearedCell {
  row: number;
  col: number;
  color: GemColorId;
  hadCrystal: boolean;
}

export interface ResolveStepResult {
  hadMatches: boolean;
  groups: MatchGroup[];
  clearedCells: VfxClearedCell[];
  explosions: VfxExplosion[];
  lightningArcs: VfxLightningArc[];
  crossBeams: VfxCrossBeam[];
  crystalsCollected: number;
  timeAddedSec: number;
  scoreDelta: number;
  matchedColors: GemColorId[];
  triggeredBomb: boolean;
  triggeredLightning: boolean;
  triggeredCross: boolean;
  triggeredHourglass: boolean;
}

export interface TotemActivationResult {
  totemId: Sector13TotemId;
  clearedCells: VfxClearedCell[];
  explosions: VfxExplosion[];
  lightningArcs: VfxLightningArc[];
  crossBeams: VfxCrossBeam[];
  crystalsCollected: number;
  timeAddedSec: number;
  scoreDelta: number;
  frenzyBoost: number;
}

let nextTileId = 1;
export function allocTileId(): number {
  nextTileId += 1;
  return nextTileId;
}

function keyOf(r: number, c: number): string {
  return `${r},${c}`;
}

export function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

export function isAdjacent(a: GridCoord, b: GridCoord): boolean {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;
}

export function canSwapCells(board: BoardGrid, a: GridCoord, b: GridCoord): boolean {
  if (!inBounds(a.row, a.col) || !inBounds(b.row, b.col)) return false;
  if (!isAdjacent(a, b)) return false;
  const ca = board[a.row][a.col];
  const cb = board[b.row][b.col];
  if (!ca.playable || !cb.playable) return false;
  if (ca.stoneHp > 0 || cb.stoneHp > 0) return false;
  if (ca.locked || cb.locked) return false;
  if (!ca.tile || !cb.tile) return false;
  return true;
}

export function cloneBoard(board: BoardGrid): BoardGrid {
  return board.map((row) =>
    row.map((cell) => ({
      ...cell,
      tile: cell.tile ? { ...cell.tile } : null,
    }))
  );
}

function randomColor(colorCount: number, rng: () => number): GemColorId {
  const count = Math.min(GEM_COLORS.length, Math.max(4, colorCount));
  return GEM_COLORS[Math.floor(rng() * count)];
}

export function countCrystalsOnBoard(board: BoardGrid): number {
  let count = 0;
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      if (board[r][c].tile?.hasCrystal) count += 1;
    }
  }
  return count;
}

/**
 * Generates an 8x8 board matching a Gate layout (or open Endless layout),
 * guaranteed to start with zero automatic matches and at least one valid move.
 */
export function createBoard(
  layout: readonly string[],
  colorCount: number,
  crystalTarget: number,
  bonusLevels: Record<Sector13BonusId, number>,
  rng: () => number = Math.random
): BoardGrid {
  const board: BoardGrid = [];
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    const rowStr = layout[r] ?? '........';
    const row: CellState[] = [];
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      const ch = rowStr[c] ?? '.';
      const playable = ch !== 'X';
      const stoneHp = ch === 'S' ? 2 : 0;
      const locked = ch === 'L';
      const iceHp = ch === 'I' ? 1 : 0;
      let tile: Tile | null = null;

      if (playable && stoneHp === 0) {
        // Pick color avoiding immediate 3-in-a-row left/up
        let picked = randomColor(colorCount, rng);
        for (let attempt = 0; attempt < 24; attempt += 1) {
          const left1 = c >= 1 ? row[c - 1]?.tile?.color : null;
          const left2 = c >= 2 ? row[c - 2]?.tile?.color : null;
          const up1 = r >= 1 ? board[r - 1]?.[c]?.tile?.color : null;
          const up2 = r >= 2 ? board[r - 2]?.[c]?.tile?.color : null;
          const badH = left1 && left2 && left1 === picked && left2 === picked;
          const badV = up1 && up2 && up1 === picked && up2 === picked;
          if (!badH && !badV) break;
          picked = randomColor(colorCount, rng);
        }
        tile = {
          id: allocTileId(),
          color: picked,
          special: 'none',
          hasCrystal: false,
          yOffset: 0,
          spawnScale: 1,
        };
      }

      row.push({
        row: r,
        col: c,
        playable,
        stoneHp,
        locked,
        iceHp,
        tile,
      });
    }
    board.push(row);
  }

  // Embed initial crystals (Montezuma 2 style: ~6–9 crystals visible on board initially)
  const initialCrystals = Math.min(crystalTarget, Math.max(6, Math.min(10, Math.ceil(crystalTarget * 0.45))));
  embedCrystals(board, initialCrystals, rng);

  // Apply Level-3 starter upgrades
  const freeCandidates = collectPlayableTileCells(board).filter(
    (cell) => !cell.locked && cell.tile && cell.tile.special === 'none'
  );
  if (bonusLevels.bomb_mastery >= 3 && freeCandidates.length > 0) {
    const idx = Math.floor(rng() * freeCandidates.length);
    freeCandidates[idx].tile!.special = 'bomb';
    freeCandidates.splice(idx, 1);
  }
  if (bonusLevels.hourglass >= 3 && freeCandidates.length > 0) {
    const idx = Math.floor(rng() * freeCandidates.length);
    freeCandidates[idx].tile!.special = 'hourglass';
  }

  if (findValidMoves(board).length === 0) {
    shuffleBoard(board, 0, rng);
  }

  return board;
}

export function createGateBoard(
  gate: GateSpec,
  bonusLevels: Record<Sector13BonusId, number>,
  rng: () => number = Math.random
): BoardGrid {
  return createBoard(gate.layout, gate.colorCount, gate.crystalTarget, bonusLevels, rng);
}

export function createEndlessBoard(
  wave: number,
  bonusLevels: Record<Sector13BonusId, number>,
  rng: () => number = Math.random
): BoardGrid {
  const layouts: readonly (readonly string[])[] = [
    [
      '........',
      '........',
      '..L..L..',
      '........',
      '........',
      '..L..L..',
      '........',
      '........',
    ],
    [
      'X......X',
      '.I....I.',
      '..L..L..',
      '...SS...',
      '...SS...',
      '..L..L..',
      '.I....I.',
      'X......X',
    ],
    [
      'X..II..X',
      '..S..S..',
      '.L....L.',
      '...LL...',
      '...LL...',
      '.L....L.',
      '..S..S..',
      'X..II..X',
    ],
  ];
  const layout = layouts[(wave - 1) % layouts.length];
  const colorCount = wave === 1 ? 5 : 6;
  const crystalTarget = 12 + Math.min(20, (wave - 1) * 3);
  return createBoard(layout, colorCount, crystalTarget, bonusLevels, rng);
}

function collectPlayableTileCells(board: BoardGrid): CellState[] {
  const out: CellState[] = [];
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      const cell = board[r][c];
      if (cell.playable && cell.stoneHp === 0 && cell.tile) {
        out.push(cell);
      }
    }
  }
  return out;
}

export function embedCrystals(
  board: BoardGrid,
  amount: number,
  rng: () => number = Math.random
): number {
  if (amount <= 0) return 0;
  const candidates = collectPlayableTileCells(board).filter(
    (cell) => cell.tile && !cell.tile.hasCrystal
  );
  // Shuffle candidates
  for (let i = candidates.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const toPlace = Math.min(amount, candidates.length);
  for (let i = 0; i < toPlace; i += 1) {
    candidates[i].tile!.hasCrystal = true;
  }
  return toPlace;
}

interface RawRun {
  cells: GridCoord[];
  color: GemColorId;
  dir: 'H' | 'V';
}

/**
 * Finds all match-3+ runs and merges intersecting runs of the same color into
 * Montezuma-style groups:
 * - Straight 5+ -> Lightning (destroys all tiles of that color)
 * - Intersecting L/T (5+ tiles across both axes) -> Cross-Ray (row + column blast)
 * - Straight 4 -> Bomb (radius-4 blast)
 * - Straight 3 -> standard clear
 */
export function findMatches(board: BoardGrid): MatchGroup[] {
  const rawRuns: RawRun[] = [];

  // Horizontal runs
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    let c = 0;
    while (c < BOARD_SIZE) {
      const tile = board[r][c].tile;
      if (!tile || board[r][c].stoneHp > 0 || !board[r][c].playable) {
        c += 1;
        continue;
      }
      const color = tile.color;
      let end = c + 1;
      while (
        end < BOARD_SIZE &&
        board[r][end].playable &&
        board[r][end].stoneHp === 0 &&
        board[r][end].tile?.color === color
      ) {
        end += 1;
      }
      if (end - c >= 3) {
        const cells: GridCoord[] = [];
        for (let x = c; x < end; x += 1) cells.push({ row: r, col: x });
        rawRuns.push({ cells, color, dir: 'H' });
      }
      c = end;
    }
  }

  // Vertical runs
  for (let c = 0; c < BOARD_SIZE; c += 1) {
    let r = 0;
    while (r < BOARD_SIZE) {
      const tile = board[r][c].tile;
      if (!tile || board[r][c].stoneHp > 0 || !board[r][c].playable) {
        r += 1;
        continue;
      }
      const color = tile.color;
      let end = r + 1;
      while (
        end < BOARD_SIZE &&
        board[end][c].playable &&
        board[end][c].stoneHp === 0 &&
        board[end][c].tile?.color === color
      ) {
        end += 1;
      }
      if (end - r >= 3) {
        const cells: GridCoord[] = [];
        for (let y = r; y < end; y += 1) cells.push({ row: y, col: c });
        rawRuns.push({ cells, color, dir: 'V' });
      }
      r = end;
    }
  }

  if (rawRuns.length === 0) return [];

  // Connected components among same-color intersecting runs
  const visited = new Array<boolean>(rawRuns.length).fill(false);
  const runKeySets = rawRuns.map((run) => new Set(run.cells.map((p) => keyOf(p.row, p.col))));
  const groups: MatchGroup[] = [];

  for (let i = 0; i < rawRuns.length; i += 1) {
    if (visited[i]) continue;
    visited[i] = true;
    const queue = [i];
    const componentIndices: number[] = [i];

    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (let j = 0; j < rawRuns.length; j += 1) {
        if (visited[j] || rawRuns[j].color !== rawRuns[cur].color) continue;
        let overlaps = false;
        for (const k of runKeySets[cur]) {
          if (runKeySets[j].has(k)) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) {
          visited[j] = true;
          queue.push(j);
          componentIndices.push(j);
        }
      }
    }

    const cellMap = new Map<string, GridCoord>();
    let maxStraight = 0;
    let hasH = false;
    let hasV = false;
    for (const idx of componentIndices) {
      const run = rawRuns[idx];
      if (run.dir === 'H') hasH = true;
      if (run.dir === 'V') hasV = true;
      if (run.cells.length > maxStraight) maxStraight = run.cells.length;
      for (const cell of run.cells) {
        cellMap.set(keyOf(cell.row, cell.col), cell);
      }
    }

    const cells = Array.from(cellMap.values());
    let shape: MatchGroup['shape'] = 'line3';
    let spawnSpecial: TileSpecial = 'none';

    if (maxStraight >= 5) {
      shape = 'line5';
      spawnSpecial = 'lightning';
    } else if (hasH && hasV && cells.length >= 5) {
      shape = 'crossLT';
      spawnSpecial = 'cross';
    } else if (maxStraight === 4) {
      shape = 'line4';
      spawnSpecial = 'bomb';
    }

    groups.push({
      cells,
      color: rawRuns[i].color,
      shape,
      spawnSpecial,
    });
  }

  return groups;
}

/**
 * Resolves one full wave of matches on the board (mutates `board` in place):
 * - Spawns Bomb (4), Lightning (5), or Cross-Ray (L/T) on the matched anchor
 * - Detonates any Bomb (radius-4), Lightning (full color clear), Cross-Ray (row+col),
 *   or Hourglass (+time) caught inside matched groups or chain-detonated!
 */
export function resolveMatchesOnBoard(
  board: BoardGrid,
  preferredAnchors: GridCoord[],
  bonusLevels: Record<Sector13BonusId, number>,
  frenzyMultiplier: number
): ResolveStepResult {
  const groups = findMatches(board);
  if (groups.length === 0) {
    return {
      hadMatches: false,
      groups: [],
      clearedCells: [],
      explosions: [],
      lightningArcs: [],
      crossBeams: [],
      crystalsCollected: 0,
      timeAddedSec: 0,
      scoreDelta: 0,
      matchedColors: [],
      triggeredBomb: false,
      triggeredLightning: false,
      triggeredCross: false,
      triggeredHourglass: false,
    };
  }

  const matchedColors: GemColorId[] = [];
  const cellsToClear = new Map<string, GridCoord>();
  const spawnedSpecials = new Map<string, { color: GemColorId; special: TileSpecial }>();

  for (const group of groups) {
    if (!matchedColors.includes(group.color)) {
      matchedColors.push(group.color);
    }
    for (const coord of group.cells) {
      cellsToClear.set(keyOf(coord.row, coord.col), coord);
    }

    if (group.spawnSpecial !== 'none') {
      // Prefer the tile swapped by the player if inside this group; otherwise middle cell
      const preferred = preferredAnchors.find((anchor) =>
        group.cells.some((c) => c.row === anchor.row && c.col === anchor.col)
      );
      const anchor = preferred ?? group.cells[Math.floor(group.cells.length / 2)];
      const anchorCell = board[anchor.row][anchor.col];
      // Do not overwrite an existing special that's about to detonate on the exact same spot
      if (!anchorCell.tile || anchorCell.tile.special === 'none') {
        spawnedSpecials.set(keyOf(anchor.row, anchor.col), {
          color: group.color,
          special: group.spawnSpecial,
        });
      }
    }
  }

  const explosions: VfxExplosion[] = [];
  const lightningArcs: VfxLightningArc[] = [];
  const crossBeams: VfxCrossBeam[] = [];
  const activatedSpecialKeys = new Set<string>();
  let triggeredBomb = false;
  let triggeredLightning = false;
  let triggeredCross = false;
  let triggeredHourglass = false;
  let timeAddedSec = 0;
  let bonusScoreExtra = 0;

  const hourglassSeconds = bonusLevels.hourglass >= 3 ? 12 : bonusLevels.hourglass === 2 ? 8 : 5;
  const bombScoreMult =
    bonusLevels.bomb_mastery >= 3 ? 1.75 : bonusLevels.bomb_mastery === 2 ? 1.35 : 1.0;
  const lightningScoreMult = bonusLevels.lightning_mastery >= 3 ? 1.5 : 1.0;

  // Iteratively expand chain-detonations (bomb -> lightning -> cross -> bomb, etc.)
  const queue: GridCoord[] = Array.from(cellsToClear.values());
  const queuedKeys = new Set<string>(cellsToClear.keys());

  const enqueueCell = (r: number, c: number) => {
    if (!inBounds(r, c)) return;
    const cell = board[r][c];
    if (!cell.playable) return;
    const k = keyOf(r, c);
    if (!queuedKeys.has(k)) {
      queuedKeys.add(k);
      cellsToClear.set(k, { row: r, col: c });
      queue.push({ row: r, col: c });
    }
  };

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const cell = board[cur.row][cur.col];
    const tile = cell.tile;
    if (!tile || tile.special === 'none') continue;

    const k = keyOf(cur.row, cur.col);
    if (activatedSpecialKeys.has(k)) continue;
    activatedSpecialKeys.add(k);

    if (tile.special === 'bomb') {
      triggeredBomb = true;
      explosions.push({
        row: cur.row,
        col: cur.col,
        radius: BOMB_BLAST_RADIUS,
        color: '#F59E0B',
      });
      bonusScoreExtra += Math.round(420 * bombScoreMult);
      // Radius-4 blast around bomb center (Manhattan distance <= 4 reaches 4 full cells out)
      for (let dr = -BOMB_BLAST_RADIUS; dr <= BOMB_BLAST_RADIUS; dr += 1) {
        for (let dc = -BOMB_BLAST_RADIUS; dc <= BOMB_BLAST_RADIUS; dc += 1) {
          if (Math.abs(dr) + Math.abs(dc) <= BOMB_BLAST_RADIUS) {
            enqueueCell(cur.row + dr, cur.col + dc);
          }
        }
      }
    } else if (tile.special === 'lightning') {
      triggeredLightning = true;
      const targetColor = tile.color;
      bonusScoreExtra += Math.round(520 * lightningScoreMult);
      for (let r = 0; r < BOARD_SIZE; r += 1) {
        for (let c = 0; c < BOARD_SIZE; c += 1) {
          const other = board[r][c];
          if (other.playable && other.stoneHp === 0 && other.tile?.color === targetColor) {
            if (r !== cur.row || c !== cur.col) {
              lightningArcs.push({
                fromRow: cur.row,
                fromCol: cur.col,
                toRow: r,
                toCol: c,
                color: '#FDE047',
              });
            }
            enqueueCell(r, c);
            // Upgraded lightning cracks adjacent locks/stones
            if (bonusLevels.lightning_mastery >= 2) {
              const dirs = [
                [-1, 0],
                [1, 0],
                [0, -1],
                [0, 1],
              ];
              for (const [dr, dc] of dirs) {
                const nr = r + dr;
                const nc = c + dc;
                if (!inBounds(nr, nc)) continue;
                const adj = board[nr][nc];
                if (adj.locked) adj.locked = false;
                if (bonusLevels.lightning_mastery >= 3 && adj.stoneHp > 0) {
                  adj.stoneHp = Math.max(0, adj.stoneHp - 1);
                }
              }
            }
          }
        }
      }
    } else if (tile.special === 'cross') {
      triggeredCross = true;
      crossBeams.push({ row: cur.row, col: cur.col, color: '#FB7185' });
      bonusScoreExtra += 450;
      for (let i = 0; i < BOARD_SIZE; i += 1) {
        enqueueCell(cur.row, i);
        enqueueCell(i, cur.col);
      }
    } else if (tile.special === 'hourglass') {
      triggeredHourglass = true;
      timeAddedSec += hourglassSeconds;
      bonusScoreExtra += 200;
    }
  }

  // Damage stone blocks adjacent to standard matched cells
  const damagedStones = new Set<string>();
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const coord of cellsToClear.values()) {
    for (const [dr, dc] of dirs) {
      const nr = coord.row + dr;
      const nc = coord.col + dc;
      if (!inBounds(nr, nc)) continue;
      const adj = board[nr][nc];
      const sk = keyOf(nr, nc);
      if (adj.stoneHp > 0 && !damagedStones.has(sk)) {
        damagedStones.add(sk);
        adj.stoneHp = Math.max(0, adj.stoneHp - 1);
      }
    }
  }

  // Clear all affected cells
  const clearedCells: VfxClearedCell[] = [];
  let crystalsCollected = 0;

  for (const [k, coord] of cellsToClear.entries()) {
    const cell = board[coord.row][coord.col];
    if (!cell.playable) continue;

    // Direct bomb/cross hit on a stone damages it heavily
    if (cell.stoneHp > 0) {
      cell.stoneHp = Math.max(0, cell.stoneHp - 2);
      continue;
    }

    if (cell.iceHp > 0) {
      cell.iceHp = Math.max(0, cell.iceHp - 1);
    }

    let lockedCrystalCollected = false;
    if (cell.locked) {
      cell.locked = false;
      const blastClearsTile = triggeredBomb || triggeredLightning || triggeredCross;
      // Breaking a chain also collects its embedded crystal immediately for snappy feel
      if (cell.tile?.hasCrystal) {
        cell.tile.hasCrystal = false;
        crystalsCollected += 1;
        lockedCrystalCollected = true;
        if (!blastClearsTile) {
          clearedCells.push({
            row: coord.row,
            col: coord.col,
            color: cell.tile.color,
            hadCrystal: true,
          });
        }
      }
      // If blasted by a bomb/lightning/cross, also clear the tile underneath
      if (!blastClearsTile) {
        continue;
      }
    }

    const existingTile = cell.tile;
    if (existingTile) {
      const hadCrystal = lockedCrystalCollected || existingTile.hasCrystal;
      if (!lockedCrystalCollected && existingTile.hasCrystal) {
        crystalsCollected += 1;
      }
      clearedCells.push({
        row: coord.row,
        col: coord.col,
        color: existingTile.color,
        hadCrystal,
      });

      const spawn = spawnedSpecials.get(k);
      if (spawn) {
        cell.tile = {
          id: allocTileId(),
          color: spawn.color,
          special: spawn.special,
          hasCrystal: false,
          yOffset: 0,
          spawnScale: 0.25,
        };
      } else {
        cell.tile = null;
      }
    }
  }

  const baseScore = clearedCells.length * 65 + crystalsCollected * 220 + bonusScoreExtra;
  const scoreDelta = Math.round(baseScore * Math.max(1, frenzyMultiplier));

  return {
    hadMatches: true,
    groups,
    clearedCells,
    explosions,
    lightningArcs,
    crossBeams,
    crystalsCollected,
    timeAddedSec,
    scoreDelta,
    matchedColors,
    triggeredBomb,
    triggeredLightning,
    triggeredCross,
    triggeredHourglass,
  };
}

/**
 * Triggers one of the 8 Demon Spirit Totems (awakened when matching its bound color twice in a row).
 */
export function activateTotemOnBoard(
  board: BoardGrid,
  totemId: Sector13TotemId,
  totemLevel: number,
  frenzyMultiplier: number,
  rng: () => number = Math.random
): TotemActivationResult {
  const level = Math.min(3, Math.max(1, totemLevel));
  const spec = SECTOR13_TOTEMS[totemId];
  const clearedCells: VfxClearedCell[] = [];
  const explosions: VfxExplosion[] = [];
  const lightningArcs: VfxLightningArc[] = [];
  const crossBeams: VfxCrossBeam[] = [];
  let crystalsCollected = 0;
  let timeAddedSec = 0;
  let frenzyBoost = 0;
  let extraScore = 280;

  const clearCellDirect = (cell: CellState) => {
    if (!cell.playable) return;
    if (cell.stoneHp > 0) {
      cell.stoneHp = 0;
      extraScore += 120;
      return;
    }
    if (cell.locked) cell.locked = false;
    if (cell.iceHp > 0) cell.iceHp = 0;
    if (cell.tile) {
      const hadCrystal = cell.tile.hasCrystal;
      if (hadCrystal) crystalsCollected += 1;
      clearedCells.push({
        row: cell.row,
        col: cell.col,
        color: cell.tile.color,
        hadCrystal,
      });
      cell.tile = null;
    }
  };

  if (totemId === 'po_kong') {
    // Smash stones, locks, and crystal tiles
    const maxHits = level === 3 ? 9 : level === 2 ? 6 : 4;
    const targets: CellState[] = [];
    for (let r = 0; r < BOARD_SIZE; r += 1) {
      for (let c = 0; c < BOARD_SIZE; c += 1) {
        const cell = board[r][c];
        if (!cell.playable) continue;
        if (cell.stoneHp > 0 || cell.locked || cell.iceHp > 0 || cell.tile?.hasCrystal) {
          targets.push(cell);
        }
      }
    }
    const fallback = collectPlayableTileCells(board);
    while (targets.length < maxHits && fallback.length > 0) {
      const pick = fallback.splice(Math.floor(rng() * fallback.length), 1)[0];
      if (!targets.includes(pick)) targets.push(pick);
    }
    for (let i = 0; i < Math.min(maxHits, targets.length); i += 1) {
      const t = targets[i];
      explosions.push({ row: t.row, col: t.col, radius: 1.2, color: spec.accentHex });
      clearCellDirect(t);
    }
  } else if (totemId === 'xiao_fung') {
    // Recolor a cluster of tiles to dominant color for easy cascades
    const count = level === 3 ? 9 : level === 2 ? 7 : 5;
    const all = collectPlayableTileCells(board);
    const freq = new Map<GemColorId, number>();
    for (const c of all) {
      const col = c.tile!.color;
      freq.set(col, (freq.get(col) ?? 0) + 1);
    }
    let dominant: GemColorId = 'cyan';
    let bestCount = -1;
    for (const [col, n] of freq.entries()) {
      if (n > bestCount) {
        bestCount = n;
        dominant = col;
      }
    }
    const others = all.filter((c) => c.tile!.color !== dominant && !c.locked);
    for (let i = 0; i < Math.min(count, others.length); i += 1) {
      const idx = Math.floor(rng() * others.length);
      const cell = others.splice(idx, 1)[0];
      cell.tile!.color = dominant;
      cell.tile!.spawnScale = 0.4;
      lightningArcs.push({
        fromRow: 3.5,
        fromCol: 3.5,
        toRow: cell.row,
        toCol: cell.col,
        color: spec.accentHex,
      });
      if (level >= 3 && i === 0 && cell.tile!.special === 'none') {
        cell.tile!.special = 'bomb';
      }
    }
    if (level >= 2) {
      embedCrystals(board, 1, rng);
    }
    extraScore += 320;
  } else if (totemId === 'tchang_zu') {
    // Precision thunderbolts prioritizing crystal tiles
    const strikes = level === 3 ? 8 : level === 2 ? 6 : 4;
    const all = collectPlayableTileCells(board);
    const prioritized = [
      ...all.filter((c) => c.tile?.hasCrystal),
      ...all.filter((c) => !c.tile?.hasCrystal),
    ];
    for (let i = 0; i < Math.min(strikes, prioritized.length); i += 1) {
      const target = prioritized[i];
      lightningArcs.push({
        fromRow: 0,
        fromCol: target.col,
        toRow: target.row,
        toCol: target.col,
        color: '#FDE047',
      });
      clearCellDirect(target);
    }
  } else if (totemId === 'tso_lan') {
    // Add bonus seconds & boost frenzy
    timeAddedSec = level === 3 ? 15 : level === 2 ? 11 : 8;
    frenzyBoost = level === 3 ? 0.5 : level === 2 ? 0.3 : 0.18;
    explosions.push({ row: 3.5, col: 3.5, radius: 3.2, color: spec.accentHex });
    extraScore += 360;
  } else if (totemId === 'dai_gui') {
    // Drop 2–3 bombs onto the board (and detonate 1 immediately at lvl 2+)
    const bombsToPlace = level === 3 ? 3 : 2;
    const pool = collectPlayableTileCells(board).filter(
      (c) => !c.locked && c.tile && c.tile.special === 'none'
    );
    const placed: CellState[] = [];
    for (let i = 0; i < Math.min(bombsToPlace, pool.length); i += 1) {
      const idx = Math.floor(rng() * pool.length);
      const cell = pool.splice(idx, 1)[0];
      cell.tile!.special = 'bomb';
      cell.tile!.spawnScale = 0.3;
      placed.push(cell);
    }
    if (level >= 2 && placed.length > 0) {
      const center = placed[0];
      explosions.push({
        row: center.row,
        col: center.col,
        radius: BOMB_BLAST_RADIUS,
        color: '#84CC16',
      });
      for (let dr = -BOMB_BLAST_RADIUS; dr <= BOMB_BLAST_RADIUS; dr += 1) {
        for (let dc = -BOMB_BLAST_RADIUS; dc <= BOMB_BLAST_RADIUS; dc += 1) {
          if (Math.abs(dr) + Math.abs(dc) <= BOMB_BLAST_RADIUS) {
            const nr = center.row + dr;
            const nc = center.col + dc;
            if (inBounds(nr, nc)) clearCellDirect(board[nr][nc]);
          }
        }
      }
    }
  } else if (totemId === 'hsi_wu') {
    // Instantly harvest 2–4 crystals straight from the board
    const harvestCount = level === 3 ? 4 : level === 2 ? 3 : 2;
    const crystalCells = collectPlayableTileCells(board).filter((c) => c.tile?.hasCrystal);
    for (let i = 0; i < Math.min(harvestCount, crystalCells.length); i += 1) {
      const target = crystalCells[i];
      lightningArcs.push({
        fromRow: 0,
        fromCol: 3.5,
        toRow: target.row,
        toCol: target.col,
        color: spec.accentHex,
      });
      if (level >= 3) {
        clearCellDirect(target);
      } else if (target.tile) {
        target.tile.hasCrystal = false;
        crystalsCollected += 1;
        clearedCells.push({
          row: target.row,
          col: target.col,
          color: target.tile.color,
          hadCrystal: true,
        });
      }
    }
  } else if (totemId === 'bai_tza') {
    // Tidal wave clears the most crystal-rich rows (and a column at lvl 3)
    const rowScores = Array.from({ length: BOARD_SIZE }, (_, r) => {
      let weight = 0;
      for (let c = 0; c < BOARD_SIZE; c += 1) {
        const cell = board[r][c];
        if (cell.tile?.hasCrystal) weight += 5;
        else if (cell.tile) weight += 1;
      }
      return { r, weight };
    }).sort((a, b) => b.weight - a.weight);

    const rowsToClear = level >= 2 ? 2 : 1;
    for (let i = 0; i < rowsToClear; i += 1) {
      const rr = rowScores[i].r;
      crossBeams.push({ row: rr, col: 3, color: spec.accentHex });
      for (let c = 0; c < BOARD_SIZE; c += 1) {
        clearCellDirect(board[rr][c]);
      }
    }
    if (level >= 3) {
      const col = Math.floor(rng() * BOARD_SIZE);
      for (let r = 0; r < BOARD_SIZE; r += 1) {
        clearCellDirect(board[r][col]);
      }
    }
  } else if (totemId === 'shendu') {
    // Dragon Flame Cross + frenzy surge (+ extra lightning at lvl 2, double cross at lvl 3)
    frenzyBoost = level === 3 ? 1.0 : 0.45;
    const centerR = 3;
    const centerC = 3;
    crossBeams.push({ row: centerR, col: centerC, color: '#EF4444' });
    for (let i = 0; i < BOARD_SIZE; i += 1) {
      clearCellDirect(board[centerR][i]);
      clearCellDirect(board[i][centerC]);
    }
    if (level >= 3) {
      crossBeams.push({ row: 4, col: 4, color: '#F97316' });
      for (let i = 0; i < BOARD_SIZE; i += 1) {
        clearCellDirect(board[4][i]);
        clearCellDirect(board[i][4]);
      }
    } else if (level >= 2) {
      const targetColor = GEM_COLORS[Math.floor(rng() * GEM_COLORS.length)];
      for (let r = 0; r < BOARD_SIZE; r += 1) {
        for (let c = 0; c < BOARD_SIZE; c += 1) {
          if (board[r][c].tile?.color === targetColor) {
            lightningArcs.push({
              fromRow: centerR,
              fromCol: centerC,
              toRow: r,
              toCol: c,
              color: '#FDE047',
            });
            clearCellDirect(board[r][c]);
          }
        }
      }
    }
  }

  const scoreDelta = Math.round(
    (clearedCells.length * 75 + crystalsCollected * 240 + extraScore) * Math.max(1, frenzyMultiplier)
  );

  return {
    totemId,
    clearedCells,
    explosions,
    lightningArcs,
    crossBeams,
    crystalsCollected,
    timeAddedSec,
    scoreDelta,
    frenzyBoost,
  };
}

/**
 * Drops tiles downward under gravity into empty playable cells and spawns fresh tiles
 * from the top, keeping a steady supply of crystals and occasional Hourglass / Bomb drops.
 */
export function applyGravityAndRefill(
  board: BoardGrid,
  colorCount: number,
  remainingCrystalsNeeded: number,
  bonusLevels: Record<Sector13BonusId, number>,
  rng: () => number = Math.random
): void {
  // 1. Gravity per column (stopping at stone obstacles or void cutouts)
  for (let c = 0; c < BOARD_SIZE; c += 1) {
    let writeRow = BOARD_SIZE - 1;
    for (let r = BOARD_SIZE - 1; r >= 0; r -= 1) {
      const cell = board[r][c];
      if (!cell.playable || cell.stoneHp > 0) {
        writeRow = r - 1;
        continue;
      }
      if (cell.tile) {
        if (writeRow !== r) {
          const dist = writeRow - r;
          const movedTile = cell.tile;
          movedTile.yOffset = -(dist + Math.abs(movedTile.yOffset));
          board[writeRow][c].tile = movedTile;
          cell.tile = null;
        }
        writeRow -= 1;
      }
    }
  }

  // 2. Determine crystal deficit so the player always has plenty of crystals to chase
  const currentCrystals = countCrystalsOnBoard(board);
  const desiredOnBoard = Math.min(remainingCrystalsNeeded, 8);
  let crystalsToInject = Math.max(0, desiredOnBoard - currentCrystals);

  const hourglassChance = bonusLevels.hourglass >= 2 ? 0.045 : 0.028;
  const spontaneousBombChance = bonusLevels.bomb_mastery >= 2 ? 0.022 : 0;

  // 3. Refill every empty playable non-stone cell
  for (let c = 0; c < BOARD_SIZE; c += 1) {
    let spawnOffset = 1;
    for (let r = BOARD_SIZE - 1; r >= 0; r -= 1) {
      const cell = board[r][c];
      if (!cell.playable || cell.stoneHp > 0 || cell.tile) continue;

      let special: TileSpecial = 'none';
      const roll = rng();
      if (roll < hourglassChance) {
        special = 'hourglass';
      } else if (roll < hourglassChance + spontaneousBombChance) {
        special = 'bomb';
      }

      const giveCrystal = crystalsToInject > 0 && rng() < 0.35;
      if (giveCrystal) crystalsToInject -= 1;

      cell.tile = {
        id: allocTileId(),
        color: randomColor(colorCount, rng),
        special,
        hasCrystal: giveCrystal,
        yOffset: -(spawnOffset + 0.6),
        spawnScale: 0.9,
      };
      spawnOffset += 1;
    }
  }

  // Guarantee crystal injection if RNG didn't place enough
  if (crystalsToInject > 0) {
    embedCrystals(board, crystalsToInject, rng);
  }
}

/**
 * Returns all valid adjacent swaps that produce at least one match-3+.
 */
export function findValidMoves(board: BoardGrid): Array<{ from: GridCoord; to: GridCoord }> {
  const moves: Array<{ from: GridCoord; to: GridCoord }> = [];
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      const from = { row: r, col: c };
      const neighbors: GridCoord[] = [
        { row: r, col: c + 1 },
        { row: r + 1, col: c },
      ];
      for (const to of neighbors) {
        if (!canSwapCells(board, from, to)) continue;
        // Temporarily swap tiles
        const tA = board[from.row][from.col].tile;
        const tB = board[to.row][to.col].tile;
        if (!tA || !tB || tA.color === tB.color) continue;
        board[from.row][from.col].tile = tB;
        board[to.row][to.col].tile = tA;
        const hasMatch = findMatches(board).length > 0;
        board[from.row][from.col].tile = tA;
        board[to.row][to.col].tile = tB;
        if (hasMatch) {
          moves.push({ from, to });
        }
      }
    }
  }
  return moves;
}

/**
 * Shuffles unlocked playable tiles in place, avoiding immediate auto-matches
 * and guaranteeing at least one valid move. Optionally injects bonus crystals/bomb.
 */
export function shuffleBoard(
  board: BoardGrid,
  bonusCrystals = 0,
  rng: () => number = Math.random,
  grantBonusBomb = false
): void {
  const movable = collectPlayableTileCells(board).filter((cell) => !cell.locked && cell.tile);
  if (movable.length < 3) return;

  for (let attempt = 0; attempt < 25; attempt += 1) {
    const tiles = movable.map((c) => c.tile!);
    for (let i = tiles.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    for (let i = 0; i < movable.length; i += 1) {
      tiles[i].yOffset = -0.35;
      tiles[i].spawnScale = 0.6;
      movable[i].tile = tiles[i];
    }
    if (findMatches(board).length === 0 && findValidMoves(board).length > 0) {
      break;
    }
  }

  // Fallback guarantee if still no valid move: force a legal swap-3 pattern among first 4 unlocked cells
  if (findValidMoves(board).length === 0 && movable.length >= 4) {
    const color = movable[0].tile!.color;
    for (let r = 0; r < BOARD_SIZE; r += 1) {
      for (let c = 0; c <= BOARD_SIZE - 3; c += 1) {
        const a = board[r][c];
        const b = board[r][c + 1];
        const d = board[r][c + 2];
        const down = r + 1 < BOARD_SIZE ? board[r + 1][c + 2] : null;
        if (
          a.tile &&
          b.tile &&
          d.tile &&
          down?.tile &&
          !a.locked &&
          !b.locked &&
          !d.locked &&
          !down.locked
        ) {
          a.tile.color = color;
          b.tile.color = color;
          down.tile.color = color;
          if (d.tile.color === color) {
            d.tile.color = GEM_COLORS.find((g) => g !== color) ?? 'gold';
          }
          break;
        }
      }
      if (findValidMoves(board).length > 0) break;
    }
  }

  if (bonusCrystals > 0) {
    embedCrystals(board, bonusCrystals, rng);
  }
  if (grantBonusBomb) {
    const plain = movable.filter((c) => c.tile && c.tile.special === 'none');
    if (plain.length > 0) {
      plain[Math.floor(rng() * plain.length)].tile!.special = 'bomb';
    }
  }
}
