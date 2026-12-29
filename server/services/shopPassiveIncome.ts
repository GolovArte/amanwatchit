import {
  formatPercentValue,
  getEffectPercent,
  getEffectTargetItemId,
  type PassiveBonusBreakdownItemDTO,
  type ShopItemCategory,
  type ShopItemEffectType,
} from '../../src/types/shop.ts';

export interface OwnedPassiveItemInput {
  item_id: string;
  item_name: string;
  category: ShopItemCategory;
  quantity: number;
  daily_passive_bonus: number;
  effect_type: ShopItemEffectType;
  effect_payload: Record<string, unknown>;
}

export interface CalculatedPassiveBonusResult {
  total_daily_bonus: number;
  total_inventory_items: number;
  total_pepega_items: number;
  global_percent_bonus: number;
  subtotal_before_multiplier: number;
  breakdown: PassiveBonusBreakdownItemDTO[];
}

const MAX_DAILY_PASSIVE_BONUS = 10_000_000;

function clampBonus(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(MAX_DAILY_PASSIVE_BONUS, Math.round(value));
}

function applyDoublerFactor(amount: number, doublerCount: number): number {
  if (amount <= 0 || doublerCount <= 0) return clampBonus(amount);
  const safePower = Math.min(doublerCount, 24);
  return clampBonus(amount * Math.pow(2, safePower));
}

function distributeIntegerTotal(
  total: number,
  weights: Array<{ id: string; weight: number }>
): Map<string, number> {
  const result = new Map<string, number>();
  if (total <= 0 || weights.length === 0) return result;
  const sumWeights = weights.reduce((acc, w) => acc + Math.max(0, w.weight), 0);
  if (sumWeights <= 0) return result;

  let remaining = total;
  weights.forEach((entry, index) => {
    if (index === weights.length - 1) {
      result.set(entry.id, Math.max(0, remaining));
      return;
    }
    const share = Math.floor((total * Math.max(0, entry.weight)) / sumWeights);
    result.set(entry.id, share);
    remaining -= share;
  });
  return result;
}

/**
 * Pure calculator for inventory daily passive e-coin income.
 * Special pepega mechanics apply strictly to items in the `'pepega'` category:
 * 1. Base fixed daily passive bonus (`daily_passive_bonus * quantity`) applies to all items
 * 2. `passive_add_per_total_item` (pepega only): +1 e-coin/day per owned `'pepega'` item (including itself)
 * 3. `passive_double_item_income` (pepega -> pepega only): multiplies a target `'pepega'` item's income by 2
 * 4. `passive_copy_item_income` (pepega -> pepega only): grants the aggregate income of a target `'pepega'` item
 * 5. `passive_percent_total_income` (pepega only): adds a configurable percentage of total `'pepega'` income
 * Non-pepega items keep their own fixed `daily_passive_bonus * quantity` untouched by pepega mechanics.
 */
