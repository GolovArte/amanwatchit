import {
  SUIT_LIST,
  getCardColor,
  type PileLocation,
  type SolitaireCard,
  type SolitaireGameState,
  type SolitaireHint,
  type SolitaireHintResult,
  type SolitaireRank,
  type SolitaireSnapshot,
  type SolitaireSuit,
} from './types';
import {
  buildGuaranteedFallbackDeck,
  createSeededRng,
  solveFromSnapshot,
  solveSolitaireDeal,
} from './solver';

export const SCORE_FOUNDATION = 50;
export const SCORE_REVEAL_TABLEAU = 25;
export const SCORE_WASTE_TO_TABLEAU = 15;
export const SCORE_VICTORY_BONUS = 500;
export const MAX_HISTORY_DEPTH = 60;

function cloneCards(cards: SolitaireCard[]): SolitaireCard[] {
  return cards.map((c) => ({ ...c }));
}

function takeSnapshot(state: SolitaireSnapshot): SolitaireSnapshot {
  return {
    stock: cloneCards(state.stock),
    waste: cloneCards(state.waste),
    foundations: [
      cloneCards(state.foundations[0]),
      cloneCards(state.foundations[1]),
      cloneCards(state.foundations[2]),
      cloneCards(state.foundations[3]),
    ],
    tableau: [
      cloneCards(state.tableau[0]),
      cloneCards(state.tableau[1]),
      cloneCards(state.tableau[2]),
      cloneCards(state.tableau[3]),
      cloneCards(state.tableau[4]),
      cloneCards(state.tableau[5]),
      cloneCards(state.tableau[6]),
    ],
    score: state.score,
    moves: state.moves,
    scoredEvents: [...state.scoredEvents],
  };
}

function pushHistory(state: SolitaireGameState): SolitaireSnapshot[] {
  const nextHistory = [...state.history, takeSnapshot(state)];
  if (nextHistory.length > MAX_HISTORY_DEPTH) {
    return nextHistory.slice(nextHistory.length - MAX_HISTORY_DEPTH);
  }
  return nextHistory;
}

export function createDeck(): SolitaireCard[] {
  const deck: SolitaireCard[] = [];
  for (const suit of SUIT_LIST) {
    for (let r = 1; r <= 13; r++) {
      const rank = r as SolitaireRank;
      deck.push({
        id: `${suit}-${rank}`,
        suit,
        rank,
        faceUp: false,
      });
    }
  }
  return deck;
}

