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
    <section
      className="rounded-xl border border-white/[0.08] bg-[#141419] overflow-hidden divide-y divide-white/[0.06]"
      aria-label="Награды квестов Элдории"
    >
      {/* Compact header bar with inline counts */}
      <div className="px-4 py-2.5 bg-[#0F0F14] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 min-w-0">
          <div className="flex items-center gap-2">
            <Swords className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#F5F3EE]">
              Награды квестов
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-[#9A968E] font-mono tabular-nums">
            <span>
              всего: <strong className="text-[#F5F3EE] font-semibold">{quests.length}</strong>
            </span>
            <span className="text-white/20">·</span>
            <span>
              изм.: <strong className="text-[#D4A853] font-semibold">{customizedCount}</strong>
            </span>
            <span className="text-white/20">·</span>
            <span>
              предметов:{' '}
              <strong className="text-[#4ADE80] font-semibold">{eligibleItems.length}</strong>
            </span>
          </div>
        </div>

        <Link
          to="/shop"
          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-white/12 bg-[#0B0B0E] text-[11px] font-medium text-[#F5F3EE] hover:border-[#D4A853] transition-colors whitespace-nowrap shrink-0"
        >
          <Gift className="w-3 h-3 text-[#4ADE80]" />
          <span>В магазин</span>
          <ExternalLink className="w-3 h-3 text-[#9A968E]" />
        </Link>
      </div>

      {/* Compact inline toolbar: daily site-coins limit + search & filters */}
      <div className="px-4 py-2.5 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
        <form onSubmit={handleSaveDailyLimit} className="flex flex-wrap items-center gap-1.5">
          <label
            htmlFor="eldoria-site-coins-daily-limit"
            className="text-[11px] font-medium text-[#9A968E] whitespace-nowrap mr-0.5"
          >
            Лимит Е/день:
          </label>
          <input
            id="eldoria-site-coins-daily-limit"
            type="number"
            min={0}
            max={100000}
            step={1}
            value={effectiveDailyLimitDraft}
            onChange={(e) => setDailyLimitDraft(e.target.value)}
            disabled={saveDailyLimitMutation.isPending || !limitSettings}
            className="w-20 h-7 rounded-lg border border-white/[0.12] bg-[#0B0B0E] px-2 text-xs font-mono tabular-nums text-[#D4A853] focus:outline-none focus:border-[#D4A853] disabled:opacity-50"
          />
          <div className="flex items-center gap-1">
            {[0, 30, 50, 100, 250].map((preset) => {
              const active = Number(effectiveDailyLimitDraft) === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDailyLimitDraft(String(preset))}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums border transition-colors whitespace-nowrap cursor-pointer ${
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
          <button
            type="submit"
            disabled={saveDailyLimitMutation.isPending || !limitSettings || !isDailyLimitDirty}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#e1b866] transition-colors disabled:bg-white/[0.06] disabled:text-[#6E6A63] disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-3 h-3" />
            <span>{saveDailyLimitMutation.isPending ? '...' : 'Сохранить'}</span>
          </button>
          {currentDailyLimit !== defaultDailyLimit && (
            <button
              type="button"
              disabled={saveDailyLimitMutation.isPending}
              onClick={() => setDailyLimitDraft(String(defaultDailyLimit))}
              title={`Подставить значение по умолчанию (${defaultDailyLimit})`}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-white/[0.1] bg-[#0B0B0E] text-[10px] text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/[0.2] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{defaultDailyLimit}</span>
            </button>
          )}
          {limitSettings?.updated_by_username && (
            <span className="text-[10px] text-[#6E6A63] whitespace-nowrap">
              ({limitSettings.updated_by_username})
            </span>
          )}
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#68655F] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск квеста, NPC..."
              className="w-full h-7 pl-8 pr-2.5 rounded-lg bg-[#0B0B0E] border border-white/12 text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ['all', `Все`],
                ['core', 'Осн./ежедн.'],
                ['storyline', '12 Печатей'],
                ['customized', `Изм. (${customizedCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterMode(key)}
                className={`h-7 px-2 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  filterMode === key
                    ? 'bg-[#D4A853] border-[#D4A853] text-[#0B0B0E]'
                    : 'bg-[#0B0B0E] border-white/10 text-[#9A968E] hover:text-[#F5F3EE]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {eligibleItems.length === 0 && !questsQuery.isLoading && (
        <div className="bg-[#EAB308]/[0.07] px-4 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px] text-[#FDE68A]">
            <AlertTriangle className="w-3.5 h-3.5 text-[#EAB308] shrink-0" />
            <span>
              Нет предметов с включённым флагом «Награда в Элдории» в управлении магазином.
            </span>
          </div>
          <Link
            to="/shop"
            className="h-6 inline-flex items-center px-2.5 rounded-md bg-[#D4A853] text-[#0B0B0E] text-[11px] font-semibold hover:bg-[#E5BC6B] whitespace-nowrap shrink-0"
          >
            Открыть магазин
          </Link>
        </div>
      )}

      {/* Compact quests list */}
      {questsQuery.isLoading ? (
        <div className="px-4 py-6 text-center text-xs text-[#9A968E]">
          Загрузка списка квестов Элдории...
        </div>
      ) : questsQuery.isError ? (
        <div className="px-4 py-6 text-center text-xs text-[#FCA5A5]">
          Не удалось загрузить квесты Элдории.
        </div>
      ) : filteredQuests.length === 0 ? (
        <div className="px-4 py-6 text-center text-xs text-[#9A968E]">
          По заданному фильтру квесты не найдены.
        </div>
      ) : (
        <div className="divide-y divide-white/[0.06]">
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
                className="px-4 py-2 flex flex-col xl:flex-row xl:items-center justify-between gap-2 hover:bg-white/[0.015] transition-colors"
              >
                {/* Quest info */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-xs font-semibold text-[#F5F3EE] leading-tight">
                      {quest.title}
                    </h3>
                    {quest.storyline_id === 'twelve_seals' && quest.storyline_step !== null && (
                      <span className="px-1.5 py-0.5 rounded bg-[#D4A853]/15 border border-[#D4A853]/35 text-[10px] font-mono leading-none text-[#D4A853]">
                        Гл. {quest.storyline_step}/25
                      </span>
                    )}
                    {quest.repeatable_daily && (
                      <span className="px-1.5 py-0.5 rounded bg-[#3B82F6]/15 border border-[#3B82F6]/35 text-[10px] leading-none text-[#93C5FD]">
                        Ежедн.
                      </span>
                    )}
                    {quest.is_customized && (
                      <span className="px-1.5 py-0.5 rounded bg-[#22C55E]/15 border border-[#22C55E]/35 text-[10px] leading-none text-[#4ADE80]">
                        Изм.
                      </span>
                    )}
                  </div>

                  <p className="mt-0.5 text-[11px] text-[#9A968E] truncate">
                    <span>{quest.npc_name}</span>
                    {' · '}
                    <span>{quest.location_name}</span>
                    {' · '}
                    <span>Ур. {quest.min_level}+</span>
                    {' · '}
                    <span className="font-mono text-[10px] text-[#68655F]">#{quest.quest_id}</span>
                    {quest.updated_by_username && (
                      <span className="text-[10px] text-[#68655F]">
                        {' · '}ред. {quest.updated_by_username}
                      </span>
                    )}
                  </p>

                  {hasIneligibleAssignedItem && (
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-[#FDE68A]">
                      <AlertTriangle className="w-3 h-3 text-[#EAB308] shrink-0" />
                      <span>
                        У «{quest.site_inventory_item_name ?? quest.site_inventory_item_id}»
                        выключен флаг «Награда в Элдории»
                      </span>
                    </p>
                  )}
                </div>

                {/* Compact inline reward controls */}
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0">
                  <label
                    className="inline-flex items-center gap-1.5 h-7 px-2 rounded-lg bg-[#0B0B0E] border border-white/12 focus-within:border-[#D4A853]"
                    title={`Базовая награда: ${quest.default_site_coins} Е`}
                  >
                    <Coins className="w-3 h-3 text-[#D4A853] shrink-0" />
                    <input
                      id={`rpg-coins-${quest.quest_id}`}
                      type="number"
                      min={0}
                      max={10000}
                      step={1}
                      aria-label={`Е-баллы за квест ${quest.title}`}
                      disabled={isBusy}
                      value={draft.site_coins}
                      onChange={(e) => updateDraft(quest, { site_coins: e.target.value })}
                      className="w-14 bg-transparent font-mono text-xs tabular-nums text-[#D4A853] focus:outline-none disabled:opacity-50"
                    />
                    <span className="text-[10px] font-mono text-[#68655F] whitespace-nowrap">
                      /{quest.default_site_coins}
                    </span>
                  </label>

                  <select
                    id={`rpg-item-${quest.quest_id}`}
                    aria-label={`Предмет в инвентарь сайта за квест ${quest.title}`}
                    disabled={isBusy}
                    value={draft.site_inventory_item_id}
                    onChange={(e) =>
                      updateDraft(quest, { site_inventory_item_id: e.target.value })
                    }
                    className="w-full sm:w-56 h-7 px-2 rounded-lg bg-[#0B0B0E] border border-white/12 text-[11px] text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none disabled:opacity-50"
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

                  <button
                    type="button"
                    disabled={isBusy || !isDirty}
                    onClick={() => handleSave(quest)}
                    className="inline-flex items-center justify-center gap-1 h-7 px-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:bg-white/[0.06] disabled:text-[#6E6A63] text-[#0B0B0E] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Save className="w-3 h-3" />
                    <span>{isBusy ? '...' : 'Сохранить'}</span>
                  </button>

                  {quest.is_customized && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleReset(quest)}
                      title="Вернуть стандартные награды квеста"
                      className="inline-flex items-center justify-center h-7 w-7 rounded-lg border border-white/12 text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span className="sr-only">Сбросить награды</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
