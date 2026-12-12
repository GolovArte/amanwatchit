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

export function ShopItemThumb({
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
        className={`w-full h-full object-cover transition-transform duration-300 ease-out ${
          hoverZoom ? 'group-hover:scale-[1.03]' : ''
        } ${dimmed ? 'opacity-65 grayscale-[25%]' : ''}`}
      />
    );
  }

  return (
    <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#1B1B24] via-[#13131A] to-[#0D0D12] text-[#68655F]">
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
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#141419]/85 backdrop-blur-xl shadow-2xl overflow-hidden">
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
  );
}

export function CreateTradeModal({
  inventoryItems,
  partners,
  initialOfferedItemId,
  initialRecipientId,
  initialRequestedItemId,
  isPending,
  onCancel,
  onSubmit,
}: {
  inventoryItems: UserInventoryItemDTO[];
  partners: TradePartnerDTO[];
  initialOfferedItemId?: string | null;
  initialRecipientId?: number | null;
  initialRequestedItemId?: string | null;
  isPending: boolean;
  onCancel: () => void;
  onSubmit: (payload: {
    recipient_user_id: number;
    offered_item_id: string;
    offered_quantity: number;
    requested_item_id?: string | null;
    requested_quantity?: number;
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

  const [offeredItemId, setOfferedItemId] = useState<string>(() => {
    if (initialOfferedItemId && tradableOwned.some((e) => e.item_id === initialOfferedItemId)) {
      return initialOfferedItemId;
    }
    return tradableOwned[0]?.item_id ?? '';
  });
  const [offeredQty, setOfferedQty] = useState(1);
  const [recipientId, setRecipientId] = useState<string>(() => {
    if (initialRecipientId && partners.some((p) => p.id === initialRecipientId)) {
      return String(initialRecipientId);
    }
    return partners[0] ? String(partners[0].id) : '';
  });
  const [requestedItemId, setRequestedItemId] = useState<string>(() => {
    if (!initialRecipientId || !initialRequestedItemId) return '';
    const partner = partners.find((p) => p.id === initialRecipientId);
    return partner?.tradable_items.some((item) => item.item_id === initialRequestedItemId)
      ? initialRequestedItemId
      : '';
  });
  const [requestedQty, setRequestedQty] = useState(1);
  const [note, setNote] = useState('');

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

  const selectedOffered = useMemo(
    () => tradableOwned.find((e) => e.item_id === offeredItemId) ?? null,
    [tradableOwned, offeredItemId]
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

  const selectedRequested = useMemo(
    () =>
      selectedPartner?.tradable_items.find((item) => item.item_id === requestedItemId) ?? null,
    [selectedPartner, requestedItemId]
  );

  const maxRequestedQty = selectedRequested
    ? Math.max(1, selectedRequested.available_quantity)
    : 1;

  useEffect(() => {
    // Reset requested item if it does not belong to the currently selected partner
    if (
      requestedItemId &&
      selectedPartner &&
      !selectedPartner.tradable_items.some((item) => item.item_id === requestedItemId)
    ) {
      setRequestedItemId('');
      setRequestedQty(1);
    }
  }, [recipientId, requestedItemId, selectedPartner]);

  useEffect(() => {
    setRequestedQty((q) => Math.min(Math.max(1, q), maxRequestedQty));
  }, [maxRequestedQty]);

  const isIdenticalNoOp =
    Boolean(requestedItemId) &&
    requestedItemId === offeredItemId &&
    requestedQty === offeredQty;

  const canSubmit =
    !isPending &&
    Boolean(selectedOffered) &&
    Boolean(selectedPartner) &&
    !isIdenticalNoOp;

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !selectedOffered || !selectedPartner) return;
    onSubmit({
      recipient_user_id: selectedPartner.id,
      offered_item_id: selectedOffered.item_id,
      offered_quantity: offeredQty,
      requested_item_id: selectedRequested ? selectedRequested.item_id : null,
      requested_quantity: selectedRequested ? requestedQty : 0,
      note: note.trim() || undefined,
    });
  };

  const backdropClose = useBackdropClose(onCancel, isPending);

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
            {tradableOwned.length === 0 ? (
              <p className="text-sm text-[#9A968E] py-4 text-center">
                В вашем инвентаре нет свободных предметов, доступных для обмена.
              </p>
            ) : partners.length === 0 ? (
              <p className="text-sm text-[#9A968E] py-4 text-center">
                В клубе пока нет других активных участников для обмена.
              </p>
            ) : (
              <>
                {/* 1. Offered item & quantity */}
                <div className="space-y-2">
                  <label
                    htmlFor="trade-offered-item"
                    className="block text-xs font-medium text-[#9A968E]"
                  >
                    Ваш предмет для передачи
                  </label>
                  <div className="flex items-center gap-2.5">
                    <select
                      id="trade-offered-item"
                      value={offeredItemId}
                      onChange={(e) => setOfferedItemId(e.target.value)}
                      className="flex-1 min-w-0 px-3 py-2.5 rounded-lg bg-[#0B0B0E]/70 border border-white/15 text-sm text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                    >
                      {tradableOwned.map((entry) => {
                        const avail = entry.quantity - (entry.locked_quantity ?? 0);
                        return (
                          <option key={entry.item_id} value={entry.item_id} className="bg-[#141419]">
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

                {/* 3. Requested item from partner (optional — allows gift/one-way transfer) */}
                <div className="space-y-2">
                  <label
                    htmlFor="trade-requested-item"
                    className="block text-xs font-medium text-[#9A968E]"
                  >
                    Встречный предмет от {selectedPartner?.username ?? 'участника'}
                  </label>
                  <div className="flex items-center gap-2.5">
                    <select
                      id="trade-requested-item"
                      value={requestedItemId}
                      onChange={(e) => setRequestedItemId(e.target.value)}
                      className="flex-1 min-w-0 px-3 py-2.5 rounded-lg bg-[#0B0B0E]/70 border border-white/15 text-sm text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                    >
                      <option value="" className="bg-[#141419]">
                        Без встречного предмета (передать в подарок)
                      </option>
                      {(selectedPartner?.tradable_items ?? []).map((item) => (
                        <option key={item.item_id} value={item.item_id} className="bg-[#141419]">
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
                          onClick={() => setRequestedQty((q) => Math.min(maxRequestedQty, q + 1))}
                          aria-label="Увеличить количество запрашиваемых предметов"
                          className="w-9 h-10 rounded-lg border border-white/15 bg-[#0B0B0E]/70 text-[#F5F3EE] hover:border-[#D4A853]/50 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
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
                    placeholder="Например: дарю на удачу или меняю на коллекцию"
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/70 border border-white/15 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                  />
                </div>

                {/* Live exchange preview */}
                {selectedOffered && selectedPartner && (
                  <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0E]/65 p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9A968E]">Вы отдаёте</span>
                      <span className="font-medium text-[#F5F3EE]">
                        {selectedOffered.item.name}{' '}
                        <span className="font-mono tabular-nums text-[#D4A853]">×{offeredQty}</span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9A968E]">Вы получаете</span>
                      <span className="font-medium text-[#F5F3EE]">
                        {selectedRequested ? (
                          <>
                            {selectedRequested.name}{' '}
                            <span className="font-mono tabular-nums text-[#22C55E]">
                              ×{requestedQty}
                            </span>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#9A968E]">
                            <Gift className="w-3.5 h-3.5 text-[#D4A853]" />
                            <span>Передача в подарок</span>
                          </span>
                        )}
                      </span>
                    </div>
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