export function shuffleDeck(
  deck: SolitaireCard[],
  rng: () => number = Math.random
): SolitaireCard[] {
  const arr = cloneCards(deck);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function dealDeckIntoState(deck: SolitaireCard[]): SolitaireGameState {
  const tableau: SolitaireGameState['tableau'] = [[], [], [], [], [], [], []];

  let cursor = 0;
  for (let col = 0; col < 7; col++) {
    for (let row = 0; row <= col; row++) {
      const card = { ...deck[cursor++], faceUp: row === col };
      tableau[col].push(card);
    }
  }

  const stock = deck.slice(cursor).map((c) => ({ ...c, faceUp: false }));

  return {
    stock,
    waste: [],
    foundations: [[], [], [], []],
    tableau,
    score: 0,
    moves: 0,
    scoredEvents: [],
    history: [],
  };
}

const MAX_SOLVABLE_DEAL_ATTEMPTS = 40;

/**
 * Generates a Klondike Turn-1 deal that is mathematically verified solvable by the solver.
 * Optional `seed` makes the deal deterministic while still guaranteeing solvability for every seed.
 */
export function createInitialGame(seed?: number): SolitaireGameState {
  const baseSeed =
    seed !== undefined
      ? seed >>> 0
      : Math.floor(Math.random() * 0xffffffff) >>> 0;
  const rng = createSeededRng(baseSeed);
  const baseDeck = createDeck();

  for (let attempt = 0; attempt < MAX_SOLVABLE_DEAL_ATTEMPTS; attempt++) {
    const candidateDeck = shuffleDeck(baseDeck, rng);
    const candidateState = dealDeckIntoState(candidateDeck);
    if (solveSolitaireDeal(candidateState.tableau, candidateState.stock) !== null) {
      return candidateState;
    }
  }

  // Deterministic guaranteed-solvable fallback (statistically never needed under normal operation)
  const fallbackDeck = buildGuaranteedFallbackDeck(rng);
  return dealDeckIntoState(fallbackDeck);
}

export function canPlaceOnFoundation(
  card: SolitaireCard,
  foundationPile: SolitaireCard[],
  foundationIndex: number
): boolean {
  const expectedSuit: SolitaireSuit = SUIT_LIST[foundationIndex];
  if (card.suit !== expectedSuit) return false;
  if (foundationPile.length === 0) {
    return card.rank === 1;
  }
  const top = foundationPile[foundationPile.length - 1];
  return card.rank === top.rank + 1;
}

export function canPlaceOnTableau(
  movingCard: SolitaireCard,
  targetColumn: SolitaireCard[]
): boolean {
  if (targetColumn.length === 0) {
    return movingCard.rank === 13;
  }
  const top = targetColumn[targetColumn.length - 1];
  if (!top.faceUp) return false;
  return (
    getCardColor(movingCard.suit) !== getCardColor(top.suit) &&
    movingCard.rank === top.rank - 1
  );
}

export function getFoundationIndexForSuit(suit: SolitaireSuit): number {
  return SUIT_LIST.indexOf(suit);
}

export function isGameWon(state: SolitaireSnapshot): boolean {
  return state.foundations.every((pile) => pile.length === 13);
}

/**
 * True when all hidden cards on the tableau are revealed and stock/waste are empty,
 * so every remaining card can be safely cascaded to the 4 foundations automatically.
 */
export function canAutoComplete(state: SolitaireSnapshot): boolean {
  if (isGameWon(state)) return false;
  if (state.stock.length > 0 || state.waste.length > 0) return false;
  return state.tableau.every((col) => col.every((c) => c.faceUp));
}

export function calculateVictorySpeedBonus(elapsedSeconds: number): number {
  const capped = Math.max(0, Math.min(600, Math.floor(elapsedSeconds)));
  return Math.round(((600 - capped) / 600) * 300);
}

function awardOnce(
  scoredSet: Set<string>,
  eventKey: string,
  points: number
): number {
  if (scoredSet.has(eventKey)) return 0;
  scoredSet.add(eventKey);
  return points;
}

export function drawFromStock(state: SolitaireGameState): SolitaireGameState {
  if (state.stock.length === 0 && state.waste.length === 0) {
    return state;
  }

  const next = takeSnapshot(state);
  const history = pushHistory(state);

  if (next.stock.length > 0) {
    const drawn = next.stock.pop()!;
    drawn.faceUp = true;
    next.waste.push(drawn);
  } else {
    // Recycle waste back into stock in original draw order
    next.stock = next.waste.reverse().map((c) => ({ ...c, faceUp: false }));
    next.waste = [];
  }

  next.moves += 1;
  return { ...next, history };
}

export function getMovingCards(
  state: SolitaireSnapshot,
  from: PileLocation
): SolitaireCard[] {
  if (from.zone === 'waste') {
    if (state.waste.length === 0) return [];
    return [state.waste[state.waste.length - 1]];
  }
  if (from.zone === 'foundation') {
    const pile = state.foundations[from.index];
    if (!pile || pile.length === 0) return [];
    return [pile[pile.length - 1]];
  }
  const col = state.tableau[from.col];
  if (!col || from.cardIndex < 0 || from.cardIndex >= col.length) return [];
  const slice = col.slice(from.cardIndex);
  if (slice.length === 0 || !slice[0].faceUp) return [];
  return slice;
}

export function moveCards(
  state: SolitaireGameState,
  from: PileLocation,
  to: { zone: 'foundation'; index: number } | { zone: 'tableau'; col: number }
): SolitaireGameState | null {
  const moving = getMovingCards(state, from);
  if (moving.length === 0) return null;

  // Prevent no-op drops on same pile
  if (from.zone === 'tableau' && to.zone === 'tableau' && from.col === to.col) {
    return null;
  }
  if (from.zone === 'foundation' && to.zone === 'foundation' && from.index === to.index) {
    return null;
  }

  if (to.zone === 'foundation') {
    if (moving.length !== 1) return null;
    if (!canPlaceOnFoundation(moving[0], state.foundations[to.index], to.index)) {
      return null;
    }
  } else {
    if (!canPlaceOnTableau(moving[0], state.tableau[to.col])) {
      return null;
    }
  }

  const next = takeSnapshot(state);
  const history = pushHistory(state);
  const scoredSet = new Set<string>(next.scoredEvents);
  let deltaScore = 0;

  // Remove from source
  let extracted: SolitaireCard[] = [];
  if (from.zone === 'waste') {
    extracted = [next.waste.pop()!];
  } else if (from.zone === 'foundation') {
    extracted = [next.foundations[from.index].pop()!];
  } else {
    extracted = next.tableau[from.col].splice(from.cardIndex);
    const remainingCol = next.tableau[from.col];
    if (remainingCol.length > 0 && !remainingCol[remainingCol.length - 1].faceUp) {
      const revealed = remainingCol[remainingCol.length - 1];
      revealed.faceUp = true;
      deltaScore += awardOnce(scoredSet, `reveal:${revealed.id}`, SCORE_REVEAL_TABLEAU);
    }
  }

  // Place onto destination
  if (to.zone === 'foundation') {
    next.foundations[to.index].push(extracted[0]);
    deltaScore += awardOnce(scoredSet, `foundation:${extracted[0].id}`, SCORE_FOUNDATION);
  } else {
    next.tableau[to.col].push(...extracted);
    if (from.zone === 'waste') {
      deltaScore += awardOnce(scoredSet, `waste:${extracted[0].id}`, SCORE_WASTE_TO_TABLEAU);
    }
  }

  next.score += deltaScore;
  next.moves += 1;
  next.scoredEvents = Array.from(scoredSet);

  return { ...next, history };
}

/**
 * Attempts to send a single exposed card directly to its matching foundation pile.
 */
export function tryAutoMoveToFoundation(
  state: SolitaireGameState,
  from: PileLocation
): SolitaireGameState | null {
  const moving = getMovingCards(state, from);
  if (moving.length !== 1) return null;
  const targetIdx = getFoundationIndexForSuit(moving[0].suit);
  if (targetIdx < 0) return null;
  return moveCards(state, from, { zone: 'foundation', index: targetIdx });
}

/**
 * Performs one step of auto-complete by moving the lowest available exposed card
 * onto its foundation pile.
 */
export function stepAutoComplete(state: SolitaireGameState): SolitaireGameState | null {
  let bestCol = -1;
  let bestRank = 99;

  for (let col = 0; col < 7; col++) {
    const pile = state.tableau[col];
    if (pile.length === 0) continue;
    const top = pile[pile.length - 1];
    const fIdx = getFoundationIndexForSuit(top.suit);
    if (canPlaceOnFoundation(top, state.foundations[fIdx], fIdx) && top.rank < bestRank) {
      bestRank = top.rank;
      bestCol = col;
    }
  }

  if (bestCol < 0) return null;
  const topIndex = state.tableau[bestCol].length - 1;
  const fIdx = getFoundationIndexForSuit(state.tableau[bestCol][topIndex].suit);
  return moveCards(
    state,
    { zone: 'tableau', col: bestCol, cardIndex: topIndex },
    { zone: 'foundation', index: fIdx }
  );
}

export function undoLastMove(state: SolitaireGameState): SolitaireGameState {
  if (state.history.length === 0) return state;
  const prev = state.history[state.history.length - 1];
  return {
    ...takeSnapshot(prev),
    history: state.history.slice(0, -1),
  };
}

function canCardBePlayedAnywhere(state: SolitaireSnapshot, card: SolitaireCard): boolean {
  const fIdx = getFoundationIndexForSuit(card.suit);
  if (fIdx >= 0 && canPlaceOnFoundation(card, state.foundations[fIdx], fIdx)) {
    return true;
  }
  for (let dst = 0; dst < 7; dst++) {
    if (canPlaceOnTableau(card, state.tableau[dst])) {
      return true;
    }
  }
  return false;
}

/**
 * Finds the best helpful, non-looping hint for the current board:
 * 1. First queries the Klondike solver from the exact live snapshot so hints follow a real
 *    winning move sequence (including partial stack splits and exact stock draws).
 * 2. Falls back to strictly productive legal moves (never ping-ponging stacks or cycling
 *    an unplayable stock pile in an infinite circle).
 */
export function findBestHintResult(state: SolitaireSnapshot): SolitaireHintResult {
  if (isGameWon(state)) {
    return { type: 'no_moves' };
  }

  // 1. Solver-guided winning move from the exact current position
  const winningPlan = solveFromSnapshot(state, 1200);
  if (winningPlan && winningPlan.length > 0) {
    const firstStep = winningPlan[0];
    if (firstStep.type === 'move') {
      return {
        type: 'move',
        move: {
          from: firstStep.from,
          to: firstStep.to,
        },
      };
    }
    return {
      type: 'draw',
      drawsNeeded: firstStep.count,
    };
  }

  // 2. Fallback heuristic: only strictly productive moves (no pointless shuffling)

  // 2a. Any exposed tableau card to foundation
  for (let col = 0; col < 7; col++) {
    const pile = state.tableau[col];
    if (pile.length === 0) continue;
    const topIdx = pile.length - 1;
    const top = pile[topIdx];
    const fIdx = getFoundationIndexForSuit(top.suit);
    if (canPlaceOnFoundation(top, state.foundations[fIdx], fIdx)) {
      return {
        type: 'move',
        move: {
          from: { zone: 'tableau', col, cardIndex: topIdx },
          to: { zone: 'foundation', index: fIdx },
        },
      };
    }
  }

  // 2b. Top waste card to foundation
  if (state.waste.length > 0) {
    const top = state.waste[state.waste.length - 1];
    const fIdx = getFoundationIndexForSuit(top.suit);
    if (canPlaceOnFoundation(top, state.foundations[fIdx], fIdx)) {
      return {
        type: 'move',
        move: {
          from: { zone: 'waste' },
          to: { zone: 'foundation', index: fIdx },
        },
      };
    }
  }

  // 2c. Full face-up tableau stack move that reveals a face-down card
  for (let col = 0; col < 7; col++) {
    const pile = state.tableau[col];
    const firstFaceUp = pile.findIndex((c) => c.faceUp);
    if (firstFaceUp <= 0) continue;
    const lead = pile[firstFaceUp];
    for (let dst = 0; dst < 7; dst++) {
      if (dst === col) continue;
      if (canPlaceOnTableau(lead, state.tableau[dst])) {
        return {
          type: 'move',
          move: {
            from: { zone: 'tableau', col, cardIndex: firstFaceUp },
            to: { zone: 'tableau', col: dst },
          },
        };
      }
    }
  }

  // 2d. Partial tableau split that exposes a card ready for foundation
  for (let col = 0; col < 7; col++) {
    const pile = state.tableau[col];
    const firstFaceUp = pile.findIndex((c) => c.faceUp);
    if (firstFaceUp < 0) continue;
    for (let splitIdx = firstFaceUp + 1; splitIdx < pile.length; splitIdx++) {
      const below = pile[splitIdx - 1];
      const fIdx = getFoundationIndexForSuit(below.suit);
      if (!canPlaceOnFoundation(below, state.foundations[fIdx], fIdx)) continue;
      const splitLead = pile[splitIdx];
      for (let dst = 0; dst < 7; dst++) {
        if (dst === col) continue;
        if (canPlaceOnTableau(splitLead, state.tableau[dst])) {
          return {
            type: 'move',
            move: {
              from: { zone: 'tableau', col, cardIndex: splitIdx },
              to: { zone: 'tableau', col: dst },
            },
          };
        }
      }
    }
  }

  // 2e. Clear a non-King base column ONLY if a King is actually waiting to take that empty spot
  const hasWaitingKing =
    state.tableau.some((col) => {
      const idx = col.findIndex((c) => c.faceUp);
      return idx > 0 && col[idx].rank === 13;
    }) ||
    state.stock.some((c) => c.rank === 13) ||
    state.waste.some((c) => c.rank === 13);

  if (hasWaitingKing) {
    for (let col = 0; col < 7; col++) {
      const pile = state.tableau[col];
      if (pile.length === 0 || !pile[0].faceUp || pile[0].rank === 13) continue;
      for (let dst = 0; dst < 7; dst++) {
        if (dst === col || state.tableau[dst].length === 0) continue;
        if (canPlaceOnTableau(pile[0], state.tableau[dst])) {
          return {
            type: 'move',
            move: {
              from: { zone: 'tableau', col, cardIndex: 0 },
              to: { zone: 'tableau', col: dst },
            },
          };
        }
      }
    }
  }

  // 2f. Waste top card onto tableau
  if (state.waste.length > 0) {
    const top = state.waste[state.waste.length - 1];
    for (let dst = 0; dst < 7; dst++) {
      if (canPlaceOnTableau(top, state.tableau[dst])) {
        return {
          type: 'move',
          move: {
            from: { zone: 'waste' },
            to: { zone: 'tableau', col: dst },
          },
        };
      }
    }
  }

  // 2g. Only recommend drawing from stock if at least one card in stock/waste can actually be played!
  for (let step = 1; step <= state.stock.length; step++) {
    const card = state.stock[state.stock.length - step];
    if (canCardBePlayedAnywhere(state, card)) {
      return { type: 'draw', drawsNeeded: step };
    }
  }
  if (state.waste.length > 1) {
    const recycleStep = state.stock.length + 1;
    for (let i = 0; i < state.waste.length - 1; i++) {
      if (canCardBePlayedAnywhere(state, state.waste[i])) {
        return { type: 'draw', drawsNeeded: recycleStep + i + 1 };
      }
    }
  }

  return { type: 'no_moves' };
}

/**
 * Convenience wrapper returning the highlighted move (or null when a stock draw or no moves apply).
 */
export function findBestHint(state: SolitaireSnapshot): SolitaireHint | null {
  const res = findBestHintResult(state);
  return res.type === 'move' ? res.move : null;
}
