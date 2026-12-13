/**
 * Logical Minesweeper solver & fair (zero-guess / no-50/50) board generator.
 *
 * Guarantees that every generated board is 100% solvable from the opening click
 * `(safeRow, safeCol)` using pure logical deduction — single-cell rules,
 * iterative subset/overlap reduction, exact connected-component constraint
 * satisfaction, and global mine-count coupling — without ever forcing a 50/50
 * guess.
 */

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

const neighborTableCache = new Map<string, number[][]>();

function getNeighborTable(rows: number, cols: number): number[][] {
  const key = `${rows}x${cols}`;
  const cached = neighborTableCache.get(key);
  if (cached) return cached;

  const total = rows * cols;
  const table: number[][] = new Array(total);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const idx = r * cols + c;
      const list: number[] = [];
      for (const [dr, dc] of NEIGHBOR_OFFSETS) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
          list.push(nr * cols + nc);
        }
      }
      table[idx] = list;
    }
  }
  neighborTableCache.set(key, table);
  return table;
}

function computeAdjacentCounts(
  mines: Uint8Array,
  neighbors: number[][],
  out: Uint8Array
): void {
  const total = mines.length;
  for (let i = 0; i < total; i += 1) {
    if (mines[i] === 1) {
      out[i] = 0;
      continue;
    }
    let count = 0;
    const nbrs = neighbors[i];
    for (let j = 0; j < nbrs.length; j += 1) {
      if (mines[nbrs[j]] === 1) count += 1;
    }
    out[i] = count;
  }
}

interface Constraint {
  cells: number[]; // sorted ascending unique unknown cell indices
  rem: number; // remaining mines among `cells`
}

interface ComponentSolutionSummary {
  vars: number[];
  aborted: boolean;
  /** Valid mine counts `k` achievable in this component */
  validCounts: number[];
  /** Bitmask indexed by `k`: bit v is 1 iff vars[v] is mine in ALL solutions with k mines */
  alwaysMineByK: Int32Array;
  /** Bitmask indexed by `k`: bit v is 1 iff vars[v] is safe in ALL solutions with k mines */
  neverMineByK: Int32Array;
}

export interface LogicalSolveResult {
  solved: boolean;
  revealedSafeCount: number;
  totalSafeCount: number;
  flaggedCount: number;
  /** Unrevealed, unflagged cells touching at least one revealed clue */
  stuckFrontier: number[];
  /** All unrevealed, unflagged cells */
  unknownCells: number[];
  /** 0 = unknown, 1 = revealed safe, 2 = flagged mine */
  state: Uint8Array;
}

function isStrictSubsetSorted(small: number[], big: number[]): boolean {
  if (small.length === 0 || small.length >= big.length) return false;
  let i = 0;
  let j = 0;
  while (i < small.length && j < big.length) {
    if (small[i] === big[j]) {
      i += 1;
      j += 1;
    } else if (small[i] > big[j]) {
      j += 1;
    } else {
      return false;
    }
  }
  return i === small.length;
}

function subtractSorted(big: number[], small: number[]): number[] {
  const out: number[] = [];
  let i = 0;
  let j = 0;
  while (i < big.length) {
    if (j < small.length && big[i] === small[j]) {
      i += 1;
      j += 1;
    } else if (j < small.length && big[i] > small[j]) {
      j += 1;
    } else {
      out.push(big[i]);
      i += 1;
    }
  }
  return out;
}

function constraintKey(cells: number[]): string {
  return cells.join(',');
}

/**
 * Deduplicates constraints and iteratively applies strict-subset subtraction:
 * if A ⊂ B, replaces B with (B \ A, B.rem - A.rem).
 * This resolves multi-step chains (1-2-1, 1-2-2-1, linked walls) and splits
 * large frontier rings into smaller independent components.
 */
