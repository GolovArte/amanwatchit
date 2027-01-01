import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calendar, X } from 'lucide-react';
import { api } from '../../api/client';
import {
  TRANSACTION_REASON_LABELS,
  type CoinTransactionDTO,
  type TransactionReason,
} from '../../types';
import { formatUtcDateTime } from '../../utils/dateFormat';

type TransactionCategoryTab =
  | 'all'
  | 'daily_bonus'
  | 'reviews'
  | 'news_like_reward'
  | 'year_recap'
  | 'minigame_reward'
  | 'retro'
  | 'admin_grant'
  | 'bet'
  | 'shop_purchase'
  | 'refund';

const CATEGORY_TABS: Array<{
  key: TransactionCategoryTab;
  label: string;
  matches: (reason: TransactionReason) => boolean;
}> = [
  { key: 'all', label: 'Все', matches: () => true },
  { key: 'daily_bonus', label: 'Ежедневный бонус', matches: (r) => r === 'daily_bonus' },
  {
    key: 'reviews',
    label: 'За отзывы',
    matches: (r) => r === 'watched_review_reward' || r === 'watched_milestone_bonus',
  },
  { key: 'news_like_reward', label: 'Лайки постов', matches: (r) => r === 'news_like_reward' },
  {
    key: 'year_recap',
    label: 'Итоги года',
    matches: (r) => r === 'year_recap_fill_reward' || r === 'year_recap_view_reward',
  },
  { key: 'minigame_reward', label: 'Мини-игры', matches: (r) => r === 'minigame_reward' },
  {
    key: 'retro',
    label: 'Ретро',
    matches: (r) => r === 'retro_playtime' || r === 'retro_challenge',
  },
  { key: 'admin_grant', label: 'От админа', matches: (r) => r === 'admin_grant' },
  { key: 'bet', label: 'Ставки', matches: (r) => r === 'bet' },
  {
    key: 'shop_purchase',
    label: 'Магазин',
    matches: (r) =>
      r === 'shop_purchase' ||
      r === 'shop_sell' ||
      r === 'inventory_passive_bonus' ||
      r === 'item_trade',
  },
  { key: 'refund', label: 'Возвраты', matches: (r) => r === 'refund' },
];

function getTodayLocalIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateRu(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

export function AdminTransactionsLedger() {
  const [categoryTab, setCategoryTab] = useState<TransactionCategoryTab>('all');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const tzOffsetMinutes = useMemo(() => new Date().getTimezoneOffset(), []);

  const transactionsQuery = useQuery({
    queryKey: ['admin-transactions', selectedDate || 'all-days'],
    queryFn: () =>
      api.listAdminTransactions(
        selectedDate ? { date: selectedDate, tzOffsetMinutes } : undefined
      ),
  });

  const allTransactions: CoinTransactionDTO[] = transactionsQuery.data ?? [];

  const categoryCounts = useMemo(() => {
    const counts: Record<TransactionCategoryTab, number> = {
      all: allTransactions.length,
      daily_bonus: 0,
      reviews: 0,
      news_like_reward: 0,
      year_recap: 0,
      minigame_reward: 0,
      retro: 0,
      admin_grant: 0,
      bet: 0,
      shop_purchase: 0,
      refund: 0,
    };
    for (const tx of allTransactions) {
      if (tx.reason === 'daily_bonus') counts.daily_bonus += 1;
      else if (tx.reason === 'news_like_reward') counts.news_like_reward += 1;
      else if (tx.reason === 'year_recap_fill_reward' || tx.reason === 'year_recap_view_reward') {
        counts.year_recap += 1;
      } else if (tx.reason === 'watched_review_reward' || tx.reason === 'watched_milestone_bonus') {
        counts.reviews += 1;
      } else if (tx.reason === 'minigame_reward') counts.minigame_reward += 1;
      else if (tx.reason === 'retro_playtime' || tx.reason === 'retro_challenge') {
        counts.retro += 1;
      } else if (tx.reason === 'admin_grant') counts.admin_grant += 1;
      else if (tx.reason === 'bet') counts.bet += 1;
      else if (
        tx.reason === 'shop_purchase' ||
        tx.reason === 'shop_sell' ||
        tx.reason === 'inventory_passive_bonus' ||
        tx.reason === 'item_trade'
      ) {
        counts.shop_purchase += 1;
      }
      else if (tx.reason === 'refund') counts.refund += 1;
    }
    return counts;
  }, [allTransactions]);

  const activeCategoryDef =
    CATEGORY_TABS.find((t) => t.key === categoryTab) ?? CATEGORY_TABS[0];

  const filteredTransactions = useMemo(
    () => allTransactions.filter((tx) => activeCategoryDef.matches(tx.reason)),
    [allTransactions, activeCategoryDef]
  );

  const summary = useMemo(() => {
    let credited = 0;
    let debited = 0;
    for (const tx of filteredTransactions) {
      if (tx.amount >= 0) credited += tx.amount;
      else debited += Math.abs(tx.amount);
    }
    return { credited, debited };
  }, [filteredTransactions]);

  const todayIso = getTodayLocalIso();
  const isTodaySelected = selectedDate === todayIso;
  const hasFilters = categoryTab !== 'all' || selectedDate !== '';

  return (
    <div className="space-y-3.5">
      {/* Header + Separate Day Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
            Журнал транзакций е-баллов
          </h2>
          <p className="mt-0.5 text-xs text-[#9A968E]">
            {selectedDate
              ? `Показаны операции за ${formatDateRu(selectedDate)}`
              : 'Последние операции по всем дням. Выберите категорию или конкретный день.'}
          </p>
        </div>

        {/* Day picker filter */}
        <div
          aria-label="Фильтр транзакций по дню"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-white/15 bg-[#141419]/55 backdrop-blur-xl p-1.5"
        >
          <label
            htmlFor="admin-tx-date-filter"
            className="inline-flex items-center gap-1.5 pl-2 text-xs text-[#9A968E] whitespace-nowrap"
          >
            <Calendar className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
            <span>День:</span>
          </label>
          <input
            id="admin-tx-date-filter"
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-2.5 py-1.5 rounded-md bg-[#0B0B0E] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setSelectedDate(isTodaySelected ? '' : todayIso)}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              isTodaySelected
                ? 'bg-[#D4A853] text-[#0B0B0E]'
                : 'border border-white/10 text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/20'
            }`}
          >
            Сегодня
          </button>
          {selectedDate && (
            <button
              type="button"
              onClick={() => setSelectedDate('')}
              aria-label="Сбросить выбор дня"
              title="Показать все дни"
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-white/10 text-xs text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/20 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Все дни</span>
            </button>
          )}
        </div>
      </div>

      {/* Category Tabs */}
      <div
        role="tablist"
        aria-label="Категории транзакций е-баллов"
        className="flex flex-wrap lg:flex-nowrap items-center gap-1 w-full p-1 rounded-lg bg-[#141419]/55 backdrop-blur-xl border border-white/15"
      >
        {CATEGORY_TABS.map((tab) => {
          const isActive = categoryTab === tab.key;
          const count = categoryCounts[tab.key];
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setCategoryTab(tab.key)}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-[#D4A853] text-[#0B0B0E]'
                  : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.03]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  isActive ? 'text-[#0B0B0E]/75' : 'text-[#68655F]'
                }`}
              >
                ({count})
              </span>
            </button>
          );
        })}
      </div>

      {/* Table + Summary Strip */}
      <div className="overflow-x-auto rounded-xl border border-white/15 bg-[#141419]/55 backdrop-blur-xl">
        <div className="px-4 py-2.5 border-b border-white/[0.06] bg-[#0B0B0E]/45 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9A968E]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              Операций:{' '}
              <strong className="font-mono tabular-nums text-[#F5F3EE]">
                {filteredTransactions.length}
              </strong>
            </span>
            {summary.credited > 0 && (
              <span>
                Начислено:{' '}
                <strong className="font-mono tabular-nums text-[#22C55E]">
                  +{summary.credited.toLocaleString('ru-RU')} Е
                </strong>
              </span>
            )}
            {summary.debited > 0 && (
              <span>
                Списано:{' '}
                <strong className="font-mono tabular-nums text-[#EF4444]">
                  -{summary.debited.toLocaleString('ru-RU')} Е
                </strong>
              </span>
            )}
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setCategoryTab('all');
                setSelectedDate('');
              }}
              className="text-xs font-medium text-[#D4A853] hover:text-[#E5BC6B] transition-colors cursor-pointer"
            >
              Сбросить фильтры
            </button>
          )}
        </div>

        {transactionsQuery.isLoading ? (
          <div className="p-8 text-center text-sm text-[#9A968E]">
            Загрузка журнала транзакций...
          </div>
        ) : transactionsQuery.isError ? (
          <div className="p-8 text-center text-sm text-[#FCA5A5]">
            Не удалось загрузить журнал транзакций.
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm text-[#9A968E]">
              {selectedDate
                ? `Транзакций в категории «${activeCategoryDef.label}» за ${formatDateRu(selectedDate)} не найдено.`
                : `Транзакций в категории «${activeCategoryDef.label}» пока нет.`}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setCategoryTab('all');
                  setSelectedDate('');
                }}
                className="inline-flex items-center px-3 py-1.5 rounded-lg border border-white/12 text-xs font-medium text-[#D4A853] hover:border-[#D4A853]/50 transition-colors cursor-pointer"
              >
                Показать все операции
              </button>
            )}
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] text-xs text-[#9A968E]">
                <th className="py-3 px-4 font-medium">Участник</th>
                <th className="py-3 px-4 font-medium">Причина</th>
                <th className="py-3 px-4 font-medium">Контекст</th>
                <th className="py-3 px-4 font-medium text-right">Сумма</th>
                <th className="py-3 px-4 font-medium text-right">Время</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {filteredTransactions.map((tx) => (
                <tr key={tx.id} className="hover:bg-white/[0.02]">
                  <td className="py-3 px-4 font-medium text-[#F5F3EE]">{tx.username}</td>
                  <td className="py-3 px-4 text-xs text-[#D4D0C8]">
                    {tx.reason === 'minigame_reward' && tx.related_game_title
                      ? `Награда за игру: ${tx.related_game_title}`
                      : tx.reason === 'admin_grant' && tx.amount < 0
                        ? 'Списание админа'
                        : TRANSACTION_REASON_LABELS[tx.reason]}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#9A968E]">
                    {tx.related_shop_item_name
                      ? `Предмет: ${tx.related_shop_item_name}`
                      : (tx.reason === 'retro_playtime' || tx.reason === 'retro_challenge') &&
                          tx.related_game_title
                        ? `Игра: ${tx.related_game_title}`
                        : tx.related_news_post_title
                          ? `Пост: ${tx.related_news_post_title}`
                          : tx.related_news_post_id
                            ? `Пост #${tx.related_news_post_id}`
                            : tx.related_title_name ?? tx.granted_date ?? '—'}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                      tx.amount >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]'
                    }`}
                  >
                    {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#9A968E] whitespace-nowrap">
                    {formatUtcDateTime(tx.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
