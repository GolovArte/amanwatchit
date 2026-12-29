import crypto from 'crypto';
import type { AppDatabase } from '../db/database.ts';
import {
  ALL_AUCTION_CATEGORIES,
  DEFAULT_AUCTION_TYPE,
  isCategoryAllowedInAuction,
  normalizeAuctionType,
  type AuctionDTO,
  type AuctionLotDTO,
  type AuctionSpinRoundDTO,
  type AuctionStatus,
  type AuctionType,
  type EliminationHistoryEntryDTO,
  type SpinEliminationStepDTO,
  type SpinResultDTO,
  type SpinResultPayload,
  type SpinSectorSnapshot,
  type SpinStepResultDTO,
  type TitleCategory,
  type WinnerDTO,
} from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';
import {
  buildSectorPlan,
  getAuctionModeEngine,
  parseAuctionTypeInput,
} from './auctionModes.ts';
import {
  assertValidCategory,
  getTitleById,
  getTitlesMapByIds,
  hasCatalogItemWonAuction,
} from './titleCatalogService.ts';
import { getLockedOutgoingCoins } from './shopService.ts';

export const BASE_LOT_WEIGHT = 10;

/**
 * Effective wheel weight for a lot:
 * - Guaranteed minimum base weight is 10 (`BASE_LOT_WEIGHT`), so placing 1..9 coins
 *   never penalizes a lot below a 0-coin lot.
 * - Once coins + admin bonus reach 10 or more, weight equals that exact total.
 */
export function computeLotEffectiveWeight(coinsTotal: number, adminBonusWeight = 0): number {
  const total = coinsTotal + adminBonusWeight;
  return Math.max(BASE_LOT_WEIGHT, total);
}

/**
 * After an auction completes, participating lots that have coins (> 0) and did not win
 * have their coin sum reduced by 25%, rounded up to the nearest integer.
 * Titles without coins (0) remain untouched.
 */
export function computePostAuctionDecayedCoins(coinsTotal: number): number {
  if (!Number.isFinite(coinsTotal) || coinsTotal <= 0) {
    return 0;
  }
  return Math.ceil((coinsTotal * 3) / 4);
}

interface AuctionRow {
  id: number;
  name: string;
  auction_type: string;
  categories: string;
  status: AuctionStatus;
  created_by_admin_id: number;
  created_by_admin_username: string;
  created_at: string;
  completed_at: string | null;
}

interface AuctionLotRow {
  id: number;
  auction_id: number;
  catalog_item_id: number;
  title_id: number;
  category: TitleCategory;
  lot_coins_total: number;
  catalog_coins_total: number;
  admin_bonus_weight: number;
  elimination_order: number | null;
  eliminated_at: string | null;
  is_active: number;
  created_at: string;
}

interface SpinRow {
  id: number;
  auction_id: number;
  auction_name?: string;
  auction_type?: string;
  created_by_admin_id: number;
  created_by_admin_username?: string;
  status: 'pending' | 'completed';
  total_weight: number;
  seed_hash: string;
  seed: string;
  winner_lot_id: number;
  result_payload: string;
  created_at: string;
  completed_at: string | null;
}

interface SpinRoundRow {
  id: number;
  auction_id: number;
  auction_name?: string;
  round_number: number;
  auction_type: string;
  created_by_admin_id: number;
  created_by_admin_username?: string;
  total_weight: number;
  seed_hash: string;
  seed: string;
  picked_lot_id: number;
  eliminated_lot_id: number | null;
  winner_lot_id: number | null;
  remaining_lots_count: number;
  is_final: number;
  result_payload: string;
  created_at: string;
}

function parseCategories(raw: string): TitleCategory[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((c): c is TitleCategory => typeof c === 'string') as TitleCategory[];
    }
  } catch {
    // ignore malformed json
  }
  return ['movie'];
}

/**
 * Computes mandatory invested lots for an auction.
 * Rule:
 * - Active, non-won lots with ANY invested coins (`coins_total > 0`) are mandatory before starting.
 * - Lots with 0 invested coins are optional and added at the discretion of a premium user or admin.
 * - If `categories` is non-empty, the check is scoped to those categories; otherwise all categories apply.
 */
export function getMandatoryMinimumAnalysis(
  db: AppDatabase,
  categories: TitleCategory[],
  includedCatalogItemIds: Set<number>
): {
  minCoinsThreshold: number | null;
  mandatoryCatalogItemIds: number[];
  missingMandatoryIds: number[];
} {
  const allCandidates = db
    .prepare(
      `SELECT id, coins_total, category
       FROM catalog_items
       WHERE status = 'active'
         AND coins_total > 0
         AND id NOT IN (
           SELECT al.catalog_item_id
           FROM spins s
           JOIN auction_lots al ON al.id = s.winner_lot_id
         )`
    )
    .all() as Array<{ id: number; coins_total: number; category: TitleCategory }>;

  const candidates = allCandidates.filter((c) => isCategoryAllowedInAuction(c.category, categories));

  if (candidates.length === 0) {
    return { minCoinsThreshold: null, mandatoryCatalogItemIds: [], missingMandatoryIds: [] };
  }

  const minCoins = Math.min(...candidates.map((c) => c.coins_total));
  const mandatoryCatalogItemIds = candidates.map((c) => c.id);

  const missingMandatoryIds = mandatoryCatalogItemIds.filter(
    (id) => !includedCatalogItemIds.has(id)
  );

  return {
    minCoinsThreshold: minCoins,
    mandatoryCatalogItemIds,
    missingMandatoryIds,
  };
}

interface AuctionInitialStatsAndHistory {
  initialTotalWeight: number;
  initialLotsCount: number;
  roundsCount: number;
  eliminationHistory: EliminationHistoryEntryDTO[];
}

interface BatchAuctionLotStatRow {
  auction_id: number;
  lot_id: number;
  coins_total: number;
  admin_bonus_weight: number;
  elimination_order: number | null;
  eliminated_at: string | null;
  category: TitleCategory;
  title_name: string;
}

interface BatchAuctionRoundStatRow {
  auction_id: number;
  id: number;
  round_number: number;
  eliminated_lot_id: number | null;
  remaining_lots_count: number;
  result_payload: string;
  created_at: string;
}

function buildAuctionInitialStatsAndHistoryFromRows(
  auctionType: AuctionType,
  lotRows: BatchAuctionLotStatRow[],
  roundRows: BatchAuctionRoundStatRow[]
): AuctionInitialStatsAndHistory {
  const initialTotalWeight = lotRows.reduce(
    (sum, lot) => sum + computeLotEffectiveWeight(lot.coins_total, lot.admin_bonus_weight),
    0
  );
  const initialLotsCount = lotRows.length;

  const lotById = new Map(
    lotRows.map((lot) => {
      const effectiveWeight = computeLotEffectiveWeight(lot.coins_total, lot.admin_bonus_weight);
      return [
        lot.lot_id,
        {
          ...lot,
          effective_weight: effectiveWeight,
          initial_probability: initialTotalWeight > 0 ? effectiveWeight / initialTotalWeight : 0,
        },
      ];
    })
  );

  if (auctionType !== 'elimination') {
    return {
      initialTotalWeight,
      initialLotsCount,
      roundsCount: 1,
      eliminationHistory: [],
    };
  }

  const eliminationHistory: EliminationHistoryEntryDTO[] = [];

  if (roundRows.length > 0) {
    for (const r of roundRows) {
      let payload: SpinResultPayload | null = null;
      try {
        payload = JSON.parse(r.result_payload) as SpinResultPayload;
      } catch {
        payload = null;
      }
      const elimSector = payload?.eliminated ?? null;
      const lotId = r.eliminated_lot_id ?? elimSector?.lot_id ?? null;
      if (lotId == null) continue;
      const lotMeta = lotById.get(lotId);
      const effectiveWeight =
        lotMeta?.effective_weight ?? elimSector?.effective_weight ?? BASE_LOT_WEIGHT;
      eliminationHistory.push({
        round_number: r.round_number,
        lot_id: lotId,
        title_name: elimSector?.title_name ?? lotMeta?.title_name ?? `Лот #${lotId}`,
        category: elimSector?.category ?? lotMeta?.category ?? 'other',
        coins_total: lotMeta?.coins_total ?? elimSector?.coins_total ?? 0,
        effective_weight: effectiveWeight,
        initial_probability:
          lotMeta?.initial_probability ??
          (initialTotalWeight > 0 ? effectiveWeight / initialTotalWeight : null),
        elimination_probability:
          typeof elimSector?.probability === 'number' ? elimSector.probability : null,
        remaining_after: r.remaining_lots_count,
        eliminated_at: r.created_at ?? lotMeta?.eliminated_at ?? null,
      });
    }
  } else {
    // Fallback if rounds table is empty but auction_lots has elimination_order recorded
    const eliminatedLots = lotRows
      .filter((l) => l.elimination_order !== null)
      .sort((a, b) => (a.elimination_order ?? 0) - (b.elimination_order ?? 0));
    eliminatedLots.forEach((lot, idx) => {
      const effectiveWeight = computeLotEffectiveWeight(lot.coins_total, lot.admin_bonus_weight);
      eliminationHistory.push({
        round_number: lot.elimination_order ?? idx + 1,
        lot_id: lot.lot_id,
        title_name: lot.title_name,
        category: lot.category,
        coins_total: lot.coins_total,
        effective_weight: effectiveWeight,
        initial_probability: initialTotalWeight > 0 ? effectiveWeight / initialTotalWeight : null,
        elimination_probability: null,
        remaining_after: Math.max(1, initialLotsCount - (idx + 1)),
        eliminated_at: lot.eliminated_at,
      });
    });
  }

  const roundsCount = Math.max(
    roundRows.length,
    eliminationHistory.length,
    initialLotsCount > 1 ? initialLotsCount - 1 : 1
  );

  return {
    initialTotalWeight,
    initialLotsCount,
    roundsCount,
    eliminationHistory,
  };
}

