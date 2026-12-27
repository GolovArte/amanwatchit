import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDown,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Compass,
  CornerDownRight,
  FileText,
  Gift,
  GitBranch,
  MapPin,
  MessageSquare,
  Plus,
  RotateCcw,
  Save,
  Search,
  Swords,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../../../api/client';
import { getQuestPrerequisiteIds } from '../../../idleRpg/quests';
import type {
  IdleRpgEntityType,
  IdleRpgWorldRegistryDTO,
  QuestChoice,
  QuestDefinition,
  QuestDialogueLine,
  QuestNpcMoveAction,
  QuestStage,
  RpgCheckStatKey,
  RpgClassId,
} from '../../../types/idleRpg';
import type { EldoriaWorldView } from '../useEldoriaWorld';
import {
  CHECK_STAT_OPTIONS,
  CLASS_ID_OPTIONS,
  EDITOR_INPUT_CLASS,
  EDITOR_LABEL_CLASS,
  formatOriginLabel,
  slugifyEntityId,
  SPEAKER_ROLE_OPTIONS,
} from './eldoriaEditorConstants';
import { EldoriaAudioField } from './EldoriaAudioField';

type QuestSectionKey = 'basic' | 'objectives' | 'intro' | 'npcMoves' | 'stages' | 'rewards';
type QuestFilterKind = 'all' | 'chan' | 'new_year' | 'repeatable' | 'other';

function isChanQuest(q: QuestDefinition): boolean {
  return q.storylineId === 'twelve_seals' || q.id.startsWith('talisman_');
}

function isNewYearQuest(q: QuestDefinition): boolean {
  return q.id.startsWith('newyear_');
}

function getQuestBucketRank(q: QuestDefinition): number {
  if (isChanQuest(q)) return 0;
  if (isNewYearQuest(q)) return 1;
  if (q.repeatableDaily) return 3;
  return 2;
}

function matchesQuestFilter(q: QuestDefinition, filter: QuestFilterKind): boolean {
  switch (filter) {
    case 'chan':
      return isChanQuest(q);
    case 'new_year':
      return isNewYearQuest(q);
    case 'repeatable':
      return Boolean(q.repeatableDaily);
    case 'other':
      return !isChanQuest(q) && !isNewYearQuest(q) && !q.repeatableDaily;
    case 'all':
    default:
      return true;
  }
}

interface OrderedQuestEntry {
  quest: QuestDefinition;
  /** True when this quest immediately follows its primary prerequisite row. */
  linkedFromPrev: boolean;
  /** True when this quest participates in a visible multi-quest chain. */
  inChain: boolean;
  /** Titles of extra or out-of-filter prerequisite quests. */
  extraLinkHint: string | null;
}

function orderQuestsByLinks(
  items: QuestDefinition[],
  questMap: Record<string, QuestDefinition>
): OrderedQuestEntry[] {
  const inList = new Map<string, QuestDefinition>();
  const indexMap = new Map<string, number>();
  items.forEach((q, idx) => {
    inList.set(q.id, q);
    indexMap.set(q.id, idx);
  });

  const primaryParent = new Map<string, string>();
  const children = new Map<string, QuestDefinition[]>();
  const extraPrereqIds = new Map<string, string[]>();

  for (const q of items) {
    const allPrereqs = getQuestPrerequisiteIds(q).filter((pid) => pid !== q.id);
    const localPrereqs = allPrereqs.filter((pid) => inList.has(pid));
    const externalPrereqs = allPrereqs.filter((pid) => !inList.has(pid));

    if (localPrereqs.length > 0) {
      const qRank = getQuestBucketRank(q);
      const preferred =
        localPrereqs.find((pid) => {
          const parent = inList.get(pid);
          return parent ? getQuestBucketRank(parent) === qRank : false;
        }) ?? localPrereqs[0];

      primaryParent.set(q.id, preferred);
      const list = children.get(preferred) ?? [];
      list.push(q);
      children.set(preferred, list);

      const secondary = localPrereqs.filter((pid) => pid !== preferred);
      const extras = [...secondary, ...externalPrereqs];
      if (extras.length > 0) extraPrereqIds.set(q.id, extras);
    } else if (externalPrereqs.length > 0) {
      extraPrereqIds.set(q.id, externalPrereqs);
    }
  }

  const compareQuests = (a: QuestDefinition, b: QuestDefinition) => {
    const rankDiff = getQuestBucketRank(a) - getQuestBucketRank(b);
    if (rankDiff !== 0) return rankDiff;
    const stepA = a.storylineStep ?? Number.POSITIVE_INFINITY;
    const stepB = b.storylineStep ?? Number.POSITIVE_INFINITY;
    if (stepA !== stepB) return stepA - stepB;
    return (indexMap.get(a.id) ?? 0) - (indexMap.get(b.id) ?? 0);
  };

  for (const list of children.values()) {
    list.sort(compareQuests);
  }

  const roots = items.filter((q) => !primaryParent.has(q.id)).sort(compareQuests);
  const visited = new Set<string>();
  const result: OrderedQuestEntry[] = [];

  const visit = (q: QuestDefinition, parentId: string | null) => {
    if (visited.has(q.id)) return;
    visited.add(q.id);

    const prevId = result.length > 0 ? result[result.length - 1].quest.id : null;
    const linkedFromPrev = Boolean(parentId && prevId === parentId);
    const hasKids = (children.get(q.id)?.length ?? 0) > 0;
    const inChain = Boolean(parentId) || hasKids;

    const hintIds = [...(extraPrereqIds.get(q.id) ?? [])];
    if (parentId && !linkedFromPrev && !hintIds.includes(parentId)) {
      hintIds.unshift(parentId);
    }
    const hintTitles = hintIds
      .map((pid) => questMap[pid]?.title ?? pid)
      .filter(Boolean);

    result.push({
      quest: q,
      linkedFromPrev,
      inChain,
      extraLinkHint: hintTitles.length > 0 ? `После: ${hintTitles.join(', ')}` : null,
    });

    for (const child of children.get(q.id) ?? []) {
      visit(child, q.id);
    }
  };

  for (const root of roots) {
    visit(root, null);
  }
  for (const q of items) {
    if (!visited.has(q.id)) {
      visit(q, null);
    }
  }

  return result;
}

const ALL_SECTION_KEYS: QuestSectionKey[] = [
  'basic',
  'objectives',
  'intro',
  'npcMoves',
  'stages',
  'rewards',
];

const BLOCK_STYLES: Record<
  QuestSectionKey,
  {
    wrapper: string;
    headerHover: string;
    icon: string;
    title: string;
    badge: string;
    divider: string;
    chevron: string;
  }
> = {
  basic: {
    wrapper: 'rounded-xl border border-[#D4A853]/35 bg-[#D4A853]/[0.04] overflow-hidden',
    headerHover: 'hover:bg-[#D4A853]/[0.08]',
    icon: 'text-[#E5BC6B]',
    title: 'text-[#F0D18A]',
    badge: 'bg-[#D4A853]/15 text-[#F0D18A] border-[#D4A853]/30',
    divider: 'border-[#D4A853]/20',
    chevron: 'text-[#D4A853]',
  },
  objectives: {
    wrapper: 'rounded-xl border border-sky-500/35 bg-sky-500/[0.04] overflow-hidden',
    headerHover: 'hover:bg-sky-500/[0.08]',
    icon: 'text-sky-400',
    title: 'text-sky-200',
    badge: 'bg-sky-500/15 text-sky-200 border-sky-400/30',
    divider: 'border-sky-500/20',
    chevron: 'text-sky-400',
  },
  intro: {
    wrapper: 'rounded-xl border border-violet-500/35 bg-violet-500/[0.04] overflow-hidden',
    headerHover: 'hover:bg-violet-500/[0.08]',
    icon: 'text-violet-400',
    title: 'text-violet-200',
    badge: 'bg-violet-500/15 text-violet-200 border-violet-400/30',
    divider: 'border-violet-500/20',
    chevron: 'text-violet-400',
  },
  npcMoves: {
    wrapper: 'rounded-xl border border-teal-500/35 bg-teal-500/[0.04] overflow-hidden',
    headerHover: 'hover:bg-teal-500/[0.08]',
    icon: 'text-teal-400',
    title: 'text-teal-200',
    badge: 'bg-teal-500/15 text-teal-200 border-teal-400/30',
    divider: 'border-teal-500/20',
    chevron: 'text-teal-400',
  },
  stages: {
    wrapper: 'rounded-xl border border-indigo-500/35 bg-indigo-500/[0.04] overflow-hidden',
    headerHover: 'hover:bg-indigo-500/[0.08]',
    icon: 'text-indigo-400',
    title: 'text-indigo-200',
    badge: 'bg-indigo-500/15 text-indigo-200 border-indigo-400/30',
    divider: 'border-indigo-500/20',
    chevron: 'text-indigo-400',
  },
  rewards: {
    wrapper: 'rounded-xl border border-emerald-500/35 bg-emerald-500/[0.04] overflow-hidden',
    headerHover: 'hover:bg-emerald-500/[0.08]',
    icon: 'text-emerald-400',
    title: 'text-emerald-200',
    badge: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30',
    divider: 'border-emerald-500/20',
    chevron: 'text-emerald-400',
  },
};

interface EldoriaQuestEditorProps {
  world: EldoriaWorldView;
  isSaving: boolean;
  onSaveEntity: (
    type: IdleRpgEntityType,
    payload: unknown
  ) => Promise<IdleRpgWorldRegistryDTO | null>;
  onDeleteOrResetEntity: (
    type: IdleRpgEntityType,
    entityId: string
  ) => Promise<IdleRpgWorldRegistryDTO | null>;
}

