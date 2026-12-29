import type { AppDatabase } from '../db/database.ts';
import {
  getEffectSubwayColor,
  getEffectTargetItemId,
  isCosmeticEffect,
  isPepegaPassiveEffect,
  isPercentPassiveEffect,
  isSubwayColorEffect,
  isTargetedPassiveEffect,
  isValidSubwayDinoColor,
  SHOP_ITEM_EFFECT_TYPES,
  SHOP_ITEMS_CATALOG,
  type AdminShopItemDTO,
  type ClaimPassiveBonusResponseDTO,
  type DinoSkinKey,
  type InventoryPassiveBonusStatusDTO,
  type InventoryUserSummaryDTO,
  type ItemTradeDTO,
  type ItemTradeStatus,
  type ShopCraftExecuteResponseDTO,
  type ShopCraftIngredientDTO,
  type ShopCraftIngredientInput,
  type ShopCraftRecipeDTO,
  type ShopItemCategory,
  type ShopItemDefinition,
  type ShopItemDTO,
  type ShopItemEffectType,
  type ShopPurchaseResponseDTO,
  type ShopSellResponseDTO,
  type ShopUseItemResponseDTO,
  type SubwayDinoColorKey,
  type TradePartnerDTO,
  type TradePartnerInventoryItemDTO,
  type UserInventoryItemDTO,
  type UserInventoryOverviewDTO,
  type UserMiniGameCosmeticsDTO,
} from '../../src/types/shop.ts';
import { AppError } from '../core/errors.ts';
import { getTodayDateKey } from './coinService.ts';
import { getShopEffectHandler } from './shopEffectRegistry.ts';
import { calculateInventoryPassiveBonus } from './shopPassiveIncome.ts';

const VALID_ITEM_ID_RE = /^[a-z0-9_-]{1,64}$/i;
const VALID_SHOP_EFFECT_TYPES = new Set<ShopItemEffectType>(SHOP_ITEM_EFFECT_TYPES);
const VALID_SHOP_CATEGORIES = new Set<ShopItemCategory>([
  'pepega',
  'collectible',
  'consumable',
  'cosmetic',
  'boost',
]);
const MAX_PENDING_OUTGOING_TRADES = 20;

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

function validateItemName(rawName: unknown): string {
  if (typeof rawName !== 'string') {
    throw new AppError(400, 'Название предмета должно быть текстом.');
  }
  const trimmed = rawName.trim();
  if (trimmed.length < 1 || trimmed.length > 80) {
    throw new AppError(400, 'Название предмета должно содержать от 1 до 80 символов.');
  }
  return trimmed;
}

function validateItemDescription(rawDescription: unknown): string {
  if (rawDescription === undefined || rawDescription === null) {
    return '';
  }
  if (typeof rawDescription !== 'string') {
    throw new AppError(400, 'Описание предмета должно быть текстом.');
  }
  const trimmed = rawDescription.trim();
  if (trimmed.length > 500) {
    throw new AppError(400, 'Описание предмета не должно превышать 500 символов.');
  }
  return trimmed;
}

function validateItemCategory(rawCategory: unknown): ShopItemCategory {
  if (typeof rawCategory !== 'string' || !VALID_SHOP_CATEGORIES.has(rawCategory as ShopItemCategory)) {
    throw new AppError(400, 'Некорректная категория предмета.');
  }
  return rawCategory as ShopItemCategory;
}

function validateSafeIconUrl(rawUrl: unknown): string | null {
  if (rawUrl === undefined || rawUrl === null) {
    return null;
  }
  if (typeof rawUrl !== 'string') {
    throw new AppError(400, 'Ссылка на изображение должна быть строкой.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > 500) {
    throw new AppError(400, 'Ссылка на изображение слишком длинная (максимум 500 символов).');
  }
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) {
    throw new AppError(400, 'Ссылка на изображение содержит недопустимые символы.');
  }
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) {
      throw new AppError(400, 'Некорректная относительная ссылка на изображение.');
    }
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new AppError(400, 'Допустимы только ссылки http://, https:// или относительный путь /...');
    }
    return parsed.toString();
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(400, 'Укажите корректную ссылку на изображение (https://... или /assets/...).');
  }
}

function slugifyItemName(name: string): string {
  const transliterated = name
    .toLowerCase()
    .split('')
    .map((ch) => (Object.prototype.hasOwnProperty.call(CYRILLIC_TO_LATIN, ch) ? CYRILLIC_TO_LATIN[ch] : ch))
    .join('');
  const slug = transliterated
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return slug || 'item';
}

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
  stock_remaining: number | null;
  effect_type: string;
  effect_payload: string;
  usable: number;
  is_active: number;
  sellable: number;
  sell_price: number;
  daily_passive_bonus: number;
  tradable: number;
  wall_mountable: number;
  custom_wall_image: number;
  eldoria_reward: number;
  sort_order: number;
}

interface InventoryJoinedRow extends ShopItemRow {
  inventory_id: number;
  quantity: number;
  locked_quantity: number;
  trade_cooldown_quantity?: number;
  acquired_at: string;
  inventory_updated_at: string;
}

interface TradeJoinedRow {
  id: number;
  status: ItemTradeStatus;
  sender_id: number;
  sender_username: string;
  recipient_id: number;
  recipient_username: string;
  offered_item_id: string | null;
  offered_item_name: string | null;
  offered_item_icon_key: string | null;
  offered_item_icon_url: string | null;
  offered_quantity: number;
  offered_coins: number;
  requested_item_id: string | null;
  requested_item_name: string | null;
  requested_item_icon_key: string | null;
  requested_item_icon_url: string | null;
  requested_quantity: number;
  requested_coins: number;
  note: string | null;
  created_at: string;
  resolved_at: string | null;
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

function loadShopItemNameMap(db: AppDatabase): Map<string, string> {
  const rows = db.prepare('SELECT id, name FROM shop_items').all() as Array<{
    id: string;
    name: string;
  }>;
  const map = new Map<string, string>();
  for (const r of rows) {
    map.set(r.id, r.name);
  }
  return map;
}

function validateAndNormalizeEffectConfig(
  db: AppDatabase,
  itemCategory: ShopItemCategory,
  rawEffectType: unknown,
  rawEffectPayload: unknown,
  selfItemId?: string | null
): { effectType: ShopItemEffectType; effectPayload: Record<string, unknown> } {
  const effectType =
    rawEffectType === undefined || rawEffectType === null || rawEffectType === ''
      ? 'none'
      : rawEffectType;

  if (
    typeof effectType !== 'string' ||
    !VALID_SHOP_EFFECT_TYPES.has(effectType as ShopItemEffectType)
  ) {
    throw new AppError(400, 'Некорректный тип механики предмета.');
  }

  const typedEffect = effectType as ShopItemEffectType;
  if (isPepegaPassiveEffect(typedEffect) && itemCategory !== 'pepega') {
    throw new AppError(
      400,
      'Особые механики пассивного дохода доступны только для предметов категории «Пепега».'
    );
  }

  if (isCosmeticEffect(typedEffect) && itemCategory !== 'cosmetic') {
    throw new AppError(
      400,
      'Эффекты оформления (скины и расцветки мини-игр) доступны только для предметов категории «Оформление».'
    );
  }

  const payloadObj =
    rawEffectPayload && typeof rawEffectPayload === 'object' && !Array.isArray(rawEffectPayload)
      ? (rawEffectPayload as Record<string, unknown>)
      : {};

  if (isSubwayColorEffect(typedEffect)) {
    const rawColor = payloadObj.color_key;
    if (!isValidSubwayDinoColor(rawColor)) {
      throw new AppError(400, 'Выберите корректный цвет динозаврика для «Сабвей Дино».');
    }
    return {
      effectType: typedEffect,
      effectPayload: { color_key: rawColor },
    };
  }

  if (typedEffect === 'cosmetic_dino_nyan_cat') {
    return { effectType: typedEffect, effectPayload: {} };
  }

  if (isPercentPassiveEffect(typedEffect)) {
    const rawPercent = payloadObj.percent;
    const parsedPercent =
      typeof rawPercent === 'number'
        ? rawPercent
        : typeof rawPercent === 'string' && rawPercent.trim() !== ''
          ? Number(rawPercent.replace(',', '.'))
          : NaN;
    if (!Number.isFinite(parsedPercent) || parsedPercent < 0.1 || parsedPercent > 1000) {
      throw new AppError(400, 'Процент прибавки должен быть числом от 0.1 до 1000.');
    }
    return {
      effectType: typedEffect,
      effectPayload: { percent: Math.round(parsedPercent * 100) / 100 },
    };
  }

  if (!isTargetedPassiveEffect(typedEffect)) {
    return { effectType: typedEffect, effectPayload: {} };
  }

  const rawTarget = payloadObj.target_item_id;
  if (typeof rawTarget !== 'string' || !rawTarget.trim()) {
    throw new AppError(400, 'Выберите целевую пепегу для этой механики.');
  }

  const targetItemId = validateItemId(rawTarget);
  if (selfItemId && targetItemId === selfItemId) {
    throw new AppError(400, 'Предмет не может выбирать сам себя в качестве цели.');
  }

  const targetRow = db
    .prepare('SELECT id, category FROM shop_items WHERE id = ?')
    .get(targetItemId) as { id: string; category: string } | undefined;
  if (!targetRow) {
    throw new AppError(400, 'Выбранный целевой предмет не найден в магазине.');
  }
  if (targetRow.category !== 'pepega') {
    throw new AppError(400, 'Целевой предмет для этой механики должен относиться к категории «Пепега».');
  }

  if (typedEffect === 'passive_copy_item_income') {
    const visited = new Set<string>();
    if (selfItemId) {
      visited.add(selfItemId);
    }
    const nextStmt = db.prepare(
      'SELECT effect_type, effect_payload FROM shop_items WHERE id = ?'
    );
    let currentId: string | null = targetItemId;
    while (currentId) {
      if (visited.has(currentId)) {
        throw new AppError(
          400,
          'Нельзя создавать циклические ссылки копирования пассивного дохода между пепегами.'
        );
      }
      visited.add(currentId);
      const nextRow = nextStmt.get(currentId) as
        | { effect_type: string; effect_payload: string }
        | undefined;
      if (!nextRow || nextRow.effect_type !== 'passive_copy_item_income') {
        break;
      }
      currentId = getEffectTargetItemId(parseEffectPayload(nextRow.effect_payload));
    }
  }

  return {
    effectType: typedEffect,
    effectPayload: { target_item_id: targetItemId },
  };
}

function mapRowToDefinition(
  row: ShopItemRow,
  itemNameById?: ReadonlyMap<string, string>
): ShopItemDefinition {
  const rawEffectType = (row.effect_type || 'none') as ShopItemEffectType;
  const effectType: ShopItemEffectType = VALID_SHOP_EFFECT_TYPES.has(rawEffectType)
    ? rawEffectType
    : 'none';
  const effectPayload = parseEffectPayload(row.effect_payload);
  const targetId = isTargetedPassiveEffect(effectType)
    ? getEffectTargetItemId(effectPayload)
    : null;
  const targetItemName =
    targetId && itemNameById ? (itemNameById.get(targetId) ?? null) : null;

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
    stock_remaining: row.stock_remaining ?? null,
    effect_type: effectType,
    effect_payload: effectPayload,
    effect_target_item_name: targetItemName,
    usable: Boolean(row.usable),
    is_active: Boolean(row.is_active),
    sellable: Boolean(row.sellable),
    sell_price: row.sell_price ?? 0,
    daily_passive_bonus: row.daily_passive_bonus ?? 0,
    tradable: Boolean(row.tradable),
    wall_mountable: (row.category || 'collectible') === 'collectible' && Boolean(row.wall_mountable),
    custom_wall_image:
      (row.category || 'collectible') === 'collectible' &&
      Boolean(row.wall_mountable) &&
      Boolean(row.custom_wall_image),
    eldoria_reward: Boolean(row.eldoria_reward),
    sort_order: row.sort_order,
  };
}

export type UserItemAcquisitionSource = 'purchase' | 'craft' | 'eldoria_quest';

export function getEffectiveItemLimit(def: {
  stackable: boolean | number;
  max_per_user: number | null;
}): number | null {
  return !def.stackable ? 1 : def.max_per_user;
}

function getEffectiveLimit(def: Pick<ShopItemDefinition, 'stackable' | 'max_per_user'>): number | null {
  return getEffectiveItemLimit(def);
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

function getLockedOutgoingQuantity(db: AppDatabase, userId: number, itemId: string): number {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(offered_quantity), 0) AS locked
       FROM item_trades
       WHERE sender_id = ? AND offered_item_id = ? AND status = 'pending'`
    )
    .get(userId, itemId) as { locked: number } | undefined;
  return row?.locked ?? 0;
}

export function getLockedOutgoingCoins(db: AppDatabase, userId: number): number {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(offered_coins), 0) AS locked
       FROM item_trades
       WHERE sender_id = ? AND status = 'pending'`
    )
    .get(userId) as { locked: number } | undefined;
  return row?.locked ?? 0;
}

function validateTradeCoins(raw: unknown): number {
  if (raw === undefined || raw === null || raw === '') {
    return 0;
  }
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 0 || num > 1_000_000) {
    throw new AppError(400, 'Сумма е-баллов в обмене должна быть целым числом от 0 до 1 000 000.');
  }
  return num;
}

function getOwnedQuantity(db: AppDatabase, userId: number, itemId: string): number {
  const row = db
    .prepare('SELECT quantity FROM user_inventory WHERE user_id = ? AND item_id = ?')
    .get(userId, itemId) as { quantity: number } | undefined;
  return row?.quantity ?? 0;
}

