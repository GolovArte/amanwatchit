/**
 * Computes up to 4 ergonomic additive quick-bet increments tailored to the user's
 * current coin balance so both small balances (e.g. 5–30) and large balances
 * (e.g. 1,000–100,000+) can compose bets in a few taps without typing manually.
 */
function snapToNiceStep(value: number): number {
  if (!Number.isFinite(value) || value <= 1) return 1;
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const normalized = value / magnitude;

  let niceNormalized: number;
  if (normalized < 1.4) {
    niceNormalized = 1;
  } else if (normalized < 2.25) {
    niceNormalized = 2;
  } else if (normalized < 3.6) {
    niceNormalized = 2.5;
  } else if (normalized < 7.2) {
    niceNormalized = 5;
  } else {
    niceNormalized = 10;
  }

  return Math.max(1, Math.round(niceNormalized * magnitude));
}

export function computeDynamicBetPresets(rawBalance: number): number[] {
  const balance = Math.floor(Number.isFinite(rawBalance) ? rawBalance : 0);
  if (balance <= 0) return [];

  let candidates: number[];
  if (balance <= 10) {
    candidates = [1, 2, 5];
  } else if (balance <= 30) {
    candidates = [1, 5, 10, 20];
  } else if (balance <= 75) {
    candidates = [5, 10, 25, 50];
  } else if (balance <= 200) {
    candidates = [10, 25, 50, 100];
  } else if (balance <= 500) {
    candidates = [10, 25, 100, 250];
  } else if (balance <= 1500) {
    candidates = [25, 100, 250, 500];
  } else if (balance <= 4000) {
    candidates = [50, 250, 500, 1000];
  } else if (balance <= 10000) {
    candidates = [100, 500, 1000, 2500];
  } else {
    const fractions = [0.02, 0.05, 0.12, 0.25];
    candidates = fractions.map((f) => snapToNiceStep(balance * f));
  }

  const unique = Array.from(
    new Set(candidates.filter((step) => Number.isInteger(step) && step > 0 && step <= balance))
  ).sort((a, b) => a - b);

  if (unique.length === 0) {
    return [balance];
  }

  return unique.slice(0, 4);
}
