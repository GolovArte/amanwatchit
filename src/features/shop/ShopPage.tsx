import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Backpack, Coins, Package, ShoppingBag, Sparkles, X } from 'lucide-react';
import { api, ApiError } from '../../api/client';
import { useToast } from '../../components/Layout';
import { useAuth } from '../../hooks/useAuth';
import {
  SHOP_ITEM_CATEGORY_LABELS,
  type ShopItemDefinition,
  type ShopItemDTO,
  type UserInventoryItemDTO,
} from '../../types';
import { resolveShopItemIconUrl } from './shopItemIcons';

type ShopTab = 'shop' | 'inventory';

const SHOP_PAGE_BG_URL = '/assets/aistudio/HY-0eIeWoAIBwmn_472bca50.jpg';
const INVENTORY_GRID_COLUMNS = 6;
const INVENTORY_MIN_SLOTS = 12;

function ShopItemThumbnail({
  item,
  dimmed = false,
  hoverZoom = false,
}: {
  item: Pick<ShopItemDefinition, 'name' | 'icon_key' | 'icon_url'>;
  dimmed?: boolean;
  hoverZoom?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = resolveShopItemIconUrl(item.icon_key, item.icon_url);

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={item.name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`w-full h-full object-cover transition-transform duration-300 ease-out ${
          hoverZoom ? 'group-hover:scale-[1.03]' : ''
        } ${dimmed ? 'opacity-65 grayscale-[25%]' : ''}`}
      />
    );
  }

  return (
    <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#1B1B24] via-[#13131A] to-[#0D0D12] text-[#68655F]">
      <Package className="w-8 h-8 text-[#D4A853]/50" />
      <span className="font-display text-xs text-[#9A968E] px-2 truncate max-w-full">
        {item.name}
      </span>
    </div>
  );
}

