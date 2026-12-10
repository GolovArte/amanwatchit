import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { TRANSACTION_REASON_LABELS, USER_ROLE_LABELS } from '../../types';

const PROFILE_PAGE_BG_URL = '/assets/aistudio/images__6__1d249de6.jpg';

export function ProfilePage() {
  const { user, setupStatus } = useAuth();
  const [tab, setTab] = useState<'transactions' | 'bets'>('transactions');

  const txQuery = useQuery({
    queryKey: ['my-transactions'],
    queryFn: api.getMyTransactions,
  });

  const betsQuery = useQuery({
    queryKey: ['my-bets'],
    queryFn: api.getMyBets,
  });

  const transactions = txQuery.data ?? [];
  const bets = betsQuery.data ?? [];

  const totalSpent = bets.reduce((sum, b) => sum + b.amount, 0);

  return (
    <>
      {/* Full-viewport atmospheric backdrop for the Profile («Профиль») tab */}
      <div
        aria-hidden="true"
        className="page-backdrop-fixed z-0 pointer-events-none select-none overflow-hidden bg-[#0B0B0E]"
      >
        <img
          src={PROFILE_PAGE_BG_URL}
          alt=""
          className="w-full h-full object-contain object-center opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0E]/65 via-[#0B0B0E]/45 to-[#0B0B0E]/88" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_22%,rgba(11,11,14,0.8)_100%)]" />
      </div>

      <div className="relative z-10 space-y-8">
      {/* Profile summary */}
      <div className="border-b border-white/[0.08] pb-6 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <p className="text-xs text-[#9A968E] mb-1">
            <span
              className={
                user?.role === 'premium' && user.premium_active
                  ? 'text-[#D4A853] font-semibold'
                  : ''
              }
            >
              {user ? USER_ROLE_LABELS[user.role] : 'Обычный'}
              {user?.role === 'premium' && !user.premium_active
                ? ' (привилегии отключены)'
                : ''}
            </span>{' '}
            · В клубе с{' '}
            <span className="font-mono tabular-nums">
              {user ? new Date(`${user.created_at}Z`).toLocaleDateString('ru-RU') : '—'}
            </span>
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
            {user?.username}
          </h1>
        </div>

        <div className="grid grid-cols-3 gap-6 sm:gap-10">
          <div>
            <p className="text-xs text-[#9A968E]">Текущий баланс</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#D4A853]">
              {(user?.coins_balance ?? 0).toLocaleString('ru-RU')}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#9A968E]">Вложено в каталог</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#F5F3EE]">
              {totalSpent.toLocaleString('ru-RU')}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#9A968E]">Бонус сегодня</p>
            <p className="mt-1 text-sm font-semibold text-[#22C55E]">
              {user?.daily_bonus_claimed_today
                ? `Начислен (+${setupStatus?.daily_coins_amount ?? 10})`
                : 'Ожидает начисления'}
            </p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex items-center p-1 rounded-lg bg-[#141419] border border-white/[0.08]">
        <button
          type="button"
          onClick={() => setTab('transactions')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'transactions'
              ? 'bg-[#D4A853] text-[#0B0B0E]'
              : 'text-[#9A968E] hover:text-[#F5F3EE]'
          }`}
        >
          История е-баллов ({transactions.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('bets')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'bets'
              ? 'bg-[#D4A853] text-[#0B0B0E]'
              : 'text-[#9A968E] hover:text-[#F5F3EE]'
          }`}
        >
          Мои ставки ({bets.length})
        </button>
      </div>

      {tab === 'transactions' ? (
        <section className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#141419]/90 backdrop-blur-[2px]">
          {txQuery.isLoading ? (
            <div className="p-8 text-sm text-[#9A968E]">Загрузка истории операций...</div>
          ) : transactions.length === 0 ? (
            <div className="p-8 text-sm text-[#9A968E] text-center">Операций пока нет.</div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs text-[#9A968E]">
                  <th className="py-3 px-4 font-medium">Операция</th>
                  <th className="py-3 px-4 font-medium">Детали</th>
                  <th className="py-3 px-4 font-medium text-right">Сумма</th>
                  <th className="py-3 px-4 font-medium text-right">Дата</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4 font-medium text-[#F5F3EE]">
                      {tx.reason === 'minigame_reward' && tx.related_game_title
                        ? `Награда за игру: ${tx.related_game_title}`
                        : TRANSACTION_REASON_LABELS[tx.reason]}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#9A968E]">
                      {tx.related_shop_item_name
                        ? `Предмет: ${tx.related_shop_item_name}`
                        : tx.related_title_name
                        ? `Тайтл: ${tx.related_title_name}`
                        : tx.granted_date
                        ? `За дату ${tx.granted_date}`
                        : '—'}
                    </td>
                    <td
                      className={`py-3.5 px-4 text-right font-mono font-semibold tabular-nums ${
                        tx.amount >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]'
                      }`}
                    >
                      {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#9A968E] whitespace-nowrap">
                      {new Date(`${tx.created_at}Z`).toLocaleString('ru-RU')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ) : (
        <section className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#141419]/90 backdrop-blur-[2px]">
          {betsQuery.isLoading ? (
            <div className="p-8 text-sm text-[#9A968E]">Загрузка ставок...</div>
          ) : bets.length === 0 ? (
            <div className="p-8 text-sm text-[#9A968E] text-center">
              Вы ещё не делали ставок в каталоге.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs text-[#9A968E]">
                  <th className="py-3 px-4 font-medium">Тайтл</th>
                  <th className="py-3 px-4 font-medium text-right">
                    Вложено <span className="whitespace-nowrap">е-баллов</span>
                  </th>
                  <th className="py-3 px-4 font-medium text-right">Дата</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {bets.map((b) => (
                  <tr key={b.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4 font-medium text-[#F5F3EE]">
                      {b.title_name ?? `Позиция #${b.catalog_item_id}`}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-[#D4A853]">
                      {b.amount}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#9A968E] whitespace-nowrap">
                      {new Date(`${b.created_at}Z`).toLocaleString('ru-RU')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
    </>
  );
}
