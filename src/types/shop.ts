export type ShopItemCategory = 'collectible' | 'consumable' | 'cosmetic' | 'boost';

/**
 * Extensible union of item effect types.
 * To add a new active item effect:
 * 1. Add the new literal key here.
 * 2. Register its handler in `server/services/shopEffectRegistry.ts`.
 * 3. Add the item definition to `SHOP_ITEMS_CATALOG` below.
 */
export type ShopItemEffectType = 'none';

export type ItemTradeStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled';

export interface ShopItemDefinition {
  id: string;
  name: string;
  /** Empty string hides the description block in the UI. */
  description: string;
  price: number;
  category: ShopItemCategory;
  /** Key resolved on the client via `src/features/shop/shopItemIcons.ts`. */
  icon_key: string;
  /** Optional safe image URL for future externally-configured items. */
  icon_url?: string | null;
  stackable: boolean;
  /** Maximum quantity a single user may own (`null` = unlimited). */
  max_per_user: number | null;
  /** Remaining global stock available in the shop (`null` = unlimited). */
  stock_remaining: number | null;
  effect_type: ShopItemEffectType;
  effect_payload: Record<string, unknown>;
  usable: boolean;
  is_active: boolean;
  /** Whether users may sell this item back from their inventory. */
  sellable: boolean;
  /** E-coins returned per 1 unit sold from inventory. */
  sell_price: number;
  /** Daily passive e-coins earned per 1 unit owned in inventory. */
  daily_passive_bonus: number;
  /** Whether users may offer/request this item in peer-to-peer trades. */
  tradable: boolean;
  sort_order: number;
}

export interface ShopItemDTO extends ShopItemDefinition {
  owned_quantity: number;
  max_reached: boolean;
  stock_sold_out: boolean;
  can_purchase: boolean;
}

export interface UserInventoryItemDTO {
  id: number;
  item_id: string;
  quantity: number;
  /** Units currently reserved in outgoing pending trade offers. */
  locked_quantity: number;
  acquired_at: string;
  updated_at: string;
  item: ShopItemDefinition;
}

export interface ShopPurchaseResponseDTO {
  item: ShopItemDTO;
  inventory_item: UserInventoryItemDTO;
  coins_balance: number;
  spent_coins: number;
  quantity: number;
}

export interface ShopSellResponseDTO {
  item_id: string;
  item_name: string;
  sold_quantity: number;
  unit_sell_price: number;
  earned_coins: number;
  remaining_quantity: number;
  coins_balance: number;
}

export interface ShopUseItemResponseDTO {
  item_id: string;
  remaining_quantity: number;
  message: string;
  effect_result?: Record<string, unknown>;
  coins_balance?: number;
}

export interface PassiveBonusBreakdownItemDTO {
  item_id: string;
  item_name: string;
  quantity: number;
  bonus_per_unit: number;
  subtotal: number;
}

export interface InventoryPassiveBonusStatusDTO {
  date_key: string;
  total_daily_bonus: number;
  claimed_today: boolean;
  claimed_amount_today: number;
  breakdown: PassiveBonusBreakdownItemDTO[];
}

export interface ClaimPassiveBonusResponseDTO {
  granted: boolean;
  amount: number;
  coins_balance: number;
  status: InventoryPassiveBonusStatusDTO;
}

export interface TradePartnerInventoryItemDTO {
  item_id: string;
  name: string;
  icon_key: string;
  icon_url: string | null;
  category: ShopItemCategory;
  quantity: number;
  available_quantity: number;
  max_per_user: number | null;
  stackable: boolean;
  daily_passive_bonus: number;
  sell_price: number;
  sellable: boolean;
}

export interface TradePartnerDTO {
  id: number;
  username: string;
  role: 'user' | 'premium' | 'admin';
  tradable_items: TradePartnerInventoryItemDTO[];
}

export interface ItemTradeDTO {
  id: number;
  status: ItemTradeStatus;
  sender_id: number;
  sender_username: string;
  recipient_id: number;
  recipient_username: string;
  offered_item_id: string;
  offered_item_name: string;
  offered_item_icon_key: string;
  offered_item_icon_url: string | null;
  offered_quantity: number;
  requested_item_id: string | null;
  requested_item_name: string | null;
  requested_item_icon_key: string | null;
  requested_item_icon_url: string | null;
  requested_quantity: number;
  note: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface AdminShopItemDTO extends ShopItemDefinition {
  total_sold_units: number;
  owners_count: number;
  admin_customized: boolean;
  updated_at: string;
}

export const SHOP_ITEM_CATEGORY_LABELS: Record<ShopItemCategory, string> = {
  collectible: 'Коллекционный предмет',
  consumable: 'Расходник',
  cosmetic: 'Оформление',
  boost: 'Усиление',
};

export const ITEM_TRADE_STATUS_LABELS: Record<ItemTradeStatus, string> = {
  pending: 'Ожидает ответа',
  accepted: 'Принят',
  rejected: 'Отклонён',
  cancelled: 'Отменён',
};

/**
 * Declarative registry of built-in shop items.
 * Automatically synced into the `shop_items` SQLite table on startup.
 */
export const SHOP_ITEMS_CATALOG: readonly ShopItemDefinition[] = [
  {
    id: 'pepega',
    name: 'Пепега',
    description: '',
    price: 10,
    category: 'collectible',
    icon_key: 'pepega',
    icon_url: null,
    stackable: true,
    max_per_user: 3,
    stock_remaining: null,
    effect_type: 'none',
    effect_payload: {},
    usable: false,
    is_active: true,
    sellable: true,
    sell_price: 5,
    daily_passive_bonus: 1,
    tradable: true,
    sort_order: 10,
  },
];

export function getCatalogShopItemDefinition(itemId: string): ShopItemDefinition | undefined {
  return SHOP_ITEMS_CATALOG.find((item) => item.id === itemId);
}
