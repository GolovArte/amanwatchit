import { NY_QUEST_BADGE_META } from './nyQuest';

export type ShopItemCategory = 'pepega' | 'collectible' | 'consumable' | 'cosmetic' | 'boost';

/**
 * Extensible union of item effect types.
 * Passive income mechanics operate automatically while owned in inventory (category `'pepega'`).
 * Consumable cosmetic effects apply permanently when used from inventory (category `'consumable'`).
 */
export type ShopItemEffectType =
  | 'none'
  | 'passive_percent_total_income'
  | 'passive_add_per_total_item'
  | 'passive_copy_item_income'
  | 'passive_double_item_income'
  | 'cosmetic_dino_nyan_cat'
  | 'cosmetic_subway_dino_color';

export const PEPEGA_SHOP_EFFECT_TYPES: readonly ShopItemEffectType[] = [
  'none',
  'passive_percent_total_income',
  'passive_add_per_total_item',
  'passive_copy_item_income',
  'passive_double_item_income',
] as const;

export const COSMETIC_SHOP_EFFECT_TYPES: readonly ShopItemEffectType[] = [
  'none',
  'cosmetic_dino_nyan_cat',
  'cosmetic_subway_dino_color',
] as const;

export const SHOP_ITEM_EFFECT_TYPES: readonly ShopItemEffectType[] = [
  'none',
  'passive_percent_total_income',
  'passive_add_per_total_item',
  'passive_copy_item_income',
  'passive_double_item_income',
  'cosmetic_dino_nyan_cat',
  'cosmetic_subway_dino_color',
] as const;

export const SHOP_ITEM_EFFECT_LABELS: Record<ShopItemEffectType, string> = {
  none: 'Обычный (без особого эффекта)',
  passive_percent_total_income: 'Прибавка в % к общему доходу пепег',
  passive_add_per_total_item: '+1 Е/день за каждую пепегу в инвентаре',
  passive_copy_item_income: 'Повторяет совокупный доход выбранной пепеги',
  passive_double_item_income: 'Умножает доход выбранной пепеги на 2',
  cosmetic_dino_nyan_cat: 'Скин «Нянкэт» для игры «Динозаврик»',
  cosmetic_subway_dino_color: 'Перекраска динозаврика в «Сабвей Дино»',
};

export type DinoSkinKey = 'default' | 'nyan_cat';

export type SubwayDinoColorKey =
  | 'emerald'
  | 'crimson'
  | 'cobalt'
  | 'amethyst'
  | 'sakura'
  | 'obsidian'
  | 'frost'
  | 'sunset';

export interface SubwayDinoPalette {
  skinTop: string;
  skinMid: string;
  skinDark: string;
  skinDeep: string;
  stripeColor: string;
  bellyColor: string;
  ridgeColor: string;
  outlineColor: string;
  swirlRgb: string;
}

export interface SubwayDinoColorOption extends SubwayDinoPalette {
  key: SubwayDinoColorKey;
  label: string;
  swatch: string;
  iconKey: string;
}

export const DEFAULT_SUBWAY_DINO_PALETTE: SubwayDinoPalette = {
  skinTop: '#E5BA5C',
  skinMid: '#C69638',
  skinDark: '#8A641E',
  skinDeep: '#634612',
  stripeColor: '#583E10',
  bellyColor: '#EFE0B9',
  ridgeColor: '#F6DF9C',
  outlineColor: '#241806',
  swirlRgb: '246, 223, 156',
};