function getAuctionInitialStatsAndHistoryBatch(
  db: AppDatabase,
  auctions: Array<{ id: number; auctionType: AuctionType }>
): Map<number, AuctionInitialStatsAndHistory> {
  const result = new Map<number, AuctionInitialStatsAndHistory>();
  if (auctions.length === 0) {
    return result;
  }

  const typeByAuctionId = new Map<number, AuctionType>();
  for (const a of auctions) {
    typeByAuctionId.set(a.id, a.auctionType);
  }
  const uniqueIds = Array.from(typeByAuctionId.keys());
  const eliminationIds = uniqueIds.filter((id) => typeByAuctionId.get(id) === 'elimination');

  const lotRowsByAuctionId = new Map<number, BatchAuctionLotStatRow[]>();
  const roundRowsByAuctionId = new Map<number, BatchAuctionRoundStatRow[]>();

  const chunkSize = 450;
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');
    const rows = db
      .prepare(
        `SELECT
           al.auction_id,
           al.id AS lot_id,
           al.coins_total,
           al.admin_bonus_weight,
           al.elimination_order,
           al.eliminated_at,
           ci.category,
           t.name AS title_name
         FROM auction_lots al
         JOIN catalog_items ci ON ci.id = al.catalog_item_id
         JOIN titles t ON t.id = ci.title_id
         WHERE al.auction_id IN (${placeholders}) AND al.is_active = 1
         ORDER BY al.auction_id ASC, al.id ASC`
      )
      .all(...chunk) as BatchAuctionLotStatRow[];
    for (const row of rows) {
      let list = lotRowsByAuctionId.get(row.auction_id);
      if (!list) {
        list = [];
        lotRowsByAuctionId.set(row.auction_id, list);
      }
      list.push(row);
    }
  }

  for (let i = 0; i < eliminationIds.length; i += chunkSize) {
    const chunk = eliminationIds.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');
    const rows = db
      .prepare(
        `SELECT
           auction_id, id, round_number, eliminated_lot_id, remaining_lots_count, result_payload, created_at
         FROM auction_spin_rounds
         WHERE auction_id IN (${placeholders})
         ORDER BY auction_id ASC, round_number ASC`
      )
      .all(...chunk) as BatchAuctionRoundStatRow[];
    for (const row of rows) {
      let list = roundRowsByAuctionId.get(row.auction_id);
      if (!list) {
        list = [];
        roundRowsByAuctionId.set(row.auction_id, list);
      }
      list.push(row);
    }
  }

  for (const id of uniqueIds) {
    result.set(
      id,
      buildAuctionInitialStatsAndHistoryFromRows(
        typeByAuctionId.get(id) ?? 'classic',
        lotRowsByAuctionId.get(id) ?? [],
        roundRowsByAuctionId.get(id) ?? []
      )
    );
  }

  return result;
}

/**
 * Computes start-of-auction aggregate stats (sum of initial effective weights and participant count)
 * plus ordered round-by-round elimination history for any auction — works retroactively for
 * already-completed auctions in SQLite as well as newly finished ones.
 */
function getAuctionInitialStatsAndHistory(
  db: AppDatabase,
  auctionId: number,
  auctionType: AuctionType
): AuctionInitialStatsAndHistory {
  return (
    getAuctionInitialStatsAndHistoryBatch(db, [{ id: auctionId, auctionType }]).get(auctionId) ?? {
      initialTotalWeight: 0,
      initialLotsCount: 0,
      roundsCount: 1,
      eliminationHistory: [],
    }
  );
}

function mapSpinRow(
  db: AppDatabase,
  row: SpinRow,
  precomputedStats?: AuctionInitialStatsAndHistory
): SpinResultDTO {
  const payload = JSON.parse(row.result_payload) as SpinResultDTO['result_payload'];
  const auctionType: AuctionType = normalizeAuctionType(
    row.auction_type ?? payload.auction_type,
    'classic'
  );
  const stats = precomputedStats ?? getAuctionInitialStatsAndHistory(db, row.auction_id, auctionType);
  const initialTotalWeight =
    stats.initialTotalWeight > 0
      ? stats.initialTotalWeight
      : (payload.initial_total_weight ?? row.total_weight);
  const initialLotsCount =
    stats.initialLotsCount > 0
      ? stats.initialLotsCount
      : (payload.initial_lots_count ?? payload.sectors.length);
  const winnerEffectiveWeight = payload.winner?.effective_weight ?? 0;
  const winnerInitialProbability =
    initialTotalWeight > 0
      ? winnerEffectiveWeight / initialTotalWeight
      : (payload.winner_initial_probability ?? payload.winner?.probability ?? 0);
  const roundsCount =
    auctionType === 'elimination'
      ? Math.max(stats.roundsCount, payload.rounds_count ?? payload.round_number ?? 1)
      : 1;

  return {
    id: row.id,
    auction_id: row.auction_id,
    auction_name: row.auction_name,
    auction_type: auctionType,
    round_number: payload.round_number ?? roundsCount,
    rounds_count: roundsCount,
    is_final: true,
    remaining_lots_count: payload.remaining_count ?? 1,
    initial_total_weight: initialTotalWeight,
    initial_lots_count: initialLotsCount,
    winner_initial_probability: winnerInitialProbability,
    elimination_history: stats.eliminationHistory,
    created_by_admin_id: row.created_by_admin_id,
    created_by_admin_username: row.created_by_admin_username,
    status: row.status,
    total_weight: row.total_weight,
    seed_hash: row.seed_hash,
    seed: row.seed,
    winner_lot_id: row.winner_lot_id,
    winner_title_name: payload.winner.title_name,
    winner_poster_url: payload.winner.poster_url,
    winner_category: payload.winner.category,
    eliminated_lot_id: payload.eliminated?.lot_id ?? null,
    eliminated_title_name: payload.eliminated?.title_name ?? null,
    eliminated_poster_url: payload.eliminated?.poster_url ?? null,
    eliminated_category: payload.eliminated?.category ?? null,
    result_payload: {
      ...payload,
      rounds_count: roundsCount,
      initial_total_weight: initialTotalWeight,
      initial_lots_count: initialLotsCount,
      winner_initial_probability: winnerInitialProbability,
    },
    created_at: row.created_at,
    completed_at: row.completed_at,
  };
}

function mapSpinRoundRow(row: SpinRoundRow): AuctionSpinRoundDTO {
  const payload = JSON.parse(row.result_payload) as SpinResultPayload;
  return {
    id: row.id,
    auction_id: row.auction_id,
    round_number: row.round_number,
    auction_type: normalizeAuctionType(row.auction_type),
    created_by_admin_id: row.created_by_admin_id,
    created_by_admin_username: row.created_by_admin_username,
    total_weight: row.total_weight,
    seed_hash: row.seed_hash,
    seed: row.seed,
    picked_lot_id: row.picked_lot_id,
    eliminated_lot_id: row.eliminated_lot_id,
    eliminated_title_name: payload.eliminated?.title_name ?? null,
    eliminated_poster_url: payload.eliminated?.poster_url ?? null,
    eliminated_category: payload.eliminated?.category ?? null,
    winner_lot_id: row.winner_lot_id,
    winner_title_name: payload.winner?.title_name ?? null,
    winner_poster_url: payload.winner?.poster_url ?? null,
    winner_category: payload.winner?.category ?? null,
    remaining_lots_count: row.remaining_lots_count,
    is_final: Boolean(row.is_final),
    result_payload: payload,
    created_at: row.created_at,
  };
}

