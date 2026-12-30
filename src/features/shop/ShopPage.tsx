import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  Backpack,
  Check,
  ChevronDown,
  ChevronUp,
  Coins,
  Hammer,
  Maximize2,
  Palette,
  Power,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../api/client';
import { useToast } from '../../components/Layout';
import { useAuth } from '../../hooks/useAuth';
import { useBackdropClose } from '../../hooks/useBackdropClose';
import {
  formatPercentValue,
  formatShopItemPassiveMechanic,
  getEffectSubwayColor,
  getSubwayDinoColorOption,
  isCosmeticEffect,
  isCosmeticItemActive,
  isPepegaPassiveEffect,
  SHOP_CATEGORY_DISPLAY_ORDER,
  SHOP_CATEGORY_SECTION_LABELS,
  SHOP_ITEM_CATEGORY_LABELS,
  type InventoryPassiveBonusStatusDTO,
  type InventoryUserSummaryDTO,
  type ShopItemCategory,
  type ShopItemDTO,
  type UserInventoryItemDTO,
  type UserMiniGameCosmeticsDTO,
} from '../../types';
import { AdminShopPanel } from '../admin/AdminShopPanel';
import { CreateTradeModal, SellItemModal, ShopItemThumb } from './ShopActionModals';
import { ShopCraftPanel } from './ShopCraftPanel';
import { ShopTradesPanel } from './ShopTradesPanel';
import { resolveShopItemIconUrl } from './shopItemIcons';
import { ShopBalanceUgolyokPerch } from './ShopHeaderMascots';
import { ShopCatalogSnezhokOverlay } from './ShopCatalogSnezhokOverlay';
import {
  ShopInventoryInspectorSnezhok,
  ShopModalMascotPerch,
} from './ShopModalMascotPerch';
import type { ShopMascotEvent, ShopMascotPayload } from './shopMascotLogic';

type ShopTab = 'shop' | 'inventory' | 'crafts' | 'trades' | 'admin';

const SHOP_PAGE_BG_URL = '/assets/aistudio/HY-0eIeWoAIBwmn_472bca50.jpg';
const INVENTORY_GRID_COLUMNS = 6;
const INVENTORY_MIN_SLOTS = 12;

