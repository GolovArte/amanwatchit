export type MemoryDifficultyId = 'easy' | 'medium' | 'hard';

export type MemoryPhase = 'READY' | 'PLAYING' | 'WON';

export interface MemoryDifficultyConfig {
  id: MemoryDifficultyId;
  label: string;
  gridLabel: string;
  cols: number;
  rows: number;
  pairCount: number;
  basePairScore: number;
  comboStepScore: number;
  maxAccuracyBonus: number;
  maxSpeedBonus: number;
  parSeconds: number;
  hintPenalty: number;
}

export const MEMORY_DIFFICULTIES: Record<MemoryDifficultyId, MemoryDifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'Раскопки',
    gridLabel: '4×3',
    cols: 4,
    rows: 3,
    pairCount: 6,
    basePairScore: 100,
    comboStepScore: 35,
    maxAccuracyBonus: 220,
    maxSpeedBonus: 160,
    parSeconds: 26,
    hintPenalty: 60,
  },
  medium: {
    id: 'medium',
    label: 'Экспедиция',
    gridLabel: '4×4',
    cols: 4,
    rows: 4,
    pairCount: 8,
    basePairScore: 120,
    comboStepScore: 45,
    maxAccuracyBonus: 360,
    maxSpeedBonus: 260,
    parSeconds: 40,
    hintPenalty: 80,
  },
  hard: {
    id: 'hard',
    label: 'Юрский парк',
    gridLabel: '6×4',
    cols: 6,
    rows: 4,
    pairCount: 12,
    basePairScore: 140,
    comboStepScore: 55,
    maxAccuracyBonus: 580,
    maxSpeedBonus: 420,
    parSeconds: 68,
    hintPenalty: 100,
  },
};

export const MEMORY_DIFFICULTY_ORDER: readonly MemoryDifficultyId[] = ['easy', 'medium', 'hard'];

export interface DinoMemorySpecies {
  id: string;
  name: string;
  era: string;
  fact: string;
  imageUrl: string;
  accentHex: string;
}

export interface MemoryCard {
  uid: string;
  speciesId: string;
  index: number;
  isMatched: boolean;
}

export interface MemoryScoreBreakdown {
  matchPoints: number;
  comboPoints: number;
  accuracyBonus: number;
  speedBonus: number;
  hintPenaltyTotal: number;
  totalScore: number;
  accuracyPercent: number;
}

export interface MemoryMatchEvent {
  type: 'match' | 'mismatch';
  speciesId: string;
  pointsDelta: number;
  streakAfter: number;
  cardIndices: [number, number];
}

export interface MemoryGameState {
  difficulty: MemoryDifficultyId;
  cards: MemoryCard[];
  openIndices: number[];
  matchedPairs: number;
  totalPairs: number;
  moves: number;
  misses: number;
  streak: number;
  bestStreak: number;
  matchPoints: number;
  comboPoints: number;
  hintsUsed: number;
  hintPenaltyTotal: number;
  score: number;
  lastEvent: MemoryMatchEvent | null;
}
