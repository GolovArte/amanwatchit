import type { AppDatabase } from '../db/database.ts';
import {
  SHOP_ITEMS_CATALOG,
  type AdminShopItemDTO,
  type ShopItemCategory,
  type ShopItemDefinition,
  type ShopItemDTO,
  type ShopItemEffectType,
  type ShopPurchaseResponseDTO,
  type ShopUseItemResponseDTO,
  type UserInventoryItemDTO,
} from '../../src/types/shop.ts';
import { AppError } from '../core/errors.ts';
import { getShopEffectHandler } from './shopEffectRegistry.ts';

const VALID_ITEM_ID_RE = /^[a-z0-9_-]{1,64}$/i;

interface ShopItemRow {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  icon_key: string;
  icon_url: string | null;
  stackable: number;
  max_per_user: number | null;
  effect_type: string;
  effect_payload: string;
  usable: number;
  is_active: number;
  sort_order: number;
}

interface InventoryJoinedRow extends ShopItemRow {
  inventory_id: number;
  quantity: number;
  acquired_at: string;
  inventory_updated_at: string;
}

function parseEffectPayload(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function mapRowToDefinition(row: ShopItemRow): ShopItemDefinition {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    price: row.price,
    category: (row.category || 'collectible') as ShopItemCategory,
    icon_key: row.icon_key,
    icon_url: row.icon_url ?? null,
    stackable: Boolean(row.stackable),
    max_per_user: row.max_per_user ?? null,
    effect_type: (row.effect_type || 'none') as ShopItemEffectType,
    effect_payload: parseEffectPayload(row.effect_payload),
    usable: Boolean(row.usable),
    is_active: Boolean(row.is_active),
    sort_order: row.sort_order,
  };
}

function validateItemId(rawItemId: unknown): string {
  if (typeof rawItemId !== 'string') {
    throw new AppError(400, 'Некорректный идентификатор предмета.');
  }
  const trimmed = rawItemId.trim();
  if (!VALID_ITEM_ID_RE.test(trimmed)) {
    throw new AppError(400, 'Некорректный идентификатор предмета.');
  }
  return trimmed;
}

function validateQuantity(rawQuantity: unknown): number {
  if (rawQuantity === undefined || rawQuantity === null) {
    return 1;
  }
  const num = Number(rawQuantity);
  if (!Number.isInteger(num) || num < 1 || num > 99) {
    throw new AppError(400, 'Количество должно быть целым числом от 1 до 99.');
  }
  return num;
}

/**
 * Synchronizes built-in declarative items from `SHOP_ITEMS_CATALOG` into `shop_items`.
 * Idempotent and safe to run on every startup without disturbing custom DB-added items.
 */
export function syncShopCatalog(db: AppDatabase): void {
  const upsertStmt = db.prepare(`
    INSERT INTO shop_items (
      id, name, description, price, category, icon_key, icon_url,
      stackable, max_per_user, effect_type, effect_payload, usable, is_active, sort_order
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      price = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.price ELSE excluded.price END,
      category = excluded.category,
      icon_key = excluded.icon_key,
      icon_url = excluded.icon_url,
      stackable = excluded.stackable,
      max_per_user = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.max_per_user ELSE excluded.max_per_user END,
      effect_type = excluded.effect_type,
      effect_payload = excluded.effect_payload,
      usable = excluded.usable,
      is_active = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.is_active ELSE excluded.is_active END,
      sort_order = excluded.sort_order,
      updated_at = datetime('now')
  `);

  const tx = db.transaction(() => {
    for (const item of SHOP_ITEMS_CATALOG) {
      upsertStmt.run(
        item.id,
        item.name,
        item.description,
        item.price,
        item.category,
        item.icon_key,
        item.icon_url ?? null,
        item.stackable ? 1 : 0,
        item.max_per_user,
        item.effect_type,
        JSON.stringify(item.effect_payload ?? {}),
        item.usable ? 1 : 0,
        item.is_active ? 1 : 0,
        item.sort_order
      );
    }
  });

  tx.immediate();
}

function buildShopItemDto(
  def: ShopItemDefinition,
  ownedQuantity: number,
  userBalance: number
): ShopItemDTO {
  const effectiveLimit = !def.stackable ? 1 : def.max_per_user;
  const maxReached = effectiveLimit !== null && ownedQuantity >= effectiveLimit;
  const canPurchase = def.is_active && !maxReached && userBalance >= def.price;

  return {
    ...def,
    owned_quantity: ownedQuantity,
    max_reached: maxReached,
    can_purchase: canPurchase,
  };
}

