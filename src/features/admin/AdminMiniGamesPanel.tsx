import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gamepad2, RefreshCw, Save, ShieldAlert, Trash2, Trophy, UserX } from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useToast } from '../../components/Layout';
import type { MiniGameConfigDTO } from '../../types';

interface MiniGameDraft {
  enabled: boolean;
  coins_per_step: string;
  score_per_coin: string;
  min_score_for_reward: string;
  max_coins_per_run: string;
  daily_coins_limit: string;
}

function toDraft(cfg: MiniGameConfigDTO): MiniGameDraft {
  return {
    enabled: cfg.enabled,
    coins_per_step: String(cfg.coins_per_step),
    score_per_coin: String(cfg.score_per_coin),
    min_score_for_reward: String(cfg.min_score_for_reward),
    max_coins_per_run: String(cfg.max_coins_per_run),
    daily_coins_limit: String(cfg.daily_coins_limit),
  };
}

function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 мс';
  if (ms < 1000) return `${Math.round(ms)} мс`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)} с`;
  const m = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return `${m}м ${rem}с`;
}

function MiniGameRewardCard({
  config,
  isSaving,
  onSave,
}: {
  config: MiniGameConfigDTO;
  isSaving: boolean;
  onSave: (
    gameId: string,
    updates: {
      enabled: boolean;
      coins_per_step: number;
      score_per_coin: number;
      min_score_for_reward: number;
      max_coins_per_run: number;
      daily_coins_limit: number;
    }
  ) => void;
}) {
  const [draft, setDraft] = useState<MiniGameDraft>(() => toDraft(config));

  useEffect(() => {
    setDraft(toDraft(config));
  }, [config]);

  const parsedCoinsPerStep = Math.max(0, Math.floor(Number(draft.coins_per_step) || 0));
  const parsedScorePerCoin = Math.max(1, Math.floor(Number(draft.score_per_coin) || 1));
  const parsedMinScore = Math.max(0, Math.floor(Number(draft.min_score_for_reward) || 0));
  const parsedMaxPerRun = Math.max(0, Math.floor(Number(draft.max_coins_per_run) || 0));
  const parsedDailyLimit = Math.max(0, Math.floor(Number(draft.daily_coins_limit) || 0));

  const isDirty =
    draft.enabled !== config.enabled ||
    parsedCoinsPerStep !== config.coins_per_step ||
    parsedScorePerCoin !== config.score_per_coin ||
    parsedMinScore !== config.min_score_for_reward ||
    parsedMaxPerRun !== config.max_coins_per_run ||
    parsedDailyLimit !== config.daily_coins_limit;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(config.game_id, {
      enabled: draft.enabled,
      coins_per_step: parsedCoinsPerStep,
      score_per_coin: parsedScorePerCoin,
      min_score_for_reward: parsedMinScore,
      max_coins_per_run: parsedMaxPerRun,
      daily_coins_limit: parsedDailyLimit,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="px-4 py-3 space-y-2.5">
      {/* Compact header + enabled toggle + save */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md border border-white/10 bg-[#0B0B0E] flex items-center justify-center text-[#D4A853] shrink-0">
            <Gamepad2 className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h3 className="text-xs font-semibold text-[#F5F3EE] leading-tight">
                {config.title}
              </h3>
              <span className="font-mono text-[10px] text-[#6E6A63]">{config.game_id}</span>
            </div>
            <p className="text-[11px] text-[#9A968E] leading-tight truncate">{config.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`text-[11px] font-medium whitespace-nowrap ${
              draft.enabled ? 'text-[#22C55E]' : 'text-[#9A968E]'
            }`}
          >
            {draft.enabled ? 'Вкл' : 'Пауза'}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={draft.enabled}
            aria-label={`Переключить доступность игры ${config.title}`}
            onClick={() => setDraft((prev) => ({ ...prev, enabled: !prev.enabled }))}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer ${
              draft.enabled
                ? 'border-[#D4A853] bg-[#D4A853]/85'
                : 'border-white/15 bg-[#0B0B0E]'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-[#F5F3EE] shadow transition-transform duration-200 ${
                draft.enabled ? 'translate-x-4' : 'translate-x-0.5'
              }`}
            />
          </button>
          {isDirty && (
            <button
              type="button"
              onClick={() => setDraft(toDraft(config))}
              className="h-7 px-2.5 rounded-lg border border-white/12 text-[11px] font-medium text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
            >
              Сброс
            </button>
          )}
          <button
            type="submit"
            disabled={isSaving || !isDirty}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:bg-white/[0.06] disabled:text-[#6E6A63] disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
          >
            <Save className="w-3 h-3 shrink-0" />
            <span>{isSaving ? '...' : 'Сохранить'}</span>
          </button>
        </div>
      </div>

      {/* Compact reward parameters grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        <label className="block space-y-1">
          <span className="block text-[11px] text-[#9A968E] truncate">Е-баллов за шаг</span>
          <input
            id={`mg-${config.game_id}-coins-step`}
            type="number"
            min={0}
            max={1000}
            required
            value={draft.coins_per_step}
            onChange={(e) => setDraft((prev) => ({ ...prev, coins_per_step: e.target.value }))}
            className="w-full h-8 px-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
          />
        </label>

        <label className="block space-y-1">
          <span className="block text-[11px] text-[#9A968E] truncate">Очков за шаг</span>
          <input
            id={`mg-${config.game_id}-score-step`}
            type="number"
            min={1}
            max={100000}
            required
            value={draft.score_per_coin}
            onChange={(e) => setDraft((prev) => ({ ...prev, score_per_coin: e.target.value }))}
            className="w-full h-8 px-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
          />
        </label>

        <label className="block space-y-1">
          <span className="block text-[11px] text-[#9A968E] truncate">Минимум очков</span>
          <input
            id={`mg-${config.game_id}-min-score`}
            type="number"
            min={0}
            max={100000}
            required
            value={draft.min_score_for_reward}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, min_score_for_reward: e.target.value }))
            }
            className="w-full h-8 px-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
          />
        </label>

        <label className="block space-y-1">
          <span className="block text-[11px] text-[#9A968E] truncate">Макс. за игру (0=∞)</span>
          <input
            id={`mg-${config.game_id}-max-run`}
            type="number"
            min={0}
            max={10000}
            required
            value={draft.max_coins_per_run}
            onChange={(e) => setDraft((prev) => ({ ...prev, max_coins_per_run: e.target.value }))}
            className="w-full h-8 px-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
          />
        </label>

        <label className="block space-y-1">
          <span className="block text-[11px] text-[#9A968E] truncate">Лимит в день (0=∞)</span>
          <input
            id={`mg-${config.game_id}-daily`}
            type="number"
            min={0}
            max={100000}
            required
            value={draft.daily_coins_limit}
            onChange={(e) => setDraft((prev) => ({ ...prev, daily_coins_limit: e.target.value }))}
            className="w-full h-8 px-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
          />
        </label>
      </div>

      {/* Subtle inline formula & audit note */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10px] text-[#6E6A63]">
        <p className="text-[#9A968E]">
          <span className="font-mono text-[#D4A853]">
            +{parsedCoinsPerStep} Е / {parsedScorePerCoin.toLocaleString('ru-RU')} очк.
          </span>
          {' · '}от <span className="font-mono">{parsedMinScore.toLocaleString('ru-RU')}</span>
          {' · '}забег:{' '}
          <span className="font-mono">{parsedMaxPerRun > 0 ? `${parsedMaxPerRun} Е` : '∞'}</span>
          {' · '}день:{' '}
          <span className="font-mono">{parsedDailyLimit > 0 ? `${parsedDailyLimit} Е` : '∞'}</span>
        </p>
        {config.updated_by_username && config.updated_at && (
          <p>
            Изм.: {config.updated_by_username} ·{' '}
            {new Date(`${config.updated_at}Z`).toLocaleString('ru-RU')}
          </p>
        )}
      </div>
    </form>
  );
}

