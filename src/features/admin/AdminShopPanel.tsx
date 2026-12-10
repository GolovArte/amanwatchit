import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Package, Save, ShoppingBag } from 'lucide-react';
import { api, ApiError } from '../../api/client';
import { useToast } from '../../components/Layout';
import { SHOP_ITEM_CATEGORY_LABELS, type AdminShopItemDTO } from '../../types';
import { resolveShopItemIconUrl } from '../shop/shopItemIcons';

interface ItemDraft {
  price: string;
  max_per_user: string;
}

function AdminShopItemThumb({ item }: { item: AdminShopItemDTO }) {
  const [failed, setFailed] = useState(false);
  const src = resolveShopItemIconUrl(item.icon_key, item.icon_url);

  return (
    <div className="w-14 h-14 rounded-lg overflow-hidden border border-white/10 bg-[#101015] shrink-0 flex items-center justify-center">
      {src && !failed ? (
        <img
          src={src}
          alt={item.name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`w-full h-full object-cover ${!item.is_active ? 'opacity-50 grayscale' : ''}`}
        />
      ) : (
        <Package className="w-6 h-6 text-[#D4A853]/60" />
      )}
    </div>
  );
}

export function AdminShopPanel() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, ItemDraft>>({});
  const [savingItemId, setSavingItemId] = useState<string | null>(null);
  const [togglingItemId, setTogglingItemId] = useState<string | null>(null);

  const itemsQuery = useQuery({
    queryKey: ['admin-shop-items'],
    queryFn: api.listAdminShopItems,
  });

  const updateMutation = useMutation({
    mutationFn: ({
      itemId,
      updates,
    }: {
      itemId: string;
      updates: { is_active?: boolean; price?: number; max_per_user?: number | null };
    }) => api.updateAdminShopItem(itemId, updates),
    onSuccess: (updated, variables) => {
      queryClient.invalidateQueries({ queryKey: ['admin-shop-items'] });
      queryClient.invalidateQueries({ queryKey: ['shop-items'] });
      queryClient.invalidateQueries({ queryKey: ['shop-inventory'] });

      if (variables.updates.is_active !== undefined && variables.updates.price === undefined) {
        notify(
          updated.is_active
            ? `Предмет «${updated.name}» возвращён в продажу.`
            : `Предмет «${updated.name}» снят с продажи в магазине.`,
          'success'
        );
      } else {
        setDrafts((prev) => {
          const next = { ...prev };
          delete next[updated.id];
          return next;
        });
        notify(`Настройки предмета «${updated.name}» сохранены.`, 'success');
      }
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось обновить предмет магазина.',
        'error'
      );
    },
    onSettled: () => {
      setSavingItemId(null);
      setTogglingItemId(null);
    },
  });

  const items = itemsQuery.data ?? [];

  const getDraft = (item: AdminShopItemDTO): ItemDraft => {
    const existing = drafts[item.id];
    if (existing) return existing;
    return {
      price: String(item.price),
      max_per_user: item.max_per_user !== null ? String(item.max_per_user) : '',
    };
  };

  const setDraftField = (
    item: AdminShopItemDTO,
    field: keyof ItemDraft,
    value: string
  ) => {
    const current = getDraft(item);
    setDrafts((prev) => ({
      ...prev,
      [item.id]: {
        ...current,
        [field]: value,
      },
    }));
  };

  const handleToggleAvailability = (item: AdminShopItemDTO) => {
    setTogglingItemId(item.id);
    updateMutation.mutate({
      itemId: item.id,
      updates: { is_active: !item.is_active },
    });
  };

  const handleSave = (item: AdminShopItemDTO) => {
    const draft = getDraft(item);
    const parsedPrice = Number(draft.price);
    if (!Number.isInteger(parsedPrice) || parsedPrice < 0 || parsedPrice > 1_000_000) {
      notify('Цена должна быть целым числом от 0 до 1 000 000.', 'error');
      return;
    }

    const trimmedLimit = draft.max_per_user.trim();
    let parsedLimit: number | null = null;
    if (trimmedLimit !== '') {
      const n = Number(trimmedLimit);
      if (!Number.isInteger(n) || n < 1 || n > 999) {
        notify('Лимит на пользователя должен быть целым числом от 1 до 999 или пустым.', 'error');
        return;
      }
      parsedLimit = n;
    }

    setSavingItemId(item.id);
    updateMutation.mutate({
      itemId: item.id,
      updates: {
        price: parsedPrice,
        max_per_user: parsedLimit,
      },
    });
  };

  return (
    <section className="space-y-5" aria-label="Управление магазином">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#D4A853]" />
            <span>Управление магазином</span>
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#9A968E]">
            Управляйте наличием каждого предмета в магазине, его ценой в е-баллах и лимитом покупок
            на участника.
          </p>
        </div>
      </div>

      {itemsQuery.isLoading ? (
        <div className="p-8 rounded-xl border border-white/[0.08] bg-[#141419] text-sm text-[#9A968E]">
          Загрузка предметов магазина...
        </div>
      ) : itemsQuery.isError ? (
        <div className="p-8 rounded-xl border border-white/[0.08] bg-[#141419] text-sm text-[#FCA5A5]">
          Не удалось загрузить список предметов магазина.
        </div>
      ) : items.length === 0 ? (
        <div className="p-10 rounded-xl border border-white/[0.08] bg-[#141419] text-center text-sm text-[#9A968E]">
          В магазине пока не зарегистрировано ни одного предмета.
        </div>
      ) : (
        <div className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-[#141419] overflow-hidden">
          {items.map((item) => {
            const draft = getDraft(item);
            const savedLimitStr = item.max_per_user !== null ? String(item.max_per_user) : '';
            const hasChanges =
              draft.price !== String(item.price) ||
              draft.max_per_user.trim() !== savedLimitStr;
            const isSaving = savingItemId === item.id;
            const isToggling = togglingItemId === item.id;

            return (
              <div
                key={item.id}
                className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
              >
                {/* Item summary */}
                <div className="flex items-center gap-4 min-w-0">
                  <AdminShopItemThumb item={item} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg font-semibold text-[#F5F3EE] truncate">
                        {item.name}
                      </h3>
                      <span className="font-mono text-[11px] text-[#68655F]">#{item.id}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#9A968E]">
                      <span>{SHOP_ITEM_CATEGORY_LABELS[item.category] ?? 'Предмет'}</span>
                      {' · '}
                      <span>
                        Продано:{' '}
                        <strong className="font-mono tabular-nums text-[#F5F3EE]">
                          {item.total_sold_units}
                        </strong>
                      </span>
                      {' · '}
                      <span>
                        У игроков:{' '}
                        <strong className="font-mono tabular-nums text-[#F5F3EE]">
                          {item.owners_count}
                        </strong>
                      </span>
                    </p>
                  </div>
                </div>

                {/* Controls: Availability switch + Price + Per-user limit + Save */}
                <div className="flex flex-wrap items-end gap-3.5 shrink-0">
                  {/* Availability toggle */}
                  <div className="flex items-center gap-2.5 pr-2 pb-1.5">
                    <span
                      className={`text-xs font-medium whitespace-nowrap ${
                        item.is_active ? 'text-[#22C55E]' : 'text-[#9A968E]'
                      }`}
                    >
                      {item.is_active ? 'В наличии' : 'Нет в наличии'}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.is_active}
                      aria-label={`Наличие предмета ${item.name} в магазине`}
                      disabled={isToggling}
                      onClick={() => handleToggleAvailability(item)}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer disabled:opacity-50 ${
                        item.is_active
                          ? 'border-[#D4A853] bg-[#D4A853]/85'
                          : 'border-white/15 bg-[#0B0B0E]'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full transition-transform duration-200 ${
                          item.is_active
                            ? 'translate-x-6 bg-[#0B0B0E]'
                            : 'translate-x-1 bg-[#9A968E]'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Price input */}
                  <div className="w-28">
                    <label
                      htmlFor={`shop-price-${item.id}`}
                      className="block text-[11px] font-medium text-[#9A968E] mb-1"
                    >
                      Цена (Е)
                    </label>
                    <input
                      id={`shop-price-${item.id}`}
                      type="number"
                      min={0}
                      max={1000000}
                      step={1}
                      value={draft.price}
                      onChange={(e) => setDraftField(item, 'price', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>

                  {/* Per-user limit input */}
                  <div className="w-32">
                    <label
                      htmlFor={`shop-limit-${item.id}`}
                      className="block text-[11px] font-medium text-[#9A968E] mb-1"
                    >
                      Лимит / игрок
                    </label>
                    <input
                      id={`shop-limit-${item.id}`}
                      type="number"
                      min={1}
                      max={999}
                      step={1}
                      placeholder="Без лимита"
                      value={draft.max_per_user}
                      onChange={(e) => setDraftField(item, 'max_per_user', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE] placeholder:font-sans placeholder:text-xs placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>

                  {/* Save button */}
                  <button
                    type="button"
                    disabled={!hasChanges || isSaving}
                    onClick={() => handleSave(item)}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      hasChanges && !isSaving
                        ? 'bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] cursor-pointer'
                        : 'bg-white/[0.05] text-[#68655F] border border-white/[0.08] cursor-not-allowed'
                    }`}
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isSaving ? 'Сохранение...' : 'Сохранить'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