export function createAuction(
  db: AppDatabase,
  adminId: number,
  nameInput: unknown,
  categoriesInput: unknown,
  auctionTypeInput?: unknown
): AuctionDTO {
  const name = typeof nameInput === 'string' ? nameInput.trim() : '';
  if (name.length < 2 || name.length > 120) {
    throw new AppError(400, 'Название аукциона должно содержать от 2 до 120 символов.');
  }

  const rawCategories = Array.isArray(categoriesInput) ? categoriesInput : [];
  if (rawCategories.length === 0) {
    throw new AppError(400, 'Выберите хотя бы одну категорию для аукциона.');
  }
  const uniqueCategories = Array.from(new Set(rawCategories.map((c) => assertValidCategory(c))));
  const auctionType = parseAuctionTypeInput(auctionTypeInput, DEFAULT_AUCTION_TYPE);

  const info = db
    .prepare(
      `INSERT INTO auctions (name, auction_type, categories, status, created_by_admin_id)
       VALUES (?, ?, ?, 'draft', ?)`
    )
    .run(name, auctionType, JSON.stringify(uniqueCategories), adminId);

  return getAuctionById(db, Number(info.lastInsertRowid));
}

export function listAuctions(db: AppDatabase): AuctionDTO[] {
  const rows = db
    .prepare(
      `SELECT
         a.id, a.name, a.auction_type, a.categories, a.status, a.created_by_admin_id,
         a.created_at, a.completed_at,
         u.username AS created_by_admin_username
       FROM auctions a
       JOIN users u ON u.id = a.created_by_admin_id
       ORDER BY
         CASE a.status WHEN 'active' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END,
         a.id DESC`
    )
    .all() as AuctionRow[];

  if (rows.length === 0) {
    return [];
  }

  const auctionIds = rows.map((r) => r.id);
  const lotRowsByAuctionId = new Map<number, AuctionLotRow[]>();
  const spinRowByAuctionId = new Map<number, SpinRow>();

  const chunkSize = 450;
  for (let i = 0; i < auctionIds.length; i += chunkSize) {
    const chunk = auctionIds.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');

    const batchLots = db
      .prepare(
        `SELECT
           al.id, al.auction_id, al.catalog_item_id, al.coins_total AS lot_coins_total,
           al.admin_bonus_weight, al.elimination_order, al.eliminated_at, al.is_active, al.created_at,
           ci.title_id, ci.category, ci.coins_total AS catalog_coins_total
         FROM auction_lots al
         JOIN catalog_items ci ON ci.id = al.catalog_item_id
         WHERE al.auction_id IN (${placeholders}) AND al.is_active = 1
         ORDER BY al.auction_id ASC, al.id ASC`
      )
      .all(...chunk) as AuctionLotRow[];
    for (const lot of batchLots) {
      let list = lotRowsByAuctionId.get(lot.auction_id);
      if (!list) {
        list = [];
        lotRowsByAuctionId.set(lot.auction_id, list);
      }
      list.push(lot);
    }

    const batchSpins = db
      .prepare(
        `SELECT
           s.*, a.name AS auction_name, a.auction_type AS auction_type, u.username AS created_by_admin_username
         FROM spins s
         JOIN auctions a ON a.id = s.auction_id
         JOIN users u ON u.id = s.created_by_admin_id
         WHERE s.auction_id IN (${placeholders})`
      )
      .all(...chunk) as SpinRow[];
    for (const spin of batchSpins) {
      spinRowByAuctionId.set(spin.auction_id, spin);
    }
  }

  const spinStatsMap = getAuctionInitialStatsAndHistoryBatch(
    db,
    Array.from(spinRowByAuctionId.values()).map((s) => ({
      id: s.auction_id,
      auctionType: normalizeAuctionType(s.auction_type, 'classic'),
    }))
  );

  return rows.map((row) =>
    hydrateAuction(db, row, false, {
      lotRows: lotRowsByAuctionId.get(row.id) ?? [],
      spinRow: spinRowByAuctionId.get(row.id) ?? null,
      spinStats: spinStatsMap.get(row.id),
    })
  );
}

export function getAuctionById(db: AppDatabase, auctionId: number): AuctionDTO {
  const row = db
    .prepare(
      `SELECT
         a.id, a.name, a.auction_type, a.categories, a.status, a.created_by_admin_id,
         a.created_at, a.completed_at,
         u.username AS created_by_admin_username
       FROM auctions a
       JOIN users u ON u.id = a.created_by_admin_id
       WHERE a.id = ?`
    )
    .get(auctionId) as AuctionRow | undefined;

  if (!row) {
    throw new AppError(404, 'Аукцион не найден.');
  }

  return hydrateAuction(db, row, true);
}

function hydrateAuction(
  db: AppDatabase,
  row: AuctionRow,
  includeLots: boolean,
  preloaded?: {
    lotRows?: AuctionLotRow[];
    spinRow?: SpinRow | null;
    spinStats?: AuctionInitialStatsAndHistory;
  }
): AuctionDTO {
  const auctionType = normalizeAuctionType(row.auction_type);
  const engine = getAuctionModeEngine(auctionType);
  const explicitCategories = parseCategories(row.categories);

  const lotRows =
    preloaded?.lotRows ??
    (db
      .prepare(
        `SELECT
           al.id, al.auction_id, al.catalog_item_id, al.coins_total AS lot_coins_total,
           al.admin_bonus_weight, al.elimination_order, al.eliminated_at, al.is_active, al.created_at,
           ci.title_id, ci.category, ci.coins_total AS catalog_coins_total
         FROM auction_lots al
         JOIN catalog_items ci ON ci.id = al.catalog_item_id
         WHERE al.auction_id = ? AND al.is_active = 1
         ORDER BY al.id ASC`
      )
      .all(row.id) as AuctionLotRow[]);

  const categories: TitleCategory[] =
    explicitCategories.length > 0
      ? explicitCategories
      : row.status === 'completed'
        ? Array.from(new Set(lotRows.map((l) => l.category)))
        : [...ALL_AUCTION_CATEGORIES];

  const includedCatalogIds = new Set(lotRows.map((l) => l.catalog_item_id));
  const mandatoryInfo =
    row.status === 'completed'
      ? {
          minCoinsThreshold: 0,
          mandatoryCatalogItemIds: [] as number[],
          missingMandatoryIds: [] as number[],
        }
      : getMandatoryMinimumAnalysis(db, explicitCategories, includedCatalogIds);
  const mandatorySet = new Set(mandatoryInfo.mandatoryCatalogItemIds);

  // For draft auctions, reflect live catalog coins_total; for active/completed, use frozen snapshot
  const resolvedWeights = lotRows.map((l) => {
    const coins = row.status === 'draft' ? l.catalog_coins_total : l.lot_coins_total;
    return {
      row: l,
      coins,
      effectiveWeight: computeLotEffectiveWeight(coins, l.admin_bonus_weight),
      isEliminated: l.elimination_order !== null,
    };
  });

  const survivingItems = resolvedWeights.filter((item) => !item.isEliminated);
  const weightPool = row.status === 'active' ? survivingItems : resolvedWeights;
  const totalEffectiveWeight = weightPool.reduce((acc, item) => acc + item.effectiveWeight, 0);

  const wheelPool = survivingItems.length > 0 ? survivingItems : resolvedWeights;
  const wheelWeights = engine.computeWheelWeights(
    wheelPool.map((item) => ({
      lot_id: item.row.id,
      catalog_item_id: item.row.catalog_item_id,
      title_id: item.row.title_id,
      title_name: '',
      poster_url: null,
      category: item.row.category,
      coins_total: item.coins,
      admin_bonus_weight: item.row.admin_bonus_weight,
      effective_weight: item.effectiveWeight,
    }))
  );
  const totalWheelWeight = wheelPool.reduce(
    (acc, item) => acc + (wheelWeights.get(item.row.id) ?? 0),
    0
  );

  const spinRow =
    preloaded && 'spinRow' in preloaded
      ? (preloaded.spinRow ?? undefined)
      : (db
          .prepare(
            `SELECT
               s.*, a.name AS auction_name, a.auction_type AS auction_type, u.username AS created_by_admin_username
             FROM spins s
             JOIN auctions a ON a.id = s.auction_id
             JOIN users u ON u.id = s.created_by_admin_id
             WHERE s.auction_id = ?`
          )
          .get(row.id) as SpinRow | undefined);

  const roundRows = includeLots
    ? (db
        .prepare(
          `SELECT
             r.*, a.name AS auction_name, u.username AS created_by_admin_username
           FROM auction_spin_rounds r
           JOIN auctions a ON a.id = r.auction_id
           JOIN users u ON u.id = r.created_by_admin_id
           WHERE r.auction_id = ?
           ORDER BY r.round_number ASC`
        )
        .all(row.id) as SpinRoundRow[])
    : [];

  const titlesById = includeLots
    ? getTitlesMapByIds(
        db,
        resolvedWeights.map((w) => w.row.title_id)
      )
    : null;

  const lots: AuctionLotDTO[] | undefined = includeLots
    ? resolvedWeights.map(({ row: l, coins, effectiveWeight, isEliminated }) => {
        const wheelWeight = isEliminated ? 0 : (wheelWeights.get(l.id) ?? 0);
        const wheelProbability =
          !isEliminated && totalWheelWeight > 0 ? wheelWeight / totalWheelWeight : 0;
        const probability =
          row.status === 'active' && isEliminated
            ? 0
            : totalEffectiveWeight > 0
              ? effectiveWeight / totalEffectiveWeight
              : 0;

        return {
          id: l.id,
          auction_id: l.auction_id,
          catalog_item_id: l.catalog_item_id,
          category: l.category,
          coins_total: coins,
          admin_bonus_weight: l.admin_bonus_weight,
          effective_weight: effectiveWeight,
          probability,
          wheel_weight: wheelWeight,
          wheel_probability: wheelProbability,
          elimination_order: l.elimination_order,
          eliminated_at: l.eliminated_at,
          is_active: Boolean(l.is_active),
          is_mandatory_min: mandatorySet.has(l.catalog_item_id),
          created_at: l.created_at,
          title: titlesById?.get(l.title_id) ?? getTitleById(db, l.title_id),
        };
      })
    : undefined;

  return {
    id: row.id,
    name: row.name,
    auction_type: auctionType,
    categories,
    status: row.status,
    created_by_admin_id: row.created_by_admin_id,
    created_by_admin_username: row.created_by_admin_username,
    created_at: row.created_at,
    completed_at: row.completed_at,
    total_effective_weight: totalEffectiveWeight,
    lots_count: lotRows.length,
    remaining_lots_count: survivingItems.length,
    eliminated_lots_count: lotRows.length - survivingItems.length,
    lots,
    rounds: includeLots ? roundRows.map(mapSpinRoundRow) : undefined,
    mandatory_missing_catalog_item_ids: mandatoryInfo.missingMandatoryIds,
    min_coins_threshold: mandatoryInfo.minCoinsThreshold,
    spin: spinRow ? mapSpinRow(db, spinRow, preloaded?.spinStats) : null,
  };
}

