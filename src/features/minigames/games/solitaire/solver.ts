import {
  SUIT_LIST,
  type PileLocation,
  type SolitaireCard,
  type SolitaireRank,
  type SolitaireSnapshot,
} from './types';

/**
 * Compact move emitted by the Klondike Turn-1 solver so any generated deal
 * can be independently verified step-by-step against the game engine.
 */
export type SolverMove =
  | { type: 'draw'; count: number }
  | {
      type: 'move';
      from: PileLocation;
      to: { zone: 'foundation'; index: number } | { zone: 'tableau'; col: number };
    };

/**
 * Compact solver state using integer cards `0..51`:
 *   suit = Math.floor(card / 13)  (0=spades, 1=hearts, 2=diamonds, 3=clubs)
 *   rank = (card % 13) + 1        (1=Ace .. 13=King)
 *   isRed = suit === 1 || suit === 2
 */
interface CompactState {
  stock: number[];
  waste: number[];
  foundations: [number, number, number, number];
  tableau: [number[], number[], number[], number[], number[], number[], number[]];
  faceUpIdx: [number, number, number, number, number, number, number];
  moves: SolverMove[];
}

function cardToCode(card: SolitaireCard): number {
  const suitIdx = SUIT_LIST.indexOf(card.suit);
  return suitIdx * 13 + (card.rank - 1);
}

function codeSuit(code: number): number {
  return (code / 13) | 0;
}

function codeRank(code: number): number {
  return (code % 13) + 1;
}

function isRedCode(code: number): boolean {
  const s = (code / 13) | 0;
  return s === 1 || s === 2;
}

function canPlaceCodeOnTableau(movingCode: number, targetCol: number[]): boolean {
  if (targetCol.length === 0) {
    return codeRank(movingCode) === 13;
  }
  const top = targetCol[targetCol.length - 1];
  return isRedCode(movingCode) !== isRedCode(top) && codeRank(movingCode) === codeRank(top) - 1;
}

function canPlaceCodeOnFoundation(code: number, foundations: [number, number, number, number]): boolean {
  const suit = codeSuit(code);
  const rank = codeRank(code);
  return foundations[suit] + 1 === rank;
}

function isSafeFoundationMove(code: number, foundations: [number, number, number, number]): boolean {
  const rank = codeRank(code);
  if (rank <= 2) return true;
  if (isRedCode(code)) {
    return foundations[0] >= rank - 1 && foundations[3] >= rank - 1;
  }
  return foundations[1] >= rank - 1 && foundations[2] >= rank - 1;
}

function cloneCompactState(s: CompactState): CompactState {
  return {
    stock: s.stock.slice(),
    waste: s.waste.slice(),
    foundations: [s.foundations[0], s.foundations[1], s.foundations[2], s.foundations[3]],
    tableau: [
      s.tableau[0].slice(),
      s.tableau[1].slice(),
      s.tableau[2].slice(),
      s.tableau[3].slice(),
      s.tableau[4].slice(),
      s.tableau[5].slice(),
      s.tableau[6].slice(),
    ],
    faceUpIdx: [
      s.faceUpIdx[0],
      s.faceUpIdx[1],
      s.faceUpIdx[2],
      s.faceUpIdx[3],
      s.faceUpIdx[4],
      s.faceUpIdx[5],
      s.faceUpIdx[6],
    ],
    moves: s.moves.slice(),
  };
}

/**
 * Simulates `count` calls to `drawFromStock` on a compact state.
 */
function applyDrawsInPlace(state: CompactState, count: number): void {
  if (count <= 0) return;
  for (let i = 0; i < count; i++) {
    if (state.stock.length > 0) {
      state.waste.push(state.stock.pop()!);
    } else if (state.waste.length > 0) {
      state.stock = state.waste.reverse();
      state.waste = [];
    }
  }
  state.moves.push({ type: 'draw', count });
}