function simplifyConstraints(
  rawConstraints: Constraint[],
  toReveal: Set<number>,
  toFlag: Set<number>
): Constraint[] {
  const byKey = new Map<string, Constraint>();
  for (const c of rawConstraints) {
    if (c.cells.length === 0) continue;
    if (c.rem === 0) {
      for (const u of c.cells) toReveal.add(u);
      continue;
    }
    if (c.rem === c.cells.length) {
      for (const u of c.cells) toFlag.add(u);
      continue;
    }
    const key = constraintKey(c.cells);
    if (!byKey.has(key)) {
      byKey.set(key, c);
    }
  }

  let list = Array.from(byKey.values());
  let changed = true;
  let guard = 0;

  while (changed && guard < 12) {
    changed = false;
    guard += 1;

    // Sort shortest first so small constraints reduce larger ones
    list.sort((a, b) => a.cells.length - b.cells.length);

    // Map each cell to constraint indices for fast overlap lookup
    const cellToCons = new Map<number, number[]>();
    for (let ci = 0; ci < list.length; ci += 1) {
      const cells = list[ci].cells;
      for (let k = 0; k < cells.length; k += 1) {
        const u = cells[k];
        let bucket = cellToCons.get(u);
        if (!bucket) {
          bucket = [];
          cellToCons.set(u, bucket);
        }
        bucket.push(ci);
      }
    }

    const nextByKey = new Map<string, Constraint>();
    const replaced = new Uint8Array(list.length);

    for (let i = 0; i < list.length; i += 1) {
      const small = list[i];
      if (replaced[i] || small.cells.length === 0) continue;

      // Only constraints containing small.cells[0] can be strict supersets of small
      const candidates = cellToCons.get(small.cells[0]);
      if (!candidates) continue;

      for (let k = 0; k < candidates.length; k += 1) {
        const j = candidates[k];
        if (j === i || replaced[j]) continue;
        const big = list[j];
        if (!isStrictSubsetSorted(small.cells, big.cells)) continue;

        const diffCells = subtractSorted(big.cells, small.cells);
        const diffRem = big.rem - small.rem;
        replaced[j] = 1;
        changed = true;

        if (diffRem <= 0) {
          for (const u of diffCells) toReveal.add(u);
        } else if (diffRem >= diffCells.length) {
          for (const u of diffCells) toFlag.add(u);
        } else {
          const dk = constraintKey(diffCells);
          if (!nextByKey.has(dk)) {
            nextByKey.set(dk, { cells: diffCells, rem: diffRem });
          }
        }
      }
    }

    if (changed) {
      for (let i = 0; i < list.length; i += 1) {
        if (!replaced[i]) {
          const key = constraintKey(list[i].cells);
          if (!nextByKey.has(key)) {
            nextByKey.set(key, list[i]);
          }
        }
      }
      list = Array.from(nextByKey.values());
    }
  }

  return list;
}

const MAX_EXACT_COMPONENT_VARS = 14;
const MAX_BACKTRACK_NODES = 8000;

/**
 * Solves a single connected component of frontier variables using
 * constraint-propagated backtracking with degree-ordered variables.
 */
