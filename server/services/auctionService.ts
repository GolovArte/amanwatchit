import crypto from 'crypto';
import type { AppDatabase } from '../db/database.ts';
import {
  ALL_AUCTION_CATEGORIES,
  isCategoryAllowedInAuction,
  type AuctionDTO,
  type AuctionLotDTO,
  type AuctionStatus,
  type SpinResultDTO,
  type SpinSectorSnapshot,
  type TitleCategory,
  type WinnerDTO,
} from '../../src/types/index.ts';
import { AppError } from '../core/errors.ts';
import {
  assertValidCategory,
  getTitleById,
  hasCatalogItemWonAuction,
} from './titleCatalogService.ts';

export const BASE_LOT_WEIGHT = 10;

/**
 * Effective wheel weight for a lot:
 * - If any coins (or admin bonus) are placed (> 0), weight equals that exact total.
 * - If 0 coins are placed, base weight is 10.
 * Adding even 1 coin replaces the base weight 10 with the actual coin total.
 */
export function computeLotEffectiveWeight(coinsTotal: number, adminBonusWeight = 0): number {
  const total = coinsTotal + adminBonusWeight;
  return total > 0 ? total : BASE_LOT_WEIGHT;
}

interface AuctionRow {
  id: number;
  name: string;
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
  is_active: number;
  created_at: string;
}