/**
 * Automatically applies all strictly dominating (safe) foundation moves from exposed tableau tops.
 */
function applySafeTableauAutoMoves(state: CompactState): void {
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (let col = 0; col < 7; col++) {
      const pile = state.tableau[col];
      if (pile.length === 0) continue;
      const topIdx = pile.length - 1;
      const top = pile[topIdx];
      if (canPlaceCodeOnFoundation(top, state.foundations) && isSafeFoundationMove(top, state.foundations)) {
        const suit = codeSuit(top);
        pile.pop();
        state.foundations[suit] += 1;
        if (pile.length > 0 && state.faceUpIdx[col] >= pile.length) {
          state.faceUpIdx[col] = pile.length - 1;
        } else if (pile.length === 0) {
          state.faceUpIdx[col] = 0;
        }
        state.moves.push({
          type: 'move',
          from: { zone: 'tableau', col, cardIndex: topIdx },
          to: { zone: 'foundation', index: suit },
        });
        progressed = true;
      }
    }
  }
}

/**
 * Checks whether the compact state can be trivially auto-completed to all 52 cards on foundations
 * and, if so, appends the finishing foundation moves and returns true.
 */
function tryFinishAutoComplete(state: CompactState): boolean {
  if (state.stock.length > 0 || state.waste.length > 0) return false;
  for (let col = 0; col < 7; col++) {
    if (state.tableau[col].length > 0 && state.faceUpIdx[col] > 0) {
      return false;
    }
  }

  let totalFound =
    state.foundations[0] + state.foundations[1] + state.foundations[2] + state.foundations[3];
  while (totalFound < 52) {
    let bestCol = -1;
    let bestRank = 99;
    for (let col = 0; col < 7; col++) {
      const pile = state.tableau[col];
      if (pile.length === 0) continue;
      const top = pile[pile.length - 1];
      if (canPlaceCodeOnFoundation(top, state.foundations)) {
        const r = codeRank(top);
        if (r < bestRank) {
          bestRank = r;
          bestCol = col;
        }
      }
    }
    if (bestCol < 0) return false;
    const pile = state.tableau[bestCol];
    const topIdx = pile.length - 1;
    const top = pile.pop()!;
    const suit = codeSuit(top);
    state.foundations[suit] += 1;
    totalFound += 1;
    state.moves.push({
      type: 'move',
      from: { zone: 'tableau', col: bestCol, cardIndex: topIdx },
      to: { zone: 'foundation', index: suit },
    });
  }
  return true;
}

function stateHash(s: CompactState): string {
  // Include foundations, tableau stacks (with faceUpIdx), and cyclic stock/waste composition
  let h = `${s.foundations[0]},${s.foundations[1]},${s.foundations[2]},${s.foundations[3]}|`;
  for (let col = 0; col < 7; col++) {
    const pile = s.tableau[col];
    h += `${s.faceUpIdx[col]}:${pile.join(',')};`;
  }
  // Normalize stock/waste into canonical cycle order (order of cards remaining in cycle)
  // Because Turn-1 allows unlimited passes, any cyclic rotation of (waste + reversed stock) is equivalent
  // for reachability, though exact current waste top doesn't restrict which card we can draw next.
  const cycle: number[] = [];
  for (let i = 0; i < s.waste.length; i++) cycle.push(s.waste[i]);
  for (let i = s.stock.length - 1; i >= 0; i--) cycle.push(s.stock[i]);
  h += `|${cycle.join(',')}`;
  return h;
}

