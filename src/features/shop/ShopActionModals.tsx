import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Coins, Gift, Minus, Package, Plus, X } from 'lucide-react';
import {
  SHOP_ITEM_CATEGORY_LABELS,
  type ShopItemDefinition,
  type TradePartnerDTO,
  type UserInventoryItemDTO,
} from '../../types';
import { useBackdropClose } from '../../hooks/useBackdropClose';
import { resolveShopItemIconUrl } from './shopItemIcons';
import { ShopModalMascotPerch } from './ShopModalMascotPerch';

export function ShopItemThumb({
  item,
  dimmed = false,
  hoverZoom = false,
  fit = 'cover',
}: {
  item: Pick<ShopItemDefinition, 'name' | 'icon_key' | 'icon_url'>;
  dimmed?: boolean;
  hoverZoom?: boolean;
  fit?: 'cover' | 'natural';
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = resolveShopItemIconUrl(item.icon_key, item.icon_url);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={item.name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${
          fit === 'natural' ? 'w-full h-auto block' : 'w-full h-full object-cover'
        } transition-transform duration-300 ease-out ${
          hoverZoom ? 'group-hover:scale-[1.03]' : ''
        } ${dimmed ? 'opacity-65 grayscale-[25%]' : ''}`}
      />
    );
  }

  return (
    <div
      className={`${
        fit === 'natural' ? 'aspect-square w-full' : 'w-full h-full'
      } flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#1B1B24] via-[#13131A] to-[#0D0D12] text-[#68655F]`}
    >
      <Package className="w-7 h-7 text-[#D4A853]/50" />
      <span className="font-display text-xs text-[#9A968E] px-2 truncate max-w-full">
        {item.name}
      </span>
    </div>
  );
}

export function SellItemModal({
  entry,
  userBalance,
  isPending,
  onCancel,
  onConfirm,
}: {
  entry: UserInventoryItemDTO;
  userBalance: number;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: (quantity: number) => void;
}) {
  const availableQuantity = Math.max(0, entry.quantity - (entry.locked_quantity ?? 0));
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    setQuantity((prev) => Math.min(Math.max(1, prev), Math.max(1, availableQuantity)));
  }, [availableQuantity]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPending) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPending, onCancel]);

  const payout = entry.item.sell_price * quantity;
  const balanceAfter = userBalance + payout;
  const categoryLabel = SHOP_ITEM_CATEGORY_LABELS[entry.item.category] ?? 'Предмет';

  const backdropClose = useBackdropClose(onCancel, isPending);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shop-sell-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      {...backdropClose}
    >
      <div className="w-full max-w-md">
        <ShopModalMascotPerch
          mode="sell"
          itemName={entry.item.name}
          coinsAmount={payout}
        />
        <div className="w-full rounded-2xl border border-white/15 bg-[#141419]/85 backdrop-blur-xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <h2 id="shop-sell-title" className="font-display text-xl font-semibold text-[#F5F3EE]">
            Продажа предмета
          </h2>
          <button
            type="button"
            disabled={isPending}
            onClick={onCancel}
            aria-label="Закрыть окно продажи"
            className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-xl overflow-hidden border border-white/10 bg-[#101015] shrink-0">
              <ShopItemThumb item={entry.item} />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-[#9A968E]">
                {categoryLabel}
              </p>
              <p className="mt-0.5 font-display text-xl font-semibold text-[#F5F3EE] truncate">
                {entry.item.name}
              </p>
              <p className="mt-1 text-xs text-[#9A968E]">
                Доступно к продаже:{' '}
                <span className="font-mono tabular-nums text-[#F5F3EE]">
                  {availableQuantity} шт.
                </span>
                {entry.locked_quantity > 0 && (
                  <span className="text-[#68655F]">
                    {' '}
                    (в обмене: {entry.locked_quantity})
                  </span>
                )}
              </p>
            </div>
          </div>

          {/* Quantity selector */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-[#9A968E]">Количество</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isPending || quantity <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Уменьшить количество"
                className="w-9 h-9 rounded-lg border border-white/15 bg-[#0B0B0E]/60 text-[#F5F3EE] hover:border-[#D4A853]/50 disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-10 text-center font-mono text-base font-semibold tabular-nums text-[#F5F3EE]">
                {quantity}
              </span>
              <button
                type="button"
                disabled={isPending || quantity >= availableQuantity}
                onClick={() => setQuantity((q) => Math.min(availableQuantity, q + 1))}
                aria-label="Увеличить количество"
                className="w-9 h-9 rounded-lg border border-white/15 bg-[#0B0B0E]/60 text-[#F5F3EE] hover:border-[#D4A853]/50 disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
              {availableQuantity > 1 && (
                <button
                  type="button"
                  disabled={isPending || quantity === availableQuantity}
                  onClick={() => setQuantity(availableQuantity)}
                  className="px-2.5 h-9 rounded-lg border border-white/15 bg-[#0B0B0E]/60 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/30 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Всё ({availableQuantity})
                </button>
              )}
            </div>
          </div>

          {/* Payout summary */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0E]/70 p-4 space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-[#9A968E]">Цена за 1 шт.</span>
              <span className="font-mono tabular-nums text-[#F5F3EE]">
                {entry.item.sell_price.toLocaleString('ru-RU')} Е
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#9A968E]">Вы получите</span>
              <span className="font-mono font-semibold tabular-nums text-[#22C55E]">
                +{payout.toLocaleString('ru-RU')} Е
              </span>
            </div>
            <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between">
              <span className="text-[#9A968E]">Баланс после продажи</span>
              <span className="font-mono font-semibold tabular-nums text-[#D4A853]">
                {balanceAfter.toLocaleString('ru-RU')} Е
              </span>
            </div>
          </div>

          {entry.item.daily_passive_bonus > 0 && (
            <p className="text-xs text-[#9A968E] leading-relaxed">
              Обратите внимание: каждый экземпляр приносит пассивный доход{' '}
              <span className="font-mono tabular-nums text-[#D4A853]">
                +{entry.item.daily_passive_bonus} Е/день
              </span>
              . После продажи доход уменьшится на{' '}
              <span className="font-mono tabular-nums text-[#F5F3EE]">
                {entry.item.daily_passive_bonus * quantity} Е/день
              </span>
              .
            </p>
          )}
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
            disabled={isPending || availableQuantity < 1}
            onClick={() => onConfirm(quantity)}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-50 text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer"
          >
            <Coins className="w-4 h-4 shrink-0" />
            <span>
              {isPending ? 'Продажа...' : `Продать за +${payout.toLocaleString('ru-RU')} Е`}
            </span>
          </button>
        </div>
        </div>
      </div>
    </div>
  );
}

type TradeOfferMode = 'item' | 'coins' | 'both';
type TradeRequestMode = 'item' | 'coins' | 'both' | 'gift';

export function CreateTradeModal({
  inventoryItems,
  partners,
  userBalance,
  lockedOutgoingCoins = 0,
  initialOfferedItemId,
  initialRecipientId,
  initialRequestedItemId,
  isPending,
  onCancel,
  onSubmit,
}: {
  inventoryItems: UserInventoryItemDTO[];
  partners: TradePartnerDTO[];
  userBalance: number;
  lockedOutgoingCoins?: number;
  initialOfferedItemId?: string | null;
  initialRecipientId?: number | null;
  initialRequestedItemId?: string | null;
  isPending: boolean;
  onCancel: () => void;
  onSubmit: (payload: {
    recipient_user_id: number;
    offered_item_id?: string | null;
    offered_quantity?: number;
    offered_coins?: number;
    requested_item_id?: string | null;
    requested_quantity?: number;
    requested_coins?: number;
    note?: string;
  }) => void;
}) {
  const tradableOwned = useMemo(
    () =>
      inventoryItems.filter(
        (e) => e.item.tradable && e.quantity - (e.locked_quantity ?? 0) > 0
      ),
    [inventoryItems]
  );

  const availableCoins = Math.max(0, userBalance - lockedOutgoingCoins);
  const hasTradableItems = tradableOwned.length > 0;
  const hasAvailableCoins = availableCoins > 0;

  const [offerMode, setOfferMode] = useState<TradeOfferMode>(() => {
    if (initialOfferedItemId && tradableOwned.some((e) => e.item_id === initialOfferedItemId)) {
      return 'item';
    }
    if (tradableOwned.length > 0) return 'item';
    return 'coins';
  });

  const [offeredItemId, setOfferedItemId] = useState<string>(() => {
    if (initialOfferedItemId && tradableOwned.some((e) => e.item_id === initialOfferedItemId)) {
      return initialOfferedItemId;
    }
    return tradableOwned[0]?.item_id ?? '';
  });
  const [offeredQty, setOfferedQty] = useState(1);
  const [offeredCoinsInput, setOfferedCoinsInput] = useState<string>(() =>
    availableCoins > 0 ? String(Math.min(10, availableCoins)) : ''
  );

  const [recipientId, setRecipientId] = useState<string>(() => {
    if (initialRecipientId && partners.some((p) => p.id === initialRecipientId)) {
      return String(initialRecipientId);
    }
    return partners[0] ? String(partners[0].id) : '';
  });

  const [requestMode, setRequestMode] = useState<TradeRequestMode>(() => {
    if (initialRequestedItemId) return 'item';
    if (tradableOwned.length === 0) return 'item';
    return 'item';
  });

  const [requestedItemId, setRequestedItemId] = useState<string>(() => {
    if (!initialRecipientId || !initialRequestedItemId) return '';
    const partner = partners.find((p) => p.id === initialRecipientId);
    return partner?.tradable_items.some((item) => item.item_id === initialRequestedItemId)
      ? initialRequestedItemId
      : '';
  });
  const [requestedQty, setRequestedQty] = useState(1);
  const [requestedCoinsInput, setRequestedCoinsInput] = useState<string>('10');
  const [note, setNote] = useState('');

  // Ensure offerMode stays valid if inventory/coins change
  useEffect(() => {
    if (!hasTradableItems && (offerMode === 'item' || offerMode === 'both')) {
      setOfferMode('coins');
    } else if (!hasAvailableCoins && (offerMode === 'coins' || offerMode === 'both')) {
      if (hasTradableItems) setOfferMode('item');
    }
  }, [hasTradableItems, hasAvailableCoins, offerMode]);

  // When offering coins (alone or with item), the counterpart must be an item (no coins on both sides, no raw coin gift)
  useEffect(() => {
    if ((offerMode === 'coins' || offerMode === 'both') && requestMode !== 'item') {
      setRequestMode('item');
    }
  }, [offerMode, requestMode]);

  // Sync recipient & requested item once partners finish loading if opened with pre-selected partner
  useEffect(() => {
    if (partners.length === 0) return;
    if (recipientId && partners.some((p) => String(p.id) === recipientId)) return;
    const preferred =
      initialRecipientId && partners.some((p) => p.id === initialRecipientId)
        ? partners.find((p) => p.id === initialRecipientId)!
        : partners[0];
    setRecipientId(String(preferred.id));
    if (
      initialRecipientId &&
      preferred.id === initialRecipientId &&
      initialRequestedItemId &&
      preferred.tradable_items.some((item) => item.item_id === initialRequestedItemId)
    ) {
      setRequestedItemId(initialRequestedItemId);
      setRequestMode('item');
    }
  }, [partners, recipientId, initialRecipientId, initialRequestedItemId]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPending) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPending, onCancel]);

  const includeOfferedItem = offerMode === 'item' || offerMode === 'both';
  const includeOfferedCoins = offerMode === 'coins' || offerMode === 'both';
  const includeRequestedItem = requestMode === 'item' || requestMode === 'both';
  const includeRequestedCoins = requestMode === 'coins' || requestMode === 'both';

  const selectedOffered = useMemo(
    () =>
      includeOfferedItem
        ? tradableOwned.find((e) => e.item_id === offeredItemId) ?? null
        : null,
    [includeOfferedItem, tradableOwned, offeredItemId]
  );

  const maxOfferedQty = selectedOffered
    ? Math.max(1, selectedOffered.quantity - (selectedOffered.locked_quantity ?? 0))
    : 1;

  useEffect(() => {
    setOfferedQty((q) => Math.min(Math.max(1, q), maxOfferedQty));
  }, [maxOfferedQty]);

  const selectedPartner = useMemo(
    () => partners.find((p) => String(p.id) === recipientId) ?? null,
    [partners, recipientId]
  );

  // Auto-select partner's first tradable item when requesting an item and none is chosen yet
  useEffect(() => {
    if (!selectedPartner) return;
    const items = selectedPartner.tradable_items;
    if (requestedItemId && !items.some((it) => it.item_id === requestedItemId)) {
      setRequestedItemId(items[0]?.item_id ?? '');
      setRequestedQty(1);
    } else if (includeRequestedItem && !requestedItemId && items.length > 0) {
      setRequestedItemId(items[0].item_id);
      setRequestedQty(1);
    }
  }, [selectedPartner, requestedItemId, includeRequestedItem]);

  const selectedRequested = useMemo(
    () =>
      includeRequestedItem
        ? selectedPartner?.tradable_items.find((item) => item.item_id === requestedItemId) ?? null
        : null,
    [includeRequestedItem, selectedPartner, requestedItemId]
  );

  const maxRequestedQty = selectedRequested
    ? Math.max(1, selectedRequested.available_quantity)
    : 1;

  useEffect(() => {
    setRequestedQty((q) => Math.min(Math.max(1, q), maxRequestedQty));
  }, [maxRequestedQty]);

  const parseStrictPositiveInt = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const num = Number(trimmed);
    return Number.isSafeInteger(num) && num > 0 ? num : null;
  };

  const parsedOfferedCoins = includeOfferedCoins ? parseStrictPositiveInt(offeredCoinsInput) : null;
  const effectiveOfferedCoins = includeOfferedCoins && parsedOfferedCoins !== null ? parsedOfferedCoins : 0;

  const parsedRequestedCoins = includeRequestedCoins
    ? parseStrictPositiveInt(requestedCoinsInput)
    : null;
  const effectiveRequestedCoins =
    includeRequestedCoins && parsedRequestedCoins !== null ? parsedRequestedCoins : 0;

  const offeredCoinsTooHigh = includeOfferedCoins && effectiveOfferedCoins > availableCoins;
  const offeredCoinsInvalid =
    includeOfferedCoins &&
    (parsedOfferedCoins === null || effectiveOfferedCoins <= 0 || effectiveOfferedCoins > 1_000_000);
  const requestedCoinsInvalid =
    includeRequestedCoins &&
    (parsedRequestedCoins === null ||
      effectiveRequestedCoins <= 0 ||
      effectiveRequestedCoins > 1_000_000);

  const missingRequestedItem = includeRequestedItem && !selectedRequested;
  const isIdenticalNoOp =
    Boolean(selectedOffered && selectedRequested) &&
    selectedRequested!.item_id === selectedOffered!.item_id &&
    requestedQty === offeredQty &&
    effectiveOfferedCoins === 0 &&
    effectiveRequestedCoins === 0;

  const canSubmit =
    !isPending &&
    Boolean(selectedPartner) &&
    (includeOfferedItem ? Boolean(selectedOffered) : true) &&
    (includeOfferedItem || effectiveOfferedCoins > 0) &&
    !offeredCoinsTooHigh &&
    !offeredCoinsInvalid &&
    !requestedCoinsInvalid &&
    !missingRequestedItem &&
    !isIdenticalNoOp;

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !selectedPartner) return;
    onSubmit({
      recipient_user_id: selectedPartner.id,
      offered_item_id: selectedOffered ? selectedOffered.item_id : null,
      offered_quantity: selectedOffered ? offeredQty : 0,
      offered_coins: effectiveOfferedCoins,
      requested_item_id: selectedRequested ? selectedRequested.item_id : null,
      requested_quantity: selectedRequested ? requestedQty : 0,
      requested_coins: effectiveRequestedCoins,
      note: note.trim() || undefined,
    });
  };

  const backdropClose = useBackdropClose(onCancel, isPending);

  const nothingToOffer = !hasTradableItems && !hasAvailableCoins;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shop-trade-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
      {...backdropClose}
    >
      <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#141419]/88 backdrop-blur-xl shadow-2xl overflow-hidden my-auto">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ArrowLeftRight className="w-4 h-4 text-[#D4A853] shrink-0" />
            <h2
              id="shop-trade-modal-title"
              className="font-display text-xl font-semibold text-[#F5F3EE]"
            >
              Предложить обмен
            </h2>
          </div>
          <button
            type="button"
            disabled={isPending}
            onClick={onCancel}
            aria-label="Закрыть окно обмена"
            className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit}>
          <div className="p-5 space-y-4">
            {nothingToOffer ? (
              <p className="text-sm text-[#9A968E] py-4 text-center">
                У вас нет свободных предметов или е-баллов для создания обмена.
              </p>
            ) : partners.length === 0 ? (
              <p className="text-sm text-[#9A968E] py-4 text-center">
                В клубе пока нет других активных участников для обмена.
              </p>
            ) : (
              <>
                {/* 1. What sender offers: item, coins, or both */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#9A968E]">Вы отдаёте</span>
                    <div
                      role="group"
                      aria-label="Тип вашего предложения"
                      className="inline-flex items-center p-0.5 rounded-lg bg-[#0B0B0E]/70 border border-white/10"
                    >
                      {(
                        [
                          { id: 'item', label: 'Предмет', disabled: !hasTradableItems },
                          { id: 'coins', label: 'Е-баллы', disabled: !hasAvailableCoins },
                          {
                            id: 'both',
                            label: 'Предмет + Е',
                            disabled: !hasTradableItems || !hasAvailableCoins,
                          },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={opt.disabled}
                          onClick={() => setOfferMode(opt.id)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                            offerMode === opt.id
                              ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                              : opt.disabled
                                ? 'text-[#68655F]/60 cursor-not-allowed'
                                : 'text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {includeOfferedItem && (
                    <div className="flex items-center gap-2.5">
                      <select
                        id="trade-offered-item"
                        aria-label="Ваш предмет для передачи"
                        value={offeredItemId}
                        onChange={(e) => setOfferedItemId(e.target.value)}
                        className="flex-1 min-w-0 px-3 py-2.5 rounded-lg bg-[#0B0B0E]/70 border border-white/15 text-sm text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                      >
                        {tradableOwned.map((entry) => {
                          const avail = entry.quantity - (entry.locked_quantity ?? 0);
                          return (
                            <option
                              key={entry.item_id}
                              value={entry.item_id}
                              className="bg-[#141419]"
                            >
                              {entry.item.name} (свободно: {avail} шт.)
                            </option>
                          );
                        })}
                      </select>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={offeredQty <= 1}
                          onClick={() => setOfferedQty((q) => Math.max(1, q - 1))}
                          aria-label="Уменьшить количество передаваемых предметов"
                          className="w-9 h-10 rounded-lg border border-white/15 bg-[#0B0B0E]/70 text-[#F5F3EE] hover:border-[#D4A853]/50 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-8 text-center font-mono text-sm font-semibold tabular-nums text-[#F5F3EE]">
                          {offeredQty}
                        </span>
                        <button
                          type="button"
                          disabled={offeredQty >= maxOfferedQty}
                          onClick={() => setOfferedQty((q) => Math.min(maxOfferedQty, q + 1))}
                          aria-label="Увеличить количество передаваемых предметов"
                          className="w-9 h-10 rounded-lg border border-white/15 bg-[#0B0B0E]/70 text-[#F5F3EE] hover:border-[#D4A853]/50 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {includeOfferedCoins && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <Coins className="w-4 h-4 text-[#D4A853] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="trade-offered-coins"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={availableCoins}
                            step={1}
                            value={offeredCoinsInput}
                            onChange={(e) => setOfferedCoinsInput(e.target.value)}
                            placeholder="Сумма е-баллов"
                            aria-label="Сумма е-баллов для передачи"
                            className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-[#0B0B0E]/70 border border-white/15 font-mono text-sm font-semibold tabular-nums text-[#F5F3EE] placeholder:text-[#68655F] placeholder:font-sans placeholder:font-normal focus:border-[#D4A853] focus:outline-none"
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-[#D4A853] pointer-events-none">
                            Е
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setOfferedCoinsInput(String(availableCoins))}
                          className="px-2.5 h-10 rounded-lg border border-white/15 bg-[#0B0B0E]/70 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-[#D4A853]/50 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          Макс.
                        </button>
                      </div>
                      <p className="text-[11px] text-[#9A968E]">
                        Доступно:{' '}
                        <span className="font-mono tabular-nums text-[#D4A853]">
                          {availableCoins.toLocaleString('ru-RU')} Е
                        </span>
                        {lockedOutgoingCoins > 0 && (
                          <span className="text-[#68655F]">
                            {' '}
                            (в активных обменах: {lockedOutgoingCoins.toLocaleString('ru-RU')} Е)
                          </span>
                        )}
                      </p>
                    </div>
                  )}
                </div>

                {/* 2. Recipient partner */}
                <div className="space-y-2">
                  <label
                    htmlFor="trade-recipient"
                    className="block text-xs font-medium text-[#9A968E]"
                  >
                    Участник клуба
                  </label>
                  <select
                    id="trade-recipient"
                    value={recipientId}
                    onChange={(e) => setRecipientId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#0B0B0E]/70 border border-white/15 text-sm text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                  >
                    {partners.map((partner) => {
                      const totalCount = partner.tradable_items.reduce(
                        (sum, it) => sum + it.available_quantity,
                        0
                      );
                      return (
                        <option key={partner.id} value={String(partner.id)} className="bg-[#141419]">
                          {partner.username}
                          {totalCount > 0 ? ` · предметов для обмена: ${totalCount}` : ' · без предметов'}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* 3. What sender requests from partner */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#9A968E]">
                      Взамен от {selectedPartner?.username ?? 'участника'}
                    </span>
                    <div
                      role="group"
                      aria-label="Тип встречного предложения"
                      className="inline-flex items-center p-0.5 rounded-lg bg-[#0B0B0E]/70 border border-white/10"
                    >
                      {(
                        [
                          { id: 'item', label: 'Предмет', disabled: false },
                          { id: 'coins', label: 'Е-баллы', disabled: offerMode !== 'item' },
                          { id: 'both', label: 'Предмет + Е', disabled: offerMode !== 'item' },
                          { id: 'gift', label: 'Подарок', disabled: offerMode !== 'item' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={opt.disabled}
                          onClick={() => setRequestMode(opt.id)}
                          className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                            requestMode === opt.id
                              ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                              : opt.disabled
                                ? 'text-[#68655F]/60 cursor-not-allowed'
                                : 'text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {includeRequestedItem && (
                    selectedPartner && selectedPartner.tradable_items.length > 0 ? (
                      <div className="flex items-center gap-2.5">
                        <select
                          id="trade-requested-item"
                          aria-label="Встречный предмет от участника"
                          value={requestedItemId}
                          onChange={(e) => setRequestedItemId(e.target.value)}
                          className="flex-1 min-w-0 px-3 py-2.5 rounded-lg bg-[#0B0B0E]/70 border border-white/15 text-sm text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                        >
                          {selectedPartner.tradable_items.map((item) => (
                            <option
                              key={item.item_id}
                              value={item.item_id}
                              className="bg-[#141419]"
                            >
                              {item.name} (есть: {item.available_quantity} шт.)
                            </option>
                          ))}
                        </select>

                        {selectedRequested && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={requestedQty <= 1}
                              onClick={() => setRequestedQty((q) => Math.max(1, q - 1))}
                              aria-label="Уменьшить количество запрашиваемых предметов"
                              className="w-9 h-10 rounded-lg border border-white/15 bg-[#0B0B0E]/70 text-[#F5F3EE] hover:border-[#D4A853]/50 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-8 text-center font-mono text-sm font-semibold tabular-nums text-[#F5F3EE]">
                              {requestedQty}
                            </span>
                            <button
                              type="button"
                              disabled={requestedQty >= maxRequestedQty}
                              onClick={() =>
                                setRequestedQty((q) => Math.min(maxRequestedQty, q + 1))
                              }
                              aria-label="Увеличить количество запрашиваемых предметов"
                              className="w-9 h-10 rounded-lg border border-white/15 bg-[#0B0B0E]/70 text-[#F5F3EE] hover:border-[#D4A853]/50 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="rounded-lg border border-white/10 bg-[#0B0B0E]/55 px-3 py-2.5 text-xs text-[#9A968E]">
                        У участника {selectedPartner?.username ?? ''} нет свободных предметов для
                        обмена.
                        {offerMode === 'item'
                          ? ' Вы можете запросить е-баллы или передать предмет в подарок.'
                          : ' Выберите другого участника с предметами.'}
                      </p>
                    )
                  )}

                  {includeRequestedCoins && (
                    <div className="relative">
                      <Coins className="w-4 h-4 text-[#22C55E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="trade-requested-coins"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={1000000}
                        step={1}
                        value={requestedCoinsInput}
                        onChange={(e) => setRequestedCoinsInput(e.target.value)}
                        placeholder="Сколько е-баллов запросить"
                        aria-label="Сумма е-баллов взамен"
                        className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-[#0B0B0E]/70 border border-white/15 font-mono text-sm font-semibold tabular-nums text-[#F5F3EE] placeholder:text-[#68655F] placeholder:font-sans placeholder:font-normal focus:border-[#D4A853] focus:outline-none"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-[#22C55E] pointer-events-none">
                        Е
                      </span>
                    </div>
                  )}

                  {requestMode === 'gift' && (
                    <p className="rounded-lg border border-white/10 bg-[#0B0B0E]/55 px-3 py-2.5 text-xs text-[#9A968E] flex items-center gap-2">
                      <Gift className="w-4 h-4 text-[#D4A853] shrink-0" />
                      <span>Без встречного предмета и е-баллов — предмет перейдёт в подарок.</span>
                    </p>
                  )}
                </div>

                {/* 4. Optional note */}
                <div className="space-y-1.5">
                  <label htmlFor="trade-note" className="block text-xs font-medium text-[#9A968E]">
                    Комментарий (необязательно)
                  </label>
                  <input
                    id="trade-note"
                    type="text"
                    maxLength={200}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Например: куплю за баллы или меняю на коллекцию"
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/70 border border-white/15 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                  />
                </div>

                {/* Live exchange preview */}
                {selectedPartner && (
                  <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0E]/65 p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9A968E] shrink-0">Вы отдаёте</span>
                      <span className="font-medium text-[#F5F3EE] text-right">
                        {selectedOffered && (
                          <>
                            {selectedOffered.item.name}{' '}
                            <span className="font-mono tabular-nums text-[#D4A853]">
                              ×{offeredQty}
                            </span>
                          </>
                        )}
                        {selectedOffered && effectiveOfferedCoins > 0 && (
                          <span className="text-[#68655F]"> + </span>
                        )}
                        {effectiveOfferedCoins > 0 && (
                          <span className="font-mono font-semibold tabular-nums text-[#D4A853]">
                            {effectiveOfferedCoins.toLocaleString('ru-RU')} Е
                          </span>
                        )}
                        {!selectedOffered && effectiveOfferedCoins <= 0 && (
                          <span className="text-[#68655F]">Укажите сумму</span>
                        )}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9A968E] shrink-0">Вы получаете</span>
                      <span className="font-medium text-[#F5F3EE] text-right">
                        {selectedRequested && (
                          <>
                            {selectedRequested.name}{' '}
                            <span className="font-mono tabular-nums text-[#22C55E]">
                              ×{requestedQty}
                            </span>
                          </>
                        )}
                        {selectedRequested && effectiveRequestedCoins > 0 && (
                          <span className="text-[#68655F]"> + </span>
                        )}
                        {effectiveRequestedCoins > 0 && (
                          <span className="font-mono font-semibold tabular-nums text-[#22C55E]">
                            +{effectiveRequestedCoins.toLocaleString('ru-RU')} Е
                          </span>
                        )}
                        {!selectedRequested && effectiveRequestedCoins <= 0 && (
                          requestMode === 'gift' ? (
                            <span className="inline-flex items-center gap-1 text-[#9A968E]">
                              <Gift className="w-3.5 h-3.5 text-[#D4A853]" />
                              <span>Передача в подарок</span>
                            </span>
                          ) : (
                            <span className="text-[#68655F]">Выберите предмет или сумму</span>
                          )
                        )}
                      </span>
                    </div>
                    {offeredCoinsTooHigh && (
                      <p className="pt-1 text-[#FCA5A5]">
                        Недостаточно свободных е-баллов (доступно{' '}
                        {availableCoins.toLocaleString('ru-RU')} Е).
                      </p>
                    )}
                    {isIdenticalNoOp && (
                      <p className="pt-1 text-[#FCA5A5]">
                        Нельзя обменять одинаковые предметы в равном количестве.
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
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
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-50 text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer"
            >
              <ArrowLeftRight className="w-4 h-4 shrink-0" />
              <span>{isPending ? 'Отправка...' : 'Отправить предложение'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
