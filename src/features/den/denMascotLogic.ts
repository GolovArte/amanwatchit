import {
  MASCOT_SIT_SEAT_DROP_RATIO,
  type MascotCharacterId,
} from '../mascot/mascotTypes';
import type { MascotPresenceMode } from '../mascot/useMascotEnabled';
import type { DenFrameStyle } from '../../types';

export type DenMascotReactionPayload =
  | { type: 'drag_start'; placementId: number }
  | { type: 'frame_change'; placementId: number; frameStyle: DenFrameStyle }
  | { type: 'custom_image_uploaded'; placementId: number | null; itemName?: string }
  | {
      type: 'painting_added';
      placementId: number | null;
      itemName?: string;
      hasCustomImage?: boolean;
    }
  | { type: 'painting_removed'; placementId: number }
  | { type: 'wall_expanded'; wallSegments: number };

export type DenMascotReactionEvent = DenMascotReactionPayload & { seq: number };

export type ProfileMascotPayload =
  | { type: 'theme_toggle'; enabled: boolean }
  | { type: 'presence_change'; mode: MascotPresenceMode }
  | { type: 'tab_switch'; tab: 'transactions' | 'bets' };

export type ProfileMascotEvent = ProfileMascotPayload & { seq: number };

export interface DenAnchorPoint {
  x: number;
  y: number;
  facingLeft: boolean;
}

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Computes responsive sprite pixel size inside the Den stage so chibi Snezhok & Ugolyok
 * match the room proportions across desktop, tablet, and mobile viewports.
 */
export function computeDenMascotSizePx(stageWidthPx: number): number {
  if (!Number.isFinite(stageWidthPx) || stageWidthPx <= 0) return 88;
  return Math.round(Math.max(58, Math.min(108, stageWidthPx * 0.095)));
}

/**
 * Computes Ugolyok's default cozy perch on the right side of the gothic fireplace mantelpiece,
 * directly above the warm flames and clear of the candles, armchair, hero, and portal button.
 */
export function computeDenUgolyokFireplaceAnchor(
  stageWidth: number,
  stageHeight: number,
  baseRoomHeightPct: number,
  spriteSizePx: number
): DenAnchorPoint {
  const baseRoomHeight = (stageHeight * baseRoomHeightPct) / 100;
  const baseRoomTop = stageHeight - baseRoomHeight;
  const seatY = baseRoomTop + baseRoomHeight * 0.535;
  return {
    x: Math.round(stageWidth * 0.588),
    y: Math.round(seatY + spriteSizePx * MASCOT_SIT_SEAT_DROP_RATIO),
    facingLeft: true,
  };
}

/**
 * Computes Snezhok's cozy fallback perch on the mantelpiece next to Ugolyok (right of the candles)
 * when the Den wall has no paintings or when she jumps off the only painting during drag-and-drop.
 */
export function computeDenSnezhokMantelAnchor(
  stageWidth: number,
  stageHeight: number,
  baseRoomHeightPct: number,
  spriteSizePx: number
): DenAnchorPoint {
  const baseRoomHeight = (stageHeight * baseRoomHeightPct) / 100;
  const baseRoomTop = stageHeight - baseRoomHeight;
  const seatY = baseRoomTop + baseRoomHeight * 0.535;
  return {
    x: Math.round(stageWidth * 0.478),
    y: Math.round(seatY + spriteSizePx * MASCOT_SIT_SEAT_DROP_RATIO),
    facingLeft: false,
  };
}

/**
 * Computes exact coordinates for Snezhok sitting flush on the top edge of a framed painting
 * on the Den wall (offset slightly from the center brass hook pin so she sits cleanly on a corner).
 */