export function listShopItemsForUser(db: AppDatabase, userId: number): ShopItemDTO[] {
  const userRow = db
    .prepare('SELECT coins_balance FROM users WHERE id = ?')
    .get(userId) as { coins_balance: number } | undefined;
  const userBalance = userRow?.coins_balance ?? 0;

  const rows = db
    .prepare(
      `SELECT
         si.id,
         si.name,
         si.description,
         si.price,
         si.category,
         si.icon_key,
         si.icon_url,
         si.stackable,
         si.max_per_user,
         si.effect_type,
         si.effect_payload,
         si.usable,
         si.is_active,
         si.sort_order,
         COALESCE(ui.quantity, 0) AS owned_quantity
       FROM shop_items si
       LEFT JOIN user_inventory ui
         ON ui.item_id = si.id AND ui.user_id = ?
       WHERE si.is_active = 1
       ORDER BY si.sort_order ASC, si.id ASC`
    )
    .all(userId) as Array<ShopItemRow & { owned_quantity: number }>;

  return rows.map((row) =>
    buildShopItemDto(mapRowToDefinition(row), row.owned_quantity, userBalance)
  );
}

export function listUserInventory(db: AppDatabase, userId: number): UserInventoryItemDTO[] {
  const rows = db
    .prepare(
      `SELECT
         ui.id AS inventory_id,
         ui.quantity,
         ui.acquired_at,
         ui.updated_at AS inventory_updated_at,
         si.id,
         si.name,
         si.description,
         si.price,
         si.category,
         si.icon_key,
         si.icon_url,
         si.stackable,
         si.max_per_user,
         si.effect_type,
         si.effect_payload,
         si.usable,
         si.is_active,
         si.sort_order
       FROM user_inventory ui
       JOIN shop_items si ON si.id = ui.item_id
       WHERE ui.user_id = ? AND ui.quantity > 0
       ORDER BY ui.updated_at DESC, ui.id DESC`
    )
    .all(userId) as InventoryJoinedRow[];

  return rows.map((row) => ({
    id: row.inventory_id,
    item_id: row.id,
    quantity: row.quantity,
    acquired_at: row.acquired_at,
    updated_at: row.inventory_updated_at,
    item: mapRowToDefinition(row),
  }));
}