export function addAuctionLot(
  db: AppDatabase,
  auctionId: number,
  catalogItemIdInput: unknown,
  adminBonusWeightInput: unknown = 0
): AuctionDTO {
  const catalogItemId = Number(catalogItemIdInput);
  const adminBonusWeight = Number(adminBonusWeightInput ?? 0);

  if (!Number.isInteger(catalogItemId) || catalogItemId <= 0) {
    throw new AppError(400, 'Укажите корректный ID позиции каталога.');
  }
  if (!Number.isInteger(adminBonusWeight) || adminBonusWeight < 0 || adminBonusWeight > 100000) {
    throw new AppError(400, 'Бонусный вес администратора должен быть целым числом от 0 до 100 000.');
  }

  const tx = db.transaction(() => {
    const auction = db
      .prepare('SELECT id, status, categories FROM auctions WHERE id = ?')
      .get(auctionId) as { id: number; status: AuctionStatus; categories: string } | undefined;

    if (!auction) {
      throw new AppError(404, 'Аукцион не найден.');
    }
    if (auction.status !== 'draft') {
      throw new AppError(409, 'Изменять состав лотов можно только в черновике аукциона.');
    }

    const item = db
      .prepare('SELECT id, title_id, status, coins_total, category FROM catalog_items WHERE id = ?')
      .get(catalogItemId) as
      | { id: number; title_id: number; status: string; coins_total: number; category: TitleCategory }
      | undefined;

    if (!item) {
      throw new AppError(404, 'Позиция каталога не найдена.');
    }
    if (hasCatalogItemWonAuction(db, catalogItemId)) {
      throw new AppError(
        400,
        'Этот тайтл уже победил в аукционе и больше не может участвовать в новых аукционах.'
      );
    }
    if (item.status !== 'active') {
      throw new AppError(400, 'Нельзя добавить в аукцион архивную позицию каталога.');
    }

    const explicitCategories = parseCategories(auction.categories);
    if (!isCategoryAllowedInAuction(item.category, explicitCategories)) {
      const errorMessage =
        item.category === 'game'
          ? 'Участие игр отключено в этом аукционе. Включите чекбокс «Игры», чтобы добавить этот лот.'
          : item.category === 'manga' || item.category === 'comic'
            ? 'Участие манги и комиксов отключено в этом аукционе. Включите чекбокс «Манга и комиксы», чтобы добавить этот лот.'
            : 'Участие видео отключено в этом аукционе. Включите чекбокс «Видео», чтобы добавить этот лот.';
      throw new AppError(400, errorMessage);
    }

    const duplicateTitleLot = db
      .prepare(
        `SELECT al.id
         FROM auction_lots al
         JOIN catalog_items ci ON ci.id = al.catalog_item_id
         WHERE al.auction_id = ?
           AND al.is_active = 1
           AND al.catalog_item_id != ?
           AND ci.title_id = ?
         LIMIT 1`
      )
      .get(auctionId, catalogItemId, item.title_id) as { id: number } | undefined;

    if (duplicateTitleLot) {
      throw new AppError(409, 'Этот тайтл уже добавлен в данный аукцион.');
    }

    const existing = db
      .prepare('SELECT id FROM auction_lots WHERE auction_id = ? AND catalog_item_id = ?')
      .get(auctionId, catalogItemId) as { id: number } | undefined;

    if (existing) {
      db.prepare(
        `UPDATE auction_lots
         SET coins_total = ?, admin_bonus_weight = ?, is_active = 1
         WHERE id = ?`
      ).run(item.coins_total, adminBonusWeight, existing.id);
    } else {
      db.prepare(
        `INSERT INTO auction_lots (auction_id, catalog_item_id, coins_total, admin_bonus_weight, is_active)
         VALUES (?, ?, ?, ?, 1)`
      ).run(auctionId, catalogItemId, item.coins_total, adminBonusWeight);
    }
  });

  tx.immediate();
  return getAuctionById(db, auctionId);
}

export function addAllMandatoryLots(db: AppDatabase, auctionId: number): AuctionDTO {
  const tx = db.transaction(() => {
    const auction = db
      .prepare('SELECT id, status, categories FROM auctions WHERE id = ?')
      .get(auctionId) as { id: number; status: AuctionStatus; categories: string } | undefined;

    if (!auction) {
      throw new AppError(404, 'Аукцион не найден.');
    }
    if (auction.status !== 'draft') {
      throw new AppError(409, 'Добавлять лоты можно только в черновик аукциона.');
    }

    const explicitCategories = parseCategories(auction.categories);
    const includedRows = db
      .prepare(
        `SELECT al.catalog_item_id, ci.title_id
         FROM auction_lots al
         JOIN catalog_items ci ON ci.id = al.catalog_item_id
         WHERE al.auction_id = ? AND al.is_active = 1`
      )
      .all(auctionId) as Array<{ catalog_item_id: number; title_id: number }>;
    const includedSet = new Set(includedRows.map((r) => r.catalog_item_id));
    const includedTitleIds = new Set(includedRows.map((r) => r.title_id));
    const mandatoryInfo = getMandatoryMinimumAnalysis(db, explicitCategories, includedSet);
    const missing = mandatoryInfo.missingMandatoryIds;

    if (missing.length === 0) {
      return;
    }

    const selectItemStmt = db.prepare(
      'SELECT id, title_id, status, coins_total, category FROM catalog_items WHERE id = ?'
    );
    const selectExistingLotStmt = db.prepare(
      'SELECT id FROM auction_lots WHERE auction_id = ? AND catalog_item_id = ?'
    );
    const updateLotStmt = db.prepare(
      `UPDATE auction_lots
       SET coins_total = ?, admin_bonus_weight = 0, is_active = 1
       WHERE id = ?`
    );
    const insertLotStmt = db.prepare(
      `INSERT INTO auction_lots (auction_id, catalog_item_id, coins_total, admin_bonus_weight, is_active)
       VALUES (?, ?, ?, 0, 1)`
    );

    for (const itemId of missing) {
      const item = selectItemStmt.get(itemId) as
        | { id: number; title_id: number; status: string; coins_total: number; category: TitleCategory }
        | undefined;
      if (!item || item.status !== 'active') continue;
      if (includedTitleIds.has(item.title_id)) continue;
      if (hasCatalogItemWonAuction(db, itemId)) continue;
      if (!isCategoryAllowedInAuction(item.category, explicitCategories)) continue;

      const existing = selectExistingLotStmt.get(auctionId, itemId) as { id: number } | undefined;
      if (existing) {
        updateLotStmt.run(item.coins_total, existing.id);
      } else {
        insertLotStmt.run(auctionId, itemId, item.coins_total);
      }
      includedTitleIds.add(item.title_id);
    }
  });

  tx.immediate();
  return getAuctionById(db, auctionId);
}