function ShopCatalogCard({
  item,
  userBalance,
  isPurchasing,
  onRequestPurchase,
}: {
  item: ShopItemDTO;
  userBalance: number;
  isPurchasing: boolean;
  onRequestPurchase: (item: ShopItemDTO) => void;
}) {
  const hasDescription = item.description.trim().length > 0;
  const notEnoughCoins = !item.max_reached && userBalance < item.price;
  const isDisabled = isPurchasing || item.max_reached || notEnoughCoins;
  const categoryLabel = SHOP_ITEM_CATEGORY_LABELS[item.category] ?? 'Предмет';
  const effectiveLimit = !item.stackable ? 1 : item.max_per_user;

  return (
    <article
      className={`group flex flex-col rounded-xl border bg-[#141419]/30 backdrop-blur-md overflow-hidden transition-all duration-200 ${
        item.max_reached
          ? 'border-white/10'
          : 'border-white/15 hover:-translate-y-0.5 hover:bg-[#141419]/45 hover:border-[#D4A853]/45 hover:shadow-[0_12px_32px_rgba(0,0,0,0.45)]'
      }`}
    >
      <div className="relative aspect-square w-full overflow-hidden bg-[#101015]/50 border-b border-white/[0.08]">
        <ShopItemThumbnail
          item={item}
          dimmed={item.max_reached}
          hoverZoom={!item.max_reached}
        />
        {item.max_reached && (
          <div className="absolute inset-x-0 bottom-0 bg-[#0B0B0E]/85 backdrop-blur-sm border-t border-white/10 py-2 text-center">
            <span className="text-xs font-semibold uppercase tracking-widest text-[#9A968E]">
              Распродано
            </span>
          </div>
        )}
      </div>

      <div className="flex-1 flex flex-col p-4 sm:p-5">
        <p className="text-[11px] uppercase tracking-wider text-[#9A968E]">
          <span>{categoryLabel}</span>
          {effectiveLimit !== null ? (
            <>
              {' · '}
              <span
                className={`font-mono tabular-nums ${
                  item.max_reached ? 'text-[#9A968E]' : 'text-[#D4A853]'
                }`}
              >
                {item.owned_quantity} / {effectiveLimit}
              </span>
            </>
          ) : item.owned_quantity > 0 ? (
            <>
              {' · '}
              <span className="font-mono tabular-nums text-[#D4A853]">
                В инвентаре: {item.owned_quantity}
              </span>
            </>
          ) : null}
        </p>

        <h2 className="mt-1.5 font-display text-xl font-semibold text-[#F5F3EE] leading-snug">
          {item.name}
        </h2>

        {hasDescription && (
          <p className="mt-2 text-sm text-[#9A968E] leading-relaxed">{item.description}</p>
        )}

        <div className="mt-auto pt-4 flex items-center justify-between gap-3 border-t border-white/[0.06]">
          <div className="min-w-0">
            <span className="block text-[11px] text-[#9A968E]">Цена</span>
            <span className="inline-flex items-baseline gap-1 font-mono text-lg font-semibold tabular-nums text-[#D4A853]">
              {item.price.toLocaleString('ru-RU')}
              <span className="text-xs font-medium text-[#D4A853]/80">Е</span>
            </span>
          </div>

          <button
            type="button"
            disabled={isDisabled}
            onClick={() => onRequestPurchase(item)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isDisabled
                ? 'bg-white/[0.05] text-[#68655F] border border-white/[0.08] cursor-not-allowed'
                : 'bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] cursor-pointer'
            }`}
          >
            {isPurchasing
              ? 'Покупка...'
              : item.max_reached
              ? 'Распродано'
              : notEnoughCoins
              ? 'Недостаточно Е'
              : 'Купить'}
          </button>
        </div>
      </div>
    </article>
  );
}

function PurchaseConfirmModal({
  item,
  userBalance,
  isPending,
  onCancel,
  onConfirm,
}: {
  item: ShopItemDTO;
  userBalance: number;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPending) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPending, onCancel]);

  const balanceAfter = userBalance - item.price;
  const effectiveLimit = !item.stackable ? 1 : item.max_per_user;
  const categoryLabel = SHOP_ITEM_CATEGORY_LABELS[item.category] ?? 'Предмет';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shop-confirm-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isPending) {
          onCancel();
        }
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#141419]/80 backdrop-blur-xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <h2
            id="shop-confirm-title"
            className="font-display text-xl font-semibold text-[#F5F3EE]"
          >
            Подтверждение покупки
          </h2>
          <button
            type="button"
            disabled={isPending}
            onClick={onCancel}
            aria-label="Закрыть окно подтверждения"
            className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Item preview */}
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-xl overflow-hidden border border-white/10 bg-[#101015] shrink-0">
              <ShopItemThumbnail item={item} />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-[#9A968E]">
                {categoryLabel}
              </p>
              <p className="mt-0.5 font-display text-2xl font-semibold text-[#F5F3EE] truncate">
                {item.name}
              </p>
              {effectiveLimit !== null && (
                <p className="mt-1 text-xs text-[#9A968E]">
                  После покупки:{' '}
                  <span className="font-mono tabular-nums text-[#F5F3EE]">
                    {item.owned_quantity + 1} / {effectiveLimit}
                  </span>
                </p>
              )}
            </div>
          </div>

          {/* Balance breakdown */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0E]/70 p-4 space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-[#9A968E]">Стоимость</span>
              <span className="font-mono font-semibold tabular-nums text-[#D4A853]">
                {item.price.toLocaleString('ru-RU')} Е
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#9A968E]">Текущий баланс</span>
              <span className="font-mono tabular-nums text-[#F5F3EE]">
                {userBalance.toLocaleString('ru-RU')} Е
              </span>
            </div>
            <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between">
              <span className="text-[#9A968E]">Останется после покупки</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  balanceAfter < 0 ? 'text-[#EF4444]' : 'text-[#22C55E]'
                }`}
              >
                {balanceAfter.toLocaleString('ru-RU')} Е
              </span>
            </div>
          </div>
        </div>

        <div className="px-5 py-4 border-t border-white/[0.08] bg-[#0B0B0E]/40 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={isPending}
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-white/12 text-sm font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 disabled:opacity-50 transition-colors cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={isPending || balanceAfter < 0}
            onClick={onConfirm}
            className="px-5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-50 text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer"
          >
            {isPending ? 'Покупка...' : `Купить за ${item.price.toLocaleString('ru-RU')} Е`}
          </button>
        </div>
      </div>
    </div>
  );
}