function evaluateState(s: CompactState): number {
  const foundCount =
    s.foundations[0] + s.foundations[1] + s.foundations[2] + s.foundations[3];
  let hiddenCount = 0;
  let emptyCols = 0;
  let hasBlockedKing = false;

  for (let col = 0; col < 7; col++) {
    const pile = s.tableau[col];
    if (pile.length === 0) {
      emptyCols += 1;
    } else {
      hiddenCount += s.faceUpIdx[col];
      if (s.faceUpIdx[col] > 0 && codeRank(pile[s.faceUpIdx[col]]) === 13) {
        hasBlockedKing = true;
      }
    }
  }

  const remainingCycle = s.stock.length + s.waste.length;
  return (
    foundCount * 110 -
    hiddenCount * 95 -
    remainingCycle * 18 +
    (hasBlockedKing ? emptyCols * 30 : emptyCols * 8)
  );
}

/**
 * Enumerates every card in the stock+waste cycle along with the exact number of `drawFromStock`
 * calls required to put that card on top of `waste`.
 */
function getReachableCycleCards(
  stock: number[],
  waste: number[]
): Array<{ card: number; drawsNeeded: number }> {
  const result: Array<{ card: number; drawsNeeded: number }> = [];

  // 1. Current top of waste requires 0 draws
  if (waste.length > 0) {
    result.push({ card: waste[waste.length - 1], drawsNeeded: 0 });
  }

  // 2. Drawing through remaining stock (stock is popped from end)
  for (let step = 1; step <= stock.length; step++) {
    result.push({
      card: stock[stock.length - step],
      drawsNeeded: step,
    });
  }

  // 3. Recycling waste back into stock (1 draw to recycle), then drawing earlier waste cards
  if (waste.length > 1) {
    const recycleDraw = stock.length + 1;
    for (let i = 0; i < waste.length - 1; i++) {
      result.push({
        card: waste[i],
        drawsNeeded: recycleDraw + i + 1,
      });
    }
  }

  return result;
}

interface CandidateNext {
  state: CompactState;
  priority: number;
}

/**
 * Generates high-value legal successor states from `state`.
 */