export function getAcquiredQuantity(db: AppDatabase, userId: number, itemId: string): number {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(quantity), 0) AS total
       FROM user_item_acquisitions
       WHERE user_id = ? AND item_id = ?`
    )
    .get(userId, itemId) as { total: number } | undefined;
  return row?.total ?? 0;
}

export function getUserItemLimitUsage(
  db: AppDatabase,
  userId: number,
  itemId: string
): { owned: number; acquired: number; used: number } {
  const owned = getOwnedQuantity(db, userId, itemId);
  const acquired = getAcquiredQuantity(db, userId, itemId);
  return {
    owned,
    acquired,
    used: Math.max(owned, acquired),
  };
}

export function recordUserItemAcquisition(
  db: AppDatabase,
  userId: number,
  itemId: string,
  quantity: number,
  source: UserItemAcquisitionSource
): void {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new AppError(400, 'Количество получаемого предмета должно быть положительным целым числом.');
  }
  db.prepare(
    `INSERT INTO user_item_acquisitions (user_id, item_id, quantity, source)
     VALUES (?, ?, ?, ?)`
  ).run(userId, itemId, quantity, source);
}

function trimExcessDenWallPlacementsForItem(
  db: AppDatabase,
  userId: number,
  itemId: string,
  ownedQuantity: number
): void {
  const safeOwned = Math.max(0, Math.floor(ownedQuantity));
  const placedRows = db
    .prepare(
      `SELECT id
       FROM den_wall_placements
       WHERE user_id = ? AND item_id = ?
       ORDER BY z_index DESC, id DESC`
    )
    .all(userId, itemId) as Array<{ id: number }>;

  const excess = placedRows.length - safeOwned;
  if (excess <= 0) return;

  const deleteStmt = db.prepare('DELETE FROM den_wall_placements WHERE id = ? AND user_id = ?');
  for (let i = 0; i < excess; i += 1) {
    deleteStmt.run(placedRows[i].id, userId);
  }
}

function releaseTradePassiveCooldown(
  db: AppDatabase,
  userId: number,
  itemId: string,
  amount: number
): void {
  const dateKey = getTodayDateKey();
  const existing = db
    .prepare(
      `SELECT locked_quantity
       FROM inventory_trade_passive_cooldown
       WHERE user_id = ? AND item_id = ? AND date_key = ?`
    )
    .get(userId, itemId, dateKey) as { locked_quantity: number } | undefined;

  if (!existing) return;

  const nextLocked = Math.max(0, existing.locked_quantity - amount);
  if (nextLocked === 0) {
    db.prepare(
      `DELETE FROM inventory_trade_passive_cooldown
       WHERE user_id = ? AND item_id = ? AND date_key = ?`
    ).run(userId, itemId, dateKey);
  } else {
    db.prepare(
      `UPDATE inventory_trade_passive_cooldown
       SET locked_quantity = ?
       WHERE user_id = ? AND item_id = ? AND date_key = ?`
    ).run(nextLocked, userId, itemId, dateKey);
  }
}

function decrementInventory(
  db: AppDatabase,
  userId: number,
  itemId: string,
  amount: number,
  options?: { skipDenTrim?: boolean }
): number {
  const existing = db
    .prepare('SELECT id, quantity FROM user_inventory WHERE user_id = ? AND item_id = ?')
    .get(userId, itemId) as { id: number; quantity: number } | undefined;

  if (!existing || existing.quantity < amount) {
    throw new AppError(400, 'В инвентаре недостаточно предметов для выполнения операции.');
  }

  const remaining = existing.quantity - amount;
  if (remaining <= 0) {
    db.prepare('DELETE FROM user_inventory WHERE id = ? AND user_id = ?').run(existing.id, userId);
    if (!options?.skipDenTrim) {
      trimExcessDenWallPlacementsForItem(db, userId, itemId, 0);
    }
    releaseTradePassiveCooldown(db, userId, itemId, amount);
    return 0;
  }

  db.prepare(
    `UPDATE user_inventory
     SET quantity = ?, updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(remaining, existing.id, userId);
  if (!options?.skipDenTrim) {
    trimExcessDenWallPlacementsForItem(db, userId, itemId, remaining);
  }
  releaseTradePassiveCooldown(db, userId, itemId, amount);
  return remaining;
}

function incrementInventory(db: AppDatabase, userId: number, itemId: string, amount: number): void {
  db.prepare(
    `INSERT INTO user_inventory (user_id, item_id, quantity)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id, item_id) DO UPDATE SET
       quantity = user_inventory.quantity + excluded.quantity,
       updated_at = datetime('now')`
  ).run(userId, itemId, amount);
}

const SHOP_ITEM_COLUMNS = `
  si.id,
  si.name,
  si.description,
  si.price,
  si.category,
  si.icon_key,
  si.icon_url,
  si.stackable,
  si.max_per_user,
  si.stock_remaining,
  si.effect_type,
  si.effect_payload,
  si.usable,
  si.is_active,
  si.sellable,
  si.sell_price,
  si.daily_passive_bonus,
  si.tradable,
  si.wall_mountable,
  si.custom_wall_image,
  si.eldoria_reward,
  si.sort_order
`;

/**
 * Synchronizes built-in declarative items from `SHOP_ITEMS_CATALOG` into `shop_items`.
 * Idempotent and safe to run on every startup without disturbing custom DB-added items
 * or admin-customized settings.
 */
export function syncShopCatalog(db: AppDatabase): void {
  const upsertStmt = db.prepare(`
    INSERT INTO shop_items (
      id, name, description, price, category, icon_key, icon_url,
      stackable, max_per_user, stock_remaining, effect_type, effect_payload, usable, is_active,
      sellable, sell_price, daily_passive_bonus, tradable, wall_mountable, custom_wall_image, eldoria_reward, sort_order
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.name ELSE excluded.name END,
      description = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.description ELSE excluded.description END,
      price = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.price ELSE excluded.price END,
      category = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.category ELSE excluded.category END,
      icon_key = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.icon_key ELSE excluded.icon_key END,
      icon_url = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.icon_url ELSE excluded.icon_url END,
      stackable = excluded.stackable,
      max_per_user = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.max_per_user ELSE excluded.max_per_user END,
      stock_remaining = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.stock_remaining ELSE excluded.stock_remaining END,
      effect_type = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.effect_type ELSE excluded.effect_type END,
      effect_payload = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.effect_payload ELSE excluded.effect_payload END,
      usable = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.usable ELSE excluded.usable END,
      is_active = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.is_active ELSE excluded.is_active END,
      sellable = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.sellable ELSE excluded.sellable END,
      sell_price = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.sell_price ELSE excluded.sell_price END,
      daily_passive_bonus = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.daily_passive_bonus ELSE excluded.daily_passive_bonus END,
      tradable = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.tradable ELSE excluded.tradable END,
      wall_mountable = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.wall_mountable ELSE excluded.wall_mountable END,
      custom_wall_image = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.custom_wall_image ELSE excluded.custom_wall_image END,
      eldoria_reward = CASE WHEN shop_items.admin_customized = 1 THEN shop_items.eldoria_reward ELSE excluded.eldoria_reward END,
      sort_order = excluded.sort_order,
      updated_at = datetime('now')
  `);

  const tx = db.transaction(() => {
    for (const item of SHOP_ITEMS_CATALOG) {
      const isWallMountable = item.category === 'collectible' && Boolean(item.wall_mountable);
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
        item.stock_remaining,
        item.effect_type,
        JSON.stringify(item.effect_payload ?? {}),
        item.usable ? 1 : 0,
        item.is_active ? 1 : 0,
        item.sellable ? 1 : 0,
        item.sell_price,
        item.daily_passive_bonus,
        item.tradable ? 1 : 0,
        isWallMountable ? 1 : 0,
        isWallMountable && item.custom_wall_image ? 1 : 0,
        item.eldoria_reward ? 1 : 0,
        item.sort_order
      );
    }
  });

  tx.immediate();
}

function buildShopItemDto(
  def: ShopItemDefinition,
  ownedQuantity: number,
  acquiredQuantity: number,
  userBalance: number
): ShopItemDTO {
  const effectiveLimit = getEffectiveLimit(def);
  const limitUsedQuantity = Math.max(ownedQuantity, acquiredQuantity);
  const maxReached = effectiveLimit !== null && limitUsedQuantity >= effectiveLimit;
  const stockSoldOut = def.stock_remaining !== null && def.stock_remaining <= 0;
  const canPurchase = def.is_active && !maxReached && !stockSoldOut && userBalance >= def.price;

  return {
    ...def,
    owned_quantity: ownedQuantity,
    acquired_quantity: acquiredQuantity,
    limit_used_quantity: limitUsedQuantity,
    max_reached: maxReached,
    stock_sold_out: stockSoldOut,
    can_purchase: canPurchase,
  };
}

export function listShopItemsForUser(db: AppDatabase, userId: number): ShopItemDTO[] {
  const userRow = db
    .prepare('SELECT coins_balance FROM users WHERE id = ?')
    .get(userId) as { coins_balance: number } | undefined;
  const userBalance = userRow?.coins_balance ?? 0;
  const lockedOutgoingCoins = getLockedOutgoingCoins(db, userId);
  const availableBalance = Math.max(0, userBalance - lockedOutgoingCoins);

  const rows = db
    .prepare(
      `SELECT
         ${SHOP_ITEM_COLUMNS},
         COALESCE(ui.quantity, 0) AS owned_quantity,
         COALESCE((
           SELECT SUM(ua.quantity)
           FROM user_item_acquisitions ua
           WHERE ua.user_id = ? AND ua.item_id = si.id
         ), 0) AS acquired_quantity
       FROM shop_items si
       LEFT JOIN user_inventory ui
         ON ui.item_id = si.id AND ui.user_id = ?
       WHERE si.is_active = 1
       ORDER BY si.sort_order ASC, si.id ASC`
    )
    .all(userId, userId) as Array<
    ShopItemRow & { owned_quantity: number; acquired_quantity: number }
  >;

  const itemNameById = loadShopItemNameMap(db);
  return rows.map((row) =>
    buildShopItemDto(
      mapRowToDefinition(row, itemNameById),
      row.owned_quantity,
      row.acquired_quantity ?? 0,
      availableBalance
    )
  );
}

export function listUserInventory(db: AppDatabase, userId: number): UserInventoryItemDTO[] {
  const dateKey = getTodayDateKey();
  const rows = db
    .prepare(
      `SELECT
         ui.id AS inventory_id,
         ui.quantity,
         COALESCE((
           SELECT SUM(it.offered_quantity)
           FROM item_trades it
           WHERE it.sender_id = ui.user_id
             AND it.offered_item_id = ui.item_id
             AND it.status = 'pending'
         ), 0) AS locked_quantity,
         COALESCE(cd.locked_quantity, 0) AS trade_cooldown_quantity,
         ui.acquired_at,
         ui.updated_at AS inventory_updated_at,
         ${SHOP_ITEM_COLUMNS}
       FROM user_inventory ui
       JOIN shop_items si ON si.id = ui.item_id
       LEFT JOIN inventory_trade_passive_cooldown cd
         ON cd.user_id = ui.user_id
        AND cd.item_id = ui.item_id
        AND cd.date_key = ?
       WHERE ui.user_id = ? AND ui.quantity > 0
       ORDER BY ui.updated_at DESC, ui.id DESC`
    )
    .all(dateKey, userId) as InventoryJoinedRow[];

  const itemNameById = loadShopItemNameMap(db);
  return rows.map((row) => ({
    id: row.inventory_id,
    item_id: row.id,
    quantity: row.quantity,
    locked_quantity: row.locked_quantity ?? 0,
    trade_cooldown_quantity: Math.min(row.quantity, row.trade_cooldown_quantity ?? 0),
    acquired_at: row.acquired_at,
    updated_at: row.inventory_updated_at,
    item: mapRowToDefinition(row, itemNameById),
  }));
}

export function listInventoryUsers(db: AppDatabase): InventoryUserSummaryDTO[] {
  const dateKey = getTodayDateKey();
  const users = db
    .prepare(
      `SELECT id, username, role
       FROM users
       WHERE is_active = 1
       ORDER BY LOWER(username) ASC, id ASC`
    )
    .all() as Array<{ id: number; username: string; role: 'user' | 'premium' | 'admin' }>;

  const invRows = db
    .prepare(
      `SELECT
         ui.user_id,
         si.id AS item_id,
         si.name AS item_name,
         si.category,
         ui.quantity,
         COALESCE(cd.locked_quantity, 0) AS trade_locked_qty,
         si.daily_passive_bonus,
         si.effect_type,
         si.effect_payload
       FROM user_inventory ui
       JOIN shop_items si ON si.id = ui.item_id
       LEFT JOIN inventory_trade_passive_cooldown cd
         ON cd.user_id = ui.user_id
        AND cd.item_id = ui.item_id
        AND cd.date_key = ?
       WHERE ui.quantity > 0`
    )
    .all(dateKey) as Array<{
    user_id: number;
    item_id: string;
    item_name: string;
    category: string;
    quantity: number;
    trade_locked_qty: number;
    daily_passive_bonus: number;
    effect_type: string;
    effect_payload: string;
  }>;

  const itemNameById = loadShopItemNameMap(db);
  const rowsByUser = new Map<number, typeof invRows>();
  for (const row of invRows) {
    const list = rowsByUser.get(row.user_id) ?? [];
    list.push(row);
    rowsByUser.set(row.user_id, list);
  }

  return users.map((u) => {
    const ownedRows = rowsByUser.get(u.id) ?? [];
    const totalItemsCount = ownedRows.reduce((sum, r) => sum + r.quantity, 0);
    const eligibleRows = ownedRows
      .map((r) => ({
        ...r,
        eligible_quantity: Math.max(0, r.quantity - (r.trade_locked_qty ?? 0)),
      }))
      .filter((r) => r.eligible_quantity > 0);
    const calculated = calculateInventoryPassiveBonus(
      eligibleRows.map((r) => ({
        item_id: r.item_id,
        item_name: r.item_name,
        category: VALID_SHOP_CATEGORIES.has(r.category as ShopItemCategory)
          ? (r.category as ShopItemCategory)
          : 'collectible',
        quantity: r.eligible_quantity,
        daily_passive_bonus: r.daily_passive_bonus ?? 0,
        effect_type: VALID_SHOP_EFFECT_TYPES.has(r.effect_type as ShopItemEffectType)
          ? (r.effect_type as ShopItemEffectType)
          : 'none',
        effect_payload: parseEffectPayload(r.effect_payload),
      })),
      itemNameById
    );
    return {
      id: u.id,
      username: u.username,
      role: u.role,
      total_items_count: totalItemsCount,
      total_daily_bonus: calculated.total_daily_bonus,
    };
  });
}

