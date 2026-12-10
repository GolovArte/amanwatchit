import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SPIN_DURATION_SEC,
  MAX_SPIN_DURATION_SEC,
  MIN_SPIN_DURATION_SEC,
  clampSpinDurationSec,
  computeTargetRotation,
  computeWheelSpinPlan,
  evaluateWheelSpinProgress,
  hasCrossedSectorBoundary,
} from '../src/components/WheelCanvas.tsx';
import {
  playWheelEliminationSound,
  playWheelSpinStartSound,
  playWheelTickSound,
  playWheelVictorySound,
  readWheelSoundMuted,
  resetWheelAudioForTests,
  saveWheelSoundMuted,
  unlockWheelAudio,
} from '../src/utils/wheelAudio.ts';

describe('Анимация колеса аукциона: адаптивная длительность, разгон и замедление', () => {
  it('ограничивает длительность в допустимом диапазоне и обрабатывает некорректные значения', () => {
    expect(clampSpinDurationSec(NaN)).toBe(DEFAULT_SPIN_DURATION_SEC);
    expect(clampSpinDurationSec(0)).toBe(MIN_SPIN_DURATION_SEC);
    expect(clampSpinDurationSec(-5)).toBe(MIN_SPIN_DURATION_SEC);
    expect(clampSpinDurationSec(999)).toBe(MAX_SPIN_DURATION_SEC);
    expect(clampSpinDurationSec(12.4)).toBe(12);
  });

  it('адаптирует длительность и число оборотов пропорционально выбранному времени', () => {
    const shortPlan = computeWheelSpinPlan(3);
    const mediumPlan = computeWheelSpinPlan(8);
    const longPlan = computeWheelSpinPlan(25);

    expect(shortPlan.durationMs).toBe(3000);
    expect(mediumPlan.durationMs).toBe(8000);
    expect(longPlan.durationMs).toBe(25000);

    expect(shortPlan.extraTurns).toBeGreaterThanOrEqual(3);
    expect(mediumPlan.extraTurns).toBeGreaterThan(shortPlan.extraTurns);
    expect(longPlan.extraTurns).toBeGreaterThan(mediumPlan.extraTurns);

    // Every plan has acceleration, cruise, and deceleration phases
    for (const plan of [shortPlan, mediumPlan, longPlan]) {
      expect(plan.accelEnd).toBeGreaterThan(0);
      expect(plan.cruiseEnd).toBeGreaterThan(plan.accelEnd);
      expect(plan.cruiseEnd).toBeLessThan(1);
    }
  });

  it('обеспечивает плавный разгон, быстрое вращение в середине и плавное замедление без раннего спойлера победителя', () => {
    for (const duration of [3, 6, 15, 30]) {
      expect(evaluateWheelSpinProgress(0, duration)).toBe(0);
      expect(evaluateWheelSpinProgress(1, duration)).toBe(1);

      // Strictly monotonic increase across the entire timeline
      let prev = 0;
      for (let step = 1; step <= 100; step++) {
        const u = step / 100;
        const val = evaluateWheelSpinProgress(u, duration);
        expect(val).toBeGreaterThan(prev);
        prev = val;
      }

      // Compute approximate angular velocity dE/du at start, middle (cruise), and end
      const eps = 0.005;
      const vStart = (evaluateWheelSpinProgress(eps, duration) - 0) / eps;
      const plan = computeWheelSpinPlan(duration);
      const midCruise = (plan.accelEnd + plan.cruiseEnd) / 2;
      const vPeak =
        (evaluateWheelSpinProgress(midCruise + eps, duration) -
          evaluateWheelSpinProgress(midCruise - eps, duration)) /
        (2 * eps);
      const vEnd = (1 - evaluateWheelSpinProgress(1 - eps, duration)) / eps;

      // Smooth acceleration from near-zero speed & smooth deceleration to near-zero speed
      expect(vStart).toBeLessThan(vPeak * 0.1);
      expect(vEnd).toBeLessThan(vPeak * 0.1);

      // At 50% elapsed time, the wheel still has substantial rotation left (> 1 full turn) so winner is not obvious
      const totalRotation = computeTargetRotation(120, 0, plan.extraTurns);
      const remainingAtHalf = (1 - evaluateWheelSpinProgress(0.5, duration)) * totalRotation;
      expect(remainingAtHalf).toBeGreaterThan(360);
    }
  });

  it('точно определяет пересечение границ секторов под верхней стрелкой и не падает без Web Audio в Node', () => {
    const boundaries = [0, 120, 240];

    // At rot=148 -> pointerAngle=122; at rot=152 -> pointerAngle=118 (crosses 120)
    expect(hasCrossedSectorBoundary(boundaries, 148, 152)).toBe(true);
    // Next frame inside same sector: rot=152 -> 156 (pointerAngle 118 -> 114, no boundary)
    expect(hasCrossedSectorBoundary(boundaries, 152, 156)).toBe(false);
    // Wrap-around across 0 deg boundary: rot=267 (angle 3) -> rot=272 (angle 358)
    expect(hasCrossedSectorBoundary(boundaries, 267, 272)).toBe(true);
    // Zero delta or empty boundaries never triggers
    expect(hasCrossedSectorBoundary(boundaries, 100, 100)).toBe(false);
    expect(hasCrossedSectorBoundary([], 100, 120)).toBe(false);

    // Headless environment safety for Web Audio helpers
    resetWheelAudioForTests();
    expect(() => {
      unlockWheelAudio();
      playWheelSpinStartSound(false);
      playWheelTickSound(false, 0.7);
      playWheelEliminationSound(false);
      playWheelVictorySound(false);
      saveWheelSoundMuted(true);
      readWheelSoundMuted();
    }).not.toThrow();
  });
});