interface EditableQuestDraft {
  id: string;
  title: string;
  summary: string;
  npcId: string;
  locationId: string;
  minLevel: number;
  repeatableDaily: boolean;
  prerequisiteQuestId: string;
  storylineId?: 'twelve_seals';
  storylineStep?: number;
  grantsTalismanId?: QuestDefinition['grantsTalismanId'];
  submitsTalismanId?: QuestDefinition['submitsTalismanId'];
  equipsAllTalismansOnAccept?: boolean;
  sealsAllTalismansOnComplete?: boolean;
  introDialogue: QuestDialogueLine[];
  npcMovesOnAccept: QuestNpcMoveAction[];
  npcMovesOnComplete: QuestNpcMoveAction[];
  requiredVisitLocationId: string;
  requiredTalkNpcId: string;
  requiredKills: number;
  requiredBattleLocationId: string;
  requiredEnemyId: string;
  initialStageId: string;
  stagesList: Array<{
    id: string;
    title: string;
    narrative: string;
    requiredLocationId: string;
    requiredNpcId: string;
    participantNpcIds: string[];
    npcMovesOnEnter: QuestNpcMoveAction[];
    dialogue: QuestDialogueLine[];
    choices: Array<{
      id: string;
      label: string;
      description: string;
      hasCheck: boolean;
      checkStat: RpgCheckStatKey;
      checkDc: number;
      favoredClasses: RpgClassId[];
      successNextStageId: string;
      successNarrative: string;
      successRewardMultiplier: number;
      npcMovesOnSuccess: QuestNpcMoveAction[];
      failureNextStageId: string;
      failureNarrative: string;
      failureHpDamage: number;
      failureRewardMultiplier: number;
      npcMovesOnFailure: QuestNpcMoveAction[];
    }>;
  }>;
  rewards: {
    xp: number;
    gold: number;
    siteCoins: number;
    rpgItemIds: string[];
    siteInventoryItemId: string;
  };
}