export function getUserInventoryOverview(
  db: AppDatabase,
  targetUserId: number,
  dateKey = getTodayDateKey()
): UserInventoryOverviewDTO {
  const userRow = db
    .prepare(
      `SELECT id, username, role
       FROM users
       WHERE id = ? AND is_active = 1`
    )
    .get(targetUserId) as
    | { id: number; username: string; role: 'user' | 'premium' | 'admin' }
    | undefined;

  if (!userRow) {
    throw new AppError(404, 'Пользователь не найден.');
  }

  return {
    user: userRow,
    items: listUserInventory(db, targetUserId),
    passive_bonus: buildPassiveBonusStatus(db, targetUserId, dateKey),
  };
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
      .prepare(`SELECT ${SHOP_ITEM_COLUMNS} FROM shop_items si WHERE si.id = ?`)
      .get(itemId) as ShopItemRow | undefined;

    if (!itemRow || !itemRow.is_active) {
      throw new AppError(404, 'Предмет не найден в магазине.');
    }

    const def = mapRowToDefinition(itemRow, loadShopItemNameMap(db));

    const userRow = db
      .prepare('SELECT id, coins_balance, is_active FROM users WHERE id = ?')
      .get(userId) as { id: number; coins_balance: number; is_active: number } | undefined;

    if (!userRow || !userRow.is_active) {
      throw new AppError(403, 'Аккаунт пользователя недоступен для покупок.');
    }

    const { used: currentLimitUsed } = getUserItemLimitUsage(db, userId, itemId);
    const effectiveLimit = getEffectiveLimit(def);

    if (effectiveLimit !== null && currentLimitUsed + quantity > effectiveLimit) {
      throw new AppError(
        400,
        effectiveLimit === 1
          ? 'Достигнут лимит получения этого предмета на игрока (максимум 1 шт., учитывая покупки, крафт и награды Элдории).'
          : `Достигнут лимит получения этого предмета на игрока (максимум ${effectiveLimit} шт., учитывая покупки, крафт и награды Элдории).`
      );
    }

    if (def.stock_remaining !== null) {
      if (def.stock_remaining <= 0) {
        throw new AppError(400, 'Предмет распродан в магазине.');
      }
      if (def.stock_remaining < quantity) {
        throw new AppError(400, `В магазине осталось только ${def.stock_remaining} шт.`);
      }
    }

    const totalPrice = def.price * quantity;
    if (!Number.isSafeInteger(totalPrice) || totalPrice < 0) {
      throw new AppError(400, 'Некорректная стоимость покупки.');
    }

    const lockedOutgoingCoins = getLockedOutgoingCoins(db, userId);
    const availableBalance = Math.max(0, userRow.coins_balance - lockedOutgoingCoins);
    if (availableBalance < totalPrice) {
      throw new AppError(
        400,
        lockedOutgoingCoins > 0
          ? `Недостаточно свободных е-баллов (нужно ${totalPrice}, доступно ${availableBalance}, в активных обменах зарезервировано ${lockedOutgoingCoins}).`
          : `Недостаточно е-баллов. Нужно ${totalPrice}, у вас ${userRow.coins_balance}.`
      );
    }

    // Deduct balance atomically with optimistic balance guard accounting for trade escrow
    if (totalPrice > 0) {
      const updateResult = db
        .prepare(
          'UPDATE users SET coins_balance = coins_balance - ? WHERE id = ? AND coins_balance >= ?'
        )
        .run(totalPrice, userId, totalPrice + lockedOutgoingCoins);

      if (updateResult.changes !== 1) {
        throw new AppError(400, 'Недостаточно свободных е-баллов для завершения покупки.');
      }

      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason, related_shop_item_id)
         VALUES (?, ?, 'shop_purchase', ?)`
      ).run(userId, -totalPrice, itemId);
    }

    let updatedDef = def;
    if (def.stock_remaining !== null) {
      const stockUpdate = db
        .prepare(
          `UPDATE shop_items
           SET stock_remaining = stock_remaining - ?, updated_at = datetime('now')
           WHERE id = ? AND stock_remaining >= ?`
        )
        .run(quantity, itemId, quantity);

      if (stockUpdate.changes !== 1) {
        throw new AppError(400, 'В магазине недостаточно экземпляров этого предмета.');
      }

      updatedDef = {
        ...def,
        stock_remaining: def.stock_remaining - quantity,
      };
    }

    db.prepare(
      `INSERT INTO shop_purchases (user_id, item_id, quantity, unit_price, total_price)
       VALUES (?, ?, ?, ?, ?)`
    ).run(userId, itemId, quantity, def.price, totalPrice);

    incrementInventory(db, userId, itemId, quantity);
    recordUserItemAcquisition(db, userId, itemId, quantity, 'purchase');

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

    const lockedQty = getLockedOutgoingQuantity(db, userId, itemId);
    const updatedAcquiredQty = getAcquiredQuantity(db, userId, itemId);

    const inventoryItem: UserInventoryItemDTO = {
      id: updatedInv.id,
      item_id: updatedDef.id,
      quantity: updatedInv.quantity,
      locked_quantity: lockedQty,
      acquired_at: updatedInv.acquired_at,
      updated_at: updatedInv.updated_at,
      item: updatedDef,
    };

    return {
      item: buildShopItemDto(
        updatedDef,
        updatedInv.quantity,
        updatedAcquiredQty,
        Math.max(0, updatedUser.coins_balance - lockedOutgoingCoins)
      ),
      inventory_item: inventoryItem,
      coins_balance: updatedUser.coins_balance,
      spent_coins: totalPrice,
      quantity,
    };
  });

  return tx.immediate();
}

/**
 * Sells owned units of an inventory item back for e-coins atomically.
 * Respects `sellable`, `sell_price`, and units locked in pending outgoing trades.
 */
export function sellInventoryItem(
  db: AppDatabase,
  userId: number,
  rawItemId: unknown,
  rawQuantity?: unknown
): ShopSellResponseDTO {
  const itemId = validateItemId(rawItemId);
  const quantity = validateQuantity(rawQuantity);

  const tx = db.transaction(() => {
    const userRow = db
      .prepare('SELECT id, coins_balance, is_active FROM users WHERE id = ?')
      .get(userId) as { id: number; coins_balance: number; is_active: number } | undefined;

    if (!userRow || !userRow.is_active) {
      throw new AppError(403, 'Аккаунт пользователя недоступен.');
    }

    const row = db
      .prepare(
        `SELECT
           ui.id AS inventory_id,
           ui.quantity,
           0 AS locked_quantity,
           ui.acquired_at,
           ui.updated_at AS inventory_updated_at,
           ${SHOP_ITEM_COLUMNS}
         FROM user_inventory ui
         JOIN shop_items si ON si.id = ui.item_id
         WHERE ui.user_id = ? AND ui.item_id = ? AND ui.quantity > 0`
      )
      .get(userId, itemId) as InventoryJoinedRow | undefined;

    if (!row) {
      throw new AppError(404, 'У вас нет этого предмета в инвентаре.');
    }

    const def = mapRowToDefinition(row);
    if (!def.sellable) {
      throw new AppError(400, 'Продажа этого предмета из инвентаря отключена.');
    }

    if (row.quantity < quantity) {
      throw new AppError(
        400,
        `В инвентаре недостаточно предметов для продажи (у вас ${row.quantity} шт.).`
      );
    }

    const lockedQty = getLockedOutgoingQuantity(db, userId, itemId);
    const availableToSell = row.quantity - lockedQty;
    if (availableToSell < quantity) {
      throw new AppError(
        400,
        availableToSell <= 0
          ? 'Все экземпляры этого предмета сейчас участвуют в активных обменах. Сначала отмените обмен.'
          : `Свободно для продажи только ${availableToSell} шт. — остальные зарезервированы в активных обменах.`
      );
    }

    const earnedCoins = def.sell_price * quantity;
    if (!Number.isSafeInteger(earnedCoins) || earnedCoins < 0) {
      throw new AppError(400, 'Некорректная сумма продажи.');
    }

    const remainingQuantity = decrementInventory(db, userId, itemId, quantity);
    if (remainingQuantity === 0 && isCosmeticEffect(def.effect_type)) {
      reconcileUserMiniGameCosmetics(db, userId);
    }

    if (earnedCoins > 0) {
      db.prepare('UPDATE users SET coins_balance = coins_balance + ? WHERE id = ?').run(
        earnedCoins,
        userId
      );
      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason, related_shop_item_id)
         VALUES (?, ?, 'shop_sell', ?)`
      ).run(userId, earnedCoins, itemId);
    }

    const updatedUser = db
      .prepare('SELECT coins_balance FROM users WHERE id = ?')
      .get(userId) as { coins_balance: number };

    return {
      item_id: def.id,
      item_name: def.name,
      sold_quantity: quantity,
      unit_sell_price: def.sell_price,
      earned_coins: earnedCoins,
      remaining_quantity: remainingQuantity,
      coins_balance: updatedUser.coins_balance,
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
           0 AS locked_quantity,
           ui.acquired_at,
           ui.updated_at AS inventory_updated_at,
           ${SHOP_ITEM_COLUMNS}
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

    if (!isCosmeticEffect(def.effect_type)) {
      const lockedQty = getLockedOutgoingQuantity(db, userId, itemId);
      if (row.quantity - lockedQty < 1) {
        throw new AppError(400, 'Этот предмет сейчас зарезервирован в активном обмене.');
      }
    }

    const handler = getShopEffectHandler(def.effect_type);
    const execution = handler({ db, userId, item: def, payload });

    let remainingQuantity = row.quantity;
    if (execution.consumeUnit) {
      remainingQuantity = decrementInventory(db, userId, itemId, 1);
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

function reconcileUserMiniGameCosmetics(db: AppDatabase, userId: number): UserMiniGameCosmeticsDTO {
  const row = db
    .prepare('SELECT dino_skin, subway_dino_color FROM user_minigame_cosmetics WHERE user_id = ?')
    .get(userId) as { dino_skin: string; subway_dino_color: string } | undefined;

  let dinoSkin: DinoSkinKey = row?.dino_skin === 'nyan_cat' ? 'nyan_cat' : 'default';
  let subwayDinoColor: 'default' | SubwayDinoColorKey = isValidSubwayDinoColor(
    row?.subway_dino_color
  )
    ? row.subway_dino_color
    : 'default';

  if (dinoSkin !== 'default' || subwayDinoColor !== 'default') {
    const ownedCosmetics = db
      .prepare(
        `SELECT si.effect_type, si.effect_payload
         FROM user_inventory ui
         JOIN shop_items si ON si.id = ui.item_id
         WHERE ui.user_id = ? AND ui.quantity > 0 AND si.category = 'cosmetic'`
      )
      .all(userId) as Array<{ effect_type: string; effect_payload: string }>;

    let changed = false;
    if (dinoSkin === 'nyan_cat') {
      const hasNyan = ownedCosmetics.some((c) => c.effect_type === 'cosmetic_dino_nyan_cat');
      if (!hasNyan) {
        dinoSkin = 'default';
        changed = true;
      }
    }

    if (subwayDinoColor !== 'default') {
      const hasColor = ownedCosmetics.some(
        (c) =>
          c.effect_type === 'cosmetic_subway_dino_color' &&
          getEffectSubwayColor(parseEffectPayload(c.effect_payload)) === subwayDinoColor
      );
      if (!hasColor) {
        subwayDinoColor = 'default';
        changed = true;
      }
    }

    if (changed) {
      db.prepare(
        `UPDATE user_minigame_cosmetics
         SET dino_skin = ?, subway_dino_color = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(dinoSkin, subwayDinoColor, userId);
    }
  }

  return {
    dino_skin: dinoSkin,
    subway_dino_color: subwayDinoColor,
  };
}

export function getUserMiniGameCosmetics(
  db: AppDatabase,
  userId: number
): UserMiniGameCosmeticsDTO {
  return reconcileUserMiniGameCosmetics(db, userId);
}

// ---------------------------------------------------------------------------
// Passive daily bonus for inventory items
// ---------------------------------------------------------------------------

function getPreviousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function hasVisitedOnDate(db: AppDatabase, userId: number, dateKey: string): boolean {
  const row = db
    .prepare('SELECT 1 FROM user_daily_visits WHERE user_id = ? AND date_key = ?')
    .get(userId, dateKey);
  return Boolean(row);
}

function buildPassiveBonusStatus(
  db: AppDatabase,
  userId: number,
  dateKey: string
): InventoryPassiveBonusStatusDTO {
  const rows = db
    .prepare(
      `SELECT
         si.id AS item_id,
         si.name AS item_name,
         si.category,
         ui.quantity,
         COALESCE(cd.locked_quantity, 0) AS trade_locked_qty,
         si.daily_passive_bonus,
         si.effect_type,
         si.effect_payload
       FROM user_inventory ui
       JOIN shop_items si ON si.id = ui.item_id
       LEFT JOIN inventory_trade_passive_cooldown cd
         ON cd.user_id = ui.user_id
        AND cd.item_id = ui.item_id
        AND cd.date_key = ?
       WHERE ui.user_id = ? AND ui.quantity > 0
       ORDER BY si.daily_passive_bonus DESC, si.sort_order ASC, si.id ASC`
    )
    .all(dateKey, userId) as Array<{
    item_id: string;
    item_name: string;
    category: string;
    quantity: number;
    trade_locked_qty: number;
    daily_passive_bonus: number;
    effect_type: string;
    effect_payload: string;
  }>;

  const itemNameById = loadShopItemNameMap(db);
  const eligibleRows = rows
    .map((r) => ({
      ...r,
      eligible_quantity: Math.max(0, r.quantity - (r.trade_locked_qty ?? 0)),
    }))
    .filter((r) => r.eligible_quantity > 0);

  const calculated = calculateInventoryPassiveBonus(
    eligibleRows.map((r) => ({
      item_id: r.item_id,
      item_name: r.item_name,
      category: VALID_SHOP_CATEGORIES.has(r.category as ShopItemCategory)
        ? (r.category as ShopItemCategory)
        : 'collectible',
      quantity: r.eligible_quantity,
      daily_passive_bonus: r.daily_passive_bonus ?? 0,
      effect_type: VALID_SHOP_EFFECT_TYPES.has(r.effect_type as ShopItemEffectType)
        ? (r.effect_type as ShopItemEffectType)
        : 'none',
      effect_payload: parseEffectPayload(r.effect_payload),
    })),
    itemNameById
  );

  const claimedRow = db
    .prepare(
      `SELECT amount
       FROM coin_transactions
       WHERE user_id = ? AND reason = 'inventory_passive_bonus' AND granted_date = ?`
    )
    .get(userId, dateKey) as { amount: number } | undefined;

  const userSettingRow = db
    .prepare('SELECT passive_bonus_require_prev_day_visit FROM users WHERE id = ?')
    .get(userId) as { passive_bonus_require_prev_day_visit?: number } | undefined;

  const requirePrevDayVisit = (userSettingRow?.passive_bonus_require_prev_day_visit ?? 1) !== 0;
  const previousDateKey = getPreviousDateKey(dateKey);
  const visitedPreviousDay = hasVisitedOnDate(db, userId, previousDateKey);
  const claimedToday = Boolean(claimedRow);
  const canClaimToday =
    !claimedToday &&
    calculated.total_daily_bonus > 0 &&
    (!requirePrevDayVisit || visitedPreviousDay);

  return {
    date_key: dateKey,
    total_daily_bonus: calculated.total_daily_bonus,
    claimed_today: claimedToday,
    claimed_amount_today: claimedRow?.amount ?? 0,
    total_inventory_items: calculated.total_inventory_items,
    total_pepega_items: calculated.total_pepega_items,
    global_percent_bonus: calculated.global_percent_bonus,
    subtotal_before_multiplier: calculated.subtotal_before_multiplier,
    breakdown: calculated.breakdown,
    require_previous_day_visit: requirePrevDayVisit,
    visited_previous_day: visitedPreviousDay,
    previous_date_key: previousDateKey,
    can_claim_today: canClaimToday,
  };
}

export function getInventoryPassiveBonusStatus(
  db: AppDatabase,
  userId: number,
  dateKey = getTodayDateKey()
): InventoryPassiveBonusStatusDTO {
  return buildPassiveBonusStatus(db, userId, dateKey);
}

/**
 * Idempotently grants today's passive daily bonus from owned inventory items.
 * Protected by both SQLite IMMEDIATE transaction and a unique index on
 * (user_id, reason, granted_date) where reason = 'inventory_passive_bonus'.
 */
export function claimInventoryPassiveBonus(
  db: AppDatabase,
  userId: number,
  dateKey = getTodayDateKey()
): ClaimPassiveBonusResponseDTO {
  const tx = db.transaction(() => {
    const user = db
      .prepare('SELECT id, coins_balance, is_active FROM users WHERE id = ?')
      .get(userId) as { id: number; coins_balance: number; is_active: number } | undefined;

    if (!user || !user.is_active) {
      return {
        granted: false,
        amount: 0,
        coins_balance: user?.coins_balance ?? 0,
        status: buildPassiveBonusStatus(db, userId, dateKey),
      };
    }

    const statusBefore = buildPassiveBonusStatus(db, userId, dateKey);
    if (
      statusBefore.claimed_today ||
      statusBefore.total_daily_bonus <= 0 ||
      !statusBefore.can_claim_today
    ) {
      return {
        granted: false,
        amount: 0,
        coins_balance: user.coins_balance,
        status: statusBefore,
      };
    }

    const bonusAmount = statusBefore.total_daily_bonus;
    const primaryItemId = statusBefore.breakdown.length === 1 ? statusBefore.breakdown[0].item_id : null;

    try {
      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason, related_shop_item_id, granted_date)
         VALUES (?, ?, 'inventory_passive_bonus', ?, ?)`
      ).run(userId, bonusAmount, primaryItemId, dateKey);

      db.prepare('UPDATE users SET coins_balance = coins_balance + ? WHERE id = ?').run(
        bonusAmount,
        userId
      );

      const updated = db
        .prepare('SELECT coins_balance FROM users WHERE id = ?')
        .get(userId) as { coins_balance: number };

      return {
        granted: true,
        amount: bonusAmount,
        coins_balance: updated.coins_balance,
        status: buildPassiveBonusStatus(db, userId, dateKey),
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '';
      if (message.includes('UNIQUE constraint failed')) {
        return {
          granted: false,
          amount: 0,
          coins_balance: user.coins_balance,
          status: buildPassiveBonusStatus(db, userId, dateKey),
        };
      }
      throw err;
    }
  });

  return tx.immediate();
}

export function grantInventoryPassiveBonusToAllActiveUsers(
  db: AppDatabase,
  dateKey = getTodayDateKey()
): { processedUsers: number; grantedCount: number } {
  const candidates = db
    .prepare(
      `SELECT DISTINCT u.id
       FROM users u
       JOIN user_inventory ui ON ui.user_id = u.id AND ui.quantity > 0
       JOIN shop_items si ON si.id = ui.item_id AND (si.daily_passive_bonus > 0 OR (si.category = 'pepega' AND si.effect_type != 'none'))
       WHERE u.is_active = 1`
    )
    .all() as Array<{ id: number }>;

  let grantedCount = 0;
  for (const row of candidates) {
    const res = claimInventoryPassiveBonus(db, row.id, dateKey);
    if (res.granted) {
      grantedCount += 1;
    }
  }

  return { processedUsers: candidates.length, grantedCount };
}

// ---------------------------------------------------------------------------
// Peer-to-peer inventory trading
// ---------------------------------------------------------------------------

function getTradeByIdHydrated(db: AppDatabase, tradeId: number): ItemTradeDTO {
  const row = db
    .prepare(
      `SELECT
         it.id,
         it.status,
         it.sender_id,
         su.username AS sender_username,
         it.recipient_id,
         ru.username AS recipient_username,
         it.offered_item_id,
         osi.name AS offered_item_name,
         osi.icon_key AS offered_item_icon_key,
         osi.icon_url AS offered_item_icon_url,
         it.offered_quantity,
         it.offered_coins,
         it.requested_item_id,
         rsi.name AS requested_item_name,
         rsi.icon_key AS requested_item_icon_key,
         rsi.icon_url AS requested_item_icon_url,
         it.requested_quantity,
         it.requested_coins,
         it.note,
         it.created_at,
         it.resolved_at
       FROM item_trades it
       JOIN users su ON su.id = it.sender_id
       JOIN users ru ON ru.id = it.recipient_id
       LEFT JOIN shop_items osi ON osi.id = it.offered_item_id
       LEFT JOIN shop_items rsi ON rsi.id = it.requested_item_id
       WHERE it.id = ?`
    )
    .get(tradeId) as TradeJoinedRow | undefined;

  if (!row) {
    throw new AppError(404, 'Предложение обмена не найдено.');
  }

  return {
    id: row.id,
    status: row.status,
    sender_id: row.sender_id,
    sender_username: row.sender_username,
    recipient_id: row.recipient_id,
    recipient_username: row.recipient_username,
    offered_item_id: row.offered_item_id ?? null,
    offered_item_name: row.offered_item_name ?? null,
    offered_item_icon_key: row.offered_item_icon_key ?? null,
    offered_item_icon_url: row.offered_item_icon_url ?? null,
    offered_quantity: row.offered_quantity ?? 0,
    offered_coins: row.offered_coins ?? 0,
    requested_item_id: row.requested_item_id ?? null,
    requested_item_name: row.requested_item_name ?? null,
    requested_item_icon_key: row.requested_item_icon_key ?? null,
    requested_item_icon_url: row.requested_item_icon_url ?? null,
    requested_quantity: row.requested_quantity ?? 0,
    requested_coins: row.requested_coins ?? 0,
    note: row.note ?? null,
    created_at: row.created_at,
    resolved_at: row.resolved_at ?? null,
  };
}

export function listTradePartners(db: AppDatabase, currentUserId: number): TradePartnerDTO[] {
  const users = db
    .prepare(
      `SELECT id, username, role
       FROM users
       WHERE is_active = 1 AND id != ?
       ORDER BY LOWER(username) ASC, id ASC`
    )
    .all(currentUserId) as Array<{ id: number; username: string; role: 'user' | 'premium' | 'admin' }>;

  const invRows = db
    .prepare(
      `SELECT
         ui.user_id,
         ui.item_id,
         ui.quantity,
         COALESCE((
           SELECT SUM(it.offered_quantity)
           FROM item_trades it
           WHERE it.sender_id = ui.user_id
             AND it.offered_item_id = ui.item_id
             AND it.status = 'pending'
         ), 0) AS locked_quantity,
         si.name,
         si.icon_key,
         si.icon_url,
         si.category,
         si.max_per_user,
         si.stackable,
         si.daily_passive_bonus,
         si.sell_price,
         si.sellable
       FROM user_inventory ui
       JOIN shop_items si ON si.id = ui.item_id
       WHERE ui.user_id != ? AND ui.quantity > 0 AND si.tradable = 1
       ORDER BY si.sort_order ASC, si.id ASC`
    )
    .all(currentUserId) as Array<{
    user_id: number;
    item_id: string;
    quantity: number;
    locked_quantity: number;
    name: string;
    icon_key: string;
    icon_url: string | null;
    category: string;
    max_per_user: number | null;
    stackable: number;
    daily_passive_bonus: number;
    sell_price: number;
    sellable: number;
  }>;

  const byUser = new Map<number, TradePartnerInventoryItemDTO[]>();
  for (const row of invRows) {
    const available = Math.max(0, row.quantity - (row.locked_quantity ?? 0));
    if (available <= 0) continue;
    const list = byUser.get(row.user_id) ?? [];
    list.push({
      item_id: row.item_id,
      name: row.name,
      icon_key: row.icon_key,
      icon_url: row.icon_url ?? null,
      category: (row.category || 'collectible') as ShopItemCategory,
      quantity: row.quantity,
      available_quantity: available,
      max_per_user: row.max_per_user ?? null,
      stackable: Boolean(row.stackable),
      daily_passive_bonus: row.daily_passive_bonus ?? 0,
      sell_price: row.sell_price ?? 0,
      sellable: Boolean(row.sellable),
    });
    byUser.set(row.user_id, list);
  }

  return users.map((u) => ({
    id: u.id,
    username: u.username,
    role: u.role,
    tradable_items: byUser.get(u.id) ?? [],
  }));
}

export function listUserTrades(db: AppDatabase, userId: number, limit = 100): ItemTradeDTO[] {
  const rows = db
    .prepare(
      `SELECT
         it.id,
         it.status,
         it.sender_id,
         su.username AS sender_username,
         it.recipient_id,
         ru.username AS recipient_username,
         it.offered_item_id,
         osi.name AS offered_item_name,
         osi.icon_key AS offered_item_icon_key,
         osi.icon_url AS offered_item_icon_url,
         it.offered_quantity,
         it.offered_coins,
         it.requested_item_id,
         rsi.name AS requested_item_name,
         rsi.icon_key AS requested_item_icon_key,
         rsi.icon_url AS requested_item_icon_url,
         it.requested_quantity,
         it.requested_coins,
         it.note,
         it.created_at,
         it.resolved_at
       FROM item_trades it
       JOIN users su ON su.id = it.sender_id
       JOIN users ru ON ru.id = it.recipient_id
       LEFT JOIN shop_items osi ON osi.id = it.offered_item_id
       LEFT JOIN shop_items rsi ON rsi.id = it.requested_item_id
       WHERE it.sender_id = ? OR it.recipient_id = ?
       ORDER BY CASE WHEN it.status = 'pending' THEN 0 ELSE 1 END ASC, it.id DESC
       LIMIT ?`
    )
    .all(userId, userId, limit) as TradeJoinedRow[];

  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    sender_id: row.sender_id,
    sender_username: row.sender_username,
    recipient_id: row.recipient_id,
    recipient_username: row.recipient_username,
    offered_item_id: row.offered_item_id ?? null,
    offered_item_name: row.offered_item_name ?? null,
    offered_item_icon_key: row.offered_item_icon_key ?? null,
    offered_item_icon_url: row.offered_item_icon_url ?? null,
    offered_quantity: row.offered_quantity ?? 0,
    offered_coins: row.offered_coins ?? 0,
    requested_item_id: row.requested_item_id ?? null,
    requested_item_name: row.requested_item_name ?? null,
    requested_item_icon_key: row.requested_item_icon_key ?? null,
    requested_item_icon_url: row.requested_item_icon_url ?? null,
    requested_quantity: row.requested_quantity ?? 0,
    requested_coins: row.requested_coins ?? 0,
    note: row.note ?? null,
    created_at: row.created_at,
    resolved_at: row.resolved_at ?? null,
  }));
}

