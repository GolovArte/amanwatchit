import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Coins, Trophy } from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/Layout';
import type { MiniGameRunResultDTO, MiniGameRunTelemetry } from '../../types';
import { getMiniGamePlugin } from './registry';

const EARN_PAGE_BG_URL = '/assets/aistudio/HYOLqJPbYAA85Cl_da0b63d0.jpg';

// Games whose local run timer starts AFTER `await onStartSession()` resolves,
// so any 429 retry wait inside handleStartSession is NOT part of their client duration_ms.
const GAMES_STARTING_TIMER_AFTER_SESSION = new Set([
  'flappy_dino',
  'doom',
  'sector13_match3',
]);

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
  const [rewardRulesOpen, setRewardRulesOpen] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktopViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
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

  const activeGameId = selectedGame?.config.game_id ?? '';
  const selectedGameIdRef = useRef<string>(activeGameId);
  selectedGameIdRef.current = activeGameId;

  const totalEarnedToday = useMemo(
    () => games.reduce((sum, g) => sum + g.user_progress.earned_today, 0),
    [games]
  );

  const activeSessionRef = useRef<{
    gameId: string;
    token: string;
    latestScore: number;
    latestEventsCount: number;
    lastSentAtMs: number;
    lastSentScore: number;
    intervalMs: number;
    inFlight: boolean;
    pendingFlush: boolean;
    timerId: number | null;
    coalesceTimerId: number | null;
  } | null>(null);
  const sessionRetryOffsetMsRef = useRef<Map<string, number>>(new Map());
  const sessionGenRef = useRef<number>(0);
  const lastSessionStartAtRef = useRef<number>(0);
  const pendingProgressRef = useRef<{
    gameId: string;
    score: number;
    eventsCount: number;
  } | null>(null);

  const stopActiveCheckpointLoop = useCallback(() => {
    const current = activeSessionRef.current;
    if (current?.timerId !== null && current?.timerId !== undefined) {
      window.clearInterval(current.timerId);
    }
    if (current?.coalesceTimerId !== null && current?.coalesceTimerId !== undefined) {
      window.clearTimeout(current.coalesceTimerId);
    }
    activeSessionRef.current = null;
    pendingProgressRef.current = null;
  }, []);

  const handleCancelSession = useCallback(() => {
    sessionGenRef.current += 1;
    stopActiveCheckpointLoop();
  }, [stopActiveCheckpointLoop]);

  useEffect(() => {
    return () => {
      sessionGenRef.current += 1;
      stopActiveCheckpointLoop();
    };
  }, [stopActiveCheckpointLoop]);

  useEffect(() => {
    // Switching games stops any previous game's checkpoint heartbeat and invalidates in-flight starts
    sessionGenRef.current += 1;
    stopActiveCheckpointLoop();
  }, [selectedGameId, stopActiveCheckpointLoop]);

  const dispatchCheckpoint = useCallback(() => {
    const active = activeSessionRef.current;
    if (!active) return;

    if (active.inFlight) {
      active.pendingFlush = true;
      return;
    }

    if (active.coalesceTimerId !== null) {
      window.clearTimeout(active.coalesceTimerId);
      active.coalesceTimerId = null;
    }

    const sessionToken = active.token;
    const gameId = active.gameId;
    const scoreToSend = active.latestScore;
    const eventsToSend = active.latestEventsCount;

    active.inFlight = true;
    active.pendingFlush = false;
    active.lastSentAtMs = Date.now();
    active.lastSentScore = scoreToSend;

    void api
      .sendMiniGameCheckpoint(gameId, sessionToken, {
        score: scoreToSend,
        events_count: eventsToSend,
      })
      .catch((err) => {
        if (
          err instanceof ApiError &&
          (err.status === 400 || err.status === 409 || err.status === 429)
        ) {
          if (activeSessionRef.current?.token === sessionToken) {
            stopActiveCheckpointLoop();
          }
        }
      })
      .finally(() => {
        const current = activeSessionRef.current;
        if (!current || current.token !== sessionToken) return;
        current.inFlight = false;
        if (current.pendingFlush && current.latestScore !== current.lastSentScore) {
          current.pendingFlush = false;
          const waitMs = Math.max(0, 950 - (Date.now() - current.lastSentAtMs));
          if (waitMs <= 0) {
            dispatchCheckpoint();
          } else if (current.coalesceTimerId === null) {
            current.coalesceTimerId = window.setTimeout(() => {
              const latest = activeSessionRef.current;
              if (!latest || latest.token !== sessionToken) return;
              latest.coalesceTimerId = null;
              dispatchCheckpoint();
            }, waitMs);
          }
        }
      });
  }, [stopActiveCheckpointLoop]);

  // Send an immediate checkpoint when returning from a backgrounded tab
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) return;
      const active = activeSessionRef.current;
      if (!active || active.inFlight) return;
      if (Date.now() - active.lastSentAtMs >= 1000) {
        dispatchCheckpoint();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [dispatchCheckpoint]);

  const handleReportProgress = useCallback(
    (score: number, eventsCount?: number) => {
      const safeScore = Number.isFinite(score) && score > 0 ? Math.floor(score) : 0;
      const active = activeSessionRef.current;
      if (!active) {
        const gameId = selectedGameIdRef.current;
        if (gameId && safeScore > 0) {
          const prev = pendingProgressRef.current;
          const safeEvents =
            eventsCount !== undefined && Number.isFinite(eventsCount) && eventsCount > 0
              ? Math.floor(eventsCount)
              : prev?.gameId === gameId
                ? prev.eventsCount
                : 0;
          pendingProgressRef.current = {
            gameId,
            score: safeScore,
            eventsCount:
              prev?.gameId === gameId ? Math.max(prev.eventsCount, safeEvents) : safeEvents,
          };
        }
        return;
      }

      const safeEvents =
        eventsCount !== undefined && Number.isFinite(eventsCount) && eventsCount > 0
          ? Math.floor(eventsCount)
          : active.latestEventsCount;

      active.latestScore = safeScore;
      active.latestEventsCount = Math.max(active.latestEventsCount, safeEvents);

      if (
        active.latestScore !== active.lastSentScore &&
        Date.now() - active.lastSentAtMs >= Math.max(2500, active.intervalMs - 500)
      ) {
        dispatchCheckpoint();
      }
    },
    [dispatchCheckpoint]
  );

  const handleStartSession = useCallback(async () => {
    const gameId = selectedGameIdRef.current;
    if (!gameId) {
      throw new Error('Мини-игра не выбрана.');
    }
    const gen = ++sessionGenRef.current;
    stopActiveCheckpointLoop();

    const requestStart = async () => {
      const session = await api.startMiniGameSession(gameId);
      lastSessionStartAtRef.current = Date.now();
      return session;
    };

    const initialRequestAt = Date.now();
    let retryOffsetMs = 0;

    try {
      let session;
      try {
        session = await requestStart();
      } catch (err) {
        // Legitimate quick restarts within the 2-second server gap: wait briefly and retry once
        const isShortGapRateLimit =
          err instanceof ApiError &&
          err.status === 429 &&
          !err.detail.includes('ограничен');
        if (!isShortGapRateLimit) {
          throw err;
        }
        const elapsedSinceLast = Date.now() - lastSessionStartAtRef.current;
        const waitMs = Math.max(350, Math.min(2200, 2150 - Math.max(0, elapsedSinceLast)));
        await new Promise<void>((resolve) => window.setTimeout(resolve, waitMs));
        if (sessionGenRef.current !== gen) {
          throw err;
        }
        retryOffsetMs = Math.max(0, Date.now() - initialRequestAt);
        session = await requestStart();
      }

      if (retryOffsetMs > 0 && !GAMES_STARTING_TIMER_AFTER_SESSION.has(gameId)) {
        sessionRetryOffsetMsRef.current.set(session.session_token, retryOffsetMs);
        if (sessionRetryOffsetMsRef.current.size > 20) {
          const oldestKey = sessionRetryOffsetMsRef.current.keys().next().value;
          if (oldestKey) sessionRetryOffsetMsRef.current.delete(oldestKey);
        }
      }

      if (sessionGenRef.current !== gen) {
        return session.session_token;
      }

      const intervalMs = Math.max(
        4000,
        Math.min(8000, Number(session.checkpoint_interval_ms) || 4500)
      );
      const pending =
        pendingProgressRef.current?.gameId === gameId ? pendingProgressRef.current : null;
      pendingProgressRef.current = null;

      const timerId = window.setInterval(() => {
        const cur = activeSessionRef.current;
        if (!cur || cur.inFlight) return;
        if (Date.now() - cur.lastSentAtMs < cur.intervalMs - 500) return;
        dispatchCheckpoint();
      }, intervalMs);

      activeSessionRef.current = {
        gameId,
        token: session.session_token,
        latestScore: pending?.score ?? 0,
        latestEventsCount: pending?.eventsCount ?? 0,
        lastSentAtMs: Date.now(),
        lastSentScore: 0,
        intervalMs,
        inFlight: false,
        pendingFlush: false,
        timerId,
        coalesceTimerId: null,
      };
      return session.session_token;
    } catch (err) {
      if (sessionGenRef.current === gen) {
        const message =
          err instanceof ApiError ? err.detail : 'Не удалось начать игровую сессию.';
        notify(message, 'error');
      }
      throw err;
    }
  }, [notify, stopActiveCheckpointLoop, dispatchCheckpoint]);

  const handleSubmitRun = useCallback(
    async (payload: {
      session_token: string;
      score: number;
      duration_ms: number;
      telemetry?: MiniGameRunTelemetry;
    }): Promise<MiniGameRunResultDTO> => {
      const gameId = selectedGameIdRef.current;
      if (!gameId) {
        throw new Error('Мини-игра не выбрана.');
      }
      stopActiveCheckpointLoop();
      const retryOffsetMs = GAMES_STARTING_TIMER_AFTER_SESSION.has(gameId)
        ? 0
        : (sessionRetryOffsetMsRef.current.get(payload.session_token) ?? 0);
      sessionRetryOffsetMsRef.current.delete(payload.session_token);

      let adjustedPayload = payload;
      if (retryOffsetMs > 0) {
        const adjustedDurationMs = Math.max(0, payload.duration_ms - retryOffsetMs);
        let adjustedTelemetry = payload.telemetry;
        if (payload.telemetry?.kind === 'stack' && payload.telemetry.drop_timestamps_ms.length > 0) {
          const shift = Math.min(retryOffsetMs, payload.telemetry.drop_timestamps_ms[0]);
          adjustedTelemetry = {
            ...payload.telemetry,
            drop_timestamps_ms: payload.telemetry.drop_timestamps_ms.map((t) =>
              Math.max(0, Math.round(t - shift))
            ),
          };
        } else if (
          payload.telemetry?.kind === 'zuma' &&
          payload.telemetry.milestone_timestamps_ms.length > 0
        ) {
          const shift = Math.min(retryOffsetMs, payload.telemetry.milestone_timestamps_ms[0]);
          adjustedTelemetry = {
            ...payload.telemetry,
            milestone_timestamps_ms: payload.telemetry.milestone_timestamps_ms.map((t) =>
              Math.max(0, Math.round(t - shift))
            ),
          };
        }
        adjustedPayload = {
          ...payload,
          duration_ms: adjustedDurationMs,
          telemetry: adjustedTelemetry,
        };
      }

      try {
        const result = await api.submitMiniGameRun(gameId, adjustedPayload);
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
        if (!(err instanceof ApiError && err.softReject)) {
          const message =
            err instanceof ApiError ? err.detail : 'Не удалось сохранить результат забега.';
          notify(message, 'error');
        }
        throw err;
      }
    },
    [updateBalanceLocal, queryClient, notify, stopActiveCheckpointLoop]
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

      <div className="relative z-10 space-y-8">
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
          {/* Modular Game Selector — compact cards with title and coins only */}
          <section
            aria-label="Выбор мини-игры"
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5"
          >
            {games.map((item) => {
              const isSelected = selectedGame?.config.game_id === item.config.game_id;
              const isDesktopLocked = Boolean(item.config.desktop_only && !isDesktopViewport);
              const coinsLabel =
                item.config.daily_coins_limit > 0
                  ? `${item.user_progress.earned_today}/${item.config.daily_coins_limit} Е`
                  : `${item.user_progress.earned_today} Е`;

              return (
                <button
                  key={item.config.game_id}
                  type="button"
                  disabled={isDesktopLocked}
                  title={isDesktopLocked ? 'Доступно только на ПК' : undefined}
                  onClick={() => {
                    if (!isDesktopLocked) {
                      setSelectedGameId(item.config.game_id);
                    }
                  }}
                  className={`text-left rounded-xl border px-3.5 py-2.5 backdrop-blur-md transition-colors flex items-center justify-between gap-2.5 ${
                    isDesktopLocked
                      ? 'border-white/10 bg-[#141419]/25 opacity-55 cursor-not-allowed'
                      : isSelected
                        ? 'border-[#D4A853]/75 bg-[#1A1814]/55 cursor-pointer'
                        : 'border-white/15 bg-[#141419]/30 hover:border-white/25 hover:bg-[#141419]/45 cursor-pointer'
                  }`}
                >
                  <span className="font-display text-sm sm:text-base font-semibold text-[#F5F3EE] truncate min-w-0">
                    {item.config.title}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-[#D4A853] whitespace-nowrap shrink-0">
                    <Coins className="w-3 h-3 shrink-0" />
                    <span>{coinsLabel}</span>
                  </span>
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
                  onCancelSession={handleCancelSession}
                  onReportProgress={handleReportProgress}
                  onSubmitRun={handleSubmitRun}
                />
              ) : (
                <div className="rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md p-10 text-center text-sm text-[#9A968E]">
                  Игровой модуль «{selectedGame.config.title}» ещё не подключён в интерфейсе.
                </div>
              )}

              {/* Reward rules (collapsible tab) & Club leaderboard */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Reward rules & user stats */}
                <div className="lg:col-span-7 rounded-xl border border-white/15 bg-[#141419]/30 backdrop-blur-md overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={rewardRulesOpen}
                    onClick={() => setRewardRulesOpen((open) => !open)}
                    className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
                  >
                    <h2 className="font-display text-lg sm:text-xl font-semibold text-[#F5F3EE]">
                      Условия награды
                    </h2>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="hidden sm:inline font-mono text-xs tabular-nums text-[#D4A853]">
                        +{selectedGame.config.coins_per_step} Е /{' '}
                        {selectedGame.config.score_per_coin.toLocaleString('ru-RU')} очк.
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#9A968E] transition-transform duration-200 ${
                          rewardRulesOpen ? 'rotate-180 text-[#D4A853]' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {rewardRulesOpen && (
                    <div className="px-5 sm:px-6 pb-5 sm:pb-6 pt-1 border-t border-white/[0.06] space-y-5">
                      <p className="text-xs text-[#9A968E] leading-relaxed pt-3">
                        {selectedGame.config.description}
                      </p>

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
                  )}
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
      </div>
    </>
  );
}