function QuestNpcMovesEditor({
  title,
  hint,
  moves,
  world,
  onChange,
}: {
  title: string;
  hint?: string;
  moves: QuestNpcMoveAction[];
  world: EldoriaWorldView;
  onChange: (next: QuestNpcMoveAction[]) => void;
}) {
  const addMove = () => {
    const firstNpcId = world.npcs[0]?.id ?? '';
    const firstLocId = world.locations[0]?.id ?? null;
    if (!firstNpcId) return;
    onChange([...moves, { npcId: firstNpcId, locationId: firstLocId }]);
  };

  return (
    <div className="space-y-1.5 rounded-lg border border-teal-500/25 bg-teal-950/20 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-teal-300">
            <MapPin className="w-3 h-3 shrink-0" />
            <span>
              {title} ({moves.length})
            </span>
          </div>
          {hint && <p className="text-[10px] text-[#8E9B9A]">{hint}</p>}
        </div>
        <button
          type="button"
          onClick={addMove}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-teal-400/35 text-[11px] text-teal-200 hover:bg-teal-500/15 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3 h-3" />
          Переместить NPC
        </button>
      </div>

      {moves.length > 0 && (
        <div className="space-y-1.5">
          {moves.map((mv, idx) => {
            const targetLoc = mv.locationId ? world.locationMap[mv.locationId] : undefined;
            const targetZones = targetLoc?.zones ?? [];
            return (
              <div
                key={`mv-${idx}`}
                className="rounded-md border border-teal-500/20 bg-[#0D1314] p-2 space-y-1.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center">
                  <select
                    value={mv.npcId}
                    onChange={(e) =>
                      onChange(
                        moves.map((item, i) =>
                          i === idx ? { ...item, npcId: e.target.value } : item
                        )
                      )
                    }
                    className="sm:col-span-4 rounded bg-[#0B0B0E] border border-white/[0.1] px-2 py-1 text-xs text-[#F5F3EE]"
                  >
                    {world.npcs.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={mv.locationId ?? ''}
                    onChange={(e) => {
                      const nextLocId = e.target.value ? e.target.value : null;
                      const nextZones = nextLocId ? world.locationMap[nextLocId]?.zones ?? [] : [];
                      onChange(
                        moves.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                locationId: nextLocId,
                                zoneId: nextLocId ? nextZones[0]?.id ?? null : undefined,
                                ...(nextLocId ? {} : { setAsHome: undefined }),
                              }
                            : item
                        )
                      );
                    }}
                    className="sm:col-span-4 rounded bg-[#0B0B0E] border border-white/[0.1] px-2 py-1 text-xs text-[#F5F3EE]"
                  >
                    <option value="">↩ Вернуть в родную локацию</option>
                    {world.locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        → {loc.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={mv.zoneId ?? ''}
                    disabled={!mv.locationId || targetZones.length === 0}
                    onChange={(e) =>
                      onChange(
                        moves.map((item, i) =>
                          i === idx
                            ? { ...item, zoneId: e.target.value ? e.target.value : null }
                            : item
                        )
                      )
                    }
                    className="sm:col-span-3 rounded bg-[#0B0B0E] border border-white/[0.1] px-2 py-1 text-xs text-[#F5F3EE] disabled:opacity-45"
                  >
                    <option value="">Вся локация</option>
                    {targetZones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => onChange(moves.filter((_, i) => i !== idx))}
                    className="sm:col-span-1 justify-self-end p-1 text-red-400 hover:text-red-300 cursor-pointer"
                    title="Удалить перемещение"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                {mv.locationId && (
                  <div className="space-y-1.5">
                    <input
                      type="text"
                      value={mv.greeting ?? ''}
                      onChange={(e) =>
                        onChange(
                          moves.map((item, i) =>
                            i === idx
                              ? { ...item, greeting: e.target.value || undefined }
                              : item
                          )
                        )
                      }
                      placeholder="Временное приветствие на новом месте (опционально)..."
                      className="w-full rounded bg-[#0B0B0E] border border-white/[0.08] px-2 py-1 text-[11px] text-[#D5D1C8]"
                    />
                    <label className="inline-flex items-center gap-2 text-[11px] text-[#CFCAC0] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(mv.setAsHome)}
                        onChange={(e) =>
                          onChange(
                            moves.map((item, i) =>
                              i === idx
                                ? { ...item, setAsHome: e.target.checked || undefined }
                                : item
                            )
                          )
                        }
                        className="accent-[#D4A853]"
                      />
                      Сделать базовой локацией (по сюжету)
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function questToDraft(q: QuestDefinition): EditableQuestDraft {
  const stagesList = Object.values(q.stages).map((st) => ({
    id: st.id,
    title: st.title,
    narrative: st.narrative,
    requiredLocationId: st.requiredLocationId ?? '',
    requiredNpcId: st.requiredNpcId ?? '',
    participantNpcIds: [...(st.participantNpcIds ?? [])],
    npcMovesOnEnter: (st.npcMovesOnEnter ?? []).map((m) => ({ ...m })),
    dialogue: (st.dialogue ?? []).map((d) => ({ ...d })),
    choices: st.choices.map((ch) => ({
      id: ch.id,
      label: ch.label,
      description: ch.description,
      hasCheck: Boolean(ch.check),
      checkStat: ch.check?.stat ?? 'charisma',
      checkDc: ch.check?.dc ?? 14,
      favoredClasses: [...(ch.check?.favoredClasses ?? [])],
      successNextStageId: ch.successNextStageId ?? '',
      successNarrative: ch.successNarrative,
      successRewardMultiplier: ch.successRewardMultiplier ?? 1,
      npcMovesOnSuccess: (ch.npcMovesOnSuccess ?? []).map((m) => ({ ...m })),
      failureNextStageId: ch.failureNextStageId ?? '',
      failureNarrative: ch.failureNarrative ?? '',
      failureHpDamage: ch.failureHpDamage ?? 0,
      failureRewardMultiplier: ch.failureRewardMultiplier ?? 0.7,
      npcMovesOnFailure: (ch.npcMovesOnFailure ?? []).map((m) => ({ ...m })),
    })),
  }));

  return {
    id: q.id,
    title: q.title,
    summary: q.summary,
    npcId: q.npcId,
    locationId: q.locationId,
    minLevel: q.minLevel,
    repeatableDaily: Boolean(q.repeatableDaily),
    prerequisiteQuestId: q.prerequisiteQuestId ?? '',
    storylineId: q.storylineId,
    storylineStep: q.storylineStep,
    grantsTalismanId: q.grantsTalismanId,
    submitsTalismanId: q.submitsTalismanId,
    equipsAllTalismansOnAccept: q.equipsAllTalismansOnAccept,
    sealsAllTalismansOnComplete: q.sealsAllTalismansOnComplete,
    introDialogue: (q.introDialogue ?? []).map((d) => ({ ...d })),
    npcMovesOnAccept: (q.npcMovesOnAccept ?? []).map((m) => ({ ...m })),
    npcMovesOnComplete: (q.npcMovesOnComplete ?? []).map((m) => ({ ...m })),
    requiredVisitLocationId: q.requiredVisitLocationId ?? '',
    requiredTalkNpcId: q.requiredTalkNpcId ?? '',
    requiredKills: q.requiredKills ?? 0,
    requiredBattleLocationId: q.requiredBattleLocationId ?? '',
    requiredEnemyId: q.requiredEnemyId ?? '',
    initialStageId: q.initialStageId,
    stagesList,
    rewards: {
      xp: q.rewards.xp,
      gold: q.rewards.gold,
      siteCoins: q.rewards.siteCoins,
      rpgItemIds: [...(q.rewards.rpgItemIds ?? [])],
      siteInventoryItemId: q.rewards.siteInventoryItemId ?? '',
    },
  };
}

function createEmptyQuestDraft(defaultNpcId: string, defaultLocId: string): EditableQuestDraft {
  return {
    id: slugifyEntityId('quest'),
    title: '',
    summary: 'Новое приключение на просторах Элдории.',
    npcId: defaultNpcId,
    locationId: defaultLocId,
    minLevel: 1,
    repeatableDaily: false,
    prerequisiteQuestId: '',
    introDialogue: [
      {
        speaker: 'Наставник',
        speakerRole: 'npc',
        npcId: defaultNpcId,
        text: 'У меня есть важное поручение для храброго героя.',
      },
    ],
    npcMovesOnAccept: [],
    npcMovesOnComplete: [],
    requiredVisitLocationId: '',
    requiredTalkNpcId: '',
    requiredKills: 0,
    requiredBattleLocationId: '',
    requiredEnemyId: '',
    initialStageId: 'stage_1',
    stagesList: [
      {
        id: 'stage_1',
        title: 'Встреча и выбор пути',
        narrative: 'Вы прибыли на место и оцениваете обстановку. Как вы поступите?',
        requiredLocationId: '',
        requiredNpcId: '',
        participantNpcIds: [],
        npcMovesOnEnter: [],
        dialogue: [
          {
            speaker: 'Герой',
            speakerRole: 'hero',
            text: 'Пора решить, как действовать дальше.',
          },
        ],
        choices: [
          {
            id: 'choice_1',
            label: 'Действовать решительно',
            description: 'Проявить смелость и завершить поручение.',
            hasCheck: false,
            checkStat: 'strength',
            checkDc: 14,
            favoredClasses: [],
            successNextStageId: '',
            successNarrative: 'Ваш план сработал безупречно! Поручение успешно выполнено.',
            successRewardMultiplier: 1,
            npcMovesOnSuccess: [],
            failureNextStageId: '',
            failureNarrative: '',
            failureHpDamage: 0,
            failureRewardMultiplier: 0.7,
            npcMovesOnFailure: [],
          },
        ],
      },
    ],
    rewards: {
      xp: 80,
      gold: 40,
      siteCoins: 0,
      rpgItemIds: [],
      siteInventoryItemId: '',
    },
  };
}

function sanitizeDialogueDraftLines(lines: QuestDialogueLine[]): QuestDialogueLine[] {
  return lines.map((line) => {
    const cleanAudio = line.audioUrl?.trim();
    const cleanNpcId = line.npcId?.trim();
    return {
      speaker: line.speaker,
      ...(line.speakerRole ? { speakerRole: line.speakerRole } : {}),
      ...(cleanNpcId ? { npcId: cleanNpcId } : {}),
      text: line.text,
      ...(cleanAudio ? { audioUrl: cleanAudio } : {}),
    };
  });
}

function sanitizeMovesDraft(moves: QuestNpcMoveAction[]): QuestNpcMoveAction[] {
  return moves
    .filter((m) => m.npcId.trim().length > 0)
    .map((m) => ({
      npcId: m.npcId.trim(),
      locationId: m.locationId ? m.locationId.trim() : null,
      ...(m.locationId && m.zoneId ? { zoneId: m.zoneId.trim() } : {}),
      ...(m.greeting?.trim() ? { greeting: m.greeting.trim() } : {}),
      ...(m.locationId && m.setAsHome ? { setAsHome: true } : {}),
    }));
}

function draftToPayload(d: EditableQuestDraft): QuestDefinition {
  const stages: Record<string, QuestStage> = {};
  for (const st of d.stagesList) {
    const cleanStageId = st.id.trim().toLowerCase();
    const choices: QuestChoice[] = st.choices.map((ch) => {
      const cleanSuccessMoves = sanitizeMovesDraft(ch.npcMovesOnSuccess);
      const cleanFailureMoves = sanitizeMovesDraft(ch.npcMovesOnFailure);
      return {
        id: ch.id.trim().toLowerCase(),
        label: ch.label,
        description: ch.description,
        ...(ch.hasCheck
          ? {
              check: {
                stat: ch.checkStat,
                dc: ch.checkDc,
                ...(ch.favoredClasses.length > 0 ? { favoredClasses: ch.favoredClasses } : {}),
              },
            }
          : {}),
        successNextStageId: ch.successNextStageId ? ch.successNextStageId : null,
        successNarrative: ch.successNarrative,
        ...(ch.successRewardMultiplier !== 1
          ? { successRewardMultiplier: ch.successRewardMultiplier }
          : {}),
        ...(cleanSuccessMoves.length > 0 ? { npcMovesOnSuccess: cleanSuccessMoves } : {}),
        ...(ch.hasCheck
          ? {
              failureNextStageId: ch.failureNextStageId ? ch.failureNextStageId : null,
              failureNarrative: ch.failureNarrative || ch.successNarrative,
              ...(ch.failureHpDamage > 0 ? { failureHpDamage: ch.failureHpDamage } : {}),
              failureRewardMultiplier: ch.failureRewardMultiplier,
              ...(cleanFailureMoves.length > 0 ? { npcMovesOnFailure: cleanFailureMoves } : {}),
            }
          : {}),
      };
    });

    const cleanStageDialogue = sanitizeDialogueDraftLines(st.dialogue);
    const cleanStageMoves = sanitizeMovesDraft(st.npcMovesOnEnter);
    stages[cleanStageId] = {
      id: cleanStageId,
      title: st.title,
      narrative: st.narrative,
      ...(st.requiredLocationId ? { requiredLocationId: st.requiredLocationId } : {}),
      ...(st.requiredNpcId ? { requiredNpcId: st.requiredNpcId } : {}),
      ...(st.participantNpcIds.length > 0 ? { participantNpcIds: st.participantNpcIds } : {}),
      ...(cleanStageMoves.length > 0 ? { npcMovesOnEnter: cleanStageMoves } : {}),
      ...(cleanStageDialogue.length > 0 ? { dialogue: cleanStageDialogue } : {}),
      choices,
    };
  }

  const cleanIntroDialogue = sanitizeDialogueDraftLines(d.introDialogue);
  const cleanAcceptMoves = sanitizeMovesDraft(d.npcMovesOnAccept);
  const cleanCompleteMoves = sanitizeMovesDraft(d.npcMovesOnComplete);
  return {
    id: d.id.trim().toLowerCase(),
    title: d.title,
    summary: d.summary,
    npcId: d.npcId,
    locationId: d.locationId,
    minLevel: d.minLevel,
    ...(d.repeatableDaily ? { repeatableDaily: true } : {}),
    ...(d.prerequisiteQuestId ? { prerequisiteQuestId: d.prerequisiteQuestId } : {}),
    ...(d.storylineId ? { storylineId: d.storylineId } : {}),
    ...(d.storylineStep ? { storylineStep: d.storylineStep } : {}),
    ...(d.grantsTalismanId ? { grantsTalismanId: d.grantsTalismanId } : {}),
    ...(d.submitsTalismanId ? { submitsTalismanId: d.submitsTalismanId } : {}),
    ...(d.equipsAllTalismansOnAccept ? { equipsAllTalismansOnAccept: true } : {}),
    ...(d.sealsAllTalismansOnComplete ? { sealsAllTalismansOnComplete: true } : {}),
    ...(cleanIntroDialogue.length > 0 ? { introDialogue: cleanIntroDialogue } : {}),
    ...(cleanAcceptMoves.length > 0 ? { npcMovesOnAccept: cleanAcceptMoves } : {}),
    ...(cleanCompleteMoves.length > 0 ? { npcMovesOnComplete: cleanCompleteMoves } : {}),
    ...(d.requiredVisitLocationId ? { requiredVisitLocationId: d.requiredVisitLocationId } : {}),
    ...(d.requiredTalkNpcId ? { requiredTalkNpcId: d.requiredTalkNpcId } : {}),
    ...(d.requiredKills > 0 ? { requiredKills: d.requiredKills } : {}),
    ...(d.requiredKills > 0 && d.requiredBattleLocationId
      ? { requiredBattleLocationId: d.requiredBattleLocationId }
      : {}),
    ...(d.requiredKills > 0 && d.requiredEnemyId ? { requiredEnemyId: d.requiredEnemyId } : {}),
    initialStageId: d.initialStageId.trim().toLowerCase(),
    stages,
    rewards: {
      xp: d.rewards.xp,
      gold: d.rewards.gold,
      siteCoins: d.rewards.siteCoins,
      ...(d.rewards.rpgItemIds.length > 0 ? { rpgItemIds: d.rewards.rpgItemIds } : {}),
      ...(d.rewards.siteInventoryItemId
        ? { siteInventoryItemId: d.rewards.siteInventoryItemId }
        : {}),
    },
  };
}

export function EldoriaQuestEditor({
  world,
  isSaving,
  onSaveEntity,
  onDeleteOrResetEntity,
}: EldoriaQuestEditorProps) {
  const [search, setSearch] = useState('');
  const [filterKind, setFilterKind] = useState<QuestFilterKind>('all');

  const eligibleRewardsQuery = useQuery({
    queryKey: ['admin-idle-rpg-quests'],
    queryFn: () => api.listAdminIdleRpgQuests(),
    staleTime: 60_000,
  });
  const eligibleSiteItems = eligibleRewardsQuery.data?.eligible_items ?? [];

  const [selectedQuestId, setSelectedQuestId] = useState<string | null>(
    world.quests[0]?.id ?? null
  );
  const [draft, setDraft] = useState<EditableQuestDraft>(() =>
    world.quests[0]
      ? questToDraft(world.quests[0])
      : createEmptyQuestDraft(
          world.npcs[0]?.id ?? 'captain_roland',
          world.locations[0]?.id ?? 'oakshield_citadel'
        )
  );
  const [isNew, setIsNew] = useState(false);
  const [openSections, setOpenSections] = useState<Partial<Record<QuestSectionKey, boolean>>>({});
  const [openStages, setOpenStages] = useState<Record<number, boolean>>({});

  const toggleSection = (key: QuestSectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleStage = (idx: number) => {
    setOpenStages((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const allSectionsOpen = ALL_SECTION_KEYS.every((k) => Boolean(openSections[k]));

  const toggleAllSections = () => {
    if (allSectionsOpen) {
      setOpenSections({});
      setOpenStages({});
    } else {
      const next: Partial<Record<QuestSectionKey, boolean>> = {};
      for (const k of ALL_SECTION_KEYS) next[k] = true;
      setOpenSections(next);
    }
  };

  const filterCounts = useMemo(() => {
    const counts: Record<QuestFilterKind, number> = {
      all: world.quests.length,
      chan: 0,
      new_year: 0,
      repeatable: 0,
      other: 0,
    };
    for (const item of world.quests) {
      if (isChanQuest(item)) counts.chan += 1;
      if (isNewYearQuest(item)) counts.new_year += 1;
      if (item.repeatableDaily) counts.repeatable += 1;
      if (!isChanQuest(item) && !isNewYearQuest(item) && !item.repeatableDaily) {
        counts.other += 1;
      }
    }
    return counts;
  }, [world.quests]);

  const orderedFilteredQuests = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = world.quests.filter((item) => {
      if (!matchesQuestFilter(item, filterKind)) return false;
      if (!q) return true;
      const npcName = world.npcMap[item.npcId]?.name ?? '';
      return (
        item.title.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        npcName.toLowerCase().includes(q)
      );
    });
    return orderQuestsByLinks(matched, world.questMap);
  }, [filterKind, search, world.npcMap, world.questMap, world.quests]);

  const selectQuest = (q: QuestDefinition) => {
    setSelectedQuestId(q.id);
    setDraft(questToDraft(q));
    setIsNew(false);
    setOpenSections({});
    setOpenStages({});
  };

  const startNewQuest = () => {
    const firstNpc = world.npcs[0];
    setSelectedQuestId(null);
    setDraft(
      createEmptyQuestDraft(
        firstNpc?.id ?? 'captain_roland',
        firstNpc?.locationId ?? world.locations[0]?.id ?? 'oakshield_citadel'
      )
    );
    setIsNew(true);
    setOpenSections({});
    setOpenStages({});
  };

  const origin = isNew ? 'custom' : world.entityOrigins.quest[draft.id];
  const stageIdOptions = draft.stagesList.map((s) => ({
    id: s.id,
    title: s.title || s.id,
  }));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.id.trim() || !draft.title.trim() || !draft.summary.trim()) {
      setOpenSections((prev) => ({ ...prev, basic: true }));
      return;
    }
    const payload = draftToPayload(draft);
    const updatedWorld = await onSaveEntity('quest', payload);
    if (!updatedWorld) return;
    setSelectedQuestId(payload.id);
    setIsNew(false);
  };

  const handleDeleteOrReset = async () => {
    const updatedWorld = await onDeleteOrResetEntity('quest', draft.id);
    if (!updatedWorld) return;
    if (origin === 'custom') {
      const next = updatedWorld.quests.find((q) => q.id !== draft.id);
      if (next) selectQuest(next);
      else startNewQuest();
    } else {
      const resetQuest = updatedWorld.quests.find((q) => q.id === draft.id);
      if (resetQuest) selectQuest(resetQuest);
    }
  };

  // Dialogue helpers
  const addIntroLine = () => {
    const giverName = world.npcMap[draft.npcId]?.name ?? 'Наставник';
    setOpenSections((prev) => ({ ...prev, intro: true }));
    setDraft((d) => ({
      ...d,
      introDialogue: [
        ...d.introDialogue,
        { speaker: giverName, speakerRole: 'npc', text: '' },
      ],
    }));
  };

  const addStage = () => {
    const nextIdx = draft.stagesList.length;
    const newId = `stage_${nextIdx + 1}`;
    setOpenSections((prev) => ({ ...prev, stages: true }));
    setOpenStages((prev) => ({ ...prev, [nextIdx]: true }));
    setDraft((d) => ({
      ...d,
      stagesList: [
        ...d.stagesList,
        {
          id: newId,
          title: `Этап ${d.stagesList.length + 1}`,
          narrative: 'Опишите ситуацию на этом этапе квеста.',
          requiredLocationId: '',
          requiredNpcId: '',
          participantNpcIds: [],
          npcMovesOnEnter: [],
          dialogue: [],
          choices: [
            {
              id: 'choice_1',
              label: 'Завершить этап',
              description: 'Перейти к развязке.',
              hasCheck: false,
              checkStat: 'charisma',
              checkDc: 14,
              favoredClasses: [],
              successNextStageId: '',
              successNarrative: 'Вы успешно справились с задачей.',
              successRewardMultiplier: 1,
              npcMovesOnSuccess: [],
              failureNextStageId: '',
              failureNarrative: '',
              failureHpDamage: 0,
              failureRewardMultiplier: 0.7,
              npcMovesOnFailure: [],
            },
          ],
        },
      ],
    }));
  };

  const removeStage = (stageIdx: number) => {
    if (draft.stagesList.length <= 1) return;
    setDraft((d) => {
      const removedId = d.stagesList[stageIdx].id;
      const nextStages = d.stagesList
        .filter((_, idx) => idx !== stageIdx)
        .map((st) => ({
          ...st,
          choices: st.choices.map((ch) => ({
            ...ch,
            successNextStageId: ch.successNextStageId === removedId ? '' : ch.successNextStageId,
            failureNextStageId: ch.failureNextStageId === removedId ? '' : ch.failureNextStageId,
          })),
        }));
      return {
        ...d,
        initialStageId:
          d.initialStageId === removedId ? nextStages[0]?.id ?? 'stage_1' : d.initialStageId,
        stagesList: nextStages,
      };
    });
  };

  const updateStage = (
    stageIdx: number,
    updater: (
      st: EditableQuestDraft['stagesList'][number]
    ) => EditableQuestDraft['stagesList'][number]
  ) => {
    setDraft((d) => ({
      ...d,
      stagesList: d.stagesList.map((st, idx) => (idx === stageIdx ? updater(st) : st)),
    }));
  };

  const moveDialogueLine = (
    lines: QuestDialogueLine[],
    fromIdx: number,
    delta: -1 | 1
  ): QuestDialogueLine[] => {
    const toIdx = fromIdx + delta;
    if (toIdx < 0 || toIdx >= lines.length) return lines;
    const copy = [...lines];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    return copy;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0B0B0E] border border-white/[0.08]">
          {(
            [
              ['all', `Все (${filterCounts.all})`],
              ['chan', `Чан (${filterCounts.chan})`],
              ['new_year', `Новый год (${filterCounts.new_year})`],
              ['repeatable', `Повторяемые (${filterCounts.repeatable})`],
              ['other', `Прочее (${filterCounts.other})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterKind(key)}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                filterKind === key
                  ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                  : 'text-[#9A968E] hover:text-[#F5F3EE]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={startNewQuest}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Новый квест
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Quest List */}
        <div className="lg:col-span-4 rounded-xl border border-white/[0.08] bg-[#14141A] overflow-hidden">
          <div className="p-3 border-b border-white/[0.08]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#7A766E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск квеста или NPC..."
                className={`${EDITOR_INPUT_CLASS} pl-8`}
              />
            </div>
          </div>

          <div className="max-h-[760px] overflow-y-auto">
            {orderedFilteredQuests.map((entry, idx) => {
              const q = entry.quest;
              const active = !isNew && selectedQuestId === q.id;
              const originMeta = formatOriginLabel(world.entityOrigins.quest[q.id]);
              const npcName = world.npcMap[q.npcId]?.name ?? q.npcId;
              const stageCount = Object.keys(q.stages).length;
              return (
                <React.Fragment key={q.id}>
                  {entry.linkedFromPrev ? (
                    <div
                      className="flex items-center gap-1.5 pl-4 pr-3 py-0.5 bg-[#0F0F14]/70 border-l-2 border-[#D4A853]/45"
                      aria-hidden="true"
                    >
                      <ArrowDown className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                      <div className="flex-1 h-px bg-[#D4A853]/20" />
                    </div>
                  ) : idx > 0 ? (
                    <div className="border-t border-white/[0.06]" />
                  ) : null}
                  <button
                    type="button"
                    onClick={() => selectQuest(q)}
                    className={`w-full text-left px-3 py-2.5 space-y-0.5 transition-colors cursor-pointer ${
                      entry.inChain ? 'border-l-2 border-[#D4A853]/45' : 'border-l-2 border-transparent'
                    } ${active ? 'bg-[#D4A853]/12' : 'hover:bg-white/[0.03]'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#F5F3EE] truncate">
                        {q.storylineStep ? `${q.storylineStep}. ` : ''}
                        {q.title}
                      </span>
                      <span className={`text-[10px] font-medium shrink-0 ${originMeta.className}`}>
                        {originMeta.text}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#9A968E] truncate">
                      {npcName} · Ур. {q.minLevel}+ · Стадий: {stageCount}
                      {q.repeatableDaily ? ' · Ежедн.' : ''}
                    </p>
                    {entry.extraLinkHint && (
                      <p className="inline-flex items-center gap-1 text-[10px] text-[#D4A853]/80 max-w-full">
                        <CornerDownRight className="w-3 h-3 shrink-0" />
                        <span className="truncate">{entry.extraLinkHint}</span>
                      </p>
                    )}
                  </button>
                </React.Fragment>
              );
            })}
            {orderedFilteredQuests.length === 0 && (
              <p className="p-4 text-xs text-[#7A766E] text-center">Квесты не найдены.</p>
            )}
          </div>
        </div>

        {/* Right Full Quest Builder */}
        <form onSubmit={handleSave} className="lg:col-span-8 space-y-2.5">
          {/* Header & Basic Info */}
          <div className={BLOCK_STYLES.basic.wrapper}>
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#141419]/80 border-b border-[#D4A853]/15">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#F5F3EE] truncate">
                  {isNew ? 'Конструктор нового квеста' : draft.title || draft.id}
                </h3>
                <p className="text-[11px] font-mono text-[#9A968E] truncate">{draft.id}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleAllSections}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/[0.12] text-[#C7C2B8] hover:bg-white/[0.06] text-[11px] whitespace-nowrap cursor-pointer"
                  title={allSectionsOpen ? 'Свернуть все блоки' : 'Развернуть все блоки'}
                >
                  {allSectionsOpen ? (
                    <>
                      <ChevronsDownUp className="w-3.5 h-3.5" />
                      Свернуть всё
                    </>
                  ) : (
                    <>
                      <ChevronsUpDown className="w-3.5 h-3.5" />
                      Развернуть всё
                    </>
                  )}
                </button>
                {!isNew && origin !== 'builtin' && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleDeleteOrReset}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-400/30 text-red-300 hover:bg-red-500/10 text-xs whitespace-nowrap cursor-pointer"
                  >
                    {origin === 'overridden' ? (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        Сбросить
                      </>
                    ) : (
                      <>
                        <Trash2 className="w-3.5 h-3.5" />
                        Удалить
                      </>
                    )}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-50 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Сохранить квест
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => toggleSection('basic')}
              aria-expanded={Boolean(openSections.basic)}
              className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${BLOCK_STYLES.basic.headerHover}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {openSections.basic ? (
                  <ChevronDown className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.basic.chevron}`} />
                ) : (
                  <ChevronRight className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.basic.chevron}`} />
                )}
                <FileText className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.basic.icon}`} />
                <h4 className={`text-xs font-semibold truncate ${BLOCK_STYLES.basic.title}`}>
                  Основная информация
                </h4>
              </div>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded border whitespace-nowrap ${BLOCK_STYLES.basic.badge}`}
              >
                ур. {draft.minLevel}
                {draft.repeatableDaily ? ' · ежедневный' : ''}
              </span>
            </button>

            {openSections.basic && (
              <div className={`px-3.5 pb-3.5 pt-3 space-y-3 border-t ${BLOCK_STYLES.basic.divider}`}>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>ID квеста</label>
                    <input
                      type="text"
                      value={draft.id}
                      disabled={!isNew}
                      onChange={(e) => setDraft((d) => ({ ...d, id: e.target.value.toLowerCase() }))}
                      className={`${EDITOR_INPUT_CLASS} font-mono disabled:opacity-60`}
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={EDITOR_LABEL_CLASS}>Название квеста</label>
                    <input
                      type="text"
                      value={draft.title}
                      onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                      placeholder="Например, Тайна Заброшенного Маяка"
                      className={EDITOR_INPUT_CLASS}
                      required
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>NPC-выдающий</label>
                    <select
                      value={draft.npcId}
                      onChange={(e) => {
                        const nextNpc = world.npcMap[e.target.value];
                        setDraft((d) => ({
                          ...d,
                          npcId: e.target.value,
                          locationId: nextNpc?.locationId ?? d.locationId,
                        }));
                      }}
                      className={EDITOR_INPUT_CLASS}
                    >
                      {world.npcs.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Локация выдачи</label>
                    <select
                      value={draft.locationId}
                      onChange={(e) => setDraft((d) => ({ ...d, locationId: e.target.value }))}
                      className={EDITOR_INPUT_CLASS}
                    >
                      {world.locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Мин. уровень</label>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={draft.minLevel}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, minLevel: Number(e.target.value) || 1 }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={EDITOR_LABEL_CLASS}>
                      Предыдущий квест в цепочке (опционально)
                    </label>
                    <select
                      value={draft.prerequisiteQuestId}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, prerequisiteQuestId: e.target.value }))
                      }
                      className={EDITOR_INPUT_CLASS}
                    >
                      <option value="">Без предварительного квеста</option>
                      {world.quests
                        .filter((q) => q.id !== draft.id)
                        .map((q) => (
                          <option key={q.id} value={q.id}>
                            {q.title} ({q.id})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 text-xs text-[#D5D1C8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.repeatableDaily}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, repeatableDaily: e.target.checked }))
                        }
                        className="accent-[#D4A853]"
                      />
                      Повторяемый (ежедневный)
                    </label>
                  </div>
                </div>

                <div>
                  <label className={EDITOR_LABEL_CLASS}>Краткое описание (журнал заданий)</label>
                  <textarea
                    rows={2}
                    value={draft.summary}
                    onChange={(e) => setDraft((d) => ({ ...d, summary: e.target.value }))}
                    className={EDITOR_INPUT_CLASS}
                    required
                  />
                </div>
              </div>
            )}
          </div>

          {/* Quest Objectives: Go To Location, Talk To NPC, Kill Enemies */}
          <div className={BLOCK_STYLES.objectives.wrapper}>
            <button
              type="button"
              onClick={() => toggleSection('objectives')}
              aria-expanded={Boolean(openSections.objectives)}
              className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${BLOCK_STYLES.objectives.headerHover}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {openSections.objectives ? (
                  <ChevronDown className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.objectives.chevron}`} />
                ) : (
                  <ChevronRight className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.objectives.chevron}`} />
                )}
                <Compass className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.objectives.icon}`} />
                <h4 className={`text-xs font-semibold truncate ${BLOCK_STYLES.objectives.title}`}>
                  Цели квеста (куда сходить, с кем поговорить, кого победить)
                </h4>
              </div>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded border whitespace-nowrap ${BLOCK_STYLES.objectives.badge}`}
              >
                {[
                  draft.requiredVisitLocationId ? 'локация' : null,
                  draft.requiredTalkNpcId ? 'NPC' : null,
                  draft.requiredKills > 0 ? `бой ×${draft.requiredKills}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'нет целей'}
              </span>
            </button>

            {openSections.objectives && (
              <div
                className={`px-3.5 pb-3.5 pt-3 space-y-3 border-t ${BLOCK_STYLES.objectives.divider}`}
              >
                <p className="text-[11px] text-[#9A968E]">
                  Все заданные цели должны быть выполнены перед тем, как герой сможет сделать выбор
                  на стадиях квеста. Оставьте поля пустыми, если цель не нужна.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Куда сходить (посетить локацию)</label>
                    <select
                      value={draft.requiredVisitLocationId}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, requiredVisitLocationId: e.target.value }))
                      }
                      className={EDITOR_INPUT_CLASS}
                    >
                      <option value="">Не требуется</option>
                      {world.locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={EDITOR_LABEL_CLASS}>С кем поговорить (NPC)</label>
                    <select
                      value={draft.requiredTalkNpcId}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, requiredTalkNpcId: e.target.value }))
                      }
                      className={EDITOR_INPUT_CLASS}
                    >
                      <option value="">Не требуется</option>
                      {world.npcs.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name} ({world.locationMap[n.locationId]?.name ?? n.locationId})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="pt-2 border-t border-sky-500/15 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>
                      <span className="inline-flex items-center gap-1">
                        <Swords className="w-3 h-3 text-[#FB923C]" />
                        Сколько побед (0 = без боя)
                      </span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={200}
                      value={draft.requiredKills}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, requiredKills: Number(e.target.value) || 0 }))
                      }
                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Локация боя</label>
                    <select
                      value={draft.requiredBattleLocationId}
                      disabled={draft.requiredKills <= 0}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, requiredBattleLocationId: e.target.value }))
                      }
                      className={`${EDITOR_INPUT_CLASS} disabled:opacity-50`}
                    >
                      <option value="">Любая (если выбран враг)</option>
                      {world.locations
                        .filter((l) => l.type === 'hostile')
                        .map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            {loc.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Конкретный враг (опционально)</label>
                    <select
                      value={draft.requiredEnemyId}
                      disabled={draft.requiredKills <= 0}
                      onChange={(e) => setDraft((d) => ({ ...d, requiredEnemyId: e.target.value }))}
                      className={`${EDITOR_INPUT_CLASS} disabled:opacity-50`}
                    >
                      <option value="">Любой враг в локации</option>
                      {world.enemies.map((en) => (
                        <option key={en.id} value={en.id}>
                          {en.name} (ур. {en.level})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Intro Dialogue */}
          <div className={BLOCK_STYLES.intro.wrapper}>
            <div className={`flex items-center justify-between gap-2 pr-3 ${BLOCK_STYLES.intro.headerHover}`}>
              <button
                type="button"
                onClick={() => toggleSection('intro')}
                aria-expanded={Boolean(openSections.intro)}
                className="flex-1 min-w-0 flex items-center justify-between gap-2 px-3.5 py-2.5 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {openSections.intro ? (
                    <ChevronDown className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.intro.chevron}`} />
                  ) : (
                    <ChevronRight className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.intro.chevron}`} />
                  )}
                  <MessageSquare className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.intro.icon}`} />
                  <h4 className={`text-xs font-semibold truncate ${BLOCK_STYLES.intro.title}`}>
                    Вводный диалог при выдаче
                  </h4>
                </div>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded border whitespace-nowrap ${BLOCK_STYLES.intro.badge}`}
                >
                  {draft.introDialogue.length} репл.
                </span>
              </button>
              <button
                type="button"
                onClick={addIntroLine}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-violet-400/35 hover:bg-violet-500/15 text-[11px] text-violet-200 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Добавить реплику
              </button>
            </div>

            {openSections.intro && (
              <div className={`px-3.5 pb-3.5 pt-3 border-t ${BLOCK_STYLES.intro.divider}`}>
                {draft.introDialogue.length === 0 ? (
                  <p className="text-[11px] text-[#7A766E]">Вводных реплик нет.</p>
                ) : (
                  <div className="space-y-2">
                    {draft.introDialogue.map((line, idx) => (
                      <div
                        key={`intro-${idx}`}
                        className="rounded-lg border border-violet-500/20 bg-[#100D17] p-2.5 space-y-2"
                      >
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={line.speaker}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            introDialogue: d.introDialogue.map((l, i) =>
                              i === idx ? { ...l, speaker: e.target.value } : l
                            ),
                          }))
                        }
                        placeholder="Кто говорит"
                        className="flex-1 min-w-[140px] rounded-md bg-[#14141A] border border-white/[0.1] px-2.5 py-1 text-xs text-[#F5F3EE]"
                      />
                      <select
                        value={line.npcId ?? ''}
                        onChange={(e) => {
                          const pickedId = e.target.value;
                          const pickedNpc = pickedId ? world.npcMap[pickedId] : undefined;
                          setDraft((d) => ({
                            ...d,
                            introDialogue: d.introDialogue.map((l, i) =>
                              i === idx
                                ? {
                                    ...l,
                                    npcId: pickedId || undefined,
                                    ...(pickedNpc && (!l.speaker.trim() || l.npcId)
                                      ? { speaker: pickedNpc.name, speakerRole: 'npc' }
                                      : {}),
                                  }
                                : l
                            ),
                          }));
                        }}
                        className="rounded-md bg-[#14141A] border border-white/[0.1] px-2 py-1 text-xs text-[#F5F3EE]"
                        title="Привязать реплику к NPC из каталога"
                      >
                        <option value="">NPC не привязан</option>
                        {world.npcs.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={line.speakerRole ?? 'npc'}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            introDialogue: d.introDialogue.map((l, i) =>
                              i === idx
                                ? {
                                    ...l,
                                    speakerRole: e.target.value as QuestDialogueLine['speakerRole'],
                                  }
                                : l
                            ),
                          }))
                        }
                        className="rounded-md bg-[#14141A] border border-white/[0.1] px-2 py-1 text-xs text-[#F5F3EE]"
                      >
                        {SPEAKER_ROLE_OPTIONS.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((d) => ({
                            ...d,
                            introDialogue: moveDialogueLine(d.introDialogue, idx, -1),
                          }))
                        }
                        className="p-1 text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                        title="Выше"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((d) => ({
                            ...d,
                            introDialogue: moveDialogueLine(d.introDialogue, idx, 1),
                          }))
                        }
                        className="p-1 text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                        title="Ниже"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((d) => ({
                            ...d,
                            introDialogue: d.introDialogue.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1 text-red-400 hover:text-red-300 cursor-pointer"
                        title="Удалить реплику"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={line.text}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          introDialogue: d.introDialogue.map((l, i) =>
                            i === idx ? { ...l, text: e.target.value } : l
                          ),
                        }))
                      }
                      placeholder="Текст реплики..."
                      className="w-full rounded-md bg-[#14141A] border border-white/[0.1] px-2.5 py-1.5 text-xs text-[#F5F3EE]"
                    />
                    <EldoriaAudioField
                      compact
                      value={line.audioUrl ?? ''}
                      onChange={(nextUrl) =>
                        setDraft((d) => ({
                          ...d,
                          introDialogue: d.introDialogue.map((l, i) =>
                            i === idx ? { ...l, audioUrl: nextUrl } : l
                          ),
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            )}
              </div>
            )}
          </div>

          {/* Quest-Level NPC Relocations */}
          <div className={BLOCK_STYLES.npcMoves.wrapper}>
            <button
              type="button"
              onClick={() => toggleSection('npcMoves')}
              aria-expanded={Boolean(openSections.npcMoves)}
              className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${BLOCK_STYLES.npcMoves.headerHover}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {openSections.npcMoves ? (
                  <ChevronDown className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.npcMoves.chevron}`} />
                ) : (
                  <ChevronRight className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.npcMoves.chevron}`} />
                )}
                <MapPin className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.npcMoves.icon}`} />
                <h4 className={`text-xs font-semibold truncate ${BLOCK_STYLES.npcMoves.title}`}>
                  Перемещение NPC по квесту (автоматически)
                </h4>
              </div>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded border whitespace-nowrap ${BLOCK_STYLES.npcMoves.badge}`}
              >
                {draft.npcMovesOnAccept.length + draft.npcMovesOnComplete.length} перем.
              </span>
            </button>

            {openSections.npcMoves && (
              <div
                className={`px-3.5 pb-3.5 pt-3 space-y-2.5 border-t ${BLOCK_STYLES.npcMoves.divider}`}
              >
                <p className="text-[11px] text-[#9A968E]">
                  Персонажи автоматически сменят локацию у игрока при принятии или завершении
                  задания, чтобы встретиться с героем в нужной точке мира или вернуться домой.
                </p>
                <div className="space-y-2.5">
                  <QuestNpcMovesEditor
                    title="При принятии квеста"
                    hint="Срабатывает сразу после того, как герой берет задание."
                    moves={draft.npcMovesOnAccept}
                    world={world}
                    onChange={(next) => setDraft((d) => ({ ...d, npcMovesOnAccept: next }))}
                  />
                  <QuestNpcMovesEditor
                    title="При завершении квеста"
                    hint="Срабатывает после финала задания (удобно вернуть NPC домой или перевести в следующую главу)."
                    moves={draft.npcMovesOnComplete}
                    world={world}
                    onChange={(next) => setDraft((d) => ({ ...d, npcMovesOnComplete: next }))}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Stages, Stage Dialogues, Branching Choices & Where to Choose */}
          <div className={BLOCK_STYLES.stages.wrapper}>
            <div className={`flex flex-wrap items-center justify-between gap-2 pr-3 ${BLOCK_STYLES.stages.headerHover}`}>
              <button
                type="button"
                onClick={() => toggleSection('stages')}
                aria-expanded={Boolean(openSections.stages)}
                className="flex-1 min-w-0 flex items-center justify-between gap-2 px-3.5 py-2.5 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {openSections.stages ? (
                    <ChevronDown className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.stages.chevron}`} />
                  ) : (
                    <ChevronRight className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.stages.chevron}`} />
                  )}
                  <GitBranch className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.stages.icon}`} />
                  <h4 className={`text-xs font-semibold truncate ${BLOCK_STYLES.stages.title}`}>
                    Стадии, диалоги, выборы и развилки
                  </h4>
                </div>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded border whitespace-nowrap ${BLOCK_STYLES.stages.badge}`}
                >
                  {draft.stagesList.length} ст.
                </span>
              </button>
              <button
                type="button"
                onClick={addStage}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-indigo-400/35 hover:bg-indigo-500/15 text-[11px] text-indigo-200 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Добавить стадию
              </button>
            </div>

            {openSections.stages && (
              <div className={`px-3.5 pb-3.5 pt-3 space-y-3 border-t ${BLOCK_STYLES.stages.divider}`}>
                <div className="flex items-center justify-end">
                  <select
                    value={draft.initialStageId}
                    onChange={(e) => setDraft((d) => ({ ...d, initialStageId: e.target.value }))}
                    className="rounded-md bg-[#0B0B0E] border border-indigo-400/30 px-2.5 py-1 text-xs text-[#F5F3EE]"
                    title="Начальная стадия"
                  >
                    {stageIdOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        Старт: {opt.title} ({opt.id})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2.5">
                  {draft.stagesList.map((st, sIdx) => {
                    const isStageOpen = Boolean(openStages[sIdx]);
                    return (
                      <div
                        key={`stage-card-${sIdx}`}
                        className="rounded-xl border border-indigo-500/30 bg-[#0D0F18] overflow-hidden"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pr-3 hover:bg-indigo-500/[0.08] transition-colors">
                          <button
                            type="button"
                            onClick={() => toggleStage(sIdx)}
                            aria-expanded={isStageOpen}
                            className="flex-1 min-w-0 flex items-center justify-between gap-2 px-3 py-2 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {isStageOpen ? (
                                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-indigo-400" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-indigo-400" />
                              )}
                              <span className="text-xs font-mono font-semibold text-indigo-300">
                                #{sIdx + 1}
                              </span>
                              <span className="text-xs font-semibold text-[#F5F3EE] truncate">
                                {st.title || st.id}
                              </span>
                              {draft.initialStageId === st.id && (
                                <span className="text-[10px] font-semibold text-emerald-400 whitespace-nowrap">
                                  · Начальная
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] font-mono text-indigo-200/80 whitespace-nowrap">
                              {st.dialogue.length} репл. · {st.choices.length} выб.
                            </span>
                          </button>
                          {draft.stagesList.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeStage(sIdx)}
                              className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer whitespace-nowrap"
                            >
                              <Trash2 className="w-3 h-3" />
                              Удалить
                            </button>
                          )}
                        </div>

                        {isStageOpen && (
                          <div className="p-3.5 pt-3 space-y-3 border-t border-indigo-500/20">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className={EDITOR_LABEL_CLASS}>ID стадии</label>
                      <input
                        type="text"
                        value={st.id}
                        onChange={(e) => {
                          const prevId = st.id;
                          const nextId = e.target.value.toLowerCase();
                          setDraft((d) => ({
                            ...d,
                            initialStageId:
                              d.initialStageId === prevId ? nextId : d.initialStageId,
                            stagesList: d.stagesList.map((item, idx) => ({
                              ...item,
                              id: idx === sIdx ? nextId : item.id,
                              choices: item.choices.map((ch) => ({
                                ...ch,
                                successNextStageId:
                                  ch.successNextStageId === prevId
                                    ? nextId
                                    : ch.successNextStageId,
                                failureNextStageId:
                                  ch.failureNextStageId === prevId
                                    ? nextId
                                    : ch.failureNextStageId,
                              })),
                            })),
                          }));
                        }}
                        className={`${EDITOR_INPUT_CLASS} font-mono`}
                        required
                      />
                    </div>
                    <div>
                      <label className={EDITOR_LABEL_CLASS}>Заголовок стадии</label>
                      <input
                        type="text"
                        value={st.title}
                        onChange={(e) =>
                          updateStage(sIdx, (cur) => ({ ...cur, title: e.target.value }))
                        }
                        className={EDITOR_INPUT_CLASS}
                        required
                      />
                    </div>
                    <div>
                      <label className={EDITOR_LABEL_CLASS}>
                        Где сделать выбор — локация (опционально)
                      </label>
                      <select
                        value={st.requiredLocationId}
                        onChange={(e) =>
                          updateStage(sIdx, (cur) => ({
                            ...cur,
                            requiredLocationId: e.target.value,
                          }))
                        }
                        className={EDITOR_INPUT_CLASS}
                      >
                        <option value="">В любой локации</option>
                        {world.locations.map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            {loc.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={EDITOR_LABEL_CLASS}>
                        У какого NPC сделать выбор (опционально)
                      </label>
                      <select
                        value={st.requiredNpcId}
                        onChange={(e) =>
                          updateStage(sIdx, (cur) => ({ ...cur, requiredNpcId: e.target.value }))
                        }
                        className={EDITOR_INPUT_CLASS}
                      >
                        <option value="">Не привязано к NPC</option>
                        {world.npcs.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.name} ({world.locationMap[n.locationId]?.name ?? n.locationId})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Описание сцены</label>
                    <textarea
                      rows={2}
                      value={st.narrative}
                      onChange={(e) =>
                        updateStage(sIdx, (cur) => ({ ...cur, narrative: e.target.value }))
                      }
                      className={EDITOR_INPUT_CLASS}
                      required
                    />
                  </div>

                  {/* Stage Participants & Stage-Enter NPC Moves */}
                  <div className="space-y-2">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#C7C2B8] mb-1">
                        <Users className="w-3 h-3 text-[#D4A853]" />
                        <span>
                          Участники сцены ({st.participantNpcIds.length} выбрано — отобразятся в
                          диалоге)
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-1.5 rounded-lg border border-white/[0.07] bg-[#14141A]">
                        {world.npcs.map((n) => {
                          const active = st.participantNpcIds.includes(n.id);
                          return (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() =>
                                updateStage(sIdx, (cur) => ({
                                  ...cur,
                                  participantNpcIds: active
                                    ? cur.participantNpcIds.filter((x) => x !== n.id)
                                    : [...cur.participantNpcIds, n.id],
                                }))
                              }
                              className={`px-2 py-0.5 rounded text-[11px] border cursor-pointer transition-colors ${
                                active
                                  ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#F5F3EE]'
                                  : 'border-white/[0.08] bg-[#0B0B0E] text-[#9A968E] hover:text-[#F5F3EE]'
                              }`}
                            >
                              {n.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <QuestNpcMovesEditor
                      title="Перемещение NPC при входе в эту стадию"
                      moves={st.npcMovesOnEnter}
                      world={world}
                      onChange={(next) =>
                        updateStage(sIdx, (cur) => ({ ...cur, npcMovesOnEnter: next }))
                      }
                    />
                  </div>

                  {/* Stage Dialogue Lines */}
                  <div className="space-y-2 rounded-lg border border-violet-500/25 bg-violet-950/15 p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-violet-300">
                        <MessageSquare className="w-3 h-3" />
                        Диалог сцены ({st.dialogue.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateStage(sIdx, (cur) => ({
                            ...cur,
                            dialogue: [
                              ...cur.dialogue,
                              {
                                speaker: world.npcMap[draft.npcId]?.name ?? 'NPC',
                                speakerRole: 'npc',
                                text: '',
                              },
                            ],
                          }))
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-violet-400/35 text-[11px] text-violet-200 hover:bg-violet-500/15 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        Реплика
                      </button>
                    </div>
                    {st.dialogue.map((line, dIdx) => (
                      <div
                        key={`st-${sIdx}-d-${dIdx}`}
                        className="rounded-lg border border-violet-500/20 bg-[#120E1A] p-2 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="text"
                            value={line.speaker}
                            onChange={(e) =>
                              updateStage(sIdx, (cur) => ({
                                ...cur,
                                dialogue: cur.dialogue.map((l, i) =>
                                  i === dIdx ? { ...l, speaker: e.target.value } : l
                                ),
                              }))
                            }
                            placeholder="Говорящий"
                            className="flex-1 min-w-[120px] rounded bg-[#0B0B0E] border border-white/[0.1] px-2 py-1 text-xs text-[#F5F3EE]"
                          />
                          <select
                            value={line.npcId ?? ''}
                            onChange={(e) => {
                              const pickedId = e.target.value;
                              const pickedNpc = pickedId ? world.npcMap[pickedId] : undefined;
                              updateStage(sIdx, (cur) => ({
                                ...cur,
                                dialogue: cur.dialogue.map((l, i) =>
                                  i === dIdx
                                    ? {
                                        ...l,
                                        npcId: pickedId || undefined,
                                        ...(pickedNpc && (!l.speaker.trim() || l.npcId)
                                          ? { speaker: pickedNpc.name, speakerRole: 'npc' }
                                          : {}),
                                      }
                                    : l
                                ),
                              }));
                            }}
                            className="rounded bg-[#0B0B0E] border border-white/[0.1] px-2 py-1 text-xs text-[#F5F3EE]"
                            title="Привязать реплику к NPC"
                          >
                            <option value="">NPC не привязан</option>
                            {world.npcs.map((n) => (
                              <option key={n.id} value={n.id}>
                                {n.name}
                              </option>
                            ))}
                          </select>
                          <select
                            value={line.speakerRole ?? 'npc'}
                            onChange={(e) =>
                              updateStage(sIdx, (cur) => ({
                                ...cur,
                                dialogue: cur.dialogue.map((l, i) =>
                                  i === dIdx
                                    ? {
                                        ...l,
                                        speakerRole: e.target
                                          .value as QuestDialogueLine['speakerRole'],
                                      }
                                    : l
                                ),
                              }))
                            }
                            className="rounded bg-[#0B0B0E] border border-white/[0.1] px-2 py-1 text-xs text-[#F5F3EE]"
                          >
                            {SPEAKER_ROLE_OPTIONS.map((r) => (
                              <option key={r.value} value={r.value}>
                                {r.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              updateStage(sIdx, (cur) => ({
                                ...cur,
                                dialogue: moveDialogueLine(cur.dialogue, dIdx, -1),
                              }))
                            }
                            className="p-1 text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateStage(sIdx, (cur) => ({
                                ...cur,
                                dialogue: moveDialogueLine(cur.dialogue, dIdx, 1),
                              }))
                            }
                            className="p-1 text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateStage(sIdx, (cur) => ({
                                ...cur,
                                dialogue: cur.dialogue.filter((_, i) => i !== dIdx),
                              }))
                            }
                            className="p-1 text-red-400 hover:text-red-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={line.text}
                          onChange={(e) =>
                            updateStage(sIdx, (cur) => ({
                              ...cur,
                              dialogue: cur.dialogue.map((l, i) =>
                                i === dIdx ? { ...l, text: e.target.value } : l
                              ),
                            }))
                          }
                          placeholder="Текст реплики..."
                          className="w-full rounded bg-[#0B0B0E] border border-white/[0.1] px-2 py-1 text-xs text-[#F5F3EE]"
                        />
                        <EldoriaAudioField
                          compact
                          value={line.audioUrl ?? ''}
                          onChange={(nextUrl) =>
                            updateStage(sIdx, (cur) => ({
                              ...cur,
                              dialogue: cur.dialogue.map((l, i) =>
                                i === dIdx ? { ...l, audioUrl: nextUrl } : l
                              ),
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>

                  {/* Stage Choices & Branching */}
                  <div className="space-y-2.5 rounded-lg border border-orange-500/25 bg-orange-950/15 p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-orange-300">
                        Варианты выбора и развилки ({st.choices.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateStage(sIdx, (cur) => ({
                            ...cur,
                            choices: [
                              ...cur.choices,
                              {
                                id: `choice_${cur.choices.length + 1}`,
                                label: 'Новый вариант выбора',
                                description: 'Описание действия героя.',
                                hasCheck: false,
                                checkStat: 'charisma',
                                checkDc: 14,
                                favoredClasses: [],
                                successNextStageId: '',
                                successNarrative: 'Выбор привёл к нужному результату.',
                                successRewardMultiplier: 1,
                                npcMovesOnSuccess: [],
                                failureNextStageId: '',
                                failureNarrative: '',
                                failureHpDamage: 0,
                                failureRewardMultiplier: 0.7,
                                npcMovesOnFailure: [],
                              },
                            ],
                          }))
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-orange-400/40 text-[11px] text-orange-200 hover:bg-orange-500/15 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        Добавить выбор
                      </button>
                    </div>

                    {st.choices.map((ch, cIdx) => {
                      const updateChoice = (
                        fn: (
                          c: EditableQuestDraft['stagesList'][number]['choices'][number]
                        ) => EditableQuestDraft['stagesList'][number]['choices'][number]
                      ) => {
                        updateStage(sIdx, (cur) => ({
                          ...cur,
                          choices: cur.choices.map((item, i) => (i === cIdx ? fn(item) : item)),
                        }));
                      };

                      return (
                        <div
                          key={`st-${sIdx}-ch-${cIdx}`}
                          className="rounded-lg border border-orange-500/20 bg-[#17110D] p-3 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono text-orange-200/80">
                              Выбор #{cIdx + 1} ({ch.id})
                            </span>
                            {st.choices.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateStage(sIdx, (cur) => ({
                                    ...cur,
                                    choices: cur.choices.filter((_, i) => i !== cIdx),
                                  }))
                                }
                                className="text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                              >
                                Удалить
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <label className={EDITOR_LABEL_CLASS}>ID выбора</label>
                              <input
                                type="text"
                                value={ch.id}
                                onChange={(e) =>
                                  updateChoice((c) => ({
                                    ...c,
                                    id: e.target.value.toLowerCase(),
                                  }))
                                }
                                className={`${EDITOR_INPUT_CLASS} font-mono`}
                                required
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className={EDITOR_LABEL_CLASS}>Текст кнопки</label>
                              <input
                                type="text"
                                value={ch.label}
                                onChange={(e) =>
                                  updateChoice((c) => ({ ...c, label: e.target.value }))
                                }
                                className={EDITOR_INPUT_CLASS}
                                required
                              />
                            </div>
                          </div>

                          <div>
                            <label className={EDITOR_LABEL_CLASS}>Подсказка под кнопкой</label>
                            <input
                              type="text"
                              value={ch.description}
                              onChange={(e) =>
                                updateChoice((c) => ({ ...c, description: e.target.value }))
                              }
                              className={EDITOR_INPUT_CLASS}
                              required
                            />
                          </div>

                          {/* Success Branch */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                            <div>
                              <label className={EDITOR_LABEL_CLASS}>
                                Развилка при успехе (куда ведёт)
                              </label>
                              <select
                                value={ch.successNextStageId}
                                onChange={(e) =>
                                  updateChoice((c) => ({
                                    ...c,
                                    successNextStageId: e.target.value,
                                  }))
                                }
                                className={EDITOR_INPUT_CLASS}
                              >
                                <option value="">Завершить квест и выдать награду</option>
                                {stageIdOptions.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    Перейти к: {opt.title} ({opt.id})
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className={EDITOR_LABEL_CLASS}>Множитель награды (успех)</label>
                              <input
                                type="number"
                                step={0.1}
                                min={0.1}
                                max={5}
                                value={ch.successRewardMultiplier}
                                onChange={(e) =>
                                  updateChoice((c) => ({
                                    ...c,
                                    successRewardMultiplier: Number(e.target.value) || 1,
                                  }))
                                }
                                className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                              />
                            </div>
                          </div>

                          <div>
                            <label className={EDITOR_LABEL_CLASS}>Текст исхода (успех)</label>
                            <textarea
                              rows={2}
                              value={ch.successNarrative}
                              onChange={(e) =>
                                updateChoice((c) => ({ ...c, successNarrative: e.target.value }))
                              }
                              className={EDITOR_INPUT_CLASS}
                              required
                            />
                          </div>

                          <QuestNpcMovesEditor
                            title="Перемещение NPC при успехе выбора"
                            moves={ch.npcMovesOnSuccess}
                            world={world}
                            onChange={(next) =>
                              updateChoice((c) => ({ ...c, npcMovesOnSuccess: next }))
                            }
                          />

                          {/* Optional Stat Check & Failure Branch */}
                          <div className="pt-2 border-t border-white/[0.06] space-y-2">
                            <label className="inline-flex items-center gap-2 text-xs text-[#E5BC6B] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={ch.hasCheck}
                                onChange={(e) =>
                                  updateChoice((c) => ({ ...c, hasCheck: e.target.checked }))
                                }
                                className="accent-[#D4A853]"
                              />
                              Добавить проверку характеристики (d20 + стат против DC)
                            </label>

                            {ch.hasCheck && (
                              <div className="space-y-2 pl-2 border-l-2 border-[#D4A853]/35">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                  <div>
                                    <label className={EDITOR_LABEL_CLASS}>Характеристика</label>
                                    <select
                                      value={ch.checkStat}
                                      onChange={(e) =>
                                        updateChoice((c) => ({
                                          ...c,
                                          checkStat: e.target.value as RpgCheckStatKey,
                                        }))
                                      }
                                      className={EDITOR_INPUT_CLASS}
                                    >
                                      {CHECK_STAT_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className={EDITOR_LABEL_CLASS}>Сложность (DC)</label>
                                    <input
                                      type="number"
                                      min={5}
                                      max={60}
                                      value={ch.checkDc}
                                      onChange={(e) =>
                                        updateChoice((c) => ({
                                          ...c,
                                          checkDc: Number(e.target.value) || 14,
                                        }))
                                      }
                                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                                    />
                                  </div>
                                  <div>
                                    <label className={EDITOR_LABEL_CLASS}>Урон HP при провале</label>
                                    <input
                                      type="number"
                                      min={0}
                                      max={5000}
                                      value={ch.failureHpDamage}
                                      onChange={(e) =>
                                        updateChoice((c) => ({
                                          ...c,
                                          failureHpDamage: Number(e.target.value) || 0,
                                        }))
                                      }
                                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                                    />
                                  </div>
                                </div>

                                <div>
                                  <label className={EDITOR_LABEL_CLASS}>
                                    Классы с преимуществом (+4 к броску)
                                  </label>
                                  <div className="flex flex-wrap gap-1.5">
                                    {CLASS_ID_OPTIONS.map((cls) => {
                                      const active = ch.favoredClasses.includes(cls.value);
                                      return (
                                        <button
                                          key={cls.value}
                                          type="button"
                                          onClick={() =>
                                            updateChoice((c) => ({
                                              ...c,
                                              favoredClasses: active
                                                ? c.favoredClasses.filter((x) => x !== cls.value)
                                                : [...c.favoredClasses, cls.value],
                                            }))
                                          }
                                          className={`px-2 py-0.5 rounded text-[11px] border cursor-pointer ${
                                            active
                                              ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#F5F3EE]'
                                              : 'border-white/[0.08] bg-[#0B0B0E] text-[#9A968E]'
                                          }`}
                                        >
                                          {cls.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div>
                                    <label className={EDITOR_LABEL_CLASS}>
                                      Развилка при провале
                                    </label>
                                    <select
                                      value={ch.failureNextStageId}
                                      onChange={(e) =>
                                        updateChoice((c) => ({
                                          ...c,
                                          failureNextStageId: e.target.value,
                                        }))
                                      }
                                      className={EDITOR_INPUT_CLASS}
                                    >
                                      <option value="">Завершить квест (с частичной наградой)</option>
                                      {stageIdOptions.map((opt) => (
                                        <option key={opt.id} value={opt.id}>
                                          Перейти к: {opt.title} ({opt.id})
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className={EDITOR_LABEL_CLASS}>
                                      Множитель награды (провал)
                                    </label>
                                    <input
                                      type="number"
                                      step={0.1}
                                      min={0.1}
                                      max={5}
                                      value={ch.failureRewardMultiplier}
                                      onChange={(e) =>
                                        updateChoice((c) => ({
                                          ...c,
                                          failureRewardMultiplier: Number(e.target.value) || 0.7,
                                        }))
                                      }
                                      className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                                    />
                                  </div>
                                </div>

                                <div>
                                  <label className={EDITOR_LABEL_CLASS}>Текст исхода (провал)</label>
                                  <textarea
                                    rows={2}
                                    value={ch.failureNarrative}
                                    onChange={(e) =>
                                      updateChoice((c) => ({
                                        ...c,
                                        failureNarrative: e.target.value,
                                      }))
                                    }
                                    placeholder="Что происходит, если бросок не удался..."
                                    className={EDITOR_INPUT_CLASS}
                                  />
                                </div>

                                <QuestNpcMovesEditor
                                  title="Перемещение NPC при провале проверки"
                                  moves={ch.npcMovesOnFailure}
                                  world={world}
                                  onChange={(next) =>
                                    updateChoice((c) => ({ ...c, npcMovesOnFailure: next }))
                                  }
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                        </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Rewards */}
          <div className={BLOCK_STYLES.rewards.wrapper}>
            <button
              type="button"
              onClick={() => toggleSection('rewards')}
              aria-expanded={Boolean(openSections.rewards)}
              className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${BLOCK_STYLES.rewards.headerHover}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {openSections.rewards ? (
                  <ChevronDown className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.rewards.chevron}`} />
                ) : (
                  <ChevronRight className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.rewards.chevron}`} />
                )}
                <Gift className={`w-4 h-4 shrink-0 ${BLOCK_STYLES.rewards.icon}`} />
                <h4 className={`text-xs font-semibold truncate ${BLOCK_STYLES.rewards.title}`}>
                  Награды за завершение квеста
                </h4>
              </div>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded border whitespace-nowrap ${BLOCK_STYLES.rewards.badge}`}
              >
                {[
                  `${draft.rewards.xp} XP`,
                  `${draft.rewards.gold} зол.`,
                  draft.rewards.siteCoins > 0 ? `${draft.rewards.siteCoins} е-б.` : null,
                  draft.rewards.rpgItemIds.length > 0
                    ? `${draft.rewards.rpgItemIds.length} предм.`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </button>

            {openSections.rewards && (
              <div
                className={`px-3.5 pb-3.5 pt-3 space-y-3 border-t ${BLOCK_STYLES.rewards.divider}`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className={EDITOR_LABEL_CLASS}>Опыт (XP)</label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={draft.rewards.xp}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      rewards: { ...d.rewards, xp: Number(e.target.value) || 0 },
                    }))
                  }
                  className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={EDITOR_LABEL_CLASS}>Золото Элдории</label>
                <input
                  type="number"
                  min={0}
                  max={500000}
                  value={draft.rewards.gold}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      rewards: { ...d.rewards, gold: Number(e.target.value) || 0 },
                    }))
                  }
                  className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={EDITOR_LABEL_CLASS}>Е-баллы (на сайт)</label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={draft.rewards.siteCoins}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      rewards: { ...d.rewards, siteCoins: Number(e.target.value) || 0 },
                    }))
                  }
                  className={`${EDITOR_INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={EDITOR_LABEL_CLASS}>Предмет сайта (награда Элдории)</label>
                <select
                  value={draft.rewards.siteInventoryItemId}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      rewards: { ...d.rewards, siteInventoryItemId: e.target.value },
                    }))
                  }
                  className={EDITOR_INPUT_CLASS}
                >
                  <option value="">Без предмета сайта</option>
                  {eligibleSiteItems.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className={EDITOR_LABEL_CLASS}>
                Предметы снаряжения Элдории ({draft.rewards.rpgItemIds.length} выбрано)
              </label>
              <div className="max-h-40 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#0B0B0E] p-2.5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5">
                {world.equipment.map((eq) => {
                  const checked = draft.rewards.rpgItemIds.includes(eq.id);
                  return (
                    <label
                      key={eq.id}
                      className="flex items-center gap-2 text-[11px] text-[#C7C2B8] cursor-pointer hover:text-[#F5F3EE]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setDraft((d) => ({
                            ...d,
                            rewards: {
                              ...d.rewards,
                              rpgItemIds: checked
                                ? d.rewards.rpgItemIds.filter((x) => x !== eq.id)
                                : [...d.rewards.rpgItemIds, eq.id],
                            },
                          }))
                        }
                        className="accent-[#D4A853]"
                      />
                      <span className="truncate">{eq.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
