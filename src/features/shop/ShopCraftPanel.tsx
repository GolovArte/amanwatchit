import { useEffect, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Backpack,
  Check,
  Coins,
  Hammer,
  Package,
  Plus,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../api/client';
import { useToast } from '../../components/Layout';
import { useBackdropClose } from '../../hooks/useBackdropClose';
import {
  formatShopItemPassiveMechanic,
  SHOP_ITEM_CATEGORY_LABELS,
  type ShopCraftExecuteResponseDTO,
  type ShopCraftRecipeDTO,
  type ShopItemDefinition,
  type UserInventoryItemDTO,
} from '../../types';
import { ShopItemThumb } from './ShopActionModals';
import {
  ShopCraftBenchMascots,
  ShopCraftCeremonyMascots,
} from './ShopCraftMascotStage';

const MIN_BENCH_SLOTS = 2;
const MAX_BENCH_SLOTS = 6;

type CeremonyPhase = 'flying' | 'burst' | 'reveal';

interface ActiveCeremonyState {
  materials: ShopItemDefinition[];
  result: ShopCraftExecuteResponseDTO;
}

function buildMultisetCounts(ids: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const id of ids) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

function recipeContainsPlaced(
  recipe: ShopCraftRecipeDTO,
  placedCounts: Map<string, number>
): boolean {
  if (placedCounts.size === 0) return true;
  const recipeMap = new Map<string, number>();
  for (const ing of recipe.ingredients) {
    recipeMap.set(ing.item_id, ing.quantity);
  }
  for (const [itemId, qty] of placedCounts.entries()) {
    if ((recipeMap.get(itemId) ?? 0) < qty) {
      return false;
    }
  }
  return true;
}

function expandRecipeMaterials(recipe: ShopCraftRecipeDTO): ShopItemDefinition[] {
  const list: ShopItemDefinition[] = [];
  for (const ing of recipe.ingredients) {
    for (let i = 0; i < ing.quantity; i++) {
      list.push(ing.item);
    }
  }
  return list;
}

function CraftCeremonyModal({
  ceremony,
  onClose,
  onGoToInventory,
}: {
  ceremony: ActiveCeremonyState;
  onClose: () => void;
  onGoToInventory: () => void;
}) {
  const [phase, setPhase] = useState<CeremonyPhase>('flying');

  useEffect(() => {
    const tBurst = window.setTimeout(() => setPhase('burst'), 920);
    const tReveal = window.setTimeout(() => setPhase('reveal'), 1440);
    return () => {
      window.clearTimeout(tBurst);
      window.clearTimeout(tReveal);
    };
  }, [ceremony]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase === 'reveal') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, phase]);

  const backdropClose = useBackdropClose(onClose, phase !== 'reveal');
  const { materials, result } = ceremony;
  const craftedItem = result.crafted_item;
  const categoryLabel = SHOP_ITEM_CATEGORY_LABELS[craftedItem.category] ?? 'Предмет';
  const mechanicSummary = formatShopItemPassiveMechanic(craftedItem);

  const emberAngles = useMemo(
    () => Array.from({ length: 16 }, (_, idx) => (idx * 360) / 16),
    []
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="craft-ceremony-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#060609]/90 backdrop-blur-md overflow-hidden"
      {...backdropClose}
    >
      {/* Ambient radial gold backdrop */}
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0.25, scale: 0.7 }}
        animate={
          phase === 'flying'
            ? { opacity: [0.3, 0.75], scale: [0.75, 1.15] }
            : phase === 'burst'
              ? { opacity: [0.95, 1, 0.7], scale: [1.1, 1.85, 1.35] }
              : { opacity: 0.45, scale: 1.15 }
        }
        transition={{ duration: phase === 'burst' ? 0.52 : 0.9, ease: 'easeOut' }}
        className="pointer-events-none absolute w-[540px] h-[540px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(255,226,148,0.48) 0%, rgba(212,168,83,0.22) 38%, rgba(212,168,83,0) 72%)',
        }}
      />

      <AnimatePresence mode="wait">
        {phase !== 'reveal' ? (
          <motion.div
            key="fusion-stage"
            exit={{ opacity: 0, scale: 1.15 }}
            transition={{ duration: 0.25 }}
            className="relative flex flex-col items-center justify-center w-full max-w-2xl h-[360px] select-none"
          >
            {/* Central convergence aura */}
            <motion.div
              aria-hidden="true"
              animate={
                phase === 'flying'
                  ? {
                      scale: [0.5, 1.25, 1.65],
                      opacity: [0.35, 0.85, 1],
                    }
                  : {
                      scale: [1.65, 3.6, 0.9],
                      opacity: [1, 0.95, 0],
                    }
              }
              transition={{
                duration: phase === 'flying' ? 0.92 : 0.52,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="absolute w-32 h-32 rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(255,250,230,0.98) 0%, rgba(244,200,104,0.85) 38%, rgba(212,168,83,0) 72%)',
                boxShadow: '0 0 80px rgba(244,200,104,0.85)',
              }}
            />

            {/* Rotating energy rings */}
            <motion.div
              aria-hidden="true"
              animate={{ rotate: 360, scale: phase === 'burst' ? 2.4 : [0.7, 1.15] }}
              transition={{
                rotate: { duration: 2.4, repeat: Infinity, ease: 'linear' },
                scale: { duration: 0.85, ease: 'easeOut' },
              }}
              className="absolute w-40 h-40 rounded-full border border-[#F6DF9C]/45 border-dashed"
            />

            {/* Flying material images launching out of slots and converging into center */}
            {materials.map((mat, idx) => {
              const count = materials.length;
              const spread = Math.min(440, Math.max(220, (count - 1) * 125));
              const startX =
                count === 1 ? 0 : -spread / 2 + (spread * idx) / Math.max(1, count - 1);
              const arcY = idx % 2 === 0 ? -48 : 34;

              return (
                <motion.div
                  key={`fly-mat-${mat.id}-${idx}`}
                  initial={{
                    x: startX,
                    y: 44,
                    scale: 1,
                    opacity: 1,
                    rotate: 0,
                  }}
                  animate={
                    phase === 'flying'
                      ? {
                          x: [startX, startX * 0.55, 0],
                          y: [44, arcY, 0],
                          scale: [1, 1.12, 0.25],
                          opacity: [1, 1, 0],
                          rotate: [0, startX < 0 ? -16 : 16, startX < 0 ? 28 : -28],
                        }
                      : { x: 0, y: 0, scale: 0, opacity: 0 }
                  }
                  transition={{
                    duration: 0.88,
                    delay: idx * 0.04,
                    ease: [0.32, 0.05, 0.2, 1],
                  }}
                  className="absolute w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden border-2 border-[#D4A853] bg-[#141419] shadow-[0_0_32px_rgba(212,168,83,0.55)]"
                >
                  <ShopItemThumb item={mat} />
                </motion.div>
              );
            })}

            {/* Shockwave rings & radiant ember sparks on burst */}
            {phase === 'burst' && (
              <>
                <motion.div
                  aria-hidden="true"
                  initial={{ scale: 0.3, opacity: 0.95 }}
                  animate={{ scale: 3.8, opacity: 0 }}
                  transition={{ duration: 0.52, ease: 'easeOut' }}
                  className="absolute w-32 h-32 rounded-full border-2 border-[#FFF3C4]"
                />
                <motion.div
                  aria-hidden="true"
                  initial={{ scale: 0.2, opacity: 0.8 }}
                  animate={{ scale: 4.8, opacity: 0 }}
                  transition={{ duration: 0.55, delay: 0.07, ease: 'easeOut' }}
                  className="absolute w-28 h-28 rounded-full border border-[#D4A853]"
                />
                {emberAngles.map((deg, idx) => {
                  const rad = (deg * Math.PI) / 180;
                  const dist = idx % 2 === 0 ? 150 : 105;
                  return (
                    <motion.span
                      key={`ember-${deg}`}
                      aria-hidden="true"
                      initial={{ x: 0, y: 0, scale: 1.1, opacity: 1 }}
                      animate={{
                        x: Math.cos(rad) * dist,
                        y: Math.sin(rad) * dist,
                        scale: 0,
                        opacity: 0,
                      }}
                      transition={{ duration: 0.5, ease: 'easeOut' }}
                      className="absolute w-2.5 h-2.5 rounded-full bg-[#FFE69A] shadow-[0_0_12px_#F6C85F]"
                    />
                  );
                })}
              </>
            )}

            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="absolute bottom-6 font-display text-lg tracking-wide text-[#F6DF9C]"
            >
              {phase === 'flying' ? 'Объединяем предметы...' : 'Создаётся новый предмет!'}
            </motion.p>

            {/* Snezhok hauling & Ugolyok igniting the forge during fusion */}
            <div className="absolute -bottom-6 inset-x-0 flex justify-center">
              <ShopCraftCeremonyMascots phase={phase} craftedItemName={craftedItem.name} />
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="reveal-card"
            initial={{ opacity: 0, scale: 0.78, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22 }}
            className="relative w-full max-w-md"
          >
            <ShopCraftCeremonyMascots phase="reveal" craftedItemName={craftedItem.name} />
            <div className="relative w-full rounded-2xl border border-[#D4A853]/55 bg-[#141419]/92 backdrop-blur-xl shadow-[0_0_60px_rgba(212,168,83,0.28)] overflow-hidden">
            {/* Header ribbon */}
            <div className="px-5 py-3.5 border-b border-[#D4A853]/25 bg-gradient-to-r from-[#D4A853]/18 via-[#D4A853]/10 to-transparent flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#F6DF9C] shrink-0" />
                <span className="text-xs font-semibold uppercase tracking-widest text-[#F6DF9C]">
                  Предмет создан!
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть карточку созданного предмета"
                className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Crafted Item Artwork with radiant aura */}
            <div className="relative px-6 pt-6 pb-4 flex flex-col items-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-2 w-56 h-56 rounded-full opacity-55 blur-2xl"
                style={{
                  background:
                    'radial-gradient(circle, rgba(212,168,83,0.55) 0%, rgba(212,168,83,0) 70%)',
                }}
              />
              <motion.div
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.08, duration: 0.35, ease: 'easeOut' }}
                className="relative w-44 h-44 sm:w-48 sm:h-48 rounded-2xl overflow-hidden border-2 border-[#D4A853]/70 bg-[#0E0E13] shadow-[0_12px_36px_rgba(0,0,0,0.65)]"
              >
                <ShopItemThumb item={craftedItem} />
                {result.crafted_quantity > 1 && (
                  <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-[#0B0B0E]/90 border border-[#D4A853]/50 font-mono text-xs font-bold tabular-nums text-[#F6DF9C]">
                    +{result.crafted_quantity}
                  </span>
                )}
              </motion.div>

              <p className="mt-4 text-[11px] uppercase tracking-widest text-[#9A968E]">
                {categoryLabel}
              </p>
              <h2
                id="craft-ceremony-title"
                className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE] text-center leading-tight"
              >
                {craftedItem.name}
              </h2>
            </div>

            {/* Description & properties */}
            <div className="px-6 pb-5 space-y-4">
              <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0E]/65 p-4">
                {craftedItem.description.trim().length > 0 ? (
                  <p className="text-sm text-[#DDD8CE] leading-relaxed whitespace-pre-line">
                    {craftedItem.description}
                  </p>
                ) : (
                  <p className="text-sm text-[#9A968E] leading-relaxed">
                    Новый предмет успешно создан и добавлен в ваш инвентарь.
                  </p>
                )}
              </div>

              {mechanicSummary && (
                <p className="flex items-center gap-2 text-xs font-medium text-[#D4A853]">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>{mechanicSummary}</span>
                </p>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg border border-white/[0.07] bg-[#0B0B0E]/45 px-3 py-2">
                  <span className="block text-[10px] uppercase tracking-wider text-[#9A968E]">
                    В инвентаре
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[#F5F3EE]">
                    {result.new_owned_quantity} шт.
                  </span>
                </div>
                {craftedItem.daily_passive_bonus > 0 ? (
                  <div className="rounded-lg border border-white/[0.07] bg-[#0B0B0E]/45 px-3 py-2">
                    <span className="block text-[10px] uppercase tracking-wider text-[#9A968E]">
                      Пассивный доход
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[#22C55E]">
                      +{craftedItem.daily_passive_bonus.toLocaleString('ru-RU')} Е/д
                    </span>
                  </div>
                ) : craftedItem.sellable ? (
                  <div className="rounded-lg border border-white/[0.07] bg-[#0B0B0E]/45 px-3 py-2">
                    <span className="block text-[10px] uppercase tracking-wider text-[#9A968E]">
                      Цена продажи
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[#D4A853]">
                      {craftedItem.sell_price.toLocaleString('ru-RU')} Е
                    </span>
                  </div>
                ) : (
                  <div className="rounded-lg border border-white/[0.07] bg-[#0B0B0E]/45 px-3 py-2">
                    <span className="block text-[10px] uppercase tracking-wider text-[#9A968E]">
                      Обмен
                    </span>
                    <span className="font-medium text-[#F5F3EE]">
                      {craftedItem.tradable ? 'Доступен' : 'Отключён'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Footer Actions */}
            <div className="px-6 py-4 border-t border-white/[0.08] bg-[#0B0B0E]/50 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onGoToInventory}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-white/15 text-xs font-medium text-[#C7C2B8] hover:text-[#F5F3EE] hover:border-white/30 transition-colors cursor-pointer"
              >
                <Backpack className="w-3.5 h-3.5" />
                <span>В инвентарь</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer"
              >
                Отлично!
              </button>
            </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function ShopCraftPanel({
  recipes,
  inventoryItems,
  isLoading,
  isError,
  onRetry,
  onCraftSuccess,
  onGoToInventory,
  onGoToShop,
}: {
  recipes: ShopCraftRecipeDTO[];
  inventoryItems: UserInventoryItemDTO[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onCraftSuccess: (result: ShopCraftExecuteResponseDTO) => void;
  onGoToInventory: () => void;
  onGoToShop: () => void;
}) {
  const { notify } = useToast();
  const [placedItemIds, setPlacedItemIds] = useState<string[]>([]);
  const [lastAddedItemName, setLastAddedItemName] = useState<string | null>(null);
  const [ceremony, setCeremony] = useState<ActiveCeremonyState | null>(null);

  const inventoryByItemId = useMemo(() => {
    const map = new Map<string, UserInventoryItemDTO>();
    for (const entry of inventoryItems) {
      map.set(entry.item_id, entry);
    }
    return map;
  }, [inventoryItems]);

  const collectibleInventory = useMemo(
    () => inventoryItems.filter((entry) => entry.item.category === 'collectible'),
    [inventoryItems]
  );

  // Keep placed items valid if inventory shrinks externally (e.g. trade accepted)
  useEffect(() => {
    setPlacedItemIds((prev) => {
      if (prev.length === 0) return prev;
      const used = new Map<string, number>();
      const next: string[] = [];
      let changed = false;
      for (const itemId of prev) {
        const inv = inventoryByItemId.get(itemId);
        const available = inv ? Math.max(0, inv.quantity - (inv.locked_quantity ?? 0)) : 0;
        const already = used.get(itemId) ?? 0;
        if (inv && inv.item.category === 'collectible' && already < available) {
          used.set(itemId, already + 1);
          next.push(itemId);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [inventoryByItemId]);

  const placedCounts = useMemo(() => buildMultisetCounts(placedItemIds), [placedItemIds]);

  const { exactRecipe, extendingRecipes } = useMemo(() => {
    const active = recipes.filter((r) => r.is_active);
    let exact: ShopCraftRecipeDTO | null = null;
    const extending: ShopCraftRecipeDTO[] = [];

    for (const recipe of active) {
      if (!recipeContainsPlaced(recipe, placedCounts)) continue;
      if (placedItemIds.length === recipe.total_slots) {
        exact = recipe;
      } else if (recipe.total_slots > placedItemIds.length) {
        extending.push(recipe);
      }
    }
    return { exactRecipe: exact, extendingRecipes: extending };
  }, [recipes, placedCounts, placedItemIds.length]);

  // Dynamic slot count:
  // Starts with 2 empty slots. When filled and a recipe requires more ingredients,
  // another empty slot appears (+1) up to the required recipe count (max 6).
  const visibleSlotCount = useMemo(() => {
    if (placedItemIds.length < MIN_BENCH_SLOTS) {
      return MIN_BENCH_SLOTS;
    }
    if (extendingRecipes.length > 0 && placedItemIds.length < MAX_BENCH_SLOTS) {
      return placedItemIds.length + 1;
    }
    return Math.min(MAX_BENCH_SLOTS, Math.max(MIN_BENCH_SLOTS, placedItemIds.length));
  }, [placedItemIds.length, extendingRecipes.length]);

  const benchSlots: Array<string | null> = useMemo(() => {
    const arr: Array<string | null> = [];
    for (let i = 0; i < visibleSlotCount; i++) {
      arr.push(placedItemIds[i] ?? null);
    }
    return arr;
  }, [placedItemIds, visibleSlotCount]);

  // Check if result item would exceed max_per_user across owned inventory and all acquisition sources
  const limitWarning = useMemo(() => {
    if (!exactRecipe) return null;
    const resultDef = exactRecipe.result_item;
    const effectiveLimit = !resultDef.stackable ? 1 : resultDef.max_per_user;
    if (effectiveLimit === null) return null;
    const currentOwned = inventoryByItemId.get(resultDef.id)?.quantity ?? 0;
    const consumedSelf = placedCounts.get(resultDef.id) ?? 0;
    const projectedOwned = currentOwned - consumedSelf + exactRecipe.result_quantity;
    const acquiredBefore = exactRecipe.result_acquired_quantity ?? 0;
    const projectedAcquired = acquiredBefore + exactRecipe.result_quantity;
    if (projectedOwned > effectiveLimit || projectedAcquired > effectiveLimit) {
      return `Достигнут лимит получения предмета «${resultDef.name}» на игрока (максимум ${effectiveLimit} шт., учитывая покупки, крафт и награды Элдории).`;
    }
    return null;
  }, [exactRecipe, inventoryByItemId, placedCounts]);

  const craftMutation = useMutation({
    mutationFn: async (vars: { recipe: ShopCraftRecipeDTO; materials: ShopItemDefinition[] }) => {
      const result = await api.executeShopCraft(vars.recipe.id);
      return { result, materials: vars.materials };
    },
    onSuccess: ({ result, materials }) => {
      setPlacedItemIds([]);
      onCraftSuccess(result);
      setCeremony({ materials, result });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось выполнить крафт.';
      notify(msg, 'error');
    },
  });

  const handleAddMaterial = (itemId: string) => {
    if (craftMutation.isPending) return;
    if (placedItemIds.length >= visibleSlotCount) {
      notify('Все доступные ячейки для этой комбинации уже заполнены.', 'info');
      return;
    }
    const inv = inventoryByItemId.get(itemId);
    const available = inv ? Math.max(0, inv.quantity - (inv.locked_quantity ?? 0)) : 0;
    const alreadyPlaced = placedCounts.get(itemId) ?? 0;
    if (alreadyPlaced >= available) {
      return;
    }
    setLastAddedItemName(inv?.item.name ?? null);
    setPlacedItemIds((prev) => [...prev, itemId]);
  };

  const handleRemoveSlot = (index: number) => {
    if (craftMutation.isPending) return;
    setPlacedItemIds((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleClearBench = () => {
    if (craftMutation.isPending) return;
    setPlacedItemIds([]);
  };

  const handleApplyRecipe = (recipe: ShopCraftRecipeDTO) => {
    if (craftMutation.isPending) return;
    const nextIds: string[] = [];
    for (const ing of recipe.ingredients) {
      const inv = inventoryByItemId.get(ing.item_id);
      if (ing.item.category !== 'collectible' || !inv || inv.item.category !== 'collectible') {
        notify(`Материал «${ing.item.name}» больше не относится к коллекционным предметам.`, 'error');
        return;
      }
      const available = Math.max(0, inv.quantity - (inv.locked_quantity ?? 0));
      if (available < ing.quantity) {
        notify(`Недостаточно «${ing.item.name}» для этого рецепта.`, 'error');
        return;
      }
      for (let i = 0; i < ing.quantity; i++) {
        nextIds.push(ing.item_id);
      }
    }
    setLastAddedItemName(recipe.result_item.name);
    setPlacedItemIds(nextIds);
  };

  const handleConfirmCraft = () => {
    if (!exactRecipe || limitWarning || craftMutation.isPending) return;
    const materials: ShopItemDefinition[] = [];
    for (const id of placedItemIds) {
      const inv = inventoryByItemId.get(id);
      if (inv) materials.push(inv.item);
    }
    craftMutation.mutate({ recipe: exactRecipe, materials });
  };

  const noMatchWarning =
    placedItemIds.length >= MIN_BENCH_SLOTS && !exactRecipe && extendingRecipes.length === 0;

  if (isLoading) {
    return (
      <div className="rounded-xl border border-white/15 bg-[#141419]/35 backdrop-blur-md p-8 space-y-5 animate-pulse">
        <div className="h-5 w-48 rounded bg-white/[0.07]" />
        <div className="flex items-center justify-center gap-4 py-6">
          <div className="w-24 h-24 rounded-xl bg-white/[0.05]" />
          <div className="w-6 h-6 rounded bg-white/[0.05]" />
          <div className="w-24 h-24 rounded-xl bg-white/[0.05]" />
          <div className="w-6 h-6 rounded bg-white/[0.05]" />
          <div className="w-28 h-28 rounded-xl bg-white/[0.07]" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-xl border border-white/15 bg-[#141419]/35 backdrop-blur-md p-10 text-center space-y-3">
        <p className="text-sm text-[#FCA5A5]">Не удалось загрузить рецепты крафта.</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853]/50 transition-colors cursor-pointer"
        >
          Попробовать снова
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Main Crafting Bench with Snezhok & Ugolyok perched above */}
      <div className="relative pt-10 sm:pt-11">
        <div className="relative rounded-2xl border border-white/15 bg-[#141419]/40 backdrop-blur-md p-5 sm:p-7 space-y-6">
          <ShopCraftBenchMascots
            placedCount={placedItemIds.length}
            lastAddedItemName={lastAddedItemName}
            exactRecipeName={exactRecipe ? exactRecipe.result_item.name : null}
            noMatchWarning={noMatchWarning}
          />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] flex items-center gap-2.5">
              <Hammer className="w-5 h-5 text-[#D4A853] shrink-0" />
              <span>Стол крафта</span>
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#9A968E]">
              Добавляйте коллекционные предметы в ячейки ниже. Новые ячейки появятся автоматически,
              если для рецепта требуется больше материалов.
            </p>
          </div>

          {placedItemIds.length > 0 && (
            <button
              type="button"
              disabled={craftMutation.isPending}
              onClick={handleClearBench}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0B0B0E]/50 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 transition-colors self-start sm:self-auto cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Очистить ячейки</span>
            </button>
          )}
        </div>

        {/* Dynamic Slots + Plus Separators + Output Preview */}
        <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0E]/55 px-4 py-6 sm:px-6 sm:py-8">
          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5">
            <AnimatePresence initial={false}>
              {benchSlots.map((slotItemId, idx) => {
                const entry = slotItemId ? inventoryByItemId.get(slotItemId) : undefined;
                const isNextEmpty = !slotItemId && idx === placedItemIds.length;

                return (
                  <motion.div
                    key={`bench-slot-${idx}`}
                    layout
                    initial={{ opacity: 0, scale: 0.78 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.75 }}
                    transition={{ duration: 0.22, ease: 'easeOut' }}
                    className="flex items-center gap-2.5 sm:gap-3.5"
                  >
                    {idx > 0 && (
                      <div
                        aria-hidden="true"
                        className="w-7 h-7 rounded-full border border-[#D4A853]/30 bg-[#D4A853]/10 flex items-center justify-center text-[#D4A853] shrink-0"
                      >
                        <Plus className="w-4 h-4" />
                      </div>
                    )}

                    {entry ? (
                      <button
                        type="button"
                        disabled={craftMutation.isPending}
                        onClick={() => handleRemoveSlot(idx)}
                        title={`Убрать «${entry.item.name}» из ячейки`}
                        className="group relative w-24 h-24 sm:w-28 sm:h-28 rounded-xl border-2 border-[#D4A853]/75 bg-[#141419] overflow-hidden shadow-[0_0_24px_rgba(212,168,83,0.16)] transition-transform hover:scale-[1.02] cursor-pointer text-left"
                      >
                        <ShopItemThumb item={entry.item} />
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#0B0B0E]/85 border border-white/15 flex items-center justify-center text-[#9A968E] group-hover:text-[#FCA5A5] group-hover:border-[#EF4444]/40 transition-colors"
                        >
                          <X className="w-3 h-3" />
                        </span>
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0B0B0E]/95 via-[#0B0B0E]/75 to-transparent px-2 pt-4 pb-1.5">
                          <span className="block text-[11px] font-medium text-[#F5F3EE] truncate">
                            {entry.item.name}
                          </span>
                        </div>
                      </button>
                    ) : (
                      <div
                        aria-label={`Пустая ячейка крафта ${idx + 1}`}
                        className={`w-24 h-24 sm:w-28 sm:h-28 rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1.5 px-2 text-center transition-colors ${
                          isNextEmpty
                            ? 'border-[#D4A853]/55 bg-[#D4A853]/[0.06] text-[#D4A853]'
                            : 'border-white/15 bg-[#141419]/35 text-[#68655F]'
                        }`}
                      >
                        <Plus className="w-5 h-5 opacity-75" />
                        <span className="text-[10px] font-medium leading-tight">
                          {isNextEmpty ? 'Выберите предмет' : `Ячейка ${idx + 1}`}
                        </span>
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {/* Arrow into Result Slot */}
            <div className="flex items-center px-1 sm:px-2">
              <ArrowRight
                className={`w-6 h-6 transition-colors ${
                  exactRecipe ? 'text-[#D4A853]' : 'text-white/25'
                }`}
              />
            </div>

            {/* Result Output Preview Slot */}
            <motion.div
              layout
              className={`relative w-28 h-28 sm:w-32 sm:h-32 rounded-2xl border-2 overflow-hidden flex flex-col items-center justify-center transition-all duration-300 ${
                exactRecipe
                  ? 'border-[#D4A853] bg-[#141419] shadow-[0_0_36px_rgba(212,168,83,0.34)]'
                  : 'border-white/15 bg-[#141419]/45'
              }`}
            >
              {exactRecipe ? (
                <>
                  <ShopItemThumb item={exactRecipe.result_item} />
                  {exactRecipe.result_quantity > 1 && (
                    <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#0B0B0E]/90 border border-[#D4A853]/50 font-mono text-[11px] font-bold tabular-nums text-[#F6DF9C]">
                      ×{exactRecipe.result_quantity}
                    </span>
                  )}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0B0B0E]/95 via-[#0B0B0E]/80 to-transparent px-2 pt-5 pb-2">
                    <span className="block text-[11px] font-semibold text-[#F6DF9C] truncate text-center">
                      {exactRecipe.result_item.name}
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center gap-1.5 px-3 text-center text-[#68655F]">
                  <Sparkles className="w-6 h-6 text-[#D4A853]/40" />
                  <span className="text-[11px] leading-tight">Результат крафта</span>
                </div>
              )}
            </motion.div>
          </div>

          {/* Status & Confirm Bar */}
          <div className="mt-6 flex flex-col items-center gap-3 text-center">
            {exactRecipe ? (
              <>
                <div className="space-y-1 max-w-lg">
                  <p className="text-sm font-medium text-[#F5F3EE]">
                    Готово к созданию:{' '}
                    <span className="text-[#D4A853] font-semibold">
                      {exactRecipe.result_item.name}
                    </span>
                    {exactRecipe.result_quantity > 1 && (
                      <span className="font-mono text-[#D4A853]">
                        {' '}
                        ×{exactRecipe.result_quantity}
                      </span>
                    )}
                  </p>
                  {exactRecipe.result_item.description.trim().length > 0 && (
                    <p className="text-xs text-[#9A968E] line-clamp-2">
                      {exactRecipe.result_item.description}
                    </p>
                  )}
                  {extendingRecipes.length > 0 && (
                    <p className="text-[11px] text-[#D4A853]/85">
                      Можно скрафтить сейчас или добавить ещё материал в новую ячейку для другого
                      рецепта.
                    </p>
                  )}
                </div>

                {limitWarning ? (
                  <p className="text-xs text-[#FCA5A5]">{limitWarning}</p>
                ) : (
                  <button
                    type="button"
                    disabled={craftMutation.isPending}
                    onClick={handleConfirmCraft}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-55 text-[#0B0B0E] text-sm font-semibold shadow-[0_0_24px_rgba(212,168,83,0.3)] transition-all cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>{craftMutation.isPending ? 'Создаём...' : 'Скрафтить предмет'}</span>
                  </button>
                )}
              </>
            ) : noMatchWarning ? (
              <p className="text-xs text-[#FCA5A5]">
                Для выбранной комбинации нет активного рецепта. Уберите лишний предмет или выберите
                рецепт ниже.
              </p>
            ) : placedItemIds.length >= MIN_BENCH_SLOTS && extendingRecipes.length > 0 ? (
              <p className="text-xs text-[#D4A853]">
                Появилась дополнительная ячейка — добавьте ещё материал для завершения рецепта.
              </p>
            ) : (
              <p className="text-xs text-[#9A968E]">
                Нажмите на коллекционные предметы из вашего инвентаря ниже, чтобы поместить их в
                ячейки.
              </p>
            )}
          </div>
        </div>

        {/* User's Collectible Inventory Picker */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#F5F3EE] flex items-center gap-2">
              <Package className="w-4 h-4 text-[#D4A853] shrink-0" />
              <span>Ваши коллекционные предметы</span>
            </h3>
            <span className="font-mono text-xs tabular-nums text-[#9A968E]">
              {collectibleInventory.reduce(
                (sum, e) => sum + Math.max(0, e.quantity - (e.locked_quantity ?? 0)),
                0
              )}{' '}
              доступно
            </span>
          </div>

          {collectibleInventory.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#0B0B0E]/40 p-6 text-center space-y-3">
              <p className="text-sm text-[#9A968E]">
                У вас пока нет коллекционных предметов для крафта.
              </p>
              <button
                type="button"
                onClick={onGoToShop}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold transition-colors cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Перейти в магазин</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 gap-2.5">
              {collectibleInventory.map((entry) => {
                const unlocked = Math.max(0, entry.quantity - (entry.locked_quantity ?? 0));
                const inBench = placedCounts.get(entry.item_id) ?? 0;
                const remaining = Math.max(0, unlocked - inBench);
                const benchFull = placedItemIds.length >= visibleSlotCount;
                const disabled = remaining <= 0 || benchFull || craftMutation.isPending;

                return (
                  <button
                    key={entry.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleAddMaterial(entry.item_id)}
                    className={`group relative aspect-square rounded-xl border overflow-hidden bg-[#101015]/65 text-left transition-all ${
                      disabled
                        ? 'border-white/10 opacity-45 cursor-not-allowed'
                        : 'border-white/15 hover:border-[#D4A853] hover:-translate-y-0.5 cursor-pointer'
                    }`}
                  >
                    <ShopItemThumb item={entry.item} dimmed={remaining <= 0} hoverZoom={!disabled} />
                    <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#0B0B0E]/90 border border-white/12 font-mono text-[10px] font-semibold tabular-nums text-[#D4A853] leading-none">
                      ×{remaining}
                    </span>
                    {inBench > 0 && (
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#D4A853]/90 font-mono text-[10px] font-bold tabular-nums text-[#0B0B0E] leading-none">
                        +{inBench}
                      </span>
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0B0B0E]/95 via-[#0B0B0E]/75 to-transparent px-2 pt-4 pb-1.5">
                      <span className="block text-[11px] font-medium text-[#F5F3EE] truncate">
                        {entry.item.name}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        </div>
      </div>

      {/* Known Active Recipes Directory */}
      <div className="rounded-2xl border border-white/15 bg-[#141419]/35 backdrop-blur-md p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg sm:text-xl font-semibold text-[#F5F3EE]">
              Доступные рецепты
            </h3>
            <p className="text-xs text-[#9A968E]">
              Соберите нужные коллекционные предметы или подставьте готовый рецепт на стол одним
              нажатием.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-[#9A968E] shrink-0">
            ({recipes.length})
          </span>
        </div>

        {recipes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/12 bg-[#0B0B0E]/35 p-8 text-center">
            <p className="text-sm text-[#9A968E]">
              Рецепты крафта пока не добавлены. Загляните позже!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {recipes.map((recipe) => {
              const materials = expandRecipeMaterials(recipe);
              const hasAllMaterials = recipe.ingredients.every((ing) => {
                if (ing.item.category !== 'collectible') return false;
                const inv = inventoryByItemId.get(ing.item_id);
                if (!inv || inv.item.category !== 'collectible') return false;
                const avail = Math.max(0, inv.quantity - (inv.locked_quantity ?? 0));
                return avail >= ing.quantity;
              });

              return (
                <div
                  key={recipe.id}
                  className={`rounded-xl border p-4 space-y-3 transition-colors ${
                    hasAllMaterials
                      ? 'border-[#D4A853]/35 bg-[#0B0B0E]/55'
                      : 'border-white/10 bg-[#0B0B0E]/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-display text-base font-semibold text-[#F5F3EE] truncate">
                        {recipe.result_item.name}
                        {recipe.result_quantity > 1 && (
                          <span className="ml-1.5 font-mono text-xs text-[#D4A853]">
                            ×{recipe.result_quantity}
                          </span>
                        )}
                      </p>
                      {recipe.result_item.description.trim().length > 0 && (
                        <p className="mt-0.5 text-xs text-[#9A968E] line-clamp-2">
                          {recipe.result_item.description}
                        </p>
                      )}
                    </div>

                    {hasAllMaterials ? (
                      <button
                        type="button"
                        disabled={craftMutation.isPending}
                        onClick={() => handleApplyRecipe(recipe)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853]/18 hover:bg-[#D4A853]/30 border border-[#D4A853]/50 text-xs font-semibold text-[#F6DF9C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Подставить</span>
                      </button>
                    ) : (
                      <span className="text-[11px] font-medium text-[#68655F] whitespace-nowrap shrink-0">
                        Не хватает материалов
                      </span>
                    )}
                  </div>

                  {/* Formula row */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/[0.06]">
                    {materials.map((mat, idx) => (
                      <div key={`${recipe.id}-${mat.id}-${idx}`} className="flex items-center gap-1.5">
                        {idx > 0 && (
                          <span className="font-mono text-xs font-bold text-[#D4A853]">+</span>
                        )}
                        <div
                          title={mat.name}
                          className="inline-flex items-center gap-1.5 pr-2 rounded-md border border-white/10 bg-[#141419]/80 overflow-hidden"
                        >
                          <div className="w-7 h-7 bg-[#0B0B0E] shrink-0">
                            <ShopItemThumb item={mat} />
                          </div>
                          <span className="text-[11px] text-[#DDD8CE] max-w-[105px] truncate">
                            {mat.name}
                          </span>
                        </div>
                      </div>
                    ))}

                    <ArrowRight className="w-3.5 h-3.5 text-[#D4A853] mx-0.5 shrink-0" />

                    <div className="inline-flex items-center gap-1.5 pr-2 rounded-md border border-[#D4A853]/45 bg-[#D4A853]/12 overflow-hidden">
                      <div className="w-7 h-7 bg-[#0B0B0E] shrink-0">
                        <ShopItemThumb item={recipe.result_item} />
                      </div>
                      <span className="text-[11px] font-semibold text-[#F6DF9C] max-w-[120px] truncate">
                        {recipe.result_item.name}
                      </span>
                    </div>
                  </div>

                  {/* Missing count detail per unique ingredient */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#9A968E]">
                    {recipe.ingredients.map((ing) => {
                      const inv = inventoryByItemId.get(ing.item_id);
                      const avail = inv
                        ? Math.max(0, inv.quantity - (inv.locked_quantity ?? 0))
                        : 0;
                      const enough = avail >= ing.quantity;
                      return (
                        <span key={ing.item_id} className="inline-flex items-center gap-1">
                          <span>{ing.item.name}:</span>
                          <span
                            className={`font-mono tabular-nums font-semibold ${
                              enough ? 'text-[#22C55E]' : 'text-[#FCA5A5]'
                            }`}
                          >
                            {avail}/{ing.quantity}
                          </span>
                        </span>
                      );
                    })}
                    {recipe.result_item.daily_passive_bonus > 0 && (
                      <span className="ml-auto inline-flex items-center gap-1 font-mono tabular-nums text-[#22C55E]">
                        <Coins className="w-3 h-3" />+{recipe.result_item.daily_passive_bonus} Е/д
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Fusion Ceremony & Crafted Item Reveal Card */}
      {ceremony && (
        <CraftCeremonyModal
          ceremony={ceremony}
          onClose={() => setCeremony(null)}
          onGoToInventory={() => {
            setCeremony(null);
            onGoToInventory();
          }}
        />
      )}
    </div>
  );
}