function assertTransferLimits(
  db: AppDatabase,
  senderId: number,
  recipientId: number,
  offeredDef: ShopItemDefinition | null,
  offeredQty: number,
  requestedDef: ShopItemDefinition | null,
  requestedQty: number
): void {
  const sameItem = Boolean(offeredDef && requestedDef && requestedDef.id === offeredDef.id);

  // Check recipient's resulting quantity of offered item
  if (offeredDef && offeredQty > 0) {
    const recipientOfferedLimit = getEffectiveLimit(offeredDef);
    if (recipientOfferedLimit !== null) {
      const recipientCurrent = getOwnedQuantity(db, recipientId, offeredDef.id);
      const recipientAfter = recipientCurrent + offeredQty - (sameItem ? requestedQty : 0);
      if (recipientAfter > recipientOfferedLimit) {
        throw new AppError(
          400,
          `У получателя будет превышен лимит владения предметом «${offeredDef.name}» (максимум ${recipientOfferedLimit} шт.).`
        );
      }
    }
  }

  // Check sender's resulting quantity of requested item
  if (requestedDef && requestedQty > 0) {
    const senderRequestedLimit = getEffectiveLimit(requestedDef);
    if (senderRequestedLimit !== null) {
      const senderCurrent = getOwnedQuantity(db, senderId, requestedDef.id);
      const senderAfter = senderCurrent + requestedQty - (sameItem ? offeredQty : 0);
      if (senderAfter > senderRequestedLimit) {
        throw new AppError(
          400,
          `У отправителя будет превышен лимит владения предметом «${requestedDef.name}» (максимум ${senderRequestedLimit} шт.).`
        );
      }
    }
  }
}