interface SpinRow {
  id: number;
  auction_id: number;
  auction_name?: string;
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

function mapSpinRow(row: SpinRow): SpinResultDTO {
  const payload = JSON.parse(row.result_payload) as SpinResultDTO['result_payload'];
  return {
    id: row.id,
    auction_id: row.auction_id,
    auction_name: row.auction_name,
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
    result_payload: payload,
    created_at: row.created_at,
    completed_at: row.completed_at,
  };
}

export function createAuction(
  db: AppDatabase,
  adminId: number,
  nameInput: unknown,
  categoriesInput: unknown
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

  const info = db
    .prepare(
      `INSERT INTO auctions (name, categories, status, created_by_admin_id)
       VALUES (?, ?, 'draft', ?)`
    )
    .run(name, JSON.stringify(uniqueCategories), adminId);

  return getAuctionById(db, Number(info.lastInsertRowid));
}

export function listAuctions(db: AppDatabase): AuctionDTO[] {
  const rows = db
    .prepare(
      `SELECT
         a.id, a.name, a.categories, a.status, a.created_by_admin_id,
         a.created_at, a.completed_at,
         u.username AS created_by_admin_username
       FROM auctions a
       JOIN users u ON u.id = a.created_by_admin_id
       ORDER BY
         CASE a.status WHEN 'active' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END,
         a.id DESC`
    )
    .all() as AuctionRow[];

  return rows.map((row) => hydrateAuction(db, row, false));
}

export function getAuctionById(db: AppDatabase, auctionId: number): AuctionDTO {
  const row = db
    .prepare(
      `SELECT
         a.id, a.name, a.categories, a.status, a.created_by_admin_id,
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

function hydrateAuction(db: AppDatabase, row: AuctionRow, includeLots: boolean): AuctionDTO {
  const explicitCategories = parseCategories(row.categories);

  const lotRows = db
    .prepare(
      `SELECT
         al.id, al.auction_id, al.catalog_item_id, al.coins_total AS lot_coins_total,
         al.admin_bonus_weight, al.is_active, al.created_at,
         ci.title_id, ci.category, ci.coins_total AS catalog_coins_total
       FROM auction_lots al
       JOIN catalog_items ci ON ci.id = al.catalog_item_id
       WHERE al.auction_id = ? AND al.is_active = 1
       ORDER BY al.id ASC`
    )
    .all(row.id) as AuctionLotRow[];

  const categories: TitleCategory[] =
    explicitCategories.length > 0
      ? explicitCategories
      : row.status === 'completed'
        ? Array.from(new Set(lotRows.map((l) => l.category)))
        : [...ALL_AUCTION_CATEGORIES];

  const includedCatalogIds = new Set(lotRows.map((l) => l.catalog_item_id));
  const mandatoryInfo = getMandatoryMinimumAnalysis(db, explicitCategories, includedCatalogIds);
  const mandatorySet = new Set(mandatoryInfo.mandatoryCatalogItemIds);

  // For draft auctions, reflect live catalog coins_total; for active/completed, use frozen snapshot
  const resolvedWeights = lotRows.map((l) => {
    const coins = row.status === 'draft' ? l.catalog_coins_total : l.lot_coins_total;
    return {
      row: l,
      coins,
      effectiveWeight: computeLotEffectiveWeight(coins, l.admin_bonus_weight),
    };
  });

  const totalEffectiveWeight = resolvedWeights.reduce((acc, item) => acc + item.effectiveWeight, 0);

  const spinRow = db
    .prepare(
      `SELECT
         s.*, a.name AS auction_name, u.username AS created_by_admin_username
       FROM spins s
       JOIN auctions a ON a.id = s.auction_id
       JOIN users u ON u.id = s.created_by_admin_id
       WHERE s.auction_id = ?`
    )
    .get(row.id) as SpinRow | undefined;

  const lots: AuctionLotDTO[] | undefined = includeLots
    ? resolvedWeights.map(({ row: l, coins, effectiveWeight }) => ({
        id: l.id,
        auction_id: l.auction_id,
        catalog_item_id: l.catalog_item_id,
        category: l.category,
        coins_total: coins,
        admin_bonus_weight: l.admin_bonus_weight,
        effective_weight: effectiveWeight,
        probability: totalEffectiveWeight > 0 ? effectiveWeight / totalEffectiveWeight : 0,
        is_active: Boolean(l.is_active),
        is_mandatory_min: mandatorySet.has(l.catalog_item_id),
        created_at: l.created_at,
        title: getTitleById(db, l.title_id),
      }))
    : undefined;

  return {
    id: row.id,
    name: row.name,
    categories,
    status: row.status,
    created_by_admin_id: row.created_by_admin_id,
    created_by_admin_username: row.created_by_admin_username,
    created_at: row.created_at,
    completed_at: row.completed_at,
    total_effective_weight: totalEffectiveWeight,
    lots_count: lotRows.length,
    lots,
    mandatory_missing_catalog_item_ids: mandatoryInfo.missingMandatoryIds,
    min_coins_threshold: mandatoryInfo.minCoinsThreshold,
    spin: spinRow ? mapSpinRow(spinRow) : null,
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
      .prepare('SELECT id, status, coins_total, category FROM catalog_items WHERE id = ?')
      .get(catalogItemId) as
      | { id: number; status: string; coins_total: number; category: TitleCategory }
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
      throw new AppError(
        400,
        item.category === 'game'
          ? 'Участие игр отключено в этом аукционе. Включите чекбокс «Игры», чтобы добавить этот лот.'
          : 'Участие видео отключено в этом аукционе. Включите чекбокс «Видео», чтобы добавить этот лот.'
      );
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
  const auction = getAuctionById(db, auctionId);
  if (auction.status !== 'draft') {
    throw new AppError(409, 'Добавлять лоты можно только в черновик аукциона.');
  }
  const missing = auction.mandatory_missing_catalog_item_ids ?? [];
  for (const itemId of missing) {
    addAuctionLot(db, auctionId, itemId, 0);
  }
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
    if (user.coins_balance < amount) {
      throw new AppError(
        400,
        `Недостаточно е-баллов на счету. Доступно: ${user.coins_balance}, требуется: ${amount}.`
      );
    }

    db.prepare('UPDATE users SET coins_balance = coins_balance - ? WHERE id = ?').run(
      amount,
      userId
    );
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
export function startAuction(db: AppDatabase, auctionId: number): AuctionDTO {
  const tx = db.transaction(() => {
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
        `SELECT al.id, al.catalog_item_id, al.coins_total, al.admin_bonus_weight, ci.category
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
    }>;

    if (lots.length === 0) {
      throw new AppError(400, 'Добавьте хотя бы один лот перед запуском аукциона.');
    }

    const explicitCategories = parseCategories(auction.categories);
    for (const lot of lots) {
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
  });

  tx.immediate();
  return getAuctionById(db, auctionId);
}

/**
 * Executes the server-authoritative weighted random spin.
 * Computes SHA-256 verifiable seed & roll_value, chooses the winning lot proportionally
 * to effective_weight (coins_total + admin_bonus_weight), persists immutable spin record,
 * and marks the auction `completed`.
 */
