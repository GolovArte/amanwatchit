import { ArrowLeftRight, Check, Coins, Gift, Plus, X } from 'lucide-react';
import { ITEM_TRADE_STATUS_LABELS, type ItemTradeDTO } from '../../types';
import { parseUtcDate } from '../../utils/dateFormat';
import { ShopItemThumb } from './ShopActionModals';
import { ShopTradesMascotBanner } from './ShopTradesMascotBanner';
import type { ShopMascotEvent } from './shopMascotLogic';

function TradeItemChip({
  name,
  iconKey,
  iconUrl,
  quantity,
  extraCoins = 0,
  label,
}: {
  name: string;
  iconKey: string;
  iconUrl: string | null;
  quantity: number;
  extraCoins?: number;
  label: string;
}) {
  return (
    <div className="flex items-center gap-3 min-w-0">
      <div className="w-11 h-11 rounded-lg overflow-hidden border border-white/12 bg-[#101015] shrink-0">
        <ShopItemThumb item={{ name, icon_key: iconKey, icon_url: iconUrl }} />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] text-[#9A968E]">{label}</p>
        <p className="text-sm font-medium text-[#F5F3EE] truncate">
          {name}{' '}
          <span className="font-mono font-semibold tabular-nums text-[#D4A853]">×{quantity}</span>
          {extraCoins > 0 && (
            <span className="font-mono font-semibold tabular-nums text-[#D4A853]">
              {' '}
              + {extraCoins.toLocaleString('ru-RU')} Е
            </span>
          )}
        </p>
      </div>
    </div>
  );
}

function TradeCoinsChip({
  coins,
  label,
  tone = 'gold',
}: {
  coins: number;
  label: string;
  tone?: 'gold' | 'green';
}) {
  const isGreen = tone === 'green';
  return (
    <div className="flex items-center gap-3 min-w-0">
      <div
        className={`w-11 h-11 rounded-lg border flex items-center justify-center shrink-0 ${
          isGreen
            ? 'border-[#22C55E]/30 bg-[#22C55E]/10 text-[#22C55E]'
            : 'border-[#D4A853]/30 bg-[#D4A853]/10 text-[#D4A853]'
        }`}
      >
        <Coins className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] text-[#9A968E]">{label}</p>
        <p
          className={`text-sm font-mono font-semibold tabular-nums truncate ${
            isGreen ? 'text-[#22C55E]' : 'text-[#D4A853]'
          }`}
        >
          {coins.toLocaleString('ru-RU')} Е
        </p>
      </div>
    </div>
  );
}