export function AdminMiniGamesPanel() {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [moderationGameId, setModerationGameId] = useState<string>('stack');
  const [eventsGameFilter, setEventsGameFilter] = useState<string>('');
  const [pendingDeleteUserId, setPendingDeleteUserId] = useState<number | null>(null);
  const [pendingDeleteRunId, setPendingDeleteRunId] = useState<number | null>(null);

  const adminMinigamesQuery = useQuery({
    queryKey: ['admin-minigames'],
    queryFn: api.listAdminMiniGames,
  });

  const games = adminMinigamesQuery.data ?? [];

  useEffect(() => {
    if (games.length > 0 && !games.some((g) => g.game_id === moderationGameId)) {
      setModerationGameId(games[0].game_id);
    }
  }, [games, moderationGameId]);

  const runsQuery = useQuery({
    queryKey: ['admin-minigame-runs', moderationGameId],
    queryFn: () => api.listAdminMiniGameRuns(moderationGameId, 50),
    enabled: Boolean(moderationGameId),
  });

  const securityEventsQuery = useQuery({
    queryKey: ['admin-minigame-security-events', eventsGameFilter],
    queryFn: () =>
      api.listAdminMiniGameSecurityEvents({
        gameId: eventsGameFilter || undefined,
        limit: 100,
      }),
  });

  const updateMutation = useMutation({
    mutationFn: ({
      gameId,
      updates,
    }: {
      gameId: string;
      updates: {
        enabled: boolean;
        coins_per_step: number;
        score_per_coin: number;
        min_score_for_reward: number;
        max_coins_per_run: number;
        daily_coins_limit: number;
      };
    }) => api.updateAdminMiniGame(gameId, updates),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['admin-minigames'] });
      queryClient.invalidateQueries({ queryKey: ['minigames'] });
      notify(`Настройки награды для «${updated.title}» сохранены.`, 'success');
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось сохранить настройки мини-игры.',
        'error'
      );
    },
  });

  const deleteRunMutation = useMutation({
    mutationFn: ({ gameId, runId }: { gameId: string; runId: number }) =>
      api.deleteAdminMiniGameRun(gameId, runId),
    onSuccess: (_res, variables) => {
      setPendingDeleteRunId(null);
      queryClient.invalidateQueries({ queryKey: ['admin-minigame-runs', variables.gameId] });
      queryClient.invalidateQueries({ queryKey: ['minigames'] });
      notify('Забег удалён, таблица рекордов пересчитана.', 'success');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось удалить забег.', 'error');
    },
  });

  const deleteUserRunsMutation = useMutation({
    mutationFn: ({ gameId, userId }: { gameId: string; userId: number }) =>
      api.deleteAdminMiniGameUserRuns(gameId, userId),
    onSuccess: (res, variables) => {
      setPendingDeleteUserId(null);
      queryClient.invalidateQueries({ queryKey: ['admin-minigame-runs', variables.gameId] });
      queryClient.invalidateQueries({ queryKey: ['minigames'] });
      notify(`Удалено забегов игрока: ${res.deleted_count}. Рекорды пересчитаны.`, 'success');
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось удалить забеги пользователя.',
        'error'
      );
    },
  });

  if (adminMinigamesQuery.isLoading) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#141419] p-8 text-center text-sm text-[#9A968E]">
        Загружаем настройки мини-игр...
      </div>
    );
  }

  if (adminMinigamesQuery.isError) {
    return (
      <div className="rounded-xl border border-[#EF4444]/30 bg-[#1D1214] p-6 text-sm text-[#FCA5A5]">
        Не удалось загрузить настройки мини-игр.
      </div>
    );
  }

  const securityEvents = securityEventsQuery.data ?? [];
  const runsData = runsQuery.data;

  return (
    <div className="space-y-6">
      {/* 1. Reward settings */}
      <section
        aria-label="Награды за мини-игры"
        className="rounded-xl border border-white/[0.08] bg-[#141419] overflow-hidden divide-y divide-white/[0.06]"
      >
        <div className="px-4 py-2.5 bg-[#0F0F14] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gamepad2 className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#F5F3EE]">
              Награды за мини-игры
            </h2>
          </div>
          <span className="text-[11px] text-[#9A968E]">
            Вступают в силу мгновенно для новых забегов
          </span>
        </div>

        {games.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-[#9A968E]">
            Зарегистрированных мини-игр пока нет.
          </div>
        ) : (
          games.map((cfg) => (
            <MiniGameRewardCard
              key={cfg.game_id}
              config={cfg}
              isSaving={
                updateMutation.isPending && updateMutation.variables?.gameId === cfg.game_id
              }
              onSave={(gameId, updates) => updateMutation.mutate({ gameId, updates })}
            />
          ))
        )}
      </section>

      {/* 2. Leaderboard & Run Moderation */}
      <section
        aria-label="Модерация рекордов и забегов"
        className="rounded-xl border border-white/[0.08] bg-[#141419] overflow-hidden"
      >
        <div className="px-4 py-2.5 bg-[#0F0F14] border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Trophy className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#F5F3EE]">
              Модерация рекордов и забегов
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Выберите мини-игру для модерации"
              value={moderationGameId}
              onChange={(e) => {
                setModerationGameId(e.target.value);
                setPendingDeleteRunId(null);
                setPendingDeleteUserId(null);
              }}
              className="h-7 px-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-xs text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
            >
              {games.map((g) => (
                <option key={g.game_id} value={g.game_id}>
                  {g.title} ({g.game_id})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => runsQuery.refetch()}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-white/12 text-[11px] text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${runsQuery.isFetching ? 'animate-spin' : ''}`} />
              <span>Обновить</span>
            </button>
          </div>
        </div>

        <div className="p-4 space-y-4">
          {runsQuery.isLoading ? (
            <p className="text-xs text-[#9A968E] text-center py-4">Загружаем забеги...</p>
          ) : !runsData ? (
            <p className="text-xs text-[#FCA5A5] text-center py-4">Не удалось загрузить забеги.</p>
          ) : (
            <>
              {/* Current Top-10 Leaderboard with per-user wipe */}
              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#9A968E]">
                  Текущие лидеры ({runsData.leaderboard.length})
                </h3>
                {runsData.leaderboard.length === 0 ? (
                  <p className="text-xs text-[#6E6A63]">В этой игре пока нет рекордов.</p>
                ) : (
                  <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.06] bg-[#0F0F14]">
                    {runsData.leaderboard.map((entry, idx) => (
                      <div
                        key={entry.user_id}
                        className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-[#D4A853] w-5">#{idx + 1}</span>
                          <span className="font-medium text-[#F5F3EE] truncate">
                            {entry.username}
                          </span>
                          <span className="font-mono text-[10px] text-[#6E6A63]">
                            id:{entry.user_id}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-semibold tabular-nums text-[#F5F3EE]">
                            {entry.best_score.toLocaleString('ru-RU')}
                          </span>
                          {pendingDeleteUserId === entry.user_id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deleteUserRunsMutation.isPending}
                                onClick={() =>
                                  deleteUserRunsMutation.mutate({
                                    gameId: moderationGameId,
                                    userId: entry.user_id,
                                  })
                                }
                                className="h-6 px-2 rounded bg-[#EF4444] text-white text-[11px] font-medium hover:bg-[#DC2626] cursor-pointer"
                              >
                                Подтвердить
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDeleteUserId(null)}
                                className="h-6 px-2 rounded border border-white/12 text-[11px] text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                              >
                                Отмена
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPendingDeleteUserId(entry.user_id)}
                              className="inline-flex items-center gap-1 h-6 px-2 rounded border border-[#EF4444]/30 text-[11px] text-[#FCA5A5] hover:bg-[#EF4444]/15 transition-colors cursor-pointer"
                            >
                              <UserX className="w-3 h-3" />
                              <span>Сбросить игрока</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Top / Individual Runs list */}
              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#9A968E]">
                  Топ-50 забегов в игре
                </h3>
                {runsData.runs.length === 0 ? (
                  <p className="text-xs text-[#6E6A63]">Забегов пока нет.</p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-white/[0.06] bg-[#0F0F14]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/[0.06] text-[10px] uppercase text-[#9A968E]">
                        <tr>
                          <th className="px-3 py-2">ID</th>
                          <th className="px-3 py-2">Игрок</th>
                          <th className="px-3 py-2 text-right">Счёт</th>
                          <th className="px-3 py-2 text-right">Время</th>
                          <th className="px-3 py-2 text-right">Награда</th>
                          <th className="px-3 py-2">Дата</th>
                          <th className="px-3 py-2 text-right">Действие</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {runsData.runs.map((run) => (
                          <tr key={run.id} className="hover:bg-white/[0.02]">
                            <td className="px-3 py-1.5 font-mono text-[#6E6A63]">#{run.id}</td>
                            <td className="px-3 py-1.5 text-[#F5F3EE] font-medium">
                              {run.username}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono font-semibold text-[#D4A853] tabular-nums">
                              {run.score.toLocaleString('ru-RU')}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono text-[#9A968E] tabular-nums">
                              {formatDurationMs(run.duration_ms)}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono text-[#9A968E] tabular-nums">
                              +{run.coins_awarded} Е
                            </td>
                            <td className="px-3 py-1.5 text-[#9A968E] whitespace-nowrap">
                              {new Date(`${run.created_at}Z`).toLocaleString('ru-RU')}
                            </td>
                            <td className="px-3 py-1.5 text-right whitespace-nowrap">
                              {pendingDeleteRunId === run.id ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={deleteRunMutation.isPending}
                                    onClick={() =>
                                      deleteRunMutation.mutate({
                                        gameId: moderationGameId,
                                        runId: run.id,
                                      })
                                    }
                                    className="h-6 px-2 rounded bg-[#EF4444] text-white text-[11px] font-medium hover:bg-[#DC2626] cursor-pointer"
                                  >
                                    Удалить
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPendingDeleteRunId(null)}
                                    className="h-6 px-2 rounded border border-white/12 text-[11px] text-[#9A968E] cursor-pointer"
                                  >
                                    Нет
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteRunId(run.id)}
                                  className="inline-flex items-center gap-1 h-6 px-2 rounded border border-white/10 text-[11px] text-[#9A968E] hover:border-[#EF4444]/40 hover:text-[#FCA5A5] transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Удалить</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      {/* 3. Anti-Cheat Security Events Log */}
      <section
        aria-label="Журнал античита мини-игр"
        className="rounded-xl border border-white/[0.08] bg-[#141419] overflow-hidden"
      >
        <div className="px-4 py-2.5 bg-[#0F0F14] border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#F5F3EE]">
              Журнал античита ({securityEvents.length})
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Фильтр журнала античита по игре"
              value={eventsGameFilter}
              onChange={(e) => setEventsGameFilter(e.target.value)}
              className="h-7 px-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-xs text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
            >
              <option value="">Все игры</option>
              {games.map((g) => (
                <option key={g.game_id} value={g.game_id}>
                  {g.title} ({g.game_id})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => securityEventsQuery.refetch()}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-white/12 text-[11px] text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-3 h-3 ${securityEventsQuery.isFetching ? 'animate-spin' : ''}`}
              />
              <span>Обновить</span>
            </button>
          </div>
        </div>

        <div className="p-4">
          {securityEventsQuery.isLoading ? (
            <p className="text-xs text-[#9A968E] text-center py-4">Загружаем журнал событий...</p>
          ) : securityEvents.length === 0 ? (
            <p className="text-xs text-[#6E6A63] text-center py-4">
              Отклонённых античитом попыток пока нет.
            </p>
          ) : (
            <div className="overflow-x-auto max-h-96 overflow-y-auto rounded-lg border border-white/[0.06] bg-[#0F0F14]">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#0F0F14] border-b border-white/[0.06] text-[10px] uppercase text-[#9A968E]">
                  <tr>
                    <th className="px-3 py-2">Время</th>
                    <th className="px-3 py-2">Игрок</th>
                    <th className="px-3 py-2">Игра</th>
                    <th className="px-3 py-2 text-right">Счёт</th>
                    <th className="px-3 py-2 text-right">Длит.</th>
                    <th className="px-3 py-2">Причина</th>
                    <th className="px-3 py-2">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {securityEvents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-white/[0.02]">
                      <td className="px-3 py-1.5 text-[#9A968E] whitespace-nowrap">
                        {new Date(`${ev.created_at}Z`).toLocaleString('ru-RU')}
                      </td>
                      <td className="px-3 py-1.5 text-[#F5F3EE] font-medium whitespace-nowrap">
                        {ev.username}{' '}
                        <span className="font-mono text-[10px] text-[#6E6A63]">#{ev.user_id}</span>
                      </td>
                      <td className="px-3 py-1.5 font-mono text-[#D4A853]">{ev.game_id}</td>
                      <td className="px-3 py-1.5 text-right font-mono tabular-nums text-[#F5F3EE]">
                        {ev.score.toLocaleString('ru-RU')}
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono tabular-nums text-[#9A968E]">
                        {formatDurationMs(ev.elapsed_ms)}
                      </td>
                      <td className="px-3 py-1.5 font-mono text-[11px] text-[#FCA5A5]">
                        {ev.reason}
                      </td>
                      <td className="px-3 py-1.5 font-mono text-[11px] text-[#6E6A63] whitespace-nowrap">
                        {ev.ip || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
