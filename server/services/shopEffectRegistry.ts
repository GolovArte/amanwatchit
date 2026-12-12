import type { AppDatabase } from '../db/database.ts';
import {
  getEffectSubwayColor,
  getSubwayDinoColorLabel,
  type ShopItemDefinition,
  type ShopItemEffectType,
} from '../../src/types/shop.ts';
import { AppError } from '../core/errors.ts';

export interface ShopEffectContext {
  db: AppDatabase;
  userId: number;
  item: ShopItemDefinition;
  payload: Record<string, unknown>;
}

export interface ShopEffectExecutionResult {
  /** Whether using the item consumes 1 unit from the user's inventory. */
  consumeUnit: boolean;
  /** Human-readable Russian confirmation message returned to the client. */
  message: string;
  /** Optional structured data returned to the client (e.g. granted bonus). */
  effectResult?: Record<string, unknown>;
  /** Optional updated user coin balance if the effect modified coins. */
  coinsBalance?: number;
}

export type ShopEffectHandler = (ctx: ShopEffectContext) => ShopEffectExecutionResult;

/**
 * Extensible registry of item effect handlers keyed by `ShopItemEffectType`.
 *
 * Adding a new usable item effect requires only:
 * 1. Adding its key to `ShopItemEffectType` in `src/types/shop.ts`.
 * 2. Adding the handler function below.
 */
const PASSIVE_ONLY_HANDLER: ShopEffectHandler = () => {
  throw new AppError(400, 'Эта механика работает автоматически в инвентаре и не требует активации.');
};

export const SHOP_EFFECT_HANDLERS: Record<ShopItemEffectType, ShopEffectHandler> = {
  none: () => {
    throw new AppError(400, 'У этого предмета пока нет активного эффекта.');
  },
  passive_percent_total_income: PASSIVE_ONLY_HANDLER,
  passive_add_per_total_item: PASSIVE_ONLY_HANDLER,
  passive_copy_item_income: PASSIVE_ONLY_HANDLER,
  passive_double_item_income: PASSIVE_ONLY_HANDLER,
  cosmetic_dino_nyan_cat: ({ db, userId }) => {
    const current = db
      .prepare('SELECT dino_skin FROM user_minigame_cosmetics WHERE user_id = ?')
      .get(userId) as { dino_skin: string } | undefined;

    if (current?.dino_skin === 'nyan_cat') {
      db.prepare(
        `UPDATE user_minigame_cosmetics
         SET dino_skin = 'default', updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(userId);

      return {
        consumeUnit: false,
        message: 'Скин «Нянкэт» отключён. В игре «Динозаврик» возвращён стандартный динозаврик.',
        effectResult: { dino_skin: 'default', active: false },
      };
    }

    db.prepare(
      `INSERT INTO user_minigame_cosmetics (user_id, dino_skin, updated_at)
       VALUES (?, 'nyan_cat', datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         dino_skin = 'nyan_cat',
         updated_at = datetime('now')`
    ).run(userId);

    return {
      consumeUnit: false,
      message: 'Скин «Нянкэт» включён для игры «Динозаврик»!',
      effectResult: { dino_skin: 'nyan_cat', active: true },
    };
  },
  cosmetic_subway_dino_color: ({ db, userId, item }) => {
    const colorKey = getEffectSubwayColor(item.effect_payload);
    if (!colorKey) {
      throw new AppError(400, 'Для этого оформления не настроен цвет динозаврика.');
    }

    const colorLabel = getSubwayDinoColorLabel(colorKey) ?? colorKey;
    const current = db
      .prepare('SELECT subway_dino_color FROM user_minigame_cosmetics WHERE user_id = ?')
      .get(userId) as { subway_dino_color: string } | undefined;

    if (current?.subway_dino_color === colorKey) {
      db.prepare(
        `UPDATE user_minigame_cosmetics
         SET subway_dino_color = 'default', updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(userId);

      return {
        consumeUnit: false,
        message: `Расцветка «${colorLabel}» отключена. В «Сабвей Дино» возвращён стандартный цвет.`,
        effectResult: { subway_dino_color: 'default', active: false },
      };
    }

    db.prepare(
      `INSERT INTO user_minigame_cosmetics (user_id, subway_dino_color, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         subway_dino_color = excluded.subway_dino_color,
         updated_at = datetime('now')`
    ).run(userId, colorKey);

    return {
      consumeUnit: false,
      message: `Расцветка «${colorLabel}» включена для игры «Сабвей Дино»!`,
      effectResult: { subway_dino_color: colorKey, active: true },
    };
  },
};

export function getShopEffectHandler(effectType: string): ShopEffectHandler {
  if (Object.prototype.hasOwnProperty.call(SHOP_EFFECT_HANDLERS, effectType)) {
    return SHOP_EFFECT_HANDLERS[effectType as ShopItemEffectType];
  }
  throw new AppError(400, 'Эффект этого предмета пока не поддерживается.');
}
