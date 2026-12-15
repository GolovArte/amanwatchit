import { describe, expect, it } from 'vitest';
import {
  applyHintPenalty,
  calculateFinalScoreBreakdown,
  clearMismatchedOpenCards,
  createMemoryGame,
  findHintPairIndices,
  flipMemoryCard,
  isMemoryGameWon,
} from '../src/features/minigames/games/memory/engine.ts';
import { DINO_MEMORY_SPECIES } from '../src/features/minigames/games/memory/species.ts';
import { MEMORY_DIFFICULTIES } from '../src/features/minigames/games/memory/types.ts';

describe('Dino Memory (Найди пару) engine', () => {
  it('provides at least 12 distinct dinosaur species and valid pair layouts for all 3 difficulties', () => {
    const uniqueIds = new Set(DINO_MEMORY_SPECIES.map((s) => s.id));
    expect(uniqueIds.size).toBe(DINO_MEMORY_SPECIES.length);
    expect(DINO_MEMORY_SPECIES.length).toBeGreaterThanOrEqual(12);

    for (const diff of ['easy', 'medium', 'hard'] as const) {
      const cfg = MEMORY_DIFFICULTIES[diff];
      const state = createMemoryGame(diff, 12345);
      expect(state.cards).toHaveLength(cfg.pairCount * 2);
      expect(state.totalPairs).toBe(cfg.pairCount);

      const counts = new Map<string, number>();
      for (const card of state.cards) {
        counts.set(card.speciesId, (counts.get(card.speciesId) ?? 0) + 1);
      }
      expect(counts.size).toBe(cfg.pairCount);
      for (const count of counts.values()) {
        expect(count).toBe(2);
      }
    }
  });

  it('tracks matches, streak combo bonuses, mismatches, and quick-flip transitions cleanly', () => {
    let state = createMemoryGame('easy', 777);

    // Find two non-matching indices and trigger a mismatch
    const first = state.cards[0];
    const nonTwin = state.cards.find((c) => c.speciesId !== first.speciesId)!;
    const thirdCard = state.cards.find(
      (c) => c.index !== first.index && c.index !== nonTwin.index
    )!;

    state = flipMemoryCard(state, first.index);
    expect(state.openIndices).toEqual([first.index]);

    state = flipMemoryCard(state, nonTwin.index);
    expect(state.openIndices).toEqual([first.index, nonTwin.index]);
    expect(state.moves).toBe(1);
    expect(state.misses).toBe(1);
    expect(state.streak).toBe(0);
    expect(state.lastEvent?.type).toBe('mismatch');

    // Quick-flip a third card immediately closes the mismatched pair and opens the third card
    const quickFlipped = flipMemoryCard(state, thirdCard.index);
    expect(quickFlipped.openIndices).toEqual([thirdCard.index]);
    expect(quickFlipped.lastEvent).toBeNull();

    // Clearing mismatches explicitly also empties openIndices
    state = clearMismatchedOpenCards(state);
    expect(state.openIndices).toEqual([]);

    // Now match every remaining pair in order and verify victory + streak combo points
    const pairsBySpecies = new Map<string, number[]>();
    for (const card of state.cards) {
      const list = pairsBySpecies.get(card.speciesId) ?? [];
      list.push(card.index);
      pairsBySpecies.set(card.speciesId, list);
    }

    for (const [idxA, idxB] of pairsBySpecies.values()) {
      state = flipMemoryCard(state, idxA);
      state = flipMemoryCard(state, idxB);
      expect(state.lastEvent?.type).toBe('match');
    }

    expect(isMemoryGameWon(state)).toBe(true);
    expect(state.matchedPairs).toBe(6);
    expect(state.bestStreak).toBe(6);
    expect(state.comboPoints).toBeGreaterThan(0);

    const breakdown = calculateFinalScoreBreakdown(state, 20);
    expect(breakdown.totalScore).toBeGreaterThan(state.matchPoints);
    expect(breakdown.speedBonus).toBe(MEMORY_DIFFICULTIES.easy.maxSpeedBonus);
    expect(breakdown.accuracyPercent).toBeLessThan(100);
  });

  it('hints the exact twin when one card is already open and applies hint penalty safely', () => {
    let state = createMemoryGame('medium', 42);
    state = flipMemoryCard(state, 3);

    const hintPair = findHintPairIndices(state);
    expect(hintPair).not.toBeNull();
    expect(hintPair![0]).toBe(3);
    expect(state.cards[hintPair![1]].speciesId).toBe(state.cards[3].speciesId);

    const penalized = applyHintPenalty(state);
    expect(penalized.hintsUsed).toBe(1);
    expect(penalized.hintPenaltyTotal).toBe(MEMORY_DIFFICULTIES.medium.hintPenalty);
    expect(penalized.score).toBe(0);
  });
});