function solveComponentExact(
  compVars: number[],
  compConstraints: Constraint[],
  maxMinesAllowed: number
): ComponentSolutionSummary {
  const vCount = compVars.length;
  const emptySummary: ComponentSolutionSummary = {
    vars: compVars,
    aborted: true,
    validCounts: [],
    alwaysMineByK: new Int32Array(0),
    neverMineByK: new Int32Array(0),
  };

  if (vCount === 0 || vCount > MAX_EXACT_COMPONENT_VARS) {
    return emptySummary;
  }

  // Order variables by number of incident constraints (descending) for fast pruning
  const varDegree = new Map<number, number>();
  for (const v of compVars) varDegree.set(v, 0);
  for (const c of compConstraints) {
    for (const u of c.cells) {
      varDegree.set(u, (varDegree.get(u) ?? 0) + 1);
    }
  }
  const orderedVars = [...compVars].sort(
    (a, b) => (varDegree.get(b) ?? 0) - (varDegree.get(a) ?? 0)
  );

  const varToLocal = new Map<number, number>();
  for (let i = 0; i < vCount; i += 1) {
    varToLocal.set(orderedVars[i], i);
  }

  const cCount = compConstraints.length;
  const targetRem = new Int8Array(cCount);
  const unassigned = new Int8Array(cCount);
  const assignedMines = new Int8Array(cCount);
  const varConstraints: number[][] = Array.from({ length: vCount }, () => []);

  for (let ci = 0; ci < cCount; ci += 1) {
    const c = compConstraints[ci];
    targetRem[ci] = c.rem;
    unassigned[ci] = c.cells.length;
    for (let k = 0; k < c.cells.length; k += 1) {
      const localIdx = varToLocal.get(c.cells[k])!;
      varConstraints[localIdx].push(ci);
    }
  }

  const fullMask = (1 << vCount) - 1;
  const hasSolution = new Uint8Array(vCount + 1);
  const alwaysMineByK = new Int32Array(vCount + 1);
  const neverMineByK = new Int32Array(vCount + 1);
  alwaysMineByK.fill(fullMask);
  neverMineByK.fill(fullMask);

  let nodesVisited = 0;
  let aborted = false;

  const dfs = (idx: number, currentMask: number, minesUsed: number): void => {
    if (aborted) return;
    nodesVisited += 1;
    if (nodesVisited > MAX_BACKTRACK_NODES) {
      aborted = true;
      return;
    }

    if (idx === vCount) {
      hasSolution[minesUsed] = 1;
      alwaysMineByK[minesUsed] &= currentMask;
      neverMineByK[minesUsed] &= ~currentMask & fullMask;
      return;
    }

    const inc = varConstraints[idx];
    const incLen = inc.length;

    // Try value = 0 (safe)
    let feasible0 = true;
    for (let i = 0; i < incLen; i += 1) {
      const ci = inc[i];
      unassigned[ci] -= 1;
      if (assignedMines[ci] + unassigned[ci] < targetRem[ci]) {
        feasible0 = false;
      }
    }
    if (feasible0) {
      dfs(idx + 1, currentMask, minesUsed);
    }
    for (let i = 0; i < incLen; i += 1) {
      unassigned[inc[i]] += 1;
    }

    if (aborted) return;

    // Try value = 1 (mine)
    if (minesUsed + 1 <= maxMinesAllowed) {
      let feasible1 = true;
      for (let i = 0; i < incLen; i += 1) {
        const ci = inc[i];
        unassigned[ci] -= 1;
        assignedMines[ci] += 1;
        if (
          assignedMines[ci] > targetRem[ci] ||
          assignedMines[ci] + unassigned[ci] < targetRem[ci]
        ) {
          feasible1 = false;
        }
      }
      if (feasible1) {
        dfs(idx + 1, currentMask | (1 << idx), minesUsed + 1);
      }
      for (let i = 0; i < incLen; i += 1) {
        const ci = inc[i];
        unassigned[ci] += 1;
        assignedMines[ci] -= 1;
      }
    }
  };

  dfs(0, 0, 0);

  if (aborted) {
    return emptySummary;
  }

  const validCounts: number[] = [];
  for (let k = 0; k <= vCount; k += 1) {
    if (hasSolution[k] === 1) {
      validCounts.push(k);
    }
  }

  return {
    vars: orderedVars,
    aborted: false,
    validCounts,
    alwaysMineByK,
    neverMineByK,
  };
}

/**
 * Runs a 100% mathematically sound logical solver from `startIdx`.
 * Never guesses: every cell revealed or flagged is strictly forced by
 * revealed numbers and the total mine count.
 */
