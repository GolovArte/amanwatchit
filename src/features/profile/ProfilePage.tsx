import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Award, Dices, Snowflake, Sparkles } from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useToast } from '../../components/Layout';
import { useAuth } from '../../hooks/useAuth';
import { useSiteTheme } from '../../hooks/useSiteTheme';
import { useNyQuest } from '../nyQuest/NyQuestProvider';
import {
  useMascotEnabled,
  type MascotPresenceMode,
} from '../mascot/useMascotEnabled';
import { useUgolyokUnlocked } from '../mascot/ugolyokUnlock';
import type { ProfileMascotEvent, ProfileMascotPayload } from '../den/denMascotLogic';
import { ProfileMascotPerch } from './ProfileMascotPerch';
import { NY_QUEST_BADGE_META, TRANSACTION_REASON_LABELS, USER_ROLE_LABELS } from '../../types';
import { formatUtcDate, formatUtcDateTime } from '../../utils/dateFormat';

const MASCOT_PRESENCE_OPTIONS: ReadonlyArray<{
  value: MascotPresenceMode;
  label: string;
}> = [
  { value: 'both', label: 'Обе' },
  { value: 'snezhok', label: 'Только Снежок' },
  { value: 'ugolyok', label: 'Только Уголёк' },
  { value: 'hidden', label: 'Скрыть' },
];

const PROFILE_PAGE_BG_URL = '/assets/aistudio/images__6__1d249de6.jpg';