export function computeDenPaintingPerchAnchor(
  paintingRect: RectLike,
  stageRect: RectLike,
  spriteSizePx: number,
  preferSide: 'left' | 'right' = 'right'
): DenAnchorPoint {
  const relLeft = paintingRect.left - stageRect.left;
  const relTop = paintingRect.top - stageRect.top;
  // Account for the small brass hook pin (~6px) above the frame border
  const frameTopY = relTop + 6;
  const edgeFactor = preferSide === 'left' ? 0.24 : 0.76;
  const rawX = relLeft + paintingRect.width * edgeFactor;
  const padX = Math.max(28, spriteSizePx * 0.42);
  const clampedX = Math.max(padX, Math.min(stageRect.width - padX, rawX));
  const minY = Math.round(spriteSizePx * 0.85);
  const maxY = Math.max(minY, stageRect.height - 12);
  const rawY = frameTopY + Math.round(spriteSizePx * MASCOT_SIT_SEAT_DROP_RATIO);
  const clampedY = Math.max(minY, Math.min(maxY, rawY));

  return {
    x: Math.round(clampedX),
    y: Math.round(clampedY),
    facingLeft: preferSide === 'left',
  };
}

/**
 * Picks the next painting ID for Snezhok to hop to, avoiding `excludeId` when escaping a dragged
 * or removed painting, and preferring a different painting from `currentId`.
 */
export function pickNextDenPaintingId(
  placementIds: readonly number[],
  currentId: number | null,
  excludeId: number | null = null,
  random01 = Math.random()
): number | null {
  const allowed = excludeId !== null
    ? placementIds.filter((id) => id !== excludeId)
    : [...placementIds];
  if (allowed.length === 0) return null;
  const others = currentId !== null ? allowed.filter((id) => id !== currentId) : allowed;
  const pool = others.length > 0 ? others : allowed;
  const clamped = Math.max(0, Math.min(0.9999, random01));
  return pool[Math.floor(clamped * pool.length)];
}

export function pickRandomLine(
  lines: readonly string[],
  previous?: string | null,
  random01 = Math.random()
): string {
  if (lines.length === 0) return '';
  const filtered = previous && lines.length > 1 ? lines.filter((l) => l !== previous) : lines;
  const pool = filtered.length > 0 ? filtered : lines;
  const idx = Math.floor(Math.max(0, Math.min(0.9999, random01)) * pool.length);
  return pool[idx];
}

// ---------------------------------------------------------------------------
// Den Scene Quips (Snezhok = energetic & sweet, Ugolyok = smoky & witty)
// ---------------------------------------------------------------------------

export const DEN_SNEZHOK_DRAG_PANIC_LINES = [
  'Ай-ай-ай! Картина поехала!!',
  'Ой-ой, держусь! Не урони меня!',
  'Осторожнее, я же тут сидела!',
  'Ух! Прыгаю, пока не улетела!',
] as const;

export const DEN_UGOLYOK_DRAG_TEASE_LINES = [
  'Аккуратнее, ещё собьёшь её в камин.',
  'Осторожнее, хозяин — она и так еле держится.',
  'Вот это полёт, Снежок. На твёрдую десятку.',
  'Если упадёт в угли — я её ловить не обещаю.',
] as const;

export const DEN_UGOLYOK_GOLD_FRAME_LINES = [
  'Вот теперь достойно.',
  'Золото к лицу этой стене. Одобряю.',
  'Наконец-то приличная рама — блеск как надо.',
  'Тёплый отблеск золота от камина… безупречно.',
] as const;

export const DEN_UGOLYOK_WOOD_FRAME_LINES = [
  'Дерево под камин — уютная классика.',
  'Сдержанно и тепло. Неплохой вкус.',
] as const;

export const DEN_UGOLYOK_NONE_FRAME_LINES = [
  'Без рамы? Смелый минимализм.',
  'Лаконично. Хотя золото смотрелось бы богаче.',
] as const;

export const DEN_SNEZHOK_CUSTOM_ART_LINES = [
  'Ого-о-о!! Вот это шедевр!',
  'Вау! Ты сам это повесил?! Дай рассмотреть поближе!',
  'Ничего себе картинка! Стена сразу ожила!',
] as const;

export const DEN_UGOLYOK_CUSTOM_ART_LINES = [
  'Хм… неожиданно. Признаю, вкус у тебя есть.',
  'Смелый выбор для главной стены. Мне нравится.',
  'Вот это уже личный почерк хозяина Берлоги.',
] as const;