export const SUBWAY_DINO_COLOR_OPTIONS: readonly SubwayDinoColorOption[] = [
  {
    key: 'emerald',
    label: 'Изумрудный',
    swatch: '#10B981',
    iconKey: 'consumable_dino_dye_emerald',
    skinTop: '#34D399',
    skinMid: '#10B981',
    skinDark: '#047857',
    skinDeep: '#064E3B',
    stripeColor: '#065F46',
    bellyColor: '#D1FAE5',
    ridgeColor: '#A7F3D0',
    outlineColor: '#022C22',
    swirlRgb: '110, 231, 183',
  },
  {
    key: 'crimson',
    label: 'Алый',
    swatch: '#F43F5E',
    iconKey: 'consumable_dino_dye_crimson',
    skinTop: '#FB7185',
    skinMid: '#E11D48',
    skinDark: '#9F1239',
    skinDeep: '#6B0B27',
    stripeColor: '#5B0A22',
    bellyColor: '#FFE4E6',
    ridgeColor: '#FDA4AF',
    outlineColor: '#360613',
    swirlRgb: '253, 164, 175',
  },
  {
    key: 'cobalt',
    label: 'Кобальтовый',
    swatch: '#3B82F6',
    iconKey: 'consumable_dino_dye_cobalt',
    skinTop: '#60A5FA',
    skinMid: '#2563EB',
    skinDark: '#1D4ED8',
    skinDeep: '#1E3A8A',
    stripeColor: '#172554',
    bellyColor: '#DBEAFE',
    ridgeColor: '#93C5FD',
    outlineColor: '#0C193D',
    swirlRgb: '147, 197, 253',
  },
  {
    key: 'amethyst',
    label: 'Аметистовый',
    swatch: '#A855F7',
    iconKey: 'consumable_dino_dye_amethyst',
    skinTop: '#C084FC',
    skinMid: '#9333EA',
    skinDark: '#6B21A8',
    skinDeep: '#4C1D95',
    stripeColor: '#3B0764',
    bellyColor: '#F3E8FF',
    ridgeColor: '#E9D5FF',
    outlineColor: '#23053C',
    swirlRgb: '216, 180, 254',
  },
  {
    key: 'sakura',
    label: 'Сакура',
    swatch: '#F472B6',
    iconKey: 'consumable_dino_dye_sakura',
    skinTop: '#F9A8D4',
    skinMid: '#EC4899',
    skinDark: '#BE185D',
    skinDeep: '#831843',
    stripeColor: '#6D1438',
    bellyColor: '#FCE7F3',
    ridgeColor: '#FBCFE8',
    outlineColor: '#3E0A1F',
    swirlRgb: '251, 207, 232',
  },
  {
    key: 'obsidian',
    label: 'Обсидиановый',
    swatch: '#475569',
    iconKey: 'consumable_dino_dye_obsidian',
    skinTop: '#64748B',
    skinMid: '#334155',
    skinDark: '#1E293B',
    skinDeep: '#0F172A',
    stripeColor: '#020617',
    bellyColor: '#CBD5E1',
    ridgeColor: '#38BDF8',
    outlineColor: '#020617',
    swirlRgb: '148, 163, 184',
  },
  {
    key: 'frost',
    label: 'Ледяной',
    swatch: '#22D3EE',
    iconKey: 'consumable_dino_dye_frost',
    skinTop: '#67E8F9',
    skinMid: '#06B6D4',
    skinDark: '#0E7490',
    skinDeep: '#155E75',
    stripeColor: '#164E63',
    bellyColor: '#ECFEFF',
    ridgeColor: '#CFFAFE',
    outlineColor: '#083344',
    swirlRgb: '165, 243, 252',
  },
  {
    key: 'sunset',
    label: 'Закатный',
    swatch: '#FB923C',
    iconKey: 'consumable_dino_dye_sunset',
    skinTop: '#FDBA74',
    skinMid: '#F97316',
    skinDark: '#C2410C',
    skinDeep: '#7C2D12',
    stripeColor: '#6B210B',
    bellyColor: '#FFEDD5',
    ridgeColor: '#FDE68A',
    outlineColor: '#3B1306',
    swirlRgb: '253, 186, 116',
  },
] as const;

export interface UserMiniGameCosmeticsDTO {
  dino_skin: DinoSkinKey;
  subway_dino_color: 'default' | SubwayDinoColorKey;
}