function generateSuccessors(state: CompactState): CandidateNext[] {
  const out: CandidateNext[] = [];

  // 1. Tableau top card -> foundation (for non-auto-moved cards, e.g. rank >= 3)
  for (let col = 0; col < 7; col++) {
    const pile = state.tableau[col];
    if (pile.length === 0) continue;
    const topIdx = pile.length - 1;
    const top = pile[topIdx];
    if (canPlaceCodeOnFoundation(top, state.foundations)) {
      const next = cloneCompactState(state);
      const suit = codeSuit(top);
      next.tableau[col].pop();
      next.foundations[suit] += 1;
      const revealedHidden = next.tableau[col].length > 0 && next.faceUpIdx[col] >= next.tableau[col].length;
      if (revealedHidden) {
        next.faceUpIdx[col] = next.tableau[col].length - 1;
      } else if (next.tableau[col].length === 0) {
        next.faceUpIdx[col] = 0;
      }
      next.moves.push({
        type: 'move',
        from: { zone: 'tableau', col, cardIndex: topIdx },
        to: { zone: 'foundation', index: suit },
      });
      applySafeTableauAutoMoves(next);
      out.push({
        state: next,
        priority: evaluateState(next) + (revealedHidden ? 90 : 40),
      });
    }
  }

  // 2. Tableau -> Tableau moves (full face-up stack moves, plus purposeful splits that expose a foundation card)
  for (let col = 0; col < 7; col++) {
    const pile = state.tableau[col];
    if (pile.length === 0) continue;
    const startIdx = state.faceUpIdx[col];

    // 2a. Full face-up run move (reveals a hidden card OR vacates a column for a waiting King)
    const lead = pile[startIdx];
    const revealsHidden = startIdx > 0;
    for (let dst = 0; dst < 7; dst++) {
      if (dst === col) continue;
      // Never move a King from an already empty-base column to another empty column
      if (codeRank(lead) === 13 && startIdx === 0 && state.tableau[dst].length === 0) {
        continue;
      }
      // If not revealing a hidden card and moving to a non-empty column, only move if it frees an empty column
      // (startIdx === 0, which is always true when not revealing hidden!)
      if (!canPlaceCodeOnTableau(lead, state.tableau[dst])) continue;

      const next = cloneCompactState(state);
      const moved = next.tableau[col].splice(startIdx);
      next.tableau[dst].push(...moved);
      if (next.tableau[col].length > 0 && next.faceUpIdx[col] >= next.tableau[col].length) {
        next.faceUpIdx[col] = next.tableau[col].length - 1;
      } else if (next.tableau[col].length === 0) {
        next.faceUpIdx[col] = 0;
      }
      next.moves.push({
        type: 'move',
        from: { zone: 'tableau', col, cardIndex: startIdx },
        to: { zone: 'tableau', col: dst },
      });
      applySafeTableauAutoMoves(next);
      out.push({
        state: next,
        priority: evaluateState(next) + (revealsHidden ? 120 : 25),
      });
    }

    // 2b. Partial stack split when the card immediately above the split can move straight to a foundation
    //     OR can receive another column's top face-up run to uncover a hidden card
    for (let splitIdx = startIdx + 1; splitIdx < pile.length; splitIdx++) {
      const exposedBelow = pile[splitIdx - 1];
      const exposedToFoundation = canPlaceCodeOnFoundation(exposedBelow, state.foundations);

      let enablesHiddenReveal = false;
      if (!exposedToFoundation) {
        for (let otherCol = 0; otherCol < 7; otherCol++) {
          if (otherCol === col) continue;
          const otherStart = state.faceUpIdx[otherCol];
          if (otherStart <= 0 || state.tableau[otherCol].length === 0) continue;
          const otherLead = state.tableau[otherCol][otherStart];
          if (
            isRedCode(otherLead) !== isRedCode(exposedBelow) &&
            codeRank(otherLead) === codeRank(exposedBelow) - 1
          ) {
            enablesHiddenReveal = true;
            break;
          }
        }
      }

      if (!exposedToFoundation && !enablesHiddenReveal) continue;
      const splitLead = pile[splitIdx];
      for (let dst = 0; dst < 7; dst++) {
        if (dst === col) continue;
        if (!canPlaceCodeOnTableau(splitLead, state.tableau[dst])) continue;
        const next = cloneCompactState(state);
        const moved = next.tableau[col].splice(splitIdx);
        next.tableau[dst].push(...moved);
        next.moves.push({
          type: 'move',
          from: { zone: 'tableau', col, cardIndex: splitIdx },
          to: { zone: 'tableau', col: dst },
        });
        if (exposedToFoundation) {
          // Immediately promote the newly exposed card to foundation
          const suit = codeSuit(exposedBelow);
          const expIdx = next.tableau[col].length - 1;
          next.tableau[col].pop();
          next.foundations[suit] += 1;
          if (next.tableau[col].length > 0 && next.faceUpIdx[col] >= next.tableau[col].length) {
            next.faceUpIdx[col] = next.tableau[col].length - 1;
          } else if (next.tableau[col].length === 0) {
            next.faceUpIdx[col] = 0;
          }
          next.moves.push({
            type: 'move',
            from: { zone: 'tableau', col, cardIndex: expIdx },
            to: { zone: 'foundation', index: suit },
          });
        }
        applySafeTableauAutoMoves(next);
        out.push({
          state: next,
          priority: evaluateState(next) + (exposedToFoundation ? 75 : 45),
        });
      }
    }
  }

  // 3. Playable cards from the stock/waste cycle -> foundation or tableau
  const reachable = getReachableCycleCards(state.stock, state.waste);
  for (const { card, drawsNeeded } of reachable) {
    // 3a. Cycle card -> foundation
    if (canPlaceCodeOnFoundation(card, state.foundations)) {
      const next = cloneCompactState(state);
      applyDrawsInPlace(next, drawsNeeded);
      const popped = next.waste.pop()!;
      const suit = codeSuit(popped);
      next.foundations[suit] += 1;
      next.moves.push({
        type: 'move',
        from: { zone: 'waste' },
        to: { zone: 'foundation', index: suit },
      });
      applySafeTableauAutoMoves(next);
      out.push({
        state: next,
        priority: evaluateState(next) + (isSafeFoundationMove(card, state.foundations) ? 105 : 55),
      });
    }

    // 3b. Cycle card -> tableau
    let placedKingOnEmpty = false;
    for (let dst = 0; dst < 7; dst++) {
      if (!canPlaceCodeOnTableau(card, state.tableau[dst])) continue;
      if (state.tableau[dst].length === 0) {
        if (placedKingOnEmpty) continue;
        placedKingOnEmpty = true;
      }
      const next = cloneCompactState(state);
      applyDrawsInPlace(next, drawsNeeded);
      const popped = next.waste.pop()!;
      next.tableau[dst].push(popped);
      next.moves.push({
        type: 'move',
        from: { zone: 'waste' },
        to: { zone: 'tableau', col: dst },
      });
      applySafeTableauAutoMoves(next);
      out.push({
        state: next,
        priority: evaluateState(next) + 15,
      });
    }
  }

  return out;
}