export const DEN_SNEZHOK_PAINTING_ADDED_LINES = [
  'Ура, новая картина! Пойду займу место сверху!',
  'О, пополнение в коллекции! Красота какая!',
  'Как уютно стало! Можно я на ней посижу?',
] as const;

export const DEN_UGOLYOK_PAINTING_ADDED_LINES = [
  'Галерея растёт. Ещё немного — и затмим замок.',
  'Неплохое приобретение. Смотрится на месте.',
] as const;

export const DEN_SNEZHOK_WALL_EXPANDED_LINES = [
  'Ого, стена стала ещё выше! Сколько теперь места!',
  'Ух ты! Надо будет запрыгнуть на самый верх!',
] as const;

export const DEN_UGOLYOK_WALL_EXPANDED_LINES = [
  'Больше камня — больше места под шедевры.',
  'С размахом строишь, хозяин. Уважаю.',
] as const;

export const DEN_SNEZHOK_CLICK_OWN_LINES = [
  'Здесь так тепло от камина! Болтать ногами — одно удовольствие.',
  'Хи-хи, щекотно! Подвигаем картины или в Элдорию?',
  'Мне так нравится твоя Берлога — уютнее только в зале игр!',
  'Если нажмёшь на огонь, мы прямо в Элдорию нырнём!',
] as const;

export const DEN_UGOLYOK_CLICK_OWN_LINES = [
  'Обожаю этот камин. Тёплые угли успокаивают лучше любых зелий.',
  'Не мешай греть ладони, хозяин… хотя ладно, одну искру высеку.',
  'Стена хороша, но золотых рам много не бывает.',
  'Захочешь настоящих ставок — в камине всегда открыт путь в замок.',
] as const;

export const DEN_AMBIENT_BANTER_PAIRS: readonly {
  snezhok: string;
  ugolyok: string;
}[] = [
  {
    ugolyok: 'Снежок, слезь с рамы — пыль стряхнёшь прямо мне в искры.',
    snezhok: 'Я аккуратно! Отсюда всё-всё видно!',
  },
  {
    snezhok: 'Уголёк, смотри, как огонь красиво переливается на стене!',
    ugolyok: 'Наконец-то ты оценила правильное освещение.',
  },
  {
    ugolyok: 'Интересно, какую картину хозяин повесит следующей…',
    snezhok: 'Лишь бы пошире — чтобы мне удобнее прыгать было!',
  },
  {
    snezhok: 'Тебе там не жарко прямо над камином?',
    ugolyok: 'Мне? В самый раз. Это ты у нас снежинка.',
  },
];

export function pickGuestInspectionLines(
  ownerName: string,
  visitedCount: number,
  ownCount: number | null,
  visitedGoldCount: number,
  visitedCustomCount: number
): { snezhok: string; ugolyok: string } {
  const safeOwner = ownerName || 'участника';

  if (visitedCount === 0) {
    return {
      snezhok: `Ой, у ${safeOwner} стена ещё пустая… зато камин какой уютный!`,
      ugolyok: 'Чистый холст. Посмотрим, чем хозяин заполнит зал.',
    };
  }

  if (visitedCustomCount > 0 && visitedCount >= 2) {
    return {
      snezhok: `Ого, у ${safeOwner} тут свои картины висят! Дай-ка рассмотреть!`,
      ugolyok:
        visitedGoldCount >= 2
          ? `Инспекция одобряет: личные работы и золото — ${safeOwner} знает толк.`
          : `Любопытный вкус у ${safeOwner}. Неожиданный экспонат.`,
    };
  }

  if (ownCount !== null && visitedCount > ownCount) {
    return {
      snezhok: `Ух ты, у ${safeOwner} уже ${visitedCount} картин — больше, чем у нас!`,
      ugolyok: `Солидная галерея. Не отставай, хозяин — пора расширить свою.`,
    };
  }

  if (ownCount !== null && visitedCount < ownCount) {
    return {
      snezhok: `У нас дома картин больше, но у ${safeOwner} тоже очень мило!`,
      ugolyok: `Скромнее нашей коллекции, зато без лишней суеты.`,
    };
  }

  if (ownCount !== null && visitedCount === ownCount) {
    return {
      snezhok: `Ровно столько же картин, как в нашей Берлоге — ${visitedCount}!`,
      ugolyok: `Идём ноздря в ноздрю с ${safeOwner}. Пора вырываться вперёд.`,
    };
  }

  return {
    snezhok: `Мы в гостях у ${safeOwner}! Пойду осмотрю каждую раму!`,
    ugolyok: `Инспекция Берлоги ${safeOwner} началась. Посмотрим на вкус хозяина.`,
  };
}