export function isPepegaPassiveEffect(effectType: ShopItemEffectType): boolean {
  return (
    effectType === 'passive_percent_total_income' ||
    effectType === 'passive_add_per_total_item' ||
    effectType === 'passive_copy_item_income' ||
    effectType === 'passive_double_item_income'
  );
}

export function isCosmeticEffect(effectType: ShopItemEffectType): boolean {
  return (
    effectType === 'cosmetic_dino_nyan_cat' || effectType === 'cosmetic_subway_dino_color'
  );
}

export function isSubwayColorEffect(effectType: ShopItemEffectType): boolean {
  return effectType === 'cosmetic_subway_dino_color';
}

export function isCosmeticItemActive(
  item: Pick<ShopItemDefinition, 'category' | 'effect_type' | 'effect_payload'>,
  cosmetics?: UserMiniGameCosmeticsDTO | null
): boolean {
  if (!cosmetics || item.category !== 'cosmetic') return false;
  if (item.effect_type === 'cosmetic_dino_nyan_cat') {
    return cosmetics.dino_skin === 'nyan_cat';
  }
  if (item.effect_type === 'cosmetic_subway_dino_color') {
    const colorKey = getEffectSubwayColor(item.effect_payload);
    return Boolean(colorKey && cosmetics.subway_dino_color === colorKey);
  }
  return false;
}

export function isTargetedPassiveEffect(effectType: ShopItemEffectType): boolean {
  return (
    effectType === 'passive_copy_item_income' || effectType === 'passive_double_item_income'
  );
}

export function isPercentPassiveEffect(effectType: ShopItemEffectType): boolean {
  return effectType === 'passive_percent_total_income';
}

export function isValidSubwayDinoColor(value: unknown): value is SubwayDinoColorKey {
  if (typeof value !== 'string') return false;
  return SUBWAY_DINO_COLOR_OPTIONS.some((opt) => opt.key === value);
}

export function getSubwayDinoColorOption(
  colorKey: string | null | undefined
): SubwayDinoColorOption | null {
  if (!colorKey) return null;
  return SUBWAY_DINO_COLOR_OPTIONS.find((opt) => opt.key === colorKey) ?? null;
}

export function getSubwayDinoColorLabel(colorKey: string | null | undefined): string | null {
  return getSubwayDinoColorOption(colorKey)?.label ?? null;
}

export function getSubwayDinoPalette(colorKey?: string | null): SubwayDinoPalette {
  const opt = getSubwayDinoColorOption(colorKey);
  return opt ?? DEFAULT_SUBWAY_DINO_PALETTE;
}

export function getEffectSubwayColor(
  effectPayload: Record<string, unknown> | null | undefined
): SubwayDinoColorKey | null {
  if (!effectPayload || typeof effectPayload !== 'object') return null;
  const raw = effectPayload.color_key;
  return isValidSubwayDinoColor(raw) ? raw : null;
}

export function getEffectTargetItemId(
  effectPayload: Record<string, unknown> | null | undefined
): string | null {
  if (!effectPayload || typeof effectPayload !== 'object') return null;
  const raw = effectPayload.target_item_id;
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null;
}

