import React, { useEffect, useRef, useState } from 'react';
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
  const draftRef = useRef<FatigueDraft>(draft);
  const lastSyncedDraftRef = useRef<FatigueDraft | null>(null);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    if (!settingsQuery.data) return;
    const nextDraft = toDraft(settingsQuery.data);
    const synced = lastSyncedDraftRef.current;
    const prev = draftRef.current;
    const isClean =
      !synced ||
      (prev.base_fatigue === synced.base_fatigue &&
        prev.dialogue_cost === synced.dialogue_cost &&
        prev.quest_cost === synced.quest_cost &&
        prev.battle_cost === synced.battle_cost &&
        prev.trade_cost === synced.trade_cost &&
        prev.sleep_hours === synced.sleep_hours &&
        prev.sleep_minutes === synced.sleep_minutes &&
        prev.idle_recovery_per_tick === synced.idle_recovery_per_tick &&
        prev.idle_recovery_cap_pct === synced.idle_recovery_cap_pct);
    if (!isClean) {
      return;
    }
    lastSyncedDraftRef.current = nextDraft;
    draftRef.current = nextDraft;
    setDraft(nextDraft);
  }, [settingsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: api.updateAdminIdleRpgFatigueSettings,
    onSuccess: (updated) => {
      const nextDraft = toDraft(updated);
      lastSyncedDraftRef.current = nextDraft;
      setDraft(nextDraft);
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
      className="bg-[#141419] border border-white/[0.08] rounded-xl overflow-hidden divide-y divide-white/[0.06]"
      aria-label="Настройки усталости и сна в Элдории"
    >
      <div className="px-4 py-2.5 bg-[#0F0F14] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0">
          <div className="flex items-center gap-2">
            <BatteryCharging className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#F5F3EE]">
              Усталость и сон
            </h2>
          </div>
          {currentData?.updated_by_username && (
            <span className="text-[10px] text-[#6E6A63]">
              Изм.: {currentData.updated_by_username}
              {currentData.updated_at &&
                ` · ${new Date(
                  currentData.updated_at.includes('T')
                    ? currentData.updated_at
                    : `${currentData.updated_at.replace(' ', 'T')}Z`
                ).toLocaleString('ru-RU', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })}`}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={saveMutation.isPending || settingsQuery.isLoading}
            title="Подставить по умолчанию (100 / 8 ч / +2 до 50%)"
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-[11px] font-medium bg-[#0B0B0E] border border-white/[0.1] text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/[0.2] transition-colors cursor-pointer disabled:opacity-45"
          >
            <RotateCcw className="w-3 h-3 shrink-0" />
            <span>По умолчанию</span>
          </button>

          <button
            type="submit"
            form="eldoria-fatigue-form"
            disabled={saveMutation.isPending || !isDirty || settingsQuery.isLoading}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-xs font-semibold bg-[#D4A853] text-[#0B0B0E] hover:bg-[#e1b866] transition-colors cursor-pointer disabled:bg-white/[0.06] disabled:text-[#6E6A63] disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Save className="w-3 h-3 shrink-0" />
            <span>{saveMutation.isPending ? '...' : 'Сохранить'}</span>
          </button>
        </div>
      </div>

      {settingsQuery.isLoading ? (
        <div className="px-4 py-3 text-xs text-[#9A968E]">Загрузка настроек усталости…</div>
      ) : settingsQuery.isError ? (
        <div className="px-4 py-3 text-xs text-rose-400">
          Не удалось загрузить настройки усталости. Попробуйте обновить страницу.
        </div>
      ) : (
        <form
          id="eldoria-fatigue-form"
          onSubmit={handleSubmit}
          className="divide-y divide-white/[0.06]"
        >
          {/* Row 1: Base fatigue | Sleep duration | Idle recovery */}
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.06]">
            <div className="lg:col-span-3 px-4 py-2.5 space-y-1.5">
              <label
                htmlFor="eldoria-base-fatigue"
                className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#D4A853]"
              >
                <BatteryCharging className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Базовый запас</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="eldoria-base-fatigue"
                  type="number"
                  min={10}
                  max={1000}
                  step={1}
                  value={draft.base_fatigue}
                  onChange={(e) => setDraft((prev) => ({ ...prev, base_fatigue: e.target.value }))}
                  className="w-24 h-8 bg-[#0B0B0E] border border-white/[0.12] rounded-lg px-2.5 text-xs font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
                />
                <span className="text-[11px] text-[#9A968E]">ед. (10–1000)</span>
              </div>
            </div>

            <div className="lg:col-span-5 px-4 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                  <Moon className="w-3.5 h-3.5 shrink-0" />
                  <span>Сон в городе</span>
                </span>
                {Number.isFinite(computedSleepMinutes) && computedSleepMinutes > 0 && (
                  <span className="text-[10px] font-mono tabular-nums text-sky-200 bg-sky-500/10 border border-sky-500/25 rounded px-1.5 py-0.5">
                    {formatMinutesLabel(computedSleepMinutes)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-1">
                  <input
                    id="eldoria-sleep-hours"
                    type="number"
                    min={0}
                    max={72}
                    step={1}
                    value={draft.sleep_hours}
                    onChange={(e) => setDraft((prev) => ({ ...prev, sleep_hours: e.target.value }))}
                    className="w-14 h-8 bg-[#0B0B0E] border border-white/[0.12] rounded-lg px-2 text-xs font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
                  />
                  <label htmlFor="eldoria-sleep-hours" className="text-[11px] text-[#9A968E]">
                    ч
                  </label>
                </div>
                <div className="flex items-center gap-1">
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
                    className="w-14 h-8 bg-[#0B0B0E] border border-white/[0.12] rounded-lg px-2 text-xs font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
                  />
                  <label htmlFor="eldoria-sleep-minutes" className="text-[11px] text-[#9A968E]">
                    м
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {SLEEP_PRESETS.map((preset) => {
                    const active = computedSleepMinutes === preset.minutes;
                    return (
                      <button
                        key={preset.minutes}
                        type="button"
                        onClick={() => handleApplyPreset(preset.minutes)}
                        className={`px-1.5 py-1 rounded text-[10px] font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                            : 'bg-[#0B0B0E] border-white/[0.1] text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/[0.2]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 px-4 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  <BatteryCharging className="w-3.5 h-3.5 shrink-0" />
                  <span>Простой</span>
                </span>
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
                      <span className="text-[10px] font-mono tabular-nums text-emerald-200 bg-emerald-500/10 border border-emerald-500/25 rounded px-1.5 py-0.5 truncate">
                        {perTick > 0 && capPct > 0
                          ? `−${perTick}/ход · до ${floorUnits} (${floorPct}%)`
                          : 'Выкл'}
                      </span>
                    );
                  }
                  return null;
                })()}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="flex items-center gap-1">
                  <input
                    id="eldoria-idle-recovery-tick"
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    aria-label="Снятие усталости за ход простоя"
                    value={draft.idle_recovery_per_tick}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, idle_recovery_per_tick: e.target.value }))
                    }
                    className="w-14 h-8 bg-[#0B0B0E] border border-white/[0.12] rounded-lg px-2 text-xs font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
                  />
                  <span className="text-[11px] text-[#9A968E]">/ход</span>
                </label>
                <label className="flex items-center gap-1">
                  <input
                    id="eldoria-idle-recovery-cap"
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    aria-label="Доля шкалы, снимаемая простоем"
                    value={draft.idle_recovery_cap_pct}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, idle_recovery_cap_pct: e.target.value }))
                    }
                    className="w-14 h-8 bg-[#0B0B0E] border border-white/[0.12] rounded-lg px-2 text-xs font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
                  />
                  <span className="text-[11px] text-[#9A968E]">%</span>
                </label>
                <div className="flex items-center gap-1">
                  {RECOVERY_CAP_PRESETS.map((pct) => {
                    const active = Number(draft.idle_recovery_cap_pct) === pct;
                    return (
                      <button
                        key={pct}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, idle_recovery_cap_pct: String(pct) }))
                        }
                        className={`px-1.5 py-1 rounded text-[10px] font-medium border transition-colors whitespace-nowrap cursor-pointer ${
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

          {/* Row 2: Action costs inline */}
          <div className="px-4 py-2.5 flex flex-col md:flex-row md:items-center gap-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9A968E] shrink-0 md:w-36">
              <Clock className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
              <span>Расход (0–200)</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1">
              <label className="flex items-center justify-between gap-2 bg-[#0B0B0E] border border-white/[0.08] rounded-lg px-2.5 h-8">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#D4D0C8] truncate">
                  <MessageSquare className="w-3 h-3 text-amber-400 shrink-0" />
                  <span>Диалог</span>
                </span>
                <input
                  id="eldoria-cost-dialogue"
                  type="number"
                  min={0}
                  max={200}
                  step={1}
                  value={draft.dialogue_cost}
                  onChange={(e) => setDraft((prev) => ({ ...prev, dialogue_cost: e.target.value }))}
                  className="w-14 bg-transparent text-right text-xs font-mono tabular-nums text-[#F5F3EE] focus:outline-none"
                />
              </label>

              <label className="flex items-center justify-between gap-2 bg-[#0B0B0E] border border-white/[0.08] rounded-lg px-2.5 h-8">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#D4D0C8] truncate">
                  <ScrollText className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span>Квест</span>
                </span>
                <input
                  id="eldoria-cost-quest"
                  type="number"
                  min={0}
                  max={200}
                  step={1}
                  value={draft.quest_cost}
                  onChange={(e) => setDraft((prev) => ({ ...prev, quest_cost: e.target.value }))}
                  className="w-14 bg-transparent text-right text-xs font-mono tabular-nums text-[#F5F3EE] focus:outline-none"
                />
              </label>

              <label className="flex items-center justify-between gap-2 bg-[#0B0B0E] border border-white/[0.08] rounded-lg px-2.5 h-8">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#D4D0C8] truncate">
                  <Swords className="w-3 h-3 text-rose-400 shrink-0" />
                  <span>Битва</span>
                </span>
                <input
                  id="eldoria-cost-battle"
                  type="number"
                  min={0}
                  max={200}
                  step={1}
                  value={draft.battle_cost}
                  onChange={(e) => setDraft((prev) => ({ ...prev, battle_cost: e.target.value }))}
                  className="w-14 bg-transparent text-right text-xs font-mono tabular-nums text-[#F5F3EE] focus:outline-none"
                />
              </label>

              <label className="flex items-center justify-between gap-2 bg-[#0B0B0E] border border-white/[0.08] rounded-lg px-2.5 h-8">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#D4D0C8] truncate">
                  <Coins className="w-3 h-3 text-[#D4A853] shrink-0" />
                  <span>Торг</span>
                </span>
                <input
                  id="eldoria-cost-trade"
                  type="number"
                  min={0}
                  max={200}
                  step={1}
                  value={draft.trade_cost}
                  onChange={(e) => setDraft((prev) => ({ ...prev, trade_cost: e.target.value }))}
                  className="w-14 bg-transparent text-right text-xs font-mono tabular-nums text-[#F5F3EE] focus:outline-none"
                />
              </label>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
