import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Save } from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useToast } from '../../components/Layout';
import type { WatchedReviewRewardSettingsDTO } from '../../types';
import { formatUtcDateTime } from '../../utils/dateFormat';

interface RewardDraft {
  enabled: boolean;
  min_review_length: string;
  coins_per_review: string;
  milestone_every: string;
  milestone_bonus_coins: string;
}

function toDraft(cfg: WatchedReviewRewardSettingsDTO): RewardDraft {
  return {
    enabled: cfg.enabled,
    min_review_length: String(cfg.min_review_length),
    coins_per_review: String(cfg.coins_per_review),
    milestone_every: String(cfg.milestone_every),
    milestone_bonus_coins: String(cfg.milestone_bonus_coins),
  };
}

export function AdminWatchedRewardsPanel({ compact = false }: { compact?: boolean }) {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const rewardsQuery = useQuery({
    queryKey: ['admin-watched-rewards'],
    queryFn: api.getAdminWatchedRewards,
  });

  const [draft, setDraft] = useState<RewardDraft>({
    enabled: true,
    min_review_length: '30',
    coins_per_review: '1',
    milestone_every: '10',
    milestone_bonus_coins: '5',
  });

  useEffect(() => {
    if (rewardsQuery.data) {
      setDraft(toDraft(rewardsQuery.data));
    }
  }, [rewardsQuery.data]);

  const updateMutation = useMutation({
    mutationFn: api.updateAdminWatchedRewards,
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin-watched-rewards'], updated);
      queryClient.invalidateQueries({ queryKey: ['watched-reward-status'] });
      notify('Настройки наград за отзывы сохранены.', 'success');
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось сохранить настройки наград за отзывы.',
        'error'
      );
    },
  });

  if (rewardsQuery.isLoading) {
    return (
      <div
        className={
          compact
            ? 'px-4 py-3 text-xs text-[#9A968E]'
            : 'rounded-xl border border-white/[0.08] bg-[#141419] p-6 text-sm text-[#9A968E]'
        }
      >
        Загрузка настроек наград за отзывы...
      </div>
    );
  }

  if (rewardsQuery.isError || !rewardsQuery.data) {
    return (
      <div
        className={
          compact
            ? 'px-4 py-3 text-xs text-[#FCA5A5]'
            : 'rounded-xl border border-[#EF4444]/30 bg-[#1D1214] p-5 text-sm text-[#FCA5A5]'
        }
      >
        Не удалось загрузить настройки наград за отзывы.
      </div>
    );
  }

  const config = rewardsQuery.data;
  const parsedMinLen = Math.min(500, Math.max(0, Math.floor(Number(draft.min_review_length) || 0)));
  const parsedCoinsPerReview = Math.min(
    1000,
    Math.max(0, Math.floor(Number(draft.coins_per_review) || 0))
  );
  const parsedMilestoneEvery = Math.min(
    1000,
    Math.max(0, Math.floor(Number(draft.milestone_every) || 0))
  );
  const parsedMilestoneBonus = Math.min(
    10000,
    Math.max(0, Math.floor(Number(draft.milestone_bonus_coins) || 0))
  );

  const isDirty =
    draft.enabled !== config.enabled ||
    parsedMinLen !== config.min_review_length ||
    parsedCoinsPerReview !== config.coins_per_review ||
    parsedMilestoneEvery !== config.milestone_every ||
    parsedMilestoneBonus !== config.milestone_bonus_coins;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate({
      enabled: draft.enabled,
      min_review_length: parsedMinLen,
      coins_per_review: parsedCoinsPerReview,
      milestone_every: parsedMilestoneEvery,
      milestone_bonus_coins: parsedMilestoneBonus,
    });
  };

  if (compact) {
    return (
      <form onSubmit={handleSubmit} className="px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-md border border-white/10 bg-[#0B0B0E] flex items-center justify-center text-[#D4A853] shrink-0">
              <Award className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-[#F5F3EE] leading-tight">
                Награды в «Просмотре»
              </h3>
              <p className="text-[11px] text-[#9A968E] leading-tight truncate">
                Е-баллы за тайтл, отзыв и серию
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              role="switch"
              aria-checked={draft.enabled}
              aria-label="Переключить награды за отзывы в Просмотре"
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
              disabled={updateMutation.isPending || !isDirty}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:bg-white/[0.06] disabled:text-[#6E6A63] disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
            >
              <Save className="w-3 h-3 shrink-0" />
              <span>{updateMutation.isPending ? '...' : 'Сохранить'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <label className="block space-y-1">
            <span className="block text-[11px] text-[#9A968E] truncate">За тайтл (Е)</span>
            <input
              id="watched-reward-coins-per-review"
              type="number"
              min={0}
              max={1000}
              required
              value={draft.coins_per_review}
              onChange={(e) => setDraft((prev) => ({ ...prev, coins_per_review: e.target.value }))}
              className="w-full h-8 px-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="block text-[11px] text-[#9A968E] truncate">Отзыв &gt; симв.</span>
            <input
              id="watched-reward-min-length"
              type="number"
              min={0}
              max={500}
              required
              value={draft.min_review_length}
              onChange={(e) => setDraft((prev) => ({ ...prev, min_review_length: e.target.value }))}
              className="w-full h-8 px-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="block text-[11px] text-[#9A968E] truncate">Серия (0=выкл)</span>
            <input
              id="watched-reward-milestone-every"
              type="number"
              min={0}
              max={1000}
              required
              value={draft.milestone_every}
              onChange={(e) => setDraft((prev) => ({ ...prev, milestone_every: e.target.value }))}
              className="w-full h-8 px-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="block text-[11px] text-[#9A968E] truncate">Бонус (Е)</span>
            <input
              id="watched-reward-milestone-bonus"
              type="number"
              min={0}
              max={10000}
              required
              value={draft.milestone_bonus_coins}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, milestone_bonus_coins: e.target.value }))
              }
              className="w-full h-8 px-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
            />
          </label>
        </div>

        {config.updated_by_username && config.updated_at && (
          <p className="text-[10px] text-[#6E6A63]">
            Изм.: {config.updated_by_username} ·{' '}
            {formatUtcDateTime(config.updated_at)}
          </p>
        )}
      </form>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-white/[0.08] bg-[#141419] p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.06] pb-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="mt-0.5 w-9 h-9 rounded-lg border border-white/10 bg-[#0B0B0E] flex items-center justify-center text-[#D4A853] shrink-0">
            <Award className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
              Награды за отзывы в «Просмотре»
            </h2>
            <p className="mt-0.5 text-xs text-[#9A968E]">
              Добавление тайтла в любую вкладку «Просмотра» приносит базовые е-баллы один раз за
              тайтл. Требование длины отзыва и бонус за серию действуют только во вкладке
              «Просмотрено» / «Пройдено».
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
          <span
            className={`text-xs font-medium ${
              draft.enabled ? 'text-[#22C55E]' : 'text-[#9A968E]'
            }`}
          >
            {draft.enabled ? 'Награды включены' : 'Награды на паузе'}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={draft.enabled}
            aria-label="Переключить награды за отзывы в Просмотре"
            onClick={() => setDraft((prev) => ({ ...prev, enabled: !prev.enabled }))}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer ${
              draft.enabled
                ? 'border-[#D4A853] bg-[#D4A853]/85'
                : 'border-white/15 bg-[#0B0B0E]'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-[#F5F3EE] shadow transition-transform duration-200 ${
                draft.enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label
            htmlFor="watched-reward-coins-per-review"
            className="block text-xs font-medium text-[#9A968E] mb-1.5"
          >
            Е-баллов за 1 тайтл
          </label>
          <input
            id="watched-reward-coins-per-review"
            type="number"
            min={0}
            max={1000}
            required
            value={draft.coins_per_review}
            onChange={(e) => setDraft((prev) => ({ ...prev, coins_per_review: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE]"
          />
        </div>

        <div>
          <label
            htmlFor="watched-reward-min-length"
            className="block text-xs font-medium text-[#9A968E] mb-1.5"
          >
            Отзыв в «Просмотрено» &gt; (симв.)
          </label>
          <input
            id="watched-reward-min-length"
            type="number"
            min={0}
            max={500}
            required
            value={draft.min_review_length}
            onChange={(e) => setDraft((prev) => ({ ...prev, min_review_length: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE]"
          />
        </div>

        <div>
          <label
            htmlFor="watched-reward-milestone-every"
            className="block text-xs font-medium text-[#9A968E] mb-1.5"
          >
            Серия в «Просмотрено» (0 = выкл)
          </label>
          <input
            id="watched-reward-milestone-every"
            type="number"
            min={0}
            max={1000}
            required
            value={draft.milestone_every}
            onChange={(e) => setDraft((prev) => ({ ...prev, milestone_every: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE]"
          />
        </div>

        <div>
          <label
            htmlFor="watched-reward-milestone-bonus"
            className="block text-xs font-medium text-[#9A968E] mb-1.5"
          >
            Бонус за серию (Е)
          </label>
          <input
            id="watched-reward-milestone-bonus"
            type="number"
            min={0}
            max={10000}
            required
            value={draft.milestone_bonus_coins}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, milestone_bonus_coins: e.target.value }))
            }
            className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE]"
          />
        </div>
      </div>

      <div className="pt-3 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 text-xs text-[#9A968E]">
          <p className="text-[#D4D0C8]">
            Текущее правило:{' '}
            <span className="font-mono text-[#D4A853]">
              +{parsedCoinsPerReview} Е за тайтл в любой вкладке (в «Просмотрено» с отзывом &gt;{' '}
              {parsedMinLen} симв.)
            </span>
            {parsedMilestoneEvery > 0 && parsedMilestoneBonus > 0 ? (
              <>
                {' · '}
                <span className="font-mono text-[#22C55E]">
                  +{parsedMilestoneBonus} Е бонус за каждые {parsedMilestoneEvery} в «Просмотрено»
                </span>
              </>
            ) : (
              ' · бонус за серию отключён'
            )}
          </p>
          {config.updated_by_username && config.updated_at && (
            <p>
              Последнее изменение: {config.updated_by_username} ·{' '}
              {formatUtcDateTime(config.updated_at)}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isDirty && (
            <button
              type="button"
              onClick={() => setDraft(toDraft(config))}
              className="px-3.5 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] transition-colors cursor-pointer"
            >
              Сбросить
            </button>
          )}
          <button
            type="submit"
            disabled={updateMutation.isPending || !isDirty}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{updateMutation.isPending ? 'Сохраняем...' : 'Сохранить награду'}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
