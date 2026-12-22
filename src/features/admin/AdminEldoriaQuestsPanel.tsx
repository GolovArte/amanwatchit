import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Coins,
  ExternalLink,
  Gift,
  RotateCcw,
  Save,
  Search,
  Swords,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useToast } from '../../components/Layout';
import { SHOP_ITEM_CATEGORY_LABELS, type AdminRpgQuestRewardDTO, type ShopItemCategory } from '../../types';

interface QuestRewardDraft {
  site_coins: string;
  site_inventory_item_id: string;
}

type QuestFilterMode = 'all' | 'storyline' | 'core' | 'customized';

export function AdminEldoriaQuestsPanel() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<QuestFilterMode>('all');
  const [drafts, setDrafts] = useState<Record<string, QuestRewardDraft>>({});
  const [busyQuestId, setBusyQuestId] = useState<string | null>(null);
  const [dailyLimitDraft, setDailyLimitDraft] = useState<string | null>(null);

  const questsQuery = useQuery({
    queryKey: ['admin-rpg-quests'],
    queryFn: api.listAdminIdleRpgQuests,
  });

  const invalidateQuestQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-rpg-quests'] });
    queryClient.invalidateQueries({ queryKey: ['idle-rpg-state'] });
  };

  const saveMutation = useMutation({
    mutationFn: ({
      questId,
      siteCoins,
      siteInventoryItemId,
    }: {
      questId: string;
      siteCoins: number;
      siteInventoryItemId: string | null;
    }) =>
      api.updateAdminIdleRpgQuestRewards(questId, {
        site_coins: siteCoins,
        site_inventory_item_id: siteInventoryItemId,
      }),
    onSuccess: (updated) => {
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[updated.quest_id];
        return next;
      });
      invalidateQuestQueries();
      notify(`Награды квеста «${updated.title}» сохранены.`, 'success');
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось сохранить награды квеста.',
        'error'
      );
    },
    onSettled: () => {
      setBusyQuestId(null);
    },
  });

  const resetMutation = useMutation({
    mutationFn: (questId: string) => api.resetAdminIdleRpgQuestRewards(questId),
    onSuccess: (reset) => {
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[reset.quest_id];
        return next;
      });
      invalidateQuestQueries();
      notify(`Награды квеста «${reset.title}» сброшены к стандартным.`, 'info');
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось сбросить награды квеста.',
        'error'
      );
    },
    onSettled: () => {
      setBusyQuestId(null);
    },
  });

  const saveDailyLimitMutation = useMutation({
    mutationFn: (dailyLimit: number) =>
      api.updateAdminIdleRpgSiteCoinsLimit({ daily_limit: dailyLimit }),
    onSuccess: (updated) => {
      setDailyLimitDraft(null);
      invalidateQuestQueries();
      notify(`Дневной лимит е-баллов в Элдории обновлён: ${updated.daily_limit} Е/день.`, 'success');
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось сохранить дневной лимит е-баллов.',
        'error'
      );
    },
  });

  const quests = questsQuery.data?.quests ?? [];
  const eligibleItems = questsQuery.data?.eligible_items ?? [];
  const limitSettings = questsQuery.data?.site_coins_limit_settings;
  const currentDailyLimit = limitSettings?.daily_limit ?? 30;
  const defaultDailyLimit = limitSettings?.default_daily_limit ?? 30;
  const effectiveDailyLimitDraft = dailyLimitDraft ?? String(currentDailyLimit);
  const isDailyLimitDirty = effectiveDailyLimitDraft.trim() !== String(currentDailyLimit);

  const handleSaveDailyLimit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(effectiveDailyLimitDraft.trim());
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100_000) {
      notify('Дневной лимит е-баллов должен быть целым числом от 0 до 100 000.', 'error');
      return;
    }
    saveDailyLimitMutation.mutate(parsed);
  };
  const eligibleIdSet = useMemo(() => new Set(eligibleItems.map((i) => i.id)), [eligibleItems]);

  const customizedCount = useMemo(
    () => quests.filter((q) => q.is_customized).length,
    [quests]
  );

  const filteredQuests = useMemo(() => {
    const query = search.trim().toLowerCase();
    return quests.filter((q) => {
      if (filterMode === 'storyline' && q.storyline_id !== 'twelve_seals') return false;
      if (filterMode === 'core' && q.storyline_id === 'twelve_seals') return false;
      if (filterMode === 'customized' && !q.is_customized) return false;
      if (!query) return true;
      return (
        q.title.toLowerCase().includes(query) ||
        q.npc_name.toLowerCase().includes(query) ||
        q.location_name.toLowerCase().includes(query) ||
        q.quest_id.toLowerCase().includes(query) ||
        (q.site_inventory_item_name ?? '').toLowerCase().includes(query)
      );
    });
  }, [quests, search, filterMode]);

  const getDraft = (quest: AdminRpgQuestRewardDTO): QuestRewardDraft => {
    const existing = drafts[quest.quest_id];
    if (existing) return existing;
    return {
      site_coins: String(quest.site_coins),
      site_inventory_item_id:
        quest.site_inventory_item_id && eligibleIdSet.has(quest.site_inventory_item_id)
          ? quest.site_inventory_item_id
          : '',
    };
  };

  const updateDraft = (quest: AdminRpgQuestRewardDTO, patch: Partial<QuestRewardDraft>) => {
    const current = getDraft(quest);
    setDrafts((prev) => ({
      ...prev,
      [quest.quest_id]: {
        ...current,
        ...patch,
      },
    }));
  };

  const handleSave = (quest: AdminRpgQuestRewardDTO) => {
    const draft = getDraft(quest);
    const parsedCoins = Number(draft.site_coins);
    if (!Number.isInteger(parsedCoins) || parsedCoins < 0 || parsedCoins > 10_000) {
      notify('Награда в е-баллах должна быть целым числом от 0 до 10 000.', 'error');
      return;
    }

    const nextItemId = draft.site_inventory_item_id.trim() || null;
    if (nextItemId && !eligibleIdSet.has(nextItemId)) {
      notify(
        'Выбранный предмет не отмечен переключателем «Награда в Элдории» в магазине.',
        'error'
      );
      return;
    }

    setBusyQuestId(quest.quest_id);
    saveMutation.mutate({
      questId: quest.quest_id,
      siteCoins: parsedCoins,
      siteInventoryItemId: nextItemId,
    });
  };

  const handleReset = (quest: AdminRpgQuestRewardDTO) => {
    setBusyQuestId(quest.quest_id);
    resetMutation.mutate(quest.quest_id);
  };

  return (
    <section className="space-y-6" aria-label="Награды квестов Элдории">
      {/* Header card */}
      <div className="rounded-xl border border-white/[0.08] bg-[#141419] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] flex items-center gap-2.5">
            <Swords className="w-5 h-5 text-[#D4A853] shrink-0" />
            <span>Награды квестов «Хроник Элдории»</span>
          </h2>
          <p className="text-xs sm:text-sm text-[#9A968E] leading-relaxed max-w-3xl">
            Настраивайте выдачу реальных е-баллов и предметов в инвентарь основного сайта за
            прохождение любых квестов Элдории. В списке наград доступны только предметы магазина с
            включённым переключателем <span className="text-[#4ADE80] font-medium">«Награда в Элдории»</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/shop"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/12 bg-[#0B0B0E] text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853] transition-colors"
          >
            <Gift className="w-3.5 h-3.5 text-[#4ADE80]" />
            <span>Предметы в магазине ({eligibleItems.length})</span>
            <ExternalLink className="w-3 h-3 text-[#9A968E]" />
          </Link>
        </div>
      </div>

      {/* Summary & economy note */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <div className="rounded-xl border border-white/[0.08] bg-[#141419] p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#9A968E]">Всего квестов</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#F5F3EE]">
            {quests.length}
          </p>
          <p className="mt-0.5 text-xs text-[#68655F]">
            Настроено вручную: <span className="font-mono text-[#D4A853]">{customizedCount}</span>
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#141419] p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#9A968E]">
            Доступно предметов для выдачи
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#4ADE80]">
            {eligibleItems.length}
          </p>
          <p className="mt-0.5 text-xs text-[#68655F]">
            Только с флагом «Награда в Элдории»
          </p>
        </div>

        <form
          onSubmit={handleSaveDailyLimit}
          className="rounded-xl border border-white/[0.08] bg-[#141419] p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="eldoria-site-coins-daily-limit"
              className="text-[11px] uppercase tracking-wider text-[#9A968E]"
            >
              Лимит начисления е-баллов
            </label>
            <span className="font-mono text-xs tabular-nums text-[#D4A853]">
              {currentDailyLimit} Е/день
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="eldoria-site-coins-daily-limit"
              type="number"
              min={0}
              max={100000}
              step={1}
              value={effectiveDailyLimitDraft}
              onChange={(e) => setDailyLimitDraft(e.target.value)}
              disabled={saveDailyLimitMutation.isPending || !limitSettings}
              className="w-28 rounded-lg border border-white/[0.12] bg-[#0B0B0E] px-2.5 py-1.5 text-sm font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={saveDailyLimitMutation.isPending || !limitSettings || !isDailyLimitDirty}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#e1b866] transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saveDailyLimitMutation.isPending ? 'Сохранение…' : 'Сохранить'}</span>
            </button>
            {currentDailyLimit !== defaultDailyLimit && (
              <button
                type="button"
                disabled={saveDailyLimitMutation.isPending}
                onClick={() => setDailyLimitDraft(String(defaultDailyLimit))}
                title={`Подставить значение по умолчанию (${defaultDailyLimit})`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/[0.1] bg-[#0B0B0E] text-[11px] text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/[0.2] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{defaultDailyLimit}</span>
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[0, 30, 50, 100, 250].map((preset) => {
              const active = Number(effectiveDailyLimitDraft) === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDailyLimitDraft(String(preset))}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums border transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#D4A853]/20 border-[#D4A853]/50 text-[#FDE68A]'
                      : 'bg-[#0B0B0E] border-white/[0.08] text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/[0.2]'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[#68655F] leading-snug">
            {limitSettings?.updated_by_username
              ? `Обновил: ${limitSettings.updated_by_username}`
              : '0 — отключить выдачу е-баллов в Элдории. Предметы учитывают отдельный лимит.'}
          </p>
        </form>
      </div>

      {eligibleItems.length === 0 && !questsQuery.isLoading && (
        <div className="rounded-xl border border-[#EAB308]/35 bg-[#EAB308]/[0.07] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[#FDE68A]">
            <AlertTriangle className="w-4 h-4 text-[#EAB308] shrink-0 mt-0.5" />
            <span>
              Сейчас ни у одного предмета в магазине не включён переключатель «Награда в Элдории».
              Создайте предмет или включите этот переключатель в управлении магазином, чтобы
              добавлять предметы в награды квестов.
            </span>
          </div>
          <Link
            to="/shop"
            className="px-3.5 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] whitespace-nowrap shrink-0"
          >
            Открыть магазин
          </Link>
        </div>
      )}

      {/* Search & filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#68655F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по названию квеста, NPC, локации или предмету..."
            className="w-full pl-9 pr-3.5 py-2 rounded-lg bg-[#141419] border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', `Все (${quests.length})`],
              ['core', 'Основные и ежедневные'],
              ['storyline', 'Сюжет (12 Печатей)'],
              ['customized', `Изменённые (${customizedCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterMode(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                filterMode === key
                  ? 'bg-[#D4A853] border-[#D4A853] text-[#0B0B0E]'
                  : 'bg-[#141419] border-white/10 text-[#9A968E] hover:text-[#F5F3EE]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Quests list */}
      {questsQuery.isLoading ? (
        <div className="p-10 rounded-xl border border-white/[0.08] bg-[#141419] text-center text-sm text-[#9A968E]">
          Загрузка списка квестов Элдории...
        </div>
      ) : questsQuery.isError ? (
        <div className="p-10 rounded-xl border border-white/[0.08] bg-[#141419] text-center text-sm text-[#FCA5A5]">
          Не удалось загрузить квесты Элдории.
        </div>
      ) : filteredQuests.length === 0 ? (
        <div className="p-10 rounded-xl border border-white/[0.08] bg-[#141419] text-center text-sm text-[#9A968E]">
          По заданному фильтру квесты не найдены.
        </div>
      ) : (
        <div className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-[#141419] overflow-hidden">
          {filteredQuests.map((quest) => {
            const draft = getDraft(quest);
            const savedEligibleItemId =
              quest.site_inventory_item_id && eligibleIdSet.has(quest.site_inventory_item_id)
                ? quest.site_inventory_item_id
                : '';
            const hasIneligibleAssignedItem =
              Boolean(quest.site_inventory_item_id) && !quest.site_inventory_item_eligible;

            const isDirty =
              draft.site_coins.trim() !== String(quest.site_coins) ||
              draft.site_inventory_item_id !== savedEligibleItemId ||
              (hasIneligibleAssignedItem && drafts[quest.quest_id] !== undefined);
            const isBusy = busyQuestId === quest.quest_id;

            return (
              <div
                key={quest.quest_id}
                className="p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 hover:bg-white/[0.015] transition-colors"
              >
                {/* Quest info */}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm sm:text-base font-semibold text-[#F5F3EE]">
                      {quest.title}
                    </h3>
                    {quest.storyline_id === 'twelve_seals' && quest.storyline_step !== null && (
                      <span className="px-2 py-0.5 rounded bg-[#D4A853]/15 border border-[#D4A853]/35 text-[11px] font-mono text-[#D4A853]">
                        Глава {quest.storyline_step}/25
                      </span>
                    )}
                    {quest.repeatable_daily && (
                      <span className="px-2 py-0.5 rounded bg-[#3B82F6]/15 border border-[#3B82F6]/35 text-[11px] text-[#93C5FD]">
                        Ежедневный
                      </span>
                    )}
                    {quest.is_customized && (
                      <span className="px-2 py-0.5 rounded bg-[#22C55E]/15 border border-[#22C55E]/35 text-[11px] text-[#4ADE80]">
                        Настроено
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-[#9A968E]">
                    <span>NPC: <strong className="text-[#D4D0C8] font-medium">{quest.npc_name}</strong></span>
                    {' · '}
                    <span>{quest.location_name}</span>
                    {' · '}
                    <span>Ур. {quest.min_level}+</span>
                    {' · '}
                    <span className="font-mono text-[#68655F]">#{quest.quest_id}</span>
                  </p>

                  {hasIneligibleAssignedItem && (
                    <p className="mt-1 inline-flex items-center gap-1.5 text-[11px] text-[#FDE68A]">
                      <AlertTriangle className="w-3.5 h-3.5 text-[#EAB308] shrink-0" />
                      <span>
                        У предмета «{quest.site_inventory_item_name ?? quest.site_inventory_item_id}»
                        выключен флаг «Награда в Элдории» — он сейчас не выдаётся игрокам.
                      </span>
                    </p>
                  )}

                  {quest.updated_by_username && quest.updated_at && (
                    <p className="text-[11px] text-[#68655F]">
                      Изменено: {quest.updated_by_username} (
                      {new Date(`${quest.updated_at}Z`).toLocaleString('ru-RU')})
                    </p>
                  )}
                </div>

                {/* Reward editor controls */}
                <div className="flex flex-col sm:flex-row sm:items-end gap-3 shrink-0">
                  {/* Site coins */}
                  <div className="w-full sm:w-32">
                    <label
                      htmlFor={`rpg-coins-${quest.quest_id}`}
                      className="flex items-center justify-between text-[11px] font-medium text-[#9A968E] mb-1"
                    >
                      <span className="inline-flex items-center gap-1">
                        <Coins className="w-3 h-3 text-[#D4A853]" />
                        <span>Е-баллы</span>
                      </span>
                      <span className="font-mono text-[10px] text-[#68655F]">
                        база: {quest.default_site_coins}
                      </span>
                    </label>
                    <input
                      id={`rpg-coins-${quest.quest_id}`}
                      type="number"
                      min={0}
                      max={10000}
                      step={1}
                      disabled={isBusy}
                      value={draft.site_coins}
                      onChange={(e) => updateDraft(quest, { site_coins: e.target.value })}
                      className="w-full px-3 py-1.5 rounded-lg bg-[#0B0B0E] border border-white/12 font-mono text-sm tabular-nums text-[#D4A853] focus:border-[#D4A853] focus:outline-none disabled:opacity-50"
                    />
                  </div>

                  {/* Site inventory item (strictly eldoria_reward = true) */}
                  <div className="w-full sm:w-64">
                    <label
                      htmlFor={`rpg-item-${quest.quest_id}`}
                      className="flex items-center justify-between text-[11px] font-medium text-[#9A968E] mb-1"
                    >
                      <span className="inline-flex items-center gap-1">
                        <Gift className="w-3 h-3 text-[#4ADE80]" />
                        <span>Предмет в инвентарь сайта</span>
                      </span>
                    </label>
                    <select
                      id={`rpg-item-${quest.quest_id}`}
                      disabled={isBusy}
                      value={draft.site_inventory_item_id}
                      onChange={(e) =>
                        updateDraft(quest, { site_inventory_item_id: e.target.value })
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-xs text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none disabled:opacity-50"
                    >
                      <option value="">— Без предмета —</option>
                      {eligibleItems.map((item) => (
                        <option key={item.id} value={item.id} className="bg-[#141419]">
                          {item.name} (
                          {SHOP_ITEM_CATEGORY_LABELS[item.category as ShopItemCategory] ??
                            item.category}
                          )
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy || !isDirty}
                      onClick={() => handleSave(quest)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isBusy ? '...' : 'Сохранить'}</span>
                    </button>

                    {quest.is_customized && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleReset(quest)}
                        title="Вернуть стандартные награды квеста"
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border border-white/12 text-xs text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span className="sr-only">Сбросить награды</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
