import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gamepad2, Save } from 'lucide-react';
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

  const adminMinigamesQuery = useQuery({
    queryKey: ['admin-minigames'],
    queryFn: api.listAdminMiniGames,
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

  const games = adminMinigamesQuery.data ?? [];

  return (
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
  );
}
