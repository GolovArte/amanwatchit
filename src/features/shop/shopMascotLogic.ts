import {
  MASCOT_SIT_SEAT_DROP_RATIO,
  type MascotCharacterId,
} from '../mascot/mascotTypes';
import type { ShopItemCategory } from '../../types';
import { pickRandomLine, type RectLike } from '../den/denMascotLogic';

export type ShopMascotTab = 'shop' | 'inventory' | 'crafts' | 'trades' | 'admin';

export interface ShopItemSummaryForMascot {
  id: string;
  name: string;
  price: number;
  category: ShopItemCategory;
  daily_passive_bonus: number;
  wall_mountable?: boolean;
  max_per_user: number | null;
  stock_remaining: number | null;
  stackable?: boolean;
  max_reached?: boolean;
  stock_sold_out?: boolean;
}

export type ShopMascotPayload =
  | { type: 'hover_item'; item: ShopItemSummaryForMascot }
  | { type: 'purchase_open'; itemName: string; price: number }
  | { type: 'purchase_success'; itemName: string; spentCoins: number; dailyPassiveBonus: number }
  | { type: 'claim_passive'; amount: number }
  | { type: 'use_item'; itemName: string; isCosmetic: boolean }
  | { type: 'sell_open'; itemName: string; sellPrice: number }
  | { type: 'sell_success'; itemName: string; quantity: number; earnedCoins: number }
  | {
      type: 'inventory_select';
      itemName: string;
      category: ShopItemCategory;
      dailyPassiveBonus: number;
      isOtherUser: boolean;
      ownerUsername?: string;
    }
  | { type: 'craft_add_material'; itemName: string; placedCount: number }
  | { type: 'craft_recipe_ready'; resultName: string }
  | { type: 'craft_no_match' }
  | { type: 'craft_success'; resultName: string; quantity: number }
  | { type: 'trade_created'; recipientUsername: string; isGift: boolean }
  | { type: 'trade_accepted'; senderUsername: string }
  | { type: 'trade_rejected' }
  | { type: 'trade_cancelled' };

export type ShopMascotEvent = ShopMascotPayload & { seq: number };

export interface ShopCardAnchor {
  x: number;
  y: number;
  facingLeft: boolean;
}

/**
 * Identifies standout/rare/income-generating storefront items that Snezhok loves to wave at.
 */
export function isHighlightedShopItem(
  item: Pick<
    ShopItemSummaryForMascot,
    'daily_passive_bonus' | 'stock_remaining' | 'max_per_user' | 'price' | 'stock_sold_out' | 'max_reached'
  >
): boolean {
  if (item.stock_sold_out || item.max_reached) return false;
  return (
    item.daily_passive_bonus > 0 ||
    (item.stock_remaining !== null && item.stock_remaining > 0 && item.stock_remaining <= 5) ||
    item.max_per_user === 1 ||
    item.price >= 200
  );
}

/**
 * Computes Snezhok's sitting anchor flush on the top edge of a storefront product card.
 */
export function computeShopCardPerchAnchor(
  cardRect: RectLike,
  containerRect: RectLike,
  spriteSizePx: number,
  preferSide: 'left' | 'right' = 'right'
): ShopCardAnchor {
  const relLeft = cardRect.left - containerRect.left;
  const relTop = cardRect.top - containerRect.top;
  const edgeFactor = preferSide === 'left' ? 0.25 : 0.75;
  const rawX = relLeft + cardRect.width * edgeFactor;
  const padX = Math.max(26, spriteSizePx * 0.42);
  const clampedX = Math.max(padX, Math.min(containerRect.width - padX, rawX));
  const rawY = relTop + Math.round(spriteSizePx * MASCOT_SIT_SEAT_DROP_RATIO);
  const minY = Math.round(spriteSizePx * 0.65);

  return {
    x: Math.round(clampedX),
    y: Math.max(minY, Math.round(rawY)),
    facingLeft: preferSide === 'left',
  };
}

/**
 * Picks the next storefront card ID for Snezhok to hop onto, preferring highlighted items
 * when available and avoiding repeating `currentId`.
 */