export function calculateInventoryPassiveBonus(
  entries: readonly OwnedPassiveItemInput[],
  itemNameById: ReadonlyMap<string, string> = new Map()
): CalculatedPassiveBonusResult {
  const owned = entries.filter((entry) => entry.quantity > 0);
  if (owned.length === 0) {
    return {
      total_daily_bonus: 0,
      total_inventory_items: 0,
      total_pepega_items: 0,
      global_percent_bonus: 0,
      subtotal_before_multiplier: 0,
      breakdown: [],
    };
  }

  const totalInventoryItems = owned.reduce((sum, entry) => sum + entry.quantity, 0);
  const pepegaEntries = owned.filter((entry) => entry.category === 'pepega');
  const totalPepegaItems = pepegaEntries.reduce((sum, entry) => sum + entry.quantity, 0);

  const entryById = new Map<string, OwnedPassiveItemInput>();
  const pepegaById = new Map<string, OwnedPassiveItemInput>();
  for (const entry of owned) {
    entryById.set(entry.item_id, entry);
    if (entry.category === 'pepega') {
      pepegaById.set(entry.item_id, entry);
    }
  }

  const resolveName = (itemId: string): string =>
    entryById.get(itemId)?.item_name ?? itemNameById.get(itemId) ?? itemId;

  // Map each target pepega item ID -> list of owned pepega doublers targeting it
  const doublersByTarget = new Map<string, OwnedPassiveItemInput[]>();
  const doublerCountByTarget = new Map<string, number>();
  for (const entry of pepegaEntries) {
    if (entry.effect_type !== 'passive_double_item_income') continue;
    const targetId = getEffectTargetItemId(entry.effect_payload);
    if (!targetId || targetId === entry.item_id) continue;
    // Only applies when target is also a pepega item
    if (!pepegaById.has(targetId)) continue;
    const list = doublersByTarget.get(targetId) ?? [];
    list.push(entry);
    doublersByTarget.set(targetId, list);
    doublerCountByTarget.set(targetId, (doublerCountByTarget.get(targetId) ?? 0) + entry.quantity);
  }

  // Stage 1: Direct income before targeted doublers and copiers
  const directById = new Map<string, number>();
  for (const entry of owned) {
    const base = clampBonus(entry.daily_passive_bonus * entry.quantity);
    if (entry.category === 'pepega' && entry.effect_type === 'passive_add_per_total_item') {
      const perPepegaBonus = clampBonus(entry.quantity * totalPepegaItems);
      directById.set(entry.item_id, clampBonus(base + perPepegaBonus));
    } else {
      directById.set(entry.item_id, base);
    }
  }

  // Stage 2 & 3: Memoized cycle-safe evaluation of pepega copiers + targeted pepega doublers
  const preDoubleById = new Map<string, number>();
  const effectiveById = new Map<string, number>();
  const cleanMemoById = new Map<string, { preDouble: number; effective: number }>();

  const computeEffectivePepega = (
    itemId: string,
    visiting: Set<string>
  ): { preDouble: number; effective: number; hitCycle: boolean } => {
    const cached = cleanMemoById.get(itemId);
    if (cached !== undefined) {
      return { preDouble: cached.preDouble, effective: cached.effective, hitCycle: false };
    }

    const entry = pepegaById.get(itemId);
    if (!entry) return { preDouble: 0, effective: 0, hitCycle: false };

    if (visiting.has(itemId)) {
      return { preDouble: 0, effective: 0, hitCycle: true };
    }

    visiting.add(itemId);
    let preDouble = directById.get(itemId) ?? 0;
    let hitCycle = false;

    if (entry.effect_type === 'passive_copy_item_income') {
      const targetId = getEffectTargetItemId(entry.effect_payload);
      if (targetId && targetId !== itemId && pepegaById.has(targetId)) {
        const targetResult = computeEffectivePepega(targetId, visiting);
        if (targetResult.hitCycle) {
          hitCycle = true;
        }
        preDouble = clampBonus(preDouble + targetResult.effective * entry.quantity);
      }
    }

    visiting.delete(itemId);

    const doublerCount = doublerCountByTarget.get(itemId) ?? 0;
    const effective = applyDoublerFactor(preDouble, doublerCount);
    if (!hitCycle) {
      cleanMemoById.set(itemId, { preDouble, effective });
    }
    return { preDouble, effective, hitCycle };
  };

  for (const entry of owned) {
    if (entry.category === 'pepega') {
      const result = computeEffectivePepega(entry.item_id, new Set<string>());
      preDoubleById.set(entry.item_id, result.preDouble);
      effectiveById.set(entry.item_id, result.effective);
    } else {
      const fixed = directById.get(entry.item_id) ?? 0;
      preDoubleById.set(entry.item_id, fixed);
      effectiveById.set(entry.item_id, fixed);
    }
  }

  // Attribute doubler bonus cleanly to the doubler pepega(s)
  const doublerBonusByItemId = new Map<string, number>();
  for (const [targetId, doublers] of doublersByTarget.entries()) {
    const preDouble = preDoubleById.get(targetId) ?? 0;
    const effective = effectiveById.get(targetId) ?? 0;
    const extra = Math.max(0, effective - preDouble);
    if (extra <= 0) continue;
    const shares = distributeIntegerTotal(
      extra,
      doublers.map((d) => ({ id: d.item_id, weight: d.quantity }))
    );
    for (const [doublerItemId, share] of shares.entries()) {
      doublerBonusByItemId.set(
        doublerItemId,
        clampBonus((doublerBonusByItemId.get(doublerItemId) ?? 0) + share)
      );
    }
  }

  let pepegaSubtotalBeforeBonus = 0;
  let nonPepegaTotal = 0;
  for (const entry of owned) {
    const effective = effectiveById.get(entry.item_id) ?? 0;
    if (entry.category === 'pepega') {
      pepegaSubtotalBeforeBonus = clampBonus(pepegaSubtotalBeforeBonus + effective);
    } else {
      nonPepegaTotal = clampBonus(nonPepegaTotal + effective);
    }
  }

  // Stage 4: Percentage boost over total pepega passive income (additive across units/items)
  const percentEntries = pepegaEntries.filter(
    (entry) => entry.effect_type === 'passive_percent_total_income'
  );
  let rawTotalPercent = 0;
  const percentWeights: Array<{ id: string; weight: number }> = [];
  for (const entry of percentEntries) {
    const unitPercent = getEffectPercent(entry.effect_payload) ?? 0;
    const entryPercent = unitPercent * entry.quantity;
    if (entryPercent > 0) {
      rawTotalPercent += entryPercent;
      percentWeights.push({ id: entry.item_id, weight: entryPercent });
    }
  }
  const globalPercentBonus = Math.round(rawTotalPercent * 100) / 100;

  const globalExtra =
    pepegaSubtotalBeforeBonus > 0 && globalPercentBonus > 0
      ? clampBonus((pepegaSubtotalBeforeBonus * globalPercentBonus) / 100)
      : 0;

  const pepegaTotalAfterBonus = clampBonus(pepegaSubtotalBeforeBonus + globalExtra);
  const globalBonusByItemId = distributeIntegerTotal(globalExtra, percentWeights);

  const subtotalBeforeMultiplier = clampBonus(pepegaSubtotalBeforeBonus + nonPepegaTotal);
  const totalDailyBonus = clampBonus(pepegaTotalAfterBonus + nonPepegaTotal);

  // Build transparent breakdown for UI display
  const breakdown: PassiveBonusBreakdownItemDTO[] = [];
  for (const entry of owned) {
    const isPepega = entry.category === 'pepega';
    const effectiveEffect: ShopItemEffectType = isPepega ? entry.effect_type : 'none';
    const preDouble = preDoubleById.get(entry.item_id) ?? 0;
    const doublerExtra = doublerBonusByItemId.get(entry.item_id) ?? 0;
    const globalShare = globalBonusByItemId.get(entry.item_id) ?? 0;
    const subtotal = clampBonus(preDouble + doublerExtra + globalShare);

    let effectSummary: string | null = null;
    if (effectiveEffect === 'passive_add_per_total_item') {
      effectSummary = `+${totalPepegaItems} Е/шт. за ${totalPepegaItems} пепег`;
    } else if (effectiveEffect === 'passive_copy_item_income') {
      const targetId = getEffectTargetItemId(entry.effect_payload);
      const targetName = targetId ? resolveName(targetId) : 'выбранной пепеги';
      effectSummary = `копия «${targetName}»`;
    } else if (effectiveEffect === 'passive_double_item_income') {
      const targetId = getEffectTargetItemId(entry.effect_payload);
      const targetName = targetId ? resolveName(targetId) : 'выбранной пепеги';
      const factor = Math.pow(2, Math.min(entry.quantity, 24));
      effectSummary = `×${factor} для «${targetName}»`;
    } else if (effectiveEffect === 'passive_percent_total_income') {
      const unitPercent = getEffectPercent(entry.effect_payload) ?? 0;
      const totalEntryPercent = Math.round(unitPercent * entry.quantity * 100) / 100;
      effectSummary =
        entry.quantity > 1
          ? `+${formatPercentValue(totalEntryPercent)}% к доходу пепег (+${formatPercentValue(unitPercent)}%/шт.)`
          : `+${formatPercentValue(totalEntryPercent)}% к доходу пепег`;
    }

    if (subtotal > 0 || effectiveEffect !== 'none') {
      breakdown.push({
        item_id: entry.item_id,
        item_name: entry.item_name,
        quantity: entry.quantity,
        bonus_per_unit: entry.quantity > 0 ? Math.round(subtotal / entry.quantity) : 0,
        subtotal,
        effect_type: effectiveEffect,
        effect_summary: effectSummary,
      });
    }
  }

  return {
    total_daily_bonus: totalDailyBonus,
    total_inventory_items: totalInventoryItems,
    total_pepega_items: totalPepegaItems,
    global_percent_bonus: globalPercentBonus,
    subtotal_before_multiplier: subtotalBeforeMultiplier,
    breakdown,
  };
}
