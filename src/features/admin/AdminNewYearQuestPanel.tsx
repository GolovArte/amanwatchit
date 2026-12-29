import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
  Save,
  Snowflake,
  Sparkles,
  Users,
} from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../../components/Layout';
import {
  MASCOT_PRESETS,
  NY_QUEST_MAX_DAILY_CLUE_LIMIT,
  NY_QUEST_MAX_REQUIRED_CLUES,
  NY_QUEST_MIN_DAILY_CLUE_LIMIT,
  NY_QUEST_MIN_REQUIRED_CLUES,
  type MascotPresetId,
} from '../../types';

export function AdminNewYearQuestPanel() {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const overviewQuery = useQuery({
    queryKey: ['admin-ny-quest'],
    queryFn: api.getAdminNyQuestOverview,
  });

  const config = overviewQuery.data?.config;

  const [requiredCluesDraft, setRequiredCluesDraft] = useState<string>('7');
  const [dailyClueLimitDraft, setDailyClueLimitDraft] = useState<string>('0');
  const [rewardCoinsDraft, setRewardCoinsDraft] = useState<string>('50');
  const [confirmNewCycle, setConfirmNewCycle] = useState<boolean>(false);

  useEffect(() => {
    if (!config) return;
    setRequiredCluesDraft(String(config.required_clues));
    setDailyClueLimitDraft(String(config.daily_clue_limit));
    setRewardCoinsDraft(String(config.reward_coins));
  }, [config]);

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-ny-quest'] });
    void queryClient.invalidateQueries({ queryKey: ['ny-quest-state'] });
  };

  const updateConfigMutation = useMutation({
    mutationFn: (payload: {
      active_preset?: MascotPresetId;
      required_clues?: number;
      daily_clue_limit?: number;
      reward_coins?: number;
    }) => api.updateAdminNyQuestConfig(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin-ny-quest'], updated);
      invalidateAll();
      notify('Настройки новогоднего квеста и пресетов сохранены', 'success');
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : 'Не удалось сохранить настройки квеста', 'error');
    },
  });

  const resetUserMutation = useMutation({
    mutationFn: (userId: number) => api.resetAdminNyQuestUser(userId),
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin-ny-quest'], updated);
      invalidateAll();
      notify('Прогресс участника по квесту сброшен', 'success');
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : 'Не удалось сбросить прогресс', 'error');
    },
  });

  const newCycleMutation = useMutation({
    mutationFn: () => api.startAdminNewNyQuestCycle(),
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin-ny-quest'], updated);
      setConfirmNewCycle(false);
      invalidateAll();
      notify(`Запущен новый цикл квеста (#${updated.config.cycle_version})`, 'success');
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : 'Не удалось запустить новый цикл', 'error');
    },
  });

  const handleSaveNumbers = (e: React.FormEvent) => {
    e.preventDefault();
    const required_clues = Number(requiredCluesDraft);
    const daily_clue_limit = Number(dailyClueLimitDraft);
    const reward_coins = Number(rewardCoinsDraft);
    if (
      !Number.isInteger(required_clues) ||
      required_clues < NY_QUEST_MIN_REQUIRED_CLUES ||
      required_clues > NY_QUEST_MAX_REQUIRED_CLUES
    ) {
      notify(
        `Количество улик должно быть от ${NY_QUEST_MIN_REQUIRED_CLUES} до ${NY_QUEST_MAX_REQUIRED_CLUES}.`,
        'error'
      );
      return;
    }
    if (
      !Number.isInteger(daily_clue_limit) ||
      daily_clue_limit < NY_QUEST_MIN_DAILY_CLUE_LIMIT ||
      daily_clue_limit > NY_QUEST_MAX_DAILY_CLUE_LIMIT
    ) {
      notify(
        `Лимит улик в день должен быть от ${NY_QUEST_MIN_DAILY_CLUE_LIMIT} до ${NY_QUEST_MAX_DAILY_CLUE_LIMIT} (0 — без лимита).`,
        'error'
      );
      return;
    }
    if (!Number.isInteger(reward_coins) || reward_coins < 0 || reward_coins > 5000) {
      notify('Награда в е-баллах должна быть от 0 до 5000.', 'error');
      return;
    }
    updateConfigMutation.mutate({ required_clues, daily_clue_limit, reward_coins });
  };

  if (overviewQuery.isLoading) {
    return (
      <div className="px-4 py-4 text-xs text-[#9A968E]">
        Загрузка настроек новогоднего квеста...
      </div>
    );
  }

  const data = overviewQuery.data;
  if (!data) return null;

  const activePreset = data.config.active_preset;
  const homePresetMeta = MASCOT_PRESETS[data.config.home_preset] ?? MASCOT_PRESETS.classic_duo_v1;

  return (
    <div className="px-4 py-4 space-y-4 border-t border-white/[0.06] bg-[#10121A]/75">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-7 h-7 rounded-md border border-[#7DD3FC]/40 bg-[#7DD3FC]/12 flex items-center justify-center text-[#7DD3FC] shrink-0 mt-0.5">
            <Snowflake className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-[#F5F3EE]">
              Новогодний квест «Пропажа Снежка» и пресеты расстановки
            </h3>
            <p className="text-[11px] text-[#9A968E] mt-0.5 leading-relaxed">
              Цикл #{data.config.cycle_version} · Базовый сохранённый пресет возврата:{' '}
              <span className="text-[#D4A853] font-medium">{homePresetMeta.name}</span> (
              <span className="font-mono">{homePresetMeta.id}</span>)
            </p>
          </div>
        </div>

        <div className="text-[11px] text-[#A8A49C] tabular-nums">
          Участвуют: <strong className="text-[#F5F3EE]">{data.stats.participants_count}</strong> ·
          Спасли: <strong className="text-[#34D399]">{data.stats.completed_count}</strong> ·
          Значки: <strong className="text-[#D4A853]">{data.stats.badges_awarded_count}</strong>
        </div>
      </div>

      {/* Preset Switcher */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {data.presets.map((preset) => {
          const isActive = activePreset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={updateConfigMutation.isPending}
              onClick={() => {
                if (!isActive) {
                  updateConfigMutation.mutate({ active_preset: preset.id });
                }
              }}
              className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer disabled:opacity-60 ${
                isActive
                  ? preset.id === 'ny_missing_snezhok'
                    ? 'border-[#7DD3FC]/70 bg-[#0E1929]/90 shadow-[0_0_20px_rgba(125,211,252,0.12)]'
                    : 'border-[#D4A853]/70 bg-[#1F1A11]/90 shadow-[0_0_20px_rgba(212,168,83,0.12)]'
                  : 'border-white/10 bg-[#141419] hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#F5F3EE] flex items-center gap-1.5">
                  {preset.id === 'ny_missing_snezhok' ? (
                    <Snowflake className="w-3.5 h-3.5 text-[#7DD3FC]" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-[#D4A853]" />
                  )}
                  <span>{preset.name}</span>
                </span>
                <span
                  className={`text-[10px] font-semibold uppercase tracking-wider ${
                    isActive ? 'text-[#34D399]' : 'text-[#7D7970]'
                  }`}
                >
                  {isActive ? 'Активен' : 'Выбрать'}
                </span>
              </div>
              <p className="text-[11px] text-[#A8A49C] mt-1.5 leading-relaxed">
                {preset.description}
              </p>
              <ul className="mt-2 space-y-0.5 text-[10px] text-[#848078]">
                {preset.placementsSummary.map((line) => (
                  <li key={line}>· {line}</li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>

      {/* Numeric Config Form & New Cycle Action */}
      <form
        onSubmit={handleSaveNumbers}
        className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#141419] p-3.5"
      >
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1">
            <span className="block text-[11px] text-[#A8A49C]">
              Улик для открытия финала ({NY_QUEST_MIN_REQUIRED_CLUES}–{NY_QUEST_MAX_REQUIRED_CLUES})
            </span>
            <input
              type="number"
              min={NY_QUEST_MIN_REQUIRED_CLUES}
              max={NY_QUEST_MAX_REQUIRED_CLUES}
              value={requiredCluesDraft}
              onChange={(e) => setRequiredCluesDraft(e.target.value)}
              className="w-28 px-2.5 py-1.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-xs font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
            />
          </label>

          <label className="space-y-1">
            <span className="block text-[11px] text-[#A8A49C]">
              Улик в день (0 — без лимита)
            </span>
            <input
              type="number"
              min={NY_QUEST_MIN_DAILY_CLUE_LIMIT}
              max={NY_QUEST_MAX_DAILY_CLUE_LIMIT}
              value={dailyClueLimitDraft}
              onChange={(e) => setDailyClueLimitDraft(e.target.value)}
              className="w-28 px-2.5 py-1.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-xs font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
            />
          </label>

          <label className="space-y-1">
            <span className="block text-[11px] text-[#A8A49C]">Награда (е-баллы)</span>
            <input
              type="number"
              min={0}
              max={5000}
              value={rewardCoinsDraft}
              onChange={(e) => setRewardCoinsDraft(e.target.value)}
              className="w-28 px-2.5 py-1.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-xs font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
            />
          </label>

          <button
            type="submit"
            disabled={updateConfigMutation.isPending}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E2B968] disabled:opacity-50 text-[#0B0B0E] text-xs font-semibold transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Сохранить</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {confirmNewCycle ? (
            <>
              <button
                type="button"
                disabled={newCycleMutation.isPending}
                onClick={() => newCycleMutation.mutate()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0B0B0E] text-xs font-semibold transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Точно начать новый цикл</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmNewCycle(false)}
                className="px-2 py-1.5 text-xs text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
              >
                Отмена
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmNewCycle(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-white/[0.03] hover:bg-white/[0.07] text-xs text-[#D4D0C8] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Новый цикл квеста для всех</span>
            </button>
          )}
        </div>
      </form>

      {/* Participant Progress Table */}
      <div className="rounded-xl border border-white/[0.08] bg-[#141419] overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-white/[0.06] flex items-center justify-between">
          <span className="text-xs font-semibold text-[#F5F3EE] flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#D4A853]" />
            <span>Прогресс участников (цикл #{data.config.cycle_version})</span>
          </span>
          <span className="text-[11px] text-[#848078]">
            После финала каждый игрок сам возвращается к «{homePresetMeta.shortName}»
          </span>
        </div>

        <div className="overflow-x-auto max-h-64">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] text-[11px] text-[#848078]">
                <th className="py-2 px-3.5 font-medium">Участник</th>
                <th className="py-2 px-3 font-medium">Улики</th>
                <th className="py-2 px-3 font-medium">Статус</th>
                <th className="py-2 px-3 font-medium">Значок</th>
                <th className="py-2 px-3.5 font-medium text-right">Действие</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {data.users.map((u) => (
                <tr key={u.user_id} className="hover:bg-white/[0.02]">
                  <td className="py-2 px-3.5 font-medium text-[#F5F3EE]">{u.username}</td>
                  <td className="py-2 px-3 font-mono tabular-nums text-[#D4D0C8]">
                    {u.collected_count} / {u.required_clues}
                    {data.config.daily_clue_limit > 0 && (
                      <span className="ml-1.5 text-[10px] text-[#848078]">
                        (сегодня: {u.found_today_count}/{data.config.daily_clue_limit})
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3">
                    {u.completed ? (
                      <span className="inline-flex items-center gap-1 text-[#34D399]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Снежок спасена
                      </span>
                    ) : activePreset === 'ny_missing_snezhok' ? (
                      <span className="text-[#7DD3FC]">В поиске</span>
                    ) : (
                      <span className="text-[#848078]">Квест на паузе</span>
                    )}
                  </td>
                  <td className="py-2 px-3">
                    {u.has_badge ? (
                      <span className="inline-flex items-center gap-1 text-[#D4A853]">
                        <Award className="w-3.5 h-3.5" />
                        Есть
                      </span>
                    ) : (
                      <span className="text-[#68655F]">—</span>
                    )}
                  </td>
                  <td className="py-2 px-3.5 text-right">
                    {(u.collected_count > 0 || u.completed) && (
                      <button
                        type="button"
                        disabled={resetUserMutation.isPending}
                        onClick={() => resetUserMutation.mutate(u.user_id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/12 hover:border-white/25 text-[11px] text-[#C6C2BA] hover:text-[#F5F3EE] transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Сбросить</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
