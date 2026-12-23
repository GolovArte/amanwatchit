import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crown,
  Dice5,
  MessageSquare,
  Moon,
  RefreshCw,
  ScrollText,
  Sparkles,
  Swords,
  Volume2,
  X,
} from 'lucide-react';
import { resolveCharacterClass } from '../../../idleRpg/classes';
import {
  playCustomAudioTrack,
  playDialogueSceneSfx,
  stopDialogueAudio,
} from '../../../idleRpg/soundEffects';
import { getTalismanById, RPG_TALISMAN_LIST } from '../../../idleRpg/talismans';
import { areQuestPrerequisitesMet } from '../../../idleRpg/quests';
import {
  RPG_STAT_LABELS,
  type ActiveQuestProgressDTO,
  type EnemyDefinition,
  type IdleRpgFatigueSettingsDTO,
  type IdleRpgStateDTO,
  type LocationDefinition,
  type NpcDefinition,
  type QuestCheckOutcomeDTO,
  type QuestCompletionRewardDTO,
  type QuestDefinition,
  type QuestStage,
  type RpgTalismanId,
} from '../../../types';
import type { EldoriaWorldView } from '../useEldoriaWorld';
import { computeCheckSuccessChance, type NpcConversationEntry } from '../idleRpgUiUtils';
import { PixelNpcSprite } from '../PixelSprites';

export interface EvaluatedQuestProgress {
  stage: QuestStage | undefined;
  visitLoc: LocationDefinition | null | undefined;
  needsVisit: boolean;
  talkNpc: NpcDefinition | null;
  talkNpcLoc: LocationDefinition | null | undefined;
  needsTalk: boolean;
  needsKills: boolean;
  needsSkirmish: boolean;
  needsRestToZero: boolean;
  battleLoc: LocationDefinition | null | undefined;
  targetEnemy: EnemyDefinition | null;
  stageReqLoc: LocationDefinition | null | undefined;
  stageNeedsLoc: boolean;
  stageReqNpc: NpcDefinition | null;
  stageReqNpcLoc: LocationDefinition | null | undefined;
  stageNeedsNpc: boolean;
  hasPendingObjectives: boolean;
  choiceLockedByPlace: boolean;
}

export interface QuestsJournalOverlayProps {
  state: IdleRpgStateDTO;
  world: EldoriaWorldView;
  currentLocation: LocationDefinition;
  heroDisplayName: string;
  isBusy: boolean;
  actionsBlockedByFatigue: boolean;
  fatigueSettings: IdleRpgFatigueSettingsDTO;
  questsJournalTab: 'quests' | 'log';
  setQuestsJournalTab: (tab: 'quests' | 'log') => void;
  questJournalFilter: 'active' | 'available' | 'completed';
  setQuestJournalFilter: (filter: 'active' | 'available' | 'completed') => void;
  selectedQuestJournalId: string | null;
  setSelectedQuestJournalId: (id: string | null) => void;
  expandedQuestBlocks: Record<string, boolean>;
  setExpandedQuestBlocks: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  talismanStoryQuests: QuestDefinition[];
  completedStoryCount: number;
  activeStoryQuestDef: QuestDefinition | null;
  nextStoryQuestDef: QuestDefinition | null;
  heldTalismanIds: RpgTalismanId[];
  vaultedTalismanIds: RpgTalismanId[];
  npcHistoryMap: Record<string, NpcConversationEntry[]>;
  latestOutcome: QuestCheckOutcomeDTO | null;
  latestCompletion: QuestCompletionRewardDTO | null;
  evaluateQuestProgress: (
    quest: QuestDefinition,
    aq: ActiveQuestProgressDTO
  ) => EvaluatedQuestProgress;
  onFocus: () => void;
  onClose: () => void;
  onTravelToLocation: (locationId: string, focusNpcId?: string) => void;
  onTalkToNpcAndOpenStage: (npcId: string) => void;
  onRest: () => void;
  onStartQuestSkirmish: (questId: string) => void;
  onOpenStageDialogueForStage: (questId: string, targetNpcId: string | null) => void;
  onOpenStageDialogueForNpc: (questId: string, npcId: string) => void;
  onChooseQuest: (questId: string, choiceId: string) => void;
  onAcceptQuest: (questId: string) => void;
}