function runKlondikeSolver(
  initial: CompactState,
  maxExpandedStates: number
): SolverMove[] | null {
  applySafeTableauAutoMoves(initial);
  if (tryFinishAutoComplete(initial)) {
    return initial.moves;
  }

  const visited = new Set<string>();
  visited.add(stateHash(initial));

  // Best-first search with bounded frontier so high-progress branches are explored first
  let frontier: CandidateNext[] = [{ state: initial, priority: evaluateState(initial) }];
  let expanded = 0;

  while (frontier.length > 0 && expanded < maxExpandedStates) {
    const current = frontier.shift()!;
    expanded += 1;

    const children = generateSuccessors(current.state);
    for (const child of children) {
      if (tryFinishAutoComplete(child.state)) {
        return child.state.moves;
      }
      const key = stateHash(child.state);
      if (visited.has(key)) continue;
      visited.add(key);
      frontier.push(child);
    }

    if (frontier.length > 1) {
      frontier.sort((a, b) => b.priority - a.priority);
      if (frontier.length > 260) {
        frontier = frontier.slice(0, 260);
      }
    }
  }

  return null;
}

/**
 * Attempts to solve a dealt Klondike Turn-1 layout within `maxExpandedStates`.
 * Returns the exact sequence of legal moves reaching 52/52 on foundations if solvable,
 * or `null` if no solution was found within the search budget.
 */
export function solveSolitaireDeal(
  tableau: [
    SolitaireCard[],
    SolitaireCard[],
    SolitaireCard[],
    SolitaireCard[],
    SolitaireCard[],
    SolitaireCard[],
    SolitaireCard[],
  ],
  stock: SolitaireCard[],
  maxExpandedStates = 900
): SolverMove[] | null {
  const initial: CompactState = {
    stock: stock.map(cardToCode),
    waste: [],
    foundations: [0, 0, 0, 0],
    tableau: [
      tableau[0].map(cardToCode),
      tableau[1].map(cardToCode),
      tableau[2].map(cardToCode),
      tableau[3].map(cardToCode),
      tableau[4].map(cardToCode),
      tableau[5].map(cardToCode),
      tableau[6].map(cardToCode),
    ],
    faceUpIdx: [
      Math.max(0, tableau[0].length - 1),
      Math.max(0, tableau[1].length - 1),
      Math.max(0, tableau[2].length - 1),
      Math.max(0, tableau[3].length - 1),
      Math.max(0, tableau[4].length - 1),
      Math.max(0, tableau[5].length - 1),
      Math.max(0, tableau[6].length - 1),
    ],
    moves: [],
  };

  return runKlondikeSolver(initial, maxExpandedStates);
}

