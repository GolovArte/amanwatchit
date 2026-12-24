import { describe, expect, it } from 'vitest';
import {
  CONCERT_50S_DANCE_TIMELINE,
  CONCERT_DANCE_DURATION_MS,
  sampleConcertDanceFrame,
} from '../src/features/idleRpg/snezhokConcertDance';

describe('snezhokConcertDance 50-second seamless concert routine', () => {
  it('sums timeline cues to exactly 50,000 ms', () => {
    const totalMs = CONCERT_50S_DANCE_TIMELINE.reduce((acc, cue) => acc + cue.durationMs, 0);
    expect(CONCERT_DANCE_DURATION_MS).toBe(50_000);
    expect(totalMs).toBe(50_000);
  });

  it('loops seamlessly across the 50,000 ms boundary with zero position or pose jump', () => {
    const start = sampleConcertDanceFrame(0);
    const wrapped = sampleConcertDanceFrame(50_000);
    const wrappedTwice = sampleConcertDanceFrame(100_000);
    const justBeforeEnd = sampleConcertDanceFrame(49_990);

    expect(wrapped).toEqual(start);
    expect(wrappedTwice).toEqual(start);
    expect(start.frame).toBe('idle');
    expect(justBeforeEnd.frame).toBe('idle');

    // Continuous motion across the 49.99s -> 0.00s seam
    expect(Math.abs(justBeforeEnd.translateX - start.translateX)).toBeLessThan(1.5);
    expect(Math.abs(justBeforeEnd.translateY - start.translateY)).toBeLessThan(1.5);
    expect(Math.abs(justBeforeEnd.rotateDeg - start.rotateDeg)).toBeLessThan(0.5);
    expect(Math.abs(justBeforeEnd.scaleX - start.scaleX)).toBeLessThan(0.01);
    expect(Math.abs(justBeforeEnd.scaleY - start.scaleY)).toBeLessThan(0.01);
  });

  it('cycles through rich choreography across all 50 seconds without NaN or extreme jumps', () => {
    const seenFrames = new Set<string>();
    let prev = sampleConcertDanceFrame(0);

    for (let ms = 16; ms <= 50_000; ms += 16) {
      const cur = sampleConcertDanceFrame(ms);
      seenFrames.add(cur.frame);

      expect(Number.isFinite(cur.translateX)).toBe(true);
      expect(Number.isFinite(cur.translateY)).toBe(true);
      expect(Number.isFinite(cur.rotateDeg)).toBe(true);
      expect(Number.isFinite(cur.scaleX)).toBe(true);
      expect(Number.isFinite(cur.scaleY)).toBe(true);

      // Every 16ms (60fps) step must be smooth without sudden pops
      expect(Math.abs(cur.translateX - prev.translateX)).toBeLessThan(4);
      expect(Math.abs(cur.translateY - prev.translateY)).toBeLessThan(4);
      expect(Math.abs(cur.rotateDeg - prev.rotateDeg)).toBeLessThan(1.5);
      prev = cur;
    }

    expect(seenFrames.size).toBeGreaterThanOrEqual(7);
    expect(seenFrames.has('dance_left')).toBe(true);
    expect(seenFrames.has('dance_right')).toBe(true);
    expect(seenFrames.has('cheer')).toBe(true);
    expect(seenFrames.has('curtsy')).toBe(true);
    expect(seenFrames.has('beckon')).toBe(true);
  });
});
