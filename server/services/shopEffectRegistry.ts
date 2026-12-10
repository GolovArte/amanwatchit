import type { AppDatabase } from '../db/database.ts';
import type { ShopItemDefinition, ShopItemEffectType } from '../../src/types/shop.ts';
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
export const SHOP_EFFECT_HANDLERS: Record<ShopItemEffectType, ShopEffectHandler> = {
  none: () => {
    throw new AppError(400, 'У этого предмета пока нет активного эффекта.');
  },
};

export function getShopEffectHandler(effectType: string): ShopEffectHandler {
  if (Object.prototype.hasOwnProperty.call(SHOP_EFFECT_HANDLERS, effectType)) {
    return SHOP_EFFECT_HANDLERS[effectType as ShopItemEffectType];
  }
  throw new AppError(400, 'Эффект этого предмета пока не поддерживается.');
}