export function getEffectPercent(
  effectPayload: Record<string, unknown> | null | undefined
): number | null {
  if (!effectPayload || typeof effectPayload !== 'object') return null;
  const raw = effectPayload.percent;
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

export function formatPercentValue(percent: number): string {
  const rounded = Math.round(percent * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function formatShopItemPassiveMechanic(
  item: Pick<
    ShopItemDefinition,
    'category' | 'effect_type' | 'effect_payload' | 'effect_target_item_name' | 'daily_passive_bonus'
  >
): string | null {
  if (item.category === 'cosmetic') {
    if (item.effect_type === 'cosmetic_dino_nyan_cat') {
      return 'Скин Нянкэт для игры «Динозаврик»';
    }
    if (item.effect_type === 'cosmetic_subway_dino_color') {
      const colorLabel = getSubwayDinoColorLabel(getEffectSubwayColor(item.effect_payload));
      return colorLabel
        ? `Расцветка для «Сабвей Дино»: ${colorLabel}`
        : 'Расцветка динозаврика в «Сабвей Дино»';
    }
    return null;
  }

  if (item.category !== 'pepega') {
    return null;
  }

  const targetName =
    item.effect_target_item_name?.trim() ||
    getEffectTargetItemId(item.effect_payload) ||
    'выбранная пепега';

  switch (item.effect_type) {
    case 'passive_percent_total_income': {
      const pct = getEffectPercent(item.effect_payload);
      return pct !== null
        ? `+${formatPercentValue(pct)}% к общему доходу пепег`
        : '+% к общему доходу пепег';
    }
    case 'passive_add_per_total_item':
      return '+1 Е/день за каждую пепегу в инвентаре';
    case 'passive_copy_item_income':
      return `Повторяет совокупный доход пепеги «${targetName}»`;
    case 'passive_double_item_income':
      return `×2 к доходу пепеги «${targetName}»`;
    case 'none':
    default:
      return null;
  }
}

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
  /** Maximum quantity a single user may obtain across purchases, crafting, and Eldoria quests (`null` = unlimited). */
  max_per_user: number | null;
  /** Remaining global stock available in the shop (`null` = unlimited). */
  stock_remaining: number | null;
  effect_type: ShopItemEffectType;
  effect_payload: Record<string, unknown>;
  /** Resolved display name of `effect_payload.target_item_id` when applicable. */
  effect_target_item_name?: string | null;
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
  /** Whether this collectible item can be hung on the gallery wall in the player's Den («Берлога»). */
  wall_mountable?: boolean;
  /** Whether a player can upload their own custom image onto each hung instance of this painting in the Den. */
  custom_wall_image?: boolean;
  /** Whether this item is eligible to be assigned as a quest reward in «Хроники Элдории». */
  eldoria_reward?: boolean;
  sort_order: number;
}

export interface ShopItemDTO extends ShopItemDefinition {
  owned_quantity: number;
  /** Total units obtained across purchases, crafting, and Eldoria quest rewards. */
  acquired_quantity?: number;
  /** Effective count used against `max_per_user` (max of owned and acquired). */
  limit_used_quantity?: number;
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
  /** Units received via trade today that are on passive-income cooldown until tomorrow. */
  trade_cooldown_quantity?: number;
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
  effect_type?: ShopItemEffectType;
  effect_summary?: string | null;
}

export interface InventoryPassiveBonusStatusDTO {
  date_key: string;
  total_daily_bonus: number;
  claimed_today: boolean;
  claimed_amount_today: number;
  total_inventory_items?: number;
  total_pepega_items?: number;
  global_percent_bonus?: number;
  subtotal_before_multiplier?: number;
  require_previous_day_visit?: boolean;
  visited_previous_day?: boolean;
  previous_date_key?: string;
  can_claim_today?: boolean;
  breakdown: PassiveBonusBreakdownItemDTO[];
}

export interface ClaimPassiveBonusResponseDTO {
  granted: boolean;
  amount: number;
  coins_balance: number;
  status: InventoryPassiveBonusStatusDTO;
}

export interface InventoryUserSummaryDTO {
  id: number;
  username: string;
  role: 'user' | 'premium' | 'admin';
  total_items_count: number;
  total_daily_bonus: number;
}

export interface UserInventoryOverviewDTO {
  user: {
    id: number;
    username: string;
    role: 'user' | 'premium' | 'admin';
  };
  items: UserInventoryItemDTO[];
  passive_bonus: InventoryPassiveBonusStatusDTO;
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

export interface AdminShopItemDTO extends ShopItemDefinition {
  total_sold_units: number;
  owners_count: number;
  admin_customized: boolean;
  updated_at: string;
}

export interface AdminShopGrantResponseDTO {
  item: AdminShopItemDTO;
  user: {
    id: number;
    username: string;
  };
  granted_quantity: number;
  owned_quantity: number;
}

export interface ShopCraftIngredientInput {
  item_id: string;
  quantity: number;
}

export interface ShopCraftIngredientDTO {
  item_id: string;
  quantity: number;
  item: ShopItemDefinition;
}

export interface ShopCraftRecipeDTO {
  id: number;
  result_item_id: string;
  result_quantity: number;
  result_item: ShopItemDefinition;
  /** Total units of `result_item_id` already acquired by the current user across all sources. */
  result_acquired_quantity?: number;
  ingredients: ShopCraftIngredientDTO[];
  /** Total individual slots required (sum of ingredient quantities). */
  total_slots: number;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface ShopCraftExecuteResponseDTO {
  recipe_id: number;
  crafted_item: ShopItemDefinition;
  crafted_quantity: number;
  new_owned_quantity: number;
  consumed_ingredients: Array<{
    item_id: string;
    name: string;
    quantity: number;
  }>;
}

export const SHOP_CATEGORY_DISPLAY_ORDER: readonly ShopItemCategory[] = [
  'pepega',
  'cosmetic',
  'collectible',
  'consumable',
  'boost',
] as const;

export const SHOP_ITEM_CATEGORY_LABELS: Record<ShopItemCategory, string> = {
  pepega: 'Пепега',
  collectible: 'Коллекционный предмет',
  consumable: 'Расходник',
  cosmetic: 'Оформление',
  boost: 'Усиление',
};

export const SHOP_CATEGORY_SECTION_LABELS: Record<ShopItemCategory, string> = {
  pepega: 'Пепеги',
  cosmetic: 'Оформление',
  collectible: 'Коллекционные предметы',
  consumable: 'Расходники',
  boost: 'Усиления',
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
    category: 'pepega',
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
  {
    id: 'dino_nyan_cat',
    name: 'Скин «Нянкэт»',
    description:
      'Заменяет модельку динозаврика в игре «Динозаврик» на пиксельного Нянкэта с радужным следом. Можно включать и отключать в инвентаре.',
    price: 25,
    category: 'cosmetic',
    icon_key: 'consumable_nyan_cat',
    icon_url: null,
    stackable: true,
    max_per_user: null,
    stock_remaining: null,
    effect_type: 'cosmetic_dino_nyan_cat',
    effect_payload: {},
    usable: true,
    is_active: true,
    sellable: true,
    sell_price: 10,
    daily_passive_bonus: 0,
    tradable: true,
    sort_order: 20,
  },
  {
    id: 'subway_dino_dye_emerald',
    name: 'Краска «Изумрудный дино»',
    description:
      'Перекрашивает динозаврика в игре «Сабвей Дино» в яркий изумрудный цвет. Можно включать, отключать и переключать в инвентаре.',
    price: 20,
    category: 'cosmetic',
    icon_key: 'consumable_dino_dye_emerald',
    icon_url: null,
    stackable: true,
    max_per_user: null,
    stock_remaining: null,
    effect_type: 'cosmetic_subway_dino_color',
    effect_payload: { color_key: 'emerald' },
    usable: true,
    is_active: true,
    sellable: true,
    sell_price: 10,
    daily_passive_bonus: 0,
    tradable: true,
    sort_order: 30,
  },
  {
    id: 'shapeshifter_painting',
    name: 'Картина «Перевёртыш»',
    description:
      'Коллекционная картина-хамелеон для вашей Берлоги. Повесьте её на стену и загрузите любое своё изображение — его увидят все гости Берлоги.',
    price: 50,
    category: 'collectible',
    icon_key: 'collectible_shapeshifter_painting',
    icon_url: null,
    stackable: true,
    max_per_user: null,
    stock_remaining: null,
    effect_type: 'none',
    effect_payload: {},
    usable: false,
    is_active: true,
    sellable: true,
    sell_price: 20,
    daily_passive_bonus: 0,
    tradable: true,
    wall_mountable: true,
    custom_wall_image: true,
    sort_order: 40,
  },
  {
    id: 'idle_relic_iron_emblem',
    name: 'Печать Стража Цитадели',
    description:
      'Почётный трофей из игры «Хроники Элдории» за спасение каравана Дубового Щита. Можно повесить на стену в Берлоге, обменять или продать.',
    price: 40,
    category: 'collectible',
    icon_key: 'rpg_relic_emblem',
    icon_url: null,
    stackable: true,
    max_per_user: null,
    stock_remaining: null,
    effect_type: 'none',
    effect_payload: {},
    usable: false,
    is_active: false,
    sellable: true,
    sell_price: 12,
    daily_passive_bonus: 0,
    tradable: true,
    wall_mountable: true,
    eldoria_reward: true,
    sort_order: 210,
  },
  {
    id: 'idle_relic_forest_amber',
    name: 'Янтарь Сумрачной Рощи',
    description:
      'Древний светящийся кристалл с рунического обелиска Шепчущей Рощи. Эксклюзивная награда за квест Миры в «Хрониках Элдории».',
    price: 45,
    category: 'collectible',
    icon_key: 'rpg_relic_amber',
    icon_url: null,
    stackable: true,
    max_per_user: null,
    stock_remaining: null,
    effect_type: 'none',
    effect_payload: {},
    usable: false,
    is_active: false,
    sellable: true,
    sell_price: 15,
    daily_passive_bonus: 0,
    tradable: true,
    wall_mountable: true,
    eldoria_reward: true,
    sort_order: 220,
  },
  {
    id: 'idle_relic_obsidian_crown',
    name: 'Осколок Обсидиановой Короны',
    description:
      'Реликвия из Затопленных Руин Элдории. Добывается в экспедиции Следопыта Лиры; украсит инвентарь или стену вашей Берлоги.',
    price: 70,
    category: 'collectible',
    icon_key: 'rpg_relic_crown',
    icon_url: null,
    stackable: true,
    max_per_user: null,
    stock_remaining: null,
    effect_type: 'none',
    effect_payload: {},
    usable: false,
    is_active: false,
    sellable: true,
    sell_price: 22,
    daily_passive_bonus: 0,
    tradable: true,
    wall_mountable: true,
    eldoria_reward: true,
    sort_order: 230,
  },
  {
    id: 'idle_relic_dragon_scale',
    name: 'Чешуя Пепельного Дракона',
    description:
      'Легендарный трофей Пепельного Хребта из «Хроник Элдории». Знак победителя древнего дракона — доступен для Берлоги и обмена.',
    price: 120,
    category: 'collectible',
    icon_key: 'rpg_relic_dragon_scale',
    icon_url: null,
    stackable: true,
    max_per_user: null,
    stock_remaining: null,
    effect_type: 'none',
    effect_payload: {},
    usable: false,
    is_active: false,
    sellable: true,
    sell_price: 35,
    daily_passive_bonus: 0,
    tradable: true,
    wall_mountable: true,
    eldoria_reward: true,
    sort_order: 240,
  },
  {
    id: NY_QUEST_BADGE_META.id,
    name: NY_QUEST_BADGE_META.title,
    description: `${NY_QUEST_BADGE_META.description} Памятный значок новогоднего расследования клуба.`,
    price: 0,
    category: 'collectible',
    icon_key: 'rpg_relic_emblem',
    icon_url: NY_QUEST_BADGE_META.imageUrl,
    stackable: false,
    max_per_user: 1,
    stock_remaining: null,
    effect_type: 'none',
    effect_payload: {},
    usable: false,
    is_active: false,
    sellable: false,
    sell_price: 0,
    daily_passive_bonus: 0,
    tradable: false,
    wall_mountable: true,
    sort_order: 250,
  },
];

export function getCatalogShopItemDefinition(itemId: string): ShopItemDefinition | undefined {
  return SHOP_ITEMS_CATALOG.find((item) => item.id === itemId);
}
