export type ShopItemCategory = 'collectible' | 'consumable' | 'cosmetic' | 'boost';

/**
 * Extensible union of item effect types.
 * To add a new active item effect:
 * 1. Add the new literal key here.
 * 2. Register its handler in `server/services/shopEffectRegistry.ts`.
 * 3. Add the item definition to `SHOP_ITEMS_CATALOG` below.
 */
export type ShopItemEffectType = 'none';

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
  effect_type: ShopItemEffectType;
  effect_payload: Record<string, unknown>;
  usable: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface ShopItemDTO extends ShopItemDefinition {
  owned_quantity: number;
  max_reached: boolean;
  can_purchase: boolean;
}

export interface UserInventoryItemDTO {
  id: number;
  item_id: string;
  quantity: number;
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

export interface ShopUseItemResponseDTO {
  item_id: string;
  remaining_quantity: number;
  message: string;
  effect_result?: Record<string, unknown>;
  coins_balance?: number;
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
    effect_type: 'none',
    effect_payload: {},
    usable: false,
    is_active: true,
    sort_order: 10,
  },
];

export function getCatalogShopItemDefinition(itemId: string): ShopItemDefinition | undefined {
  return SHOP_ITEMS_CATALOG.find((item) => item.id === itemId);
}