function InventorySlotGrid({
  items,
  usingItemId,
  onUse,
  onGoToShop,
}: {
  items: UserInventoryItemDTO[];
  usingItemId: string | null;
  onUse: (entry: UserInventoryItemDTO) => void;
  onGoToShop: () => void;
}) {
  const [selectedItemId, setSelectedItemId] = useState<string | null>(
    items[0]?.item_id ?? null
  );

  // Keep selection synced if inventory changes
  const selectedEntry = useMemo(() => {
    if (items.length === 0) return null;
    return items.find((e) => e.item_id === selectedItemId) ?? items[0];
  }, [items, selectedItemId]);

  const totalSlots = Math.max(
    INVENTORY_MIN_SLOTS,
    Math.ceil(items.length / INVENTORY_GRID_COLUMNS) * INVENTORY_GRID_COLUMNS
  );
  const emptySlotCount = Math.max(0, totalSlots - items.length);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Cells Grid */}
      <div className="lg:col-span-8 rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3 mb-4">
          <p className="text-xs text-[#9A968E]">
            Занято ячеек:{' '}
            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE]">
              {items.length}
            </span>{' '}
            <span className="font-mono tabular-nums text-[#68655F]">/ {totalSlots}</span>
          </p>
          {items.length > 0 && (
            <p className="text-xs text-[#9A968E]">Нажмите на ячейку для просмотра</p>
          )}
        </div>

        <div
          role="grid"
          aria-label="Ячейки инвентаря"
          className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3"
        >
          {items.map((entry) => {
            const isSelected = selectedEntry?.item_id === entry.item_id;
            return (
              <button
                key={entry.id}
                type="button"
                role="gridcell"
                aria-selected={isSelected}
                aria-label={`${entry.item.name}, количество ${entry.quantity}`}
                onClick={() => setSelectedItemId(entry.item_id)}
                className={`group relative aspect-square rounded-xl border overflow-hidden bg-[#101015]/55 backdrop-blur-sm text-left transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] ${
                  isSelected
                    ? 'border-[#D4A853] ring-1 ring-[#D4A853]/40 shadow-[0_0_20px_rgba(212,168,83,0.16)]'
                    : 'border-white/15 hover:border-[#D4A853]/50'
                }`}
              >
                <ShopItemThumbnail item={entry.item} hoverZoom />

                {/* Quantity corner readout */}
                <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#0B0B0E]/85 border border-white/12 font-mono text-[11px] font-semibold tabular-nums text-[#D4A853] leading-none">
                  ×{entry.quantity}
                </span>

                {/* Subtle bottom name label inside the cell */}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0B0B0E]/95 via-[#0B0B0E]/70 to-transparent px-2 pt-4 pb-1.5">
                  <span className="block text-[11px] font-medium text-[#F5F3EE] truncate">
                    {entry.item.name}
                  </span>
                </div>
              </button>
            );
          })}

          {Array.from({ length: emptySlotCount }).map((_, idx) => (
            <div
              key={`empty-slot-${idx}`}
              aria-hidden="true"
              className="aspect-square rounded-xl border border-dashed border-white/15 bg-[#0B0B0E]/30 flex items-center justify-center"
            >
              <div className="w-2.5 h-2.5 rounded-sm border border-white/10" />
            </div>
          ))}
        </div>
      </div>

      {/* Selected Item Inspector */}
      <aside className="lg:col-span-4 rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden">
        {selectedEntry ? (
          <>
            <div className="relative aspect-square w-full bg-[#101015]/50 border-b border-white/[0.08]">
              <ShopItemThumbnail item={selectedEntry.item} />
              <div className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-[#0B0B0E]/85 border border-white/12 backdrop-blur-sm font-mono text-xs font-semibold tabular-nums text-[#D4A853]">
                ×{selectedEntry.quantity}
              </div>
            </div>

            <div className="p-5 space-y-3">
              <p className="text-[11px] uppercase tracking-wider text-[#9A968E]">
                <span>
                  {SHOP_ITEM_CATEGORY_LABELS[selectedEntry.item.category] ?? 'Предмет'}
                </span>
                {' · '}
                <span className="font-mono tabular-nums normal-case tracking-normal">
                  {new Date(`${selectedEntry.acquired_at}Z`).toLocaleDateString('ru-RU')}
                </span>
              </p>

              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-2xl font-semibold text-[#F5F3EE]">
                  {selectedEntry.item.name}
                </h2>
                <span className="font-mono text-sm font-semibold tabular-nums text-[#D4A853] shrink-0">
                  {selectedEntry.quantity} шт.
                </span>
              </div>

              {selectedEntry.item.description.trim().length > 0 && (
                <p className="text-sm text-[#9A968E] leading-relaxed">
                  {selectedEntry.item.description}
                </p>
              )}

              {selectedEntry.item.usable && (
                <div className="pt-3 border-t border-white/[0.06]">
                  <button
                    type="button"
                    disabled={usingItemId === selectedEntry.item_id}
                    onClick={() => onUse(selectedEntry)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-60 text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {usingItemId === selectedEntry.item_id
                        ? 'Применение...'
                        : 'Использовать'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="p-8 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-[#9A968E]">
              <Backpack className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-lg font-semibold text-[#F5F3EE]">
                Инвентарь пока пуст
              </h2>
              <p className="text-sm text-[#9A968E]">
                Купленные предметы появятся в ячейках инвентаря.
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToShop}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Перейти в магазин</span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}

export function ShopPage() {
  const { user, updateBalanceLocal } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [confirmItem, setConfirmItem] = useState<ShopItemDTO | null>(null);
  const [purchasingItemId, setPurchasingItemId] = useState<string | null>(null);
  const [usingItemId, setUsingItemId] = useState<string | null>(null);

  const activeTab: ShopTab = searchParams.get('tab') === 'inventory' ? 'inventory' : 'shop';

  const setActiveTab = (nextTab: ShopTab) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === 'inventory') {
      next.set('tab', 'inventory');
    } else {
      next.delete('tab');
    }
    setSearchParams(next, { replace: true });
  };

  const shopItemsQuery = useQuery({
    queryKey: ['shop-items'],
    queryFn: api.listShopItems,
  });

  const inventoryQuery = useQuery({
    queryKey: ['shop-inventory'],
    queryFn: api.listUserInventory,
  });

  const purchaseMutation = useMutation({
    mutationFn: (item: ShopItemDTO) => api.purchaseShopItem(item.id, 1),
    onMutate: (item) => {
      setPurchasingItemId(item.id);
    },
    onSuccess: (res) => {
      setConfirmItem(null);
      updateBalanceLocal(res.coins_balance);
      queryClient.invalidateQueries({ queryKey: ['shop-items'] });
      queryClient.invalidateQueries({ queryKey: ['shop-inventory'] });
      queryClient.invalidateQueries({ queryKey: ['my-transactions'] });
      queryClient.invalidateQueries({ queryKey: ['admin-transactions'] });
      queryClient.invalidateQueries({ queryKey: ['admin-shop-items'] });
      notify(
        `Предмет «${res.item.name}» добавлен в инвентарь (−${res.spent_coins} Е).`,
        'success'
      );
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось завершить покупку.';
      notify(msg, 'error');
    },
    onSettled: () => {
      setPurchasingItemId(null);
    },
  });

  const useMutationHook = useMutation({
    mutationFn: (entry: UserInventoryItemDTO) => api.useInventoryItem(entry.item_id),
    onMutate: (entry) => {
      setUsingItemId(entry.item_id);
    },
    onSuccess: (res) => {
      if (typeof res.coins_balance === 'number') {
        updateBalanceLocal(res.coins_balance);
      }
      queryClient.invalidateQueries({ queryKey: ['shop-items'] });
      queryClient.invalidateQueries({ queryKey: ['shop-inventory'] });
      queryClient.invalidateQueries({ queryKey: ['my-transactions'] });
      notify(res.message, 'success');
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось использовать предмет.';
      notify(msg, 'error');
    },
    onSettled: () => {
      setUsingItemId(null);
    },
  });

  const shopItems = shopItemsQuery.data ?? [];
  const inventoryItems = inventoryQuery.data ?? [];
  const totalOwnedCount = inventoryItems.reduce((sum, entry) => sum + entry.quantity, 0);
  const userBalance = user?.coins_balance ?? 0;

  return (
    <>
      {/* Full-viewport atmospheric backdrop for the Shop («Магазин») page */}
      <div
        aria-hidden="true"
        className="page-backdrop-fixed z-0 pointer-events-none select-none overflow-hidden bg-[#0B0B0E]"
      >
        <img
          src={SHOP_PAGE_BG_URL}
          alt=""
          className="w-full h-full object-contain object-center opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0E]/65 via-[#0B0B0E]/45 to-[#0B0B0E]/85" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_22%,rgba(11,11,14,0.75)_100%)]" />
      </div>

      <div className="relative z-10 space-y-8">
      {/* Header & Balance */}
      <div className="border-b border-white/[0.08] pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
            Магазин
          </h1>
          <p className="mt-1.5 text-sm text-[#9A968E]">
            Покупайте предметы за е-баллы и собирайте свою коллекцию в инвентаре.
          </p>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md px-4 py-3 shrink-0 self-start sm:self-auto">
          <Coins className="w-4 h-4 text-[#D4A853] shrink-0" />
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#9A968E]">Ваш баланс</p>
            <p className="font-mono text-lg font-semibold tabular-nums text-[#D4A853] leading-tight">
              {userBalance.toLocaleString('ru-RU')}{' '}
              <span className="text-xs font-medium text-[#D4A853]/80">Е</span>
            </p>
          </div>
        </div>
      </div>

      {/* Two Tabs: Магазин & Инвентарь */}
      <div
        role="tablist"
        aria-label="Разделы магазина"
        className="inline-flex items-center p-1 rounded-lg bg-[#141419]/30 backdrop-blur-md border border-white/15"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'shop'}
          onClick={() => setActiveTab('shop')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'shop'
              ? 'bg-[#D4A853] text-[#0B0B0E]'
              : 'text-[#9A968E] hover:text-[#F5F3EE]'
          }`}
        >
          <ShoppingBag className="w-4 h-4 shrink-0" />
          <span>Магазин</span>
          <span
            className={`font-mono text-xs tabular-nums ${
              activeTab === 'shop' ? 'text-[#0B0B0E]/75' : 'text-[#68655F]'
            }`}
          >
            ({shopItems.length})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'inventory'}
          onClick={() => setActiveTab('inventory')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'inventory'
              ? 'bg-[#D4A853] text-[#0B0B0E]'
              : 'text-[#9A968E] hover:text-[#F5F3EE]'
          }`}
        >
          <Backpack className="w-4 h-4 shrink-0" />
          <span>Инвентарь</span>
          <span
            className={`font-mono text-xs tabular-nums ${
              activeTab === 'inventory' ? 'text-[#0B0B0E]/75' : 'text-[#68655F]'
            }`}
          >
            ({totalOwnedCount})
          </span>
        </button>
      </div>

      {/* Tab Panel Content */}
      {activeTab === 'shop' ? (
        <section aria-label="Каталог магазина">
          {shopItemsQuery.isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden animate-pulse"
                >
                  <div className="aspect-square bg-white/[0.04]" />
                  <div className="p-5 space-y-3">
                    <div className="h-3 w-28 rounded bg-white/[0.06]" />
                    <div className="h-6 w-36 rounded bg-white/[0.08]" />
                    <div className="pt-4 border-t border-white/[0.06] flex items-center justify-between">
                      <div className="h-6 w-16 rounded bg-white/[0.06]" />
                      <div className="h-9 w-24 rounded-lg bg-white/[0.08]" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : shopItemsQuery.isError ? (
            <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-10 text-center space-y-3">
              <p className="text-sm text-[#FCA5A5]">Не удалось загрузить каталог магазина.</p>
              <button
                type="button"
                onClick={() => shopItemsQuery.refetch()}
                className="px-4 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853]/50 transition-colors cursor-pointer"
              >
                Попробовать снова
              </button>
            </div>
          ) : shopItems.length === 0 ? (
            <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-12 text-center">
              <p className="text-sm text-[#9A968E]">В магазине пока нет доступных предметов.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {shopItems.map((item) => (
                <ShopCatalogCard
                  key={item.id}
                  item={item}
                  userBalance={userBalance}
                  isPurchasing={purchasingItemId === item.id}
                  onRequestPurchase={(target) => setConfirmItem(target)}
                />
              ))}
            </div>
          )}
        </section>
      ) : (
        <section aria-label="Инвентарь пользователя">
          {inventoryQuery.isLoading ? (
            <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-5">
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3 animate-pulse">
                {Array.from({ length: INVENTORY_MIN_SLOTS }).map((_, idx) => (
                  <div key={idx} className="aspect-square rounded-xl bg-white/[0.04]" />
                ))}
              </div>
            </div>
          ) : inventoryQuery.isError ? (
            <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-10 text-center space-y-3">
              <p className="text-sm text-[#FCA5A5]">Не удалось загрузить инвентарь.</p>
              <button
                type="button"
                onClick={() => inventoryQuery.refetch()}
                className="px-4 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853]/50 transition-colors cursor-pointer"
              >
                Попробовать снова
              </button>
            </div>
          ) : (
            <InventorySlotGrid
              items={inventoryItems}
              usingItemId={usingItemId}
              onUse={(target) => useMutationHook.mutate(target)}
              onGoToShop={() => setActiveTab('shop')}
            />
          )}
        </section>
      )}

      {/* Purchase Confirmation Modal */}
      {confirmItem && (
        <PurchaseConfirmModal
          item={confirmItem}
          userBalance={userBalance}
          isPending={purchaseMutation.isPending}
          onCancel={() => setConfirmItem(null)}
          onConfirm={() => purchaseMutation.mutate(confirmItem)}
        />
      )}
      </div>
    </>
  );
}
