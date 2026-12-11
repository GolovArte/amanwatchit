import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  Backpack,
  Check,
  Coins,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../api/client';
import { useToast } from '../../components/Layout';
import { useAuth } from '../../hooks/useAuth';
import {
  SHOP_ITEM_CATEGORY_LABELS,
  type InventoryPassiveBonusStatusDTO,
  type ShopItemDTO,
  type UserInventoryItemDTO,
} from '../../types';
import { AdminShopPanel } from '../admin/AdminShopPanel';
import { CreateTradeModal, SellItemModal, ShopItemThumb } from './ShopActionModals';
import { ShopTradesPanel } from './ShopTradesPanel';

type ShopTab = 'shop' | 'inventory' | 'trades' | 'admin';

const SHOP_PAGE_BG_URL = '/assets/aistudio/HY-0eIeWoAIBwmn_472bca50.jpg';
const INVENTORY_GRID_COLUMNS = 6;
const INVENTORY_MIN_SLOTS = 12;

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
  const isSoldOut = item.max_reached || item.stock_sold_out;
  const notEnoughCoins = !isSoldOut && userBalance < item.price;
  const isDisabled = isPurchasing || isSoldOut || notEnoughCoins;
  const categoryLabel = SHOP_ITEM_CATEGORY_LABELS[item.category] ?? 'Предмет';
  const effectiveLimit = !item.stackable ? 1 : item.max_per_user;

  const perkParts: string[] = [];
  if (item.daily_passive_bonus > 0) {
    perkParts.push(`+${item.daily_passive_bonus} Е/день`);
  }
  if (item.sellable) {
    perkParts.push(`продажа ${item.sell_price} Е`);
  }
  if (item.tradable) {
    perkParts.push('обмен');
  }

  return (
    <article
      className={`group flex flex-col rounded-xl border bg-[#141419]/30 backdrop-blur-md overflow-hidden transition-all duration-200 ${
        isSoldOut
          ? 'border-white/10'
          : 'border-white/15 hover:-translate-y-0.5 hover:bg-[#141419]/45 hover:border-[#D4A853]/45 hover:shadow-[0_12px_32px_rgba(0,0,0,0.45)]'
      }`}
    >
      <div className="relative aspect-square w-full overflow-hidden bg-[#101015]/50 border-b border-white/[0.08]">
        <ShopItemThumb
          item={item}
          dimmed={isSoldOut}
          hoverZoom={!isSoldOut}
        />
        {isSoldOut && (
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
          {item.stock_remaining !== null && (
            <>
              {' · '}
              <span
                className={`font-mono tabular-nums ${
                  item.stock_sold_out ? 'text-[#9A968E]' : 'text-[#F5F3EE]'
                }`}
              >
                {item.stock_sold_out
                  ? 'В наличии: 0'
                  : `Осталось: ${item.stock_remaining} шт.`}
              </span>
            </>
          )}
        </p>

        <h2 className="mt-1.5 font-display text-xl font-semibold text-[#F5F3EE] leading-snug">
          {item.name}
        </h2>

        {hasDescription && (
          <p className="mt-2 text-sm text-[#9A968E] leading-relaxed">{item.description}</p>
        )}

        {perkParts.length > 0 && (
          <p className="mt-2 text-xs text-[#C7C2B8]">
            {perkParts.map((part, idx) => (
              <span key={part}>
                {idx > 0 && <span className="text-[#68655F]"> · </span>}
                <span
                  className={
                    idx === 0 && item.daily_passive_bonus > 0
                      ? 'font-mono tabular-nums text-[#22C55E]'
                      : ''
                  }
                >
                  {part}
                </span>
              </span>
            ))}
          </p>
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
              : isSoldOut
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
              <ShopItemThumb item={item} />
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
              {item.stock_remaining !== null && (
                <p className="mt-0.5 text-xs text-[#9A968E]">
                  В магазине:{' '}
                  <span className="font-mono tabular-nums text-[#F5F3EE]">
                    {item.stock_remaining} шт.
                  </span>
                </p>
              )}
              {item.daily_passive_bonus > 0 && (
                <p className="mt-0.5 text-xs text-[#22C55E] font-mono tabular-nums">
                  Пассивный доход: +{item.daily_passive_bonus} Е/день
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
            disabled={isPending || balanceAfter < 0 || item.stock_sold_out || item.max_reached}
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

function PassiveBonusBar({
  status,
  isClaiming,
  onClaim,
}: {
  status: InventoryPassiveBonusStatusDTO | undefined;
  isClaiming: boolean;
  onClaim: () => void;
}) {
  if (!status || (status.total_daily_bonus <= 0 && !status.claimed_today)) {
    return null;
  }

  return (
    <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h2 className="text-sm font-semibold text-[#F5F3EE]">
            Пассивный ежедневный доход инвентаря
          </h2>
          <span className="font-mono text-sm font-semibold tabular-nums text-[#22C55E]">
            +{status.total_daily_bonus.toLocaleString('ru-RU')} Е / день
          </span>
        </div>
        {status.breakdown.length > 0 && (
          <p className="text-xs text-[#9A968E]">
            {status.breakdown.map((b, idx) => (
              <span key={b.item_id}>
                {idx > 0 && ' · '}
                {b.item_name} ×{b.quantity} (+{b.subtotal} Е)
              </span>
            ))}
          </p>
        )}
      </div>

      <div className="shrink-0">
        {status.claimed_today ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#22C55E] whitespace-nowrap">
            <Check className="w-4 h-4 shrink-0" />
            <span>
              Сегодня получено:{' '}
              <strong className="font-mono tabular-nums">
                +{status.claimed_amount_today.toLocaleString('ru-RU')} Е
              </strong>
            </span>
          </span>
        ) : (
          <button
            type="button"
            disabled={isClaiming || status.total_daily_bonus <= 0}
            onClick={onClaim}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-50 text-[#0B0B0E] text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Coins className="w-4 h-4 shrink-0" />
            <span>
              {isClaiming
                ? 'Начисление...'
                : `Забрать +${status.total_daily_bonus.toLocaleString('ru-RU')} Е`}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

function InventorySlotGrid({
  items,
  usingItemId,
  onUse,
  onRequestSell,
  onRequestTrade,
  onGoToShop,
}: {
  items: UserInventoryItemDTO[];
  usingItemId: string | null;
  onUse: (entry: UserInventoryItemDTO) => void;
  onRequestSell: (entry: UserInventoryItemDTO) => void;
  onRequestTrade: (entry: UserInventoryItemDTO) => void;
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

  const selectedAvailable = selectedEntry
    ? Math.max(0, selectedEntry.quantity - (selectedEntry.locked_quantity ?? 0))
    : 0;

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
            <p className="text-xs text-[#9A968E]">Нажмите на ячейку для управления</p>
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
                <ShopItemThumb item={entry.item} hoverZoom />

                {/* Quantity corner readout */}
                <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#0B0B0E]/85 border border-white/12 font-mono text-[11px] font-semibold tabular-nums text-[#D4A853] leading-none">
                  ×{entry.quantity}
                </span>

                {/* Passive income subtle corner readout when > 0 */}
                {entry.item.daily_passive_bonus > 0 && (
                  <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#0B0B0E]/85 border border-[#22C55E]/30 font-mono text-[10px] font-semibold tabular-nums text-[#22C55E] leading-none">
                    +{entry.item.daily_passive_bonus * entry.quantity}Е
                  </span>
                )}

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
              <ShopItemThumb item={selectedEntry.item} />
              <div className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-[#0B0B0E]/85 border border-white/12 backdrop-blur-sm font-mono text-xs font-semibold tabular-nums text-[#D4A853]">
                ×{selectedEntry.quantity}
              </div>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#9A968E]">
                  <span>
                    {SHOP_ITEM_CATEGORY_LABELS[selectedEntry.item.category] ?? 'Предмет'}
                  </span>
                  {' · '}
                  <span className="font-mono tabular-nums normal-case tracking-normal">
                    {new Date(`${selectedEntry.acquired_at}Z`).toLocaleDateString('ru-RU')}
                  </span>
                </p>

                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <h2 className="font-display text-2xl font-semibold text-[#F5F3EE]">
                    {selectedEntry.item.name}
                  </h2>
                  <span className="font-mono text-sm font-semibold tabular-nums text-[#D4A853] shrink-0">
                    {selectedEntry.quantity} шт.
                  </span>
                </div>

                {selectedEntry.item.description.trim().length > 0 && (
                  <p className="mt-2 text-sm text-[#9A968E] leading-relaxed">
                    {selectedEntry.item.description}
                  </p>
                )}
              </div>

              {/* Clean key-value item properties */}
              <div className="pt-3 border-t border-white/[0.08] space-y-2 text-xs">
                {selectedEntry.locked_quantity > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#9A968E]">В активных обменах</span>
                    <span className="font-mono tabular-nums text-[#D4A853]">
                      {selectedEntry.locked_quantity} шт. (свободно {selectedAvailable})
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#9A968E]">Пассивный доход</span>
                  {selectedEntry.item.daily_passive_bonus > 0 ? (
                    <span className="font-mono font-semibold tabular-nums text-[#22C55E]">
                      +{selectedEntry.item.daily_passive_bonus * selectedEntry.quantity} Е/день
                      {selectedEntry.quantity > 1 && (
                        <span className="font-normal text-[#9A968E]">
                          {' '}
                          ({selectedEntry.item.daily_passive_bonus}/шт.)
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="text-[#68655F]">Нет</span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#9A968E]">Продажа</span>
                  {selectedEntry.item.sellable ? (
                    <span className="font-mono font-semibold tabular-nums text-[#F5F3EE]">
                      {selectedEntry.item.sell_price.toLocaleString('ru-RU')} Е / шт.
                    </span>
                  ) : (
                    <span className="text-[#68655F]">Отключена</span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#9A968E]">Обмен с игроками</span>
                  <span
                    className={
                      selectedEntry.item.tradable ? 'text-[#F5F3EE] font-medium' : 'text-[#68655F]'
                    }
                  >
                    {selectedEntry.item.tradable ? 'Доступен' : 'Отключён'}
                  </span>
                </div>
              </div>

              {/* Actions */}
              {(selectedEntry.item.usable ||
                selectedEntry.item.sellable ||
                selectedEntry.item.tradable) && (
                <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
                  {selectedEntry.item.usable && (
                    <button
                      type="button"
                      disabled={usingItemId === selectedEntry.item_id || selectedAvailable < 1}
                      onClick={() => onUse(selectedEntry)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-50 text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>
                        {usingItemId === selectedEntry.item_id
                          ? 'Применение...'
                          : 'Использовать'}
                      </span>
                    </button>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedEntry.item.sellable && (
                      <button
                        type="button"
                        disabled={selectedAvailable < 1}
                        onClick={() => onRequestSell(selectedEntry)}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#D4A853]/45 bg-[#D4A853]/12 hover:bg-[#D4A853]/20 hover:border-[#D4A853] disabled:opacity-45 text-[#D4A853] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Coins className="w-3.5 h-3.5 shrink-0" />
                        <span>Продать ({selectedEntry.item.sell_price} Е)</span>
                      </button>
                    )}

                    {selectedEntry.item.tradable && (
                      <button
                        type="button"
                        disabled={selectedAvailable < 1}
                        onClick={() => onRequestTrade(selectedEntry)}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-white/15 bg-[#0B0B0E]/45 hover:border-white/30 hover:text-[#F5F3EE] disabled:opacity-45 text-[#F5F3EE] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5 shrink-0 text-[#D4A853]" />
                        <span>Обменять</span>
                      </button>
                    )}
                  </div>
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
  const [sellEntry, setSellEntry] = useState<UserInventoryItemDTO | null>(null);
  const [tradeModalOpen, setTradeModalOpen] = useState(false);
  const [tradeInitialItemId, setTradeInitialItemId] = useState<string | null>(null);
  const [purchasingItemId, setPurchasingItemId] = useState<string | null>(null);
  const [usingItemId, setUsingItemId] = useState<string | null>(null);
  const [busyTradeId, setBusyTradeId] = useState<number | null>(null);

  const isAdmin = user?.role === 'admin';
  const rawTab = searchParams.get('tab');
  const activeTab: ShopTab =
    rawTab === 'inventory'
      ? 'inventory'
      : rawTab === 'trades'
        ? 'trades'
        : rawTab === 'admin' && isAdmin
          ? 'admin'
          : 'shop';

  const setActiveTab = (nextTab: ShopTab) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === 'shop') {
      next.delete('tab');
    } else {
      next.set('tab', nextTab);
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

  const passiveBonusQuery = useQuery({
    queryKey: ['shop-passive-bonus'],
    queryFn: api.getInventoryPassiveBonusStatus,
  });

  const tradesQuery = useQuery({
    queryKey: ['shop-trades'],
    queryFn: api.listUserTrades,
  });

  const tradePartnersQuery = useQuery({
    queryKey: ['shop-trade-partners'],
    queryFn: api.listTradePartners,
    enabled: tradeModalOpen || activeTab === 'trades',
  });

  const invalidateShopState = () => {
    queryClient.invalidateQueries({ queryKey: ['shop-items'] });
    queryClient.invalidateQueries({ queryKey: ['shop-inventory'] });
    queryClient.invalidateQueries({ queryKey: ['shop-passive-bonus'] });
    queryClient.invalidateQueries({ queryKey: ['shop-trades'] });
    queryClient.invalidateQueries({ queryKey: ['shop-trade-partners'] });
    queryClient.invalidateQueries({ queryKey: ['my-transactions'] });
    queryClient.invalidateQueries({ queryKey: ['admin-transactions'] });
    queryClient.invalidateQueries({ queryKey: ['admin-shop-items'] });
  };

  const purchaseMutation = useMutation({
    mutationFn: (item: ShopItemDTO) => api.purchaseShopItem(item.id, 1),
    onMutate: (item) => {
      setPurchasingItemId(item.id);
    },
    onSuccess: (res) => {
      setConfirmItem(null);
      updateBalanceLocal(res.coins_balance);
      invalidateShopState();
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

  const sellMutation = useMutation({
    mutationFn: ({ itemId, quantity }: { itemId: string; quantity: number }) =>
      api.sellInventoryItem(itemId, quantity),
    onSuccess: (res) => {
      setSellEntry(null);
      updateBalanceLocal(res.coins_balance);
      invalidateShopState();
      notify(
        `Продано «${res.item_name}» ×${res.sold_quantity} за +${res.earned_coins} Е.`,
        'success'
      );
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось продать предмет.';
      notify(msg, 'error');
    },
  });

  const claimPassiveMutation = useMutation({
    mutationFn: api.claimInventoryPassiveBonus,
    onSuccess: (res) => {
      updateBalanceLocal(res.coins_balance);
      invalidateShopState();
      if (res.granted) {
        notify(`Пассивный ежедневный бонус получен: +${res.amount} Е.`, 'success');
      } else {
        notify('Пассивный бонус за сегодня уже получен.', 'info');
      }
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось получить пассивный бонус.';
      notify(msg, 'error');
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
      invalidateShopState();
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

  const createTradeMutation = useMutation({
    mutationFn: api.createItemTrade,
    onSuccess: (trade) => {
      setTradeModalOpen(false);
      setTradeInitialItemId(null);
      invalidateShopState();
      notify(`Предложение обмена отправлено участнику ${trade.recipient_username}.`, 'success');
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось отправить предложение обмена.';
      notify(msg, 'error');
    },
  });

  const acceptTradeMutation = useMutation({
    mutationFn: (tradeId: number) => api.acceptItemTrade(tradeId),
    onMutate: (tradeId) => setBusyTradeId(tradeId),
    onSuccess: (trade) => {
      invalidateShopState();
      notify(`Обмен с ${trade.sender_username} успешно завершён!`, 'success');
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось принять обмен.';
      notify(msg, 'error');
    },
    onSettled: () => setBusyTradeId(null),
  });

  const rejectTradeMutation = useMutation({
    mutationFn: (tradeId: number) => api.rejectItemTrade(tradeId),
    onMutate: (tradeId) => setBusyTradeId(tradeId),
    onSuccess: () => {
      invalidateShopState();
      notify('Предложение обмена отклонено.', 'info');
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось отклонить обмен.';
      notify(msg, 'error');
    },
    onSettled: () => setBusyTradeId(null),
  });

  const cancelTradeMutation = useMutation({
    mutationFn: (tradeId: number) => api.cancelItemTrade(tradeId),
    onMutate: (tradeId) => setBusyTradeId(tradeId),
    onSuccess: () => {
      invalidateShopState();
      notify('Предложение обмена отменено, предметы снова свободны.', 'info');
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось отменить обмен.';
      notify(msg, 'error');
    },
    onSettled: () => setBusyTradeId(null),
  });

  const shopItems = shopItemsQuery.data ?? [];
  const inventoryItems = inventoryQuery.data ?? [];
  const trades = tradesQuery.data ?? [];
  const totalOwnedCount = inventoryItems.reduce((sum, entry) => sum + entry.quantity, 0);
  const userBalance = user?.coins_balance ?? 0;
  const currentUserId = user?.id ?? 0;

  const incomingPendingCount = useMemo(
    () => trades.filter((t) => t.status === 'pending' && t.recipient_id === currentUserId).length,
    [trades, currentUserId]
  );

  const canCreateTrade = useMemo(
    () =>
      inventoryItems.some(
        (e) => e.item.tradable && e.quantity - (e.locked_quantity ?? 0) > 0
      ),
    [inventoryItems]
  );

  const openTradeForItem = (entry?: UserInventoryItemDTO) => {
    setTradeInitialItemId(entry?.item_id ?? null);
    setTradeModalOpen(true);
  };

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
              Покупайте и продавайте предметы, получайте пассивный доход и обменивайтесь с
              участниками клуба.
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

        {/* Tabs row + dedicated Admin Shop Management button */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Разделы магазина"
            className="inline-flex flex-wrap items-center p-1 rounded-lg bg-[#141419]/30 backdrop-blur-md border border-white/15"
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

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'trades'}
              onClick={() => setActiveTab('trades')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'trades'
                  ? 'bg-[#D4A853] text-[#0B0B0E]'
                  : 'text-[#9A968E] hover:text-[#F5F3EE]'
              }`}
            >
              <ArrowLeftRight className="w-4 h-4 shrink-0" />
              <span>Обмены</span>
              {incomingPendingCount > 0 ? (
                <span
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    activeTab === 'trades' ? 'text-[#0B0B0E]' : 'text-[#D4A853]'
                  }`}
                >
                  ({incomingPendingCount})
                </span>
              ) : (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    activeTab === 'trades' ? 'text-[#0B0B0E]/75' : 'text-[#68655F]'
                  }`}
                >
                  ({trades.filter((t) => t.status === 'pending').length})
                </span>
              )}
            </button>
          </div>

          {isAdmin && (
            <button
              type="button"
              aria-pressed={activeTab === 'admin'}
              onClick={() => setActiveTab(activeTab === 'admin' ? 'shop' : 'admin')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer backdrop-blur-md ${
                activeTab === 'admin'
                  ? 'bg-[#D4A853] border-[#D4A853] text-[#0B0B0E]'
                  : 'bg-[#141419]/35 border-[#D4A853]/40 text-[#D4A853] hover:bg-[#D4A853]/15 hover:border-[#D4A853]'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span>Управление магазином</span>
            </button>
          )}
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
        ) : activeTab === 'inventory' ? (
          <section aria-label="Инвентарь пользователя" className="space-y-6">
            <PassiveBonusBar
              status={passiveBonusQuery.data}
              isClaiming={claimPassiveMutation.isPending}
              onClaim={() => claimPassiveMutation.mutate()}
            />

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
                onRequestSell={(target) => setSellEntry(target)}
                onRequestTrade={(target) => openTradeForItem(target)}
                onGoToShop={() => setActiveTab('shop')}
              />
            )}
          </section>
        ) : activeTab === 'admin' && isAdmin ? (
          <AdminShopPanel />
        ) : (
          <section aria-label="Обмен предметами">
            <ShopTradesPanel
              trades={trades}
              currentUserId={currentUserId}
              canCreateTrade={canCreateTrade}
              busyTradeId={busyTradeId}
              isLoading={tradesQuery.isLoading}
              isError={tradesQuery.isError}
              onRetry={() => tradesQuery.refetch()}
              onOpenCreate={() => openTradeForItem()}
              onAccept={(tradeId) => acceptTradeMutation.mutate(tradeId)}
              onReject={(tradeId) => rejectTradeMutation.mutate(tradeId)}
              onCancel={(tradeId) => cancelTradeMutation.mutate(tradeId)}
            />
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

        {/* Sell Confirmation Modal */}
        {sellEntry && (
          <SellItemModal
            entry={sellEntry}
            userBalance={userBalance}
            isPending={sellMutation.isPending}
            onCancel={() => setSellEntry(null)}
            onConfirm={(qty) =>
              sellMutation.mutate({ itemId: sellEntry.item_id, quantity: qty })
            }
          />
        )}

        {/* Create Trade Modal */}
        {tradeModalOpen && (
          <CreateTradeModal
            inventoryItems={inventoryItems}
            partners={tradePartnersQuery.data ?? []}
            initialOfferedItemId={tradeInitialItemId}
            isPending={createTradeMutation.isPending}
            onCancel={() => {
              setTradeModalOpen(false);
              setTradeInitialItemId(null);
            }}
            onSubmit={(payload) => createTradeMutation.mutate(payload)}
          />
        )}
      </div>
    </>
  );
}