/**
 * Attempts to solve any live mid-game Klondike snapshot (preserving foundations, waste, stock,
 * and hidden tableau cards) so the Hint button can guide the player along a genuine winning path.
 */
export function solveFromSnapshot(
  snapshot: SolitaireSnapshot,
  maxExpandedStates = 1200
): SolverMove[] | null {
  const faceUpForCol = (col: SolitaireCard[]): number => {
    if (col.length === 0) return 0;
    const idx = col.findIndex((c) => c.faceUp);
    return idx >= 0 ? idx : col.length - 1;
  };

  const initial: CompactState = {
    stock: snapshot.stock.map(cardToCode),
    waste: snapshot.waste.map(cardToCode),
    foundations: [
      snapshot.foundations[0].length,
      snapshot.foundations[1].length,
      snapshot.foundations[2].length,
      snapshot.foundations[3].length,
    ],
    tableau: [
      snapshot.tableau[0].map(cardToCode),
      snapshot.tableau[1].map(cardToCode),
      snapshot.tableau[2].map(cardToCode),
      snapshot.tableau[3].map(cardToCode),
      snapshot.tableau[4].map(cardToCode),
      snapshot.tableau[5].map(cardToCode),
      snapshot.tableau[6].map(cardToCode),
    ],
    faceUpIdx: [
      faceUpForCol(snapshot.tableau[0]),
      faceUpForCol(snapshot.tableau[1]),
      faceUpForCol(snapshot.tableau[2]),
      faceUpForCol(snapshot.tableau[3]),
      faceUpForCol(snapshot.tableau[4]),
      faceUpForCol(snapshot.tableau[5]),
      faceUpForCol(snapshot.tableau[6]),
    ],
    moves: [],
  };

  return runKlondikeSolver(initial, maxExpandedStates);
}

/**
 * Deterministic Mulberry32 PRNG so every seed maps cleanly and reproducibly to a solvable deal.
 */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Constructive guaranteed-solvable fallback layout (used only if random+solver attempts
 * ever exhaust their retry budget). Builds a valid 52-card deal where every card can be
 * cleanly cascaded to foundations in Turn-1 Klondike.
 */
export function buildGuaranteedFallbackDeck(rng: () => number): SolitaireCard[] {
  // Shuffle suit order while preserving Ace-low / King-high accessibility across tableau + stock
  const suitOrder = [...SUIT_LIST];
  for (let i = suitOrder.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = suitOrder[i];
    suitOrder[i] = suitOrder[j];
    suitOrder[j] = tmp;
  }

  // Place higher ranks deeper in tableau columns and lower ranks near the tops & in stock,
  // guaranteeing an unobstructed cascade from Ace -> King across all 4 suits.
  const ordered: SolitaireCard[] = [];
  for (let rank = 13; rank >= 1; rank--) {
    for (const suit of suitOrder) {
      ordered.push({
        id: `${suit}-${rank}`,
        suit,
        rank: rank as SolitaireRank,
        faceUp: false,
      });
    }
  }

  // Deal order: columns 0..6 take 1,2,3,4,5,6,7 cards (28 total), stock takes remaining 24.
  // Re-index so bottom-most (hidden) tableau slots receive highest ranks (K..7) and exposed
  // tableau tops + stock receive Aces..6s.
  const tableauCols: SolitaireCard[][] = [[], [], [], [], [], [], []];
  let idx = 0;
  // Fill row-by-row from deepest hidden rows (row 0) upward so lower rows hold Kings/Queens
  for (let row = 0; row < 7; row++) {
    for (let col = row; col < 7; col++) {
      tableauCols[col].push(ordered[idx++]);
    }
  }

  const deck: SolitaireCard[] = [];
  for (let col = 0; col < 7; col++) {
    for (const card of tableauCols[col]) {
      deck.push(card);
    }
  }
  while (idx < ordered.length) {
    deck.push(ordered[idx++]);
  }
  return deck;
}