export function createItemTrade(
  db: AppDatabase,
  senderId: number,
  payload: {
    recipient_user_id?: unknown;
    offered_item_id?: unknown;
    offered_quantity?: unknown;
    offered_coins?: unknown;
    requested_item_id?: unknown;
    requested_quantity?: unknown;
    requested_coins?: unknown;
    note?: unknown;
  }
): ItemTradeDTO {
  const recipientId = Number(payload.recipient_user_id);
  if (!Number.isInteger(recipientId) || recipientId <= 0) {
    throw new AppError(400, 'Выберите корректного получателя обмена.');
  }
  if (recipientId === senderId) {
    throw new AppError(400, 'Нельзя отправить предложение обмена самому себе.');
  }

  let offeredItemId: string | null = null;
  let offeredQuantity = 0;
  if (
    payload.offered_item_id !== undefined &&
    payload.offered_item_id !== null &&
    String(payload.offered_item_id).trim() !== ''
  ) {
    offeredItemId = validateItemId(payload.offered_item_id);
    offeredQuantity = validateQuantity(payload.offered_quantity);
  }

  const offeredCoins = validateTradeCoins(payload.offered_coins);

  let requestedItemId: string | null = null;
  let requestedQuantity = 0;
  if (
    payload.requested_item_id !== undefined &&
    payload.requested_item_id !== null &&
    String(payload.requested_item_id).trim() !== ''
  ) {
    requestedItemId = validateItemId(payload.requested_item_id);
    requestedQuantity = validateQuantity(payload.requested_quantity);
  }

  const requestedCoins = validateTradeCoins(payload.requested_coins);

  if (!offeredItemId && offeredCoins <= 0) {
    throw new AppError(400, 'Укажите предмет или сумму е-баллов, которую вы отдаёте.');
  }

  if (offeredCoins > 0 && requestedCoins > 0) {
    throw new AppError(400, 'Нельзя указывать е-баллы с обеих сторон обмена одновременно.');
  }

  if (offeredCoins > 0 && !requestedItemId) {
    throw new AppError(
      400,
      'Чтобы обменять е-баллы, выберите предмет участника, который хотите получить взамен.'
    );
  }

  if (
    offeredItemId &&
    requestedItemId === offeredItemId &&
    requestedQuantity === offeredQuantity &&
    offeredCoins === 0 &&
    requestedCoins === 0
  ) {
    throw new AppError(400, 'Нельзя обменять одинаковые предметы в равном количестве.');
  }

  let cleanNote: string | null = null;
  if (payload.note !== undefined && payload.note !== null) {
    if (typeof payload.note !== 'string') {
      throw new AppError(400, 'Комментарий к обмену должен быть текстом.');
    }
    const trimmed = payload.note.trim();
    if (trimmed.length > 200) {
      throw new AppError(400, 'Комментарий к обмену не должен превышать 200 символов.');
    }
    cleanNote = trimmed.length > 0 ? trimmed : null;
  }

  const tx = db.transaction(() => {
    const sender = db
      .prepare('SELECT id, is_active, coins_balance FROM users WHERE id = ?')
      .get(senderId) as { id: number; is_active: number; coins_balance: number } | undefined;
    if (!sender || !sender.is_active) {
      throw new AppError(403, 'Ваш аккаунт недоступен для обмена.');
    }

    const recipient = db
      .prepare('SELECT id, is_active FROM users WHERE id = ?')
      .get(recipientId) as { id: number; is_active: number } | undefined;
    if (!recipient || !recipient.is_active) {
      throw new AppError(404, 'Пользователь-получатель не найден.');
    }

    const pendingCount = (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM item_trades WHERE sender_id = ? AND status = 'pending'")
        .get(senderId) as { cnt: number }
    ).cnt;
    if (pendingCount >= MAX_PENDING_OUTGOING_TRADES) {
      throw new AppError(
        400,
        `У вас уже слишком много активных исходящих обменов (максимум ${MAX_PENDING_OUTGOING_TRADES}).`
      );
    }

    if (offeredCoins > 0) {
      const lockedCoins = getLockedOutgoingCoins(db, senderId);
      const availableCoins = Math.max(0, sender.coins_balance - lockedCoins);
      if (availableCoins < offeredCoins) {
        throw new AppError(
          400,
          availableCoins <= 0
            ? 'У вас нет свободных е-баллов для обмена.'
            : `Для обмена доступно только ${availableCoins.toLocaleString('ru-RU')} Е.`
        );
      }
    }

    let offeredDef: ShopItemDefinition | null = null;
    if (offeredItemId) {
      const offeredRow = db
        .prepare(`SELECT ${SHOP_ITEM_COLUMNS} FROM shop_items si WHERE si.id = ?`)
        .get(offeredItemId) as ShopItemRow | undefined;
      if (!offeredRow) {
        throw new AppError(404, 'Предлагаемый предмет не найден.');
      }
      offeredDef = mapRowToDefinition(offeredRow);
      if (!offeredDef.tradable) {
        throw new AppError(400, `Предмет «${offeredDef.name}» нельзя обменивать между игроками.`);
      }

      const senderOwned = getOwnedQuantity(db, senderId, offeredItemId);
      const senderLocked = getLockedOutgoingQuantity(db, senderId, offeredItemId);
      const senderAvailable = senderOwned - senderLocked;
      if (senderAvailable < offeredQuantity) {
        throw new AppError(
          400,
          senderAvailable <= 0
            ? 'У вас нет свободных экземпляров этого предмета для обмена.'
            : `Для обмена доступно только ${senderAvailable} шт. этого предмета.`
        );
      }
    }

    let requestedDef: ShopItemDefinition | null = null;
    if (requestedItemId) {
      const requestedRow = db
        .prepare(`SELECT ${SHOP_ITEM_COLUMNS} FROM shop_items si WHERE si.id = ?`)
        .get(requestedItemId) as ShopItemRow | undefined;
      if (!requestedRow) {
        throw new AppError(404, 'Запрашиваемый предмет не найден.');
      }
      requestedDef = mapRowToDefinition(requestedRow);
      if (!requestedDef.tradable) {
        throw new AppError(400, `Предмет «${requestedDef.name}» нельзя обменивать между игроками.`);
      }

      const recipientOwned = getOwnedQuantity(db, recipientId, requestedItemId);
      const recipientLocked = getLockedOutgoingQuantity(db, recipientId, requestedItemId);
      if (recipientOwned - recipientLocked < requestedQuantity) {
        throw new AppError(
          400,
          `У выбранного игрока недостаточно свободных экземпляров предмета «${requestedDef.name}».`
        );
      }
    }

    assertTransferLimits(
      db,
      senderId,
      recipientId,
      offeredDef,
      offeredQuantity,
      requestedDef,
      requestedQuantity
    );

    const insertRes = db
      .prepare(
        `INSERT INTO item_trades (
           sender_id, recipient_id,
           offered_item_id, offered_quantity, offered_coins,
           requested_item_id, requested_quantity, requested_coins,
           note, status
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
      )
      .run(
        senderId,
        recipientId,
        offeredItemId,
        offeredQuantity,
        offeredCoins,
        requestedItemId,
        requestedQuantity,
        requestedCoins,
        cleanNote
      );

    return getTradeByIdHydrated(db, Number(insertRes.lastInsertRowid));
  });

  return tx.immediate();
}

export function acceptItemTrade(db: AppDatabase, recipientId: number, tradeId: number): ItemTradeDTO {
  const tx = db.transaction(() => {
    const trade = db
      .prepare('SELECT * FROM item_trades WHERE id = ?')
      .get(tradeId) as
      | {
          id: number;
          sender_id: number;
          recipient_id: number;
          offered_item_id: string | null;
          offered_quantity: number;
          offered_coins: number;
          requested_item_id: string | null;
          requested_quantity: number;
          requested_coins: number;
          status: ItemTradeStatus;
        }
      | undefined;

    if (!trade) {
      throw new AppError(404, 'Предложение обмена не найдено.');
    }
    if (trade.recipient_id !== recipientId) {
      throw new AppError(403, 'Принять этот обмен может только получатель предложения.');
    }
    if (trade.status !== 'pending') {
      throw new AppError(400, 'Этот обмен уже завершён или отменён.');
    }

    const senderStatus = db
      .prepare('SELECT id, is_active FROM users WHERE id = ?')
      .get(trade.sender_id) as { id: number; is_active: number } | undefined;
    if (!senderStatus || senderStatus.is_active !== 1) {
      throw new AppError(400, 'Аккаунт отправителя деактивирован. Принять этот обмен нельзя.');
    }

    const offeredCoins = trade.offered_coins ?? 0;
    const requestedCoins = trade.requested_coins ?? 0;

    let offeredDef: ShopItemDefinition | null = null;
    if (trade.offered_item_id && trade.offered_quantity > 0) {
      const offeredRow = db
        .prepare(`SELECT ${SHOP_ITEM_COLUMNS} FROM shop_items si WHERE si.id = ?`)
        .get(trade.offered_item_id) as ShopItemRow | undefined;
      if (!offeredRow) {
        throw new AppError(404, 'Предлагаемый предмет больше не существует.');
      }
      offeredDef = mapRowToDefinition(offeredRow);
      if (!offeredDef.tradable) {
        throw new AppError(400, `Администратор отключил обмен для предмета «${offeredDef.name}».`);
      }
    }

    let requestedDef: ShopItemDefinition | null = null;
    if (trade.requested_item_id && trade.requested_quantity > 0) {
      const requestedRow = db
        .prepare(`SELECT ${SHOP_ITEM_COLUMNS} FROM shop_items si WHERE si.id = ?`)
        .get(trade.requested_item_id) as ShopItemRow | undefined;
      if (!requestedRow) {
        throw new AppError(404, 'Запрашиваемый предмет больше не существует.');
      }
      requestedDef = mapRowToDefinition(requestedRow);
      if (!requestedDef.tradable) {
        throw new AppError(
          400,
          `Администратор отключил обмен для предмета «${requestedDef.name}».`
        );
      }
    }

    // Verify both parties still own the required quantities
    if (offeredDef && trade.offered_quantity > 0) {
      const senderOwned = getOwnedQuantity(db, trade.sender_id, offeredDef.id);
      if (senderOwned < trade.offered_quantity) {
        throw new AppError(
          400,
          'У отправителя больше нет нужного количества предлагаемого предмета.'
        );
      }
    }

    if (requestedDef && trade.requested_quantity > 0) {
      const recipientOwned = getOwnedQuantity(db, recipientId, requestedDef.id);
      const recipientLocked = getLockedOutgoingQuantity(db, recipientId, requestedDef.id);
      if (recipientOwned - recipientLocked < trade.requested_quantity) {
        throw new AppError(
          400,
          `У вас недостаточно свободных экземпляров предмета «${requestedDef.name}» для завершения обмена.`
        );
      }
    }

    // Verify balances when coins are part of the trade (accounting for outgoing trade escrow)
    let senderOtherLockedCoins = 0;
    if (offeredCoins > 0) {
      const senderRow = db
        .prepare('SELECT coins_balance FROM users WHERE id = ?')
        .get(trade.sender_id) as { coins_balance: number } | undefined;
      const senderTotalLocked = getLockedOutgoingCoins(db, trade.sender_id);
      senderOtherLockedCoins = Math.max(0, senderTotalLocked - offeredCoins);
      if (!senderRow || senderRow.coins_balance - senderOtherLockedCoins < offeredCoins) {
        throw new AppError(
          400,
          'У отправителя недостаточно свободных е-баллов на балансе для завершения обмена.'
        );
      }
    }

    let recipientLockedCoins = 0;
    if (requestedCoins > 0) {
      const recipientRow = db
        .prepare('SELECT coins_balance FROM users WHERE id = ?')
        .get(recipientId) as { coins_balance: number } | undefined;
      recipientLockedCoins = getLockedOutgoingCoins(db, recipientId);
      const recipientAvailable = Math.max(0, (recipientRow?.coins_balance ?? 0) - recipientLockedCoins);
      if (!recipientRow || recipientAvailable < requestedCoins) {
        throw new AppError(
          400,
          recipientLockedCoins > 0
            ? `У вас недостаточно свободных е-баллов для завершения обмена (нужно ${requestedCoins.toLocaleString('ru-RU')} Е, доступно ${recipientAvailable.toLocaleString('ru-RU')} Е с учётом активных обменов).`
            : `У вас недостаточно е-баллов для завершения обмена (нужно ${requestedCoins.toLocaleString('ru-RU')} Е).`
        );
      }
    }

    assertTransferLimits(
      db,
      trade.sender_id,
      recipientId,
      offeredDef,
      trade.offered_quantity,
      requestedDef,
      trade.requested_quantity
    );

    const statusUpdate = db
      .prepare(
        `UPDATE item_trades
         SET status = 'accepted', resolved_at = datetime('now')
         WHERE id = ? AND recipient_id = ? AND status = 'pending'`
      )
      .run(tradeId, recipientId);

    if (statusUpdate.changes !== 1) {
      throw new AppError(400, 'Этот обмен уже был обработан.');
    }

    const tradeDateKey = getTodayDateKey();
    const recordTradePassiveCooldown = db.prepare(
      `INSERT INTO inventory_trade_passive_cooldown (user_id, item_id, date_key, locked_quantity)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, item_id, date_key) DO UPDATE SET
         locked_quantity = locked_quantity + excluded.locked_quantity`
    );

    // Perform atomic item swap & lock newly traded-in items from same-day passive bonus claims
    if (offeredDef && trade.offered_quantity > 0) {
      decrementInventory(db, trade.sender_id, offeredDef.id, trade.offered_quantity, {
        skipDenTrim: true,
      });
      incrementInventory(db, recipientId, offeredDef.id, trade.offered_quantity);
      recordTradePassiveCooldown.run(recipientId, offeredDef.id, tradeDateKey, trade.offered_quantity);
    }

    if (requestedDef && trade.requested_quantity > 0) {
      decrementInventory(db, recipientId, requestedDef.id, trade.requested_quantity, {
        skipDenTrim: true,
      });
      incrementInventory(db, trade.sender_id, requestedDef.id, trade.requested_quantity);
      recordTradePassiveCooldown.run(trade.sender_id, requestedDef.id, tradeDateKey, trade.requested_quantity);
    }

    // Trim Den wall placements once after both sides of the swap settle so trading the same item_id preserves mounted paintings
    if (offeredDef && trade.offered_quantity > 0) {
      trimExcessDenWallPlacementsForItem(
        db,
        trade.sender_id,
        offeredDef.id,
        getOwnedQuantity(db, trade.sender_id, offeredDef.id)
      );
    }
    if (requestedDef && trade.requested_quantity > 0) {
      trimExcessDenWallPlacementsForItem(
        db,
        recipientId,
        requestedDef.id,
        getOwnedQuantity(db, recipientId, requestedDef.id)
      );
    }

    // Perform atomic coin transfer + audit ledger entries
    if (offeredCoins > 0) {
      const debitRes = db
        .prepare(
          'UPDATE users SET coins_balance = coins_balance - ? WHERE id = ? AND coins_balance >= ?'
        )
        .run(offeredCoins, trade.sender_id, offeredCoins + senderOtherLockedCoins);
      if (debitRes.changes !== 1) {
        throw new AppError(
          400,
          'У отправителя недостаточно свободных е-баллов на балансе для завершения обмена.'
        );
      }
      db.prepare('UPDATE users SET coins_balance = coins_balance + ? WHERE id = ?').run(
        offeredCoins,
        recipientId
      );
      const relatedItemId = requestedDef?.id ?? offeredDef?.id ?? null;
      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason, related_shop_item_id)
         VALUES (?, ?, 'item_trade', ?)`
      ).run(trade.sender_id, -offeredCoins, relatedItemId);
      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason, related_shop_item_id)
         VALUES (?, ?, 'item_trade', ?)`
      ).run(recipientId, offeredCoins, relatedItemId);
    }

    if (requestedCoins > 0) {
      const debitRes = db
        .prepare(
          'UPDATE users SET coins_balance = coins_balance - ? WHERE id = ? AND coins_balance >= ?'
        )
        .run(requestedCoins, recipientId, requestedCoins + recipientLockedCoins);
      if (debitRes.changes !== 1) {
        throw new AppError(
          400,
          `У вас недостаточно свободных е-баллов для завершения обмена (нужно ${requestedCoins.toLocaleString('ru-RU')} Е).`
        );
      }
      db.prepare('UPDATE users SET coins_balance = coins_balance + ? WHERE id = ?').run(
        requestedCoins,
        trade.sender_id
      );
      const relatedItemId = offeredDef?.id ?? requestedDef?.id ?? null;
      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason, related_shop_item_id)
         VALUES (?, ?, 'item_trade', ?)`
      ).run(recipientId, -requestedCoins, relatedItemId);
      db.prepare(
        `INSERT INTO coin_transactions (user_id, amount, reason, related_shop_item_id)
         VALUES (?, ?, 'item_trade', ?)`
      ).run(trade.sender_id, requestedCoins, relatedItemId);
    }

    if (offeredDef && isCosmeticEffect(offeredDef.effect_type)) {
      reconcileUserMiniGameCosmetics(db, trade.sender_id);
    }
    if (requestedDef && isCosmeticEffect(requestedDef.effect_type)) {
      reconcileUserMiniGameCosmetics(db, recipientId);
    }

    return getTradeByIdHydrated(db, tradeId);
  });

  return tx.immediate();
}

