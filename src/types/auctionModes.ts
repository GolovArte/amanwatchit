export type AuctionType = 'elimination' | 'classic';

export type AuctionWeightPolarity = 'inverse' | 'direct';

export const DEFAULT_AUCTION_TYPE: AuctionType = 'elimination';

export interface AuctionModeDefinition {
  id: AuctionType;
  label: string;
  shortLabel: string;
  tagline: string;
  description: string;
  isDefault: boolean;
  multiRound: boolean;
  weightPolarity: AuctionWeightPolarity;
  sectorShareLabel: string;
  launchButtonLabel: string;
  nextRoundButtonLabel: string;
  badgeTone: 'rose' | 'gold';
}

/**
 * Central registry of supported auction wheel modes.
 * Adding a new wheel type here + registering its server strategy in
 * `server/services/auctionModes.ts` makes it available across API and UI.
 */
export const AUCTION_MODES: readonly AuctionModeDefinition[] = [
  {
    id: 'elimination',
    label: 'Колесо на выбывание',
    shortLabel: 'На выбывание',
    tagline: 'Выбывает 1 лот за прокрутку',
    description:
      'Каждая прокрутка исключает 1 лот с колеса, пока не останется единственный победитель. Веса выбывания сбалансированы так, что итоговый шанс победы каждого тайтла строго равен его доле е-баллов.',
    isDefault: true,
    multiRound: true,
    weightPolarity: 'inverse',
    sectorShareLabel: 'Шанс выбывания',
    launchButtonLabel: 'Запустить на выбывание',
    nextRoundButtonLabel: 'Крутить следующий раунд',
    badgeTone: 'rose',
  },
  {
    id: 'classic',
    label: 'Классическое колесо',
    shortLabel: 'Классическое',
    tagline: '1 прокрутка — сразу победитель',
    description:
      'Победитель определяется за одну прокрутку колеса. Чем больше е-баллов вложено в лот, тем шире его сектор и выше шанс победить сразу.',
    isDefault: false,
    multiRound: false,
    weightPolarity: 'direct',
    sectorShareLabel: 'Шанс победы',
    launchButtonLabel: 'Запустить аукцион',
    nextRoundButtonLabel: 'Крутить колесо',
    badgeTone: 'gold',
  },
] as const;

export const AUCTION_MODE_MAP: Record<AuctionType, AuctionModeDefinition> = AUCTION_MODES.reduce(
  (acc, mode) => {
    acc[mode.id] = mode;
    return acc;
  },
  {} as Record<AuctionType, AuctionModeDefinition>
);

export const VALID_AUCTION_TYPES: readonly AuctionType[] = AUCTION_MODES.map((m) => m.id);

export function isValidAuctionType(value: unknown): value is AuctionType {
  return typeof value === 'string' && VALID_AUCTION_TYPES.includes(value as AuctionType);
}

export function normalizeAuctionType(
  value: unknown,
  fallback: AuctionType = DEFAULT_AUCTION_TYPE
): AuctionType {
  return isValidAuctionType(value) ? value : fallback;
}

export function getAuctionModeDefinition(
  value: AuctionType | string | null | undefined
): AuctionModeDefinition {
  return AUCTION_MODE_MAP[normalizeAuctionType(value)];
}
