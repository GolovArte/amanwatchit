import { describe, expect, it } from 'vitest';
import {
  END_SLOWDOWN_DISTANCE,
  END_SLOWDOWN_MIN_FACTOR,
  MARBLE_DIAMETER,
  advanceChainForward,
  computeEndSlowdownFactor,
  computeShotInsertion,
  findMatchingMarbleRun,
  pushMarblesAfterInsertion,
  shouldPauseChainAfterPop,
  spawnNextEntranceMarble,
  type ChainMarble,
} from '../src/features/minigames/games/ZumaGame.tsx';

function makeMarble(uid: number, color: number, s: number): ChainMarble {
  return { uid, color, s, ox: 0, oy: 0 };
}

describe('Zuma chain physics & match detection', () => {
  it('finds contiguous matching runs of 3+ and breaks at real gaps', () => {
    const chain = [
      makeMarble(1, 0, 100),
      makeMarble(2, 0, 100 + MARBLE_DIAMETER),
      makeMarble(3, 0, 100 + MARBLE_DIAMETER * 2 + 1.8), // within contact tolerance
      makeMarble(4, 1, 100 + MARBLE_DIAMETER * 3 + 1.8),
    ];
    expect(findMatchingMarbleRun(chain, 1)).toEqual([0, 2]);
    expect(findMatchingMarbleRun(chain, 3)).toBeNull();

    // Separated by a clear gap -> must not match yet
    const gapped = [
      makeMarble(1, 0, 100),
      makeMarble(2, 0, 100 + MARBLE_DIAMETER),
      makeMarble(3, 0, 100 + MARBLE_DIAMETER * 2 + 8),
    ];
    expect(findMatchingMarbleRun(gapped, 1)).toBeNull();
  });

  it('inserts shot behind the hit marble across a large gap instead of teleporting to the rear segment', () => {
    // Red at 100, large 200px gap, then Blue-Blue at 300 & 328
    const marbles = [
      makeMarble(1, 0, 100),
      makeMarble(2, 3, 300),
      makeMarble(3, 3, 300 + MARBLE_DIAMETER),
    ];

    const { insertIdx, insertS } = computeShotInsertion(marbles, 1, -5);
    expect(insertIdx).toBe(1);
    expect(insertS).toBe(300 - MARBLE_DIAMETER);

    marbles.splice(insertIdx, 0, makeMarble(4, 3, insertS));
    pushMarblesAfterInsertion(marbles, insertIdx);
    expect(findMatchingMarbleRun(marbles, insertIdx)).toEqual([1, 3]);
  });

  it('fills small gaps cleanly without overlapping the preceding marble', () => {
    // 10px gap between Red(100) and Blue(138)
    const marbles = [
      makeMarble(1, 0, 100),
      makeMarble(2, 3, 100 + MARBLE_DIAMETER + 10),
      makeMarble(3, 3, 100 + MARBLE_DIAMETER * 2 + 10),
    ];

    const { insertIdx, insertS } = computeShotInsertion(marbles, 1, -2);
    expect(insertIdx).toBe(1);
    expect(insertS).toBe(100 + MARBLE_DIAMETER);

    marbles.splice(insertIdx, 0, makeMarble(4, 3, insertS));
    pushMarblesAfterInsertion(marbles, insertIdx);
    expect(marbles[2].s).toBe(100 + MARBLE_DIAMETER * 2);
    expect(findMatchingMarbleRun(marbles, insertIdx)).toEqual([1, 3]);
  });

  it('reports closed seams when forward track push closes a matching gap', () => {
    // Tiny 1.2px gap between Blue(128) and Blue(157.2) that pushSpeed closes in a single frame
    const marbles = [
      makeMarble(1, 3, 100),
      makeMarble(2, 3, 100 + MARBLE_DIAMETER),
      makeMarble(3, 3, 100 + MARBLE_DIAMETER * 2 + 1.2),
    ];

    const closed = advanceChainForward(marbles, 2.0);
    expect(closed).toEqual([3]);
    expect(marbles[2].s - marbles[1].s).toBe(MARBLE_DIAMETER);
    expect(findMatchingMarbleRun(marbles, 1)).toEqual([0, 2]);
  });

  it('reports downstream closed seams when inserting a shot pushes two segments together', () => {
    // Rear segment ends with Yellow-Yellow, 10px gap before front Yellow
    const marbles = [
      makeMarble(1, 0, 100),
      makeMarble(2, 1, 100 + MARBLE_DIAMETER),
      makeMarble(3, 1, 100 + MARBLE_DIAMETER * 2),
      makeMarble(4, 1, 100 + MARBLE_DIAMETER * 3 + 10),
    ];

    // Shoot a Green ball behind Red at index 0
    marbles.splice(0, 0, makeMarble(5, 5, 100 - MARBLE_DIAMETER));
    // First shift rear slightly so push closes the 10px gap (e.g. insert directly at s=100)
    marbles[0].s = 100;
    const closed = pushMarblesAfterInsertion(marbles, 0);
    expect(closed).toEqual([4]);

    // Inserted Green itself does not match, but the slammed Yellow seam DOES match!
    expect(findMatchingMarbleRun(marbles, 0)).toBeNull();
    const seamIdx = marbles.findIndex((m) => m.uid === closed[0]);
    expect(findMatchingMarbleRun(marbles, seamIdx - 1)).toEqual([2, 4]);
  });

  it('smoothly slows down the chain as the leading marble approaches the portal', () => {
    const trackLength = 1500;
    const endS = trackLength - 4;
    expect(computeEndSlowdownFactor(endS - END_SLOWDOWN_DISTANCE - 50, trackLength)).toBe(1);
    expect(computeEndSlowdownFactor(endS - END_SLOWDOWN_DISTANCE, trackLength)).toBe(1);

    const mid = computeEndSlowdownFactor(endS - END_SLOWDOWN_DISTANCE / 2, trackLength);
    expect(mid).toBeLessThan(1);
    expect(mid).toBeGreaterThan(END_SLOWDOWN_MIN_FACTOR);

    expect(computeEndSlowdownFactor(endS, trackLength)).toBeCloseTo(END_SLOWDOWN_MIN_FACTOR, 5);
    expect(computeEndSlowdownFactor(endS + 20, trackLength)).toBeCloseTo(END_SLOWDOWN_MIN_FACTOR, 5);
  });

  it('pauses the chain only when popping the rear tail marble (push end), not the front head marble', () => {
    // Chain is pushed from index 0 (tail); popping index 0 with remaining marbles pauses after intro
    expect(shouldPauseChainAfterPop(0, 4, true)).toBe(true);
    // Popping the front/middle segment (left > 0) must NOT pause the rear-pushed chain
    expect(shouldPauseChainAfterPop(2, 4, true)).toBe(false);
    expect(shouldPauseChainAfterPop(3, 3, true)).toBe(false);
    // Clearing the entire chain or popping during intro rush must not pause
    expect(shouldPauseChainAfterPop(0, 0, true)).toBe(false);
    expect(shouldPauseChainAfterPop(0, 4, false)).toBe(false);
  });

  it('spawns strictly one marble at s=0 after tail-pop pause instead of a batch mid-spiral', () => {
    // Remaining front chain sits far down the spiral at s=320 after tail segment was popped
    const marbles = [makeMarble(10, 0, 320), makeMarble(11, 1, 320 + MARBLE_DIAMETER)];
    let nextUid = 12;

    // While chainPauseTimer > 0, nothing spawns
    const spawnedPaused = spawnNextEntranceMarble(marbles, 15, 0.5, (s) => makeMarble(nextUid++, 2, s));
    expect(spawnedPaused).toBe(false);
    expect(marbles).toHaveLength(2);

    // Once chainPauseTimer reaches 0, strictly ONE marble spawns at entrance s=0 (preserving gap)
    const spawnedAfterPause = spawnNextEntranceMarble(marbles, 15, 0, (s) => makeMarble(nextUid++, 2, s));
    expect(spawnedAfterPause).toBe(true);
    expect(marbles).toHaveLength(3);
    expect(marbles[0].s).toBe(0);
    expect(marbles[1].s).toBe(320);

    // Calling again on the next frame before rear marble clears MARBLE_DIAMETER does not spawn
    marbles[0].s = 12;
    const spawnedTooEarly = spawnNextEntranceMarble(marbles, 14, 0, (s) => makeMarble(nextUid++, 3, s));
    expect(spawnedTooEarly).toBe(false);
    expect(marbles).toHaveLength(3);

    // Once rear marble advances slightly past MARBLE_DIAMETER, next marble spawns seamlessly behind it
    marbles[0].s = MARBLE_DIAMETER + 2;
    const spawnedContiguous = spawnNextEntranceMarble(marbles, 14, 0, (s) => makeMarble(nextUid++, 3, s));
    expect(spawnedContiguous).toBe(true);
    expect(marbles).toHaveLength(4);
    expect(marbles[0].s).toBe(2);
    expect(marbles[1].s - marbles[0].s).toBe(MARBLE_DIAMETER);
  });
});