// ---------------------------------------------------------------------------
// Profile Perch Quips
// ---------------------------------------------------------------------------

export function pickProfileThemeReaction(enabled: boolean): {
  snezhok: string;
  ugolyok: string;
} {
  if (enabled) {
    return {
      snezhok: 'Ура-а! Снова снежинки и гирлянды — настоящий праздник!',
      ugolyok: 'Зимний блеск и огни… ладно, признаю — выглядит эффектно.',
    };
  }
  return {
    snezhok: 'Эх, прячем снежинки до следующей зимы… но я всё равно рядом!',
    ugolyok: 'Строгая классика без мишуры. Вот это мне по душе.',
  };
}

export function pickProfilePresenceReaction(
  mode: MascotPresenceMode
): { who: MascotCharacterId; text: string } | null {
  switch (mode) {
    case 'both':
      return {
        who: 'snezhok',
        text: 'Ура, мы снова вдвоём! Так гораздо веселее!',
      };
    case 'snezhok':
      return {
        who: 'snezhok',
        text: 'Осталась только я! Буду болеть за тебя за двоих!',
      };
    case 'ugolyok':
      return {
        who: 'ugolyok',
        text: 'Наконец-то тишина и порядок. Остаёмся вдвоём, хозяин.',
      };
    case 'hidden':
      return null;
  }
}

export function pickProfileClickLine(
  who: MascotCharacterId,
  ctx: {
    coinsBalance: number;
    betsCount: number;
    hasNyBadge: boolean;
    isPremium: boolean;
    newYearEnabled: boolean;
  },
  previous?: string | null
): string {
  const pool: string[] = [];

  if (who === 'snezhok') {
    if (ctx.hasNyBadge) {
      pool.push('Спасибо, что спас меня из сундука! Этот значок — моя гордость!');
    }
    if (ctx.coinsBalance >= 1000) {
      pool.push(`Ого, ${ctx.coinsBalance.toLocaleString('ru-RU')} е-баллов! Настоящая сокровищница!`);
    } else if (ctx.coinsBalance < 50) {
      pool.push('Монеток осталось совсем чуть-чуть — пора в мини-игры или в замок!');
    }
    if (ctx.betsCount > 0) {
      pool.push(`У тебя уже ${ctx.betsCount} ставок в истории — я болею за каждый тайтл!`);
    }
    if (ctx.newYearEnabled) {
      pool.push('Снежинки в профиле так красиво падают, правда?');
    }
    pool.push('Я сижу прямо на краю твоего профиля и присматриваю за балансом!');
  } else {
    if (ctx.isPremium) {
      pool.push('Премиум-статус к лицу хозяину. Золото любит золото.');
    }
    if (ctx.coinsBalance >= 1000) {
      pool.push(`${ctx.coinsBalance.toLocaleString('ru-RU')} е-баллов на счёту… солидный банк.`);
    } else if (ctx.coinsBalance < 50) {
      pool.push('Казна похудела. Загляни ко мне за стол — проверим удачу.');
    }
    if (ctx.hasNyBadge) {
      pool.push('Значок спасения Снежка блестит. Хоть кто-то её вытащил.');
    }
    pool.push('Сдержанный профиль, чёткие цифры. Люблю порядок в делах.');
    pool.push('Переключишь тему оформления — оценю новый стиль без прикрас.');
  }

  return pickRandomLine(pool, previous);
}