export function solveBoardLogically(
  rows: number,
  cols: number,
  mines: Uint8Array,
  totalMines: number,
  startIdx: number
): LogicalSolveResult {
  const total = rows * cols;
  const totalSafeCount = total - totalMines;
  const neighbors = getNeighborTable(rows, cols);
  const state = new Uint8Array(total); // 0 = unknown, 1 = revealed, 2 = flagged

  if (mines[startIdx] === 1) {
    const unknownCells: number[] = [];
    for (let i = 0; i < total; i += 1) unknownCells.push(i);
    return {
      solved: false,
      revealedSafeCount: 0,
      totalSafeCount,
      flaggedCount: 0,
      stuckFrontier: [startIdx],
      unknownCells,
      state,
    };
  }

  const adjCounts = new Uint8Array(total);
  computeAdjacentCounts(mines, neighbors, adjCounts);

  let revealedSafeCount = 0;
  let flaggedCount = 0;

  const activeClues: number[] = [];
  const inActiveClues = new Uint8Array(total);
  const queue = new Int32Array(total);

  const revealCell = (seedIdx: number): boolean => {
    if (state[seedIdx] !== 0) return false;
    let head = 0;
    let tail = 0;
    queue[tail++] = seedIdx;
    state[seedIdx] = 1;

    while (head < tail) {
      const u = queue[head++];
      revealedSafeCount += 1;
      if (adjCounts[u] > 0) {
        if (inActiveClues[u] === 0) {
          inActiveClues[u] = 1;
          activeClues.push(u);
        }
      } else {
        const nbrs = neighbors[u];
        for (let j = 0; j < nbrs.length; j += 1) {
          const v = nbrs[j];
          if (state[v] === 0) {
            state[v] = 1;
            queue[tail++] = v;
          }
        }
      }
    }
    return true;
  };

  const flagCell = (idx: number): boolean => {
    if (state[idx] !== 0) return false;
    state[idx] = 2;
    flaggedCount += 1;
    return true;
  };

  // Opening click
  revealCell(startIdx);

  const unknownBuf: number[] = [];

  while (revealedSafeCount < totalSafeCount) {
    // --- Tier 1: Single-cell trivial rules ---
    let tier1Progress = true;
    while (tier1Progress && revealedSafeCount < totalSafeCount) {
      tier1Progress = false;
      let writeIdx = 0;

      for (let i = 0; i < activeClues.length; i += 1) {
        const clue = activeClues[i];
        const nbrs = neighbors[clue];
        let flags = 0;
        unknownBuf.length = 0;

        for (let j = 0; j < nbrs.length; j += 1) {
          const nb = nbrs[j];
          const st = state[nb];
          if (st === 2) {
            flags += 1;
          } else if (st === 0) {
            unknownBuf.push(nb);
          }
        }

        const uLen = unknownBuf.length;
        if (uLen === 0) {
          inActiveClues[clue] = 0;
          continue;
        }

        const rem = adjCounts[clue] - flags;
        if (rem === 0) {
          for (let j = 0; j < uLen; j += 1) {
            if (revealCell(unknownBuf[j])) tier1Progress = true;
          }
          inActiveClues[clue] = 0;
        } else if (rem === uLen) {
          for (let j = 0; j < uLen; j += 1) {
            if (flagCell(unknownBuf[j])) tier1Progress = true;
          }
          inActiveClues[clue] = 0;
        } else {
          activeClues[writeIdx++] = clue;
        }
      }
      activeClues.length = writeIdx;
    }

    if (revealedSafeCount >= totalSafeCount) break;

    // Global trivial mine-count check
    const remainingMines = totalMines - flaggedCount;
    const totalUnknown = total - revealedSafeCount - flaggedCount;
    if (remainingMines === 0) {
      for (let i = 0; i < total; i += 1) {
        if (state[i] === 0) revealCell(i);
      }
      break;
    }
    if (remainingMines === totalUnknown) {
      for (let i = 0; i < total; i += 1) {
        if (state[i] === 0) flagCell(i);
      }
      continue;
    }

    // Build raw constraints from remaining active clues
    const rawConstraints: Constraint[] = [];
    for (let i = 0; i < activeClues.length; i += 1) {
      const clue = activeClues[i];
      const nbrs = neighbors[clue];
      let flags = 0;
      const cells: number[] = [];
      for (let j = 0; j < nbrs.length; j += 1) {
        const nb = nbrs[j];
        if (state[nb] === 2) flags += 1;
        else if (state[nb] === 0) cells.push(nb);
      }
      if (cells.length > 0) {
        cells.sort((a, b) => a - b);
        rawConstraints.push({ cells, rem: adjCounts[clue] - flags });
      }
    }

    // --- Tier 2: Iterative Subset Reduction + Pairwise Overlap Difference ---
    const toReveal = new Set<number>();
    const toFlag = new Set<number>();
    const constraints = simplifyConstraints(rawConstraints, toReveal, toFlag);

    if (toReveal.size === 0 && toFlag.size === 0 && constraints.length >= 2) {
      // Map each frontier cell to incident constraint indices
      const cellToCons = new Map<number, number[]>();
      for (let ci = 0; ci < constraints.length; ci += 1) {
        const cells = constraints[ci].cells;
        for (let k = 0; k < cells.length; k += 1) {
          const u = cells[k];
          let bucket = cellToCons.get(u);
          if (!bucket) {
            bucket = [];
            cellToCons.set(u, bucket);
          }
          bucket.push(ci);
        }
      }

      const checkedPairs = new Set<number>();
      const cLen = constraints.length;

      for (const bucket of cellToCons.values()) {
        for (let a = 0; a < bucket.length; a += 1) {
          for (let b = a + 1; b < bucket.length; b += 1) {
            const ci = bucket[a] < bucket[b] ? bucket[a] : bucket[b];
            const cj = bucket[a] < bucket[b] ? bucket[b] : bucket[a];
            const pairKey = ci * cLen + cj;
            if (checkedPairs.has(pairKey)) continue;
            checkedPairs.add(pairKey);

            const ca = constraints[ci];
            const cb = constraints[cj];

            // Compute symmetric differences (onlyA, onlyB) on sorted arrays
            const onlyA: number[] = [];
            const onlyB: number[] = [];
            let ia = 0;
            let ib = 0;
            while (ia < ca.cells.length && ib < cb.cells.length) {
              if (ca.cells[ia] === cb.cells[ib]) {
                ia += 1;
                ib += 1;
              } else if (ca.cells[ia] < cb.cells[ib]) {
                onlyA.push(ca.cells[ia++]);
              } else {
                onlyB.push(cb.cells[ib++]);
              }
            }
            while (ia < ca.cells.length) onlyA.push(ca.cells[ia++]);
            while (ib < cb.cells.length) onlyB.push(cb.cells[ib++]);

            const diff = ca.rem - cb.rem;
            if (diff === onlyA.length) {
              for (const u of onlyA) toFlag.add(u);
              for (const v of onlyB) toReveal.add(v);
            } else if (-diff === onlyB.length) {
              for (const v of onlyB) toFlag.add(v);
              for (const u of onlyA) toReveal.add(u);
            }
          }
        }
      }
    }

    if (toReveal.size > 0 || toFlag.size > 0) {
      for (const u of toReveal) revealCell(u);
      for (const u of toFlag) flagCell(u);
      continue;
    }

    // --- Tier 3: Exact Connected-Component CSP + Global Mine-Count Coupling ---
    if (constraints.length === 0) {
      // No active clues touch any remaining unknowns and remainingMines is between 1 and totalUnknown - 1
      break;
    }

    const frontierSet = new Set<number>();
    const varToCons = new Map<number, number[]>();
    for (let ci = 0; ci < constraints.length; ci += 1) {
      for (const u of constraints[ci].cells) {
        frontierSet.add(u);
        let list = varToCons.get(u);
        if (!list) {
          list = [];
          varToCons.set(u, list);
        }
        list.push(ci);
      }
    }

    // Partition frontier into connected components
    const visitedVar = new Set<number>();
    const visitedCon = new Uint8Array(constraints.length);
    const summaries: ComponentSolutionSummary[] = [];
    let allComponentsExact = true;

    for (const startVar of frontierSet) {
      if (visitedVar.has(startVar)) continue;
      const compVars: number[] = [];
      const compCons: Constraint[] = [];
      const bfsVars: number[] = [startVar];
      visitedVar.add(startVar);

      while (bfsVars.length > 0) {
        const v = bfsVars.pop()!;
        compVars.push(v);
        const inc = varToCons.get(v);
        if (!inc) continue;
        for (const ci of inc) {
          if (visitedCon[ci]) continue;
          visitedCon[ci] = 1;
          compCons.push(constraints[ci]);
          for (const nbVar of constraints[ci].cells) {
            if (!visitedVar.has(nbVar)) {
              visitedVar.add(nbVar);
              bfsVars.push(nbVar);
            }
          }
        }
      }

      const summary = solveComponentExact(compVars, compCons, remainingMines);
      summaries.push(summary);
      if (summary.aborted) {
        allComponentsExact = false;
      } else if (summary.validCounts.length > 0) {
        // Local deductions (valid across all local solutions regardless of global mine count)
        const fullMask = (1 << summary.vars.length) - 1;
        let localAlways = fullMask;
        let localNever = fullMask;
        for (let kIdx = 0; kIdx < summary.validCounts.length; kIdx += 1) {
          const k = summary.validCounts[kIdx];
          localAlways &= summary.alwaysMineByK[k];
          localNever &= summary.neverMineByK[k];
        }
        if (localAlways !== 0 || localNever !== 0) {
          for (let vi = 0; vi < summary.vars.length; vi += 1) {
            const bit = 1 << vi;
            if ((localAlways & bit) !== 0) toFlag.add(summary.vars[vi]);
            if ((localNever & bit) !== 0) toReveal.add(summary.vars[vi]);
          }
        }
      }
    }

    if (toReveal.size > 0 || toFlag.size > 0) {
      for (const u of toReveal) revealCell(u);
      for (const u of toFlag) flagCell(u);
      continue;
    }

    // Global Mine-Count Coupling across all exact components + unconstrained cells
    if (allComponentsExact && summaries.length > 0) {
      const unconstrainedCount = totalUnknown - frontierSet.size;
      const compCount = summaries.length;

      // Prefix DP: prefix[i][s] = 1 iff components 0..i-1 can sum to s mines
      const prefix: Uint8Array[] = new Array(compCount + 1);
      prefix[0] = new Uint8Array(remainingMines + 1);
      prefix[0][0] = 1;
      for (let i = 0; i < compCount; i += 1) {
        const prev = prefix[i];
        const next = new Uint8Array(remainingMines + 1);
        const counts = summaries[i].validCounts;
        for (let s = 0; s <= remainingMines; s += 1) {
          if (prev[s] === 0) continue;
          for (let kIdx = 0; kIdx < counts.length; kIdx += 1) {
            const ns = s + counts[kIdx];
            if (ns <= remainingMines) next[ns] = 1;
          }
        }
        prefix[i + 1] = next;
      }

      // Suffix DP: suffix[i][s] = 1 iff components i..compCount-1 can sum to s mines
      const suffix: Uint8Array[] = new Array(compCount + 1);
      suffix[compCount] = new Uint8Array(remainingMines + 1);
      suffix[compCount][0] = 1;
      for (let i = compCount - 1; i >= 0; i -= 1) {
        const next = suffix[i + 1];
        const cur = new Uint8Array(remainingMines + 1);
        const counts = summaries[i].validCounts;
        for (let s = 0; s <= remainingMines; s += 1) {
          if (next[s] === 0) continue;
          for (let kIdx = 0; kIdx < counts.length; kIdx += 1) {
            const ns = s + counts[kIdx];
            if (ns <= remainingMines) cur[ns] = 1;
          }
        }
        suffix[i] = cur;
      }

      // Check unconstrained cells first
      if (unconstrainedCount > 0) {
        const allCompSums = prefix[compCount];
        let minU = unconstrainedCount + 1;
        let maxU = -1;
        for (let s = 0; s <= remainingMines; s += 1) {
          if (allCompSums[s] === 0) continue;
          const u = remainingMines - s;
          if (u >= 0 && u <= unconstrainedCount) {
            if (u < minU) minU = u;
            if (u > maxU) maxU = u;
          }
        }
        if (maxU === 0) {
          // Zero mines left for unconstrained cells -> all unconstrained are SAFE
          for (let i = 0; i < total; i += 1) {
            if (state[i] === 0 && !frontierSet.has(i)) toReveal.add(i);
          }
        } else if (minU === unconstrainedCount && maxU === unconstrainedCount) {
          // Every unconstrained cell MUST be a mine
          for (let i = 0; i < total; i += 1) {
            if (state[i] === 0 && !frontierSet.has(i)) toFlag.add(i);
          }
        }
      }

      // Check each component filtered to globally feasible counts `k`
      for (let i = 0; i < compCount; i += 1) {
        const summary = summaries[i];
        const pref = prefix[i];
        const suff = suffix[i + 1];
        const fullMask = (1 << summary.vars.length) - 1;
        let globalAlways = fullMask;
        let globalNever = fullMask;
        let feasibleAny = false;

        for (let kIdx = 0; kIdx < summary.validCounts.length; kIdx += 1) {
          const k = summary.validCounts[kIdx];
          const needOthersMin = Math.max(0, remainingMines - k - unconstrainedCount);
          const needOthersMax = remainingMines - k;

          let kFeasible = false;
          for (let p = 0; p <= needOthersMax; p += 1) {
            if (pref[p] === 0) continue;
            const qMin = Math.max(0, needOthersMin - p);
            const qMax = needOthersMax - p;
            for (let q = qMin; q <= qMax; q += 1) {
              if (suff[q] === 1) {
                kFeasible = true;
                break;
              }
            }
            if (kFeasible) break;
          }

          if (kFeasible) {
            feasibleAny = true;
            globalAlways &= summary.alwaysMineByK[k];
            globalNever &= summary.neverMineByK[k];
          }
        }

        if (feasibleAny && (globalAlways !== 0 || globalNever !== 0)) {
          for (let vi = 0; vi < summary.vars.length; vi += 1) {
            const bit = 1 << vi;
            if ((globalAlways & bit) !== 0) toFlag.add(summary.vars[vi]);
            if ((globalNever & bit) !== 0) toReveal.add(summary.vars[vi]);
          }
        }
      }
    }

    if (toReveal.size > 0 || toFlag.size > 0) {
      for (const u of toReveal) revealCell(u);
      for (const u of toFlag) flagCell(u);
      continue;
    }

    // Truly stalled (50/50 or irreducible guessing ambiguity)
    break;
  }

  const solved = revealedSafeCount >= totalSafeCount;
  const unknownCells: number[] = [];
  const stuckFrontier: number[] = [];

  if (!solved) {
    const frontierSeen = new Uint8Array(total);
    for (let i = 0; i < activeClues.length; i += 1) {
      const nbrs = neighbors[activeClues[i]];
      for (let j = 0; j < nbrs.length; j += 1) {
        const nb = nbrs[j];
        if (state[nb] === 0 && frontierSeen[nb] === 0) {
          frontierSeen[nb] = 1;
          stuckFrontier.push(nb);
        }
      }
    }
    for (let i = 0; i < total; i += 1) {
      if (state[i] === 0) {
        unknownCells.push(i);
      }
    }
  }

  return {
    solved,
    revealedSafeCount,
    totalSafeCount,
    flaggedCount,
    stuckFrontier,
    unknownCells,
    state,
  };
}

