import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Dice5,
  Flame,
  Moon,
  RefreshCw,
  ShoppingBag,
  Volume2,
  X,
} from 'lucide-react';
import { resolveCharacterClass } from '../../idleRpg/classes';
import { playAmanGreetingVoiceSfx } from '../../idleRpg/soundEffects';
import { getTalismanById } from '../../idleRpg/talismans';
import {
  RPG_STAT_LABELS,
  type ActiveQuestProgressDTO,
  type IdleRpgStateDTO,
  type LocationAmbientNpc,
  type LocationDefinition,
  type NpcDefinition,
  type QuestCheckOutcomeDTO,
  type QuestCompletionRewardDTO,
  type QuestDefinition,
  type QuestStatCheck,
  type RpgClassId,
  type RpgStatsBlock,
  type TavernPatronDTO,
} from '../../types';
import {
  NPC_SPRITE_URLS,
  PixelHeroSprite,
  PixelNpcSprite,
} from './PixelSprites';
import type { EldoriaWorldView } from './useEldoriaWorld';

export interface EvaluatedQuestProgress {
  stage: QuestDefinition['stages'][string] | undefined;
  visitLoc: LocationDefinition | null | undefined;
  needsVisit: boolean;
  talkNpc: NpcDefinition | null;
  talkNpcLoc: LocationDefinition | null | undefined;
  needsTalk: boolean;
  needsKills: boolean;
  battleLoc: LocationDefinition | null | undefined;
  targetEnemy: EldoriaWorldView['enemies'][number] | null;
  stageReqLoc: LocationDefinition | null | undefined;
  stageNeedsLoc: boolean;
  stageReqNpc: NpcDefinition | null;
  stageReqNpcLoc: LocationDefinition | null | undefined;
  stageNeedsNpc: boolean;
  hasPendingObjectives: boolean;
  choiceLockedByPlace: boolean;
}

export interface EldoriaDialogueOverlayProps {
  world: EldoriaWorldView;
  state: IdleRpgStateDTO;
  currentLocation: LocationDefinition;
  locationNpcs: NpcDefinition[];
  hasPanoramicZoneHeader: boolean;
  heroDisplayName: string;
  needsRest: boolean;
  sleepDurationLabel: string;
  actionsBlockedByFatigue: boolean;
  isBusy: boolean;
  vaultedTalismanIds: string[];
  stageCompletion: QuestCompletionRewardDTO | null;
  stageActiveQuestEntry: ActiveQuestProgressDTO | null;
  stageActiveQuestDef: QuestDefinition | null;
  stageDialogueNpc: NpcDefinition | null;
  stageDialogueQuests: QuestDefinition[];
  activeAmbientNpc: LocationAmbientNpc | null;
  selectedTavernPatron: TavernPatronDTO | null;
  latestOutcome: QuestCheckOutcomeDTO | null;
  nextStoryQuestDef: QuestDefinition | null;
  showCompletedStageQuests: boolean;
  onToggleCompletedStageQuests: () => void;
  evaluateQuestProgress: (
    quest: QuestDefinition,
    aq: ActiveQuestProgressDTO
  ) => EvaluatedQuestProgress;
  computeCheckSuccessChance: (
    check: QuestStatCheck,
    stats: RpgStatsBlock,
    classId: RpgClassId
  ) => { chancePct: number; statBonus: number; classBonus: number };
  onCloseAll: () => void;
  onCloseCompletion: () => void;
  onBackToNpc: () => void;
  onFocusNpc: (npcId: string, openInStage?: boolean) => void;
  onTravel: (locationId: string, pendingNpcId?: string) => void;
  onTalkNpc: (npcId: string, questIdToOpen: string) => void;
  onRest: () => void;
  onOpenNpcShop: (npcId: string) => void;
  onOpenTownShop: () => void;
  onOpenQuestStage: (questId: string) => void;
  onAcceptQuest: (questId: string) => void;
  onChooseQuestOption: (questId: string, choiceId: string) => void;
}

const AMAN_PRIMARY_GREETING =
  'Садись, добрый путник! Чего налить? Сегодня за стойкой сам Aman — налью такого янтарного нектара, что даже усталость после Пепельного Хребта растворится без следа.';

// Temporarily disabled while featuring only AMAN_PRIMARY_GREETING
const AMAN_TEMPORARILY_DISABLED = true;

const AMAN_EXTRA_GREETINGS: readonly string[] = [
  AMAN_PRIMARY_GREETING,
  'Можешь звать меня хранителем хрусталя и королевских рецептов. Брам следит за дубовыми бочками, а я отвечаю за блеск и величие всей таверны «Золотой Кубок»!',
  'Не спеши обратно в подземелья — подними бокал благородного настоя! Драконы подождут, а выдержанный эликсир не любит суеты.',
  'Если кто-то в Элдории усомнится в твоей славе — отправь его ко мне за стойку. После пары тостов в твою честь даже стражники Цитадели начнут брать у тебя автографы!',
];

function DialoguePortraitFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-12 h-12 rounded-lg bg-gradient-to-b from-[#2A1424] to-[#140D18] border border-[#D4A853]/50 flex items-center justify-center shrink-0 overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
      {children}
    </div>
  );
}