export function ProfilePage({ embedded = false }: { embedded?: boolean }) {
  const { user, setupStatus } = useAuth();
  const { notify } = useToast();
  const {
    globalNewYearThemeEnabled,
    personalNewYearThemeEnabled,
    isPersonalUpdating,
    setPersonalNewYearThemeEnabled,
  } = useSiteTheme();
  const {
    hasBadge: hasNyQuestBadge,
    questState: nyQuestState,
    questActiveForUser,
    collectedCount,
    requiredClues,
    canAccessRescuePage,
    ugolyokCrying,
  } = useNyQuest();
  const {
    globalEnabled: globalMascotsEnabled,
    presenceMode,
    setPresenceMode,
  } = useMascotEnabled();
  const { unlocked: ugolyokUnlocked } = useUgolyokUnlocked();
  const [tab, setTab] = useState<'transactions' | 'bets'>('transactions');
  const mascotEventSeqRef = useRef(0);
  const [profileMascotEvent, setProfileMascotEvent] = useState<ProfileMascotEvent | null>(null);

  const emitProfileMascotEvent = useCallback((payload: ProfileMascotPayload) => {
    setProfileMascotEvent({
      ...payload,
      seq: ++mascotEventSeqRef.current,
    });
  }, []);

  const handleTogglePersonalNewYearTheme = async () => {
    const nextValue = !personalNewYearThemeEnabled;
    try {
      await setPersonalNewYearThemeEnabled(nextValue);
      emitProfileMascotEvent({ type: 'theme_toggle', enabled: nextValue });
      notify(
        nextValue
          ? 'Новогоднее оформление включено для вашего аккаунта.'
          : 'Новогоднее оформление отключено только для вашего аккаунта.',
        'success'
      );
    } catch (err) {
      notify(
        err instanceof ApiError
          ? err.detail
          : 'Не удалось сохранить настройку оформления.',
        'error'
      );
    }
  };

  const handleSelectPresenceMode = (mode: MascotPresenceMode) => {
    if (mode === presenceMode) return;
    setPresenceMode(mode);
    emitProfileMascotEvent({ type: 'presence_change', mode });
  };

  const handleSelectTab = (nextTab: 'transactions' | 'bets') => {
    if (nextTab === tab) return;
    setTab(nextTab);
    emitProfileMascotEvent({ type: 'tab_switch', tab: nextTab });
  };

  const txQuery = useQuery({
    queryKey: ['my-transactions'],
    queryFn: api.getMyTransactions,
  });

  const betsQuery = useQuery({
    queryKey: ['my-bets'],
    queryFn: api.getMyBetsWithSummary,
  });

  const transactions = txQuery.data ?? [];
  const bets = betsQuery.data?.bets ?? [];

  const totalSpent = betsQuery.data?.total_staked ?? 0;
  const dailyCoinsAmount = user?.daily_coins_amount ?? setupStatus?.daily_coins_amount ?? 10;

  const content = (
    <>
      {/* Profile summary */}
      <div className="border-b border-white/[0.08] pb-6 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <p className="text-xs text-[#9A968E] mb-1">
            {embedded && (
              <>
                <span className="text-[#D4A853] font-medium">Профиль</span>
                <span aria-hidden="true"> · </span>
              </>
            )}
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
              {user ? formatUtcDate(user.created_at) : '—'}
            </span>
          </p>
          {embedded ? (
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
              {user?.username}
            </h2>
          ) : (
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
              {user?.username}
            </h1>
          )}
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
              {betsQuery.isError ? '—' : totalSpent.toLocaleString('ru-RU')}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#9A968E]">Бонус сегодня</p>
            <p className="mt-1 text-sm font-semibold text-[#22C55E]">
              {user?.daily_bonus_claimed_today
                ? `Начислен (+${dailyCoinsAmount})`
                : 'Ожидает начисления'}
            </p>
          </div>
        </div>
      </div>

      {/* Personal Appearance Controls: New Year Theme & Site-wide Mascot Presence (with Snezhok & Ugolyok perched on top) */}
      <div className="relative pt-10 sm:pt-11 space-y-3">
        <div className="relative">
          <ProfileMascotPerch
            event={profileMascotEvent}
            coinsBalance={user?.coins_balance ?? 0}
            betsCount={bets.length}
            hasNyBadge={hasNyQuestBadge}
            isPremium={Boolean(user?.role === 'premium' && user.premium_active)}
            newYearEnabled={personalNewYearThemeEnabled}
          />
          <section
            aria-label="Новогоднее оформление"
            className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3.5 min-w-0">
              <div
                className={`mt-0.5 w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                  personalNewYearThemeEnabled
                    ? 'border-[#D4A853]/45 bg-[#D4A853]/12 text-[#D4A853]'
                    : 'border-white/15 bg-[#0B0B0E]/45 text-[#9A968E]'
                }`}
              >
                <Snowflake className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[#F5F3EE]">
                  Новогоднее оформление
                </h2>
                <p className="mt-0.5 text-xs text-[#9A968E] leading-relaxed">
                  Праздничная шапочка на логотипе, падающие снежинки и гирлянда в шапке — настройка
                  действует только для вашего аккаунта.
                  {!globalNewYearThemeEnabled && (
                    <span className="block mt-1 text-[#D4A853]/90">
                      Сейчас оформление временно отключено администратором для всего сайта.
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3.5 shrink-0">
              <span
                className={`text-xs font-medium whitespace-nowrap ${
                  personalNewYearThemeEnabled ? 'text-[#D4A853]' : 'text-[#9A968E]'
                }`}
              >
                {isPersonalUpdating
                  ? 'Сохраняем...'
                  : personalNewYearThemeEnabled
                    ? 'Включено'
                    : 'Выключено'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={personalNewYearThemeEnabled}
                aria-label="Переключить новогоднее оформление для себя"
                disabled={isPersonalUpdating}
                onClick={handleTogglePersonalNewYearTheme}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer disabled:opacity-50 ${
                  personalNewYearThemeEnabled
                    ? 'border-[#D4A853] bg-[#D4A853]/85'
                    : 'border-white/15 bg-[#0B0B0E]/60'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full transition-transform duration-200 ${
                    personalNewYearThemeEnabled
                      ? 'translate-x-6 bg-[#0B0B0E]'
                      : 'translate-x-1 bg-[#9A968E]'
                  }`}
                />
              </button>
            </div>
          </section>
        </div>

        <section
          aria-label="Снежок и Уголёк на сайте"
          className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={`mt-0.5 w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                presenceMode !== 'hidden'
                  ? 'border-[#D4A853]/45 bg-[#D4A853]/12 text-[#D4A853]'
                  : 'border-white/15 bg-[#0B0B0E]/45 text-[#9A968E]'
              }`}
            >
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#F5F3EE]">
                Снежок и Уголёк на сайте
              </h2>
              <p className="mt-0.5 text-xs text-[#9A968E] leading-relaxed">
                Выберите, кто из спутниц сопровождает вас в Берлоге, каталоге, новостях и других
                разделах сайта.
                {!globalMascotsEnabled && (
                  <span className="block mt-1 text-[#D4A853]/90">
                    Сейчас маскоты временно отключены администратором для всего сайта.
                  </span>
                )}
              </p>
            </div>
          </div>

          <div
            role="radiogroup"
            aria-label="Режим отображения Снежка и Уголька"
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0B0B0E]/70 border border-white/10 shrink-0"
          >
            {MASCOT_PRESENCE_OPTIONS.map((option) => {
              const isSelected = presenceMode === option.value;
              const isUgolyokLocked =
                option.value === 'ugolyok' && !ugolyokUnlocked && !ugolyokCrying;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={isUgolyokLocked}
                  title={
                    isUgolyokLocked
                      ? 'Откройте Уголька в Элдории, чтобы выбрать её отдельно'
                      : option.label
                  }
                  onClick={() => handleSelectPresenceMode(option.value)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    isSelected
                      ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                      : 'text-[#A8A49C] hover:text-[#F5F3EE]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Commemorative New Year Quest Badge / Active Quest Progress */}
      {hasNyQuestBadge ? (
        <section className="rounded-xl border border-[#D4A853]/35 bg-[#141419]/92 p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <img
              src={NY_QUEST_BADGE_META.imageUrl}
              alt={NY_QUEST_BADGE_META.title}
              className="w-14 h-14 rounded-xl border border-[#D4A853]/50 object-cover shrink-0 shadow-[0_6px_18px_rgba(212,168,83,0.22)]"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#D4A853]">
                <Award className="w-3.5 h-3.5 shrink-0" />
                <span>Новогодний значок</span>
              </div>
              <h3 className="text-sm sm:text-base font-semibold text-[#F5F3EE] mt-0.5">
                {NY_QUEST_BADGE_META.title}
              </h3>
              <p className="text-xs text-[#9A968E] mt-0.5 leading-relaxed">
                {NY_QUEST_BADGE_META.description}
                {nyQuestState?.badge_awarded_at && (
                  <>
                    {' '}
                    · Получен {formatUtcDate(nyQuestState.badge_awarded_at)}
                  </>
                )}
              </p>
            </div>
          </div>
        </section>
      ) : questActiveForUser ? (
        <section className="rounded-xl border border-[#7DD3FC]/30 bg-[#101521]/90 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg border border-[#7DD3FC]/40 bg-[#7DD3FC]/12 flex items-center justify-center text-[#7DD3FC] shrink-0">
              <Snowflake className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#F5F3EE]">
                Новогодний квест: Пропажа Снежка
              </h3>
              <p className="text-xs text-[#A8A49C] mt-0.5">
                Собрано улик: <span className="font-mono tabular-nums text-[#7DD3FC]">{collectedCount} / {requiredClues}</span> · Ищи зацепки на сайте, в открытых окнах и играх Уголька в Элдории.
              </p>
            </div>
          </div>
          {canAccessRescuePage && (
            <Link
              to="/quest/snezhok"
              className="px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2B968] text-[#0B0B0E] text-xs font-semibold transition-colors"
            >
              Спасти Снежка
            </Link>
          )}
        </section>
      ) : null}

      {/* Tabs */}
      <div className="inline-flex items-center p-1 rounded-lg bg-[#141419] border border-white/[0.08]">
        <button
          type="button"
          onClick={() => handleSelectTab('transactions')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            tab === 'transactions'
              ? 'bg-[#D4A853] text-[#0B0B0E]'
              : 'text-[#9A968E] hover:text-[#F5F3EE]'
          }`}
        >
          История е-баллов ({transactions.length})
        </button>
        <button
          type="button"
          onClick={() => handleSelectTab('bets')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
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
          ) : txQuery.isError ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-red-300">
                {txQuery.error instanceof ApiError
                  ? txQuery.error.detail
                  : 'Не удалось загрузить историю операций.'}
              </p>
              <button
                type="button"
                onClick={() => void txQuery.refetch()}
                className="px-3.5 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:border-[#D4A853]/50 text-xs font-medium text-[#F5F3EE] transition-colors cursor-pointer"
              >
                Повторить
              </button>
            </div>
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
                        : (tx.reason === 'retro_playtime' || tx.reason === 'retro_challenge') &&
                            tx.related_game_title
                          ? `Игра: ${tx.related_game_title}`
                          : tx.related_news_post_title
                            ? `Пост: ${tx.related_news_post_title}`
                            : tx.related_news_post_id
                              ? `Пост #${tx.related_news_post_id}`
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
                      {formatUtcDateTime(tx.created_at)}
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
          ) : betsQuery.isError ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-red-300">
                {betsQuery.error instanceof ApiError
                  ? betsQuery.error.detail
                  : 'Не удалось загрузить историю ставок.'}
              </p>
              <button
                type="button"
                onClick={() => void betsQuery.refetch()}
                className="px-3.5 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:border-[#D4A853]/50 text-xs font-medium text-[#F5F3EE] transition-colors cursor-pointer"
              >
                Повторить
              </button>
            </div>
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
                {bets.map((b) => {
                  const mult = b.luck_multiplier ?? null;
                  const luckyToneClass =
                    mult === 0
                      ? 'border-red-500/35 bg-red-950/50 text-red-300'
                      : mult !== null && mult < 1
                        ? 'border-orange-500/35 bg-orange-950/45 text-orange-300'
                        : mult !== null && mult >= 2
                          ? 'border-[#D4A853]/45 bg-[#D4A853]/15 text-[#FCE199]'
                          : 'border-white/15 bg-white/[0.06] text-[#D4D0C8]';

                  return (
                    <tr key={b.id} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-4 font-medium text-[#F5F3EE]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>{b.title_name ?? `Позиция #${b.catalog_item_id}`}</span>
                          {b.is_lucky && mult !== null && (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-mono tabular-nums ${luckyToneClass}`}
                            >
                              <Dices className="w-3 h-3" />
                              Удача ×{mult}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        <div className="flex flex-col items-end">
                          <span
                            className={`font-semibold ${
                              b.amount === 0 ? 'text-red-400' : 'text-[#D4A853]'
                            }`}
                          >
                            {b.amount > 0 ? `+${b.amount.toLocaleString('ru-RU')}` : '0'}
                          </span>
                          {b.is_lucky && b.staked_amount != null && mult !== null && (
                            <span className="text-[11px] text-[#9A968E]">
                              ставка {b.staked_amount.toLocaleString('ru-RU')} × {mult} →{' '}
                              {b.amount.toLocaleString('ru-RU')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#9A968E] whitespace-nowrap">
                        {formatUtcDateTime(b.created_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      )}
    </>
  );

  if (embedded) {
    return (
      <section
        id="profile"
        aria-label="Профиль"
        className="scroll-mt-20 pt-8 border-t border-white/[0.08] space-y-8"
      >
        {content}
      </section>
    );
  }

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

      <div className="relative z-10 space-y-8">{content}</div>
    </>
  );
}