function TradeRowCard({
  trade,
  currentUserId,
  busyTradeId,
  onAccept,
  onReject,
  onCancel,
}: {
  trade: ItemTradeDTO;
  currentUserId: number;
  busyTradeId: number | null;
  onAccept: (tradeId: number) => void;
  onReject: (tradeId: number) => void;
  onCancel: (tradeId: number) => void;
}) {
  const isIncoming = trade.recipient_id === currentUserId;
  const isPending = trade.status === 'pending';
  const isBusy = busyTradeId === trade.id;
  const counterparty = isIncoming ? trade.sender_username : trade.recipient_username;

  const statusTone =
    trade.status === 'accepted'
      ? 'text-[#22C55E]'
      : trade.status === 'pending'
        ? 'text-[#D4A853]'
        : 'text-[#9A968E]';

  return (
    <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div className="space-y-3 min-w-0 flex-1">
        {/* Top unboxed metadata line */}
        <p className="text-xs text-[#9A968E] flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="font-semibold text-[#F5F3EE]">
            {isIncoming ? `От ${counterparty}` : `Кому: ${counterparty}`}
          </span>
          <span aria-hidden="true">·</span>
          <span className={`font-medium ${statusTone}`}>
            {ITEM_TRADE_STATUS_LABELS[trade.status]}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-[#68655F]">
            {(() => {
              const parsed = parseUtcDate(trade.created_at);
              return parsed
                ? parsed.toLocaleString('ru-RU', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '—';
            })()}
          </span>
        </p>

        {/* Exchange items / points row */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5">
          {trade.offered_item_id && trade.offered_item_name && trade.offered_item_icon_key ? (
            <TradeItemChip
              name={trade.offered_item_name}
              iconKey={trade.offered_item_icon_key}
              iconUrl={trade.offered_item_icon_url}
              quantity={trade.offered_quantity}
              extraCoins={trade.offered_coins}
              label={isIncoming ? 'Вы получите' : 'Вы отдаёте'}
            />
          ) : (
            <TradeCoinsChip
              coins={trade.offered_coins}
              label={isIncoming ? 'Вы получите' : 'Вы отдаёте'}
              tone={isIncoming ? 'green' : 'gold'}
            />
          )}

          <ArrowLeftRight className="w-4 h-4 text-[#68655F] shrink-0 hidden sm:block" />

          {trade.requested_item_id && trade.requested_item_name && trade.requested_item_icon_key ? (
            <TradeItemChip
              name={trade.requested_item_name}
              iconKey={trade.requested_item_icon_key}
              iconUrl={trade.requested_item_icon_url}
              quantity={trade.requested_quantity}
              extraCoins={trade.requested_coins}
              label={isIncoming ? 'Взамен отдаёте' : 'Вы получите'}
            />
          ) : trade.requested_coins > 0 ? (
            <TradeCoinsChip
              coins={trade.requested_coins}
              label={isIncoming ? 'Взамен отдаёте' : 'Вы получите'}
              tone={isIncoming ? 'gold' : 'green'}
            />
          ) : (
            <div className="flex items-center gap-2 text-xs text-[#9A968E]">
              <Gift className="w-4 h-4 text-[#D4A853] shrink-0" />
              <span>Без встречного предмета (подарок)</span>
            </div>
          )}
        </div>

        {trade.note && (
          <p className="text-xs text-[#C7C2B8] leading-relaxed">«{trade.note}»</p>
        )}
      </div>

      {/* Actions for pending trades */}
      {isPending && (
        <div className="flex items-center gap-2 shrink-0 self-start lg:self-center">
          {isIncoming ? (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onAccept(trade.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-50 text-[#0B0B0E] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isBusy ? 'Обработка...' : 'Принять'}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onReject(trade.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-[#0B0B0E]/45 hover:border-[#EF4444]/50 hover:text-[#FCA5A5] disabled:opacity-50 text-[#9A968E] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Отклонить</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onCancel(trade.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-[#0B0B0E]/45 hover:border-white/30 hover:text-[#F5F3EE] disabled:opacity-50 text-[#9A968E] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>{isBusy ? 'Отмена...' : 'Отменить'}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function ShopTradesPanel({
  trades,
  currentUserId,
  canCreateTrade,
  busyTradeId,
  isLoading,
  isError,
  onRetry,
  onOpenCreate,
  onAccept,
  onReject,
  onCancel,
  mascotEvent = null,
}: {
  trades: ItemTradeDTO[];
  currentUserId: number;
  canCreateTrade: boolean;
  busyTradeId: number | null;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onOpenCreate: () => void;
  onAccept: (tradeId: number) => void;
  onReject: (tradeId: number) => void;
  onCancel: (tradeId: number) => void;
  mascotEvent?: ShopMascotEvent | null;
}) {
  const incomingPending = trades.filter(
    (t) => t.status === 'pending' && t.recipient_id === currentUserId
  );
  const outgoingPending = trades.filter(
    (t) => t.status === 'pending' && t.sender_id === currentUserId
  );
  const historyTrades = trades.filter((t) => t.status !== 'pending');

  if (isLoading) {
    return (
      <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-8 text-sm text-[#9A968E]">
        Загрузка предложений обмена...
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-10 text-center space-y-3">
        <p className="text-sm text-[#FCA5A5]">Не удалось загрузить обмены.</p>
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
      {/* Toolbar with Snezhok & Ugolyok deal notaries perched on top */}
      <div className="relative pt-10 sm:pt-11">
        <div className="relative rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <ShopTradesMascotBanner
            incomingCount={incomingPending.length}
            outgoingCount={outgoingPending.length}
            totalTradesCount={trades.length}
            event={mascotEvent}
          />
          <div className="min-w-0">
          <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
            Обмен предметами и е-баллами
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#9A968E]">
            Обменивайтесь предметами и е-баллами с участниками клуба или дарите предметы из
            инвентаря. Перевод происходит мгновенно после подтверждения получателем.
          </p>
        </div>

        <button
          type="button"
          disabled={!canCreateTrade}
          onClick={onOpenCreate}
          className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
            canCreateTrade
              ? 'bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] cursor-pointer'
              : 'bg-white/[0.05] text-[#68655F] border border-white/[0.08] cursor-not-allowed'
          }`}
        >
          <Plus className="w-4 h-4" />
          <span>Предложить обмен</span>
        </button>
        </div>
      </div>

      {/* Incoming pending offers */}
      {incomingPending.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#D4A853]">
            Входящие предложения ({incomingPending.length})
          </h3>
          <div className="divide-y divide-white/[0.08] rounded-xl border border-[#D4A853]/35 bg-[#141419]/35 backdrop-blur-md overflow-hidden">
            {incomingPending.map((trade) => (
              <TradeRowCard
                key={trade.id}
                trade={trade}
                currentUserId={currentUserId}
                busyTradeId={busyTradeId}
                onAccept={onAccept}
                onReject={onReject}
                onCancel={onCancel}
              />
            ))}
          </div>
        </div>
      )}

      {/* Outgoing pending offers */}
      {outgoingPending.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9A968E]">
            Ваши отправленные предложения ({outgoingPending.length})
          </h3>
          <div className="divide-y divide-white/[0.08] rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden">
            {outgoingPending.map((trade) => (
              <TradeRowCard
                key={trade.id}
                trade={trade}
                currentUserId={currentUserId}
                busyTradeId={busyTradeId}
                onAccept={onAccept}
                onReject={onReject}
                onCancel={onCancel}
              />
            ))}
          </div>
        </div>
      )}

      {/* Empty state if no active and no history */}
      {trades.length === 0 ? (
        <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-10 text-center space-y-2">
          <p className="font-display text-lg font-semibold text-[#F5F3EE]">Обменов пока нет</p>
          <p className="text-sm text-[#9A968E]">
            {canCreateTrade
              ? 'Нажмите «Предложить обмен», чтобы обменять предметы, предложить е-баллы за предмет или сделать подарок.'
              : 'Купите предмет в магазине или накопите е-баллы, чтобы предложить обмен другим участникам.'}
          </p>
        </div>
      ) : historyTrades.length > 0 ? (
        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9A968E]">
            История обменов ({historyTrades.length})
          </h3>
          <div className="divide-y divide-white/[0.06] rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden">
            {historyTrades.map((trade) => (
              <TradeRowCard
                key={trade.id}
                trade={trade}
                currentUserId={currentUserId}
                busyTradeId={busyTradeId}
                onAccept={onAccept}
                onReject={onReject}
                onCancel={onCancel}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