function NpcPortraitSprite({
  npc,
  world,
}: {
  npc: NpcDefinition;
  world: EldoriaWorldView;
}) {
  const npcClass = resolveCharacterClass(world.getEquipmentByIds(npc.equippedIds));
  const spriteUrl = NPC_SPRITE_URLS[npc.spriteKey];
  if (npc.spriteKey === 'aman' && spriteUrl) {
    return (
      <img
        src={spriteUrl}
        alt={npc.name}
        draggable={false}
        referrerPolicy="no-referrer"
        className="w-14 h-14 object-contain object-top select-none -mt-0.5"
        style={{ imageRendering: 'pixelated' }}
      />
    );
  }
  return (
    <PixelNpcSprite
      spriteKey={npc.spriteKey}
      name={npc.name}
      fallbackClassId={npcClass.id}
      fallbackGender={npc.gender}
      className="w-11 h-11"
    />
  );
}

export const EldoriaDialogueOverlay: React.FC<EldoriaDialogueOverlayProps> = ({
  world,
  state,
  currentLocation,
  locationNpcs,
  hasPanoramicZoneHeader,
  heroDisplayName,
  needsRest,
  sleepDurationLabel,
  actionsBlockedByFatigue,
  isBusy,
  vaultedTalismanIds,
  stageCompletion,
  stageActiveQuestEntry,
  stageActiveQuestDef,
  stageDialogueNpc,
  stageDialogueQuests,
  activeAmbientNpc,
  selectedTavernPatron,
  latestOutcome,
  nextStoryQuestDef,
  showCompletedStageQuests,
  onToggleCompletedStageQuests,
  evaluateQuestProgress,
  computeCheckSuccessChance,
  onCloseAll,
  onCloseCompletion,
  onBackToNpc,
  onFocusNpc,
  onTravel,
  onTalkNpc,
  onRest,
  onOpenNpcShop,
  onOpenTownShop,
  onOpenQuestStage,
  onAcceptQuest,
  onChooseQuestOption,
}) => {
  const hero = state.hero;
  const fatigueSettings = state.fatigue_settings;

  const [amanGreetingIdx, setAmanGreetingIdx] = useState(0);

  useEffect(() => {
    setAmanGreetingIdx(0);
  }, [stageDialogueNpc?.id]);

  const amanGreetings = useMemo(() => {
    if (!stageDialogueNpc || stageDialogueNpc.id !== 'aman') return [];
    if (AMAN_TEMPORARILY_DISABLED) {
      return [AMAN_PRIMARY_GREETING];
    }
    const seen = new Set<string>();
    const list: string[] = [];
    for (const line of [stageDialogueNpc.greeting, ...AMAN_EXTRA_GREETINGS]) {
      const trimmed = line.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        list.push(trimmed);
      }
    }
    return list;
  }, [stageDialogueNpc]);

  const isModeA = Boolean(stageCompletion);
  const isModeB = Boolean(!isModeA && stageActiveQuestEntry && stageActiveQuestDef);
  const isModeC = Boolean(!isModeA && !isModeB && stageDialogueNpc);
  const isModeD = Boolean(!isModeA && !isModeB && !isModeC && activeAmbientNpc);
  const isModeE = Boolean(
    !isModeA && !isModeB && !isModeC && !isModeD && selectedTavernPatron
  );

  if (!isModeA && !isModeB && !isModeC && !isModeD && !isModeE) {
    return null;
  }

  const isWideMode = isModeA || isModeB;
  const positionClass = hasPanoramicZoneHeader
    ? 'top-12 lg:top-4 max-h-[calc(100%-3.5rem)] lg:max-h-[calc(100%-2rem)]'
    : 'top-3 sm:top-4 max-h-[calc(100%-1.5rem)] sm:max-h-[calc(100%-2rem)]';

  const widthClass = isWideMode
    ? 'w-[calc(100%-1.5rem)] sm:w-[min(580px,calc(100%-2.5rem))]'
    : 'w-[calc(100%-1.5rem)] sm:w-[410px]';

  // MODE A: Quest Completion Epilogue
  if (isModeA && stageCompletion) {
    const completedDef = world.getQuestById(stageCompletion.quest_id);
    const completionNpc = completedDef
      ? world.npcMap[completedDef.npcId] ?? stageDialogueNpc
      : stageDialogueNpc;

    return (
      <div
        role="dialog"
        aria-label={`Завершение задания: ${stageCompletion.quest_title}`}
        className={`absolute right-3 sm:right-5 z-30 flex flex-col rounded-xl border border-[#D4A853]/75 bg-[#120D16]/95 backdrop-blur-md shadow-[0_16px_40px_rgba(0,0,0,0.9)] overflow-hidden ${positionClass} ${widthClass}`}
      >
        <div className="flex items-start justify-between gap-2.5 px-4 pt-3.5 pb-2.5 border-b border-white/[0.08] bg-[#17101D]/85 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <DialoguePortraitFrame>
              {completionNpc ? (
                <NpcPortraitSprite npc={completionNpc} world={world} />
              ) : (
                <Flame className="w-6 h-6 text-[#4ADE80]" />
              )}
            </DialoguePortraitFrame>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#4ADE80]">
                Задание выполнено
              </div>
              <h3 className="font-display text-sm sm:text-base font-semibold text-[#FDE68A] leading-snug truncate">
                {stageCompletion.quest_title}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseAll}
            className="p-1 rounded-lg text-[#ABA69C] hover:text-[#F5F3EE] hover:bg-white/[0.08] cursor-pointer shrink-0"
            aria-label="Закрыть диалог"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-3 overflow-y-auto overscroll-contain space-y-3 flex-1 min-h-0">
          <p className="text-xs sm:text-sm text-[#F5F2EA] leading-relaxed">
            {stageCompletion.outcome.narrative}
          </p>

          {stageCompletion.outcome.roll !== null && (
            <p className="text-xs font-mono text-[#C7C2B8] bg-white/[0.03] border border-white/[0.07] rounded-lg px-3 py-2">
              Проверка ({RPG_STAT_LABELS[stageCompletion.outcome.stat!]}): d20 (
              {stageCompletion.outcome.roll}) + стат ({stageCompletion.outcome.stat_bonus})
              {stageCompletion.outcome.class_bonus
                ? ` + класс (${stageCompletion.outcome.class_bonus})`
                : ''}{' '}
              = {stageCompletion.outcome.total} против DC {stageCompletion.outcome.dc} ·{' '}
              <strong
                className={
                  stageCompletion.outcome.passed ? 'text-[#4ADE80]' : 'text-[#FCA5A5]'
                }
              >
                {stageCompletion.outcome.passed ? 'Успех' : 'Провал'}
              </strong>
            </p>
          )}

          {stageCompletion.talisman_granted && (() => {
            const tal = getTalismanById(stageCompletion.talisman_granted);
            if (!tal) return null;
            return (
              <div className="rounded-xl border border-[#D4A853]/50 bg-[#231D11] px-3 py-2 text-xs flex flex-wrap items-center gap-x-2 gap-y-1">
                <Flame className="w-4 h-4 shrink-0" style={{ color: tal.accentHex }} />
                <span className="font-semibold" style={{ color: tal.accentHex }}>
                  Получена {tal.name} ({tal.powerName})!
                </span>
                <span className="font-mono text-[#F5E0A8]">{tal.buffSummary}</span>
              </div>
            );
          })()}

          {stageCompletion.talisman_submitted && (() => {
            const tal = getTalismanById(stageCompletion.talisman_submitted);
            if (!tal) return null;
            return (
              <div className="rounded-xl border border-[#22C55E]/40 bg-[#102117] px-3 py-2 text-xs flex flex-wrap items-center gap-x-2 gap-y-1 text-[#BBF7D0]">
                <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" />
                <span>
                  <strong>{tal.name}</strong> сдана в Хранилище ({vaultedTalismanIds.length}/12)!
                </span>
              </div>
            );
          })()}

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-white/[0.08]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono">
              <span className="text-[#F5F3EE]">+{stageCompletion.xp_gained} XP</span>
              <span className="text-[#FBBF24]">+{stageCompletion.gold_gained} з.</span>
              {stageCompletion.site_coins_awarded > 0 && (
                <span className="text-[#4ADE80] font-semibold">
                  +{stageCompletion.site_coins_awarded} Е на сайт
                </span>
              )}
              {stageCompletion.rpg_items_awarded.map((it) => (
                <span key={it.id} className="text-[#60A5FA]">
                  +{it.name}
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {nextStoryQuestDef && (() => {
                const nextNpc = world.npcMap[nextStoryQuestDef.npcId];
                const nextLoc = world.getLocationByIdStrict(nextStoryQuestDef.locationId);
                const sameLoc = currentLocation.id === nextStoryQuestDef.locationId;
                const locLocked = nextLoc ? hero.level < nextLoc.minLevel : false;
                return sameLoc ? (
                  <button
                    type="button"
                    onClick={() => onFocusNpc(nextStoryQuestDef.npcId, true)}
                    className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold cursor-pointer"
                  >
                    Глава {nextStoryQuestDef.storylineStep}: к {nextNpc?.name ?? 'NPC'} →
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy || locLocked}
                    onClick={() => onTravel(nextStoryQuestDef.locationId, nextStoryQuestDef.npcId)}
                    className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold cursor-pointer"
                  >
                    {locLocked && nextLoc
                      ? `Глава ${nextStoryQuestDef.storylineStep} (ур. ${nextLoc.minLevel})`
                      : `В «${nextLoc?.name ?? 'город'}» к ${nextNpc?.name ?? 'NPC'} →`}
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={onCloseCompletion}
                className="px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs text-[#C7C2B8] cursor-pointer"
              >
                Продолжить
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // MODE B: Active Quest Dialogue & Skill-Check Choices
  if (isModeB && stageActiveQuestEntry && stageActiveQuestDef) {
    const prog = evaluateQuestProgress(stageActiveQuestDef, stageActiveQuestEntry);
    const {
      stage,
      visitLoc,
      needsVisit,
      talkNpc,
      talkNpcLoc,
      needsTalk,
      needsKills,
      battleLoc,
      targetEnemy,
      stageReqLoc,
      stageNeedsLoc,
      stageReqNpc,
      stageReqNpcLoc,
      stageNeedsNpc,
      hasPendingObjectives,
      choiceLockedByPlace,
    } = prog;
    const questNpc = world.npcMap[stageActiveQuestDef.npcId];
    const grantTal = stageActiveQuestDef.grantsTalismanId
      ? getTalismanById(stageActiveQuestDef.grantsTalismanId)
      : null;

    return (
      <div
        role="dialog"
        aria-label={`Задание: ${stageActiveQuestDef.title}`}
        className={`absolute right-3 sm:right-5 z-30 flex flex-col rounded-xl border border-[#D4A853]/75 bg-[#120D16]/95 backdrop-blur-md shadow-[0_16px_40px_rgba(0,0,0,0.9)] overflow-hidden ${positionClass} ${widthClass}`}
      >
        <div className="flex items-start justify-between gap-2.5 px-4 pt-3.5 pb-2.5 border-b border-white/[0.08] bg-[#17101D]/85 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {questNpc && (
              <DialoguePortraitFrame>
                <NpcPortraitSprite npc={questNpc} world={world} />
              </DialoguePortraitFrame>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#D4A853]">
                <span className="font-semibold">{questNpc?.name ?? 'Наставник'}</span>
                {stageActiveQuestDef.storylineStep && (
                  <span className="text-[#ABA69C]">
                    · Глава {stageActiveQuestDef.storylineStep}/25
                  </span>
                )}
                {grantTal && (
                  <span style={{ color: grantTal.accentHex }}>
                    · {grantTal.name} ({grantTal.buffSummary})
                  </span>
                )}
              </div>
              <h3 className="font-display text-sm sm:text-base font-semibold text-[#FDE68A] leading-snug">
                {stageActiveQuestDef.title}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {stageDialogueNpc && (
              <button
                type="button"
                onClick={onBackToNpc}
                className="px-2 py-1 rounded-md border border-white/12 bg-white/[0.04] hover:bg-white/[0.08] text-[11px] text-[#D5CFC3] cursor-pointer whitespace-nowrap"
              >
                ← К NPC
              </button>
            )}
            <button
              type="button"
              onClick={onCloseAll}
              className="p-1 rounded-lg text-[#ABA69C] hover:text-[#F5F3EE] hover:bg-white/[0.08] cursor-pointer"
              aria-label="Закрыть диалог"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-4 py-3 overflow-y-auto overscroll-contain space-y-3 flex-1 min-h-0">
          {latestOutcome && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs space-y-1 ${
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
                <p className="font-mono text-[11px] opacity-90">
                  d20 ({latestOutcome.roll}) + {RPG_STAT_LABELS[latestOutcome.stat!]} (
                  {latestOutcome.stat_bonus})
                  {latestOutcome.class_bonus ? ` + класс (${latestOutcome.class_bonus})` : ''} ={' '}
                  {latestOutcome.total} против DC {latestOutcome.dc}
                  {latestOutcome.hp_lost > 0 ? ` · −${latestOutcome.hp_lost} HP` : ''}
                </p>
              )}
              <p>{latestOutcome.narrative}</p>
            </div>
          )}

          {hasPendingObjectives ? (
            <div className="space-y-2">
              {needsVisit && visitLoc && (
                <div className="rounded-xl border border-[#38BDF8]/35 bg-[#101924] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="text-xs text-[#BAE6FD]">
                    <span className="font-semibold text-[#7DD3FC]">Цель путешествия:</span>{' '}
                    отправляйтесь в локацию «{visitLoc.name}»
                  </div>
                  <button
                    type="button"
                    disabled={
                      isBusy ||
                      hero.level < visitLoc.minLevel ||
                      hero.is_sleeping ||
                      (visitLoc.type === 'hostile' && hero.is_exhausted)
                    }
                    onClick={() => onTravel(visitLoc.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {hero.level < visitLoc.minLevel
                      ? `Нужен ур. ${visitLoc.minLevel}`
                      : `В «${visitLoc.name}»`}
                  </button>
                </div>
              )}

              {needsTalk && talkNpc && (
                <div className="rounded-xl border border-[#D4A853]/35 bg-[#1C1810] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="text-xs text-[#F5E0A8]">
                    <span className="font-semibold text-[#E5BC6B]">Цель диалога:</span> поговорите
                    с {talkNpc.name}
                    {talkNpcLoc ? ` («${talkNpcLoc.name}»)` : ''}
                  </div>
                  {currentLocation.id === talkNpc.locationId ? (
                    <button
                      type="button"
                      disabled={isBusy || actionsBlockedByFatigue}
                      onClick={() => onTalkNpc(talkNpc.id, stageActiveQuestDef.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Поговорить с {talkNpc.name}
                    </button>
                  ) : talkNpcLoc ? (
                    <button
                      type="button"
                      disabled={
                        isBusy ||
                        hero.level < talkNpcLoc.minLevel ||
                        hero.is_sleeping ||
                        (talkNpcLoc.type === 'hostile' && hero.is_exhausted)
                      }
                      onClick={() => onTravel(talkNpcLoc.id, talkNpc.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {hero.level < talkNpcLoc.minLevel
                        ? `Нужен ур. ${talkNpcLoc.minLevel}`
                        : `К «${talkNpcLoc.name}»`}
                    </button>
                  ) : null}
                </div>
              )}

              {needsKills && (
                <div className="rounded-xl border border-[#FB923C]/35 bg-[#1D1510] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="text-[#FDBA74] font-medium">
                        Боевая цель:{' '}
                        {targetEnemy
                          ? `победите «${targetEnemy.name}»${
                              battleLoc ? ` в «${battleLoc.name}»` : ''
                            }`
                          : `победите врагов в «${battleLoc?.name ?? 'боевой зоне'}»`}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-[#F5F3EE] shrink-0">
                        {stageActiveQuestEntry.kills_done} / {stageActiveQuestEntry.kills_required}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#FB923C] transition-[width] duration-300"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (stageActiveQuestEntry.kills_done /
                                stageActiveQuestEntry.kills_required) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                  {battleLoc && currentLocation.id !== battleLoc.id && (
                    <button
                      type="button"
                      disabled={
                        isBusy ||
                        hero.level < battleLoc.minLevel ||
                        hero.is_sleeping ||
                        (battleLoc.type === 'hostile' && hero.is_exhausted)
                      }
                      onClick={() => onTravel(battleLoc.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {hero.level < battleLoc.minLevel
                        ? `Нужен ур. ${battleLoc.minLevel}`
                        : `В бой: «${battleLoc.name}»`}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : stage ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <h4 className="text-xs sm:text-sm font-semibold text-[#FDE68A]">{stage.title}</h4>
                <p className="text-xs sm:text-sm text-[#F5F2EA] leading-relaxed">
                  {stage.narrative}
                </p>
              </div>

              {stage.dialogue && stage.dialogue.length > 0 && (
                <div className="rounded-xl border border-white/10 bg-black/30 p-2.5 space-y-2">
                  {stage.dialogue.map((line, idx) => {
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
                            ? 'border-white/10 bg-[#181520]'
                            : 'border-[#D4A853]/30 bg-[#1D1812]';
                    const speakerColor =
                      line.speakerRole === 'hero'
                        ? 'text-[#6EE7B7]'
                        : line.speakerRole === 'villain'
                          ? 'text-[#FDBA74]'
                          : line.speakerRole === 'narrator'
                            ? 'text-[#ABA69C]'
                            : 'text-[#FDE68A]';

                    return (
                      <div
                        key={`stage-${stage.id}-dlg-${idx}`}
                        className={`rounded-lg border px-3 py-2 space-y-0.5 ${roleCard}`}
                      >
                        <div className={`text-[11px] font-bold tracking-wide ${speakerColor}`}>
                          {speakerLabel}
                        </div>
                        <p
                          className={`text-xs sm:text-[13px] leading-relaxed ${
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
              )}

              {choiceLockedByPlace && (
                <div className="rounded-xl border border-[#F59E0B]/45 bg-[#241B0E] px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#FDE68A]">
                  <span>
                    {stageNeedsLoc && stageReqLoc
                      ? `Выбор на этом этапе доступен в локации «${stageReqLoc.name}».`
                      : stageNeedsNpc && stageReqNpc
                        ? `Чтобы сделать выбор, найдите ${stageReqNpc.name}${
                            stageReqNpcLoc ? ` в «${stageReqNpcLoc.name}»` : ''
                          }.`
                        : 'Перейдите в нужную локацию для выбора.'}
                  </span>
                  {(stageNeedsLoc ? stageReqLoc : stageReqNpcLoc) && (
                    <button
                      type="button"
                      disabled={
                        isBusy ||
                        hero.level <
                          ((stageNeedsLoc ? stageReqLoc : stageReqNpcLoc)?.minLevel ?? 1) ||
                        hero.is_sleeping ||
                        ((stageNeedsLoc ? stageReqLoc : stageReqNpcLoc)?.type === 'hostile' &&
                          hero.is_exhausted)
                      }
                      onClick={() => {
                        const target = stageNeedsLoc ? stageReqLoc : stageReqNpcLoc;
                        if (!target) return;
                        onTravel(
                          target.id,
                          stageNeedsNpc && stageReqNpc ? stageReqNpc.id : undefined
                        );
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Отправиться
                    </button>
                  )}
                </div>
              )}

              <div className="pt-2.5 border-t border-white/[0.08] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#FDE68A]">Выберите решение</span>
                  {fatigueSettings.quest_cost > 0 && (
                    <span className="text-[11px] text-[#ABA69C]">
                      Завершение:{' '}
                      <span className="font-mono text-[#38BDF8]">
                        −{fatigueSettings.quest_cost} уст.
                      </span>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {stage.choices.map((choice, choiceIdx) => {
                    const calc = choice.check
                      ? computeCheckSuccessChance(choice.check, hero.stats, hero.class_id)
                      : null;
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={isBusy || actionsBlockedByFatigue || choiceLockedByPlace}
                        onClick={() => onChooseQuestOption(stageActiveQuestDef.id, choice.id)}
                        className="group text-left rounded-xl border border-[#D4A853]/65 hover:border-[#FBBF24] bg-gradient-to-r from-[#261D15] via-[#201816] to-[#19131C] hover:from-[#33261B] hover:to-[#241B26] p-2.5 transition-all duration-150 shadow-[0_4px_14px_rgba(0,0,0,0.45)] cursor-pointer disabled:opacity-45"
                      >
                        <div className="flex items-start gap-2.5">
                          <span className="mt-0.5 inline-flex items-center justify-center w-5 h-5 rounded bg-[#D4A853] group-hover:bg-[#FBBF24] text-[#0B0B0E] font-mono text-[11px] font-extrabold shrink-0 transition-colors">
                            {choiceIdx + 1}
                          </span>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-xs sm:text-[13px] font-bold text-[#FFFDF7] group-hover:text-[#FDE68A] leading-snug transition-colors">
                                {choice.label}
                              </span>
                              {calc && choice.check ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0B0B0E]/85 border border-white/15 font-mono text-[10px] font-semibold tabular-nums shrink-0">
                                  <Dice5 className="w-3 h-3 text-[#FBBF24]" />
                                  <span
                                    className={
                                      calc.chancePct >= 70
                                        ? 'text-[#4ADE80]'
                                        : calc.chancePct >= 45
                                          ? 'text-[#FBBF24]'
                                          : 'text-[#FCA5A5]'
                                    }
                                  >
                                    {calc.chancePct}%
                                  </span>
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-[#0E261A] border border-[#4ADE80]/35 text-[10px] font-semibold text-[#86EFAC] shrink-0">
                                  Без риска
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#E3DCCD] leading-snug">
                              {choice.description}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  // MODE C: Standing / Bar-Counter NPC Dialogue + Quests
  if (isModeC && stageDialogueNpc) {
    const npcClass = resolveCharacterClass(world.getEquipmentByIds(stageDialogueNpc.equippedIds));
    const hasShop =
      (stageDialogueNpc.shopItemIds && stageDialogueNpc.shopItemIds.length > 0) ||
      (stageDialogueNpc.shopConsumableIds && stageDialogueNpc.shopConsumableIds.length > 0);
    const canOfferRest = stageDialogueNpc.canRest && !hero.is_sleeping && needsRest;

    const openStageQuests: QuestDefinition[] = [];
    const completedStageQuests: QuestDefinition[] = [];
    for (const q of stageDialogueQuests) {
      const isActiveQ = state.active_quests.some((aq) => aq.quest_id === q.id);
      const isDoneQ =
        state.completed_quest_ids.includes(q.id) ||
        state.daily_completed_quest_ids.includes(q.id);
      if (!isActiveQ && isDoneQ) {
        completedStageQuests.push(q);
      } else {
        openStageQuests.push(q);
      }
    }

    const renderQuestCard = (quest: QuestDefinition) => {
      const activeEntry = state.active_quests.find((aq) => aq.quest_id === quest.id);
      const isDonePermanent = state.completed_quest_ids.includes(quest.id);
      const isDoneToday = state.daily_completed_quest_ids.includes(quest.id);
      const levelLocked = hero.level < quest.minLevel;
      const grantTal = quest.grantsTalismanId ? getTalismanById(quest.grantsTalismanId) : null;
      const submitTal = quest.submitsTalismanId ? getTalismanById(quest.submitsTalismanId) : null;
      const needsKills =
        activeEntry &&
        activeEntry.kills_required > 0 &&
        activeEntry.kills_done < activeEntry.kills_required;
      const battleLoc = quest.requiredBattleLocationId
        ? world.getLocationByIdStrict(quest.requiredBattleLocationId)
        : null;
      const effSiteReward = state.quest_rewards?.[quest.id];
      const displaySiteCoins = effSiteReward ? effSiteReward.site_coins : quest.rewards.siteCoins;
      const displaySiteItemName = effSiteReward
        ? effSiteReward.site_inventory_item_name
        : quest.rewards.siteInventoryItemId
          ? 'Реликвия на сайт'
          : null;

      return (
        <div
          key={quest.id}
          className={`rounded-xl border p-2.5 flex flex-col gap-2 ${
            quest.storylineId === 'twelve_seals' && !isDonePermanent
              ? 'border-[#D4A853]/45 bg-[#1C1612]'
              : isDonePermanent || isDoneToday
                ? 'border-white/[0.06] bg-white/[0.02] opacity-80'
                : 'border-white/[0.08] bg-white/[0.03]'
          }`}
        >
          <div className="space-y-0.5 min-w-0">
            {quest.storylineId === 'twelve_seals' && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-medium text-[#E5BC6B]">
                <span>Глава {quest.storylineStep}/25</span>
                {grantTal && (
                  <span style={{ color: grantTal.accentHex }}>
                    · {grantTal.name} ({grantTal.buffSummary})
                  </span>
                )}
                {submitTal && <span className="text-[#86EFAC]">· Сдача: {submitTal.name}</span>}
                {quest.equipsAllTalismansOnAccept && (
                  <span className="text-[#FDE047] font-semibold">· Все 12 Печатей!</span>
                )}
              </div>
            )}
            <div className="text-xs font-semibold text-[#F5F3EE]">{quest.title}</div>
            <p className="text-[11px] text-[#B5B0A6] leading-snug">{quest.summary}</p>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-mono text-[#C7C2B8]">
              {displaySiteCoins > 0 && (
                <span className="text-[#4ADE80]">+{displaySiteCoins} Е</span>
              )}
              <span className="text-[#FBBF24]">+{quest.rewards.gold} з.</span>
              <span>+{quest.rewards.xp} XP</span>
              {displaySiteItemName && (
                <span className="text-[#E5BC6B]">+{displaySiteItemName}</span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            {activeEntry ? (
              needsKills && battleLoc ? (
                <button
                  type="button"
                  disabled={
                    isBusy ||
                    hero.level < battleLoc.minLevel ||
                    hero.is_sleeping ||
                    (battleLoc.type === 'hostile' && hero.is_exhausted)
                  }
                  onClick={() => onTravel(battleLoc.id)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#FB923C] hover:bg-[#F97316] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  В бой ({activeEntry.kills_done}/{activeEntry.kills_required})
                </button>
              ) : (
                <button
                  type="button"
                  disabled={actionsBlockedByFatigue}
                  onClick={() => onOpenQuestStage(quest.id)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] disabled:opacity-40 text-[#052E16] text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  Продолжить диалог
                </button>
              )
            ) : isDonePermanent ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#4ADE80]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Выполнено
              </span>
            ) : isDoneToday ? (
              <span className="text-[11px] text-[#9A968E]">Выполнено сегодня</span>
            ) : (
              <button
                type="button"
                disabled={isBusy || levelLocked || actionsBlockedByFatigue}
                onClick={() => onAcceptQuest(quest.id)}
                className="w-full px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                {levelLocked ? `Нужен ур. ${quest.minLevel}` : 'Принять задание'}
              </button>
            )}
          </div>
        </div>
      );
    };

    return (
      <div
        role="dialog"
        aria-label={`Диалог с ${stageDialogueNpc.name}`}
        className={`absolute right-3 sm:right-5 z-30 flex flex-col rounded-xl border border-[#D4A853]/75 bg-[#120D16]/95 backdrop-blur-md shadow-[0_16px_40px_rgba(0,0,0,0.9)] overflow-hidden ${positionClass} ${widthClass}`}
      >
        <div className="flex items-start justify-between gap-2.5 px-4 pt-3.5 pb-2.5 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <DialoguePortraitFrame>
              <NpcPortraitSprite npc={stageDialogueNpc} world={world} />
            </DialoguePortraitFrame>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-display font-semibold text-[#FDE68A] leading-tight truncate">
                {stageDialogueNpc.name}
              </div>
              <div className="text-[11px] text-[#C7B69B] leading-snug mt-0.5">
                <span className="font-semibold" style={{ color: npcClass.accentHex }}>
                  {npcClass.name}
                </span>
                <span className="text-[#ABA69C]"> · {stageDialogueNpc.roleTitle}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseAll}
            className="p-1 rounded-lg text-[#ABA69C] hover:text-[#F5F3EE] hover:bg-white/[0.08] cursor-pointer shrink-0"
            aria-label="Завершить диалог"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pb-3.5 overflow-y-auto overscroll-contain space-y-2.5 flex-1 min-h-0">
          {stageDialogueNpc.id === 'aman' && amanGreetings.length > 0 ? (
            <div className="pt-2.5 border-t border-white/[0.08] space-y-2">
              <p className="text-xs sm:text-sm text-[#F5F2EA] leading-relaxed">
                «{amanGreetings[amanGreetingIdx % amanGreetings.length]}»
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => playAmanGreetingVoiceSfx(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#D4A853]/45 bg-[#241A14] hover:bg-[#31231A] text-[11px] font-medium text-[#FDE68A] transition-colors cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Озвучить</span>
                </button>
                {amanGreetings.length > 1 && (
                  <div className="flex items-center gap-2 ml-auto">
                    <span className="text-[10px] font-mono tabular-nums text-[#ABA69C]">
                      {(amanGreetingIdx % amanGreetings.length) + 1} / {amanGreetings.length}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setAmanGreetingIdx((prev) => (prev + 1) % amanGreetings.length)
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#D4A853]/45 bg-[#241A14] hover:bg-[#31231A] text-[11px] font-medium text-[#FDE68A] transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Другое приветствие</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs sm:text-sm text-[#F5F2EA] leading-relaxed pt-2.5 border-t border-white/[0.08]">
              «{stageDialogueNpc.greeting}»
            </p>
          )}

          {(canOfferRest || hasShop) && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {canOfferRest && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onRest}
                  className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#818CF8]/45 bg-[#161830] hover:bg-[#1E2140] text-xs font-medium text-[#C7D2FE] transition-colors cursor-pointer"
                >
                  <Moon className="w-3.5 h-3.5 shrink-0" />
                  <span>Лечь спать ({sleepDurationLabel})</span>
                </button>
              )}
              {hasShop && (
                <button
                  type="button"
                  onClick={() => onOpenNpcShop(stageDialogueNpc.id)}
                  className="flex-1 min-w-[120px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4A853]/45 bg-[#241C0E] hover:bg-[#312512] text-xs font-medium text-[#F5E0A8] transition-colors cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                  <span>Лавка</span>
                </button>
              )}
            </div>
          )}

          {stageDialogueQuests.length > 0 && (
            <div className="pt-2 border-t border-white/[0.08] space-y-2">
              {openStageQuests.length > 0 ? (
                <div className="space-y-2">{openStageQuests.map(renderQuestCard)}</div>
              ) : (
                <p className="text-[11px] text-[#9A968E]">
                  Все доступные поручения этого персонажа уже выполнены.
                </p>
              )}

              {completedStageQuests.length > 0 && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={onToggleCompletedStageQuests}
                    aria-expanded={showCompletedStageQuests}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-white/[0.12] bg-white/[0.03] hover:bg-white/[0.07] hover:border-[#D4A853]/40 text-[11px] font-medium text-[#C7C2B8] hover:text-[#F5F3EE] transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-3 h-3 text-[#4ADE80]" />
                    <span>
                      {showCompletedStageQuests
                        ? 'Скрыть выполненные'
                        : 'Выполненные задания'}{' '}
                      ({completedStageQuests.length})
                    </span>
                    {showCompletedStageQuests ? (
                      <ChevronUp className="w-3 h-3 opacity-80" />
                    ) : (
                      <ChevronDown className="w-3 h-3 opacity-80" />
                    )}
                  </button>
                  {showCompletedStageQuests && (
                    <div className="space-y-2">{completedStageQuests.map(renderQuestCard)}</div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // MODE D: Ambient Townsfolk Dialogue
  if (isModeD && activeAmbientNpc) {
    const hasShopNpc = locationNpcs.some(
      (n) =>
        (n.shopItemIds && n.shopItemIds.length > 0) ||
        (n.shopConsumableIds && n.shopConsumableIds.length > 0)
    );
    return (
      <div
        role="dialog"
        aria-label={`Реплика: ${activeAmbientNpc.name}`}
        className={`absolute right-3 sm:right-5 z-30 flex flex-col rounded-xl border border-[#D4A853]/75 bg-[#120D16]/95 backdrop-blur-md shadow-[0_16px_40px_rgba(0,0,0,0.9)] overflow-hidden ${positionClass} ${widthClass}`}
      >
        <div className="flex items-start justify-between gap-2.5 px-4 pt-3.5 pb-2.5 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <DialoguePortraitFrame>
              <PixelNpcSprite
                spriteKey={activeAmbientNpc.spriteKey}
                name={activeAmbientNpc.name}
                className="w-11 h-11"
              />
            </DialoguePortraitFrame>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-display font-semibold text-[#FDE68A] leading-tight truncate">
                {activeAmbientNpc.name}
              </div>
              <div className="text-[11px] text-[#C7B69B] leading-snug mt-0.5">
                {activeAmbientNpc.roleTitle}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseAll}
            className="p-1 rounded-lg text-[#ABA69C] hover:text-[#F5F3EE] hover:bg-white/[0.08] cursor-pointer shrink-0"
            aria-label="Закрыть реплику"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pb-3.5 overflow-y-auto overscroll-contain space-y-2.5 flex-1 min-h-0">
          <p className="text-xs sm:text-sm text-[#F5F2EA] leading-relaxed pt-2.5 border-t border-white/[0.08]">
            «{activeAmbientNpc.line}»
          </p>

          {activeAmbientNpc.quickAction === 'rest' && !hero.is_sleeping && needsRest && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onRest}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#818CF8]/45 bg-[#161830] hover:bg-[#1E2140] text-xs font-medium text-[#C7D2FE] transition-colors cursor-pointer"
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Лечь спать ({sleepDurationLabel}) · 100% уст. и HP</span>
            </button>
          )}
          {activeAmbientNpc.quickAction === 'open_shop' && hasShopNpc && (
            <button
              type="button"
              onClick={onOpenTownShop}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4A853]/45 bg-[#241C0E] hover:bg-[#312512] text-xs font-medium text-[#F5E0A8] transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Открыть городскую лавку</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // MODE E: Visiting Player Hero at Tavern Table
  if (isModeE && selectedTavernPatron) {
    return (
      <div
        role="dialog"
        aria-label={`Гость таверны: ${selectedTavernPatron.character_name}`}
        className={`absolute right-3 sm:right-5 z-30 flex flex-col rounded-xl border border-[#D4A853]/75 bg-[#120D16]/95 backdrop-blur-md shadow-[0_16px_40px_rgba(0,0,0,0.9)] overflow-hidden ${positionClass} ${widthClass}`}
      >
        <div className="flex items-start justify-between gap-2.5 px-4 pt-3.5 pb-2.5 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <DialoguePortraitFrame>
              <PixelHeroSprite
                classId={selectedTavernPatron.class_id}
                gender={selectedTavernPatron.gender}
                className="w-10 h-10"
              />
            </DialoguePortraitFrame>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-display font-semibold text-[#FDE68A] leading-tight truncate">
                {selectedTavernPatron.character_name}
              </div>
              <div className="text-[11px] text-[#ABA69C] flex items-center gap-1.5 flex-wrap mt-0.5">
                <span style={{ color: selectedTavernPatron.class_accent_hex }}>
                  {selectedTavernPatron.class_name}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-[#E5E2DC]">
                  Ур. {selectedTavernPatron.level}
                </span>
                {selectedTavernPatron.username.toLowerCase() !==
                  selectedTavernPatron.character_name.toLowerCase() && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#8E8A82]">@{selectedTavernPatron.username}</span>
                  </>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseAll}
            className="p-1 rounded-lg text-[#ABA69C] hover:text-[#F5F3EE] hover:bg-white/[0.08] cursor-pointer shrink-0"
            aria-label="Закрыть карточку гостя"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pb-3.5 overflow-y-auto overscroll-contain space-y-2.5 flex-1 min-h-0">
          <p className="text-xs sm:text-sm text-[#F5F2EA] leading-relaxed pt-2.5 border-t border-white/[0.08]">
            «{selectedTavernPatron.toast_line}»
          </p>
          <div className="pt-2 border-t border-white/[0.06] text-[11px] text-[#ABA69C] flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
            <span>Побед: {selectedTavernPatron.battles_won}</span>
            <span aria-hidden="true">·</span>
            <span>Заданий: {selectedTavernPatron.quests_completed_count}</span>
            {selectedTavernPatron.equipped_weapon_name && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#D4A853]">
                  {selectedTavernPatron.equipped_weapon_name}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return null;
};
