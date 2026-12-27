import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Newspaper, Save } from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useToast } from '../../components/Layout';
import type { NewsSettingsDTO } from '../../types';
import { formatUtcDateTime } from '../../utils/dateFormat';

interface NewsSettingsDraft {
  max_images_per_post: string;
  coins_per_like: string;
  daily_like_reward_cap: string;
}

function toDraft(cfg: NewsSettingsDTO): NewsSettingsDraft {
  return {
    max_images_per_post: String(cfg.max_images_per_post),
    coins_per_like: String(cfg.coins_per_like),
    daily_like_reward_cap: String(cfg.daily_like_reward_cap),
  };
}

function formatDailyLikesEstimate(cap: number, coinsPerLike: number): string | null {
  if (cap <= 0 || coinsPerLike <= 0) return null;
  const raw = cap / coinsPerLike;
  const isExactInt = Number.isInteger(raw);
  const rounded = isExactInt ? raw : Number(raw.toFixed(1));
  let word = 'лайков';
  if (!Number.isInteger(rounded)) {
    word = 'лайка';
  } else {
    const mod100 = rounded % 100;
    const mod10 = rounded % 10;
    if (mod100 < 11 || mod100 > 14) {
      if (mod10 === 1) word = 'лайк';
      else if (mod10 >= 2 && mod10 <= 4) word = 'лайка';
    }
  }
  return `≈ ${rounded} ${word}/день`;
}

