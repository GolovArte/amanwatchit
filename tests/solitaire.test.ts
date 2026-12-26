import { describe, expect, it } from 'vitest';
import {
  createInitialGame,
  drawFromStock,
  isGameWon,
  moveCards,
} from '../src/features/minigames/games/solitaire/engine.ts';
import {
  buildGuaranteedFallbackDeck,
  createSeededRng,
  solveSolitaireDeal,
} from '../src/features/minigames/games/solitaire/solver.ts';

function verifyStateSolvedByRealEngine(initialState: ReturnType<typeof createInitialGame>): boolean {
  const solution = solveSolitaireDeal(initialState.tableau, initialState.stock, 1500);
  if (!solution) return false;

  let current = initialState;
  for (const step of solution) {
    if (step.type === 'draw') {
      for (let i = 0; i < step.count; i++) {
        current = drawFromStock(current);
      }
    } else {
      const next = moveCards(current, step.from, step.to);
      if (!next) {
        throw new Error(
          `Illegal solver move detected: ${JSON.stringify(step)} on state with ${current.moves} moves`
        );
      }
      current = next;
    }
  }
  return isGameWon(current);
}

describe('Dino Solitaire — guaranteed solvable seeds', () => {
  it('generates valid 52-card layouts and provably solvable deals across 150 seeds', () => {
    const startMs = Date.now();
    const totalSeeds = 150;

    for (let seed = 1; seed <= totalSeeds; seed++) {
      const game = createInitialGame(seed * 7919);

      // Verify exact 52 unique cards & valid initial Klondike layout
      const ids = new Set<string>();
      for (let col = 0; col < 7; col++) {
        expect(game.tableau[col]).toHaveLength(col + 1);
        for (let row = 0; row <= col; row++) {
          const card = game.tableau[col][row];
          expect(card.faceUp).toBe(row === col);
          ids.add(card.id);
        }
      }
      expect(game.stock).toHaveLength(24);
      for (const card of game.stock) {
        expect(card.faceUp).toBe(false);
        ids.add(card.id);
      }
      expect(ids.size).toBe(52);
      expect(game.waste).toHaveLength(0);
      expect(game.foundations.every((f) => f.length === 0)).toBe(true);

      // Replay the solver's exact move sequence through the real game engine to prove solvability
      expect(verifyStateSolvedByRealEngine(game)).toBe(true);
    }

    const elapsedMs = Date.now() - startMs;
    const avgMs = elapsedMs / totalSeeds;
    // Ensure generation + full verification stays fast (smooth UX on "New Game")
    expect(avgMs).toBeLessThan(80);
  }, 25_000);

  it('produces deterministic deals for the same seed and varied deals across different seeds', () => {
    const a = createInitialGame(42);
    const b = createInitialGame(42);
    const c = createInitialGame(43);

    expect(a.tableau.map((col) => col.map((card) => card.id))).toEqual(
      b.tableau.map((col) => col.map((card) => card.id))
    );
    expect(a.stock.map((card) => card.id)).toEqual(b.stock.map((card) => card.id));
    expect(a.stock.map((card) => card.id)).not.toEqual(c.stock.map((card) => card.id));
  });

  it('guaranteed fallback deck is also strictly solvable by the real engine', () => {
    const rng = createSeededRng(12345);
    const deck = buildGuaranteedFallbackDeck(rng);
    const tableau: ReturnType<typeof createInitialGame>['tableau'] = [
      [],
      [],
      [],
      [],
      [],
      [],
      [],
    ];
    let cursor = 0;
    for (let col = 0; col < 7; col++) {
      for (let row = 0; row <= col; row++) {
        tableau[col].push({ ...deck[cursor++], faceUp: row === col });
      }
    }
    const stock = deck.slice(cursor).map((c) => ({ ...c, faceUp: false }));
    const fallbackState: ReturnType<typeof createInitialGame> = {
      stock,
      waste: [],
      foundations: [[], [], [], []],
      tableau,
      score: 0,
      moves: 0,
      scoredEvents: [],
      history: [],
    };

    expect(verifyStateSolvedByRealEngine(fallbackState)).toBe(true);
  });

  it('findBestHintResult guides a game to victory without looping and detects dead-end stock cycles', async () => {
    const { findBestHintResult } = await import(
      '../src/features/minigames/games/solitaire/engine.ts'
    );

    // 1. Following findBestHintResult on a generated solvable game reaches 52/52 victory without getting stuck
    let state = createInitialGame(2026);
    let steps = 0;
    const maxSteps = 400;
    while (!isGameWon(state) && steps < maxSteps) {
      const hint = findBestHintResult(state);
      expect(hint.type).not.toBe('no_moves');
      if (hint.type === 'draw') {
        state = drawFromStock(state);
      } else if (hint.type === 'move') {
        const next = moveCards(state, hint.move.from, hint.move.to);
        expect(next).not.toBeNull();
        state = next!;
      }
      steps += 1;
    }
    expect(isGameWon(state)).toBe(true);

    // 2. When stock/waste contain cards that cannot legally be played anywhere, hint returns 'no_moves' instead of pulsing stock forever
    const deadEndState: ReturnType<typeof createInitialGame> = {
      stock: [
        { id: 'spades-9', suit: 'spades', rank: 9, faceUp: false },
        { id: 'clubs-8', suit: 'clubs', rank: 8, faceUp: false },
      ],
      waste: [{ id: 'hearts-7', suit: 'hearts', rank: 7, faceUp: true }],
      foundations: [[], [], [], []],
      tableau: [
        [{ id: 'spades-5', suit: 'spades', rank: 5, faceUp: true }],
        [{ id: 'clubs-5', suit: 'clubs', rank: 5, faceUp: true }],
        [{ id: 'hearts-5', suit: 'hearts', rank: 5, faceUp: true }],
        [{ id: 'diamonds-5', suit: 'diamonds', rank: 5, faceUp: true }],
        [{ id: 'spades-11', suit: 'spades', rank: 11, faceUp: true }],
        [{ id: 'clubs-11', suit: 'clubs', rank: 11, faceUp: true }],
        [{ id: 'hearts-11', suit: 'hearts', rank: 11, faceUp: true }],
      ],
      score: 0,
      moves: 0,
      scoredEvents: [],
      history: [],
    };
    expect(findBestHintResult(deadEndState)).toEqual({ type: 'no_moves' });
  });
});