export function QuestsJournalOverlay({
  state,
  world,
  currentLocation,
  heroDisplayName,
  isBusy,
  actionsBlockedByFatigue,
  fatigueSettings,
  questsJournalTab,
  setQuestsJournalTab,
  questJournalFilter,
  setQuestJournalFilter,
  selectedQuestJournalId,
  setSelectedQuestJournalId,
  expandedQuestBlocks,
  setExpandedQuestBlocks,
  talismanStoryQuests,
  completedStoryCount,
  activeStoryQuestDef,
  nextStoryQuestDef,
  heldTalismanIds,
  vaultedTalismanIds,
  npcHistoryMap,
  latestOutcome,
  latestCompletion,
  evaluateQuestProgress,
  onFocus,
  onClose,
  onTravelToLocation,
  onTalkToNpcAndOpenStage,
  onRest,
  onStartQuestSkirmish,
  onOpenStageDialogueForStage,
  onOpenStageDialogueForNpc,
  onChooseQuest,
  onAcceptQuest,
}: QuestsJournalOverlayProps) {
  const { hero } = state;

  return (
    <div
      role="dialog"
      aria-label="Задания и журнал"
      onMouseDown={onFocus}
      className="absolute inset-0 z-40 flex flex-col bg-[#141419]/60 backdrop-blur-xl overflow-hidden"
    >
      {/* Header with Quests / Journal Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 bg-[#0B0C11]/45 border-b border-white/[0.08] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {questsJournalTab === 'log' ? (
              <Sparkles className="w-4 h-4 text-[#D4A853] shrink-0" />
            ) : (
              <ScrollText className="w-4 h-4 text-[#D4A853] shrink-0" />
            )}
            <h3 className="font-display text-base sm:text-lg font-semibold text-[#F5F3EE] truncate">
              Задания и журнал
            </h3>
          </div>

          <div
            role="tablist"
            aria-label="Разделы заданий и журнала"
            className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-white/[0.1] bg-[#14141A]/50"
          >
            <button
              type="button"
              role="tab"
              aria-selected={questsJournalTab === 'quests'}
              onClick={() => setQuestsJournalTab('quests')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                questsJournalTab === 'quests'
                  ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                  : 'text-[#B5B0A6] hover:text-[#F5F3EE]'
              }`}
            >
              <ScrollText className="w-3.5 h-3.5" />
              <span>Задания</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  questsJournalTab === 'quests' ? 'text-[#0B0B0E]/80' : 'text-[#8E8A82]'
                }`}
              >
                ({state.active_quests.length})
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={questsJournalTab === 'log'}
              onClick={() => setQuestsJournalTab('log')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                questsJournalTab === 'log'
                  ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                  : 'text-[#B5B0A6] hover:text-[#F5F3EE]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Журнал</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  questsJournalTab === 'log' ? 'text-[#0B0B0E]/80' : 'text-[#8E8A82]'
                }`}
              >
                ({state.recent_log.length})
              </span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.08] cursor-pointer"
          aria-label="Закрыть задания и журнал"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {questsJournalTab === 'quests' ? (
        (() => {
          type QuestSidebarStatus = 'active' | 'available' | 'completed';

          const activeQuestMap = new Map(state.active_quests.map((aq) => [aq.quest_id, aq]));
          const completedSet = new Set([
            ...state.completed_quest_ids,
            ...state.daily_completed_quest_ids,
          ]);

          const catalogEntries: {
            quest: QuestDefinition;
            status: QuestSidebarStatus;
            activeEntry: ActiveQuestProgressDTO | null;
            readyForChoice: boolean;
          }[] = [];

          for (const q of world.quests) {
            const activeEntry = activeQuestMap.get(q.id) ?? null;
            if (activeEntry) {
              const prog = evaluateQuestProgress(q, activeEntry);
              catalogEntries.push({
                quest: q,
                status: 'active',
                activeEntry,
                readyForChoice: !prog.hasPendingObjectives && !prog.choiceLockedByPlace,
              });
              continue;
            }
            if (completedSet.has(q.id)) {
              catalogEntries.push({
                quest: q,
                status: 'completed',
                activeEntry: null,
                readyForChoice: false,
              });
              continue;
            }
            const prereqMet = areQuestPrerequisitesMet(q, completedSet);
            if (prereqMet) {
              catalogEntries.push({
                quest: q,
                status: 'available',
                activeEntry: null,
                readyForChoice: false,
              });
            }
          }

          const statusOrder: Record<QuestSidebarStatus, number> = {
            active: 0,
            available: 1,
            completed: 2,
          };
          catalogEntries.sort((a, b) => {
            if (statusOrder[a.status] !== statusOrder[b.status]) {
              return statusOrder[a.status] - statusOrder[b.status];
            }
            const aRep = a.quest.repeatableDaily ? 1 : 0;
            const bRep = b.quest.repeatableDaily ? 1 : 0;
            if (aRep !== bRep) return aRep - bRep;
            const aStep = a.quest.storylineStep ?? 999;
            const bStep = b.quest.storylineStep ?? 999;
            if (aStep !== bStep) return aStep - bStep;
            return a.quest.minLevel - b.quest.minLevel;
          });

          const activeCount = catalogEntries.filter((e) => e.status === 'active').length;
          const availableCount = catalogEntries.filter((e) => e.status === 'available').length;
          const completedCount = catalogEntries.filter((e) => e.status === 'completed').length;

          const visibleEntries = catalogEntries.filter((e) => e.status === questJournalFilter);

          const effectiveSelectedId =
            selectedQuestJournalId === '__chronicle__'
              ? '__chronicle__'
              : selectedQuestJournalId &&
                  world.quests.some((q) => q.id === selectedQuestJournalId)
                ? selectedQuestJournalId
                : visibleEntries[0]?.quest.id ?? catalogEntries[0]?.quest.id ?? '__chronicle__';

          const selectedQuestDef =
            effectiveSelectedId === '__chronicle__'
              ? null
              : world.getQuestById(effectiveSelectedId) ?? null;

          const renderQuestListButton = (entry: (typeof catalogEntries)[number]) => {
            const { quest, status, readyForChoice } = entry;
            const isSel = effectiveSelectedId === quest.id;
            const npc = world.npcMap[quest.npcId];
            const isNextStory = nextStoryQuestDef?.id === quest.id;
            const levelLocked = status === 'available' && hero.level < quest.minLevel;

            return (
              <button
                key={quest.id}
                type="button"
                onClick={() => setSelectedQuestJournalId(quest.id)}
                className={`w-full flex items-start gap-2.5 px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                  isSel
                    ? 'border-[#D4A853] bg-[#D4A853]/14 text-[#F5F3EE]'
                    : isNextStory
                      ? 'border-[#D4A853]/40 bg-[#1B1810]/50 text-[#F5F3EE] hover:border-[#D4A853]'
                      : 'border-white/[0.07] bg-[#14141A]/45 text-[#B5B0A6] hover:border-white/25 hover:text-[#F5F3EE]'
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {status === 'active' ? (
                    <span
                      className={`inline-flex items-center justify-center w-5 h-5 rounded-md text-[11px] font-bold ${
                        readyForChoice
                          ? 'bg-[#4ADE80] text-[#052E16]'
                          : 'bg-[#D4A853] text-[#0B0B0E]'
                      }`}
                      title={readyForChoice ? 'Готово к выбору' : 'Активное задание'}
                    >
                      {readyForChoice ? '?' : '⚔'}
                    </span>
                  ) : status === 'completed' ? (
                    <span
                      className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#22C55E]/20 border border-[#22C55E]/40 text-[#4ADE80] text-[11px] font-bold"
                      title="Завершено"
                    >
                      ✓
                    </span>
                  ) : (
                    <span
                      className={`inline-flex items-center justify-center w-5 h-5 rounded-md text-[11px] font-bold ${
                        levelLocked
                          ? 'bg-white/[0.06] text-[#7E7B74]'
                          : 'bg-[#D4A853]/20 border border-[#D4A853]/45 text-[#E5BC6B]'
                      }`}
                      title={levelLocked ? `Нужен ур. ${quest.minLevel}` : 'Доступно к принятию'}
                    >
                      !
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold leading-snug truncate">{quest.title}</div>
                  <div className="text-[10px] text-[#8E8A82] truncate mt-0.5">
                    {quest.storylineStep ? `Глава ${quest.storylineStep}/25 · ` : ''}
                    {npc?.name ?? 'Наставник'}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px]">
                    <span className="truncate">
                      {status === 'active' ? (
                        <span className={readyForChoice ? 'text-[#4ADE80]' : 'text-[#E5BC6B]'}>
                          {readyForChoice ? 'Готово к решению' : 'В процессе'}
                        </span>
                      ) : status === 'completed' ? (
                        <span className="text-[#86EFAC]">Завершено</span>
                      ) : levelLocked ? (
                        <span className="text-[#9A968E]">Нужен ур. {quest.minLevel}</span>
                      ) : (
                        <span className="text-[#D4A853]">Доступно</span>
                      )}
                    </span>
                    {quest.repeatableDaily && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#38BDF8]/15 border border-[#38BDF8]/35 text-[9px] font-semibold text-[#7DD3FC] whitespace-nowrap leading-none">
                        <RefreshCw className="w-2.5 h-2.5 shrink-0" />
                        Повторяемое
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          };

          return (
            <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
              {/* LEFT SIDEBAR: Vertical Quest List with Independent Scroll (Matches NPC & Shop) */}
              <aside
                aria-label="Список заданий"
                className="w-full sm:w-[300px] shrink-0 max-h-[195px] sm:max-h-none border-b sm:border-b-0 sm:border-r border-white/[0.08] bg-[#0D0E14]/38 flex flex-col overflow-hidden"
              >
                {/* Filter Strip */}
                <div className="px-2.5 py-2 border-b border-white/[0.06] space-y-1.5 shrink-0">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#8E8A82] px-1">
                    <span>Задания</span>
                    <span className="font-mono tabular-nums">
                      {visibleEntries.length} / {catalogEntries.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ['active', `Взятые`, activeCount],
                        ['available', `Доступные`, availableCount],
                        ['completed', `Готовые`, completedCount],
                      ] as const
                    ).map(([key, label, count]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setQuestJournalFilter(key)}
                        className={`px-1.5 py-1.5 rounded text-[10px] font-medium text-center transition-colors truncate cursor-pointer flex items-center justify-center gap-1 ${
                          questJournalFilter === key
                            ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                            : 'bg-white/[0.04] text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.08]'
                        }`}
                      >
                        <span className="truncate">{label}</span>
                        <span
                          className={`font-mono text-[10px] tabular-nums shrink-0 ${
                            questJournalFilter === key ? 'text-[#0B0B0E]/80' : 'text-[#8E8A82]'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Independently Scrollable Quest List */}
                <div className="flex-1 overflow-y-auto overscroll-contain p-2 space-y-1.5">
                  {/* Pinned Storyline Chronicle Overview */}
                  <button
                    type="button"
                    onClick={() => setSelectedQuestJournalId('__chronicle__')}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                      effectiveSelectedId === '__chronicle__'
                        ? 'border-[#D4A853] bg-[#D4A853]/16 text-[#F5F3EE]'
                        : 'border-[#D4A853]/30 bg-[#171510]/50 text-[#E5BC6B] hover:border-[#D4A853]/70'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-lg bg-[#0B0B0E]/85 border border-[#D4A853]/35 flex items-center justify-center shrink-0">
                      <Crown className="w-3.5 h-3.5 text-[#D4A853]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate">Хроника Печатей</div>
                      <div className="text-[10px] font-mono tabular-nums text-[#B8B4AA] truncate">
                        {completedStoryCount}/25 глав · {vaultedTalismanIds.length}/12 сейф
                      </div>
                    </div>
                  </button>

                  {visibleEntries.length === 0 ? (
                    <p className="text-[11px] text-[#7E7B74] text-center py-4 px-2">
                      В этой категории пока нет заданий.
                    </p>
                  ) : questJournalFilter === 'available' ? (
                    (() => {
                      const regularAvailable = visibleEntries.filter(
                        (e) => !e.quest.repeatableDaily
                      );
                      const repeatableAvailable = visibleEntries.filter((e) =>
                        Boolean(e.quest.repeatableDaily)
                      );
                      return (
                        <>
                          {regularAvailable.length > 0 && (
                            <div className="space-y-1.5">
                              {repeatableAvailable.length > 0 && (
                                <div className="flex items-center justify-between px-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#9A968E]">
                                  <span>Обычные и сюжетные</span>
                                  <span className="font-mono tabular-nums">
                                    {regularAvailable.length}
                                  </span>
                                </div>
                              )}
                              {regularAvailable.map(renderQuestListButton)}
                            </div>
                          )}
                          {repeatableAvailable.length > 0 && (
                            <div
                              className={
                                regularAvailable.length > 0
                                  ? 'pt-2.5 mt-1 border-t border-[#38BDF8]/20 space-y-1.5'
                                  : 'space-y-1.5'
                              }
                            >
                              <div className="flex items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-wide text-[#7DD3FC]">
                                <span className="inline-flex items-center gap-1">
                                  <RefreshCw className="w-3 h-3 shrink-0" />
                                  Повторяемые и ежедневные
                                </span>
                                <span className="font-mono tabular-nums">
                                  {repeatableAvailable.length}
                                </span>
                              </div>
                              {repeatableAvailable.map(renderQuestListButton)}
                            </div>
                          )}
                        </>
                      );
                    })()
                  ) : (
                    visibleEntries.map(renderQuestListButton)
                  )}
                </div>
              </aside>

              {/* RIGHT MAIN PANE: Quest Details, Live Choices, History & Branch Ancestors */}
              <div className="relative flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-[#12131A]/25">
                <section className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
                  {!selectedQuestDef ? (
                    /* CHRONICLE OF THE 12 SEALS OVERVIEW */
                    <div className="space-y-4">
                      <div className="rounded-xl border border-[#D4A853]/35 bg-[#161720]/45 p-4 sm:p-5 space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Crown className="w-4 h-4 text-[#D4A853] shrink-0" />
                            <h3 className="font-display text-lg font-semibold text-[#F5F3EE]">
                              Хроника Двенадцати Печатей
                            </h3>
                          </div>
                          <span className="font-mono text-xs tabular-nums text-[#E5BC6B]">
                            {completedStoryCount}/25 глав · {vaultedTalismanIds.length}/12 в
                            Хранилище
                          </span>
                        </div>

                        {/* 12 Zodiac Seals Vault Strip */}
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                          {RPG_TALISMAN_LIST.map((tal) => {
                            const isHeld = heldTalismanIds.includes(tal.id);
                            const isVaulted = vaultedTalismanIds.includes(tal.id);
                            return (
                              <div
                                key={tal.id}
                                title={`${tal.name} (${tal.powerName})\nБафф: ${tal.buffSummary}\n${tal.lore}`}
                                className={`rounded-lg border px-2 py-1.5 text-center transition-colors ${
                                  isHeld
                                    ? 'border-[#FBBF24] bg-[#29200E]/60 text-[#FDE68A] shadow-[0_0_12px_rgba(251,191,36,0.22)]'
                                    : isVaulted
                                      ? 'border-[#22C55E]/40 bg-[#0F2017]/55 text-[#86EFAC]'
                                      : 'border-white/[0.07] bg-[#0D0E14]/45 text-[#6E6B64]'
                                }`}
                              >
                                <div className="text-[11px] font-semibold truncate">
                                  {isHeld ? '✦ ' : isVaulted ? '✓ ' : ''}
                                  {tal.animal}
                                </div>
                                <div className="text-[9px] truncate opacity-80">
                                  {isHeld
                                    ? 'Бафф!'
                                    : isVaulted
                                      ? 'В сейфе'
                                      : `Печать #${tal.order}`}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Next Storyline Chapter Guide */}
                        {completedStoryCount >= talismanStoryQuests.length ? (
                          <div className="rounded-xl border border-[#22C55E]/35 bg-[#102018] px-3.5 py-2.5 text-xs text-[#BBF7D0]">
                            Сюжетная линия пройдена! Пепельный Император Шэнь снова превращён в
                            каменную статую, а все 12 Печатей Зверей запечатаны в Хранилище
                            Элдории.
                          </div>
                        ) : activeStoryQuestDef ? (
                          <div className="rounded-xl border border-[#D4A853]/30 bg-[#1B1810] px-3.5 py-2.5 text-xs text-[#F5E0A8] flex flex-wrap items-center justify-between gap-2">
                            <span>
                              Активна глава {activeStoryQuestDef.storylineStep}/25:{' '}
                              <strong>{activeStoryQuestDef.title}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedQuestJournalId(activeStoryQuestDef.id)}
                              className="px-2.5 py-1 rounded-md bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-[11px] font-semibold cursor-pointer"
                            >
                              Открыть главу
                            </button>
                          </div>
                        ) : nextStoryQuestDef ? (
                          (() => {
                            const nextNpc = world.npcMap[nextStoryQuestDef.npcId];
                            const nextLoc = world.getLocationByIdStrict(
                              nextStoryQuestDef.locationId
                            );
                            const inSameLoc = currentLocation.id === nextStoryQuestDef.locationId;
                            const locLevelLocked = nextLoc ? hero.level < nextLoc.minLevel : false;
                            const questLevelLocked = hero.level < nextStoryQuestDef.minLevel;

                            return (
                              <div className="rounded-xl border border-white/[0.09] bg-[#0F1016] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                                <div className="space-y-0.5 min-w-0">
                                  <div className="text-[#E5BC6B] font-semibold">
                                    Следующая глава ({nextStoryQuestDef.storylineStep}/25):{' '}
                                    {nextStoryQuestDef.title}
                                  </div>
                                  <div className="text-[#9A968E]">
                                    Квестодатель:{' '}
                                    <span className="text-[#D8D3C8]">
                                      {nextNpc?.name ?? 'Наставник'}
                                    </span>{' '}
                                    · <span>{nextLoc?.name ?? ''}</span>
                                    {questLevelLocked
                                      ? ` · Требуется ур. ${nextStoryQuestDef.minLevel}`
                                      : ''}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedQuestJournalId(nextStoryQuestDef.id)
                                    }
                                    className="px-2.5 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs text-[#F5F3EE] cursor-pointer"
                                  >
                                    Подробнее
                                  </button>
                                  {inSameLoc ? (
                                    <button
                                      type="button"
                                      disabled={isBusy || actionsBlockedByFatigue}
                                      onClick={() =>
                                        onTalkToNpcAndOpenStage(nextStoryQuestDef.npcId)
                                      }
                                      className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                                    >
                                      К {nextNpc?.name ?? 'NPC'}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={
                                        isBusy ||
                                        locLevelLocked ||
                                        hero.is_sleeping ||
                                        (nextLoc?.type === 'hostile' && hero.is_exhausted)
                                      }
                                      onClick={() =>
                                        onTravelToLocation(
                                          nextStoryQuestDef.locationId,
                                          nextStoryQuestDef.npcId
                                        )
                                      }
                                      className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                                    >
                                      {locLevelLocked && nextLoc
                                        ? `Нужен ур. ${nextLoc.minLevel}`
                                        : `В «${nextLoc?.name ?? 'город'}»`}
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })()
                        ) : null}
                      </div>

                      {/* Storyline Chapters Timeline */}
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold text-[#C7C2B8]">
                          Главы сюжетной ветки ({completedStoryCount}/{talismanStoryQuests.length})
                        </h4>
                        <div className="space-y-1.5">
                          {talismanStoryQuests.map((sq) => {
                            const isDone = completedSet.has(sq.id);
                            const isAct = activeQuestMap.has(sq.id);
                            const isAvail =
                              !isDone && !isAct && areQuestPrerequisitesMet(sq, completedSet);
                            const unlocked = isDone || isAct || isAvail;
                            return (
                              <button
                                key={sq.id}
                                type="button"
                                disabled={!unlocked}
                                onClick={() => setSelectedQuestJournalId(sq.id)}
                                className={`w-full rounded-xl border px-3 py-2.5 text-left flex items-center justify-between gap-3 transition-colors ${
                                  unlocked
                                    ? 'border-white/[0.08] bg-[#161720] hover:border-[#D4A853]/55 cursor-pointer'
                                    : 'border-white/[0.04] bg-[#0F1016]/60 opacity-50 cursor-not-allowed'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-[#F5F3EE] truncate">
                                    Глава {sq.storylineStep}: {unlocked ? sq.title : '???'}
                                  </div>
                                  {unlocked && (
                                    <p className="text-[11px] text-[#9A968E] truncate mt-0.5">
                                      {sq.summary}
                                    </p>
                                  )}
                                </div>
                                <span
                                  className={`text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                                    isDone
                                      ? 'text-[#4ADE80]'
                                      : isAct
                                        ? 'text-[#FBBF24]'
                                        : isAvail
                                          ? 'text-[#E5BC6B]'
                                          : 'text-[#6E6B64]'
                                  }`}
                                >
                                  {isDone
                                    ? '✓ Пройдено'
                                    : isAct
                                      ? 'Активно'
                                      : isAvail
                                        ? 'Доступно'
                                        : 'Закрыто'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : (
                    (() => {
                      /* SELECTED QUEST FULL DETAILS, ACTIVE EXECUTION, HISTORY & BRANCH LINEAGE */
                      const quest = selectedQuestDef;
                      const aq = activeQuestMap.get(quest.id) ?? null;
                      const isDonePermanent = state.completed_quest_ids.includes(quest.id);
                      const isDoneToday = state.daily_completed_quest_ids.includes(quest.id);
                      const isDone = isDonePermanent || isDoneToday;
                      const questNpc = world.npcMap[quest.npcId];
                      const questLoc = world.getLocationByIdStrict(quest.locationId);
                      const questNpcEquip = questNpc
                        ? world.getEquipmentByIds(questNpc.equippedIds)
                        : [];
                      const questNpcClass = resolveCharacterClass(questNpcEquip);
                      const levelLocked = hero.level < quest.minLevel;
                      const inQuestNpcLoc = currentLocation.id === quest.locationId;
                      const grantTal = quest.grantsTalismanId
                        ? getTalismanById(quest.grantsTalismanId)
                        : null;
                      const submitTal = quest.submitsTalismanId
                        ? getTalismanById(quest.submitsTalismanId)
                        : null;
                      const effSiteReward = state.quest_rewards?.[quest.id];
                      const displaySiteCoins = effSiteReward
                        ? effSiteReward.site_coins
                        : quest.rewards.siteCoins;
                      const displaySiteItemName = effSiteReward
                        ? effSiteReward.site_inventory_item_name
                        : quest.rewards.siteInventoryItemId
                          ? 'Реликвия на сайт'
                          : null;
                      const prog = aq ? evaluateQuestProgress(quest, aq) : null;

                      // Walk backward through prerequisiteQuestId to build the branch history
                      const branchAncestors: QuestDefinition[] = [];
                      const visitedAncestors = new Set<string>([quest.id]);
                      let cursorId = quest.prerequisiteQuestId;
                      while (cursorId && !visitedAncestors.has(cursorId)) {
                        visitedAncestors.add(cursorId);
                        const prevQ = world.getQuestById(cursorId);
                        if (!prevQ) break;
                        branchAncestors.unshift(prevQ);
                        cursorId = prevQ.prerequisiteQuestId;
                      }

                      // Find immediate follow-up quests in the same branch
                      const nextBranchQuests = world.quests.filter(
                        (q) => q.prerequisiteQuestId === quest.id
                      );

                      // Build quest story & dialogue history (intro + stages + recorded hero choices)
                      const recordedQuestEntries = (npcHistoryMap[quest.npcId] ?? []).filter(
                        (entry) => entry.questTitle === quest.title
                      );

                      const storyStagesToShow: {
                        stageId: string;
                        title: string;
                        narrative: string;
                        dialogue: readonly {
                          speaker: string;
                          speakerRole?: 'npc' | 'hero' | 'villain' | 'narrator';
                          text: string;
                          audioUrl?: string;
                        }[];
                      }[] = [];

                      if (isDone) {
                        for (const st of Object.values(quest.stages)) {
                          storyStagesToShow.push({
                            stageId: st.id,
                            title: st.title,
                            narrative: st.narrative,
                            dialogue: st.dialogue ?? [],
                          });
                        }
                      } else if (aq) {
                        const initStage = quest.stages[quest.initialStageId];
                        if (initStage && initStage.id !== aq.stage_id) {
                          storyStagesToShow.push({
                            stageId: initStage.id,
                            title: initStage.title,
                            narrative: initStage.narrative,
                            dialogue: initStage.dialogue ?? [],
                          });
                        }
                      } else {
                        const initStage = quest.stages[quest.initialStageId];
                        if (initStage) {
                          storyStagesToShow.push({
                            stageId: initStage.id,
                            title: initStage.title,
                            narrative: initStage.narrative,
                            dialogue: initStage.dialogue ?? [],
                          });
                        }
                      }

                      const hasQuestHistoryBlock =
                        (quest.introDialogue && quest.introDialogue.length > 0) ||
                        storyStagesToShow.length > 0 ||
                        recordedQuestEntries.length > 0;

                      const hasStageNarrativeOrDialogue = Boolean(
                        aq &&
                          prog &&
                          !prog.hasPendingObjectives &&
                          prog.stage &&
                          (prog.stage.narrative ||
                            (prog.stage.dialogue && prog.stage.dialogue.length > 0))
                      );

                      const isBlockExpanded = (blockId: string) => {
                        const key = `${quest.id}:${blockId}`;
                        return expandedQuestBlocks[key] ?? blockId === 'overview';
                      };
                      const toggleQuestBlock = (blockId: string) => {
                        const key = `${quest.id}:${blockId}`;
                        const currentlyExpanded =
                          expandedQuestBlocks[key] ?? blockId === 'overview';
                        setExpandedQuestBlocks((prev) => ({
                          ...prev,
                          [key]: !currentlyExpanded,
                        }));
                      };

                      return (
                        <>
                          {/* Top Pinned Quest Title + Goal / Progress / Available Decisions */}
                          <div className="rounded-xl border border-[#D4A853]/35 bg-[#161720]/45 p-4 space-y-3">
                            <div className="flex items-start gap-3">
                              {questNpc && (
                                <div className="w-12 h-12 rounded-xl border border-white/12 bg-[#0B0C11]/55 flex items-end justify-center p-1 shrink-0">
                                  <PixelNpcSprite
                                    spriteKey={questNpc.spriteKey}
                                    name={questNpc.name}
                                    fallbackClassId={questNpcClass.id}
                                    fallbackGender={questNpc.gender}
                                    className="w-10 h-10"
                                  />
                                </div>
                              )}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                    <span className="text-[#D4A853] font-medium">
                                      {questNpc?.name ?? 'Наставник'}
                                    </span>
                                    {questLoc && (
                                      <>
                                        <span className="text-white/20">·</span>
                                        <span className="text-[#9A968E]">{questLoc.name}</span>
                                      </>
                                    )}
                                    {quest.storylineStep && (
                                      <>
                                        <span className="text-white/20">·</span>
                                        <span className="text-[#E5BC6B] font-mono">
                                          Глава {quest.storylineStep}/25
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {quest.repeatableDaily && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#38BDF8]/15 border border-[#38BDF8]/35 text-[10px] font-semibold text-[#7DD3FC] whitespace-nowrap">
                                        <RefreshCw className="w-2.5 h-2.5 shrink-0" />
                                        Повторяемое
                                      </span>
                                    )}
                                    <span
                                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                                        aq
                                          ? 'bg-[#D4A853]/20 border border-[#D4A853]/45 text-[#F5E0A8]'
                                          : isDone
                                            ? 'bg-[#22C55E]/15 border border-[#22C55E]/40 text-[#86EFAC]'
                                            : 'bg-white/[0.06] border border-white/12 text-[#C7C2B8]'
                                      }`}
                                    >
                                      {aq
                                        ? 'Активно'
                                        : isDone
                                          ? 'Завершено'
                                          : levelLocked
                                            ? `Нужен ур. ${quest.minLevel}`
                                            : 'Доступно'}
                                    </span>
                                  </div>
                                </div>
                                <h3 className="font-display text-base sm:text-lg font-semibold text-[#F5F3EE] leading-snug">
                                  {quest.title}
                                </h3>
                              </div>
                            </div>

                            {/* Always-Visible Goal, Progress & Decision (when active) */}
                            {aq && prog && (
                              <div className="pt-3 border-t border-white/[0.08] space-y-3">
                                {prog.hasPendingObjectives ? (
                                  <div className="space-y-2.5">
                                    <h4 className="text-xs font-semibold text-[#E5BC6B]">
                                      Цель и прогресс
                                    </h4>
                                    {prog.needsVisit && prog.visitLoc && (
                                      <div className="rounded-xl border border-[#38BDF8]/35 bg-[#101924]/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                        <div className="text-xs text-[#BAE6FD]">
                                          <span className="font-semibold text-[#7DD3FC]">
                                            Цель путешествия:
                                          </span>{' '}
                                          посетите локацию «{prog.visitLoc.name}»
                                        </div>
                                        <button
                                          type="button"
                                          disabled={
                                            isBusy ||
                                            hero.level < prog.visitLoc.minLevel ||
                                            hero.is_sleeping ||
                                            (prog.visitLoc.type === 'hostile' && hero.is_exhausted)
                                          }
                                          onClick={() => onTravelToLocation(prog.visitLoc!.id)}
                                          className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                                        >
                                          {hero.level < prog.visitLoc.minLevel
                                            ? `Нужен ур. ${prog.visitLoc.minLevel}`
                                            : `Отправиться в «${prog.visitLoc.name}»`}
                                        </button>
                                      </div>
                                    )}

                                    {prog.needsTalk && prog.talkNpc && (
                                      <div className="rounded-xl border border-[#D4A853]/35 bg-[#1C1810]/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                        <div className="text-xs text-[#F5E0A8]">
                                          <span className="font-semibold text-[#E5BC6B]">
                                            Цель диалога:
                                          </span>{' '}
                                          поговорите с {prog.talkNpc.name}
                                          {prog.talkNpcLoc ? ` («${prog.talkNpcLoc.name}»)` : ''}
                                        </div>
                                        {currentLocation.id === prog.talkNpc.locationId ? (
                                          <button
                                            type="button"
                                            disabled={isBusy || actionsBlockedByFatigue}
                                            onClick={() =>
                                              onTalkToNpcAndOpenStage(prog.talkNpc!.id)
                                            }
                                            className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                                          >
                                            Поговорить с {prog.talkNpc.name}
                                          </button>
                                        ) : prog.talkNpcLoc ? (
                                          <button
                                            type="button"
                                            disabled={
                                              isBusy ||
                                              hero.level < prog.talkNpcLoc.minLevel ||
                                              hero.is_sleeping ||
                                              (prog.talkNpcLoc.type === 'hostile' &&
                                                hero.is_exhausted)
                                            }
                                            onClick={() =>
                                              onTravelToLocation(
                                                prog.talkNpcLoc!.id,
                                                prog.talkNpc!.id
                                              )
                                            }
                                            className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                                          >
                                            {hero.level < prog.talkNpcLoc.minLevel
                                              ? `Нужен ур. ${prog.talkNpcLoc.minLevel}`
                                              : `Отправиться в «${prog.talkNpcLoc.name}»`}
                                          </button>
                                        ) : null}
                                      </div>
                                    )}

                                    {prog.needsKills && (
                                      <div className="rounded-xl border border-[#FB923C]/35 bg-[#1D1510]/50 p-3 space-y-2">
                                        <div className="flex items-center justify-between text-xs gap-2">
                                          <span className="text-[#FDBA74] font-medium">
                                            {prog.targetEnemy
                                              ? `Победите «${prog.targetEnemy.name}»${
                                                  prog.battleLoc
                                                    ? ` в «${prog.battleLoc.name}»`
                                                    : ''
                                                }`
                                              : `Победите врагов в «${
                                                  prog.battleLoc?.name ?? 'боевой зоне'
                                                }»`}
                                          </span>
                                          <span className="font-mono font-semibold tabular-nums text-[#F5F3EE] shrink-0">
                                            {aq.kills_done} / {aq.kills_required}
                                          </span>
                                        </div>
                                        <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                                          <div
                                            className="h-full bg-[#FB923C] transition-[width] duration-300"
                                            style={{
                                              width: `${Math.min(
                                                100,
                                                Math.round(
                                                  (aq.kills_done / aq.kills_required) * 100
                                                )
                                              )}%`,
                                            }}
                                          />
                                        </div>
                                        {prog.battleLoc &&
                                          currentLocation.id !== prog.battleLoc.id && (
                                            <button
                                              type="button"
                                              disabled={
                                                isBusy ||
                                                hero.level < prog.battleLoc.minLevel ||
                                                hero.is_sleeping ||
                                                (prog.battleLoc.type === 'hostile' &&
                                                  hero.is_exhausted)
                                              }
                                              onClick={() => onTravelToLocation(prog.battleLoc!.id)}
                                              className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold cursor-pointer"
                                            >
                                              Отправиться в «{prog.battleLoc.name}»
                                            </button>
                                          )}
                                        {prog.battleLoc &&
                                          currentLocation.id === prog.battleLoc.id && (
                                            <p className="text-xs text-[#C7C2B8]">
                                              Автобой уже идёт! Дождитесь{' '}
                                              {aq.kills_required - aq.kills_done} побед или нажмите
                                              «Обновить» на сцене.
                                            </p>
                                          )}
                                      </div>
                                    )}
                                    {prog.needsRestToZero && (
                                      <div className="rounded-xl border border-[#818CF8]/40 bg-[#131526]/80 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                        <div className="space-y-1 flex-1">
                                          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#C7D2FE]">
                                            <span>Отдохните до 0 усталости</span>
                                            <span className="font-mono tabular-nums text-[#E0E7FF]">
                                              {hero.fatigue} / {hero.max_fatigue} уст.
                                            </span>
                                          </div>
                                          <p className="text-[11px] text-[#B7C0E6] leading-snug">
                                            Выспитесь в мирном городе или замке (либо выпейте
                                            припасы), чтобы снять всю усталость и поговорить с
                                            Маней.
                                          </p>
                                        </div>
                                        {hero.is_sleeping ? (
                                          <span className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#818CF8]/20 border border-[#818CF8]/40 text-[#C7D2FE] text-xs font-semibold whitespace-nowrap shrink-0">
                                            <Moon className="w-3.5 h-3.5" />
                                            <span>Герой отдыхает</span>
                                          </span>
                                        ) : currentLocation.type === 'peaceful' ? (
                                          <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={onRest}
                                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#818CF8] hover:bg-[#6366F1] disabled:opacity-40 text-[#0B0B0E] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                                          >
                                            <Moon className="w-3.5 h-3.5" />
                                            <span>Лечь спать</span>
                                          </button>
                                        ) : (
                                          <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={() => onTravelToLocation('oakshield_citadel')}
                                            className="px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                                          >
                                            В «Дубовый Щит»
                                          </button>
                                        )}
                                      </div>
                                    )}
                                    {prog.needsSkirmish && quest.skirmishChallenge && (
                                      <div className="rounded-xl border border-[#D4A853]/45 bg-[#1D1710]/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                        <div className="space-y-1 flex-1">
                                          <div className="text-xs font-semibold text-[#FDE68A]">
                                            Испытание стычки: «{quest.skirmishChallenge.title}»
                                          </div>
                                          <p className="text-[11px] text-[#CFCAC0] leading-snug">
                                            Одолейте {quest.skirmishChallenge.waveEnemyIds.length}{' '}
                                            фиксированных раунда в сюжетной стычке.
                                          </p>
                                        </div>
                                        <button
                                          type="button"
                                          disabled={isBusy || hero.is_sleeping}
                                          onClick={() => onStartQuestSkirmish(quest.id)}
                                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                                        >
                                          <Swords className="w-3.5 h-3.5" />
                                          <span>Начать стычку</span>
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                ) : prog.stage ? (
                                  <div className="space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm">
                                        <span className="font-semibold text-[#FDE68A]">
                                          Решение:
                                        </span>
                                        <span className="text-[#E5E2DC]">{prog.stage.title}</span>
                                      </div>
                                      {fatigueSettings.quest_cost > 0 && (
                                        <span className="text-xs text-[#ABA69C]">
                                          Завершение:{' '}
                                          <span className="font-mono text-[#38BDF8]">
                                            +{fatigueSettings.quest_cost} уст.
                                          </span>
                                        </span>
                                      )}
                                    </div>

                                    {prog.choiceLockedByPlace && (
                                      <div className="rounded-xl border border-[#F59E0B]/45 bg-[#241B0E] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs sm:text-sm text-[#FDE68A]">
                                        <span>
                                          {prog.stageNeedsLoc && prog.stageReqLoc
                                            ? `Чтобы сделать выбор на этом этапе, отправляйтесь в локацию «${prog.stageReqLoc.name}».`
                                            : prog.stageNeedsNpc && prog.stageReqNpc
                                              ? `Чтобы сделать выбор, найдите ${prog.stageReqNpc.name}${
                                                  prog.stageReqNpcLoc
                                                    ? ` в «${prog.stageReqNpcLoc.name}»`
                                                    : ''
                                                }.`
                                              : 'Перейдите в нужную локацию для выбора.'}
                                        </span>
                                        {(prog.stageNeedsLoc
                                          ? prog.stageReqLoc
                                          : prog.stageReqNpcLoc) && (
                                          <button
                                            type="button"
                                            disabled={
                                              isBusy ||
                                              hero.level <
                                                ((prog.stageNeedsLoc
                                                  ? prog.stageReqLoc
                                                  : prog.stageReqNpcLoc)?.minLevel ?? 1) ||
                                              hero.is_sleeping ||
                                              ((prog.stageNeedsLoc
                                                ? prog.stageReqLoc
                                                : prog.stageReqNpcLoc)?.type === 'hostile' &&
                                                hero.is_exhausted)
                                            }
                                            onClick={() => {
                                              const target = prog.stageNeedsLoc
                                                ? prog.stageReqLoc
                                                : prog.stageReqNpcLoc;
                                              if (!target) return;
                                              onTravelToLocation(
                                                target.id,
                                                prog.stageNeedsNpc && prog.stageReqNpc
                                                  ? prog.stageReqNpc.id
                                                  : undefined
                                              );
                                            }}
                                            className="px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                                          >
                                            Отправиться
                                          </button>
                                        )}
                                      </div>
                                    )}

                                    {prog.stage.dialogue && prog.stage.dialogue.length > 0 ? (
                                      <button
                                        type="button"
                                        disabled={
                                          isBusy ||
                                          actionsBlockedByFatigue ||
                                          prog.choiceLockedByPlace
                                        }
                                        onClick={() => {
                                          stopDialogueAudio();
                                          playDialogueSceneSfx();
                                          const targetNpcId =
                                            prog.stage?.requiredNpcId ??
                                            (!prog.stage?.requiredLocationId ? quest.npcId : null);
                                          onOpenStageDialogueForStage(quest.id, targetNpcId);
                                        }}
                                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 text-[#0B0B0E] text-xs sm:text-sm font-bold shadow-[0_4px_14px_rgba(212,168,83,0.28)] transition-colors cursor-pointer"
                                      >
                                        <MessageSquare className="w-4 h-4 shrink-0" />
                                        <span>Перейти к диалогу на сцене</span>
                                      </button>
                                    ) : (
                                      <div className="space-y-2">
                                        {prog.stage.choices.map((choice, choiceIdx) => {
                                          const calc = choice.check
                                            ? computeCheckSuccessChance(
                                                choice.check,
                                                hero.stats,
                                                hero.class_id
                                              )
                                            : null;

                                          return (
                                            <button
                                              key={choice.id}
                                              type="button"
                                              disabled={
                                                isBusy ||
                                                actionsBlockedByFatigue ||
                                                prog.choiceLockedByPlace
                                              }
                                              onClick={() => onChooseQuest(quest.id, choice.id)}
                                              className="group w-full text-left rounded-xl border-2 border-[#D4A853]/70 hover:border-[#FBBF24] bg-gradient-to-r from-[#282114] via-[#221C13] to-[#1B1813] hover:from-[#362C19] hover:to-[#282216] p-3 transition-all duration-150 shadow-[0_4px_14px_rgba(0,0,0,0.45)] hover:shadow-[0_6px_18px_rgba(212,168,83,0.24)] hover:-translate-y-0.5 cursor-pointer disabled:opacity-45 disabled:hover:translate-y-0"
                                            >
                                              <div className="flex items-start gap-2.5">
                                                <span className="mt-0.5 inline-flex items-center justify-center w-6 h-6 rounded-md bg-[#D4A853] group-hover:bg-[#FBBF24] text-[#0B0B0E] font-mono text-xs font-extrabold shrink-0 transition-colors">
                                                  {choiceIdx + 1}
                                                </span>
                                                <div className="min-w-0 flex-1 space-y-1">
                                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <span className="text-sm font-bold text-[#FFFDF7] group-hover:text-[#FDE68A] leading-snug transition-colors">
                                                      {choice.label}
                                                    </span>
                                                    {calc && choice.check ? (
                                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#0B0B0E]/85 border border-white/15 font-mono text-xs font-semibold tabular-nums">
                                                        <Dice5 className="w-3.5 h-3.5 text-[#FBBF24]" />
                                                        <span
                                                          className={
                                                            calc.chancePct >= 70
                                                              ? 'text-[#4ADE80]'
                                                              : calc.chancePct >= 45
                                                                ? 'text-[#FBBF24]'
                                                                : 'text-[#FCA5A5]'
                                                          }
                                                        >
                                                          Шанс {calc.chancePct}%
                                                        </span>
                                                      </span>
                                                    ) : (
                                                      <span className="px-2 py-0.5 rounded-md bg-[#0E261A] border border-[#4ADE80]/35 text-[11px] font-semibold text-[#86EFAC]">
                                                        Без риска
                                                      </span>
                                                    )}
                                                  </div>
                                                  <p className="text-xs text-[#E3DCCD] leading-relaxed">
                                                    {choice.description}
                                                  </p>
                                                  {calc && choice.check && (
                                                    <p className="text-[11px] font-mono text-[#CFC8B9]">
                                                      Модификатор: +{calc.statBonus} (
                                                      {RPG_STAT_LABELS[choice.check.stat]})
                                                      {calc.classBonus > 0
                                                        ? ` +${calc.classBonus} (класс «${hero.class_info.name}»)`
                                                        : ''}{' '}
                                                      против DC {choice.check.dc}
                                                    </p>
                                                  )}
                                                </div>
                                              </div>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                ) : null}
                              </div>
                            )}

                            {/* Primary Action for Inactive Quest or Open Scene Dialogue */}
                            {!aq && !isDone ? (
                              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
                                {inQuestNpcLoc ? (
                                  <button
                                    type="button"
                                    disabled={isBusy || levelLocked || actionsBlockedByFatigue}
                                    onClick={() => onAcceptQuest(quest.id)}
                                    className="px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold cursor-pointer"
                                  >
                                    {levelLocked
                                      ? `Нужен ур. ${quest.minLevel}`
                                      : 'Принять задание'}
                                  </button>
                                ) : questLoc ? (
                                  <button
                                    type="button"
                                    disabled={
                                      isBusy ||
                                      hero.level < questLoc.minLevel ||
                                      hero.is_sleeping ||
                                      (questLoc.type === 'hostile' && hero.is_exhausted)
                                    }
                                    onClick={() => onTravelToLocation(questLoc.id, quest.npcId)}
                                    className="px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold cursor-pointer"
                                  >
                                    {hero.level < questLoc.minLevel
                                      ? `Локация с ур. ${questLoc.minLevel}`
                                      : `Отправиться в «${questLoc.name}» к ${questNpc?.name ?? 'NPC'}`}
                                  </button>
                                ) : null}
                              </div>
                            ) : aq && inQuestNpcLoc ? (
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => onOpenStageDialogueForNpc(quest.id, quest.npcId)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-[#F5F3EE] cursor-pointer"
                                >
                                  <MessageSquare className="w-3.5 h-3.5 text-[#D4A853]" />
                                  <span>Открыть диалог в сцене</span>
                                </button>
                              </div>
                            ) : null}
                          </div>

                          {/* Latest Choice Outcome Banner */}
                          {aq && latestOutcome && !latestCompletion && (
                            <div
                              className={`rounded-xl border px-4 py-3 text-xs sm:text-sm space-y-1 ${
                                latestOutcome.passed
                                  ? 'border-[#22C55E]/40 bg-[#102018] text-[#DCFCE7]'
                                  : 'border-[#F59E0B]/45 bg-[#231A0F] text-[#FDE68A]'
                              }`}
                            >
                              <p className="font-semibold">
                                {latestOutcome.choice_label} ·{' '}
                                {latestOutcome.passed ? 'Успех!' : 'Испытание провалено'}
                              </p>
                              {latestOutcome.roll !== null && (
                                <p className="font-mono text-xs opacity-90">
                                  d20 ({latestOutcome.roll}) +{' '}
                                  {RPG_STAT_LABELS[latestOutcome.stat!]} ({latestOutcome.stat_bonus}
                                  )
                                  {latestOutcome.class_bonus
                                    ? ` + класс (${latestOutcome.class_bonus})`
                                    : ''}{' '}
                                  = {latestOutcome.total} против DC {latestOutcome.dc}
                                  {latestOutcome.hp_lost > 0
                                    ? ` · −${latestOutcome.hp_lost} HP`
                                    : ''}
                                </p>
                              )}
                              <p>{latestOutcome.narrative}</p>
                            </div>
                          )}

                          {/* COLLAPSIBLE: Overview & Rewards (Expanded by default) */}
                          <div className="rounded-xl border border-white/[0.08] bg-[#161720]/45 overflow-hidden">
                            <button
                              type="button"
                              aria-expanded={isBlockExpanded('overview')}
                              onClick={() => toggleQuestBlock('overview')}
                              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
                            >
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#C7C2B8]">
                                <ScrollText className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                                <span>Описание и награда</span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono tabular-nums text-[#8E8A82]">
                                <span>+{quest.rewards.xp} XP</span>
                                <span className="text-[#FBBF24]">+{quest.rewards.gold} з.</span>
                                {displaySiteCoins > 0 && (
                                  <span className="text-[#4ADE80]">+{displaySiteCoins} Е</span>
                                )}
                                {isBlockExpanded('overview') ? (
                                  <ChevronUp className="w-4 h-4 text-[#9A968E]" />
                                ) : (
                                  <ChevronDown className="w-4 h-4 text-[#9A968E]" />
                                )}
                              </div>
                            </button>
                            {isBlockExpanded('overview') && (
                              <div className="px-4 pb-4 pt-1 border-t border-white/[0.06] space-y-2.5">
                                <p className="text-xs sm:text-sm text-[#D0CBC0] leading-relaxed">
                                  {quest.summary}
                                </p>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums pt-2 border-t border-white/[0.06]">
                                  <span className="text-[#9A968E] font-sans">Награда:</span>
                                  <span className="text-[#F5F3EE]">+{quest.rewards.xp} XP</span>
                                  <span className="text-[#FBBF24]">+{quest.rewards.gold} з.</span>
                                  {displaySiteCoins > 0 && (
                                    <span className="text-[#4ADE80]">+{displaySiteCoins} Е</span>
                                  )}
                                  {displaySiteItemName && (
                                    <span className="text-[#E5BC6B]">
                                      +{displaySiteItemName} (сайт)
                                    </span>
                                  )}
                                  {grantTal && (
                                    <span
                                      className="font-sans"
                                      style={{ color: grantTal.accentHex }}
                                    >
                                      · Бафф: {grantTal.name} ({grantTal.buffSummary})
                                    </span>
                                  )}
                                  {submitTal && (
                                    <span className="font-sans text-[#86EFAC]">
                                      · Сдача в Хранилище: {submitTal.name}
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* COLLAPSIBLE: Stage Narrative & Dialogue (Collapsed by default) */}
                          {hasStageNarrativeOrDialogue && prog?.stage && (
                            <div className="rounded-xl border border-[#D4A853]/30 bg-[#161720]/45 overflow-hidden">
                              <button
                                type="button"
                                aria-expanded={isBlockExpanded('stage_dialogue')}
                                onClick={() => toggleQuestBlock('stage_dialogue')}
                                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
                              >
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#FDE68A] min-w-0">
                                  <MessageSquare className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                                  <span className="truncate">
                                    Сцена и диалог этапа: {prog.stage.title}
                                  </span>
                                </div>
                                {isBlockExpanded('stage_dialogue') ? (
                                  <ChevronUp className="w-4 h-4 text-[#9A968E] shrink-0" />
                                ) : (
                                  <ChevronDown className="w-4 h-4 text-[#9A968E] shrink-0" />
                                )}
                              </button>
                              {isBlockExpanded('stage_dialogue') && (
                                <div className="px-4 pb-4 pt-2 border-t border-white/[0.06] space-y-3.5">
                                  <p className="text-sm sm:text-[15px] text-[#F0ECE2] leading-[1.65]">
                                    {prog.stage.narrative}
                                  </p>

                                  {prog.stage.dialogue && prog.stage.dialogue.length > 0 && (
                                    <div className="rounded-xl border border-white/12 bg-[#11131C] p-3.5 space-y-2.5">
                                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#D8D3C8]">
                                        <MessageSquare className="w-3.5 h-3.5 text-[#D4A853]" />
                                        <span>Диалог этапа</span>
                                      </div>
                                      <div className="space-y-2">
                                        {prog.stage.dialogue.map((line, idx) => {
                                          const speakerLabel =
                                            line.speakerRole === 'hero' && line.speaker === 'Герой'
                                              ? heroDisplayName
                                              : line.speaker;
                                          const roleCard =
                                            line.speakerRole === 'hero'
                                              ? 'border-[#4ADE80]/30 bg-[#102119]'
                                              : line.speakerRole === 'villain'
                                                ? 'border-[#FB923C]/35 bg-[#231512]'
                                                : line.speakerRole === 'narrator'
                                                  ? 'border-white/10 bg-[#181A24]'
                                                  : 'border-[#D4A853]/30 bg-[#1D1A12]';
                                          const speakerColor =
                                            line.speakerRole === 'hero'
                                              ? 'text-[#6EE7B7]'
                                              : line.speakerRole === 'villain'
                                                ? 'text-[#FDBA74]'
                                                : line.speakerRole === 'narrator'
                                                  ? 'text-[#B5B0A6]'
                                                  : 'text-[#FDE68A]';

                                          return (
                                            <div
                                              key={`${prog.stage!.id}-dlg-${idx}`}
                                              className={`rounded-lg border px-3.5 py-2.5 space-y-1 ${roleCard}`}
                                            >
                                              <div className={`text-xs font-bold ${speakerColor}`}>
                                                {speakerLabel}
                                              </div>
                                              <p
                                                className={`text-sm sm:text-[15px] leading-[1.6] ${
                                                  line.speakerRole === 'narrator'
                                                    ? 'italic text-[#CFCAC0]'
                                                    : 'text-[#F7F4EC]'
                                                }`}
                                              >
                                                «{line.text}»
                                              </p>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* COLLAPSIBLE: QUEST STORY & DIALOGUE HISTORY (Collapsed by default) */}
                          {hasQuestHistoryBlock && (
                            <div className="rounded-xl border border-white/[0.08] bg-[#161720]/45 overflow-hidden">
                              <button
                                type="button"
                                aria-expanded={isBlockExpanded('history')}
                                onClick={() => toggleQuestBlock('history')}
                                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
                              >
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E5BC6B]">
                                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                                  <span>История задания</span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[11px] text-[#8E8A82]">
                                    {isDone
                                      ? 'Пройденная глава'
                                      : aq
                                        ? 'Хроника диалогов'
                                        : 'Завязка'}
                                  </span>
                                  {isBlockExpanded('history') ? (
                                    <ChevronUp className="w-4 h-4 text-[#9A968E]" />
                                  ) : (
                                    <ChevronDown className="w-4 h-4 text-[#9A968E]" />
                                  )}
                                </div>
                              </button>

                              {isBlockExpanded('history') && (
                                <div className="px-4 pb-4 pt-2 border-t border-white/[0.06] space-y-3">
                                  {/* Intro Dialogue */}
                                  {quest.introDialogue && quest.introDialogue.length > 0 && (
                                    <div className="rounded-xl border border-white/10 bg-[#0F1119] p-3.5 space-y-2">
                                      <div className="text-xs font-semibold text-[#CFCAC0]">
                                        Вводный диалог
                                      </div>
                                      {quest.introDialogue.map((ln, idx) => {
                                        const speakerLabel =
                                          ln.speakerRole === 'hero' && ln.speaker === 'Герой'
                                            ? heroDisplayName
                                            : ln.speaker;
                                        const speakerColor =
                                          ln.speakerRole === 'hero'
                                            ? 'text-[#6EE7B7]'
                                            : ln.speakerRole === 'villain'
                                              ? 'text-[#FDBA74]'
                                              : ln.speakerRole === 'narrator'
                                                ? 'text-[#B5B0A6]'
                                                : 'text-[#FDE68A]';
                                        const lineAudio = ln.audioUrl?.trim();
                                        return (
                                          <div
                                            key={`intro-${idx}`}
                                            className="flex flex-wrap items-start justify-between gap-2"
                                          >
                                            <p className="text-sm leading-[1.6] text-[#F3EFE6] flex-1 min-w-0">
                                              <span className={`font-bold ${speakerColor}`}>
                                                {speakerLabel}:{' '}
                                              </span>
                                              <span>«{ln.text}»</span>
                                            </p>
                                            {lineAudio && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  playCustomAudioTrack(lineAudio, {
                                                    forceUnmuted: true,
                                                  })
                                                }
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#D4A853]/40 bg-[#241A14] hover:bg-[#31231A] text-[10px] font-medium text-[#FDE68A] cursor-pointer shrink-0 mt-0.5"
                                              >
                                                <Volume2 className="w-3 h-3" />
                                                <span>Озвучить</span>
                                              </button>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {/* Stage Narratives & Dialogues */}
                                  {storyStagesToShow.map((st) => (
                                    <div
                                      key={st.stageId}
                                      className="rounded-xl border border-white/10 bg-[#0F1119] p-3.5 space-y-2"
                                    >
                                      <div className="text-xs font-semibold text-[#FDE68A]">
                                        {st.title}
                                      </div>
                                      <p className="text-sm text-[#DFDAD0] leading-[1.6]">
                                        {st.narrative}
                                      </p>
                                      {st.dialogue.length > 0 && (
                                        <div className="pt-1.5 space-y-1.5 border-t border-white/[0.06]">
                                          {st.dialogue.map((ln, idx) => {
                                            const speakerLabel =
                                              ln.speakerRole === 'hero' && ln.speaker === 'Герой'
                                                ? heroDisplayName
                                                : ln.speaker;
                                            const speakerColor =
                                              ln.speakerRole === 'hero'
                                                ? 'text-[#6EE7B7]'
                                                : ln.speakerRole === 'villain'
                                                  ? 'text-[#FDBA74]'
                                                  : ln.speakerRole === 'narrator'
                                                    ? 'text-[#B5B0A6]'
                                                    : 'text-[#FDE68A]';
                                            const lineAudio = ln.audioUrl?.trim();
                                            return (
                                              <div
                                                key={`${st.stageId}-hist-${idx}`}
                                                className="flex flex-wrap items-start justify-between gap-2"
                                              >
                                                <p className="text-sm leading-[1.6] text-[#F3EFE6] flex-1 min-w-0">
                                                  <span className={`font-bold ${speakerColor}`}>
                                                    {speakerLabel}:{' '}
                                                  </span>
                                                  <span>«{ln.text}»</span>
                                                </p>
                                                {lineAudio && (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      playCustomAudioTrack(lineAudio, {
                                                        forceUnmuted: true,
                                                      })
                                                    }
                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#D4A853]/40 bg-[#241A14] hover:bg-[#31231A] text-[10px] font-medium text-[#FDE68A] cursor-pointer shrink-0 mt-0.5"
                                                  >
                                                    <Volume2 className="w-3 h-3" />
                                                    <span>Озвучить</span>
                                                  </button>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  ))}

                                  {/* Recorded Player Choices & Outcomes */}
                                  {recordedQuestEntries.length > 0 && (
                                    <div className="rounded-xl border border-[#D4A853]/30 bg-[#14120D] p-3.5 space-y-2">
                                      <div className="text-xs font-semibold text-[#FDE68A]">
                                        Ваши решения и события
                                      </div>
                                      {recordedQuestEntries.map((entry) => {
                                        const speakerColor =
                                          entry.speakerRole === 'hero'
                                            ? 'text-[#6EE7B7]'
                                            : entry.speakerRole === 'villain'
                                              ? 'text-[#FDBA74]'
                                              : entry.speakerRole === 'narrator'
                                                ? 'text-[#B5B0A6]'
                                                : 'text-[#FDE68A]';
                                        return (
                                          <p
                                            key={entry.id}
                                            className="text-sm leading-[1.6] text-[#F3EFE6]"
                                          >
                                            <span className={`font-bold ${speakerColor}`}>
                                              {entry.speaker}:{' '}
                                            </span>
                                            <span>{entry.text}</span>
                                          </p>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* COLLAPSIBLE: PREVIOUS QUESTS IN THE BRANCH (Collapsed by default) */}
                          {(branchAncestors.length > 0 || nextBranchQuests.length > 0) && (
                            <div className="rounded-xl border border-white/[0.08] bg-[#161720]/45 overflow-hidden">
                              <button
                                type="button"
                                aria-expanded={isBlockExpanded('branch')}
                                onClick={() => toggleQuestBlock('branch')}
                                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
                              >
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#C7C2B8]">
                                  <ScrollText className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                                  <span>Предыдущие задания в ветке</span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="font-mono text-[11px] text-[#8E8A82] tabular-nums">
                                    {branchAncestors.length}
                                  </span>
                                  {isBlockExpanded('branch') ? (
                                    <ChevronUp className="w-4 h-4 text-[#9A968E]" />
                                  ) : (
                                    <ChevronDown className="w-4 h-4 text-[#9A968E]" />
                                  )}
                                </div>
                              </button>

                              {isBlockExpanded('branch') && (
                                <div className="px-4 pb-4 pt-2 border-t border-white/[0.06] space-y-3">
                                  {branchAncestors.length === 0 ? (
                                    <p className="text-xs text-[#8E8A82]">
                                      Это первое задание в своей ветке.
                                    </p>
                                  ) : (
                                    <div className="relative pl-4 space-y-2 before:content-[''] before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-px before:bg-white/12">
                                      {branchAncestors.map((prevQ, idx) => {
                                        const prevDone = completedSet.has(prevQ.id);
                                        const prevActive = activeQuestMap.has(prevQ.id);
                                        const prevNpc = world.npcMap[prevQ.npcId];
                                        return (
                                          <button
                                            key={prevQ.id}
                                            type="button"
                                            onClick={() => setSelectedQuestJournalId(prevQ.id)}
                                            className="relative w-full text-left rounded-lg border border-white/[0.07] hover:border-[#D4A853]/55 bg-[#0D0E14] hover:bg-[#14151E] px-3 py-2.5 transition-colors cursor-pointer"
                                          >
                                            <span
                                              aria-hidden="true"
                                              className={`absolute -left-[15px] top-3.5 w-2.5 h-2.5 rounded-full border ${
                                                prevDone
                                                  ? 'bg-[#22C55E] border-[#86EFAC]'
                                                  : prevActive
                                                    ? 'bg-[#D4A853] border-[#FDE68A]'
                                                    : 'bg-[#262834] border-white/25'
                                              }`}
                                            />
                                            <div className="flex items-center justify-between gap-2">
                                              <span className="text-xs font-semibold text-[#F5F3EE] truncate">
                                                {prevQ.storylineStep
                                                  ? `Глава ${prevQ.storylineStep}: `
                                                  : `${idx + 1}. `}
                                                {prevQ.title}
                                              </span>
                                              <span
                                                className={`text-[10px] font-medium whitespace-nowrap shrink-0 ${
                                                  prevDone
                                                    ? 'text-[#4ADE80]'
                                                    : prevActive
                                                      ? 'text-[#FBBF24]'
                                                      : 'text-[#8E8A82]'
                                                }`}
                                              >
                                                {prevDone
                                                  ? '✓ Выполнено'
                                                  : prevActive
                                                    ? 'Активно'
                                                    : 'Открыть'}
                                              </span>
                                            </div>
                                            <div className="text-[11px] text-[#9A968E] mt-0.5 line-clamp-2 leading-relaxed">
                                              {prevNpc ? `${prevNpc.name} · ` : ''}
                                              {prevQ.summary}
                                            </div>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {/* Follow-up Quest in Branch (if unlocked or visible) */}
                                  {nextBranchQuests.length > 0 && (
                                    <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                                      <div className="text-[11px] font-medium text-[#8E8A82]">
                                        Продолжение ветки
                                      </div>
                                      {nextBranchQuests.map((nextQ) => {
                                        const nextUnlocked =
                                          isDone ||
                                          activeQuestMap.has(nextQ.id) ||
                                          completedSet.has(nextQ.id);
                                        return (
                                          <button
                                            key={nextQ.id}
                                            type="button"
                                            disabled={!nextUnlocked}
                                            onClick={() => setSelectedQuestJournalId(nextQ.id)}
                                            className={`w-full text-left rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                                              nextUnlocked
                                                ? 'border-[#D4A853]/35 bg-[#1B1810]/50 hover:border-[#D4A853] text-[#F5E0A8] cursor-pointer'
                                                : 'border-white/[0.05] bg-[#0D0E14]/45 text-[#7E7B74] cursor-not-allowed'
                                            }`}
                                          >
                                            <span className="truncate font-medium">
                                              →{' '}
                                              {nextUnlocked
                                                ? `${
                                                    nextQ.storylineStep
                                                      ? `Глава ${nextQ.storylineStep}: `
                                                      : ''
                                                  }${nextQ.title}`
                                                : 'Откроется после завершения этого задания'}
                                            </span>
                                            {nextUnlocked && (
                                              <span className="text-[10px] text-[#D4A853] shrink-0">
                                                Открыть
                                              </span>
                                            )}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      );
                    })()
                  )}
                </section>
              </div>
            </div>
          );
        })()
      ) : (
        <section className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 space-y-2">
          {state.recent_log.length === 0 ? (
            <p className="text-xs text-[#8E8A82]">Записей пока нет.</p>
          ) : (
            <ul className="space-y-2 text-xs sm:text-sm">
              {state.recent_log.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-start gap-3 py-2 border-b border-white/[0.05] last:border-b-0"
                >
                  <span className="font-mono text-[11px] text-[#7E7B74] tabular-nums shrink-0 mt-0.5">
                    {new Date(entry.timestamp).toLocaleTimeString('ru-RU', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                  <span
                    className={
                      entry.kind === 'buff'
                        ? 'text-[#4ADE80]'
                        : entry.kind === 'debuff'
                          ? 'text-[#FCA5A5]'
                          : entry.kind === 'loot'
                            ? 'text-[#60A5FA]'
                            : entry.kind === 'level'
                              ? 'text-[#FBBF24] font-semibold'
                              : entry.kind === 'quest'
                                ? 'text-[#86EFAC]'
                                : 'text-[#D8D3C8]'
                    }
                  >
                    {entry.text}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