export function removeAuctionLot(db: AppDatabase, auctionId: number, lotId: number): AuctionDTO {
  const tx = db.transaction(() => {
    const auction = db
      .prepare('SELECT id, status FROM auctions WHERE id = ?')
      .get(auctionId) as { id: number; status: AuctionStatus } | undefined;

    if (!auction) {
      throw new AppError(404, 'Аукцион не найден.');
    }
    if (auction.status !== 'draft') {
      throw new AppError(409, 'Удалять лоты можно только в черновике аукциона.');
    }

    const deleted = db
      .prepare('DELETE FROM auction_lots WHERE id = ? AND auction_id = ?')
      .run(lotId, auctionId);

    if (deleted.changes === 0) {
      throw new AppError(404, 'Лот не найден в этом аукционе.');
    }
  });

  tx.immediate();
  return getAuctionById(db, auctionId);
}

/**
 * Atomically invests coins from the acting user's balance into a lot in a draft auction.
 * Enforces strict balance check (cannot exceed user.coins_balance), updates catalog_items.coins_total
 * and draft auction_lots.coins_total, and records lot_bets + coin_transactions.
 */
export function addCoinsToAuctionLot(
  db: AppDatabase,
  auctionId: number,
  lotId: number,
  userId: number,
  amountInput: unknown
): { auction: AuctionDTO; coins_balance: number } {
  const amount = Number(amountInput);
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new AppError(400, 'Количество е-баллов должно быть положительным целым числом.');
  }

  const tx = db.transaction(() => {
    const auction = db
      .prepare('SELECT id, status FROM auctions WHERE id = ?')
      .get(auctionId) as { id: number; status: AuctionStatus } | undefined;

    if (!auction) {
      throw new AppError(404, 'Аукцион не найден.');
    }
    if (auction.status !== 'draft') {
      throw new AppError(409, 'Добавлять е-баллы в лоты можно только до запуска аукциона.');
    }

    const lot = db
      .prepare(
        `SELECT id, catalog_item_id
         FROM auction_lots
         WHERE id = ? AND auction_id = ? AND is_active = 1`
      )
      .get(lotId, auctionId) as { id: number; catalog_item_id: number } | undefined;

    if (!lot) {
      throw new AppError(404, 'Лот не найден в этом аукционе.');
    }

    const item = db
      .prepare('SELECT id, status FROM catalog_items WHERE id = ?')
      .get(lot.catalog_item_id) as { id: number; status: string } | undefined;

    if (!item) {
      throw new AppError(404, 'Позиция каталога не найдена.');
    }
    if (hasCatalogItemWonAuction(db, item.id)) {
      throw new AppError(409, 'Этот тайтл уже победил в аукционе. Ставки закрыты.');
    }
    if (item.status !== 'active') {
      throw new AppError(400, 'Нельзя добавлять е-баллы в архивный тайтл.');
    }

    const locked = db
      .prepare(
        `SELECT a.id, a.name
         FROM auction_lots al
         JOIN auctions a ON a.id = al.auction_id
         WHERE al.catalog_item_id = ? AND al.is_active = 1 AND a.status = 'active'
         LIMIT 1`
      )
      .get(item.id) as { id: number; name: string } | undefined;

    if (locked) {
      throw new AppError(
        409,
        `Ставки заблокированы: тайтл участвует в запущенном аукционе «${locked.name}».`
      );
    }

    const user = db
      .prepare('SELECT id, coins_balance FROM users WHERE id = ?')
      .get(userId) as { id: number; coins_balance: number } | undefined;

    if (!user) {
      throw new AppError(404, 'Пользователь не найден.');
    }
    const lockedOutgoingCoins = getLockedOutgoingCoins(db, userId);
    const availableCoins = Math.max(0, user.coins_balance - lockedOutgoingCoins);
    if (availableCoins < amount) {
      throw new AppError(
        400,
        lockedOutgoingCoins > 0
          ? `Недостаточно свободных е-баллов на счету. Доступно: ${availableCoins} (в активных обменах зарезервировано ${lockedOutgoingCoins}), требуется: ${amount}.`
          : `Недостаточно е-баллов на счету. Доступно: ${availableCoins}, требуется: ${amount}.`
      );
    }

    const deductResult = db
      .prepare(
        'UPDATE users SET coins_balance = coins_balance - ? WHERE id = ? AND coins_balance >= ?'
      )
      .run(amount, userId, amount + lockedOutgoingCoins);
    if (deductResult.changes !== 1) {
      throw new AppError(400, 'Недостаточно свободных е-баллов на счету.');
    }
    db.prepare('UPDATE catalog_items SET coins_total = coins_total + ? WHERE id = ?').run(
      amount,
      item.id
    );
    db.prepare(
      `UPDATE auction_lots
       SET coins_total = (SELECT coins_total FROM catalog_items WHERE id = ?)
       WHERE catalog_item_id = ?
         AND auction_id IN (SELECT id FROM auctions WHERE status = 'draft')`
    ).run(item.id, item.id);

    db.prepare(
      `INSERT INTO lot_bets (auction_id, catalog_item_id, lot_id, user_id, amount)
       VALUES (?, ?, ?, ?, ?)`
    ).run(auctionId, item.id, lot.id, userId, amount);

    db.prepare(
      `INSERT INTO coin_transactions (user_id, amount, reason, related_lot_id, related_catalog_item_id)
       VALUES (?, ?, 'bet', ?, ?)`
    ).run(userId, -amount, lot.id, item.id);

    const updatedUser = db
      .prepare('SELECT coins_balance FROM users WHERE id = ?')
      .get(userId) as { coins_balance: number };

    return updatedUser.coins_balance;
  });

  const coinsBalance = tx.immediate();
  return {
    auction: getAuctionById(db, auctionId),
    coins_balance: coinsBalance,
  };
}

/**
 * Starts a draft auction:
 * 1. Snapshots latest `catalog_items.coins_total` into `auction_lots`.
 * 2. Enforces the mandatory minimum-coin inclusion rule across selected categories.
 * 3. Ensures total effective weight > 0.
 * 4. Marks auction `active`, locking catalog bets for its lots.
 */
function startAuctionInTx(db: AppDatabase, auctionId: number): void {
  const auction = db
    .prepare('SELECT id, status, categories FROM auctions WHERE id = ?')
    .get(auctionId) as { id: number; status: AuctionStatus; categories: string } | undefined;

  if (!auction) {
    throw new AppError(404, 'Аукцион не найден.');
  }
  if (auction.status !== 'draft') {
    throw new AppError(409, 'Запустить можно только аукцион в статусе «Черновик».');
  }

  // Freeze latest catalog coins_total into auction_lots
  db.prepare(
    `UPDATE auction_lots
     SET coins_total = (SELECT coins_total FROM catalog_items WHERE id = auction_lots.catalog_item_id)
     WHERE auction_id = ? AND is_active = 1`
  ).run(auctionId);

  const lots = db
    .prepare(
      `SELECT al.id, al.catalog_item_id, al.coins_total, al.admin_bonus_weight, ci.category, ci.status, ci.title_id
       FROM auction_lots al
       JOIN catalog_items ci ON ci.id = al.catalog_item_id
       WHERE al.auction_id = ? AND al.is_active = 1`
    )
    .all(auctionId) as Array<{
    id: number;
    catalog_item_id: number;
    coins_total: number;
    admin_bonus_weight: number;
    category: TitleCategory;
    status: string;
    title_id: number;
  }>;

  if (lots.length === 0) {
    throw new AppError(400, 'Добавьте хотя бы один лот перед запуском аукциона.');
  }

  const conflictingLot = db
    .prepare(
      `SELECT a.name AS auction_name, t.name AS title_name
       FROM auction_lots al
       JOIN auction_lots other_al ON other_al.catalog_item_id = al.catalog_item_id
       JOIN auctions a ON a.id = other_al.auction_id
       JOIN catalog_items ci ON ci.id = al.catalog_item_id
       JOIN titles t ON t.id = ci.title_id
       WHERE al.auction_id = ?
         AND al.is_active = 1
         AND other_al.auction_id != ?
         AND other_al.is_active = 1
         AND a.status = 'active'
       LIMIT 1`
    )
    .get(auctionId, auctionId) as { auction_name: string; title_name: string } | undefined;

  if (conflictingLot) {
    throw new AppError(
      409,
      `Невозможно запустить аукцион: лот «${conflictingLot.title_name}» уже участвует в активном аукционе «${conflictingLot.auction_name}».`
    );
  }

  const explicitCategories = parseCategories(auction.categories);
  const seenTitleIds = new Set<number>();
  for (const lot of lots) {
    if (lot.status !== 'active') {
      throw new AppError(
        400,
        'В списке лотов есть архивная позиция каталога. Уберите её перед запуском.'
      );
    }
    if (seenTitleIds.has(lot.title_id)) {
      throw new AppError(409, 'В аукционе не может быть двух лотов с одним и тем же тайтлом.');
    }
    seenTitleIds.add(lot.title_id);
    if (hasCatalogItemWonAuction(db, lot.catalog_item_id)) {
      throw new AppError(
        400,
        'В списке лотов есть тайтл, который уже побеждал в аукционе. Уберите его перед запуском.'
      );
    }
    if (!isCategoryAllowedInAuction(lot.category, explicitCategories)) {
      throw new AppError(
        400,
        'В списке лотов есть тайтлы из отключённого типа контента. Уберите их или включите нужный чекбокс.'
      );
    }
  }

  const includedIds = new Set(lots.map((l) => l.catalog_item_id));
  const mandatory = getMandatoryMinimumAnalysis(db, explicitCategories, includedIds);

  if (mandatory.missingMandatoryIds.length > 0) {
    throw new AppError(
      400,
      `Перед запуском необходимо включить все лоты с инвестированными е-баллами. Не хватает позиций: ${mandatory.missingMandatoryIds.length}.`
    );
  }

  const totalWeight = lots.reduce(
    (sum, l) => sum + computeLotEffectiveWeight(l.coins_total, l.admin_bonus_weight),
    0
  );
  if (totalWeight <= 0) {
    throw new AppError(
      400,
      'Суммарный эффективный вес всех лотов равен 0. Добавьте лоты или е-баллы.'
    );
  }

  db.prepare("UPDATE auctions SET status = 'active' WHERE id = ?").run(auctionId);
}