export function pickNextShopCardId(
  allIds: readonly string[],
  currentId: string | null,
  highlightedIds: readonly string[] = [],
  random01 = Math.random()
): string | null {
  if (allIds.length === 0) return null;
  const clamped = Math.max(0, Math.min(0.9999, random01));
  const rareOthers = highlightedIds.filter((id) => id !== currentId && allIds.includes(id));
  if (rareOthers.length > 0 && clamped < 0.65) {
    const idx = Math.floor((clamped / 0.65) * rareOthers.length);
    return rareOthers[Math.min(rareOthers.length - 1, idx)];
  }
  const others = currentId !== null ? allIds.filter((id) => id !== currentId) : allIds;
  const pool = others.length > 0 ? others : allIds;
  return pool[Math.floor(clamped * pool.length)];
}

/**
 * Produces a short, whisper-style reaction when hovering a product card in the Shop.
 */
export function pickShopHoverWhisper(
  item: ShopItemSummaryForMascot,
  availableBalance: number
): { who: MascotCharacterId; text: string; mood: 'warn' | 'approve' | 'cheer' } | null {
  if (item.stock_sold_out || item.max_reached) {
    return {
      who: 'ugolyok',
      text: item.stock_sold_out
        ? 'Этот лот уже разобрали. Надо было брать раньше.'
        : 'Лимит по этому предмету уже закрыт.',
      mood: 'warn',
    };
  }

  if (availableBalance < item.price) {
    const shortage = item.price - availableBalance;
    return {
      who: 'ugolyok',
      text: `Не хватает ${shortage.toLocaleString('ru-RU')} Е — загляни в мини-игры или ко мне в замок.`,
      mood: 'warn',
    };
  }

  if (item.daily_passive_bonus > 0) {
    return {
      who: 'ugolyok',
      text: `+${item.daily_passive_bonus.toLocaleString('ru-RU')} Е каждый день — выгодное вложение.`,
      mood: 'approve',
    };
  }

  if (item.category === 'cosmetic') {
    return {
      who: 'snezhok',
      text: `Ой, «${item.name}» так стильно смотрится в мини-играх!`,
      mood: 'cheer',
    };
  }

  if (item.wall_mountable) {
    return {
      who: 'snezhok',
      text: 'Её потом можно повесить прямо над камином в Берлоге!',
      mood: 'cheer',
    };
  }

  if (item.stock_remaining !== null && item.stock_remaining <= 5) {
    return {
      who: 'snezhok',
      text: `Осталось всего ${item.stock_remaining} шт.! Редкий лот!`,
      mood: 'cheer',
    };
  }

  if (item.category === 'collectible') {
    return {
      who: 'ugolyok',
      text: 'Коллекционный экземпляр — пригодится для Берлоги или крафта.',
      mood: 'approve',
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Contextual Quip Pools (Snezhok = bright cheerleader, Ugolyok = deal expert)
// ---------------------------------------------------------------------------

export function pickPurchaseCelebrationLines(
  itemName: string,
  spentCoins: number,
  dailyPassiveBonus: number
): { snezhok: string; ugolyok: string } {
  const ugolyok =
    dailyPassiveBonus > 0
      ? `Сделка скреплена! «${itemName}» теперь приносит +${dailyPassiveBonus} Е/д.`
      : spentCoins >= 250
        ? `Крупная покупка на ${spentCoins.toLocaleString('ru-RU')} Е. С размахом, хозяин.`
        : `Печать поставлена — «${itemName}» твой. Поздравляю с покупкой.`;

  const snezhok =
    dailyPassiveBonus > 0
      ? `Ура! «${itemName}» в рюкзаке — и каждый день будет капать бонус!`
      : `Ура-а! С обновкой — «${itemName}» уже ждёт в инвентаре!`;

  return { snezhok, ugolyok };
}

export function pickSellReactionLines(
  itemName: string,
  quantity: number,
  earnedCoins: number
): { snezhok: string; ugolyok: string } {
  const qtySuffix = quantity > 1 ? ` ×${quantity}` : '';
  return {
    snezhok: `Эх, прощай, «${itemName}»${qtySuffix}… я буду скучать!`,
    ugolyok: `+${earnedCoins.toLocaleString('ru-RU')} Е обратно в казну. Холодный расчёт всегда прав.`,
  };
}

export function pickSellModalLines(
  itemName: string,
  payout: number
): { snezhok: string; ugolyok: string } {
  return {
    snezhok: `Ой… мы точно продаём «${itemName}»? Он же такой классный!`,
    ugolyok: `Считаю выручку: +${payout.toLocaleString('ru-RU')} Е чистыми. Решать тебе.`,
  };
}

export function pickPurchaseModalLines(
  itemName: string,
  price: number,
  canAfford: boolean
): { snezhok: string; ugolyok: string } {
  if (!canAfford) {
    return {
      snezhok: 'Ой, монеток чуть-чуть не хватает… но мы быстро заработаем!',
      ugolyok: 'В казне маловато. Загляни в мини-игры или сыграй со мной в замке.',
    };
  }
  return {
    snezhok: `Берём «${itemName}»! Не терпится посмотреть в рюкзаке!`,
    ugolyok: `${price.toLocaleString('ru-RU')} Е за «${itemName}». Достойный выбор.`,
  };
}

export function pickInventorySelectLine(
  itemName: string,
  category: ShopItemCategory,
  dailyPassiveBonus: number,
  isOtherUser: boolean,
  ownerUsername?: string
): string {
  if (isOtherUser) {
    const owner = ownerUsername || 'участника';
    return `У ${owner} есть «${itemName}»! Может, предложим обмен?`;
  }
  if (dailyPassiveBonus > 0) {
    return `«${itemName}» приносит +${dailyPassiveBonus} Е в день — отличный трофей!`;
  }
  if (category === 'cosmetic') {
    return `«${itemName}» можно включить прямо здесь для мини-игр!`;
  }
  if (category === 'collectible') {
    return `«${itemName}» отлично подойдёт для Берлоги или стола крафта!`;
  }
  return `Осматриваю «${itemName}»! Береги свою коллекцию!`;
}

export function pickCraftReactionLines(
  state: 'idle' | 'material_added' | 'recipe_ready' | 'no_match' | 'ceremony_flying' | 'ceremony_reveal',
  itemName?: string
): { snezhok: string; ugolyok: string } {
  switch (state) {
    case 'material_added':
      return {
        snezhok: itemName
          ? `Тащу «${itemName}» на стол! Ещё один ингредиент на месте!`
          : 'Тащу ингредиент на верстак! Ух, тяжеловато!',
        ugolyok: 'Клади аккуратнее, не рассыпь. Посмотрим, что сложится.',
      };
    case 'recipe_ready':
      return {
        snezhok: itemName
          ? `Ура, рецепт сложился! Получится «${itemName}»!`
          : 'Рецепт готов! Скорее жми кнопку крафта!',
        ugolyok: itemName
          ? `Формула «${itemName}» готова. Жми — я зажгу искру.`
          : 'Всё на местах. Осталось высечь искру.',
      };
    case 'no_match':
      return {
        snezhok: 'Ой, кажется, эти предметы не сочетаются… попробуем другой рецепт?',
        ugolyok: 'Из этого выйдет только дым. Сверься со списком рецептов ниже.',
      };
    case 'ceremony_flying':
      return {
        snezhok: 'Тянем-потянем — всё сходится в центр!',
        ugolyok: 'Добавляю огня… сейчас будет блеск!',
      };
    case 'ceremony_reveal':
      return {
        snezhok: itemName
          ? `Вау!! «${itemName}» готов! Вот это красота!`
          : 'Вау!! Получилось просто волшебно!',
        ugolyok: itemName
          ? `Безупречная работа. «${itemName}» достойно твоей коллекции.`
          : 'Искра не подвела. Забирай результат.',
      };
    case 'idle':
    default:
      return {
        snezhok: 'Выбирай коллекционные предметы ниже — я поднесу их к столу!',
        ugolyok: 'Мой любимый угол лавки. Приноси ингредиенты — скуём шедевр.',
      };
  }
}

export function pickTradeNotaryLines(
  kind: 'idle_empty' | 'idle_incoming' | 'idle_outgoing' | 'created' | 'accepted' | 'rejected' | 'cancelled',
  meta?: { partner?: string; count?: number; isGift?: boolean }
): { snezhok: string; ugolyok: string } {
  const partner = meta?.partner || 'участником';
  switch (kind) {
    case 'created':
      return {
        snezhok: meta?.isGift
          ? `Какой щедрый подарок для ${partner}! Уже передаю!`
          : `Предложение улетело к ${partner}! Ждём ответа!`,
        ugolyok: meta?.isGift
          ? 'Безвозмездный дар зафиксирован в реестре.'
          : `Условия сделки с ${partner} заверены. Посмотрим, примет ли.`,
      };
    case 'accepted':
      return {
        snezhok: `Ура! Обмен с ${partner} состоялся — лови предметы!`,
        ugolyok: 'Сделка закрыта чисто и без комиссий. По рукам.',
      };
    case 'rejected':
      return {
        snezhok: 'Ну ничего, в другой раз точно договоримся!',
        ugolyok: 'Не сошлись в цене — бывает. Значит, торг продолжится.',
      };
    case 'cancelled':
      return {
        snezhok: 'Отозвали предложение — все вещи и монетки снова свободны!',
        ugolyok: 'Залог снят. Ресурсы вернулись в твоё распоряжение.',
      };
    case 'idle_incoming':
      return {
        snezhok: `У тебя ${meta?.count ?? 1} входящих предложений! Давай посмотрим!`,
        ugolyok: 'Проверь условия внимательно, прежде чем ставить печать.',
      };
    case 'idle_outgoing':
      return {
        snezhok: 'Твоё предложение уже в пути — я присматриваю за посылкой!',
        ugolyok: 'Сделка ждёт подписи второй стороны.',
      };
    case 'idle_empty':
    default:
      return {
        snezhok: 'Обменов пока нет — может, порадуешь кого-нибудь из клуба?',
        ugolyok: 'Нотариальная контора открыта. Приносите лоты — оценим честность.',
      };
  }
}

export const SHOP_HEADER_CLICK_UGOLYOK: Record<ShopMascotTab, readonly string[]> = {
  shop: [
    'Слежу за твоим балансом. На хорошую редкость скупиться не стоит.',
    'Если на витрине не хватает Е — ты знаешь, где их выиграть: в /earn или замке.',
    'Пассивный доход — лучшая инвестиция. Деньги должны работать на хозяина.',
  ],
  inventory: [
    'Приличный рюкзак. Не забывай забирать ежедневный пассивный бонус.',
    'Решишь что-то продать — я пересчитаю каждую монетку до единой.',
    'Косметику можно переключать в любой момент прямо над сеткой.',
  ],
  crafts: [
    'Огонь в горне уже тёплый. Складывай коллекционки в ячейки.',
    'Крафт превращает обычные дубликаты в настоящие реликвии.',
  ],
  trades: [
    'Я проверяю каждую сделку на честность. Ни одного лишнего Е не пропадёт.',
    'Хороший обмен выгоден обоим — но чуть выгоднее нам, конечно.',
  ],
  admin: [
    'О, служебная комната лавки. Обновляешь ассортимент?',
    'Поставь на полку что-нибудь золотое — я первая оценю.',
  ],
};

export const SHOP_SNEZHOK_CLICK_LINES: Record<ShopMascotTab, readonly string[]> = {
  shop: [
    'Ой, на этой витрине столько всего блестящего! Глаза разбегаются!',
    'Прыгаю по карточкам — ищу самые редкие предметы для тебя!',
    'Если купишь картину, мы сразу повесим её в Берлоге!',
  ],
  inventory: [
    'Обожаю перебирать твой рюкзак — столько памятных находок!',
    'Только не продавай всё подряд, ладно? Мне они нравятся!',
    'Нажми на предмет — и я помогу его рассмотреть поближе!',
  ],
  crafts: [
    'Готова тащить ингредиенты к столу! Показывай, что будем ковать!',
    'Люблю момент вспышки, когда предметы объединяются в новый!',
  ],
  trades: [
    'Я отвечаю за доставку посылок — ни одна коробка не помялась!',
    'Дарить подарки друзьям по клубу — самое приятное в обменах!',
  ],
  admin: [
    'Ух ты, мы за прилавком! Можно я расставлю ценники?',
  ],
};

export function pickShopClickLine(
  who: MascotCharacterId,
  tab: ShopMascotTab,
  previous?: string | null
): string {
  const pool =
    who === 'ugolyok' ? SHOP_HEADER_CLICK_UGOLYOK[tab] : SHOP_SNEZHOK_CLICK_LINES[tab];
  return pickRandomLine(pool, previous);
}