export function AdminNewsSettingsPanel({ compact = false }: { compact?: boolean }) {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: ['admin-news-settings'],
    queryFn: api.getAdminNewsSettings,
  });

  const [draft, setDraft] = useState<NewsSettingsDraft>({
    max_images_per_post: '4',
    coins_per_like: '1',
    daily_like_reward_cap: '30',
  });

  useEffect(() => {
    if (settingsQuery.data) {
      setDraft(toDraft(settingsQuery.data));
    }
  }, [settingsQuery.data]);

  const updateMutation = useMutation({
    mutationFn: api.updateAdminNewsSettings,
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin-news-settings'], updated);
      queryClient.setQueryData(['news-settings'], updated);
      notify('Настройки ленты новостей сохранены.', 'success');
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось сохранить настройки ленты новостей.',
        'error'
      );
    },
  });

  if (settingsQuery.isLoading) {
    return (
      <div
        className={
          compact
            ? 'px-4 py-3 text-xs text-[#9A968E]'
            : 'rounded-xl border border-white/[0.08] bg-[#141419] p-6 text-sm text-[#9A968E]'
        }
      >
        Загрузка настроек ленты новостей...
      </div>
    );
  }

  if (settingsQuery.isError || !settingsQuery.data) {
    return (
      <div
        className={
          compact
            ? 'px-4 py-3 text-xs text-[#FCA5A5]'
            : 'rounded-xl border border-[#EF4444]/30 bg-[#1D1214] p-5 text-sm text-[#FCA5A5]'
        }
      >
        Не удалось загрузить настройки ленты новостей.
      </div>
    );
  }

  const config = settingsQuery.data;
  const parsedMaxImages = Math.min(
    20,
    Math.max(0, Math.floor(Number(draft.max_images_per_post) || 0))
  );
  const parsedCoinsPerLike = Math.min(
    1000,
    Math.max(0, Math.floor(Number(draft.coins_per_like) || 0))
  );
  const parsedDailyLikeRewardCap = Math.min(
    10000,
    Math.max(0, Math.floor(Number(draft.daily_like_reward_cap) || 0))
  );
  const dailyLikesHint = formatDailyLikesEstimate(parsedDailyLikeRewardCap, parsedCoinsPerLike);

  const isDirty =
    parsedMaxImages !== config.max_images_per_post ||
    parsedCoinsPerLike !== config.coins_per_like ||
    parsedDailyLikeRewardCap !== config.daily_like_reward_cap;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate({
      max_images_per_post: parsedMaxImages,
      coins_per_like: parsedCoinsPerLike,
      daily_like_reward_cap: parsedDailyLikeRewardCap,
    });
  };

  if (compact) {
    return (
      <form onSubmit={handleSubmit} className="px-4 py-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-md border border-white/10 bg-[#0B0B0E] flex items-center justify-center text-[#D4A853] shrink-0">
              <Newspaper className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-[#F5F3EE] leading-tight">
                Лента новостей
              </h3>
              <p className="text-[11px] text-[#9A968E] leading-tight truncate">
                Лимит картинок, награда за лайк и суточный кап
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="block space-y-1">
            <span className="block text-[11px] text-[#9A968E]">Картинок в посте (0–20)</span>
            <input
              id="news-settings-max-images-compact"
              type="number"
              min={0}
              max={20}
              required
              value={draft.max_images_per_post}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, max_images_per_post: e.target.value }))
              }
              className="w-full h-8 px-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="block text-[11px] text-[#9A968E]">Е-баллов за 1 лайк</span>
            <input
              id="news-settings-coins-per-like-compact"
              type="number"
              min={0}
              max={1000}
              required
              value={draft.coins_per_like}
              onChange={(e) => setDraft((prev) => ({ ...prev, coins_per_like: e.target.value }))}
              className="w-full h-8 px-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="block text-[11px] text-[#9A968E]">
              Дневной лимит Е за лайки (0–10000)
            </span>
            <input
              id="news-settings-daily-like-reward-cap-compact"
              type="number"
              min={0}
              max={10000}
              required
              value={draft.daily_like_reward_cap}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, daily_like_reward_cap: e.target.value }))
              }
              className="w-full h-8 px-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-xs tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
            />
          </label>
        </div>

        <p className="text-[10px] text-[#9A968E]">
          0 — без лимита; считается за UTC-сутки на одного автора поста
          {dailyLikesHint ? ` · ${dailyLikesHint}` : ''}
        </p>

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
      <div className="flex items-start gap-3 border-b border-white/[0.06] pb-4">
        <div className="mt-0.5 w-9 h-9 rounded-lg border border-white/10 bg-[#0B0B0E] flex items-center justify-center text-[#D4A853] shrink-0">
          <Newspaper className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
            Настройки ленты новостей
          </h2>
          <p className="mt-0.5 text-xs text-[#9A968E]">
            Лимит прикрепляемых изображений в одном посте, награда автору в е-баллах за каждый
            уникальный лайк от других участников и суточный лимит начислений.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label
            htmlFor="news-settings-max-images"
            className="block text-xs font-medium text-[#9A968E] mb-1.5"
          >
            Максимум картинок в посте (0–20)
          </label>
          <input
            id="news-settings-max-images"
            type="number"
            min={0}
            max={20}
            required
            value={draft.max_images_per_post}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, max_images_per_post: e.target.value }))
            }
            className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="news-settings-coins-per-like"
            className="block text-xs font-medium text-[#9A968E] mb-1.5"
          >
            Е-баллов автору за 1 лайк (0–1000)
          </label>
          <input
            id="news-settings-coins-per-like"
            type="number"
            min={0}
            max={1000}
            required
            value={draft.coins_per_like}
            onChange={(e) => setDraft((prev) => ({ ...prev, coins_per_like: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="news-settings-daily-like-reward-cap"
            className="block text-xs font-medium text-[#9A968E] mb-1.5"
          >
            Дневной лимит Е-баллов за лайки (на автора / сутки)
          </label>
          <input
            id="news-settings-daily-like-reward-cap"
            type="number"
            min={0}
            max={10000}
            required
            value={draft.daily_like_reward_cap}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, daily_like_reward_cap: e.target.value }))
            }
            className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
          />
          <p className="mt-1.5 text-[11px] text-[#9A968E]">
            0 — без лимита; считается за UTC-сутки на одного автора поста
            {dailyLikesHint ? ` (${dailyLikesHint})` : ''}
          </p>
        </div>
      </div>

      <div className="pt-3 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 text-xs text-[#9A968E]">
          <p className="text-[#D4D0C8]">
            Текущее правило:{' '}
            <span className="font-mono tabular-nums text-[#F5F3EE]">
              {parsedMaxImages === 0
                ? 'без картинок'
                : `до ${parsedMaxImages} картинок в посте`}
            </span>
            {' · '}
            <span className="font-mono tabular-nums text-[#D4A853]">
              {parsedCoinsPerLike > 0
                ? `+${parsedCoinsPerLike} Е автору за лайк`
                : 'лайки без начисления е-баллов'}
            </span>
            {parsedCoinsPerLike > 0 && (
              <>
                {' · '}
                <span className="font-mono tabular-nums text-[#F5F3EE]">
                  {parsedDailyLikeRewardCap === 0
                    ? 'без дневного лимита'
                    : `лимит ${parsedDailyLikeRewardCap} Е/сутки`}
                </span>
              </>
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
              className="px-3.5 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] transition-colors whitespace-nowrap cursor-pointer"
            >
              Сбросить
            </button>
          )}
          <button
            type="submit"
            disabled={updateMutation.isPending || !isDirty}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            <span>{updateMutation.isPending ? 'Сохраняем...' : 'Сохранить'}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