export function rejectItemTrade(db: AppDatabase, recipientId: number, tradeId: number): ItemTradeDTO {
  const tx = db.transaction(() => {
    const trade = db
      .prepare('SELECT id, recipient_id, status FROM item_trades WHERE id = ?')
      .get(tradeId) as { id: number; recipient_id: number; status: ItemTradeStatus } | undefined;

    if (!trade) {
      throw new AppError(404, 'Предложение обмена не найдено.');
    }
    if (trade.recipient_id !== recipientId) {
      throw new AppError(403, 'Отклонить этот обмен может только получатель предложения.');
    }
    if (trade.status !== 'pending') {
      throw new AppError(400, 'Этот обмен уже завершён или отменён.');
    }

    db.prepare(
      `UPDATE item_trades
       SET status = 'rejected', resolved_at = datetime('now')
       WHERE id = ? AND recipient_id = ? AND status = 'pending'`
    ).run(tradeId, recipientId);

    return getTradeByIdHydrated(db, tradeId);
  });

  return tx.immediate();
}

export function cancelItemTrade(db: AppDatabase, senderId: number, tradeId: number): ItemTradeDTO {
  const tx = db.transaction(() => {
    const trade = db
      .prepare('SELECT id, sender_id, status FROM item_trades WHERE id = ?')
      .get(tradeId) as { id: number; sender_id: number; status: ItemTradeStatus } | undefined;

    if (!trade) {
      throw new AppError(404, 'Предложение обмена не найдено.');
    }
    if (trade.sender_id !== senderId) {
      throw new AppError(403, 'Отменить этот обмен может только его отправитель.');
    }
    if (trade.status !== 'pending') {
      throw new AppError(400, 'Этот обмен уже завершён или отменён.');
    }

    db.prepare(
      `UPDATE item_trades
       SET status = 'cancelled', resolved_at = datetime('now')
       WHERE id = ? AND sender_id = ? AND status = 'pending'`
    ).run(tradeId, senderId);

    return getTradeByIdHydrated(db, tradeId);
  });

  return tx.immediate();
}

// ---------------------------------------------------------------------------
// Admin shop item configuration
// ---------------------------------------------------------------------------

interface AdminShopItemRow extends ShopItemRow {
  admin_customized: number;
  updated_at: string;
  total_sold_units: number;
  owners_count: number;
}

function mapAdminRowToDto(
  row: AdminShopItemRow,
  itemNameById?: ReadonlyMap<string, string>
): AdminShopItemDTO {
  return {
    ...mapRowToDefinition(row, itemNameById),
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
         ${SHOP_ITEM_COLUMNS},
         si.admin_customized,
         si.updated_at,
         COALESCE((SELECT SUM(sp.quantity) FROM shop_purchases sp WHERE sp.item_id = si.id), 0) AS total_sold_units,
         COALESCE((SELECT COUNT(*) FROM user_inventory ui WHERE ui.item_id = si.id AND ui.quantity > 0), 0) AS owners_count
       FROM shop_items si
       ORDER BY si.sort_order ASC, si.id ASC`
    )
    .all() as AdminShopItemRow[];

  const itemNameById = loadShopItemNameMap(db);
  return rows.map((row) => mapAdminRowToDto(row, itemNameById));
}

export function createShopItemForAdmin(
  db: AppDatabase,
  payload: {
    id?: unknown;
    name?: unknown;
    description?: unknown;
    price?: unknown;
    category?: unknown;
    icon_key?: unknown;
    icon_url?: unknown;
    max_per_user?: unknown;
    stock_remaining?: unknown;
    is_active?: unknown;
    sellable?: unknown;
    sell_price?: unknown;
    daily_passive_bonus?: unknown;
    tradable?: unknown;
    wall_mountable?: unknown;
    custom_wall_image?: unknown;
    eldoria_reward?: unknown;
    effect_type?: unknown;
    effect_payload?: unknown;
  }
): AdminShopItemDTO {
  const name = validateItemName(payload.name);
  const description = validateItemDescription(payload.description);
  const category =
    payload.category !== undefined && payload.category !== null && payload.category !== ''
      ? validateItemCategory(payload.category)
      : 'collectible';
  const iconUrl = validateSafeIconUrl(payload.icon_url);
  const explicitIconKey =
    typeof payload.icon_key === 'string' && payload.icon_key.trim().length > 0
      ? validateItemId(payload.icon_key)
      : null;

  const parsedPrice = payload.price === undefined || payload.price === '' ? 10 : Number(payload.price);
  if (!Number.isInteger(parsedPrice) || parsedPrice < 0 || parsedPrice > 1_000_000) {
    throw new AppError(400, 'Цена должна быть целым числом от 0 до 1 000 000.');
  }

  let parsedMaxPerUser: number | null = null;
  if (
    payload.max_per_user !== undefined &&
    payload.max_per_user !== null &&
    payload.max_per_user !== ''
  ) {
    const n = Number(payload.max_per_user);
    if (!Number.isInteger(n) || n < 1 || n > 999) {
      throw new AppError(400, 'Лимит на пользователя должен быть целым числом от 1 до 999 или пустым.');
    }
    parsedMaxPerUser = n;
  }

  let parsedStockRemaining: number | null = null;
  if (
    payload.stock_remaining !== undefined &&
    payload.stock_remaining !== null &&
    payload.stock_remaining !== ''
  ) {
    const n = Number(payload.stock_remaining);
    if (!Number.isInteger(n) || n < 0 || n > 1_000_000) {
      throw new AppError(400, 'Количество в магазине должно быть целым числом от 0 до 1 000 000 или пустым.');
    }
    parsedStockRemaining = n;
  }

  const isActive = payload.is_active === undefined ? true : payload.is_active;
  if (typeof isActive !== 'boolean') {
    throw new AppError(400, 'Поле наличия (is_active) должно быть логическим значением.');
  }

  const sellable = payload.sellable === undefined ? true : payload.sellable;
  if (typeof sellable !== 'boolean') {
    throw new AppError(400, 'Поле возможности продажи (sellable) должно быть логическим значением.');
  }

  const parsedSellPrice =
    payload.sell_price === undefined || payload.sell_price === ''
      ? Math.floor(parsedPrice / 2)
      : Number(payload.sell_price);
  if (!Number.isInteger(parsedSellPrice) || parsedSellPrice < 0 || parsedSellPrice > 1_000_000) {
    throw new AppError(400, 'Цена продажи должна быть целым числом от 0 до 1 000 000.');
  }
  if (parsedPrice > 0 && parsedSellPrice > parsedPrice) {
    throw new AppError(
      400,
      'Цена продажи не может превышать цену покупки предмета в магазине.'
    );
  }

  const parsedPassiveBonus =
    payload.daily_passive_bonus === undefined || payload.daily_passive_bonus === ''
      ? 0
      : Number(payload.daily_passive_bonus);
  if (!Number.isInteger(parsedPassiveBonus) || parsedPassiveBonus < 0 || parsedPassiveBonus > 10_000) {
    throw new AppError(400, 'Пассивный ежедневный бонус должен быть целым числом от 0 до 10 000.');
  }

  const tradable = payload.tradable === undefined ? true : payload.tradable;
  if (typeof tradable !== 'boolean') {
    throw new AppError(400, 'Поле возможности обмена (tradable) должно быть логическим значением.');
  }

  const rawWallMountable = payload.wall_mountable === undefined ? false : payload.wall_mountable;
  if (typeof rawWallMountable !== 'boolean') {
    throw new AppError(
      400,
      'Поле размещения на стене в Берлоге (wall_mountable) должно быть логическим значением.'
    );
  }
  const wallMountable = category === 'collectible' && rawWallMountable;

  const rawCustomWallImage =
    payload.custom_wall_image === undefined ? false : payload.custom_wall_image;
  if (typeof rawCustomWallImage !== 'boolean') {
    throw new AppError(
      400,
      'Поле загрузки своей картинки (custom_wall_image) должно быть логическим значением.'
    );
  }
  const customWallImage = wallMountable && rawCustomWallImage;

  const eldoriaReward = payload.eldoria_reward === undefined ? false : payload.eldoria_reward;
  if (typeof eldoriaReward !== 'boolean') {
    throw new AppError(400, 'Поле «Награда в Элдории» (eldoria_reward) должно быть логическим значением.');
  }

  const explicitIdRaw =
    typeof payload.id === 'string' && payload.id.trim().length > 0 ? payload.id.trim() : null;
  if (explicitIdRaw !== null && !VALID_ITEM_ID_RE.test(explicitIdRaw)) {
    throw new AppError(
      400,
      'ID предмета может содержать только латинские буквы, цифры, «_» и «-» (до 64 символов).'
    );
  }

  const tx = db.transaction(() => {
    let finalId: string;
    if (explicitIdRaw !== null) {
      finalId = explicitIdRaw.toLowerCase();
      const conflict = db.prepare('SELECT id FROM shop_items WHERE id = ?').get(finalId);
      if (conflict) {
        throw new AppError(409, `Предмет с ID «${finalId}» уже существует.`);
      }
    } else {
      const baseSlug = slugifyItemName(name);
      finalId = baseSlug;
      let suffix = 2;
      while (db.prepare('SELECT id FROM shop_items WHERE id = ?').get(finalId)) {
        finalId = `${baseSlug}_${suffix}`;
        suffix += 1;
      }
    }

    const maxSortRow = db
      .prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_sort FROM shop_items')
      .get() as { max_sort: number };
    const nextSortOrder = (maxSortRow?.max_sort ?? 0) + 10;

    const finalIconKey = explicitIconKey ?? finalId;
    const { effectType, effectPayload } = validateAndNormalizeEffectConfig(
      db,
      category,
      payload.effect_type,
      payload.effect_payload,
      finalId
    );
    const usableFlag = isCosmeticEffect(effectType) ? 1 : 0;

    db.prepare(
      `INSERT INTO shop_items (
         id, name, description, price, category, icon_key, icon_url,
         stackable, max_per_user, stock_remaining, effect_type, effect_payload, usable, is_active,
         sellable, sell_price, daily_passive_bonus, tradable, wall_mountable, custom_wall_image, eldoria_reward, sort_order, admin_customized
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).run(
      finalId,
      name,
      description,
      parsedPrice,
      category,
      finalIconKey,
      iconUrl,
      parsedMaxPerUser,
      parsedStockRemaining,
      effectType,
      JSON.stringify(effectPayload),
      usableFlag,
      isActive ? 1 : 0,
      sellable ? 1 : 0,
      parsedSellPrice,
      parsedPassiveBonus,
      tradable ? 1 : 0,
      wallMountable ? 1 : 0,
      customWallImage ? 1 : 0,
      eldoriaReward ? 1 : 0,
      nextSortOrder
    );

    const created = db
      .prepare(
        `SELECT
           ${SHOP_ITEM_COLUMNS},
           si.admin_customized,
           si.updated_at,
           0 AS total_sold_units,
           0 AS owners_count
         FROM shop_items si
         WHERE si.id = ?`
      )
      .get(finalId) as AdminShopItemRow;

    return mapAdminRowToDto(created, loadShopItemNameMap(db));
  });

  return tx.immediate();
}