export function purchaseShopItem(
  db: AppDatabase,
  userId: number,
  rawItemId: unknown,
  rawQuantity?: unknown
): ShopPurchaseResponseDTO {
  const itemId = validateItemId(rawItemId);
  const quantity = validateQuantity(rawQuantity);

  const tx = db.transaction(() => {
    const itemRow = db
      .prepare(
        `SELECT
           id, name, description, price, category, icon_key, icon_url,
           stackable, max_per_user, effect_type, effect_payload, usable, is_active, sort_order
         FROM shop_items
         WHERE id = ?`
      )
      .get(itemId) as ShopItemRow | undefined;

    if (!itemRow || !itemRow.is_active) {
      throw new AppError(404, 'Предмет не найден в магазине.');
    }

    const def = mapRowToDefinition(itemRow);

    const userRow = db
      .prepare('SELECT id, coins_balance, is_active FROM users WHERE id = ?')
      .get(userId) as { id: number; coins_balance: number; is_active: number } | undefined;

    if (!userRow || !userRow.is_active) {
      throw new AppError(403, 'Аккаунт пользователя недоступен для покупок.');
    }

    const existingInv = db
      .prepare('SELECT id, quantity FROM user_inventory WHERE user_id = ? AND item_id = ?')
      .get(userId, itemId) as { id: number; quantity: number } | undefined;

    const currentOwned = existingInv?.quantity ?? 0;
    const effectiveLimit = !def.stackable ? 1 : def.max_per_user;

    if (effectiveLimit !== null && currentOwned + quantity > effectiveLimit) {
      throw new AppError(
        400,
        effectiveLimit === 1
          ? 'Этот предмет уже есть в вашем инвентаре.'
          : `Достигнут лимит владения этим предметом (максимум ${effectiveLimit}).`
      );
    }

    const totalPrice = def.price * quantity;
    if (!Number.isSafeInteger(totalPrice) || totalPrice < 0) {
      throw new AppError(400, 'Некорректная стоимость покупки.');
    }

    if (userRow.coins_balance < totalPrice) {
      throw new AppError(
        400,
        `Недостаточно е-баллов. Нужно ${totalPrice}, у вас ${userRow.coins_balance}.`
      );
    }

    // Deduct balance atomically with optimistic balance guard
    if (totalPrice > 0) {
      const updateResult = db
        .prepare(
          'UPDATE users SET coins_balance = coins_balance - ? WHERE id = ? AND coins_balance >= ?'
        )
        .run(totalPrice, userId, totalPrice);

      if (updateResult.changes !== 1) {
        throw new AppError(400, 'Недостаточно е-баллов для завершения покупки.');
      }

      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason, related_shop_item_id)
         VALUES (?, ?, 'shop_purchase', ?)`
      ).run(userId, -totalPrice, itemId);
    }

    db.prepare(
      `INSERT INTO shop_purchases (user_id, item_id, quantity, unit_price, total_price)
       VALUES (?, ?, ?, ?, ?)`
    ).run(userId, itemId, quantity, def.price, totalPrice);

    db.prepare(
      `INSERT INTO user_inventory (user_id, item_id, quantity)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id, item_id) DO UPDATE SET
         quantity = user_inventory.quantity + excluded.quantity,
         updated_at = datetime('now')`
    ).run(userId, itemId, quantity);

    const updatedUser = db
      .prepare('SELECT coins_balance FROM users WHERE id = ?')
      .get(userId) as { coins_balance: number };

    const updatedInv = db
      .prepare(
        `SELECT id, quantity, acquired_at, updated_at
         FROM user_inventory
         WHERE user_id = ? AND item_id = ?`
      )
      .get(userId, itemId) as {
      id: number;
      quantity: number;
      acquired_at: string;
      updated_at: string;
    };

    const inventoryItem: UserInventoryItemDTO = {
      id: updatedInv.id,
      item_id: def.id,
      quantity: updatedInv.quantity,
      acquired_at: updatedInv.acquired_at,
      updated_at: updatedInv.updated_at,
      item: def,
    };

    return {
      item: buildShopItemDto(def, updatedInv.quantity, updatedUser.coins_balance),
      inventory_item: inventoryItem,
      coins_balance: updatedUser.coins_balance,
      spent_coins: totalPrice,
      quantity,
    };
  });

  return tx.immediate();
}

/**
 * Executes the registered effect handler for an owned inventory item.
 * Ready for future usable items; items with `effect_type = 'none'` cleanly return 400.
 */
export function useInventoryItem(
  db: AppDatabase,
  userId: number,
  rawItemId: unknown,
  rawPayload?: unknown
): ShopUseItemResponseDTO {
  const itemId = validateItemId(rawItemId);
  const payload =
    rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)
      ? (rawPayload as Record<string, unknown>)
      : {};

  const tx = db.transaction(() => {
    const row = db
      .prepare(
        `SELECT
           ui.id AS inventory_id,
           ui.quantity,
           ui.acquired_at,
           ui.updated_at AS inventory_updated_at,
           si.id,
           si.name,
           si.description,
           si.price,
           si.category,
           si.icon_key,
           si.icon_url,
           si.stackable,
           si.max_per_user,
           si.effect_type,
           si.effect_payload,
           si.usable,
           si.is_active,
           si.sort_order
         FROM user_inventory ui
         JOIN shop_items si ON si.id = ui.item_id
         WHERE ui.user_id = ? AND ui.item_id = ? AND ui.quantity > 0`
      )
      .get(userId, itemId) as InventoryJoinedRow | undefined;

    if (!row) {
      throw new AppError(404, 'У вас нет этого предмета в инвентаре.');
    }

    const def = mapRowToDefinition(row);
    if (!def.usable || def.effect_type === 'none') {
      throw new AppError(400, 'У этого предмета пока нет активного эффекта.');
    }

    const handler = getShopEffectHandler(def.effect_type);
    const execution = handler({ db, userId, item: def, payload });

    let remainingQuantity = row.quantity;
    if (execution.consumeUnit) {
      remainingQuantity = row.quantity - 1;
      if (remainingQuantity <= 0) {
        db.prepare('DELETE FROM user_inventory WHERE id = ? AND user_id = ?').run(
          row.inventory_id,
          userId
        );
      } else {
        db.prepare(
          `UPDATE user_inventory
           SET quantity = quantity - 1, updated_at = datetime('now')
           WHERE id = ? AND user_id = ?`
        ).run(row.inventory_id, userId);
      }
    }

    return {
      item_id: def.id,
      remaining_quantity: Math.max(0, remainingQuantity),
      message: execution.message,
      effect_result: execution.effectResult,
      coins_balance: execution.coinsBalance,
    };
  });

  return tx.immediate();
}

interface AdminShopItemRow extends ShopItemRow {
  admin_customized: number;
  updated_at: string;
  total_sold_units: number;
  owners_count: number;
}

function mapAdminRowToDto(row: AdminShopItemRow): AdminShopItemDTO {
  return {
    ...mapRowToDefinition(row),
    total_sold_units: row.total_sold_units ?? 0,
    owners_count: row.owners_count ?? 0,
    admin_customized: Boolean(row.admin_customized),
    updated_at: row.updated_at,
  };
}

export function listShopItemsForAdmin(db: AppDatabase): AdminShopItemDTO[] {
  const rows = db
    .prepare(
      `SELECT
         si.id,
         si.name,
         si.description,
         si.price,
         si.category,
         si.icon_key,
         si.icon_url,
         si.stackable,
         si.max_per_user,
         si.effect_type,
         si.effect_payload,
         si.usable,
         si.is_active,
         si.admin_customized,
         si.sort_order,
         si.updated_at,
         COALESCE((SELECT SUM(sp.quantity) FROM shop_purchases sp WHERE sp.item_id = si.id), 0) AS total_sold_units,
         COALESCE((SELECT COUNT(*) FROM user_inventory ui WHERE ui.item_id = si.id AND ui.quantity > 0), 0) AS owners_count
       FROM shop_items si
       ORDER BY si.sort_order ASC, si.id ASC`
    )
    .all() as AdminShopItemRow[];

  return rows.map(mapAdminRowToDto);
}

export function updateShopItemForAdmin(
  db: AppDatabase,
  rawItemId: unknown,
  updates: {
    is_active?: unknown;
    price?: unknown;
    max_per_user?: unknown;
  }
): AdminShopItemDTO {
  const itemId = validateItemId(rawItemId);

  const tx = db.transaction(() => {
    const existing = db
      .prepare('SELECT id, price, is_active, max_per_user FROM shop_items WHERE id = ?')
      .get(itemId) as
      | { id: string; price: number; is_active: number; max_per_user: number | null }
      | undefined;

    if (!existing) {
      throw new AppError(404, 'Предмет не найден в магазине.');
    }

    let nextPrice = existing.price;
    if (updates.price !== undefined) {
      const parsedPrice = Number(updates.price);
      if (!Number.isInteger(parsedPrice) || parsedPrice < 0 || parsedPrice > 1_000_000) {
        throw new AppError(400, 'Цена должна быть целым числом от 0 до 1 000 000.');
      }
      nextPrice = parsedPrice;
    }

    let nextIsActive = existing.is_active;
    if (updates.is_active !== undefined) {
      if (typeof updates.is_active !== 'boolean') {
        throw new AppError(400, 'Поле наличия (is_active) должно быть логическим значением.');
      }
      nextIsActive = updates.is_active ? 1 : 0;
    }

    let nextMaxPerUser = existing.max_per_user;
    if (updates.max_per_user !== undefined) {
      if (updates.max_per_user === null || updates.max_per_user === '') {
        nextMaxPerUser = null;
      } else {
        const parsedLimit = Number(updates.max_per_user);
        if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 999) {
          throw new AppError(400, 'Лимит на пользователя должен быть целым числом от 1 до 999 или пустым.');
        }
        nextMaxPerUser = parsedLimit;
      }
    }

    db.prepare(
      `UPDATE shop_items
       SET price = ?,
           is_active = ?,
           max_per_user = ?,
           admin_customized = 1,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextPrice, nextIsActive, nextMaxPerUser, itemId);

    const updated = db
      .prepare(
        `SELECT
           si.id,
           si.name,
           si.description,
           si.price,
           si.category,
           si.icon_key,
           si.icon_url,
           si.stackable,
           si.max_per_user,
           si.effect_type,
           si.effect_payload,
           si.usable,
           si.is_active,
           si.admin_customized,
           si.sort_order,
           si.updated_at,
           COALESCE((SELECT SUM(sp.quantity) FROM shop_purchases sp WHERE sp.item_id = si.id), 0) AS total_sold_units,
           COALESCE((SELECT COUNT(*) FROM user_inventory ui WHERE ui.item_id = si.id AND ui.quantity > 0), 0) AS owners_count
         FROM shop_items si
         WHERE si.id = ?`
      )
      .get(itemId) as AdminShopItemRow;

    return mapAdminRowToDto(updated);
  });

  return tx.immediate();
}