export function spinAuction(db: AppDatabase, auctionId: number, adminId: number): SpinResultDTO {
  const tx = db.transaction(() => {
    const auction = db
      .prepare('SELECT id, name, status, categories FROM auctions WHERE id = ?')
      .get(auctionId) as
      | { id: number; name: string; status: AuctionStatus; categories: string }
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
      throw new AppError(400, 'Сначала запустите аукцион (кнопка «Зафиксировать и открыть колесо»), затем крутите колесо.');
    }

    const lotRows = db
      .prepare(
        `SELECT
           al.id, al.catalog_item_id, al.coins_total, al.admin_bonus_weight,
           ci.title_id, ci.category,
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
      title_id: number;
      category: TitleCategory;
      title_name: string;
      poster_url: string | null;
    }>;

    // Double-check mandatory invested-lots rule & positive weight before spin
    const explicitCategories = parseCategories(auction.categories);
    const includedIds = new Set(lotRows.map((l) => l.catalog_item_id));
    const mandatory = getMandatoryMinimumAnalysis(db, explicitCategories, includedIds);
    if (mandatory.missingMandatoryIds.length > 0) {
      throw new AppError(
        400,
        'Перед запуском колеса необходимо включить все лоты с инвестированными е-баллами.'
      );
    }

    for (const lot of lotRows) {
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

    const totalWeight = lotRows.reduce(
      (sum, l) => sum + computeLotEffectiveWeight(l.coins_total, l.admin_bonus_weight),
      0
    );
    if (totalWeight <= 0) {
      throw new AppError(400, 'Невозможно запустить колесо: суммарный эффективный вес равен 0.');
    }

    // Build proportional sector snapshots (0..360 deg)
    let cursorAngle = 0;
    const sectors: SpinSectorSnapshot[] = lotRows.map((l) => {
      const effectiveWeight = computeLotEffectiveWeight(l.coins_total, l.admin_bonus_weight);
      const probability = effectiveWeight / totalWeight;
      const span = probability * 360;
      const startAngle = cursorAngle;
      const endAngle = cursorAngle + span;
      cursorAngle = endAngle;

      return {
        lot_id: l.id,
        catalog_item_id: l.catalog_item_id,
        title_id: l.title_id,
        title_name: l.title_name,
        poster_url: l.poster_url,
        category: l.category,
        coins_total: l.coins_total,
        admin_bonus_weight: l.admin_bonus_weight,
        effective_weight: effectiveWeight,
        probability,
        start_angle: Number(startAngle.toFixed(4)),
        end_angle: Number(endAngle.toFixed(4)),
      };
    });

    // Cryptographically strong random seed + SHA-256 verifiable roll
    const seed = crypto.randomBytes(32).toString('hex');
    const seedHash = crypto.createHash('sha256').update(seed).digest('hex');
    const rollBig = BigInt(`0x${seedHash.slice(0, 16)}`) % BigInt(totalWeight);
    const rollValue = Number(rollBig);

    let cumulative = 0;
    let winner: SpinSectorSnapshot | null = null;
    for (const sector of sectors) {
      if (sector.effective_weight <= 0) continue;
      cumulative += sector.effective_weight;
      if (rollValue < cumulative) {
        winner = sector;
        break;
      }
    }

    if (!winner) {
      winner = sectors.find((s) => s.effective_weight > 0) ?? sectors[0];
    }

    // Pick a deterministic landing point well inside the winning sector (20%..80% across its arc)
    const offsetFraction =
      0.2 + (parseInt(seedHash.slice(16, 24), 16) / 0xffffffff) * 0.6;
    const targetAngle = Number(
      (winner.start_angle + (winner.end_angle - winner.start_angle) * offsetFraction).toFixed(4)
    );

    const payload = {
      sectors,
      roll_value: rollValue,
      target_angle: targetAngle,
      winner,
    };

    const info = db
      .prepare(
        `INSERT INTO spins (
           auction_id, created_by_admin_id, status, total_weight,
           seed_hash, seed, winner_lot_id, result_payload
         ) VALUES (?, ?, 'completed', ?, ?, ?, ?, ?)`
      )
      .run(
        auctionId,
        adminId,
        totalWeight,
        seedHash,
        seed,
        winner.lot_id,
        JSON.stringify(payload)
      );

    db.prepare(
      `UPDATE auctions
       SET status = 'completed', completed_at = datetime('now')
       WHERE id = ?`
    ).run(auctionId);

    // Winning title leaves the active catalog and cannot be added to future auctions.
    // Losing titles remain active in catalog and unlocked for future auctions.
    db.prepare("UPDATE catalog_items SET status = 'archived' WHERE id = ?").run(
      winner.catalog_item_id
    );
    db.prepare(
      `DELETE FROM auction_lots
       WHERE catalog_item_id = ?
         AND auction_id IN (SELECT id FROM auctions WHERE status = 'draft')`
    ).run(winner.catalog_item_id);

    return Number(info.lastInsertRowid);
  });

  const spinId = tx.immediate();
  return getSpinById(db, spinId);
}

function getSpinById(db: AppDatabase, spinId: number): SpinResultDTO {
  const row = db
    .prepare(
      `SELECT
         s.*, a.name AS auction_name, u.username AS created_by_admin_username
       FROM spins s
       JOIN auctions a ON a.id = s.auction_id
       JOIN users u ON u.id = s.created_by_admin_id
       WHERE s.id = ?`
    )
    .get(spinId) as SpinRow | undefined;

  if (!row) {
    throw new AppError(404, 'Результат розыгрыша не найден.');
  }
  return mapSpinRow(row);
}

export function getAuctionResult(db: AppDatabase, auctionId: number): SpinResultDTO {
  const row = db
    .prepare(
      `SELECT
         s.*, a.name AS auction_name, u.username AS created_by_admin_username
       FROM spins s
       JOIN auctions a ON a.id = s.auction_id
       JOIN users u ON u.id = s.created_by_admin_id
       WHERE s.auction_id = ?`
    )
    .get(auctionId) as SpinRow | undefined;

  if (!row) {
    throw new AppError(404, 'Розыгрыш для этого аукциона ещё не проводился.');
  }
  return mapSpinRow(row);
}

export function listSpins(db: AppDatabase, limit = 50): SpinResultDTO[] {
  const rows = db
    .prepare(
      `SELECT
         s.*, a.name AS auction_name, u.username AS created_by_admin_username
       FROM spins s
       JOIN auctions a ON a.id = s.auction_id
       JOIN users u ON u.id = s.created_by_admin_id
       ORDER BY s.id DESC
       LIMIT ?`
    )
    .all(limit) as SpinRow[];

  return rows.map(mapSpinRow);
}

export function listWinners(db: AppDatabase, limit = 200): WinnerDTO[] {
  const rows = db
    .prepare(
      `SELECT
         s.id AS spin_id,
         s.auction_id,
         a.name AS auction_name,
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

  return rows.map((row) => {
    const effectiveWeight = computeLotEffectiveWeight(row.coins_total, row.admin_bonus_weight);
    const activeCatalogItemId = activeLotByTitle.get(row.title_id) ?? null;
    return {
      spin_id: row.spin_id,
      auction_id: row.auction_id,
      auction_name: row.auction_name,
      catalog_item_id: row.catalog_item_id,
      category: row.category,
      coins_total: row.coins_total,
      admin_bonus_weight: row.admin_bonus_weight,
      effective_weight: effectiveWeight,
      total_weight: row.total_weight,
      probability: row.total_weight > 0 ? effectiveWeight / row.total_weight : 0,
      won_at: row.won_at,
      created_by_admin_username: row.created_by_admin_username,
      seed_hash: row.seed_hash,
      is_currently_in_lots: activeCatalogItemId !== null,
      active_catalog_item_id: activeCatalogItemId,
      title_win_count: winCountByTitle.get(row.title_id) ?? 1,
      title: getTitleById(db, row.title_id),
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
         ORDER BY id DESC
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
        `INSERT INTO auctions (name, categories, status, created_by_admin_id)
         VALUES (?, ?, 'draft', ?)`
      )
      .run(`Аукцион #${nextNumber}`, JSON.stringify(ALL_AUCTION_CATEGORIES), ownerId);

    return Number(info.lastInsertRowid);
  });

  const auctionId = tx.immediate();
  return getAuctionById(db, auctionId);
}

/**
 * Updates name and/or categories of a draft auction template.
 */
export function updateAuctionMeta(
  db: AppDatabase,
  auctionId: number,
  updates: { name?: unknown; categories?: unknown }
): AuctionDTO {
  const tx = db.transaction(() => {
    const auction = db
      .prepare('SELECT id, name, categories, status FROM auctions WHERE id = ?')
      .get(auctionId) as
      | { id: number; name: string; categories: string; status: AuctionStatus }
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
        throw new AppError(400, 'Выберите хотя бы один тип контента: «Видео» или «Игры».');
      }
      parsedNextCategories = uniqueCategories;
      nextCategoriesJson = JSON.stringify(uniqueCategories);
    }

    db.prepare('UPDATE auctions SET name = ?, categories = ? WHERE id = ?').run(
      nextName,
      nextCategoriesJson,
      auctionId
    );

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
 * Atomically starts (if still draft) and immediately executes the server-side
 * weighted spin for the auction, returning the immutable SpinResultDTO.
 */
export function launchAndSpinAuction(
  db: AppDatabase,
  auctionId: number,
  adminId: number
): SpinResultDTO {
  const row = db
    .prepare('SELECT id, status FROM auctions WHERE id = ?')
    .get(auctionId) as { id: number; status: AuctionStatus } | undefined;

  if (!row) {
    throw new AppError(404, 'Аукцион не найден.');
  }

  if (row.status === 'draft') {
    startAuction(db, auctionId);
  }

  return spinAuction(db, auctionId, adminId);
}

