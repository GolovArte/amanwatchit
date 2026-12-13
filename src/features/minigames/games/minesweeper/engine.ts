import { generateSolvableMineLayout, solveBoardLogically } from './solver';

export type MinesweeperDifficultyId = 'beginner' | 'intermediate' | 'expert';

export interface MinesweeperDifficultyConfig {
  id: MinesweeperDifficultyId;
  label: string;
  shortLabel: string;
  rows: number;
  cols: number;
  mines: number;
  scoreMultiplier: number;
  victoryBonus: number;
  speedBonusMax: number;
  speedParSeconds: number;
  cellSizePx: number;
}

export const MINESWEEPER_DIFFICULTIES: Record<
  MinesweeperDifficultyId,
  MinesweeperDifficultyConfig
> = {
  beginner: {
    id: 'beginner',
    label: 'Новичок',
    shortLabel: '9×9 · 10 мин',
    rows: 9,
    cols: 9,
    mines: 10,
    scoreMultiplier: 1.0,
    victoryBonus: 140,
    speedBonusMax: 120,
    speedParSeconds: 35,
    cellSizePx: 42,
  },
  intermediate: {
    id: 'intermediate',
    label: 'Любитель',
    shortLabel: '16×16 · 40 мин',
    rows: 16,
    cols: 16,
    mines: 40,
    scoreMultiplier: 1.5,
    victoryBonus: 360,
    speedBonusMax: 260,
    speedParSeconds: 120,
    cellSizePx: 36,
  },
  expert: {
    id: 'expert',
    label: 'Профи',
    shortLabel: '30×16 · 99 мин',
    rows: 16,
    cols: 30,
    mines: 99,
    scoreMultiplier: 2.2,
    victoryBonus: 780,
    speedBonusMax: 480,
    speedParSeconds: 260,
    cellSizePx: 34,
  },
};

export interface MineCell {
  row: number;
  col: number;
  isMine: boolean;
  isRevealed: boolean;
  isFlagged: boolean;
  adjacentMines: number;
  isExploded?: boolean;
  isWrongFlag?: boolean;
}

export type MineBoard = MineCell[][];

export interface RevealOutcome {
  board: MineBoard;
  hitMine: boolean;
  newlyRevealedCount: number;
  maxAdjacentRevealed: number;
  pointsEarned: number;
  won: boolean;
}

const NEIGHBOR_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

export function createEmptyBoard(rows: number, cols: number): MineBoard {
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: cols }, (_, col) => ({
      row,
      col,
      isMine: false,
      isRevealed: false,
      isFlagged: false,
      adjacentMines: 0,
    }))
  );
}

export function cloneBoard(board: MineBoard): MineBoard {
  return board.map((row) => row.map((cell) => ({ ...cell })));
}

export function getNeighbors(
  rows: number,
  cols: number,
  row: number,
  col: number
): Array<[number, number]> {
  const result: Array<[number, number]> = [];
  for (const [dr, dc] of NEIGHBOR_OFFSETS) {
    const nr = row + dr;
    const nc = col + dc;
    if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
      result.push([nr, nc]);
    }
  }
  return result;
}

/**
 * Places `minesCount` mines while guaranteeing:
 * 1. A mine-free 3×3 zone centered on `(safeRow, safeCol)` (when space permits)
 *    so the opening click produces a playable opening cascade.
 * 2. 100% logical solvability (zero 50/50 guessing deadlocks) from `(safeRow, safeCol)`
 *    using exact deductive verification and targeted local perturbation repair.
 */
export function placeMinesOnBoard(
  board: MineBoard,
  minesCount: number,
  safeRow: number,
  safeCol: number,
  randomFn: () => number = Math.random
): MineBoard {
  const rows = board.length;
  const cols = board[0]?.length ?? 0;
  const next = cloneBoard(board);

  const layout = generateSolvableMineLayout(
    rows,
    cols,
    minesCount,
    safeRow,
    safeCol,
    randomFn
  );

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      next[r][c].isMine = layout[r * cols + c] === 1;
    }
  }

  // Compute adjacent mine counts
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (next[r][c].isMine) {
        next[r][c].adjacentMines = 0;
        continue;
      }
      let count = 0;
      for (const [nr, nc] of getNeighbors(rows, cols, r, c)) {
        if (next[nr][nc].isMine) count += 1;
      }
      next[r][c].adjacentMines = count;
    }
  }

  return next;
}

/**
 * Checks whether a board can be cleared 100% by pure logical deduction
 * starting from `(startRow, startCol)` without ever facing a 50/50 guess.
 */
export function isBoardLogicallySolvable(
  board: MineBoard,
  startRow: number,
  startCol: number
): boolean {
  const rows = board.length;
  const cols = board[0]?.length ?? 0;
  if (rows === 0 || cols === 0) return false;

  const mines = new Uint8Array(rows * cols);
  let totalMines = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (board[r][c].isMine) {
        mines[r * cols + c] = 1;
        totalMines += 1;
      }
    }
  }

  const result = solveBoardLogically(
    rows,
    cols,
    mines,
    totalMines,
    startRow * cols + startCol
  );
  return result.solved;
}

function getCellBasePoints(adjacentMines: number): number {
  if (adjacentMines <= 0) return 2;
  if (adjacentMines <= 2) return 5;
  if (adjacentMines === 3) return 11;
  if (adjacentMines === 4) return 20;
  return 34;
}