function ShopCatalogCard({
  item,
  userBalance,
  isPurchasing,
  onRequestPurchase,
  onHoverItem,
}: {
  item: ShopItemDTO;
  userBalance: number;
  isPurchasing: boolean;
  onRequestPurchase: (item: ShopItemDTO) => void;
  onHoverItem?: (item: ShopItemDTO) => void;
}) {
  const hasDescription = item.description.trim().length > 0;
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [descriptionOverflows, setDescriptionOverflows] = useState(false);
  const descriptionRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    if (!hasDescription || descriptionExpanded) return;
    const measure = () => {
      const el = descriptionRef.current;
      if (!el) return;
      setDescriptionOverflows(el.scrollHeight > el.clientHeight + 1);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [hasDescription, item.description, descriptionExpanded]);

  const isSoldOut = item.max_reached || item.stock_sold_out;
  const notEnoughCoins = !isSoldOut && userBalance < item.price;
  const isDisabled = isPurchasing || isSoldOut || notEnoughCoins;
  const effectiveLimit = !item.stackable ? 1 : item.max_per_user;
  const limitUsed =
    item.limit_used_quantity ?? Math.max(item.owned_quantity, item.acquired_quantity ?? 0);
  const mechanicSummary = formatShopItemPassiveMechanic(item);

  const perkParts: string[] = [];
  if (item.daily_passive_bonus > 0) {
    perkParts.push(`+${item.daily_passive_bonus} Е/д`);
  }
  if (item.sellable) {
    perkParts.push(`прод. ${item.sell_price} Е`);
  }
  if (item.tradable) {
    perkParts.push('обмен');
  }
  if (item.wall_mountable) {
    perkParts.push('на стену');
  }
  if (item.custom_wall_image) {
    perkParts.push('своя картинка');
  }

  const hasMeta =
    effectiveLimit !== null || item.owned_quantity > 0 || item.stock_remaining !== null;

  return (
    <article
      data-shop-card-id={item.id}
      onMouseEnter={() => onHoverItem?.(item)}
      className={`group flex flex-col rounded-lg border bg-[#141419]/35 backdrop-blur-md overflow-hidden transition-all duration-200 ${
        isSoldOut
          ? 'border-white/10'
          : 'border-white/15 hover:-translate-y-0.5 hover:bg-[#141419]/50 hover:border-[#D4A853]/45 hover:shadow-[0_8px_20px_rgba(0,0,0,0.45)]'
      }`}
    >
      <div className="relative w-full overflow-hidden bg-[#101015]/55 border-b border-white/[0.08]">
        <ShopItemThumb item={item} dimmed={isSoldOut} hoverZoom={!isSoldOut} fit="natural" />
        {(item.owned_quantity > 0 || (effectiveLimit !== null && limitUsed > 0)) && (
          <span
            title={
              effectiveLimit !== null
                ? 'Учитываются покупки, крафт и награды Элдории'
                : undefined
            }
            className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#0B0B0E]/85 border border-white/12 font-mono text-[10px] font-semibold tabular-nums text-[#D4A853] leading-none"
          >
            {effectiveLimit !== null
              ? `${limitUsed}/${effectiveLimit}`
              : `×${item.owned_quantity}`}
          </span>
        )}
        {isSoldOut && (
          <div className="absolute inset-x-0 bottom-0 bg-[#0B0B0E]/85 backdrop-blur-sm border-t border-white/10 py-1 text-center">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-[#9A968E]">
              {item.stock_sold_out ? 'Распродано' : 'Лимит исчерпан'}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-col p-2.5 sm:p-3">
        {hasMeta && (
          <p className="text-[10px] leading-tight text-[#9A968E] truncate">
            {effectiveLimit !== null ? (
              <span
                title="Общий лимит на игрока (покупки, крафт и квесты Элдории)"
                className={`font-mono tabular-nums ${
                  item.max_reached ? 'text-[#9A968E]' : 'text-[#D4A853]'
                }`}
              >
                Лимит {limitUsed}/{effectiveLimit}
              </span>
            ) : item.owned_quantity > 0 ? (
              <span className="font-mono tabular-nums text-[#D4A853]">
                Есть: {item.owned_quantity} шт.
              </span>
            ) : null}
            {item.stock_remaining !== null && (
              <>
                {(effectiveLimit !== null || item.owned_quantity > 0) && ' · '}
                <span
                  className={`font-mono tabular-nums ${
                    item.stock_sold_out ? 'text-[#9A968E]' : 'text-[#F5F3EE]'
                  }`}
                >
                  {item.stock_sold_out ? '0 шт.' : `Ост. ${item.stock_remaining}`}
                </span>
              </>
            )}
          </p>
        )}

        <h3
          className={`${hasMeta ? 'mt-1' : ''} font-display text-sm sm:text-[15px] font-semibold text-[#F5F3EE] leading-snug break-words`}
        >
          {item.name}
        </h3>

        {hasDescription && (
          <div className="mt-1.5">
            <p
              ref={descriptionRef}
              title={!descriptionExpanded ? item.description : undefined}
              onClick={
                descriptionOverflows || descriptionExpanded
                  ? () => setDescriptionExpanded((prev) => !prev)
                  : undefined
              }
              className={`text-[11.5px] text-[#9A968E] leading-relaxed whitespace-pre-line ${
                descriptionExpanded ? '' : 'line-clamp-3'
              } ${
                descriptionOverflows || descriptionExpanded
                  ? 'cursor-pointer hover:text-[#C7C2B8] transition-colors'
                  : ''
              }`}
            >
              {item.description}
            </p>
            {(descriptionOverflows || descriptionExpanded) && (
              <button
                type="button"
                aria-expanded={descriptionExpanded}
                onClick={() => setDescriptionExpanded((prev) => !prev)}
                className="mt-1 inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[#D4A853] hover:text-[#E5BC6B] transition-colors cursor-pointer"
              >
                <span>{descriptionExpanded ? 'Свернуть' : 'Развернуть'}</span>
                {descriptionExpanded ? (
                  <ChevronUp className="w-3 h-3 shrink-0" />
                ) : (
                  <ChevronDown className="w-3 h-3 shrink-0" />
                )}
              </button>
            )}
          </div>
        )}

        {mechanicSummary && (
          <p
            title={mechanicSummary}
            className="mt-1.5 inline-flex items-start gap-1 text-[11px] font-medium text-[#D4A853] leading-tight"
          >
            <Sparkles className="w-3 h-3 mt-0.5 shrink-0" />
            <span className="line-clamp-2">{mechanicSummary}</span>
          </p>
        )}

        {perkParts.length > 0 && (
          <p className="mt-1.5 text-[10px] text-[#C7C2B8] truncate">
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

        <div className="mt-2.5 pt-2 flex items-center justify-between gap-2 border-t border-white/[0.06]">
          <span className="inline-flex items-baseline gap-0.5 font-mono text-sm font-semibold tabular-nums text-[#D4A853] min-w-0 truncate">
            {item.price.toLocaleString('ru-RU')}
            <span className="text-[10px] font-medium text-[#D4A853]/80">Е</span>
          </span>

          <button
            type="button"
            disabled={isDisabled}
            onClick={() => onRequestPurchase(item)}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isDisabled
                ? 'bg-white/[0.05] text-[#68655F] border border-white/[0.08] cursor-not-allowed'
                : 'bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] cursor-pointer'
            }`}
          >
            {isPurchasing
              ? '...'
              : isSoldOut
                ? 'Нет'
                : notEnoughCoins
                  ? 'Мало Е'
                  : 'Купить'}
          </button>
        </div>
      </div>
    </article>
  );
}

function parseSqliteUtcDate(raw: string): Date {
  const trimmed = raw.trim();
  const normalized = trimmed.includes('T')
    ? trimmed.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(trimmed)
      ? trimmed
      : `${trimmed}Z`
    : `${trimmed.replace(' ', 'T')}Z`;
  return new Date(normalized);
}

function PurchaseConfirmModal({
  item,
  userBalance,
  lockedOutgoingCoins = 0,
  isPending,
  onCancel,
  onConfirm,
}: {
  item: ShopItemDTO;
  userBalance: number;
  lockedOutgoingCoins?: number;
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
  const limitUsed =
    item.limit_used_quantity ?? Math.max(item.owned_quantity, item.acquired_quantity ?? 0);
  const categoryLabel = SHOP_ITEM_CATEGORY_LABELS[item.category] ?? 'Предмет';

  const backdropClose = useBackdropClose(onCancel, isPending);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shop-confirm-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      {...backdropClose}
    >
      <div className="w-full max-w-md">
        <ShopModalMascotPerch
          mode="purchase"
          itemName={item.name}
          coinsAmount={item.price}
          canAfford={balanceAfter >= 0}
        />
        <div className="w-full rounded-2xl border border-white/15 bg-[#141419]/80 backdrop-blur-xl shadow-2xl overflow-hidden">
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
                  Лимит после покупки:{' '}
                  <span className="font-mono tabular-nums text-[#F5F3EE]">
                    {limitUsed + 1} / {effectiveLimit}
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
              {formatShopItemPassiveMechanic(item) && (
                <p className="mt-0.5 text-xs text-[#D4A853] font-medium">
                  Механика: {formatShopItemPassiveMechanic(item)}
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
              <span className="text-[#9A968E]">
                {lockedOutgoingCoins > 0 ? 'Доступно к оплате' : 'Текущий баланс'}
              </span>
              <span className="font-mono tabular-nums text-[#F5F3EE]">
                {userBalance.toLocaleString('ru-RU')} Е
              </span>
            </div>
            {lockedOutgoingCoins > 0 && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#9A968E]">Зарезервировано в обменах</span>
                <span className="font-mono tabular-nums text-[#D4A853]">
                  {lockedOutgoingCoins.toLocaleString('ru-RU')} Е
                </span>
              </div>
            )}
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
    </div>
  );
}

function PassiveBonusBar({
  status,
  isClaiming,
  onClaim,
  ownerUsername,
  readOnly = false,
}: {
  status: InventoryPassiveBonusStatusDTO | undefined;
  isClaiming: boolean;
  onClaim: () => void;
  ownerUsername?: string;
  readOnly?: boolean;
}) {
  if (!status) {
    return null;
  }
  if (!readOnly && status.total_daily_bonus <= 0 && !status.claimed_today) {
    return null;
  }

  const blockedByMissingPrevVisit =
    !status.claimed_today &&
    status.total_daily_bonus > 0 &&
    status.require_previous_day_visit === true &&
    status.visited_previous_day === false;

  return (
    <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h2 className="text-sm font-semibold text-[#F5F3EE]">
            {readOnly && ownerUsername
              ? `Пассивный доход · ${ownerUsername}`
              : 'Пассивный ежедневный доход инвентаря'}
          </h2>
          <span
            className={`font-mono text-sm font-semibold tabular-nums ${
              status.total_daily_bonus > 0 ? 'text-[#22C55E]' : 'text-[#9A968E]'
            }`}
          >
            {status.total_daily_bonus > 0
              ? `+${status.total_daily_bonus.toLocaleString('ru-RU')} Е / день`
              : '0 Е / день'}
          </span>
          {(status.global_percent_bonus ?? 0) > 0 && (
            <span className="font-mono text-xs font-semibold tabular-nums text-[#D4A853]">
              (+{formatPercentValue(status.global_percent_bonus ?? 0)}% от пепег)
            </span>
          )}
        </div>
        {status.breakdown.length > 0 ? (
          <p className="text-xs text-[#9A968E] leading-relaxed">
            {status.breakdown.map((b, idx) => (
              <span key={b.item_id}>
                {idx > 0 && ' · '}
                {b.item_name} ×{b.quantity}
                {b.subtotal > 0 ? ` (+${b.subtotal.toLocaleString('ru-RU')} Е)` : ''}
                {b.effect_summary ? ` [${b.effect_summary}]` : ''}
              </span>
            ))}
          </p>
        ) : (
          readOnly && (
            <p className="text-xs text-[#68655F]">
              У этого участника пока нет предметов с пассивным доходом.
            </p>
          )
        )}
        {blockedByMissingPrevVisit && !readOnly && (
          <p className="text-xs text-[#D4A853]/90 leading-relaxed">
            Сегодня бонус не начислен: не было захода на сайт вчера. Ваш сегодняшний визит уже учтён — завтра бонус начислится.
          </p>
        )}
      </div>

      <div className="shrink-0">
        {readOnly ? (
          status.claimed_today ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#22C55E] whitespace-nowrap">
              <Check className="w-4 h-4 shrink-0" />
              <span>
                Сегодня получил:{' '}
                <strong className="font-mono tabular-nums">
                  +{status.claimed_amount_today.toLocaleString('ru-RU')} Е
                </strong>
              </span>
            </span>
          ) : blockedByMissingPrevVisit ? (
            <span className="text-xs text-[#D4A853]/85 whitespace-nowrap">
              Не заходил вчера · бонус не начислен
            </span>
          ) : status.total_daily_bonus > 0 ? (
            <span className="text-xs text-[#9A968E] whitespace-nowrap">
              Ещё не забирал сегодня
            </span>
          ) : null
        ) : status.claimed_today ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#22C55E] whitespace-nowrap">
            <Check className="w-4 h-4 shrink-0" />
            <span>
              Сегодня получено:{' '}
              <strong className="font-mono tabular-nums">
                +{status.claimed_amount_today.toLocaleString('ru-RU')} Е
              </strong>
            </span>
          </span>
        ) : blockedByMissingPrevVisit ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4A853]/30 bg-[#D4A853]/10 text-xs font-medium text-[#D4A853] whitespace-nowrap">
            Нужен был вход вчера
          </span>
        ) : (
          <button
            type="button"
            disabled={isClaiming || status.total_daily_bonus <= 0 || status.can_claim_today === false}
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

function InventoryUsersBar({
  users,
  currentUserId,
  selectedUserId,
  onSelectUser,
}: {
  users: InventoryUserSummaryDTO[];
  currentUserId: number;
  selectedUserId: number;
  onSelectUser: (userId: number) => void;
}) {
  const orderedUsers = useMemo(() => {
    const self = users.find((u) => u.id === currentUserId);
    const others = users
      .filter((u) => u.id !== currentUserId)
      .sort((a, b) => {
        if (b.total_daily_bonus !== a.total_daily_bonus) {
          return b.total_daily_bonus - a.total_daily_bonus;
        }
        if (b.total_items_count !== a.total_items_count) {
          return b.total_items_count - a.total_items_count;
        }
        return a.username.localeCompare(b.username, 'ru');
      });
    return self ? [self, ...others] : others;
  }, [users, currentUserId]);

  if (orderedUsers.length <= 1) {
    return null;
  }

  return (
    <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-3.5 sm:p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-medium text-[#9A968E]">
          <Users className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
          <span>Инвентари участников клуба</span>
        </div>
        {selectedUserId !== currentUserId && (
          <button
            type="button"
            onClick={() => onSelectUser(currentUserId)}
            className="text-xs font-medium text-[#D4A853] hover:text-[#E5BC6B] transition-colors cursor-pointer"
          >
            Вернуться к своему
          </button>
        )}
      </div>

      <div
        role="tablist"
        aria-label="Выбор участника для просмотра инвентаря"
        className="flex flex-wrap items-center gap-2"
      >
        {orderedUsers.map((member) => {
          const isSelf = member.id === currentUserId;
          const isSelected = member.id === selectedUserId;
          return (
            <button
              key={member.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => onSelectUser(member.id)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer whitespace-nowrap ${
                isSelected
                  ? 'border-[#D4A853] bg-[#D4A853]/18 text-[#F5F3EE] font-semibold'
                  : 'border-white/12 bg-[#0B0B0E]/45 text-[#C7C2B8] hover:border-white/25 hover:text-[#F5F3EE]'
              }`}
            >
              <span>{isSelf ? `Мой (${member.username})` : member.username}</span>
              <span className="font-mono text-[11px] tabular-nums text-[#9A968E]">
                {member.total_items_count} шт.
              </span>
              {member.total_daily_bonus > 0 && (
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#22C55E]">
                  +{member.total_daily_bonus.toLocaleString('ru-RU')} Е/д
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CosmeticLoadoutBar({
  items,
  cosmetics,
  usingItemId,
  onToggleItem,
}: {
  items: UserInventoryItemDTO[];
  cosmetics: UserMiniGameCosmeticsDTO | undefined;
  usingItemId: string | null;
  onToggleItem: (entry: UserInventoryItemDTO) => void;
}) {
  const dinoSkinItems = useMemo(
    () =>
      items.filter(
        (entry) =>
          entry.item.category === 'cosmetic' &&
          entry.item.effect_type === 'cosmetic_dino_nyan_cat'
      ),
    [items]
  );

  const subwayColorItems = useMemo(
    () =>
      items.filter(
        (entry) =>
          entry.item.category === 'cosmetic' &&
          entry.item.effect_type === 'cosmetic_subway_dino_color'
      ),
    [items]
  );

  if (dinoSkinItems.length === 0 && subwayColorItems.length === 0) {
    return null;
  }

  const activeDinoEntry = dinoSkinItems.find((entry) =>
    isCosmeticItemActive(entry.item, cosmetics)
  );
  const activeSubwayEntry = subwayColorItems.find((entry) =>
    isCosmeticItemActive(entry.item, cosmetics)
  );
  const isBusy = usingItemId !== null;

  return (
    <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4 text-[#D4A853] shrink-0" />
          <h2 className="text-sm font-semibold text-[#F5F3EE]">Оформление мини-игр</h2>
        </div>
        <span className="text-xs text-[#9A968E]">
          Предметы остаются в инвентаре — переключайте в любой момент
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {dinoSkinItems.length > 0 && (
          <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0E]/45 p-3 space-y-2">
            <p className="text-[11px] uppercase tracking-wider text-[#9A968E]">
              Скин · «Динозаврик»
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isBusy || !activeDinoEntry}
                onClick={() => {
                  if (activeDinoEntry) onToggleItem(activeDinoEntry);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
                  !activeDinoEntry
                    ? 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#22C55E]'
                    : 'border-white/12 bg-[#141419]/60 text-[#C7C2B8] hover:border-white/30 hover:text-[#F5F3EE] cursor-pointer disabled:opacity-50'
                }`}
              >
                {!activeDinoEntry && <Check className="w-3 h-3 shrink-0" />}
                <span>Стандартный</span>
              </button>

              {dinoSkinItems.map((entry) => {
                const isActive = isCosmeticItemActive(entry.item, cosmetics);
                return (
                  <button
                    key={entry.item_id}
                    type="button"
                    disabled={isBusy}
                    onClick={() => onToggleItem(entry)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                      isActive
                        ? 'border-[#D4A853] bg-[#D4A853]/20 text-[#F5F3EE]'
                        : 'border-white/12 bg-[#141419]/60 text-[#C7C2B8] hover:border-[#D4A853]/50 hover:text-[#F5F3EE]'
                    }`}
                  >
                    {isActive && <Check className="w-3 h-3 text-[#D4A853] shrink-0" />}
                    <span>{entry.item.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {subwayColorItems.length > 0 && (
          <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0E]/45 p-3 space-y-2">
            <p className="text-[11px] uppercase tracking-wider text-[#9A968E]">
              Расцветка · «Сабвей Дино»
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isBusy || !activeSubwayEntry}
                onClick={() => {
                  if (activeSubwayEntry) onToggleItem(activeSubwayEntry);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
                  !activeSubwayEntry
                    ? 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#22C55E]'
                    : 'border-white/12 bg-[#141419]/60 text-[#C7C2B8] hover:border-white/30 hover:text-[#F5F3EE] cursor-pointer disabled:opacity-50'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                  style={{ backgroundColor: '#E5BA5C' }}
                />
                <span>Стандартный</span>
                {!activeSubwayEntry && <Check className="w-3 h-3 shrink-0" />}
              </button>

              {subwayColorItems.map((entry) => {
                const colorKey = getEffectSubwayColor(entry.item.effect_payload);
                const colorOption = getSubwayDinoColorOption(colorKey);
                const isActive = isCosmeticItemActive(entry.item, cosmetics);
                return (
                  <button
                    key={entry.item_id}
                    type="button"
                    disabled={isBusy}
                    onClick={() => onToggleItem(entry)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                      isActive
                        ? 'border-[#D4A853] bg-[#D4A853]/20 text-[#F5F3EE]'
                        : 'border-white/12 bg-[#141419]/60 text-[#C7C2B8] hover:border-[#D4A853]/50 hover:text-[#F5F3EE]'
                    }`}
                  >
                    {colorOption && (
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                        style={{ backgroundColor: colorOption.swatch }}
                      />
                    )}
                    <span>{colorOption?.label ?? entry.item.name}</span>
                    {isActive && <Check className="w-3 h-3 text-[#D4A853] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function InventorySlotGrid({
  items,
  passiveStatus,
  cosmetics,
  usingItemId,
  readOnly = false,
  ownerUsername,
  canRequestTrade = false,
  onUse,
  onRequestSell,
  onRequestTrade,
  onRequestTradeWithOwner,
  onGoToShop,
}: {
  items: UserInventoryItemDTO[];
  passiveStatus: InventoryPassiveBonusStatusDTO | undefined;
  cosmetics?: UserMiniGameCosmeticsDTO;
  usingItemId: string | null;
  readOnly?: boolean;
  ownerUsername?: string;
  canRequestTrade?: boolean;
  onUse: (entry: UserInventoryItemDTO) => void;
  onRequestSell: (entry: UserInventoryItemDTO) => void;
  onRequestTrade: (entry: UserInventoryItemDTO) => void;
  onRequestTradeWithOwner?: (entry: UserInventoryItemDTO) => void;
  onGoToShop: () => void;
}) {
  const [selectedItemId, setSelectedItemId] = useState<string | null>(
    items[0]?.item_id ?? null
  );
  const [fullscreenPreview, setFullscreenPreview] = useState<{
    src: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    if (!fullscreenPreview) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFullscreenPreview(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [fullscreenPreview]);

  // Keep selection synced if inventory changes
  const selectedEntry = useMemo(() => {
    if (items.length === 0) return null;
    return items.find((e) => e.item_id === selectedItemId) ?? items[0];
  }, [items, selectedItemId]);

  const selectedImageSrc = selectedEntry
    ? resolveShopItemIconUrl(selectedEntry.item.icon_key, selectedEntry.item.icon_url)
    : null;

  const breakdownByItemId = useMemo(() => {
    const map = new Map<string, InventoryPassiveBonusStatusDTO['breakdown'][number]>();
    for (const row of passiveStatus?.breakdown ?? []) {
      map.set(row.item_id, row);
    }
    return map;
  }, [passiveStatus]);

  const totalSlots = Math.max(
    INVENTORY_MIN_SLOTS,
    Math.ceil(items.length / INVENTORY_GRID_COLUMNS) * INVENTORY_GRID_COLUMNS
  );
  const emptySlotCount = Math.max(0, totalSlots - items.length);

  const selectedAvailable = selectedEntry
    ? Math.max(0, selectedEntry.quantity - (selectedEntry.locked_quantity ?? 0))
    : 0;
  const selectedBreakdown = selectedEntry ? breakdownByItemId.get(selectedEntry.item_id) : undefined;
  const selectedMechanicText = selectedEntry
    ? formatShopItemPassiveMechanic(selectedEntry.item)
    : null;
  const isSelectedCosmetic = Boolean(
    selectedEntry &&
      selectedEntry.item.category === 'cosmetic' &&
      isCosmeticEffect(selectedEntry.item.effect_type)
  );
  const isSelectedCosmeticActive = Boolean(
    selectedEntry && !readOnly && isCosmeticItemActive(selectedEntry.item, cosmetics)
  );
  const hasOtherSubwayColorActive = Boolean(
    isSelectedCosmetic &&
      selectedEntry?.item.effect_type === 'cosmetic_subway_dino_color' &&
      !isSelectedCosmeticActive &&
      cosmetics &&
      cosmetics.subway_dino_color !== 'default'
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Cells Grid */}
      <div className="lg:col-span-8 rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3 mb-4">
          <p className="text-xs text-[#9A968E]">
            {readOnly && ownerUsername ? (
              <>
                Инвентарь <span className="font-semibold text-[#F5F3EE]">{ownerUsername}</span>
                {' · '}
              </>
            ) : null}
            Занято ячеек:{' '}
            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE]">
              {items.length}
            </span>{' '}
            <span className="font-mono tabular-nums text-[#68655F]">/ {totalSlots}</span>
          </p>
          {items.length > 0 && (
            <p className="text-xs text-[#9A968E]">
              {readOnly ? 'Нажмите на ячейку для просмотра' : 'Нажмите на ячейку для управления'}
            </p>
          )}
        </div>

        <div
          role="grid"
          aria-label="Ячейки инвентаря"
          className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3"
        >
          {items.map((entry) => {
            const isSelected = selectedEntry?.item_id === entry.item_id;
            const isCosmeticActive = !readOnly && isCosmeticItemActive(entry.item, cosmetics);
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
                    : isCosmeticActive
                      ? 'border-[#22C55E]/50 hover:border-[#22C55E]/80'
                      : 'border-white/15 hover:border-[#D4A853]/50'
                }`}
              >
                <ShopItemThumb item={entry.item} hoverZoom />

                {/* Quantity corner readout */}
                <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#0B0B0E]/85 border border-white/12 font-mono text-[11px] font-semibold tabular-nums text-[#D4A853] leading-none">
                  ×{entry.quantity}
                </span>

                {/* Active cosmetic, passive income, or special mechanic corner readout */}
                {(() => {
                  if (isCosmeticActive) {
                    return (
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#0B0B0E]/90 border border-[#22C55E]/45 font-mono text-[10px] font-semibold text-[#22C55E] leading-none">
                        Вкл
                      </span>
                    );
                  }
                  const liveRow = breakdownByItemId.get(entry.item_id);
                  const tradeCooldownQty = entry.trade_cooldown_quantity ?? 0;
                  const eligibleQty = Math.max(0, entry.quantity - tradeCooldownQty);
                  const hasPassivePotential =
                    entry.item.daily_passive_bonus > 0 ||
                    isPepegaPassiveEffect(entry.item.effect_type);
                  if (eligibleQty === 0 && hasPassivePotential) {
                    return (
                      <span
                        title="Предмет получен сегодня в обмене — пассивный доход станет доступен завтра"
                        className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#0B0B0E]/85 border border-[#D4A853]/35 font-mono text-[10px] font-semibold text-[#D4A853] leading-none"
                      >
                        КД
                      </span>
                    );
                  }
                  const liveBonus =
                    liveRow?.subtotal ?? entry.item.daily_passive_bonus * eligibleQty;
                  if (liveBonus > 0) {
                    return (
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#0B0B0E]/85 border border-[#22C55E]/30 font-mono text-[10px] font-semibold tabular-nums text-[#22C55E] leading-none">
                        +{liveBonus.toLocaleString('ru-RU')}Е
                      </span>
                    );
                  }
                  if (entry.item.effect_type !== 'none') {
                    return (
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#0B0B0E]/85 border border-[#D4A853]/35 font-mono text-[10px] font-semibold text-[#D4A853] leading-none">
                        ★
                      </span>
                    );
                  }
                  return null;
                })()}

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

      {/* Selected Item Inspector with Snezhok perched on top */}
      <div className="lg:col-span-4 relative pt-9 lg:pt-0">
        <ShopInventoryInspectorSnezhok
          selectedItemId={selectedEntry?.item_id ?? null}
          selectedItemName={selectedEntry?.item.name ?? null}
          selectedItemCategory={selectedEntry?.item.category ?? null}
          selectedDailyPassive={selectedEntry?.item.daily_passive_bonus ?? 0}
          isOtherUser={readOnly}
          ownerUsername={ownerUsername}
          isEmptyInventory={items.length === 0}
        />
        <aside className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden">
        {selectedEntry ? (
          <>
            <div
              role={selectedImageSrc ? 'button' : undefined}
              tabIndex={selectedImageSrc ? 0 : undefined}
              aria-label={
                selectedImageSrc
                  ? `Открыть изображение «${selectedEntry.item.name}» на весь экран`
                  : undefined
              }
              onClick={() => {
                if (selectedImageSrc) {
                  setFullscreenPreview({
                    src: selectedImageSrc,
                    name: selectedEntry.item.name,
                  });
                }
              }}
              onKeyDown={(e) => {
                if (selectedImageSrc && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  setFullscreenPreview({
                    src: selectedImageSrc,
                    name: selectedEntry.item.name,
                  });
                }
              }}
              className={`group relative aspect-square w-full bg-[#101015]/50 border-b border-white/[0.08] overflow-hidden ${
                selectedImageSrc ? 'cursor-zoom-in' : ''
              }`}
            >
              <ShopItemThumb item={selectedEntry.item} hoverZoom={Boolean(selectedImageSrc)} />
              <div className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-[#0B0B0E]/85 border border-white/12 backdrop-blur-sm font-mono text-xs font-semibold tabular-nums text-[#D4A853]">
                ×{selectedEntry.quantity}
              </div>
              {selectedImageSrc && (
                <div className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B0B0E]/80 border border-white/15 backdrop-blur-sm text-[11px] font-medium text-[#F5F3EE]/90 opacity-85 group-hover:opacity-100 group-hover:border-[#D4A853]/55 group-hover:text-[#D4A853] transition-all pointer-events-none">
                  <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                  <span>На весь экран</span>
                </div>
              )}
            </div>

            <div className="p-5 space-y-4">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#9A968E]">
                  <span>
                    {SHOP_ITEM_CATEGORY_LABELS[selectedEntry.item.category] ?? 'Предмет'}
                  </span>
                  {' · '}
                  <span className="font-mono tabular-nums normal-case tracking-normal">
                    {parseSqliteUtcDate(selectedEntry.acquired_at).toLocaleDateString('ru-RU')}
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
                  {(() => {
                    const selectedCooldownQty = selectedEntry.trade_cooldown_quantity ?? 0;
                    const selectedEligibleQty = Math.max(
                      0,
                      selectedEntry.quantity - selectedCooldownQty
                    );
                    const hasPassivePotential =
                      selectedEntry.item.daily_passive_bonus > 0 ||
                      isPepegaPassiveEffect(selectedEntry.item.effect_type);
                    if (selectedEligibleQty === 0 && hasPassivePotential) {
                      return (
                        <span className="font-mono font-medium tabular-nums text-[#D4A853] text-right">
                          0 Е/день{' '}
                          <span className="font-sans font-normal text-[#9A968E]">
                            (кулдаун обмена сегодня)
                          </span>
                        </span>
                      );
                    }
                    const liveSubtotal =
                      selectedBreakdown?.subtotal ??
                      selectedEntry.item.daily_passive_bonus * selectedEligibleQty;
                    if (liveSubtotal > 0) {
                      return (
                        <span className="font-mono font-semibold tabular-nums text-[#22C55E] text-right">
                          +{liveSubtotal.toLocaleString('ru-RU')} Е/день
                          {selectedCooldownQty > 0 ? (
                            <span className="font-normal text-[#9A968E]">
                              {' '}
                              ({selectedEligibleQty} из {selectedEntry.quantity} шт.,{' '}
                              {selectedCooldownQty} на КД)
                            </span>
                          ) : (
                            selectedEntry.item.effect_type === 'none' &&
                            selectedEntry.quantity > 1 && (
                              <span className="font-normal text-[#9A968E]">
                                {' '}
                                ({selectedEntry.item.daily_passive_bonus}/шт.)
                              </span>
                            )
                          )}
                        </span>
                      );
                    }
                    return <span className="text-[#68655F]">Нет</span>;
                  })()}
                </div>

                {selectedMechanicText && (
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-[#9A968E] shrink-0">
                      {selectedEntry.item.category === 'cosmetic' ||
                      selectedEntry.item.category === 'consumable'
                        ? 'Эффект'
                        : 'Особая механика'}
                    </span>
                    <span className="text-[#D4A853] font-medium text-right leading-snug">
                      {selectedMechanicText}
                    </span>
                  </div>
                )}

                {isSelectedCosmetic && !readOnly && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#9A968E]">Статус оформления</span>
                    <span
                      className={
                        isSelectedCosmeticActive
                          ? 'text-[#22C55E] font-semibold'
                          : 'text-[#9A968E]'
                      }
                    >
                      {isSelectedCosmeticActive ? 'Включено' : 'Выключено'}
                    </span>
                  </div>
                )}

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
              {readOnly ? (
                selectedEntry.item.tradable &&
                selectedAvailable > 0 &&
                canRequestTrade &&
                onRequestTradeWithOwner && (
                  <div className="pt-3 border-t border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => onRequestTradeWithOwner(selectedEntry)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#D4A853]/45 bg-[#D4A853]/12 hover:bg-[#D4A853]/20 hover:border-[#D4A853] text-[#D4A853] text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                      <span>Предложить обмен на этот предмет</span>
                    </button>
                  </div>
                )
              ) : (
                (selectedEntry.item.usable ||
                  selectedEntry.item.sellable ||
                  selectedEntry.item.tradable) && (
                  <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
                    {selectedEntry.item.usable && (
                      <button
                        type="button"
                        disabled={
                          usingItemId === selectedEntry.item_id ||
                          (!isSelectedCosmetic && selectedAvailable < 1)
                        }
                        onClick={() => onUse(selectedEntry)}
                        className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                          isSelectedCosmeticActive
                            ? 'border border-white/20 bg-white/[0.06] hover:bg-white/[0.12] hover:border-white/35 text-[#F5F3EE]'
                            : 'bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E]'
                        }`}
                      >
                        {isSelectedCosmeticActive ? (
                          <Power className="w-4 h-4" />
                        ) : (
                          <Sparkles className="w-4 h-4" />
                        )}
                        <span>
                          {usingItemId === selectedEntry.item_id
                            ? isSelectedCosmeticActive
                              ? 'Отключение...'
                              : 'Применение...'
                            : isSelectedCosmetic
                              ? isSelectedCosmeticActive
                                ? 'Отключить'
                                : hasOtherSubwayColorActive
                                  ? 'Переключить на этот цвет'
                                  : 'Включить'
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
                )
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
                {readOnly && ownerUsername
                  ? `У ${ownerUsername} инвентарь пуст`
                  : 'Инвентарь пока пуст'}
              </h2>
              <p className="text-sm text-[#9A968E]">
                {readOnly
                  ? 'Этот участник пока не купил предметы в магазине.'
                  : 'Купленные предметы появятся в ячейках инвентаря.'}
              </p>
            </div>
            {!readOnly && (
              <button
                type="button"
                onClick={onGoToShop}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Перейти в магазин</span>
              </button>
            )}
          </div>
        )}
        </aside>
      </div>

      {fullscreenPreview &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={fullscreenPreview.name}
            onClick={() => setFullscreenPreview(null)}
            className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/92 backdrop-blur-md p-4 sm:p-6 cursor-zoom-out"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="fixed top-4 inset-x-4 sm:inset-x-6 flex items-center justify-between gap-4 pointer-events-none"
            >
              <p className="pointer-events-auto font-display text-base sm:text-lg font-semibold text-[#F5F3EE] bg-[#0B0B0E]/75 border border-white/12 backdrop-blur-sm px-3.5 py-1.5 rounded-lg truncate max-w-[75vw]">
                {fullscreenPreview.name}
              </p>
              <button
                type="button"
                onClick={() => setFullscreenPreview(null)}
                aria-label="Закрыть просмотр на весь экран"
                className="pointer-events-auto p-2 rounded-lg bg-[#0B0B0E]/80 border border-white/15 text-[#F5F3EE] hover:border-[#D4A853]/60 hover:text-[#D4A853] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <img
              src={fullscreenPreview.src}
              alt={fullscreenPreview.name}
              referrerPolicy="no-referrer"
              onClick={(e) => e.stopPropagation()}
              className="max-w-[96vw] max-h-[86vh] w-auto h-auto object-contain rounded-lg shadow-[0_24px_80px_rgba(0,0,0,0.85)] select-none cursor-default"
            />
          </div>,
          document.body
        )}
    </div>
  );
}

export function ShopPage() {
  const { user, updateBalanceLocal, refreshUser } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [confirmItem, setConfirmItem] = useState<ShopItemDTO | null>(null);
  const [sellEntry, setSellEntry] = useState<UserInventoryItemDTO | null>(null);
  const [tradeModalOpen, setTradeModalOpen] = useState(false);
  const [tradeInitialItemId, setTradeInitialItemId] = useState<string | null>(null);
  const [tradeInitialRecipientId, setTradeInitialRecipientId] = useState<number | null>(null);
  const [tradeInitialRequestedItemId, setTradeInitialRequestedItemId] = useState<string | null>(
    null
  );
  const [purchasingItemId, setPurchasingItemId] = useState<string | null>(null);
  const [usingItemId, setUsingItemId] = useState<string | null>(null);
  const [busyTradeId, setBusyTradeId] = useState<number | null>(null);

  const catalogSectionRef = useRef<HTMLElement | null>(null);
  const mascotEventSeqRef = useRef(0);
  const hoverTimerRef = useRef<number | null>(null);
  const lastHoveredIdRef = useRef<string | null>(null);
  const [mascotEvent, setMascotEvent] = useState<ShopMascotEvent | null>(null);

  const emitMascotEvent = useCallback((payload: ShopMascotPayload) => {
    setMascotEvent({ ...payload, seq: ++mascotEventSeqRef.current });
  }, []);

  const handleHoverShopItem = useCallback(
    (item: ShopItemDTO) => {
      if (lastHoveredIdRef.current === item.id) return;
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
      }
      hoverTimerRef.current = window.setTimeout(() => {
        lastHoveredIdRef.current = item.id;
        emitMascotEvent({
          type: 'hover_item',
          item: {
            id: item.id,
            name: item.name,
            price: item.price,
            category: item.category,
            daily_passive_bonus: item.daily_passive_bonus,
            wall_mountable: item.wall_mountable,
            max_per_user: item.max_per_user,
            stock_remaining: item.stock_remaining,
            stackable: item.stackable,
            max_reached: item.max_reached,
            stock_sold_out: item.stock_sold_out,
          },
        });
      }, 340);
    },
    [emitMascotEvent]
  );

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
    };
  }, []);

  const isAdmin = user?.role === 'admin';
  const currentUserId = user?.id ?? 0;
  const rawTab = searchParams.get('tab');
  const activeTab: ShopTab =
    rawTab === 'inventory'
      ? 'inventory'
      : rawTab === 'crafts'
        ? 'crafts'
        : rawTab === 'trades'
          ? 'trades'
          : rawTab === 'admin' && isAdmin
            ? 'admin'
            : 'shop';

  const rawInventoryUserId = Number(searchParams.get('user'));
  const viewedInventoryUserId =
    Number.isInteger(rawInventoryUserId) && rawInventoryUserId > 0
      ? rawInventoryUserId
      : currentUserId;
  const isViewingOtherUser =
    activeTab === 'inventory' && viewedInventoryUserId > 0 && viewedInventoryUserId !== currentUserId;

  const setActiveTab = (nextTab: ShopTab) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === 'shop') {
      next.delete('tab');
    } else {
      next.set('tab', nextTab);
    }
    if (nextTab !== 'inventory') {
      next.delete('user');
    }
    setSearchParams(next, { replace: true });
  };

  const selectInventoryUser = (targetUserId: number) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'inventory');
    if (targetUserId === currentUserId) {
      next.delete('user');
    } else {
      next.set('user', String(targetUserId));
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

  const cosmeticsQuery = useQuery({
    queryKey: ['minigame-cosmetics'],
    queryFn: api.getUserMiniGameCosmetics,
  });

  const inventoryUsersQuery = useQuery({
    queryKey: ['shop-inventory-users'],
    queryFn: api.listInventoryUsers,
    enabled: activeTab === 'inventory',
  });

  const viewedUserInventoryQuery = useQuery({
    queryKey: ['shop-user-inventory', viewedInventoryUserId],
    queryFn: () => api.getUserInventoryOverview(viewedInventoryUserId),
    enabled: isViewingOtherUser,
  });

  const tradesQuery = useQuery({
    queryKey: ['shop-trades'],
    queryFn: api.listUserTrades,
  });

  const craftRecipesQuery = useQuery({
    queryKey: ['shop-craft-recipes'],
    queryFn: api.listShopCraftRecipes,
  });

  const tradePartnersQuery = useQuery({
    queryKey: ['shop-trade-partners'],
    queryFn: api.listTradePartners,
    enabled: tradeModalOpen || activeTab === 'trades',
  });

  const notificationsQuery = useQuery({
    queryKey: ['site-notifications', user?.id ?? null],
    queryFn: api.getNotifications,
    enabled: Boolean(user),
    staleTime: 5_000,
  });

  const markedShopAnnouncementIdRef = useRef<number | null>(null);
  const markedTradeIdRef = useRef<number | null>(null);
  const markedInventoryGrantNotifIdRef = useRef<number | null>(null);

  useEffect(() => {
    markedShopAnnouncementIdRef.current = null;
    markedTradeIdRef.current = null;
    markedInventoryGrantNotifIdRef.current = null;
  }, [user?.id]);

  const activeShopAnnouncementId = notificationsQuery.data?.shop_notification.active
    ? (notificationsQuery.data.shop_notification.announcement?.id ?? null)
    : null;
  const activeLatestTradeId = notificationsQuery.data?.trade_notification.active
    ? notificationsQuery.data.trade_notification.latest_trade_id
    : null;
  const activeInventoryGrantNotifId = notificationsQuery.data?.inventory_grant_notification?.active
    ? notificationsQuery.data.inventory_grant_notification.latest_notification_id
    : null;

  useEffect(() => {
    if (!user || activeTab !== 'shop' || activeShopAnnouncementId === null) {
      return;
    }
    if (markedShopAnnouncementIdRef.current === activeShopAnnouncementId) {
      return;
    }
    markedShopAnnouncementIdRef.current = activeShopAnnouncementId;
    let cancelled = false;

    api
      .markShopNotificationSeen()
      .then((updated) => {
        if (!cancelled) {
          queryClient.setQueryData(['site-notifications', user.id], updated);
        }
      })
      .catch(() => {
        markedShopAnnouncementIdRef.current = null;
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, activeShopAnnouncementId, queryClient, user]);

  useEffect(() => {
    if (!user || activeTab !== 'trades' || activeLatestTradeId === null) {
      return;
    }
    if (markedTradeIdRef.current === activeLatestTradeId) {
      return;
    }
    markedTradeIdRef.current = activeLatestTradeId;
    let cancelled = false;

    api
      .markTradesNotificationSeen()
      .then((updated) => {
        if (!cancelled) {
          queryClient.setQueryData(['site-notifications', user.id], updated);
          queryClient.invalidateQueries({ queryKey: ['shop-trades'] });
        }
      })
      .catch(() => {
        markedTradeIdRef.current = null;
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, activeLatestTradeId, queryClient, user]);

  useEffect(() => {
    if (
      !user ||
      activeTab !== 'inventory' ||
      isViewingOtherUser ||
      activeInventoryGrantNotifId === null
    ) {
      return;
    }
    if (markedInventoryGrantNotifIdRef.current === activeInventoryGrantNotifId) {
      return;
    }
    markedInventoryGrantNotifIdRef.current = activeInventoryGrantNotifId;
    let cancelled = false;

    api
      .markInventoryGrantsNotificationSeen()
      .then((updated) => {
        if (!cancelled) {
          queryClient.setQueryData(['site-notifications', user.id], updated);
          queryClient.invalidateQueries({ queryKey: ['shop-inventory'] });
          queryClient.invalidateQueries({ queryKey: ['shop-passive-bonus'] });
        }
      })
      .catch(() => {
        markedInventoryGrantNotifIdRef.current = null;
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, activeInventoryGrantNotifId, isViewingOtherUser, queryClient, user]);

  const invalidateShopState = () => {
    queryClient.invalidateQueries({ queryKey: ['shop-items'] });
    queryClient.invalidateQueries({ queryKey: ['shop-inventory'] });
    queryClient.invalidateQueries({ queryKey: ['shop-passive-bonus'] });
    queryClient.invalidateQueries({ queryKey: ['shop-inventory-users'] });
    queryClient.invalidateQueries({ queryKey: ['shop-user-inventory'] });
    queryClient.invalidateQueries({ queryKey: ['shop-trades'] });
    queryClient.invalidateQueries({ queryKey: ['shop-trade-partners'] });
    queryClient.invalidateQueries({ queryKey: ['my-transactions'] });
    queryClient.invalidateQueries({ queryKey: ['admin-transactions'] });
    queryClient.invalidateQueries({ queryKey: ['admin-shop-items'] });
    queryClient.invalidateQueries({ queryKey: ['shop-craft-recipes'] });
    queryClient.invalidateQueries({ queryKey: ['admin-shop-craft-recipes'] });
    queryClient.invalidateQueries({ queryKey: ['site-notifications'] });
    queryClient.invalidateQueries({ queryKey: ['minigame-cosmetics'] });
    queryClient.invalidateQueries({ queryKey: ['den-state'] });
    queryClient.invalidateQueries({ queryKey: ['den-players'] });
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
      emitMascotEvent({
        type: 'purchase_success',
        itemName: res.item.name,
        spentCoins: res.spent_coins,
        dailyPassiveBonus: res.item.daily_passive_bonus,
      });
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
      emitMascotEvent({
        type: 'sell_success',
        itemName: res.item_name,
        quantity: res.sold_quantity,
        earnedCoins: res.earned_coins,
      });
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
        emitMascotEvent({
          type: 'claim_passive',
          amount: res.amount,
        });
        notify(`Пассивный ежедневный бонус получен: +${res.amount} Е.`, 'success');
      } else if (
        res.status.require_previous_day_visit &&
        !res.status.visited_previous_day &&
        !res.status.claimed_today
      ) {
        notify(
          'Пассивный бонус недоступен: для начисления нужно было зайти на сайт вчера.',
          'info'
        );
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
    onSuccess: (res, entry) => {
      if (typeof res.coins_balance === 'number') {
        updateBalanceLocal(res.coins_balance);
      }
      invalidateShopState();
      emitMascotEvent({
        type: 'use_item',
        itemName: entry.item.name,
        isCosmetic: entry.item.category === 'cosmetic',
      });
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
      setTradeInitialRecipientId(null);
      setTradeInitialRequestedItemId(null);
      invalidateShopState();
      emitMascotEvent({
        type: 'trade_created',
        recipientUsername: trade.recipient_username,
        isGift: !trade.requested_item_id && (trade.requested_coins ?? 0) <= 0,
      });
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
      void refreshUser();
      invalidateShopState();
      emitMascotEvent({
        type: 'trade_accepted',
        senderUsername: trade.sender_username,
      });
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
      emitMascotEvent({ type: 'trade_rejected' });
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
      emitMascotEvent({ type: 'trade_cancelled' });
      notify('Предложение обмена отменено, предметы и е-баллы снова свободны.', 'info');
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
  const craftRecipes = craftRecipesQuery.data ?? [];
  const totalOwnedCount = inventoryItems.reduce((sum, entry) => sum + entry.quantity, 0);
  const userBalance = user?.coins_balance ?? 0;

  const groupedShopCategories = useMemo(() => {
    const byCategory = new Map<ShopItemCategory, ShopItemDTO[]>();
    for (const item of shopItems) {
      const list = byCategory.get(item.category);
      if (list) {
        list.push(item);
      } else {
        byCategory.set(item.category, [item]);
      }
    }

    const groups: { category: ShopItemCategory; label: string; items: ShopItemDTO[] }[] = [];
    for (const category of SHOP_CATEGORY_DISPLAY_ORDER) {
      const itemsInCategory = byCategory.get(category);
      if (itemsInCategory && itemsInCategory.length > 0) {
        groups.push({
          category,
          label: SHOP_CATEGORY_SECTION_LABELS[category] ?? SHOP_ITEM_CATEGORY_LABELS[category],
          items: itemsInCategory,
        });
        byCategory.delete(category);
      }
    }
    for (const [category, itemsInCategory] of byCategory.entries()) {
      if (itemsInCategory.length > 0) {
        groups.push({
          category,
          label: SHOP_CATEGORY_SECTION_LABELS[category] ?? SHOP_ITEM_CATEGORY_LABELS[category],
          items: itemsInCategory,
        });
      }
    }
    return groups;
  }, [shopItems]);

  const incomingPendingCount = useMemo(
    () => trades.filter((t) => t.status === 'pending' && t.recipient_id === currentUserId).length,
    [trades, currentUserId]
  );

  const lockedOutgoingCoins = useMemo(
    () =>
      trades.reduce(
        (sum, t) =>
          t.status === 'pending' && t.sender_id === currentUserId
            ? sum + (t.offered_coins ?? 0)
            : sum,
        0
      ),
    [trades, currentUserId]
  );

  const availableBalance = Math.max(0, userBalance - lockedOutgoingCoins);

  const canCreateTrade = useMemo(
    () =>
      inventoryItems.some(
        (e) => e.item.tradable && e.quantity - (e.locked_quantity ?? 0) > 0
      ) || userBalance - lockedOutgoingCoins > 0,
    [inventoryItems, userBalance, lockedOutgoingCoins]
  );

  const openTradeForItem = (entry?: UserInventoryItemDTO) => {
    setTradeInitialItemId(entry?.item_id ?? null);
    setTradeInitialRecipientId(null);
    setTradeInitialRequestedItemId(null);
    setTradeModalOpen(true);
  };

  const openTradeRequestingItem = (ownerUserId: number, entry: UserInventoryItemDTO) => {
    setTradeInitialItemId(null);
    setTradeInitialRecipientId(ownerUserId);
    setTradeInitialRequestedItemId(entry.item_id);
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

          <div className="relative mt-8 sm:mt-0 flex items-center gap-3 rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md px-4 py-3 shrink-0 self-start sm:self-auto">
            <ShopBalanceUgolyokPerch
              activeTab={activeTab}
              availableBalance={availableBalance}
              event={mascotEvent}
            />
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
              aria-selected={activeTab === 'crafts'}
              onClick={() => setActiveTab('crafts')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'crafts'
                  ? 'bg-[#D4A853] text-[#0B0B0E]'
                  : 'text-[#9A968E] hover:text-[#F5F3EE]'
              }`}
            >
              <Hammer className="w-4 h-4 shrink-0" />
              <span>Крафты</span>
              <span
                className={`font-mono text-xs tabular-nums ${
                  activeTab === 'crafts' ? 'text-[#0B0B0E]/75' : 'text-[#68655F]'
                }`}
              >
                ({craftRecipes.length})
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
          <section
            ref={catalogSectionRef}
            aria-label="Каталог магазина"
            className="relative"
          >
            <ShopCatalogSnezhokOverlay
              containerRef={catalogSectionRef}
              items={shopItems}
              availableBalance={availableBalance}
              event={mascotEvent}
            />
            {shopItemsQuery.isLoading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                {[0, 1, 2, 3, 4, 5].map((idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden animate-pulse"
                  >
                    <div className="aspect-square bg-white/[0.04]" />
                    <div className="p-3 space-y-2">
                      <div className="h-2.5 w-16 rounded bg-white/[0.06]" />
                      <div className="h-4 w-24 rounded bg-white/[0.08]" />
                      <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between">
                        <div className="h-4 w-10 rounded bg-white/[0.06]" />
                        <div className="h-6 w-14 rounded-md bg-white/[0.08]" />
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
              <div className="space-y-8">
                {groupedShopCategories.map((group) => (
                  <div key={group.category} className="space-y-3.5">
                    <div className="flex items-center gap-3">
                      <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] shrink-0">
                        {group.label}
                      </h2>
                      <span className="font-mono text-xs tabular-nums text-[#9A968E] shrink-0">
                        ({group.items.length})
                      </span>
                      <div className="h-px flex-1 bg-white/[0.08]" />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 items-start">
                      {group.items.map((item) => (
                        <ShopCatalogCard
                          key={item.id}
                          item={item}
                          userBalance={availableBalance}
                          isPurchasing={purchasingItemId === item.id}
                          onRequestPurchase={(target) => setConfirmItem(target)}
                          onHoverItem={handleHoverShopItem}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : activeTab === 'inventory' ? (
          <section aria-label="Инвентарь пользователя" className="space-y-6">
            <InventoryUsersBar
              users={inventoryUsersQuery.data ?? []}
              currentUserId={currentUserId}
              selectedUserId={viewedInventoryUserId}
              onSelectUser={selectInventoryUser}
            />

            {isViewingOtherUser ? (
              viewedUserInventoryQuery.isLoading ? (
                <div className="space-y-6">
                  <div className="h-20 rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md animate-pulse" />
                  <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-5">
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3 animate-pulse">
                      {Array.from({ length: INVENTORY_MIN_SLOTS }).map((_, idx) => (
                        <div key={idx} className="aspect-square rounded-xl bg-white/[0.04]" />
                      ))}
                    </div>
                  </div>
                </div>
              ) : viewedUserInventoryQuery.isError || !viewedUserInventoryQuery.data ? (
                <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-10 text-center space-y-3">
                  <p className="text-sm text-[#FCA5A5]">
                    Не удалось загрузить инвентарь выбранного участника.
                  </p>
                  <div className="flex items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => viewedUserInventoryQuery.refetch()}
                      className="px-4 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853]/50 transition-colors cursor-pointer"
                    >
                      Попробовать снова
                    </button>
                    <button
                      type="button"
                      onClick={() => selectInventoryUser(currentUserId)}
                      className="px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-xs font-semibold text-[#0B0B0E] transition-colors cursor-pointer"
                    >
                      Мой инвентарь
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <PassiveBonusBar
                    status={viewedUserInventoryQuery.data.passive_bonus}
                    isClaiming={false}
                    onClaim={() => {}}
                    ownerUsername={viewedUserInventoryQuery.data.user.username}
                    readOnly
                  />

                  <InventorySlotGrid
                    key={`inv-user-${viewedUserInventoryQuery.data.user.id}`}
                    items={viewedUserInventoryQuery.data.items}
                    passiveStatus={viewedUserInventoryQuery.data.passive_bonus}
                    usingItemId={null}
                    readOnly
                    ownerUsername={viewedUserInventoryQuery.data.user.username}
                    canRequestTrade={canCreateTrade}
                    onUse={() => {}}
                    onRequestSell={() => {}}
                    onRequestTrade={() => {}}
                    onRequestTradeWithOwner={(target) =>
                      openTradeRequestingItem(viewedUserInventoryQuery.data!.user.id, target)
                    }
                    onGoToShop={() => setActiveTab('shop')}
                  />
                </>
              )
            ) : (
              <>
                <PassiveBonusBar
                  status={passiveBonusQuery.data}
                  isClaiming={claimPassiveMutation.isPending}
                  onClaim={() => claimPassiveMutation.mutate()}
                />

                <CosmeticLoadoutBar
                  items={inventoryItems}
                  cosmetics={cosmeticsQuery.data}
                  usingItemId={usingItemId}
                  onToggleItem={(target) => useMutationHook.mutate(target)}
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
                    key={`inv-self-${currentUserId}`}
                    items={inventoryItems}
                    passiveStatus={passiveBonusQuery.data}
                    cosmetics={cosmeticsQuery.data}
                    usingItemId={usingItemId}
                    onUse={(target) => useMutationHook.mutate(target)}
                    onRequestSell={(target) => setSellEntry(target)}
                    onRequestTrade={(target) => openTradeForItem(target)}
                    onGoToShop={() => setActiveTab('shop')}
                  />
                )}
              </>
            )}
          </section>
        ) : activeTab === 'crafts' ? (
          <section aria-label="Крафт коллекционных предметов">
            <ShopCraftPanel
              recipes={craftRecipes}
              inventoryItems={inventoryItems}
              isLoading={craftRecipesQuery.isLoading || inventoryQuery.isLoading}
              isError={craftRecipesQuery.isError || inventoryQuery.isError}
              onRetry={() => {
                craftRecipesQuery.refetch();
                inventoryQuery.refetch();
              }}
              onCraftSuccess={() => {
                invalidateShopState();
              }}
              onGoToInventory={() => setActiveTab('inventory')}
              onGoToShop={() => setActiveTab('shop')}
            />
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
              mascotEvent={mascotEvent}
            />
          </section>
        )}

        {/* Purchase Confirmation Modal */}
        {confirmItem && (
          <PurchaseConfirmModal
            item={confirmItem}
            userBalance={availableBalance}
            lockedOutgoingCoins={lockedOutgoingCoins}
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
            userBalance={userBalance}
            lockedOutgoingCoins={lockedOutgoingCoins}
            initialOfferedItemId={tradeInitialItemId}
            initialRecipientId={tradeInitialRecipientId}
            initialRequestedItemId={tradeInitialRequestedItemId}
            isPending={createTradeMutation.isPending}
            onCancel={() => {
              setTradeModalOpen(false);
              setTradeInitialItemId(null);
              setTradeInitialRecipientId(null);
              setTradeInitialRequestedItemId(null);
            }}
            onSubmit={(payload) => createTradeMutation.mutate(payload)}
          />
        )}
      </div>
    </>
  );
}