export function startAuction(db: AppDatabase, auctionId: number): AuctionDTO {
  const tx = db.transaction(() => {
    startAuctionInTx(db, auctionId);
  });

  tx.immediate();
  return getAuctionById(db, auctionId);
}

type SpinTxOutcome =
  | { isFinal: true; spinId: number; roundId: number; roundNumber: number }
  | { isFinal: false; roundId: number; roundNumber: number };

function spinAuctionInTx(
  db: AppDatabase,
  auctionId: number,
  adminId: number
): SpinTxOutcome {
    const auction = db
      .prepare('SELECT id, name, auction_type, status, categories FROM auctions WHERE id = ?')
      .get(auctionId) as
      | {
          id: number;
          name: string;
          auction_type: string;
          status: AuctionStatus;
          categories: string;
        }
      | undefined;

    if (!auction) {
      throw new AppError(404, 'Аукцион не найден.');
    }

    const existingSpin = db
      .prepare('SELECT id FROM spins WHERE auction_id = ?')
      .get(auctionId);
    if (existingSpin || auction.status === 'completed') {
      throw new AppError(409, 'Колесо для этого аукциона уже было запущено. Результат неизменяем.');
    }

    if (auction.status !== 'active') {
      throw new AppError(
        400,
        'Сначала запустите аукцион (кнопка «Зафиксировать и открыть колесо»), затем крутите колесо.'
      );
    }

    const auctionType = normalizeAuctionType(auction.auction_type);
    const engine = getAuctionModeEngine(auctionType);

    const allLotRows = db
      .prepare(
        `SELECT
           al.id, al.catalog_item_id, al.coins_total, al.admin_bonus_weight,
           al.elimination_order,
           ci.title_id, ci.category, ci.status,
           t.name AS title_name, t.poster_url
         FROM auction_lots al
         JOIN catalog_items ci ON ci.id = al.catalog_item_id
         JOIN titles t ON t.id = ci.title_id
         WHERE al.auction_id = ? AND al.is_active = 1
         ORDER BY al.id ASC`
      )
      .all(auctionId) as Array<{
      id: number;
      catalog_item_id: number;
      coins_total: number;
      admin_bonus_weight: number;
      elimination_order: number | null;
      title_id: number;
      category: TitleCategory;
      status: string;
      title_name: string;
      poster_url: string | null;
    }>;

    // Check category & active status rules for already-fixed auction lots before spin.
    // Mandatory invested-lots inclusion is enforced at startAuction so external catalog bets
    // placed while the auction is active cannot deadlock an already-running wheel.
    const explicitCategories = parseCategories(auction.categories);

    for (const lot of allLotRows) {
      if (lot.status !== 'active') {
        throw new AppError(
          400,
          'Невозможно запустить колесо: среди лотов есть архивная позиция каталога.'
        );
      }
      if (hasCatalogItemWonAuction(db, lot.catalog_item_id)) {
        throw new AppError(
          400,
          'Невозможно запустить колесо: среди лотов есть уже победивший тайтл.'
        );
      }
      if (!isCategoryAllowedInAuction(lot.category, explicitCategories)) {
        throw new AppError(
          400,
          'Невозможно запустить колесо: среди лотов есть тайтлы из отключённого типа контента.'
        );
      }
    }

    const survivingLotRows = allLotRows.filter((l) => l.elimination_order === null);
    if (survivingLotRows.length === 0) {
      throw new AppError(400, 'Невозможно запустить колесо: не осталось активных лотов.');
    }

    const { totalWheelWeight, sectors: rawSectors } = buildSectorPlan(
      engine,
      survivingLotRows.map((l) => ({
        lot_id: l.id,
        catalog_item_id: l.catalog_item_id,
        title_id: l.title_id,
        title_name: l.title_name,
        poster_url: l.poster_url,
        category: l.category,
        coins_total: l.coins_total,
        admin_bonus_weight: l.admin_bonus_weight,
        effective_weight: computeLotEffectiveWeight(l.coins_total, l.admin_bonus_weight),
      }))
    );

    if (totalWheelWeight <= 0) {
      throw new AppError(400, 'Невозможно запустить колесо: суммарный эффективный вес равен 0.');
    }

    const sectors: SpinSectorSnapshot[] = rawSectors.map((s) => ({
      ...s,
      start_angle: Number(s.start_angle.toFixed(4)),
      end_angle: Number(s.end_angle.toFixed(4)),
    }));

    // Cryptographically strong random seed + SHA-256 verifiable roll
    const seed = crypto.randomBytes(32).toString('hex');
    const seedHash = crypto.createHash('sha256').update(seed).digest('hex');
    const rollBig = BigInt(`0x${seedHash.slice(0, 16)}`) % BigInt(totalWheelWeight);
    const rollValue = Number(rollBig);

    let cumulative = 0;
    let pickedSector: SpinSectorSnapshot | null = null;
    for (const sector of sectors) {
      const w = sector.wheel_weight ?? sector.effective_weight;
      if (w <= 0) continue;
      cumulative += w;
      if (rollValue < cumulative) {
        pickedSector = sector;
        break;
      }
    }

    if (!pickedSector) {
      pickedSector =
        sectors.find((s) => (s.wheel_weight ?? s.effective_weight) > 0) ?? sectors[0];
    }

    // Pick a deterministic landing point well inside the picked sector (20%..80% across its arc)
    const offsetFraction =
      0.2 + (parseInt(seedHash.slice(16, 24), 16) / 0xffffffff) * 0.6;
    const targetAngle = Number(
      (
        pickedSector.start_angle +
        (pickedSector.end_angle - pickedSector.start_angle) * offsetFraction
      ).toFixed(4)
    );

    const resolution = engine.resolveSpin({ sectors, pickedSector });

    const roundCountRow = db
      .prepare(
        'SELECT COALESCE(MAX(round_number), 0) AS max_round FROM auction_spin_rounds WHERE auction_id = ?'
      )
      .get(auctionId) as { max_round: number };
    const roundNumber = Number(roundCountRow.max_round) + 1;

    if (resolution.eliminatedSector) {
      const elimOrderRow = db
        .prepare(
          'SELECT COALESCE(MAX(elimination_order), 0) AS max_order FROM auction_lots WHERE auction_id = ?'
        )
        .get(auctionId) as { max_order: number };
      const nextElimOrder = Number(elimOrderRow.max_order) + 1;

      db.prepare(
        `UPDATE auction_lots
         SET elimination_order = ?, eliminated_at = datetime('now')
         WHERE id = ? AND auction_id = ?`
      ).run(nextElimOrder, resolution.eliminatedSector.lot_id, auctionId);
    }

    const roundPayload: SpinResultPayload = {
      sectors,
      roll_value: rollValue,
      target_angle: targetAngle,
      picked: resolution.pickedSector,
      eliminated: resolution.eliminatedSector,
      winner: resolution.winnerSector,
      remaining_count: resolution.remainingCountAfterSpin,
      round_number: roundNumber,
      auction_type: auctionType,
    };

    const roundInsert = db
      .prepare(
        `INSERT INTO auction_spin_rounds (
           auction_id, round_number, auction_type, created_by_admin_id,
           total_weight, seed_hash, seed, picked_lot_id,
           eliminated_lot_id, winner_lot_id, remaining_lots_count, is_final, result_payload
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        auctionId,
        roundNumber,
        auctionType,
        adminId,
        totalWheelWeight,
        seedHash,
        seed,
        resolution.pickedSector.lot_id,
        resolution.eliminatedSector?.lot_id ?? null,
        resolution.winnerSector?.lot_id ?? null,
        resolution.remainingCountAfterSpin,
        resolution.isAuctionCompleted ? 1 : 0,
        JSON.stringify(roundPayload)
      );
    const roundId = Number(roundInsert.lastInsertRowid);

    if (resolution.isAuctionCompleted && resolution.winnerSector) {
      const initialTotalWeight = allLotRows.reduce(
        (sum, lot) => sum + computeLotEffectiveWeight(lot.coins_total, lot.admin_bonus_weight),
        0
      );
      const initialLotsCount = allLotRows.length;
      const winnerInitialProbability =
        initialTotalWeight > 0
          ? resolution.winnerSector.effective_weight / initialTotalWeight
          : resolution.winnerSector.probability;

      const finalPayload = {
        ...roundPayload,
        winner: resolution.winnerSector,
        rounds_count: roundNumber,
        initial_total_weight: initialTotalWeight,
        initial_lots_count: initialLotsCount,
        winner_initial_probability: winnerInitialProbability,
      };

      const spinInsert = db
        .prepare(
          `INSERT INTO spins (
             auction_id, created_by_admin_id, status, total_weight,
             seed_hash, seed, winner_lot_id, result_payload
           ) VALUES (?, ?, 'completed', ?, ?, ?, ?, ?)`
        )
        .run(
          auctionId,
          adminId,
          totalWheelWeight,
          seedHash,
          seed,
          resolution.winnerSector.lot_id,
          JSON.stringify(finalPayload)
        );

      db.prepare(
        `UPDATE auctions
         SET status = 'completed', completed_at = datetime('now')
         WHERE id = ?`
      ).run(auctionId);

      // Winning title leaves the active catalog and cannot be added to future auctions.
      // Losing/eliminated titles remain active in catalog and unlocked for future auctions.
      db.prepare("UPDATE catalog_items SET status = 'archived' WHERE id = ?").run(
        resolution.winnerSector.catalog_item_id
      );
      db.prepare(
        `DELETE FROM auction_lots
         WHERE catalog_item_id = ?
           AND auction_id IN (SELECT id FROM auctions WHERE status = 'draft')`
      ).run(resolution.winnerSector.catalog_item_id);

      // Participating non-winning lots with coins (> 0) lose 25% of their coins,
      // rounded up to the nearest integer. 0-coin lots and non-participating items stay untouched.
      const selectCatalogCoinsStmt = db.prepare(
        'SELECT coins_total FROM catalog_items WHERE id = ?'
      );
      const updateCatalogCoinsStmt = db.prepare(
        'UPDATE catalog_items SET coins_total = ? WHERE id = ?'
      );
      const syncDraftLotsCoinsStmt = db.prepare(
        `UPDATE auction_lots
         SET coins_total = ?
         WHERE catalog_item_id = ?
           AND auction_id IN (SELECT id FROM auctions WHERE status = 'draft')`
      );

      for (const lot of allLotRows) {
        if (lot.catalog_item_id === resolution.winnerSector.catalog_item_id) {
          continue;
        }
        const currentRow = selectCatalogCoinsStmt.get(lot.catalog_item_id) as
          | { coins_total: number }
          | undefined;
        const currentCoins = currentRow?.coins_total ?? 0;
        if (currentCoins <= 0) {
          continue;
        }
        const decayedCoins = computePostAuctionDecayedCoins(currentCoins);
        if (decayedCoins !== currentCoins) {
          updateCatalogCoinsStmt.run(decayedCoins, lot.catalog_item_id);
          syncDraftLotsCoinsStmt.run(decayedCoins, lot.catalog_item_id);
        }
      }

      return {
        isFinal: true as const,
        spinId: Number(spinInsert.lastInsertRowid),
        roundId,
        roundNumber,
      };
    }

    return {
      isFinal: false as const,
      roundId,
      roundNumber,
    };
}

function formatSpinOutcome(db: AppDatabase, outcome: SpinTxOutcome): SpinStepResultDTO {
  if (outcome.isFinal) {
    const finalSpin = getSpinById(db, outcome.spinId);
    return {
      ...finalSpin,
      round_id: outcome.roundId,
      round_number: outcome.roundNumber,
      is_final: true,
    };
  }
  return getSpinEliminationStepById(db, outcome.roundId);
}

/**
 * Executes a server-authoritative weighted random wheel spin using the auction's
 * configured mode engine (`elimination`, `classic`, or any future registered mode).
 *
 * - For multi-round modes (like `elimination`), each spin eliminates 1 lot and records
 *   an immutable row in `auction_spin_rounds`, keeping the auction `active` until 1 lot remains.
 * - Once the mode resolves a final winner, persists the immutable final record in `spins`,
 *   archives the winning catalog item, and marks the auction `completed`.
 */
export function spinAuction(
  db: AppDatabase,
  auctionId: number,
  adminId: number
): SpinStepResultDTO {
  const tx = db.transaction(() => spinAuctionInTx(db, auctionId, adminId));
  const outcome = tx.immediate();
  return formatSpinOutcome(db, outcome);
}

function getSpinEliminationStepById(db: AppDatabase, roundId: number): SpinEliminationStepDTO {
  const row = db
    .prepare(
      `SELECT
         r.*, a.name AS auction_name, u.username AS created_by_admin_username
       FROM auction_spin_rounds r
       JOIN auctions a ON a.id = r.auction_id
       JOIN users u ON u.id = r.created_by_admin_id
       WHERE r.id = ?`
    )
    .get(roundId) as SpinRoundRow | undefined;

  if (!row) {
    throw new AppError(404, 'Раунд розыгрыша не найден.');
  }

  const payload = JSON.parse(row.result_payload) as SpinResultPayload;
  const eliminated = payload.eliminated ?? payload.picked;
  if (!eliminated) {
    throw new AppError(500, 'Не удалось определить выбывший лот раунда.');
  }

  return {
    id: row.id,
    round_id: row.id,
    round_number: row.round_number,
    auction_id: row.auction_id,
    auction_name: row.auction_name,
    auction_type: normalizeAuctionType(row.auction_type),
    is_final: false,
    remaining_lots_count: row.remaining_lots_count,
    created_by_admin_id: row.created_by_admin_id,
    created_by_admin_username: row.created_by_admin_username,
    status: 'completed',
    total_weight: row.total_weight,
    seed_hash: row.seed_hash,
    seed: row.seed,
    eliminated_lot_id: eliminated.lot_id,
    eliminated_title_name: eliminated.title_name,
    eliminated_poster_url: eliminated.poster_url,
    eliminated_category: eliminated.category,
    winner_lot_id: null,
    winner_title_name: null,
    winner_poster_url: null,
    winner_category: null,
    result_payload: payload,
    created_at: row.created_at,
    completed_at: null,
  };
}

function getSpinById(db: AppDatabase, spinId: number): SpinResultDTO {
  const row = db
    .prepare(
      `SELECT
         s.*, a.name AS auction_name, a.auction_type AS auction_type, u.username AS created_by_admin_username
       FROM spins s
       JOIN auctions a ON a.id = s.auction_id
       JOIN users u ON u.id = s.created_by_admin_id
       WHERE s.id = ?`
    )
    .get(spinId) as SpinRow | undefined;

  if (!row) {
    throw new AppError(404, 'Результат розыгрыша не найден.');
  }
  return mapSpinRow(db, row);
}

export function getAuctionResult(db: AppDatabase, auctionId: number): SpinResultDTO {
  const row = db
    .prepare(
      `SELECT
         s.*, a.name AS auction_name, a.auction_type AS auction_type, u.username AS created_by_admin_username
       FROM spins s
       JOIN auctions a ON a.id = s.auction_id
       JOIN users u ON u.id = s.created_by_admin_id
       WHERE s.auction_id = ?`
    )
    .get(auctionId) as SpinRow | undefined;

  if (!row) {
    throw new AppError(404, 'Розыгрыш для этого аукциона ещё не проводился.');
  }
  return mapSpinRow(db, row);
}

export function listSpins(db: AppDatabase, limit = 50): SpinResultDTO[] {
  const rows = db
    .prepare(
      `SELECT
         s.*, a.name AS auction_name, a.auction_type AS auction_type, u.username AS created_by_admin_username
       FROM spins s
       JOIN auctions a ON a.id = s.auction_id
       JOIN users u ON u.id = s.created_by_admin_id
       ORDER BY s.id DESC
       LIMIT ?`
    )
    .all(limit) as SpinRow[];

  if (rows.length === 0) {
    return [];
  }

  const statsMap = getAuctionInitialStatsAndHistoryBatch(
    db,
    rows.map((r) => ({
      id: r.auction_id,
      auctionType: normalizeAuctionType(r.auction_type, 'classic'),
    }))
  );

  return rows.map((row) => mapSpinRow(db, row, statsMap.get(row.auction_id)));
}

export function listWinners(db: AppDatabase, limit = 200): WinnerDTO[] {
  const rows = db
    .prepare(
      `SELECT
         s.id AS spin_id,
         s.auction_id,
         a.name AS auction_name,
         a.auction_type AS auction_type,
         al.catalog_item_id,
         ci.title_id,
         ci.category,
         al.coins_total,
         al.admin_bonus_weight,
         s.total_weight,
         s.seed_hash,
         COALESCE(s.completed_at, s.created_at) AS won_at,
         u.username AS created_by_admin_username
       FROM spins s
       JOIN auctions a ON a.id = s.auction_id
       JOIN auction_lots al ON al.id = s.winner_lot_id
       JOIN catalog_items ci ON ci.id = al.catalog_item_id
       JOIN users u ON u.id = s.created_by_admin_id
       ORDER BY s.id DESC
       LIMIT ?`
    )
    .all(limit) as Array<{
    spin_id: number;
    auction_id: number;
    auction_name: string;
    auction_type: string;
    catalog_item_id: number;
    title_id: number;
    category: TitleCategory;
    coins_total: number;
    admin_bonus_weight: number;
    total_weight: number;
    seed_hash: string;
    won_at: string;
    created_by_admin_username: string;
  }>;

  if (rows.length === 0) {
    return [];
  }

  const activeLotByTitle = new Map<number, number>();
  const activeRows = db
    .prepare("SELECT id, title_id FROM catalog_items WHERE status = 'active' ORDER BY id DESC")
    .all() as Array<{ id: number; title_id: number }>;
  for (const r of activeRows) {
    if (!activeLotByTitle.has(r.title_id)) {
      activeLotByTitle.set(r.title_id, r.id);
    }
  }

  const winCountByTitle = new Map<number, number>();
  const winCountRows = db
    .prepare(
      `SELECT ci.title_id, COUNT(*) AS cnt
       FROM spins s
       JOIN auction_lots al ON al.id = s.winner_lot_id
       JOIN catalog_items ci ON ci.id = al.catalog_item_id
       GROUP BY ci.title_id`
    )
    .all() as Array<{ title_id: number; cnt: number }>;
  for (const r of winCountRows) {
    winCountByTitle.set(r.title_id, Number(r.cnt));
  }

  const statsMap = getAuctionInitialStatsAndHistoryBatch(
    db,
    rows.map((r) => ({
      id: r.auction_id,
      auctionType: normalizeAuctionType(r.auction_type, 'classic'),
    }))
  );
  const titlesById = getTitlesMapByIds(
    db,
    rows.map((r) => r.title_id)
  );

  return rows.map((row) => {
    const auctionType = normalizeAuctionType(row.auction_type, 'classic');
    const effectiveWeight = computeLotEffectiveWeight(row.coins_total, row.admin_bonus_weight);
    const activeCatalogItemId = activeLotByTitle.get(row.title_id) ?? null;
    const stats = statsMap.get(row.auction_id) ?? {
      initialTotalWeight: 0,
      initialLotsCount: 0,
      roundsCount: 1,
      eliminationHistory: [],
    };
    const displayTotalWeight =
      auctionType === 'elimination' && stats.initialTotalWeight > 0
        ? stats.initialTotalWeight
        : stats.initialTotalWeight > 0
          ? stats.initialTotalWeight
          : row.total_weight;

    return {
      spin_id: row.spin_id,
      auction_id: row.auction_id,
      auction_name: row.auction_name,
      auction_type: auctionType,
      catalog_item_id: row.catalog_item_id,
      category: row.category,
      coins_total: row.coins_total,
      admin_bonus_weight: row.admin_bonus_weight,
      effective_weight: effectiveWeight,
      total_weight: displayTotalWeight,
      probability: displayTotalWeight > 0 ? effectiveWeight / displayTotalWeight : 0,
      initial_lots_count: stats.initialLotsCount,
      rounds_count: stats.roundsCount,
      elimination_history: stats.eliminationHistory,
      won_at: row.won_at,
      created_by_admin_username: row.created_by_admin_username,
      seed_hash: row.seed_hash,
      is_currently_in_lots: activeCatalogItemId !== null,
      active_catalog_item_id: activeCatalogItemId,
      title_win_count: winCountByTitle.get(row.title_id) ?? 1,
      title: titlesById.get(row.title_id) ?? getTitleById(db, row.title_id),
    };
  });
}

/**
 * Returns the always-active current template auction (draft or active).
 * If none exists (e.g. initially or after spinning the previous one), atomically
 * creates a fresh empty draft auction persisted in SQLite across sessions.
 */
export function getOrCreateCurrentTemplateAuction(
  db: AppDatabase,
  fallbackUserId: number
): AuctionDTO {
  const tx = db.transaction(() => {
    const existing = db
      .prepare(
        `SELECT id FROM auctions
         WHERE status IN ('draft', 'active')
         ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, id DESC
         LIMIT 1`
      )
      .get() as { id: number } | undefined;

    if (existing) {
      return existing.id;
    }

    const adminRow = db
      .prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1")
      .get() as { id: number } | undefined;

    const ownerId = adminRow?.id ?? fallbackUserId;
    const countRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM auctions')
      .get() as { cnt: number };
    const nextNumber = countRow.cnt + 1;

    const info = db
      .prepare(
        `INSERT INTO auctions (name, auction_type, categories, status, created_by_admin_id)
         VALUES (?, ?, ?, 'draft', ?)`
      )
      .run(
        `Аукцион #${nextNumber}`,
        DEFAULT_AUCTION_TYPE,
        JSON.stringify(ALL_AUCTION_CATEGORIES),
        ownerId
      );

    return Number(info.lastInsertRowid);
  });

  const auctionId = tx.immediate();
  return getAuctionById(db, auctionId);
}

