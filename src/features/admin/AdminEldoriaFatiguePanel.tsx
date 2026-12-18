import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BatteryCharging,
  Clock,
  Coins,
  MessageSquare,
  Moon,
  RotateCcw,
  Save,
  ScrollText,
  Swords,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useToast } from '../../components/Layout';
import type { IdleRpgFatigueSettingsDTO } from '../../types';

const DEFAULT_FATIGUE_VALUES = {
  base_fatigue: 100,
  dialogue_cost: 5,
  quest_cost: 15,
  battle_cost: 10,
  trade_cost: 5,
  sleep_duration_minutes: 480,
  idle_recovery_per_tick: 2,
  idle_recovery_cap_pct: 50,
};

const SLEEP_PRESETS = [
  { label: '30 мин', minutes: 30 },
  { label: '1 ч', minutes: 60 },
  { label: '4 ч', minutes: 240 },
  { label: '8 ч', minutes: 480 },
  { label: '12 ч', minutes: 720 },
];

const RECOVERY_CAP_PRESETS = [25, 40, 50, 75, 100] as const;

interface FatigueDraft {
  base_fatigue: string;
  dialogue_cost: string;
  quest_cost: string;
  battle_cost: string;
  trade_cost: string;
  sleep_hours: string;
  sleep_minutes: string;
  idle_recovery_per_tick: string;
  idle_recovery_cap_pct: string;
}

function toDraft(data: Pick<
  IdleRpgFatigueSettingsDTO,
  | 'base_fatigue'
  | 'dialogue_cost'
  | 'quest_cost'
  | 'battle_cost'
  | 'trade_cost'
  | 'sleep_duration_minutes'
  | 'idle_recovery_per_tick'
  | 'idle_recovery_cap_pct'
>): FatigueDraft {
  const hours = Math.floor(data.sleep_duration_minutes / 60);
  const mins = data.sleep_duration_minutes % 60;
  return {
    base_fatigue: String(data.base_fatigue),
    dialogue_cost: String(data.dialogue_cost),
    quest_cost: String(data.quest_cost),
    battle_cost: String(data.battle_cost),
    trade_cost: String(data.trade_cost),
    sleep_hours: String(hours),
    sleep_minutes: String(mins),
    idle_recovery_per_tick: String(data.idle_recovery_per_tick ?? 2),
    idle_recovery_cap_pct: String(data.idle_recovery_cap_pct ?? 50),
  };
}

function formatMinutesLabel(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h > 0 && m > 0) return `${h} ч ${m} мин`;
  if (h > 0) return `${h} ч`;
  return `${m} мин`;
}