export function countBoardStats(board: MineBoard): {
  totalCells: number;
  minesCount: number;
  revealedSafe: number;
  flaggedCount: number;
} {
  let totalCells = 0;
  let minesCount = 0;
  let revealedSafe = 0;
  let flaggedCount = 0;

  for (const row of board) {
    for (const cell of row) {
      totalCells += 1;
      if (cell.isMine) minesCount += 1;
      if (cell.isRevealed && !cell.isMine) revealedSafe += 1;
      if (cell.isFlagged) flaggedCount += 1;
    }
  }

  return { totalCells, minesCount, revealedSafe, flaggedCount };
}

function markLossBoard(board: MineBoard, explodedCoords: Array<[number, number]>): MineBoard {
  const explodedSet = new Set(explodedCoords.map(([r, c]) => `${r},${c}`));
  for (const row of board) {
    for (const cell of row) {
      if (explodedSet.has(`${cell.row},${cell.col}`)) {
        cell.isRevealed = true;
        cell.isExploded = true;
      } else if (cell.isMine && !cell.isFlagged) {
        cell.isRevealed = true;
      } else if (!cell.isMine && cell.isFlagged) {
        cell.isWrongFlag = true;
      }
    }
  }
  return board;
}

function markWinBoard(board: MineBoard): MineBoard {
  for (const row of board) {
    for (const cell of row) {
      if (cell.isMine) {
        cell.isFlagged = true;
      }
    }
  }
  return board;
}

export function revealCellsAt(
  board: MineBoard,
  startCoords: Array<[number, number]>,
  difficulty: MinesweeperDifficultyConfig
): RevealOutcome {
  const rows = board.length;
  const cols = board[0]?.length ?? 0;
  const next = cloneBoard(board);

  const queue: Array<[number, number]> = [];
  const exploded: Array<[number, number]> = [];

  for (const [r, c] of startCoords) {
    const cell = next[r]?.[c];
    if (!cell || cell.isRevealed || cell.isFlagged) continue;
    if (cell.isMine) {
      exploded.push([r, c]);
    } else {
      queue.push([r, c]);
    }
  }

  if (exploded.length > 0) {
    markLossBoard(next, exploded);
    return {
      board: next,
      hitMine: true,
      newlyRevealedCount: 0,
      maxAdjacentRevealed: 0,
      pointsEarned: 0,
      won: false,
    };
  }

  let newlyRevealedCount = 0;
  let maxAdjacentRevealed = 0;
  let rawPoints = 0;

  while (queue.length > 0) {
    const [r, c] = queue.shift()!;
    const cell = next[r][c];
    if (cell.isRevealed || cell.isFlagged || cell.isMine) continue;

    cell.isRevealed = true;
    newlyRevealedCount += 1;
    if (cell.adjacentMines > maxAdjacentRevealed) {
      maxAdjacentRevealed = cell.adjacentMines;
    }
    rawPoints += getCellBasePoints(cell.adjacentMines);

    if (cell.adjacentMines === 0) {
      for (const [nr, nc] of getNeighbors(rows, cols, r, c)) {
        const neighbor = next[nr][nc];
        if (!neighbor.isRevealed && !neighbor.isFlagged && !neighbor.isMine) {
          queue.push([nr, nc]);
        }
      }
    }
  }

  const stats = countBoardStats(next);
  const won = stats.minesCount > 0 && stats.revealedSafe === stats.totalCells - stats.minesCount;
  if (won) {
    markWinBoard(next);
  }

  const pointsEarned = Math.round(rawPoints * difficulty.scoreMultiplier);

  return {
    board: next,
    hitMine: false,
    newlyRevealedCount,
    maxAdjacentRevealed,
    pointsEarned,
    won,
  };
}

export function toggleFlagAt(board: MineBoard, row: number, col: number): MineBoard {
  const cell = board[row]?.[col];
  if (!cell || cell.isRevealed) return board;
  const next = cloneBoard(board);
  next[row][col].isFlagged = !next[row][col].isFlagged;
  return next;
}

/**
 * Classic desktop chord action: when clicking an already revealed numbered cell
 * whose adjacent flagged neighbors match `adjacentMines`, reveals all remaining
 * unflagged hidden neighbors simultaneously.
 */
export function chordCellAt(
  board: MineBoard,
  row: number,
  col: number,
  difficulty: MinesweeperDifficultyConfig
): RevealOutcome | null {
  const cell = board[row]?.[col];
  if (!cell || !cell.isRevealed || cell.adjacentMines <= 0) {
    return null;
  }

  const rows = board.length;
  const cols = board[0]?.length ?? 0;
  const neighbors = getNeighbors(rows, cols, row, col);

  let adjacentFlags = 0;
  const unflaggedHidden: Array<[number, number]> = [];
  for (const [nr, nc] of neighbors) {
    const nCell = board[nr][nc];
    if (nCell.isFlagged) {
      adjacentFlags += 1;
    } else if (!nCell.isRevealed) {
      unflaggedHidden.push([nr, nc]);
    }
  }

  if (adjacentFlags !== cell.adjacentMines || unflaggedHidden.length === 0) {
    return null;
  }

  return revealCellsAt(board, unflaggedHidden, difficulty);
}

export function calculateVictoryBonus(
  difficulty: MinesweeperDifficultyConfig,
  elapsedSeconds: number
): number {
  const safeSec = Math.max(1, elapsedSeconds);
  const speedRatio = Math.max(0, Math.min(1, 1 - safeSec / (difficulty.speedParSeconds * 2.2)));
  const speedBonus = Math.round(difficulty.speedBonusMax * speedRatio);
  return difficulty.victoryBonus + speedBonus;
}
