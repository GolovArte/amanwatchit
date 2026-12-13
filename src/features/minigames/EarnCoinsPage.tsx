import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { Coins, Gamepad2, Monitor, Trophy } from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/Layout';
import { EarnWaterIntro } from '../../components/EarnWaterIntro';
import type { MiniGameRunResultDTO } from '../../types';
import { getMiniGamePlugin } from './registry';

const EARN_PAGE_BG_URL = '/assets/aistudio/HYOLqJPbYAA85Cl_da0b63d0.jpg';

function formatCoinsWord(n: number): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs >= 11 && abs <= 19) return 'е-баллов';
  if (last === 1) return 'е-балл';
  if (last >= 2 && last <= 4) return 'е-балла';
  return 'е-баллов';
}

export function EarnCoinsPage() {
  const { user, updateBalanceLocal } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const minigamesQuery = useQuery({
    queryKey: ['minigames'],
    queryFn: api.listMiniGames,
  });

  const cosmeticsQuery = useQuery({
    queryKey: ['minigame-cosmetics'],
    queryFn: api.getUserMiniGameCosmetics,
  });

  const games = useMemo(() => minigamesQuery.data ?? [], [minigamesQuery.data]);
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [selectedGameId, setSelectedGameId] = useState<string>('');
  const [introDone, setIntroDone] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const [uiRevealed, setUiRevealed] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktopViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const handleIntroRevealUi = useCallback(() => {
    setUiRevealed(true);
  }, []);

  const handleIntroComplete = useCallback(() => {
    setUiRevealed(true);
    setIntroDone(true);
  }, []);

  useEffect(() => {
    if (games.length === 0) return;
    if (!selectedGameId || !games.some((g) => g.config.game_id === selectedGameId)) {
      const firstAvailable =
        games.find(
          (g) => g.config.enabled && (isDesktopViewport || !g.config.desktop_only)
        ) ?? games[0];
      setSelectedGameId(firstAvailable.config.game_id);
    }
  }, [games, isDesktopViewport, selectedGameId]);

  const selectedGame = useMemo(
    () => games.find((g) => g.config.game_id === selectedGameId) ?? games[0] ?? null,
    [games, selectedGameId]
  );

  const totalEarnedToday = useMemo(
    () => games.reduce((sum, g) => sum + g.user_progress.earned_today, 0),
    [games]
  );

  const handleStartSession = useCallback(async () => {
    if (!selectedGame) {
      throw new Error('Мини-игра не выбрана.');
    }
    try {
      const session = await api.startMiniGameSession(selectedGame.config.game_id);
      return session.session_token;
    } catch (err) {
      const message =
        err instanceof ApiError ? err.detail : 'Не удалось начать игровую сессию.';
      notify(message, 'error');
      throw err;
    }
  }, [selectedGame, notify]);

  const handleSubmitRun = useCallback(
    async (payload: {
      session_token: string;
      score: number;
      duration_ms: number;
    }): Promise<MiniGameRunResultDTO> => {
      if (!selectedGame) {
        throw new Error('Мини-игра не выбрана.');
      }
      try {
        const result = await api.submitMiniGameRun(selectedGame.config.game_id, payload);
        updateBalanceLocal(result.coins_balance);
        queryClient.invalidateQueries({ queryKey: ['minigames'] });
        queryClient.invalidateQueries({ queryKey: ['my-transactions'] });

        if (result.coins_awarded > 0) {
          notify(
            `Начислено +${result.coins_awarded} ${formatCoinsWord(result.coins_awarded)} за ${result.score.toLocaleString('ru-RU')} очков.`,
            'success'
          );
        }
        return result;
      } catch (err) {
        const message =
          err instanceof ApiError ? err.detail : 'Не удалось сохранить результат забега.';
        notify(message, 'error');
        throw err;
      }
    },
    [selectedGame, updateBalanceLocal, queryClient, notify]
  );

  const activePlugin = selectedGame ? getMiniGamePlugin(selectedGame.config.game_id) : undefined;
  const ActiveGameComponent = activePlugin?.component;

  return (
    <>
      {/* Full-viewport atmospheric backdrop for the Earn Coins («Заработать») page */}
      <div
        aria-hidden="true"
        className="page-backdrop-fixed z-0 pointer-events-none select-none overflow-hidden bg-[#0B0B0E]"
      >
        <div className="absolute inset-0 bg-white opacity-50">
          <img
            src={EARN_PAGE_BG_URL}
            alt=""
            className="w-full h-full object-contain object-center"
          />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0E]/70 via-[#0B0B0E]/48 to-[#0B0B0E]/85" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_22%,rgba(11,11,14,0.68)_100%)]" />
      </div>

      {/* Foreground-to-background liquid water-wave entrance on page entry */}
      {!introDone && (
        <EarnWaterIntro
          imageUrl={EARN_PAGE_BG_URL}
          onRevealUi={handleIntroRevealUi}
          onComplete={handleIntroComplete}
        />
      )}

      <motion.div
        initial={false}
        animate={
          uiRevealed
            ? { opacity: 1, y: 0, scale: 1 }
            : { opacity: 0, y: 18, scale: 0.985 }
        }
        transition={{
          duration: 0.85,
          ease: [0.16, 1, 0.3, 1],
        }}
        className={`relative z-10 space-y-8 will-change-transform ${
          uiRevealed ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
            Заработать е-баллы
          </h1>
          <p className="mt-2 text-sm text-[#9A968E] max-w-2xl">
            Играйте в мини-игры клуба и получайте е-баллы для ставок на аукционах.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#D4A853] shrink-0" />
            <span className="text-[#9A968E]">Баланс:</span>
            <span className="font-mono font-semibold tabular-nums text-[#D4A853]">
              {(user?.coins_balance ?? 0).toLocaleString('ru-RU')} Е
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[#9A968E]">Сегодня в играх:</span>
            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE]">
              +{totalEarnedToday.toLocaleString('ru-RU')} Е
            </span>
          </div>
        </div>
      </div>

      {minigamesQuery.isLoading ? (
        <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-10 text-center text-sm text-[#9A968E]">
          Загружаем мини-игры...
        </div>
      ) : minigamesQuery.isError ? (
        <div className="rounded-xl border border-[#EF4444]/30 bg-[#1D1214]/45 backdrop-blur-md p-6 text-sm text-[#FCA5A5]">
          Не удалось загрузить список мини-игр. Попробуйте обновить страницу.
        </div>
      ) : games.length === 0 ? (
        <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-10 text-center text-sm text-[#9A968E]">
          Мини-игры пока не добавлены.
        </div>
      ) : (
        <>
          {/* Modular Game Selector — scales cleanly as more mini-games are registered */}
          <section aria-label="Выбор мини-игры" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {games.map((item) => {
              const isSelected = selectedGame?.config.game_id === item.config.game_id;
              const isDesktopLocked = Boolean(item.config.desktop_only && !isDesktopViewport);
              const limitLabel =
                item.config.daily_coins_limit > 0
                  ? `${item.user_progress.earned_today}/${item.config.daily_coins_limit} Е сегодня`
                  : `${item.user_progress.earned_today} Е сегодня`;

              return (
                <button
                  key={item.config.game_id}
                  type="button"
                  disabled={isDesktopLocked}
                  onClick={() => {
                    if (!isDesktopLocked) {
                      setSelectedGameId(item.config.game_id);
                    }
                  }}
                  className={`text-left rounded-xl border p-4 backdrop-blur-md transition-colors ${
                    isDesktopLocked
                      ? 'border-white/10 bg-[#141419]/25 opacity-60 cursor-not-allowed'
                      : isSelected
                        ? 'border-[#D4A853]/70 bg-[#1A1814]/45 cursor-pointer'
                        : 'border-white/15 bg-[#141419]/30 hover:border-white/25 hover:bg-[#141419]/45 cursor-pointer'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {item.config.desktop_only ? (
                          <Monitor
                            className={`w-4 h-4 shrink-0 ${
                              isSelected && !isDesktopLocked ? 'text-[#D4A853]' : 'text-[#9A968E]'
                            }`}
                          />
                        ) : (
                          <Gamepad2
                            className={`w-4 h-4 shrink-0 ${
                              isSelected ? 'text-[#D4A853]' : 'text-[#9A968E]'
                            }`}
                          />
                        )}
                        <span className="font-display text-lg font-semibold text-[#F5F3EE] truncate">
                          {item.config.title}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#9A968E] truncate">
                        {item.config.subtitle}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
                        isDesktopLocked
                          ? 'text-[#D4A853]'
                          : item.config.enabled
                            ? 'text-[#22C55E]'
                            : 'text-[#EF4444]'
                      }`}
                    >
                      {isDesktopLocked
                        ? 'Только ПК'
                        : item.config.enabled
                          ? 'Доступна'
                          : 'На паузе'}
                    </span>
                  </div>

                  <div className="mt-3 pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2 text-xs text-[#9A968E]">
                    <span className="font-mono tabular-nums text-[#D4D0C8]">
                      Рекорд: {item.user_progress.best_score.toLocaleString('ru-RU')}
                    </span>
                    <span className="font-mono tabular-nums text-[#D4A853]">{limitLabel}</span>
                  </div>
                </button>
              );
            })}
          </section>

          {/* Active Game Stage */}
          {selectedGame && (
            <section className="space-y-6">
              {ActiveGameComponent ? (
                <ActiveGameComponent
                  key={selectedGame.config.game_id}
                  config={selectedGame.config}
                  progress={selectedGame.user_progress}
                  cosmetics={cosmeticsQuery.data}
                  onStartSession={handleStartSession}
                  onSubmitRun={handleSubmitRun}
                />
              ) : (
                <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-10 text-center text-sm text-[#9A968E]">
                  Игровой модуль «{selectedGame.config.title}» ещё не подключён в интерфейсе.
                </div>
              )}

              {/* Reward rules & Club leaderboard */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Reward rules & user stats */}
                <div className="lg:col-span-7 rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-5 sm:p-6 space-y-5">
                  <div>
                    <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
                      Условия награды
                    </h2>
                    <p className="mt-1 text-xs text-[#9A968E] leading-relaxed">
                      {selectedGame.config.description}
                    </p>
                  </div>

                  <dl className="divide-y divide-white/[0.06] text-sm">
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-[#9A968E]">Курс награды</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#D4A853] text-right">
                        +{selectedGame.config.coins_per_step} Е за каждые{' '}
                        {selectedGame.config.score_per_coin.toLocaleString('ru-RU')} очков
                      </dd>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-[#9A968E]">Минимум очков для награды</dt>
                      <dd className="font-mono tabular-nums text-[#F5F3EE] text-right">
                        {selectedGame.config.min_score_for_reward.toLocaleString('ru-RU')}
                      </dd>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-[#9A968E]">Максимум за один забег</dt>
                      <dd className="font-mono tabular-nums text-[#F5F3EE] text-right">
                        {selectedGame.config.max_coins_per_run > 0
                          ? `${selectedGame.config.max_coins_per_run.toLocaleString('ru-RU')} Е`
                          : 'Без лимита'}
                      </dd>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-[#9A968E]">Дневной лимит (сегодня)</dt>
                      <dd className="font-mono tabular-nums text-[#F5F3EE] text-right">
                        {selectedGame.config.daily_coins_limit > 0
                          ? `${selectedGame.user_progress.earned_today.toLocaleString('ru-RU')} / ${selectedGame.config.daily_coins_limit.toLocaleString('ru-RU')} Е`
                          : `${selectedGame.user_progress.earned_today.toLocaleString('ru-RU')} Е (без лимита)`}
                      </dd>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-[#9A968E]">Ваша статистика в игре</dt>
                      <dd className="font-mono tabular-nums text-[#D4D0C8] text-right">
                        {selectedGame.user_progress.total_runs.toLocaleString('ru-RU')} забегов ·{' '}
                        {selectedGame.user_progress.total_coins_earned.toLocaleString('ru-RU')} Е
                      </dd>
                    </div>
                  </dl>

                  <p className="text-xs text-[#9A968E] pt-1">
                    Управление: {selectedGame.config.controls_hint}
                  </p>
                </div>

                {/* Club Leaderboard */}
                <div className="lg:col-span-5 rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-5 sm:p-6 flex flex-col">
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div className="flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-[#D4A853] shrink-0" />
                      <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
                        Рекорды клуба
                      </h2>
                    </div>
                    <span className="text-xs text-[#9A968E]">Топ-5</span>
                  </div>

                  {selectedGame.leaderboard.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center py-8 text-center text-xs text-[#9A968E]">
                      Пока никто не установил рекорд. Сыграйте первый забег!
                    </div>
                  ) : (
                    <ol className="divide-y divide-white/[0.06] text-sm">
                      {selectedGame.leaderboard.map((entry, idx) => {
                        const isMe = user?.id === entry.user_id;
                        return (
                          <li
                            key={entry.user_id}
                            className={`py-2.5 flex items-center justify-between gap-3 ${
                              isMe ? 'text-[#D4A853]' : 'text-[#F5F3EE]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className={`font-mono tabular-nums text-xs w-5 shrink-0 ${
                                  idx === 0 ? 'text-[#D4A853] font-semibold' : 'text-[#9A968E]'
                                }`}
                              >
                                #{idx + 1}
                              </span>
                              <span className="font-medium truncate">
                                {entry.username}
                                {isMe ? ' (вы)' : ''}
                              </span>
                            </div>
                            <span className="font-mono font-semibold tabular-nums shrink-0">
                              {entry.best_score.toLocaleString('ru-RU')}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>
              </div>
            </section>
          )}
        </>
      )}
      </motion.div>
    </>
  );
}