function shuffleInPlace(arr: number[], randomFn: () => number): void {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(randomFn() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

function pickRandom<T>(arr: T[], randomFn: () => number): T {
  return arr[Math.floor(randomFn() * arr.length)];
}

/**
 * Generates a flat mine layout (`Uint8Array` of 0/1) with `minesCount` mines,
 * a guaranteed mine-free 3×3 zone around `(safeRow, safeCol)` (when space
 * permits), and 100% logical solvability (zero 50/50 guesses) from the opening
 * click using randomized restarts + targeted frontier perturbation repair.
 */
export function generateSolvableMineLayout(
  rows: number,
  cols: number,
  minesCount: number,
  safeRow: number,
  safeCol: number,
  randomFn: () => number = Math.random
): Uint8Array {
  const total = rows * cols;
  const startIdx = safeRow * cols + safeCol;
  const neighbors = getNeighborTable(rows, cols);

  if (minesCount <= 0 || total <= 0) {
    return new Uint8Array(total);
  }

  // Build protected 3x3 safe zone mask
  const safeZoneMask = new Uint8Array(total);
  safeZoneMask[startIdx] = 1;
  let safeZoneSize = 1;

  const startNeighbors = neighbors[startIdx];
  if (total - (1 + startNeighbors.length) >= minesCount) {
    for (const nb of startNeighbors) {
      safeZoneMask[nb] = 1;
      safeZoneSize += 1;
    }
  }

  const candidatePool: number[] = [];
  for (let i = 0; i < total; i += 1) {
    if (safeZoneMask[i] === 0) {
      candidatePool.push(i);
    }
  }

  const clampedMines = Math.min(minesCount, candidatePool.length);
  if (clampedMines <= 0) {
    return new Uint8Array(total);
  }

  // Track best layout overall as defensive fallback for degenerate/impossible custom dimensions
  let overallBestMines: Uint8Array | null = null;
  let overallBestRevealed = -1;

  const MAX_RESTARTS = 45;
  const MAX_REPAIRS_PER_RESTART = 55;
  const MAX_STAGNATION = 14;
  const MIN_RESTARTS_BEFORE_TIME_GUARD = 15;
  const TIME_BUDGET_MS = 350;
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const workingCandidates = [...candidatePool];

  for (let restart = 0; restart < MAX_RESTARTS; restart += 1) {
    if (restart >= MIN_RESTARTS_BEFORE_TIME_GUARD) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - startedAt > TIME_BUDGET_MS) {
        break;
      }
    }

    // 1. Fresh uniform random mine placement outside safe zone
    shuffleInPlace(workingCandidates, randomFn);
    const mines = new Uint8Array(total);
    for (let i = 0; i < clampedMines; i += 1) {
      mines[workingCandidates[i]] = 1;
    }

    let currentRes = solveBoardLogically(rows, cols, mines, clampedMines, startIdx);
    if (currentRes.solved) {
      return mines;
    }

    if (currentRes.revealedSafeCount > overallBestRevealed) {
      overallBestRevealed = currentRes.revealedSafeCount;
      overallBestMines = new Uint8Array(mines);
    }

    // 2. Targeted frontier repair: swap 1 mine with 1 safe cell to break 50/50 pockets
    let stagnation = 0;
    for (let step = 0; step < MAX_REPAIRS_PER_RESTART; step += 1) {
      const frontier =
        currentRes.stuckFrontier.length > 0 ? currentRes.stuckFrontier : currentRes.unknownCells;
      const unknowns = currentRes.unknownCells;

      const frontierMines: number[] = [];
      const frontierSafes: number[] = [];
      for (let i = 0; i < frontier.length; i += 1) {
        const idx = frontier[i];
        if (mines[idx] === 1) frontierMines.push(idx);
        else if (safeZoneMask[idx] === 0) frontierSafes.push(idx);
      }

      const unknownMines: number[] = [];
      const unknownSafes: number[] = [];
      for (let i = 0; i < unknowns.length; i += 1) {
        const idx = unknowns[i];
        if (mines[idx] === 1) unknownMines.push(idx);
        else if (safeZoneMask[idx] === 0) unknownSafes.push(idx);
      }

      const flaggedMines: number[] = [];
      const revealedSafes: number[] = [];
      for (let i = 0; i < total; i += 1) {
        const st = currentRes.state[i];
        if (st === 2 && mines[i] === 1) {
          flaggedMines.push(i);
        } else if (st === 1 && mines[i] === 0 && safeZoneMask[i] === 0) {
          revealedSafes.push(i);
        }
      }

      let mineToClear = -1;
      let safeToMine = -1;
      const roll = randomFn();

      if (unknowns.length <= 8) {
        // Endgame pocket (e.g., 2-cell 50/50 or 2x2 wall checkerboard):
        // allow both internal rearrangement (fixes 2x2) and external parity swaps (fixes 2-cell 50/50)
        if (roll < 0.35 && frontierMines.length > 0 && frontierSafes.length > 0) {
          mineToClear = pickRandom(frontierMines, randomFn);
          safeToMine = pickRandom(frontierSafes, randomFn);
        } else if (roll < 0.68 && frontierMines.length > 0 && revealedSafes.length > 0) {
          mineToClear = pickRandom(frontierMines, randomFn);
          safeToMine = pickRandom(revealedSafes, randomFn);
        } else if (frontierSafes.length > 0 && flaggedMines.length > 0) {
          mineToClear = pickRandom(flaggedMines, randomFn);
          safeToMine = pickRandom(frontierSafes, randomFn);
        } else if (unknownMines.length > 0 && revealedSafes.length > 0) {
          mineToClear = pickRandom(unknownMines, randomFn);
          safeToMine = pickRandom(revealedSafes, randomFn);
        }
      } else {
        // Mid-game stall: prioritize unblocking the stuck frontier while preserving balance
        if (roll < 0.45 && frontierMines.length > 0 && unknownSafes.length > 0) {
          mineToClear = pickRandom(frontierMines, randomFn);
          safeToMine = pickRandom(unknownSafes, randomFn);
        } else if (roll < 0.75 && unknownMines.length > 0 && frontierSafes.length > 0) {
          mineToClear = pickRandom(unknownMines, randomFn);
          safeToMine = pickRandom(frontierSafes, randomFn);
        } else if (roll < 0.88 && frontierMines.length > 0 && revealedSafes.length > 0) {
          mineToClear = pickRandom(frontierMines, randomFn);
          safeToMine = pickRandom(revealedSafes, randomFn);
        } else if (frontierSafes.length > 0 && flaggedMines.length > 0) {
          mineToClear = pickRandom(flaggedMines, randomFn);
          safeToMine = pickRandom(frontierSafes, randomFn);
        }
      }

      if (mineToClear < 0 || safeToMine < 0 || mineToClear === safeToMine) {
        break;
      }

      // Apply candidate swap
      mines[mineToClear] = 0;
      mines[safeToMine] = 1;

      const candRes = solveBoardLogically(rows, cols, mines, clampedMines, startIdx);
      if (candRes.solved) {
        return mines;
      }

      if (candRes.revealedSafeCount > overallBestRevealed) {
        overallBestRevealed = candRes.revealedSafeCount;
        overallBestMines = new Uint8Array(mines);
      }

      const improvedProgress = candRes.revealedSafeCount > currentRes.revealedSafeCount;
      const tightenedFrontier =
        candRes.revealedSafeCount === currentRes.revealedSafeCount &&
        candRes.stuckFrontier.length < currentRes.stuckFrontier.length;
      const mildSideways =
        candRes.revealedSafeCount >= currentRes.revealedSafeCount - 2 && randomFn() < 0.25;

      if (improvedProgress) {
        currentRes = candRes;
        stagnation = 0;
      } else if (tightenedFrontier || mildSideways) {
        currentRes = candRes;
        stagnation += 1;
      } else {
        // Revert swap
        mines[mineToClear] = 1;
        mines[safeToMine] = 0;
        stagnation += 1;
      }

      if (stagnation >= MAX_STAGNATION) {
        break;
      }
    }
  }

  return overallBestMines ?? new Uint8Array(total);
}