/**
 * Updates name, categories, and/or auction_type of a draft auction template.
 */
export function updateAuctionMeta(
  db: AppDatabase,
  auctionId: number,
  updates: { name?: unknown; categories?: unknown; auction_type?: unknown }
): AuctionDTO {
  const tx = db.transaction(() => {
    const auction = db
      .prepare('SELECT id, name, auction_type, categories, status FROM auctions WHERE id = ?')
      .get(auctionId) as
      | {
          id: number;
          name: string;
          auction_type: string;
          categories: string;
          status: AuctionStatus;
        }
      | undefined;

    if (!auction) {
      throw new AppError(404, 'Аукцион не найден.');
    }
    if (auction.status !== 'draft') {
      throw new AppError(409, 'Редактировать шаблон можно только до запуска аукциона.');
    }

    let nextName = auction.name;
    if (updates.name !== undefined) {
      const cleaned = typeof updates.name === 'string' ? updates.name.trim() : '';
      if (cleaned.length < 2 || cleaned.length > 120) {
        throw new AppError(400, 'Название аукциона должно содержать от 2 до 120 символов.');
      }
      nextName = cleaned;
    }

    let nextAuctionType = normalizeAuctionType(auction.auction_type);
    if (updates.auction_type !== undefined) {
      nextAuctionType = parseAuctionTypeInput(updates.auction_type, nextAuctionType);
    }

    let nextCategoriesJson = auction.categories;
    let parsedNextCategories: TitleCategory[] | null = null;
    if (updates.categories !== undefined) {
      if (!Array.isArray(updates.categories)) {
        throw new AppError(400, 'Список категорий должен быть массивом.');
      }
      const uniqueCategories = Array.from(
        new Set(updates.categories.map((c) => assertValidCategory(c)))
      );
      if (uniqueCategories.length === 0) {
        throw new AppError(
          400,
          'Выберите хотя бы один тип контента: «Видео», «Игры» или «Манга и комиксы».'
        );
      }
      parsedNextCategories = uniqueCategories;
      nextCategoriesJson = JSON.stringify(uniqueCategories);
    }

    db.prepare(
      'UPDATE auctions SET name = ?, auction_type = ?, categories = ? WHERE id = ?'
    ).run(nextName, nextAuctionType, nextCategoriesJson, auctionId);

    if (parsedNextCategories) {
      const existingLots = db
        .prepare(
          `SELECT al.id, ci.category
           FROM auction_lots al
           JOIN catalog_items ci ON ci.id = al.catalog_item_id
           WHERE al.auction_id = ?`
        )
        .all(auctionId) as Array<{ id: number; category: TitleCategory }>;

      const deleteStmt = db.prepare('DELETE FROM auction_lots WHERE id = ?');
      for (const lot of existingLots) {
        if (!isCategoryAllowedInAuction(lot.category, parsedNextCategories)) {
          deleteStmt.run(lot.id);
        }
      }
    }
  });

  tx.immediate();
  return getAuctionById(db, auctionId);
}

/**
 * Atomically starts (if still draft) and immediately executes the next server-side
 * weighted spin step for the auction, returning the SpinStepResultDTO.
 */
export function launchAndSpinAuction(
  db: AppDatabase,
  auctionId: number,
  adminId: number
): SpinStepResultDTO {
  const tx = db.transaction(() => {
    const row = db
      .prepare('SELECT id, status FROM auctions WHERE id = ?')
      .get(auctionId) as { id: number; status: AuctionStatus } | undefined;

    if (!row) {
      throw new AppError(404, 'Аукцион не найден.');
    }

    if (row.status === 'draft') {
      startAuctionInTx(db, auctionId);
    }

    return spinAuctionInTx(db, auctionId, adminId);
  });

  const outcome = tx.immediate();
  return formatSpinOutcome(db, outcome);
}

