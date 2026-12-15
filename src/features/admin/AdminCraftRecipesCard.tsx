import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Hammer, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { api, ApiError } from '../../api/client';
import { useToast } from '../../components/Layout';
import {
  SHOP_ITEM_CATEGORY_LABELS,
  type AdminShopItemDTO,
  type ShopCraftIngredientInput,
  type ShopCraftRecipeDTO,
} from '../../types';
import { ShopItemThumb } from '../shop/ShopActionModals';

const MAX_CRAFT_SLOTS = 6;
const MIN_CRAFT_SLOTS = 2;

export function AdminCraftRecipesCard({ items }: { items: AdminShopItemDTO[] }) {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [ingredientSlots, setIngredientSlots] = useState<string[]>(['', '']);
  const [resultItemId, setResultItemId] = useState<string>('');
  const [resultQuantity, setResultQuantity] = useState<string>('1');
  const [busyRecipeId, setBusyRecipeId] = useState<number | null>(null);

  const recipesQuery = useQuery({
    queryKey: ['admin-shop-craft-recipes'],
    queryFn: api.listAdminCraftRecipes,
  });

  const collectibleItems = useMemo(
    () => items.filter((item) => item.category === 'collectible'),
    [items]
  );

  const nonCollectibleItems = useMemo(
    () => items.filter((item) => item.category !== 'collectible'),
    [items]
  );

  const itemsById = useMemo(() => {
    const map = new Map<string, AdminShopItemDTO>();
    for (const item of items) {
      map.set(item.id, item);
    }
    return map;
  }, [items]);

  const invalidateCrafts = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-shop-craft-recipes'] });
    queryClient.invalidateQueries({ queryKey: ['shop-craft-recipes'] });
  };

  const createMutation = useMutation({
    mutationFn: api.createAdminCraftRecipe,
    onSuccess: (created) => {
      invalidateCrafts();
      setIngredientSlots(['', '']);
      setResultItemId('');
      setResultQuantity('1');
      notify(`Рецепт крафта «${created.result_item.name}» создан.`, 'success');
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось создать рецепт крафта.';
      notify(msg, 'error');
    },
  });

  const toggleMutation = useMutation({
    mutationFn: ({ recipeId, isActive }: { recipeId: number; isActive: boolean }) =>
      api.updateAdminCraftRecipe(recipeId, { is_active: isActive }),
    onMutate: ({ recipeId }) => setBusyRecipeId(recipeId),
    onSuccess: (updated) => {
      invalidateCrafts();
      notify(
        updated.is_active
          ? `Рецепт «${updated.result_item.name}» активирован.`
          : `Рецепт «${updated.result_item.name}» скрыт.`,
        'info'
      );
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось обновить рецепт.';
      notify(msg, 'error');
    },
    onSettled: () => setBusyRecipeId(null),
  });

  const deleteMutation = useMutation({
    mutationFn: (recipeId: number) => api.deleteAdminCraftRecipe(recipeId),
    onMutate: (recipeId) => setBusyRecipeId(recipeId),
    onSuccess: () => {
      invalidateCrafts();
      notify('Рецепт крафта удалён.', 'info');
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось удалить рецепт.';
      notify(msg, 'error');
    },
    onSettled: () => setBusyRecipeId(null),
  });

  const handleSlotChange = (index: number, value: string) => {
    setIngredientSlots((prev) => prev.map((entry, idx) => (idx === index ? value : entry)));
  };

  const handleAddSlot = () => {
    setIngredientSlots((prev) => (prev.length < MAX_CRAFT_SLOTS ? [...prev, ''] : prev));
  };

  const handleRemoveSlot = (index: number) => {
    setIngredientSlots((prev) => {
      if (prev.length <= MIN_CRAFT_SLOTS) return prev;
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenIds = ingredientSlots.map((id) => id.trim()).filter(Boolean);
    if (chosenIds.length < MIN_CRAFT_SLOTS) {
      notify('Выберите минимум 2 коллекционных предмета для рецепта.', 'error');
      return;
    }
    if (!resultItemId.trim()) {
      notify('Выберите предмет, который получится в результате крафта.', 'error');
      return;
    }
    const parsedResultQty = Number(resultQuantity);
    if (!Number.isInteger(parsedResultQty) || parsedResultQty < 1 || parsedResultQty > 10) {
      notify('Количество результата должно быть целым числом от 1 до 10.', 'error');
      return;
    }

    const counts = new Map<string, number>();
    for (const id of chosenIds) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const ingredients: ShopCraftIngredientInput[] = Array.from(counts.entries()).map(
      ([item_id, quantity]) => ({ item_id, quantity })
    );

    createMutation.mutate({
      result_item_id: resultItemId,
      result_quantity: parsedResultQty,
      ingredients,
      is_active: true,
    });
  };

  const recipes = recipesQuery.data ?? [];
  const allSlotsSelected = ingredientSlots.every((id) => id.trim().length > 0);
  const canSubmit =
    !createMutation.isPending &&
    collectibleItems.length > 0 &&
    allSlotsSelected &&
    resultItemId.trim().length > 0;

  return (
    <div className="rounded-xl border border-white/15 bg-[#141419]/40 backdrop-blur-md p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-lg sm:text-xl font-semibold text-[#F5F3EE] flex items-center gap-2">
            <Hammer className="w-4 h-4 text-[#D4A853] shrink-0" />
            <span>Рецепты крафта (коллекционные предметы)</span>
          </h3>
          <p className="mt-1 text-xs text-[#9A968E] leading-relaxed">
            Задайте комбинации от 2 до 6 коллекционных предметов, которые игроки смогут объединять
            на вкладке «Крафты». Предмет-результат может быть скрыт из витрины магазина (доступен
            только через крафт).
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-[#9A968E] shrink-0">
          Рецептов: {recipes.length}
        </span>
      </div>

      {/* Recipe Builder Form */}
      {collectibleItems.length === 0 ? (
        <div className="rounded-lg border border-dashed border-white/15 bg-[#0B0B0E]/45 p-4 text-xs text-[#9A968E]">
          Чтобы создать рецепт крафта, сначала добавьте хотя бы один предмет с категорией{' '}
          <strong className="text-[#F5F3EE]">«Коллекционный предмет»</strong> выше.
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-white/10 bg-[#0B0B0E]/50 p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#D4A853]">
              Новый рецепт крафта
            </p>
            {ingredientSlots.length < MAX_CRAFT_SLOTS && (
              <button
                type="button"
                onClick={handleAddSlot}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#D4A853]/40 bg-[#D4A853]/10 hover:bg-[#D4A853]/20 text-xs font-medium text-[#D4A853] transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить ячейку ({ingredientSlots.length}/{MAX_CRAFT_SLOTS})</span>
              </button>
            )}
          </div>

          {/* Visual + chain of ingredient selectors */}
          <div className="flex flex-wrap items-center gap-2">
            {ingredientSlots.map((slotItemId, idx) => {
              const selected = slotItemId ? itemsById.get(slotItemId) : undefined;
              return (
                <div key={`craft-builder-slot-${idx}`} className="flex items-center gap-2">
                  {idx > 0 && (
                    <span className="font-mono text-base font-bold text-[#D4A853] select-none">
                      +
                    </span>
                  )}
                  <div className="relative flex items-center gap-2 rounded-lg border border-white/12 bg-[#141419]/80 p-2 min-w-[175px] max-w-[230px]">
                    <div className="w-9 h-9 rounded-md overflow-hidden border border-white/10 bg-[#0B0B0E] shrink-0">
                      {selected ? (
                        <ShopItemThumb item={selected} />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[11px] font-mono text-[#68655F]">
                          #{idx + 1}
                        </div>
                      )}
                    </div>
                    <select
                      aria-label={`Материал ${idx + 1}`}
                      value={slotItemId}
                      onChange={(e) => handleSlotChange(idx, e.target.value)}
                      className="min-w-0 flex-1 bg-transparent text-xs text-[#F5F3EE] focus:outline-none cursor-pointer"
                    >
                      <option value="" className="bg-[#141419] text-[#9A968E]">
                        Ячейка {idx + 1}...
                      </option>
                      {collectibleItems.map((colItem) => (
                        <option key={colItem.id} value={colItem.id} className="bg-[#141419]">
                          {colItem.name}
                          {!colItem.is_active ? ' (скрыт)' : ''}
                        </option>
                      ))}
                    </select>
                    {ingredientSlots.length > MIN_CRAFT_SLOTS && (
                      <button
                        type="button"
                        onClick={() => handleRemoveSlot(idx)}
                        aria-label={`Удалить ячейку ${idx + 1}`}
                        className="p-1 rounded text-[#68655F] hover:text-[#FCA5A5] hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            <ArrowRight className="w-4 h-4 text-[#D4A853] mx-1 shrink-0" />

            {/* Result selector */}
            <div className="flex items-center gap-2 rounded-lg border border-[#D4A853]/45 bg-[#D4A853]/[0.08] p-2 min-w-[215px]">
              <div className="w-9 h-9 rounded-md overflow-hidden border border-[#D4A853]/35 bg-[#0B0B0E] shrink-0">
                {resultItemId && itemsById.get(resultItemId) ? (
                  <ShopItemThumb item={itemsById.get(resultItemId)!} />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#D4A853]/70">
                    <Sparkles className="w-4 h-4" />
                  </div>
                )}
              </div>
              <select
                aria-label="Итоговый предмет крафта"
                value={resultItemId}
                onChange={(e) => setResultItemId(e.target.value)}
                className="min-w-0 flex-1 bg-transparent text-xs font-medium text-[#F5F3EE] focus:outline-none cursor-pointer"
              >
                <option value="" className="bg-[#141419] text-[#9A968E]">
                  Итоговый предмет...
                </option>
                <optgroup label="Коллекционные предметы" className="bg-[#141419]">
                  {collectibleItems.map((it) => (
                    <option key={it.id} value={it.id} className="bg-[#141419]">
                      {it.name}
                      {!it.is_active ? ' (только крафт)' : ''}
                    </option>
                  ))}
                </optgroup>
                {nonCollectibleItems.length > 0 && (
                  <optgroup label="Другие категории" className="bg-[#141419]">
                    {nonCollectibleItems.map((it) => (
                      <option key={it.id} value={it.id} className="bg-[#141419]">
                        {it.name} [{SHOP_ITEM_CATEGORY_LABELS[it.category]}]
                        {!it.is_active ? ' (только крафт)' : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
            <div className="flex items-center gap-2">
              <label
                htmlFor="admin-craft-result-qty"
                className="text-xs text-[#9A968E] whitespace-nowrap"
              >
                Выдавать шт.:
              </label>
              <input
                id="admin-craft-result-qty"
                type="number"
                min={1}
                max={10}
                step={1}
                value={resultQuantity}
                onChange={(e) => setResultQuantity(e.target.value)}
                className="w-16 px-2.5 py-1 rounded-md bg-[#141419] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 text-[#0B0B0E] text-xs font-semibold transition-colors cursor-pointer"
            >
              <Hammer className="w-3.5 h-3.5" />
              <span>{createMutation.isPending ? 'Создание...' : 'Создать рецепт'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Existing Recipes List */}
      {recipesQuery.isLoading ? (
        <p className="text-xs text-[#9A968E]">Загрузка рецептов крафта...</p>
      ) : recipesQuery.isError ? (
        <p className="text-xs text-[#FCA5A5]">Не удалось загрузить рецепты крафта.</p>
      ) : recipes.length === 0 ? (
        <p className="text-xs text-[#68655F]">
          Пока нет ни одного рецепта крафта. Создайте первый выше, чтобы он появился на вкладке
          «Крафты».
        </p>
      ) : (
        <div className="space-y-2.5">
          {recipes.map((recipe) => (
            <AdminCraftRecipeRow
              key={recipe.id}
              recipe={recipe}
              isBusy={busyRecipeId === recipe.id}
              onToggleActive={() =>
                toggleMutation.mutate({ recipeId: recipe.id, isActive: !recipe.is_active })
              }
              onDelete={() => deleteMutation.mutate(recipe.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function AdminCraftRecipeRow({
  recipe,
  isBusy,
  onToggleActive,
  onDelete,
}: {
  recipe: ShopCraftRecipeDTO;
  isBusy: boolean;
  onToggleActive: () => void;
  onDelete: () => void;
}) {
  // Expand ingredients into individual visual slots so repeated materials appear clearly
  const expandedMaterials = useMemo(() => {
    const list: Array<{ key: string; item: ShopCraftRecipeDTO['ingredients'][number]['item'] }> =
      [];
    for (const ing of recipe.ingredients) {
      for (let i = 0; i < ing.quantity; i++) {
        list.push({ key: `${ing.item_id}-${i}`, item: ing.item });
      }
    }
    return list;
  }, [recipe.ingredients]);

  return (
    <div
      className={`rounded-lg border px-3.5 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors ${
        recipe.is_active
          ? 'border-white/12 bg-[#0B0B0E]/45'
          : 'border-white/[0.06] bg-[#0B0B0E]/25 opacity-65'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        {expandedMaterials.map((mat, idx) => (
          <div key={mat.key} className="flex items-center gap-2">
            {idx > 0 && <span className="font-mono text-xs font-bold text-[#D4A853]">+</span>}
            <div className="inline-flex items-center gap-1.5 pr-2 rounded-md border border-white/10 bg-[#141419]/80 overflow-hidden">
              <div className="w-7 h-7 bg-[#0B0B0E] shrink-0">
                <ShopItemThumb item={mat.item} />
              </div>
              <span className="text-xs text-[#F5F3EE] max-w-[130px] truncate">{mat.item.name}</span>
            </div>
          </div>
        ))}

        <ArrowRight className="w-4 h-4 text-[#D4A853] shrink-0 mx-0.5" />

        <div className="inline-flex items-center gap-2 pr-2.5 rounded-md border border-[#D4A853]/45 bg-[#D4A853]/12 overflow-hidden">
          <div className="w-8 h-8 bg-[#0B0B0E] shrink-0">
            <ShopItemThumb item={recipe.result_item} />
          </div>
          <span className="text-xs font-semibold text-[#F5F3EE] max-w-[160px] truncate">
            {recipe.result_item.name}
          </span>
          {recipe.result_quantity > 1 && (
            <span className="font-mono text-[11px] font-semibold text-[#D4A853]">
              ×{recipe.result_quantity}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end md:self-auto">
        <button
          type="button"
          disabled={isBusy}
          onClick={onToggleActive}
          className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
            recipe.is_active
              ? 'border-[#22C55E]/40 bg-[#22C55E]/12 text-[#22C55E] hover:bg-[#22C55E]/20'
              : 'border-white/15 bg-white/[0.04] text-[#9A968E] hover:text-[#F5F3EE]'
          }`}
        >
          {recipe.is_active ? 'Активен' : 'Скрыт'}
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={onDelete}
          aria-label={`Удалить рецепт ${recipe.result_item.name}`}
          className="p-1.5 rounded-md border border-white/10 text-[#9A968E] hover:text-[#FCA5A5] hover:border-[#EF4444]/40 hover:bg-[#EF4444]/10 transition-colors cursor-pointer disabled:opacity-50"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
