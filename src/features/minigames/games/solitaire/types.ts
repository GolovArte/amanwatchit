export type SolitaireSuit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type CardColor = 'red' | 'black';

export type SolitaireRank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;

export interface SolitaireCard {
  id: string;
  suit: SolitaireSuit;
  rank: SolitaireRank;
  faceUp: boolean;
}

export type PileLocation =
  | { zone: 'waste' }
  | { zone: 'foundation'; index: number }
  | { zone: 'tableau'; col: number; cardIndex: number };

export interface SolitaireHint {
  from: PileLocation;
  to: { zone: 'foundation'; index: number } | { zone: 'tableau'; col: number };
}

export type SolitaireHintResult =
  | { type: 'move'; move: SolitaireHint }
  | { type: 'draw'; drawsNeeded: number }
  | { type: 'no_moves' };

export interface SolitaireSnapshot {
  stock: SolitaireCard[];
  waste: SolitaireCard[];
  foundations: [SolitaireCard[], SolitaireCard[], SolitaireCard[], SolitaireCard[]];
  tableau: [
    SolitaireCard[],
    SolitaireCard[],
    SolitaireCard[],
    SolitaireCard[],
    SolitaireCard[],
    SolitaireCard[],
    SolitaireCard[],
  ];
  score: number;
  moves: number;
  scoredEvents: string[];
}

export interface SolitaireGameState extends SolitaireSnapshot {
  history: SolitaireSnapshot[];
}

export interface DinoSpeciesInfo {
  rank: SolitaireRank;
  name: string;
  shortName: string;
  accent: string;
  accentDark: string;
  belly: string;
  badge?: string;
}

export const SUIT_LIST: readonly SolitaireSuit[] = [
  'spades',
  'hearts',
  'diamonds',
  'clubs',
] as const;

export const SUIT_META: Record<
  SolitaireSuit,
  { symbol: string; color: CardColor; label: string; hex: string }
> = {
  spades: { symbol: '♠', color: 'black', label: 'Пики', hex: '#18181B' },
  hearts: { symbol: '♥', color: 'red', label: 'Черви', hex: '#C81E1E' },
  diamonds: { symbol: '♦', color: 'red', label: 'Бубны', hex: '#C81E1E' },
  clubs: { symbol: '♣', color: 'black', label: 'Трефы', hex: '#18181B' },
};

export const RANK_LABELS: Record<SolitaireRank, string> = {
  1: 'Т',
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'В',
  12: 'Д',
  13: 'К',
};

/**
 * 13 popular dinosaurs mapped across card ranks (Ace through King)
 * so every card in the deck showcases an iconic prehistoric species.
 */
export const DINO_CARD_SPECIES: Record<SolitaireRank, DinoSpeciesInfo> = {
  1: {
    rank: 1,
    name: 'Ти-Рекс',
    shortName: 'Ти-Рекс',
    accent: '#2D6A4F',
    accentDark: '#1B4332',
    belly: '#D8F3DC',
    badge: 'Альфа',
  },
  2: {
    rank: 2,
    name: 'Мозазавр',
    shortName: 'Мозазавр',
    accent: '#1D6A8A',
    accentDark: '#0F3D52',
    belly: '#C7EBF5',
  },
  3: {
    rank: 3,
    name: 'Аллозавр',
    shortName: 'Аллозавр',
    accent: '#B45309',
    accentDark: '#78350F',
    belly: '#FDE68A',
  },
  4: {
    rank: 4,
    name: 'Паразауролоф',
    shortName: 'Паразаур',
    accent: '#0F766E',
    accentDark: '#115E59',
    belly: '#CCFBF1',
  },
  5: {
    rank: 5,
    name: 'Диплодок',
    shortName: 'Диплодок',
    accent: '#4F5D75',
    accentDark: '#2D3142',
    belly: '#E2E8F0',
  },
  6: {
    rank: 6,
    name: 'Анкилозавр',
    shortName: 'Анкилозавр',
    accent: '#8C5A2B',
    accentDark: '#593718',
    belly: '#F3DFC1',
  },
  7: {
    rank: 7,
    name: 'Птеродактиль',
    shortName: 'Птеродактиль',
    accent: '#9A3412',
    accentDark: '#6C210B',
    belly: '#FED7AA',
  },
  8: {
    rank: 8,
    name: 'Стегозавр',
    shortName: 'Стегозавр',
    accent: '#3F6212',
    accentDark: '#263C0A',
    belly: '#ECFCCB',
  },
  9: {
    rank: 9,
    name: 'Брахиозавр',
    shortName: 'Брахиозавр',
    accent: '#5B6C3E',
    accentDark: '#364222',
    belly: '#E9F0D8',
  },
  10: {
    rank: 10,
    name: 'Спинозавр',
    shortName: 'Спинозавр',
    accent: '#9F1239',
    accentDark: '#680B24',
    belly: '#FFE4E6',
  },
  11: {
    rank: 11,
    name: 'Велоцираптор',
    shortName: 'Раптор',
    accent: '#C2410C',
    accentDark: '#7C2D12',
    belly: '#FFEDD5',
    badge: 'Охотник',
  },
  12: {
    rank: 12,
    name: 'Трицератопс',
    shortName: 'Трицератопс',
    accent: '#1E5B70',
    accentDark: '#103744',
    belly: '#D4EEF5',
    badge: 'Щит',
  },
  13: {
    rank: 13,
    name: 'Тираннозавр',
    shortName: 'Ти-Рекс',
    accent: '#7F1D1D',
    accentDark: '#450A0A',
    belly: '#FDE2C8',
    badge: 'Король',
  },
};

export function getCardColor(suit: SolitaireSuit): CardColor {
  return SUIT_META[suit].color;
}