export function AdminEldoriaFatiguePanel() {
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: ['admin-idle-rpg-fatigue-settings'],
    queryFn: api.getAdminIdleRpgFatigueSettings,
  });

  const [draft, setDraft] = useState<FatigueDraft>(() => toDraft(DEFAULT_FATIGUE_VALUES));
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (settingsQuery.data && !initialized) {
      setDraft(toDraft(settingsQuery.data));
      setInitialized(true);
    }
  }, [settingsQuery.data, initialized]);

  const saveMutation = useMutation({
    mutationFn: api.updateAdminIdleRpgFatigueSettings,
    onSuccess: (updated) => {
      setDraft(toDraft(updated));
      queryClient.setQueryData(['admin-idle-rpg-fatigue-settings'], updated);
      queryClient.invalidateQueries({ queryKey: ['idle-rpg-state'] });
      notify('Настройки усталости и сна в Элдории сохранены.', 'success');
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось сохранить настройки усталости.',
        'error'
      );
    },
  });

  const currentData = settingsQuery.data;

  const computedSleepMinutes = (() => {
    const h = Number(draft.sleep_hours);
    const m = Number(draft.sleep_minutes);
    if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || m < 0) return NaN;
    return h * 60 + m;
  })();

  const isDirty = (() => {
    if (!currentData) return false;
    return (
      draft.base_fatigue !== String(currentData.base_fatigue) ||
      draft.dialogue_cost !== String(currentData.dialogue_cost) ||
      draft.quest_cost !== String(currentData.quest_cost) ||
      draft.battle_cost !== String(currentData.battle_cost) ||
      draft.trade_cost !== String(currentData.trade_cost) ||
      computedSleepMinutes !== currentData.sleep_duration_minutes ||
      draft.idle_recovery_per_tick !== String(currentData.idle_recovery_per_tick ?? 2) ||
      draft.idle_recovery_cap_pct !== String(currentData.idle_recovery_cap_pct ?? 50)
    );
  })();

  const handleApplyPreset = (minutes: number) => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    setDraft((prev) => ({
      ...prev,
      sleep_hours: String(h),
      sleep_minutes: String(m),
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const baseFatigue = Number(draft.base_fatigue);
    const dialogueCost = Number(draft.dialogue_cost);
    const questCost = Number(draft.quest_cost);
    const battleCost = Number(draft.battle_cost);
    const tradeCost = Number(draft.trade_cost);
    const sleepHours = Number(draft.sleep_hours);
    const sleepMinutes = Number(draft.sleep_minutes);
    const idleRecoveryPerTick = Number(draft.idle_recovery_per_tick);
    const idleRecoveryCapPct = Number(draft.idle_recovery_cap_pct);

    if (!Number.isInteger(baseFatigue) || baseFatigue < 10 || baseFatigue > 1000) {
      notify('Начальная усталость должна быть целым числом от 10 до 1000.', 'error');
      return;
    }
    for (const [label, value] of [
      ['разговор', dialogueCost],
      ['выполнение задания', questCost],
      ['битву', battleCost],
      ['торговлю', tradeCost],
    ] as const) {
      if (!Number.isInteger(value) || value < 0 || value > 200) {
        notify(`Трата усталости на ${label} должна быть целым числом от 0 до 200.`, 'error');
        return;
      }
    }
    if (
      !Number.isInteger(sleepHours) ||
      sleepHours < 0 ||
      sleepHours > 72 ||
      !Number.isInteger(sleepMinutes) ||
      sleepMinutes < 0 ||
      sleepMinutes > 59
    ) {
      notify('Укажите корректные часы (0–72) и минуты (0–59) сна.', 'error');
      return;
    }

    const totalSleepMinutes = sleepHours * 60 + sleepMinutes;
    if (totalSleepMinutes < 1 || totalSleepMinutes > 4320) {
      notify('Длительность сна должна быть от 1 минуты до 72 часов (4320 мин).', 'error');
      return;
    }

    if (!Number.isInteger(idleRecoveryPerTick) || idleRecoveryPerTick < 0 || idleRecoveryPerTick > 100) {
      notify('Восстановление за ход простоя должно быть целым числом от 0 до 100.', 'error');
      return;
    }

    if (!Number.isInteger(idleRecoveryCapPct) || idleRecoveryCapPct < 0 || idleRecoveryCapPct > 100) {
      notify('Порог восстановления при простое должен быть целым числом от 0 до 100%.', 'error');
      return;
    }

    saveMutation.mutate({
      base_fatigue: baseFatigue,
      dialogue_cost: dialogueCost,
      quest_cost: questCost,
      battle_cost: battleCost,
      trade_cost: tradeCost,
      sleep_duration_minutes: totalSleepMinutes,
      idle_recovery_per_tick: idleRecoveryPerTick,
      idle_recovery_cap_pct: idleRecoveryCapPct,
    });
  };

  const handleResetDefaults = () => {
    setDraft(toDraft(DEFAULT_FATIGUE_VALUES));
  };

  return (
    <section
      className="bg-[#141418] border border-white/[0.08] rounded-xl p-5 space-y-5"
      aria-label="Настройки усталости и сна в Элдории"
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BatteryCharging className="w-5 h-5 text-[#D4A853]" />
            <h2 className="text-lg font-bold text-[#F5F3EE]">
              Усталость и сон персонажей в Элдории
            </h2>
          </div>
          <p className="text-xs text-[#9A968E] leading-relaxed max-w-2xl">
            Управляйте базовым запасом усталости героев, расходом на каждое действие и реальной
            длительностью сна в мирных городах. Предметы экипировки, талисманы и зелья дополнительно
            увеличивают запас или восстанавливают силы.
          </p>
        </div>

        {currentData?.updated_by_username && (
          <div className="text-[11px] text-[#9A968E] bg-[#0B0B0E] border border-white/[0.07] rounded-lg px-3 py-2 shrink-0">
            <div>
              Обновил:{' '}
              <span className="text-[#F5F3EE] font-medium">{currentData.updated_by_username}</span>
            </div>
            {currentData.updated_at && (
              <div className="font-mono tabular-nums text-[10px] text-[#9A968E]/80 mt-0.5">
                {new Date(
                  currentData.updated_at.includes('T')
                    ? currentData.updated_at
                    : `${currentData.updated_at.replace(' ', 'T')}Z`
                ).toLocaleString('ru-RU', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {settingsQuery.isLoading ? (
        <div className="text-xs text-[#9A968E] py-6">Загрузка настроек усталости…</div>
      ) : settingsQuery.isError ? (
        <div className="text-xs text-rose-400 py-4">
          Не удалось загрузить настройки усталости. Попробуйте обновить страницу.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Base fatigue + Sleep duration row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[#0B0B0E] border border-white/[0.07] rounded-lg p-4 space-y-2.5">
              <label
                htmlFor="eldoria-base-fatigue"
                className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#D4A853]"
              >
                <BatteryCharging className="w-4 h-4" />
                Начальный запас усталости
              </label>
              <p className="text-[11px] text-[#9A968E]">
                Базовый максимум усталости героя без учёта экипировки, талисманов и временных бафов (от 10 до 1000).
              </p>
              <div className="flex items-center gap-3 pt-1">
                <input
                  id="eldoria-base-fatigue"
                  type="number"
                  min={10}
                  max={1000}
                  step={1}
                  value={draft.base_fatigue}
                  onChange={(e) => setDraft((prev) => ({ ...prev, base_fatigue: e.target.value }))}
                  className="w-32 bg-[#141418] border border-white/[0.12] rounded-lg px-3 py-2 text-sm font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
                />
                <span className="text-xs text-[#9A968E]">ед. усталости</span>
              </div>
            </div>

            <div className="bg-[#0B0B0E] border border-white/[0.07] rounded-lg p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
                  <Moon className="w-4 h-4" />
                  Длительность сна в городе (реальное время)
                </span>
                {Number.isFinite(computedSleepMinutes) && computedSleepMinutes > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-sky-200 bg-sky-500/10 border border-sky-500/25 rounded px-2 py-0.5">
                    {formatMinutesLabel(computedSleepMinutes)}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#9A968E]">
                Сколько реального времени герой спит в городе, чтобы полностью восстановить силы и здоровье (по умолчанию 8 часов).
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <div className="flex items-center gap-1.5">
                  <input
                    id="eldoria-sleep-hours"
                    type="number"
                    min={0}
                    max={72}
                    step={1}
                    value={draft.sleep_hours}
                    onChange={(e) => setDraft((prev) => ({ ...prev, sleep_hours: e.target.value }))}
                    className="w-20 bg-[#141418] border border-white/[0.12] rounded-lg px-2.5 py-2 text-sm font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
                  />
                  <label htmlFor="eldoria-sleep-hours" className="text-xs text-[#9A968E]">
                    ч
                  </label>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    id="eldoria-sleep-minutes"
                    type="number"
                    min={0}
                    max={59}
                    step={1}
                    value={draft.sleep_minutes}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, sleep_minutes: e.target.value }))
                    }
                    className="w-20 bg-[#141418] border border-white/[0.12] rounded-lg px-2.5 py-2 text-sm font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
                  />
                  <label htmlFor="eldoria-sleep-minutes" className="text-xs text-[#9A968E]">
                    мин
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {SLEEP_PRESETS.map((preset) => {
                    const active = computedSleepMinutes === preset.minutes;
                    return (
                      <button
                        key={preset.minutes}
                        type="button"
                        onClick={() => handleApplyPreset(preset.minutes)}
                        className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                            : 'bg-[#141418] border-white/[0.1] text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/[0.2]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Action costs grid */}
          <div className="bg-[#0B0B0E] border border-white/[0.07] rounded-lg p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F5F3EE]">
              <Clock className="w-4 h-4 text-[#D4A853]" />
              Расход усталости на действия (0–200)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-[#141418] border border-white/[0.07] rounded-lg p-3 space-y-2">
                <label
                  htmlFor="eldoria-cost-dialogue"
                  className="flex items-center gap-1.5 text-xs font-medium text-[#F5F3EE]"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-amber-400" />
                  Разговор с NPC
                </label>
                <input
                  id="eldoria-cost-dialogue"
                  type="number"
                  min={0}
                  max={200}
                  step={1}
                  value={draft.dialogue_cost}
                  onChange={(e) => setDraft((prev) => ({ ...prev, dialogue_cost: e.target.value }))}
                  className="w-full bg-[#0B0B0E] border border-white/[0.12] rounded-lg px-3 py-1.5 text-sm font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
                />
                <div className="text-[11px] text-[#9A968E]">За начало беседы</div>
              </div>

              <div className="bg-[#141418] border border-white/[0.07] rounded-lg p-3 space-y-2">
                <label
                  htmlFor="eldoria-cost-quest"
                  className="flex items-center gap-1.5 text-xs font-medium text-[#F5F3EE]"
                >
                  <ScrollText className="w-3.5 h-3.5 text-emerald-400" />
                  Выполнение задания
                </label>
                <input
                  id="eldoria-cost-quest"
                  type="number"
                  min={0}
                  max={200}
                  step={1}
                  value={draft.quest_cost}
                  onChange={(e) => setDraft((prev) => ({ ...prev, quest_cost: e.target.value }))}
                  className="w-full bg-[#0B0B0E] border border-white/[0.12] rounded-lg px-3 py-1.5 text-sm font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
                />
                <div className="text-[11px] text-[#9A968E]">За выбор и завершение этапа</div>
              </div>

              <div className="bg-[#141418] border border-white/[0.07] rounded-lg p-3 space-y-2">
                <label
                  htmlFor="eldoria-cost-battle"
                  className="flex items-center gap-1.5 text-xs font-medium text-[#F5F3EE]"
                >
                  <Swords className="w-3.5 h-3.5 text-rose-400" />
                  Битва
                </label>
                <input
                  id="eldoria-cost-battle"
                  type="number"
                  min={0}
                  max={200}
                  step={1}
                  value={draft.battle_cost}
                  onChange={(e) => setDraft((prev) => ({ ...prev, battle_cost: e.target.value }))}
                  className="w-full bg-[#0B0B0E] border border-white/[0.12] rounded-lg px-3 py-1.5 text-sm font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
                />
                <div className="text-[11px] text-[#9A968E]">За каждый начатый бой</div>
              </div>

              <div className="bg-[#141418] border border-white/[0.07] rounded-lg p-3 space-y-2">
                <label
                  htmlFor="eldoria-cost-trade"
                  className="flex items-center gap-1.5 text-xs font-medium text-[#F5F3EE]"
                >
                  <Coins className="w-3.5 h-3.5 text-[#D4A853]" />
                  Торговля
                </label>
                <input
                  id="eldoria-cost-trade"
                  type="number"
                  min={0}
                  max={200}
                  step={1}
                  value={draft.trade_cost}
                  onChange={(e) => setDraft((prev) => ({ ...prev, trade_cost: e.target.value }))}
                  className="w-full bg-[#0B0B0E] border border-white/[0.12] rounded-lg px-3 py-1.5 text-sm font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
                />
                <div className="text-[11px] text-[#9A968E]">За покупку или продажу</div>
              </div>
            </div>
          </div>

          {/* Passive idle fatigue recovery section */}
          <div className="bg-[#0B0B0E] border border-white/[0.07] rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                <BatteryCharging className="w-4 h-4" />
                Снятие усталости при простое
              </div>
              {(() => {
                const baseVal = Number(draft.base_fatigue);
                const capPct = Number(draft.idle_recovery_cap_pct);
                const perTick = Number(draft.idle_recovery_per_tick);
                if (
                  Number.isFinite(baseVal) &&
                  baseVal > 0 &&
                  Number.isFinite(capPct) &&
                  capPct >= 0 &&
                  capPct <= 100
                ) {
                  const floorPct = Math.max(0, 100 - capPct);
                  const floorUnits = Math.floor((baseVal * floorPct) / 100);
                  return (
                    <span className="text-[11px] font-mono tabular-nums text-emerald-200 bg-emerald-500/10 border border-emerald-500/25 rounded px-2 py-0.5">
                      {perTick > 0 && capPct > 0
                        ? `−${perTick}/ход · до ${floorUnits} из ${baseVal} ед. (${floorPct}%)`
                        : 'Отключено'}
                    </span>
                  );
                }
                return null;
              })()}
            </div>
            <p className="text-[11px] text-[#9A968E] leading-relaxed">
              Усталость копится от 0 до максимума. Когда персонаж стоит без дела в мирной локации
              (не сражается и не спит), каждый ход его усталость снижается до нижнего порога.
              Для полного сброса усталости до 0 нужен сон (можно проснуться в любой момент) или
              припасы.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="bg-[#141418] border border-white/[0.07] rounded-lg p-3 space-y-2">
                <label
                  htmlFor="eldoria-idle-recovery-tick"
                  className="block text-xs font-medium text-[#F5F3EE]"
                >
                  Снятие усталости за ход простоя (0–100)
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    id="eldoria-idle-recovery-tick"
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={draft.idle_recovery_per_tick}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, idle_recovery_per_tick: e.target.value }))
                    }
                    className="w-28 bg-[#0B0B0E] border border-white/[0.12] rounded-lg px-3 py-1.5 text-sm font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
                  />
                  <span className="text-xs text-[#9A968E]">ед. усталости за ход (0 = выкл.)</span>
                </div>
              </div>

              <div className="bg-[#141418] border border-white/[0.07] rounded-lg p-3 space-y-2">
                <label
                  htmlFor="eldoria-idle-recovery-cap"
                  className="block text-xs font-medium text-[#F5F3EE]"
                >
                  Доля шкалы, снимаемая простоем (0–100%)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <input
                      id="eldoria-idle-recovery-cap"
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      value={draft.idle_recovery_cap_pct}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, idle_recovery_cap_pct: e.target.value }))
                      }
                      className="w-24 bg-[#0B0B0E] border border-white/[0.12] rounded-lg px-3 py-1.5 text-sm font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
                    />
                    <span className="text-xs text-[#9A968E]">%</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {RECOVERY_CAP_PRESETS.map((pct) => {
                      const active = Number(draft.idle_recovery_cap_pct) === pct;
                      return (
                        <button
                          key={pct}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({ ...prev, idle_recovery_cap_pct: String(pct) }))
                          }
                          className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                              : 'bg-[#0B0B0E] border-white/[0.1] text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/[0.2]'
                          }`}
                        >
                          {pct}%
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={handleResetDefaults}
              disabled={saveMutation.isPending}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#0B0B0E] border border-white/[0.1] text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/[0.2] transition-colors disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Подставить по умолчанию (100 / 8 ч / +2 до 50%)
            </button>

            <button
              type="submit"
              disabled={saveMutation.isPending || !isDirty}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#D4A853] text-[#0B0B0E] hover:bg-[#e1b866] transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Save className="w-3.5 h-3.5" />
              {saveMutation.isPending ? 'Сохранение…' : 'Сохранить настройки усталости'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
