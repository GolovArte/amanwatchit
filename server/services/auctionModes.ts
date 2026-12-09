import {
  DEFAULT_AUCTION_TYPE,
  VALID_AUCTION_TYPES,
  isValidAuctionType,
  type AuctionType,
  type SpinSectorSnapshot,
  type TitleCategory,
} from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';

export interface ModeLotInput {
  lot_id: number;
  catalog_item_id: number;
  title_id: number;
  title_name: string;
  poster_url: string | null;
  category: TitleCategory;
  coins_total: number;
  admin_bonus_weight: number;
  effective_weight: number;
}

export interface ComputedSectorPlan {
  totalWheelWeight: number;
  sectors: SpinSectorSnapshot[];
}

export interface ModeSpinResolution {
  pickedSector: SpinSectorSnapshot;
  eliminatedSector: SpinSectorSnapshot | null;
  winnerSector: SpinSectorSnapshot | null;
  remainingCountAfterSpin: number;
  isAuctionCompleted: boolean;
}

/**
 * Pluggable wheel strategy interface.
 * Implement and register a new `AuctionModeEngine` in `AUCTION_MODE_ENGINES`
 * to support additional wheel types (e.g., duel, double-elimination, mystery)
 * without altering core auction persistence or HTTP routes.
 */
export interface AuctionModeEngine {
  readonly type: AuctionType;
  /**
   * Maps each surviving lot to its positive integer weight on the wheel.
   */
  computeWheelWeights(lots: ModeLotInput[]): Map<number, number>;
  /**
   * Interprets the sector landed on during a spin and decides whether a lot is
   * eliminated, a winner is crowned, and whether the auction finishes.
   */
  resolveSpin(params: {
    sectors: SpinSectorSnapshot[];
    pickedSector: SpinSectorSnapshot;
  }): ModeSpinResolution;
}

const eliminationEngine: AuctionModeEngine = {
  type: 'elimination',

  computeWheelWeights(lots: ModeLotInput[]): Map<number, number> {
    const weights = new Map<number, number>();
    if (lots.length === 0) return weights;

    if (lots.length === 1) {
      weights.set(lots[0].lot_id, Math.max(1, Math.round(lots[0].effective_weight)));
      return weights;
    }

    // For 2 lots, swapping effective weights yields exact inverse ratios
    // with totalWheelWeight === wA + wB and zero rounding drift:
    // P(A eliminated) = wB / (wA + wB) => P(A wins) = wA / (wA + wB).
    if (lots.length === 2) {
      const [first, second] = lots;
      weights.set(first.lot_id, Math.max(1, Math.round(second.effective_weight)));
      weights.set(second.lot_id, Math.max(1, Math.round(first.effective_weight)));
      return weights;
    }

    // For 3+ lots, scale inverse weights (1 / effective_weight) to exact positive integers.
    // More coins => smaller elimination sector => higher survival probability.
    const maxWeight = Math.max(...lots.map((l) => Math.max(1, Math.round(l.effective_weight))));
    const scale = Math.max(100, Math.min(1000, Math.floor(1_000_000_000 / Math.max(1, maxWeight))));

    for (const lot of lots) {
      const w = Math.max(1, Math.round(lot.effective_weight));
      const inverseWeight = Math.max(1, Math.round((maxWeight * scale) / w));
      weights.set(lot.lot_id, inverseWeight);
    }

    return weights;
  },

  resolveSpin({ sectors, pickedSector }): ModeSpinResolution {
    if (sectors.length <= 1) {
      return {
        pickedSector,
        eliminatedSector: null,
        winnerSector: pickedSector,
        remainingCountAfterSpin: sectors.length,
        isAuctionCompleted: true,
      };
    }

    const remaining = sectors.filter((s) => s.lot_id !== pickedSector.lot_id);

    if (remaining.length === 1) {
      return {
        pickedSector,
        eliminatedSector: pickedSector,
        winnerSector: remaining[0],
        remainingCountAfterSpin: 1,
        isAuctionCompleted: true,
      };
    }

    return {
      pickedSector,
      eliminatedSector: pickedSector,
      winnerSector: null,
      remainingCountAfterSpin: remaining.length,
      isAuctionCompleted: false,
    };
  },
};

const classicEngine: AuctionModeEngine = {
  type: 'classic',

  computeWheelWeights(lots: ModeLotInput[]): Map<number, number> {
    const weights = new Map<number, number>();
    for (const lot of lots) {
      weights.set(lot.lot_id, Math.max(1, Math.round(lot.effective_weight)));
    }
    return weights;
  },

  resolveSpin({ pickedSector }): ModeSpinResolution {
    return {
      pickedSector,
      eliminatedSector: null,
      winnerSector: pickedSector,
      remainingCountAfterSpin: 1,
      isAuctionCompleted: true,
    };
  },
};

const AUCTION_MODE_ENGINES: Record<AuctionType, AuctionModeEngine> = {
  elimination: eliminationEngine,
  classic: classicEngine,
};

export function parseAuctionTypeInput(
  raw: unknown,
  fallback: AuctionType = DEFAULT_AUCTION_TYPE
): AuctionType {
  if (raw === undefined || raw === null || raw === '') {
    return fallback;
  }
  if (!isValidAuctionType(raw)) {
    throw new AppError(
      400,
      `Недопустимый тип аукциона. Доступны: ${VALID_AUCTION_TYPES.join(', ')}.`
    );
  }
  return raw;
}

export function getAuctionModeEngine(type: AuctionType | string | null | undefined): AuctionModeEngine {
  const safeType: AuctionType = isValidAuctionType(type) ? type : DEFAULT_AUCTION_TYPE;
  return AUCTION_MODE_ENGINES[safeType];
}

export function buildSectorPlan(
  engine: AuctionModeEngine,
  lots: ModeLotInput[]
): ComputedSectorPlan {
  const wheelWeights = engine.computeWheelWeights(lots);
  const totalWheelWeight = lots.reduce(
    (sum, lot) => sum + (wheelWeights.get(lot.lot_id) ?? 0),
    0
  );

  let cursor = 0;
  const sectors: SpinSectorSnapshot[] = lots.map((lot) => {
    const wheelWeight = wheelWeights.get(lot.lot_id) ?? 0;
    const probability = totalWheelWeight > 0 ? wheelWeight / totalWheelWeight : 0;
    const span = probability * 360;
    const startAngle = cursor;
    const endAngle = cursor + span;
    cursor = endAngle;

    return {
      lot_id: lot.lot_id,
      catalog_item_id: lot.catalog_item_id,
      title_id: lot.title_id,
      title_name: lot.title_name,
      poster_url: lot.poster_url,
      category: lot.category,
      coins_total: lot.coins_total,
      admin_bonus_weight: lot.admin_bonus_weight,
      effective_weight: lot.effective_weight,
      wheel_weight: wheelWeight,
      probability,
      start_angle: startAngle,
      end_angle: endAngle,
    };
  });

  return { totalWheelWeight, sectors };
}
