import { DINO_MEMORY_SPECIES } from './species';
import {
  MEMORY_DIFFICULTIES,
  type MemoryCard,
  type MemoryDifficultyId,
  type MemoryGameState,
  type MemoryScoreBreakdown,
} from './types';

function createRng(seed?: number): () => number {
  if (typeof seed !== 'number' || !Number.isFinite(seed)) {
    return () => Math.random();
  }
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleArray<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createMemoryGame(
  difficulty: MemoryDifficultyId = 'medium',
  seed?: number
): MemoryGameState {
  const cfg = MEMORY_DIFFICULTIES[difficulty];
  const rng = createRng(seed);
  const chosenSpecies = shuffleArray(DINO_MEMORY_SPECIES, rng).slice(0, cfg.pairCount);

  const rawPairs: Array<{ speciesId: string; copy: 0 | 1 }> = [];
  for (const sp of chosenSpecies) {
    rawPairs.push({ speciesId: sp.id, copy: 0 });
    rawPairs.push({ speciesId: sp.id, copy: 1 });
  }

  const shuffled = shuffleArray(rawPairs, rng);
  const cards: MemoryCard[] = shuffled.map((entry, index) => ({
    uid: `${entry.speciesId}-${entry.copy}-${index}`,
    speciesId: entry.speciesId,
    index,
    isMatched: false,
  }));

  return {
    difficulty,
    cards,
    openIndices: [],
    matchedPairs: 0,
    totalPairs: cfg.pairCount,
    moves: 0,
    misses: 0,
    streak: 0,
    bestStreak: 0,
    matchPoints: 0,
    comboPoints: 0,
    hintsUsed: 0,
    hintPenaltyTotal: 0,
    score: 0,
    lastEvent: null,
  };
}

export function isMemoryGameWon(state: MemoryGameState): boolean {
  return state.matchedPairs >= state.totalPairs && state.totalPairs > 0;
}

/**
 * Closes currently open mismatched pair (if any).
 */
export function clearMismatchedOpenCards(state: MemoryGameState): MemoryGameState {
  if (state.openIndices.length !== 2) return state;
  return {
    ...state,
    openIndices: [],
  };
}

/**
 * Flips a card at `index`.
 * Supports quick-flip: if 2 mismatched cards are currently face-up waiting to close,
 * clicking a new face-down card immediately closes them and opens the clicked card.
 */
export function flipMemoryCard(state: MemoryGameState, index: number): MemoryGameState {
  if (index < 0 || index >= state.cards.length) return state;
  if (isMemoryGameWon(state)) return state;

  const target = state.cards[index];
  if (target.isMatched) return state;

  // If two mismatched cards are open, clicking a third face-down card quick-closes them and starts the next move.
  if (state.openIndices.length === 2) {
    if (state.openIndices.includes(index)) {
      return state;
    }
    return {
      ...state,
      openIndices: [index],
      lastEvent: null,
    };
  }

  // Ignore clicking the already-open first card
  if (state.openIndices.length === 1 && state.openIndices[0] === index) {
    return state;
  }

  // First card of a move
  if (state.openIndices.length === 0) {
    return {
      ...state,
      openIndices: [index],
      lastEvent: null,
    };
  }

  // Second card of a move — evaluate match vs mismatch
  const firstIdx = state.openIndices[0];
  const firstCard = state.cards[firstIdx];
  const cfg = MEMORY_DIFFICULTIES[state.difficulty];
  const nextMoves = state.moves + 1;

  if (firstCard.speciesId === target.speciesId) {
    const nextStreak = state.streak + 1;
    const nextBestStreak = Math.max(state.bestStreak, nextStreak);
    const pairGain = cfg.basePairScore;
    const comboGain = nextStreak > 1 ? (nextStreak - 1) * cfg.comboStepScore : 0;
    const nextMatchPoints = state.matchPoints + pairGain;
    const nextComboPoints = state.comboPoints + comboGain;
    const nextScore = Math.max(0, nextMatchPoints + nextComboPoints - state.hintPenaltyTotal);

    const nextCards = state.cards.map((card, i) =>
      i === firstIdx || i === index ? { ...card, isMatched: true } : card
    );

    return {
      ...state,
      cards: nextCards,
      openIndices: [],
      matchedPairs: state.matchedPairs + 1,
      moves: nextMoves,
      streak: nextStreak,
      bestStreak: nextBestStreak,
      matchPoints: nextMatchPoints,
      comboPoints: nextComboPoints,
      score: nextScore,
      lastEvent: {
        type: 'match',
        speciesId: target.speciesId,
        pointsDelta: pairGain + comboGain,
        streakAfter: nextStreak,
        cardIndices: [firstIdx, index],
      },
    };
  }

  // Mismatch
  return {
    ...state,
    openIndices: [firstIdx, index],
    moves: nextMoves,
    misses: state.misses + 1,
    streak: 0,
    lastEvent: {
      type: 'mismatch',
      speciesId: target.speciesId,
      pointsDelta: 0,
      streakAfter: 0,
      cardIndices: [firstIdx, index],
    },
  };
}

/**
 * Finds one unmatched pair to subtly illuminate when the player uses a hint.
 * If the player already has 1 card open, prefers hinting its exact twin!
 */
export function findHintPairIndices(state: MemoryGameState): [number, number] | null {
  if (isMemoryGameWon(state)) return null;

  if (state.openIndices.length === 1) {
    const openIdx = state.openIndices[0];
    const openCard = state.cards[openIdx];
    const twin = state.cards.find(
      (c) => !c.isMatched && c.index !== openIdx && c.speciesId === openCard.speciesId
    );
    if (twin) {
      return [openIdx, twin.index];
    }
  }

  const firstSeen = new Map<string, number>();
  for (const card of state.cards) {
    if (card.isMatched) continue;
    const prev = firstSeen.get(card.speciesId);
    if (prev !== undefined) {
      return [prev, card.index];
    }
    firstSeen.set(card.speciesId, card.index);
  }
  return null;
}

export function applyHintPenalty(state: MemoryGameState): MemoryGameState {
  const cfg = MEMORY_DIFFICULTIES[state.difficulty];
  const nextPenalty = state.hintPenaltyTotal + cfg.hintPenalty;
  return {
    ...state,
    hintsUsed: state.hintsUsed + 1,
    hintPenaltyTotal: nextPenalty,
    score: Math.max(0, state.matchPoints + state.comboPoints - nextPenalty),
  };
}

/**
 * Computes the complete final score breakdown when all pairs are matched.
 */
export function calculateFinalScoreBreakdown(
  state: MemoryGameState,
  elapsedSec: number
): MemoryScoreBreakdown {
  const cfg = MEMORY_DIFFICULTIES[state.difficulty];
  const safeMoves = Math.max(state.totalPairs, state.moves);
  const accuracyRatio = Math.min(1, state.totalPairs / safeMoves);
  const accuracyPercent = Math.round(accuracyRatio * 100);

  // Accuracy bonus rewards low miss counts (scales steeply near 100%)
  const accuracyBonus = Math.round(cfg.maxAccuracyBonus * Math.pow(accuracyRatio, 1.5));

  // Speed bonus: full bonus at or under parSeconds, linearly decays to 0 at 3x parSeconds
  const safeElapsed = Math.max(1, elapsedSec);
  const maxBonusWindow = cfg.parSeconds * 3;
  const speedFactor =
    safeElapsed <= cfg.parSeconds
      ? 1
      : Math.max(0, 1 - (safeElapsed - cfg.parSeconds) / (maxBonusWindow - cfg.parSeconds));
  const speedBonus = Math.round(cfg.maxSpeedBonus * speedFactor);

  const totalScore = Math.max(
    0,
    state.matchPoints + state.comboPoints + accuracyBonus + speedBonus - state.hintPenaltyTotal
  );

  return {
    matchPoints: state.matchPoints,
    comboPoints: state.comboPoints,
    accuracyBonus,
    speedBonus,
    hintPenaltyTotal: state.hintPenaltyTotal,
    totalScore,
    accuracyPercent,
  };
}