export function updateShopItemForAdmin(
  db: AppDatabase,
  rawItemId: unknown,
  updates: {
    name?: unknown;
    description?: unknown;
    category?: unknown;
    icon_key?: unknown;
    icon_url?: unknown;
    is_active?: unknown;
    price?: unknown;
    max_per_user?: unknown;
    stock_remaining?: unknown;
    sellable?: unknown;
    sell_price?: unknown;
    daily_passive_bonus?: unknown;
    tradable?: unknown;
    wall_mountable?: unknown;
    custom_wall_image?: unknown;
    eldoria_reward?: unknown;
    effect_type?: unknown;
    effect_payload?: unknown;
  }
): AdminShopItemDTO {
  const itemId = validateItemId(rawItemId);

  const tx = db.transaction(() => {
    const existing = db
      .prepare(
        `SELECT id, name, description, category, icon_key, icon_url, price, is_active, max_per_user, stock_remaining, sellable, sell_price, daily_passive_bonus, tradable, wall_mountable, custom_wall_image, eldoria_reward, effect_type, effect_payload, usable
         FROM shop_items
         WHERE id = ?`
      )
      .get(itemId) as
      | {
          id: string;
          name: string;
          description: string;
          category: string;
          icon_key: string;
          icon_url: string | null;
          price: number;
          is_active: number;
          max_per_user: number | null;
          stock_remaining: number | null;
          sellable: number;
          sell_price: number;
          daily_passive_bonus: number;
          tradable: number;
          wall_mountable: number;
          custom_wall_image: number;
          eldoria_reward: number;
          effect_type: string;
          effect_payload: string;
          usable: number;
        }
      | undefined;

    if (!existing) {
      throw new AppError(404, 'Предмет не найден в магазине.');
    }

    let nextName = existing.name;
    if (updates.name !== undefined) {
      nextName = validateItemName(updates.name);
    }

    let nextDescription = existing.description;
    if (updates.description !== undefined) {
      nextDescription = validateItemDescription(updates.description);
    }

    let nextCategory = existing.category;
    if (updates.category !== undefined) {
      nextCategory = validateItemCategory(updates.category);
      if (existing.category === 'collectible' && nextCategory !== 'collectible') {
        const activeRecipes = db
          .prepare('SELECT id, ingredients_json FROM shop_craft_recipes WHERE is_active = 1')
          .all() as Array<{ id: number; ingredients_json: string }>;
        const usedInActiveRecipe = activeRecipes.some((r) =>
          parseStoredCraftIngredients(r.ingredients_json).some((ing) => ing.item_id === itemId)
        );
        if (usedInActiveRecipe) {
          throw new AppError(
            409,
            'Нельзя сменить категорию предмета: он используется как ингредиент в активном рецепте крафта.'
          );
        }
      }
    }

    let nextIconKey = existing.icon_key;
    if (updates.icon_key !== undefined) {
      nextIconKey = validateItemId(updates.icon_key);
    }

    let nextIconUrl = existing.icon_url;
    if (updates.icon_url !== undefined) {
      nextIconUrl = validateSafeIconUrl(updates.icon_url);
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

    let nextStockRemaining = existing.stock_remaining;
    if (updates.stock_remaining !== undefined) {
      if (updates.stock_remaining === null || updates.stock_remaining === '') {
        nextStockRemaining = null;
      } else {
        const parsedStock = Number(updates.stock_remaining);
        if (!Number.isInteger(parsedStock) || parsedStock < 0 || parsedStock > 1_000_000) {
          throw new AppError(
            400,
            'Количество в магазине должно быть целым числом от 0 до 1 000 000 или пустым.'
          );
        }
        nextStockRemaining = parsedStock;
      }
    }

    let nextSellable = existing.sellable;
    if (updates.sellable !== undefined) {
      if (typeof updates.sellable !== 'boolean') {
        throw new AppError(400, 'Поле возможности продажи (sellable) должно быть логическим значением.');
      }
      nextSellable = updates.sellable ? 1 : 0;
    }

    let nextSellPrice = existing.sell_price;
    if (updates.sell_price !== undefined) {
      const parsedSellPrice = Number(updates.sell_price);
      if (!Number.isInteger(parsedSellPrice) || parsedSellPrice < 0 || parsedSellPrice > 1_000_000) {
        throw new AppError(400, 'Цена продажи должна быть целым числом от 0 до 1 000 000.');
      }
      nextSellPrice = parsedSellPrice;
    }
    if (nextPrice > 0 && nextSellPrice > nextPrice) {
      throw new AppError(
        400,
        'Цена продажи не может превышать цену покупки предмета в магазине.'
      );
    }

    let nextPassiveBonus = existing.daily_passive_bonus;
    if (updates.daily_passive_bonus !== undefined) {
      const parsedBonus = Number(updates.daily_passive_bonus);
      if (!Number.isInteger(parsedBonus) || parsedBonus < 0 || parsedBonus > 10_000) {
        throw new AppError(400, 'Пассивный ежедневный бонус должен быть целым числом от 0 до 10 000.');
      }
      nextPassiveBonus = parsedBonus;
    }

    let nextTradable = existing.tradable;
    if (updates.tradable !== undefined) {
      if (typeof updates.tradable !== 'boolean') {
        throw new AppError(400, 'Поле возможности обмена (tradable) должно быть логическим значением.');
      }
      nextTradable = updates.tradable ? 1 : 0;
    }

    let nextWallMountable = existing.wall_mountable;
    if (updates.wall_mountable !== undefined) {
      if (typeof updates.wall_mountable !== 'boolean') {
        throw new AppError(
          400,
          'Поле размещения на стене в Берлоге (wall_mountable) должно быть логическим значением.'
        );
      }
      nextWallMountable = updates.wall_mountable ? 1 : 0;
    }
    if (nextCategory !== 'collectible') {
      nextWallMountable = 0;
    }

    let nextCustomWallImage = existing.custom_wall_image;
    if (updates.custom_wall_image !== undefined) {
      if (typeof updates.custom_wall_image !== 'boolean') {
        throw new AppError(
          400,
          'Поле загрузки своей картинки (custom_wall_image) должно быть логическим значением.'
        );
      }
      nextCustomWallImage = updates.custom_wall_image ? 1 : 0;
    }
    if (!nextWallMountable) {
      nextCustomWallImage = 0;
    }

    let nextEldoriaReward = existing.eldoria_reward;
    if (updates.eldoria_reward !== undefined) {
      if (typeof updates.eldoria_reward !== 'boolean') {
        throw new AppError(
          400,
          'Поле «Награда в Элдории» (eldoria_reward) должно быть логическим значением.'
        );
      }
      nextEldoriaReward = updates.eldoria_reward ? 1 : 0;
    }

    let nextEffectType = existing.effect_type;
    let nextEffectPayload = existing.effect_payload;
    if (
      updates.effect_type !== undefined ||
      updates.effect_payload !== undefined ||
      updates.category !== undefined
    ) {
      const nextCategoryTyped = nextCategory as ShopItemCategory;
      const existingEffectTyped = (existing.effect_type || 'none') as ShopItemEffectType;
      const existingIncompatibleWithNewCategory =
        (isPepegaPassiveEffect(existingEffectTyped) && nextCategoryTyped !== 'pepega') ||
        (isCosmeticEffect(existingEffectTyped) && nextCategoryTyped !== 'cosmetic');

      // If category changed away from the existing effect's category without explicitly setting a new effect, reset cleanly
      if (
        (updates.effect_type === undefined && existingIncompatibleWithNewCategory) ||
        updates.effect_type === 'none'
      ) {
        nextEffectType = 'none';
        nextEffectPayload = '{}';
      } else {
        const candidateType =
          updates.effect_type !== undefined ? updates.effect_type : existing.effect_type;
        const candidatePayload =
          updates.effect_payload !== undefined
            ? updates.effect_payload
            : parseEffectPayload(existing.effect_payload);
        const validated = validateAndNormalizeEffectConfig(
          db,
          nextCategoryTyped,
          candidateType,
          candidatePayload,
          itemId
        );
        nextEffectType = validated.effectType;
        nextEffectPayload = JSON.stringify(validated.effectPayload);
      }
    }

    const nextUsable = isCosmeticEffect(nextEffectType as ShopItemEffectType) ? 1 : 0;

    db.prepare(
      `UPDATE shop_items
       SET name = ?,
           description = ?,
           category = ?,
           icon_key = ?,
           icon_url = ?,
           price = ?,
           is_active = ?,
           max_per_user = ?,
           stock_remaining = ?,
           sellable = ?,
           sell_price = ?,
           daily_passive_bonus = ?,
           tradable = ?,
           wall_mountable = ?,
           custom_wall_image = ?,
           eldoria_reward = ?,
           effect_type = ?,
           effect_payload = ?,
           usable = ?,
           admin_customized = 1,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextName,
      nextDescription,
      nextCategory,
      nextIconKey,
      nextIconUrl,
      nextPrice,
      nextIsActive,
      nextMaxPerUser,
      nextStockRemaining,
      nextSellable,
      nextSellPrice,
      nextPassiveBonus,
      nextTradable,
      nextWallMountable,
      nextCustomWallImage,
      nextEldoriaReward,
      nextEffectType,
      nextEffectPayload,
      nextUsable,
      itemId
    );

    const updated = db
      .prepare(
        `SELECT
           ${SHOP_ITEM_COLUMNS},
           si.admin_customized,
           si.updated_at,
           COALESCE((SELECT SUM(sp.quantity) FROM shop_purchases sp WHERE sp.item_id = si.id), 0) AS total_sold_units,
           COALESCE((SELECT COUNT(*) FROM user_inventory ui WHERE ui.item_id = si.id AND ui.quantity > 0), 0) AS owners_count
         FROM shop_items si
         WHERE si.id = ?`
      )
      .get(itemId) as AdminShopItemRow;

    return mapAdminRowToDto(updated, loadShopItemNameMap(db));
  });

  return tx.immediate();
}

export function grantShopItemForAdmin(
  db: AppDatabase,
  rawItemId: unknown,
  payload: {
    user_id?: unknown;
    quantity?: unknown;
  },
  actorUserId?: number | null
): {
  item: AdminShopItemDTO;
  user: { id: number; username: string };
  granted_quantity: number;
  owned_quantity: number;
  notification_id: number;
} {
  const itemId = validateItemId(rawItemId);
  const rawUserId = Number(payload.user_id);
  if (!Number.isInteger(rawUserId) || rawUserId <= 0) {
    throw new AppError(400, 'Выберите корректного пользователя для выдачи предмета.');
  }

  const rawQuantity = payload.quantity === undefined ? 1 : Number(payload.quantity);
  if (!Number.isInteger(rawQuantity) || rawQuantity < 1 || rawQuantity > 99) {
    throw new AppError(400, 'Количество должно быть целым числом от 1 до 99.');
  }

  const tx = db.transaction(() => {
    const targetUser = db
      .prepare('SELECT id, username, is_active FROM users WHERE id = ?')
      .get(rawUserId) as { id: number; username: string; is_active: number } | undefined;

    if (!targetUser) {
      throw new AppError(404, 'Пользователь не найден.');
    }
    if (!targetUser.is_active) {
      throw new AppError(400, 'Нельзя выдать предмет отключённому пользователю.');
    }

    const itemRow = db
      .prepare('SELECT id, name, stackable FROM shop_items WHERE id = ?')
      .get(itemId) as { id: string; name: string; stackable: number } | undefined;

    if (!itemRow) {
      throw new AppError(404, 'Предмет магазина не найден.');
    }

    const currentOwned = getOwnedQuantity(db, targetUser.id, itemRow.id);
    if (!itemRow.stackable && currentOwned + rawQuantity > 1) {
      throw new AppError(
        400,
        `Предмет «${itemRow.name}» не складывается в стопку — у пользователя не может быть больше 1 шт.`
      );
    }

    incrementInventory(db, targetUser.id, itemRow.id, rawQuantity);
    const ownedQuantity = getOwnedQuantity(db, targetUser.id, itemRow.id);

    const notifResult = db
      .prepare(
        `INSERT INTO inventory_grant_notifications (recipient_user_id, actor_user_id, item_id, quantity)
         VALUES (?, ?, ?, ?)`
      )
      .run(targetUser.id, actorUserId ?? null, itemRow.id, rawQuantity);

    const updated = db
      .prepare(
        `SELECT
           ${SHOP_ITEM_COLUMNS},
           si.admin_customized,
           si.updated_at,
           COALESCE((SELECT SUM(sp.quantity) FROM shop_purchases sp WHERE sp.item_id = si.id), 0) AS total_sold_units,
           COALESCE((SELECT COUNT(*) FROM user_inventory ui WHERE ui.item_id = si.id AND ui.quantity > 0), 0) AS owners_count
         FROM shop_items si
         WHERE si.id = ?`
      )
      .get(itemRow.id) as AdminShopItemRow;

    return {
      item: mapAdminRowToDto(updated, loadShopItemNameMap(db)),
      user: {
        id: targetUser.id,
        username: targetUser.username,
      },
      granted_quantity: rawQuantity,
      owned_quantity: ownedQuantity,
      notification_id: Number(notifResult.lastInsertRowid),
    };
  });

  return tx.immediate();
}

// ---------------------------------------------------------------------------
// Collectible Crafting Recipes & Execution
// ---------------------------------------------------------------------------

interface CraftRecipeRow {
  id: number;
  result_item_id: string;
  result_quantity: number;
  ingredients_json: string;
  is_active: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

const MIN_CRAFT_SLOTS = 2;
const MAX_CRAFT_SLOTS = 6;

function parseStoredCraftIngredients(rawJson: string): ShopCraftIngredientInput[] {
  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];
    const normalized: ShopCraftIngredientInput[] = [];
    for (const entry of parsed) {
      if (
        entry &&
        typeof entry === 'object' &&
        typeof entry.item_id === 'string' &&
        entry.item_id.trim().length > 0 &&
        Number.isInteger(entry.quantity) &&
        entry.quantity >= 1
      ) {
        normalized.push({
          item_id: entry.item_id.trim(),
          quantity: entry.quantity,
        });
      }
    }
    return normalized;
  } catch {
    return [];
  }
}

function buildCraftIngredientsSignature(ingredients: ShopCraftIngredientInput[]): string {
  return [...ingredients]
    .sort((a, b) => a.item_id.localeCompare(b.item_id))
    .map((entry) => `${entry.item_id}:${entry.quantity}`)
    .join('|');
}

function normalizeAndValidateCraftIngredients(
  db: AppDatabase,
  rawIngredients: unknown
): ShopCraftIngredientInput[] {
  if (!Array.isArray(rawIngredients) || rawIngredients.length === 0) {
    throw new AppError(400, 'Укажите минимум 2 материала для крафта.');
  }

  const totalsByItemId = new Map<string, number>();
  let totalSlots = 0;

  for (const rawEntry of rawIngredients) {
    let rawItemId: unknown;
    let rawQty: unknown = 1;

    if (typeof rawEntry === 'string') {
      rawItemId = rawEntry;
    } else if (rawEntry && typeof rawEntry === 'object') {
      const obj = rawEntry as Record<string, unknown>;
      rawItemId = obj.item_id;
      rawQty = obj.quantity ?? 1;
    } else {
      throw new AppError(400, 'Некорректный формат материала для крафта.');
    }

    const itemId = validateItemId(rawItemId);
    const qty = Number(rawQty);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_CRAFT_SLOTS) {
      throw new AppError(400, `Количество каждого материала должно быть от 1 до ${MAX_CRAFT_SLOTS}.`);
    }

    totalSlots += qty;
    totalsByItemId.set(itemId, (totalsByItemId.get(itemId) ?? 0) + qty);
  }

  if (totalSlots < MIN_CRAFT_SLOTS) {
    throw new AppError(400, `Для крафта требуется минимум ${MIN_CRAFT_SLOTS} предмета-материала.`);
  }
  if (totalSlots > MAX_CRAFT_SLOTS) {
    throw new AppError(400, `Для крафта допускается максимум ${MAX_CRAFT_SLOTS} ячеек материалов.`);
  }

  const itemIds = Array.from(totalsByItemId.keys());
  const placeholders = itemIds.map(() => '?').join(', ');
  const foundRows = db
    .prepare(`SELECT id, name, category FROM shop_items WHERE id IN (${placeholders})`)
    .all(...itemIds) as Array<{ id: string; name: string; category: string }>;
  const foundById = new Map(foundRows.map((row) => [row.id, row]));

  for (const itemId of itemIds) {
    const found = foundById.get(itemId);
    if (!found) {
      throw new AppError(400, `Материал «${itemId}» не найден в магазине.`);
    }
    if (found.category !== 'collectible') {
      throw new AppError(
        400,
        `Предмет «${found.name}» нельзя использовать как материал: крафт доступен только из коллекционных предметов.`
      );
    }
  }

  return Array.from(totalsByItemId.entries()).map(([item_id, quantity]) => ({
    item_id,
    quantity,
  }));
}

function hydrateCraftRecipes(
  db: AppDatabase,
  rows: CraftRecipeRow[],
  options?: { requireCollectibleIngredients?: boolean }
): ShopCraftRecipeDTO[] {
  if (rows.length === 0) return [];

  const allItemRows = db
    .prepare(`SELECT ${SHOP_ITEM_COLUMNS} FROM shop_items si`)
    .all() as ShopItemRow[];
  const nameMap = new Map<string, string>();
  for (const r of allItemRows) {
    nameMap.set(r.id, r.name);
  }
  const itemDefById = new Map<string, ShopItemDefinition>();
  for (const r of allItemRows) {
    itemDefById.set(r.id, mapRowToDefinition(r, nameMap));
  }

  const hydrated: ShopCraftRecipeDTO[] = [];
  for (const row of rows) {
    const resultItem = itemDefById.get(row.result_item_id);
    if (!resultItem) continue;

    const rawIngredients = parseStoredCraftIngredients(row.ingredients_json);
    const resolvedIngredients: ShopCraftIngredientDTO[] = [];
    let valid = rawIngredients.length > 0;
    let totalSlots = 0;

    for (const ing of rawIngredients) {
      const def = itemDefById.get(ing.item_id);
      if (!def || (options?.requireCollectibleIngredients && def.category !== 'collectible')) {
        valid = false;
        break;
      }
      totalSlots += ing.quantity;
      resolvedIngredients.push({
        item_id: ing.item_id,
        quantity: ing.quantity,
        item: def,
      });
    }

    if (!valid || totalSlots < MIN_CRAFT_SLOTS) continue;

    hydrated.push({
      id: row.id,
      result_item_id: row.result_item_id,
      result_quantity: row.result_quantity,
      result_item: resultItem,
      ingredients: resolvedIngredients,
      total_slots: totalSlots,
      is_active: Boolean(row.is_active),
      sort_order: row.sort_order,
      created_at: row.created_at,
      updated_at: row.updated_at,
    });
  }

  return hydrated;
}

export function listCraftRecipesForUser(
  db: AppDatabase,
  userId?: number
): ShopCraftRecipeDTO[] {
  const rows = db
    .prepare(
      `SELECT id, result_item_id, result_quantity, ingredients_json, is_active, sort_order, created_at, updated_at
       FROM shop_craft_recipes
       WHERE is_active = 1
       ORDER BY sort_order ASC, id ASC`
    )
    .all() as CraftRecipeRow[];

  const hydrated = hydrateCraftRecipes(db, rows, { requireCollectibleIngredients: true });
  if (typeof userId !== 'number' || !Number.isInteger(userId) || userId <= 0) {
    return hydrated;
  }

  const acqRows = db
    .prepare(
      `SELECT item_id, SUM(quantity) AS total
       FROM user_item_acquisitions
       WHERE user_id = ?
       GROUP BY item_id`
    )
    .all(userId) as Array<{ item_id: string; total: number }>;
  const acqMap = new Map<string, number>();
  for (const r of acqRows) {
    acqMap.set(r.item_id, r.total ?? 0);
  }

  return hydrated.map((recipe) => ({
    ...recipe,
    result_acquired_quantity: acqMap.get(recipe.result_item_id) ?? 0,
  }));
}

export function listCraftRecipesForAdmin(db: AppDatabase): ShopCraftRecipeDTO[] {
  const rows = db
    .prepare(
      `SELECT id, result_item_id, result_quantity, ingredients_json, is_active, sort_order, created_at, updated_at
       FROM shop_craft_recipes
       ORDER BY sort_order ASC, id DESC`
    )
    .all() as CraftRecipeRow[];

  return hydrateCraftRecipes(db, rows);
}

export function createCraftRecipeForAdmin(
  db: AppDatabase,
  payload: {
    result_item_id?: unknown;
    result_quantity?: unknown;
    ingredients?: unknown;
    is_active?: unknown;
    sort_order?: unknown;
  }
): ShopCraftRecipeDTO {
  const tx = db.transaction(() => {
    const resultItemId = validateItemId(payload.result_item_id);
    const resultItem = db
      .prepare('SELECT id, name, category FROM shop_items WHERE id = ?')
      .get(resultItemId) as { id: string; name: string; category: string } | undefined;

    if (!resultItem) {
      throw new AppError(404, 'Итоговый предмет крафта не найден в магазине.');
    }

    const resultQuantity =
      payload.result_quantity === undefined || payload.result_quantity === null
        ? 1
        : Number(payload.result_quantity);
    if (!Number.isInteger(resultQuantity) || resultQuantity < 1 || resultQuantity > 10) {
      throw new AppError(400, 'Количество создаваемого предмета должно быть целым числом от 1 до 10.');
    }

    const ingredients = normalizeAndValidateCraftIngredients(db, payload.ingredients);
    const isActive =
      payload.is_active === undefined || payload.is_active === null
        ? 1
        : Boolean(payload.is_active)
          ? 1
          : 0;

    const existingRows = db
      .prepare('SELECT id, ingredients_json FROM shop_craft_recipes WHERE is_active = 1')
      .all() as Array<{ id: number; ingredients_json: string }>;
    const newSig = buildCraftIngredientsSignature(ingredients);
    if (isActive === 1) {
      for (const existing of existingRows) {
        const existingSig = buildCraftIngredientsSignature(
          parseStoredCraftIngredients(existing.ingredients_json)
        );
        if (existingSig === newSig) {
          throw new AppError(
            409,
            'Активный рецепт с точно таким же набором материалов уже существует.'
          );
        }
      }
    }

    const maxSortRow = db
      .prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_sort FROM shop_craft_recipes')
      .get() as { max_sort: number };
    const sortOrder =
      payload.sort_order !== undefined &&
      payload.sort_order !== null &&
      Number.isInteger(Number(payload.sort_order))
        ? Number(payload.sort_order)
        : (maxSortRow?.max_sort ?? 0) + 10;

    const inserted = db
      .prepare(
        `INSERT INTO shop_craft_recipes (result_item_id, result_quantity, ingredients_json, is_active, sort_order)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(resultItemId, resultQuantity, JSON.stringify(ingredients), isActive, sortOrder);

    const row = db
      .prepare(
        `SELECT id, result_item_id, result_quantity, ingredients_json, is_active, sort_order, created_at, updated_at
         FROM shop_craft_recipes
         WHERE id = ?`
      )
      .get(Number(inserted.lastInsertRowid)) as CraftRecipeRow;

    const hydrated = hydrateCraftRecipes(db, [row]);
    if (hydrated.length === 0) {
      throw new AppError(500, 'Не удалось собрать созданный рецепт крафта.');
    }
    return hydrated[0];
  });

  return tx.immediate();
}

export function updateCraftRecipeForAdmin(
  db: AppDatabase,
  recipeId: number,
  updates: {
    result_item_id?: unknown;
    result_quantity?: unknown;
    ingredients?: unknown;
    is_active?: unknown;
  }
): ShopCraftRecipeDTO {
  if (!Number.isInteger(recipeId) || recipeId < 1) {
    throw new AppError(400, 'Некорректный идентификатор рецепта крафта.');
  }

  const tx = db.transaction(() => {
    const existing = db
      .prepare(
        `SELECT id, result_item_id, result_quantity, ingredients_json, is_active, sort_order, created_at, updated_at
         FROM shop_craft_recipes
         WHERE id = ?`
      )
      .get(recipeId) as CraftRecipeRow | undefined;

    if (!existing) {
      throw new AppError(404, 'Рецепт крафта не найден.');
    }

    let nextResultItemId = existing.result_item_id;
    if (updates.result_item_id !== undefined) {
      nextResultItemId = validateItemId(updates.result_item_id);
      const found = db.prepare('SELECT id FROM shop_items WHERE id = ?').get(nextResultItemId);
      if (!found) {
        throw new AppError(404, 'Итоговый предмет крафта не найден в магазине.');
      }
    }

    let nextResultQuantity = existing.result_quantity;
    if (updates.result_quantity !== undefined) {
      const parsed = Number(updates.result_quantity);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10) {
        throw new AppError(400, 'Количество создаваемого предмета должно быть от 1 до 10.');
      }
      nextResultQuantity = parsed;
    }

    const nextIngredients =
      updates.ingredients !== undefined
        ? normalizeAndValidateCraftIngredients(db, updates.ingredients)
        : parseStoredCraftIngredients(existing.ingredients_json);

    let nextIsActive = existing.is_active;
    if (updates.is_active !== undefined) {
      if (typeof updates.is_active !== 'boolean') {
        throw new AppError(400, 'Поле активности рецепта должно быть логическим значением.');
      }
      nextIsActive = updates.is_active ? 1 : 0;
    }

    if (nextIsActive === 1) {
      if (updates.ingredients === undefined) {
        normalizeAndValidateCraftIngredients(db, nextIngredients);
      }
      const nextSig = buildCraftIngredientsSignature(nextIngredients);
      const others = db
        .prepare('SELECT id, ingredients_json FROM shop_craft_recipes WHERE is_active = 1 AND id != ?')
        .all(recipeId) as Array<{ id: number; ingredients_json: string }>;
      for (const other of others) {
        if (
          buildCraftIngredientsSignature(parseStoredCraftIngredients(other.ingredients_json)) ===
          nextSig
        ) {
          throw new AppError(
            409,
            'Другой активный рецепт уже использует точно такой же набор материалов.'
          );
        }
      }
    }

    db.prepare(
      `UPDATE shop_craft_recipes
       SET result_item_id = ?,
           result_quantity = ?,
           ingredients_json = ?,
           is_active = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextResultItemId, nextResultQuantity, JSON.stringify(nextIngredients), nextIsActive, recipeId);

    const updatedRow = db
      .prepare(
        `SELECT id, result_item_id, result_quantity, ingredients_json, is_active, sort_order, created_at, updated_at
         FROM shop_craft_recipes
         WHERE id = ?`
      )
      .get(recipeId) as CraftRecipeRow;

    const hydrated = hydrateCraftRecipes(db, [updatedRow]);
    if (hydrated.length === 0) {
      throw new AppError(500, 'Не удалось загрузить обновлённый рецепт крафта.');
    }
    return hydrated[0];
  });

  return tx.immediate();
}

export function deleteCraftRecipeForAdmin(db: AppDatabase, recipeId: number): { deleted: boolean } {
  if (!Number.isInteger(recipeId) || recipeId < 1) {
    throw new AppError(400, 'Некорректный идентификатор рецепта крафта.');
  }

  const info = db.prepare('DELETE FROM shop_craft_recipes WHERE id = ?').run(recipeId);
  if (info.changes === 0) {
    throw new AppError(404, 'Рецепт крафта не найден.');
  }
  return { deleted: true };
}

export function executeCraftRecipe(
  db: AppDatabase,
  userId: number,
  payload: { recipe_id?: unknown }
): ShopCraftExecuteResponseDTO {
  const recipeId = Number(payload.recipe_id);
  if (!Number.isInteger(recipeId) || recipeId < 1) {
    throw new AppError(400, 'Некорректный идентификатор рецепта крафта.');
  }

  const tx = db.transaction(() => {
    const recipeRow = db
      .prepare(
        `SELECT id, result_item_id, result_quantity, ingredients_json, is_active, sort_order, created_at, updated_at
         FROM shop_craft_recipes
         WHERE id = ? AND is_active = 1`
      )
      .get(recipeId) as CraftRecipeRow | undefined;

    if (!recipeRow) {
      throw new AppError(404, 'Рецепт крафта не найден или временно отключён.');
    }

    const hydratedList = hydrateCraftRecipes(db, [recipeRow]);
    const recipe = hydratedList[0];
    if (!recipe) {
      throw new AppError(404, 'Рецепт крафта недоступен: один из предметов отсутствует.');
    }

    // Verify all ingredients are collectibles and owned in sufficient unlocked quantity
    for (const ing of recipe.ingredients) {
      if (ing.item.category !== 'collectible') {
        throw new AppError(
          400,
          `Материал «${ing.item.name}» не относится к коллекционным предметам.`
        );
      }
      const owned = getOwnedQuantity(db, userId, ing.item_id);
      const locked = getLockedOutgoingQuantity(db, userId, ing.item_id);
      const available = Math.max(0, owned - locked);
      if (available < ing.quantity) {
        if (owned >= ing.quantity && locked > 0) {
          throw new AppError(
            409,
            `Предмет «${ing.item.name}» зарезервирован в активном обмене. Отмените обмен или получите ещё.`
          );
        }
        throw new AppError(
          400,
          `Недостаточно материала «${ing.item.name}»: нужно ${ing.quantity} шт., доступно ${available} шт.`
        );
      }
    }

    // Verify unified max_per_user limit across purchases, crafts, Eldoria quests, and current ownership
    const effectiveLimit = getEffectiveLimit(recipe.result_item);
    const consumedOfResult =
      recipe.ingredients.find((i) => i.item_id === recipe.result_item_id)?.quantity ?? 0;
    const { owned: ownedResultBefore, acquired: acquiredBefore } = getUserItemLimitUsage(
      db,
      userId,
      recipe.result_item_id
    );
    const projectedOwnedResult = ownedResultBefore - consumedOfResult + recipe.result_quantity;
    const projectedAcquiredResult = acquiredBefore + recipe.result_quantity;

    if (
      effectiveLimit !== null &&
      (projectedAcquiredResult > effectiveLimit || projectedOwnedResult > effectiveLimit)
    ) {
      throw new AppError(
        409,
        `Достигнут лимит получения предмета «${recipe.result_item.name}» на игрока (максимум ${effectiveLimit} шт., учитывая покупки, крафт и награды Элдории).`
      );
    }

    // Atomically deduct materials and grant result item
    const consumedSummary: Array<{ item_id: string; name: string; quantity: number }> = [];
    for (const ing of recipe.ingredients) {
      decrementInventory(db, userId, ing.item_id, ing.quantity, { skipDenTrim: true });
      consumedSummary.push({
        item_id: ing.item_id,
        name: ing.item.name,
        quantity: ing.quantity,
      });
    }

    incrementInventory(db, userId, recipe.result_item_id, recipe.result_quantity);
    recordUserItemAcquisition(db, userId, recipe.result_item_id, recipe.result_quantity, 'craft');

    // Trim Den wall placements after granting result_item_id so self-referential recipes preserve mounted paintings
    for (const ing of recipe.ingredients) {
      trimExcessDenWallPlacementsForItem(
        db,
        userId,
        ing.item_id,
        getOwnedQuantity(db, userId, ing.item_id)
      );
    }

    const newOwnedQuantity = getOwnedQuantity(db, userId, recipe.result_item_id);

    return {
      recipe_id: recipe.id,
      crafted_item: recipe.result_item,
      crafted_quantity: recipe.result_quantity,
      new_owned_quantity: newOwnedQuantity,
      consumed_ingredients: consumedSummary,
    };
  });

  return tx.immediate();
}

