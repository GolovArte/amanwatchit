import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Dice5,
  Flame,
  Hammer,
  Moon,
  Package,
  RefreshCw,
  ShoppingBag,
  Swords,
  UserMinus,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import { isNpcRecruitable } from '../../idleRpg/stageSpec';
import {
  CASTLE_MAID_NPC_ID,
  CASTLE_UGOLYOK_NPC_ID,
  isCastleMaidNpcId,
  type CastleGameHost,
} from '../../idleRpg/castleLife';
import {
  isCustomAudioTrackPlaying,
  playAmanGreetingVoiceSfx,
  playCustomAudioSequence,
  playCustomAudioTrack,
  stopDialogueAudio,
  subscribeCustomAudioState,
} from '../../idleRpg/soundEffects';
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
  type QuestDialogueLine,
  type QuestStatCheck,
  type RpgClassId,
  type RpgHeroGender,
  type RpgStatsBlock,
  type TavernPatronDTO,
} from '../../types';
import { PixelHeroSprite, PixelNpcSprite } from './PixelSprites';
import type { EldoriaWorldView } from './useEldoriaWorld';

export interface EvaluatedQuestProgress {
  stage: QuestDefinition['stages'][string] | undefined;
  visitLoc: LocationDefinition | null | undefined;
  needsVisit: boolean;
  talkNpc: NpcDefinition | null;
  talkNpcLoc: LocationDefinition | null | undefined;
  needsTalk: boolean;
  needsKills: boolean;
  needsSkirmish: boolean;
  needsRestToZero: boolean;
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
  safeTopPx?: number;
  safeBottomPx?: number;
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
  onStartQuestSkirmish?: (questId: string) => void;
  onRecruitCompanion?: (npcId: string) => void;
  onDismissCompanion?: (npcId: string) => void;
  snezhokRoomGreeting?: string | null;
  snezhokRoomGreetingAudioUrl?: string | null;
  onCycleSnezhokComment?: () => void;
  ugolyokRoomGreeting?: string | null;
  ugolyokRoomGreetingAudioUrl?: string | null;
  onCycleUgolyokComment?: () => void;
  onOpenCastleBlackjack?: (preferredHost?: CastleGameHost) => void;
  onOpenCastleConstruction?: () => void;
  onOpenCastleInventory?: () => void;
  castleActiveBuildSummary?: React.ReactNode;
  hiddenForCutscene?: boolean;
  onActiveSpeakerChange?: (speakerName: string | null) => void;
}

const AMAN_PRIMARY_GREETING =
  'Садись, добрый путник! Чего налить? Сегодня за стойкой сам Aman — налью такого янтарного нектара, что даже усталость после Пепельного Хребта растворится без следа.';

const AMAN_FALLBACK_AUDIO_URL =
  '/assets/aistudio/Generated_Audio_December_17__2026_-_8_19PM_e5552006.ogg';

// Shared horizontal reservation keeping the bottom dock strictly to the left of the enlarged NPC sprite on sm+ screens
const PORTRAIT_SLOT_CLASS =
  'w-28 h-28 sm:w-[176px] sm:h-[176px] md:w-[204px] md:h-[204px] lg:w-[228px] lg:h-[228px] xl:w-[268px] xl:h-[268px] max-h-full max-w-[38vw]';
const PORTRAIT_DOCK_RESERVE_CLASS =
  'sm:pl-4 sm:pr-[204px] md:pl-5 md:pr-[240px] lg:pl-6 lg:pr-[264px] xl:pl-7 xl:pr-[312px] sm:justify-end';

type BubbleTone = 'npc' | 'hero' | 'villain' | 'narrator';

interface SpeakerPortraitSpec {
  kind: 'npc' | 'hero';
  spriteKey: string;
  name: string;
  roleTitle?: string;
  gender?: RpgHeroGender;
  classId?: RpgClassId;
}

interface ActiveSpeechBubble {
  speakerKey: string | null;
  fallbackSpeakerLabel?: string | null;
  speakerRoleTitle?: string | null;
  portrait?: SpeakerPortraitSpec | null;
  text: string;
  tone: BubbleTone;
  quoteWrapped?: boolean;
  isAudioPlaying?: boolean;
  hasAudio?: boolean;
  onToggleAudio?: () => void;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(max, value));
}

function getContiguousVoicedSegment(
  lines: readonly QuestDialogueLine[],
  startIdx: number
): { lineIdx: number; url: string }[] {
  const entries: { lineIdx: number; url: string }[] = [];
  for (let idx = startIdx; idx < lines.length; idx += 1) {
    const line = lines[idx];
    if (!line || line.speakerRole === 'hero') break;
    const url = line.audioUrl?.trim();
    if (!url) break;
    entries.push({ lineIdx: idx, url });
  }
  return entries;
}

function resolveDialogueLineNpc(
  line: QuestDialogueLine,
  world: EldoriaWorldView
): NpcDefinition | null {
  if (line.npcId && world.npcMap[line.npcId]) {
    return world.npcMap[line.npcId];
  }
  if (line.speakerRole === 'hero' || line.speakerRole === 'narrator') {
    return null;
  }
  const baseSpeaker = line.speaker
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (baseSpeaker.length < 2) return null;

  for (const npc of world.npcs) {
    if (npc.name.toLowerCase() === baseSpeaker) return npc;
  }
  for (const npc of world.npcs) {
    const npcNameLower = npc.name.toLowerCase();
    if (baseSpeaker.includes(npcNameLower) || npcNameLower.includes(baseSpeaker)) {
      return npc;
    }
  }
  const firstToken = baseSpeaker.split(/\s+/)[0];
  if (firstToken && firstToken.length >= 4) {
    for (const npc of world.npcs) {
      const tokens = npc.name.toLowerCase().split(/\s+/);
      if (tokens.includes(firstToken)) return npc;
    }
  }
  return null;
}

function getBubbleToneClasses(tone: BubbleTone): {
  surface: string;
  tail: string;
  text: string;
} {
  switch (tone) {
    case 'hero':
      return {
        surface: 'border-[#4ADE80]/75 bg-[#0D1A15]/95 shadow-[0_12px_32px_rgba(0,0,0,0.8)]',
        tail: 'border-[#4ADE80]/75 bg-[#0D1A15]',
        text: 'text-[#ECFDF5]',
      };
    case 'villain':
      return {
        surface: 'border-[#FB923C]/75 bg-[#1E1110]/95 shadow-[0_12px_32px_rgba(0,0,0,0.8)]',
        tail: 'border-[#FB923C]/75 bg-[#1E1110]',
        text: 'text-[#FFF7ED]',
      };
    case 'narrator':
      return {
        surface: 'border-white/25 bg-[#121118]/92 shadow-[0_12px_30px_rgba(0,0,0,0.75)]',
        tail: 'border-white/25 bg-[#121118]',
        text: 'italic text-[#DDD7CC]',
      };
    default:
      return {
        surface: 'border-[#D4A853]/80 bg-[#141118]/95 shadow-[0_12px_32px_rgba(0,0,0,0.82)]',
        tail: 'border-[#D4A853]/80 bg-[#141118]',
        text: 'text-[#F8F4EC]',
      };
  }
}

interface PortraitSpotlightDialogueProps {
  bubble: ActiveSpeechBubble;
  bottomDockRef: React.RefObject<HTMLDivElement | null>;
  safeTopPx: number;
  safeBottomPx: number;
  hidden: boolean;
}

const PortraitSpotlightDialogue: React.FC<PortraitSpotlightDialogueProps> = ({
  bubble,
  bottomDockRef,
  safeTopPx,
  safeBottomPx,
  hidden,
}) => {
  const [dockHeightPx, setDockHeightPx] = useState(140);

  useEffect(() => {
    const updateDockHeight = () => {
      const dockEl = bottomDockRef.current;
      const nextHeight = !dockEl
        ? Math.max(18, safeBottomPx + 14)
        : Math.max(76, Math.round(dockEl.getBoundingClientRect().height + safeBottomPx + 16));
      setDockHeightPx((prev) => (prev === nextHeight ? prev : nextHeight));
    };

    let rafId = 0;
    const scheduleUpdate = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        updateDockHeight();
      });
    };

    updateDockHeight();
    const dockEl = bottomDockRef.current;
    let ro: ResizeObserver | null = null;
    if (dockEl && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scheduleUpdate);
      ro.observe(dockEl);
    }
    window.addEventListener('resize', scheduleUpdate);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', scheduleUpdate);
    };
  }, [bottomDockRef, safeBottomPx, bubble.text]);

  const toneClasses = getBubbleToneClasses(bubble.tone);
  const formattedText =
    bubble.quoteWrapped === false ? bubble.text : `«${bubble.text}»`;
  const portrait = bubble.portrait ?? null;
  const speakerName = portrait?.name ?? bubble.fallbackSpeakerLabel ?? null;
  const speakerRole = portrait?.roleTitle ?? bubble.speakerRoleTitle ?? null;
  const portraitGlow =
    bubble.tone === 'villain'
      ? 'radial-gradient(circle at 55% 58%, rgba(251, 146, 60, 0.28) 0%, rgba(185, 28, 28, 0.14) 42%, rgba(0, 0, 0, 0) 74%)'
      : 'radial-gradient(circle at 55% 58%, rgba(212, 168, 83, 0.28) 0%, rgba(167, 139, 250, 0.12) 44%, rgba(0, 0, 0, 0) 74%)';
  const bubblePaddingBottomPx = Math.max(0, dockHeightPx - Math.max(0, safeBottomPx));

  return (
    <div
      style={{
        opacity: hidden ? 0 : 1,
      }}
      className="pointer-events-none absolute inset-0 z-[35] transition-opacity duration-200"
    >
      {/* Dimmed background scrim giving cinematic spotlight to the speaking character */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-l from-[#07060C]/88 via-[#0A0912]/66 to-[#08070E]/38 backdrop-blur-[2px]"
      />

      {/* Fixed dialogue stage: on mobile (< sm) keeps portrait+phrase in upper 60% above dock; on sm+ reserves a dedicated right column for the full uncovered sprite */}
      <div
        style={{
          paddingTop: `${Math.max(8, safeTopPx + 8)}px`,
          paddingBottom: `${Math.max(0, safeBottomPx)}px`,
        }}
        className="absolute inset-0"
      >
        <div
          className="relative w-full h-full"
        >
          <div
            className={`absolute inset-x-0 top-0 bottom-[40%] sm:bottom-0 px-3 sm:px-4 md:px-5 lg:px-6 xl:px-7 pb-2 flex items-end ${
              portrait ? 'justify-end' : 'justify-center'
            } gap-2.5 sm:gap-4`}
          >
          {/* NPC Phrase Box column positioned directly to the left of the enlarged sprite */}
          <div
            style={{
              paddingBottom: portrait ? `${bubblePaddingBottomPx}px` : undefined,
            }}
            className={`flex-1 min-w-0 h-full flex items-center max-sm:!pb-0 ${
              portrait ? 'justify-end sm:items-end sm:pb-2' : 'justify-center'
            }`}
          >
            <div
              className={`relative w-full max-w-[540px] sm:mb-4 ${
                bubble.hasAudio && !hidden ? 'pointer-events-auto' : 'pointer-events-none'
              }`}
            >
              <div
                role={bubble.hasAudio ? 'button' : undefined}
                tabIndex={bubble.hasAudio ? 0 : undefined}
                onClick={bubble.hasAudio ? bubble.onToggleAudio : undefined}
                onKeyDown={
                  bubble.hasAudio
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          bubble.onToggleAudio?.();
                        }
                      }
                    : undefined
                }
                title={
                  bubble.hasAudio
                    ? bubble.isAudioPlaying
                      ? 'Нажмите, чтобы остановить озвучку'
                      : 'Нажмите, чтобы озвучить фразу'
                    : undefined
                }
                className={`relative rounded-2xl border px-4 py-3 sm:px-5 sm:py-4 backdrop-blur-xl max-h-[38vh] sm:max-h-[260px] overflow-y-auto overscroll-contain ${
                  toneClasses.surface
                } ${
                  bubble.hasAudio
                    ? 'cursor-pointer hover:brightness-110 transition-[filter,border-color]'
                    : ''
                } ${bubble.isAudioPlaying ? 'ring-1 ring-[#FBBF24]/80' : ''}`}
              >
                {speakerName && (
                  <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span
                      className={`text-xs sm:text-sm font-bold tracking-wide ${
                        bubble.tone === 'villain' ? 'text-[#FDBA74]' : 'text-[#F5D07A]'
                      }`}
                    >
                      {speakerName}
                    </span>
                    {speakerRole && (
                      <span className="text-[10px] sm:text-[11px] text-[#BFB8AA] truncate">
                        {speakerRole}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex items-start gap-2.5">
                  <p className={`text-[13px] sm:text-[15px] leading-relaxed font-medium ${toneClasses.text}`}>
                    {formattedText}
                  </p>
                  {bubble.hasAudio && (
                    <Volume2
                      className={`w-4 h-4 mt-0.5 shrink-0 transition-colors ${
                        bubble.isAudioPlaying ? 'text-[#FDE68A]' : 'text-[#D4A853]/85'
                      }`}
                    />
                  )}
                </div>
              </div>

              {/* Right-pointing tail aimed toward the enlarged speaking character sprite */}
              {portrait && (
                <span
                  aria-hidden="true"
                  className={`hidden sm:block pointer-events-none absolute top-1/2 -right-[7px] -translate-y-1/2 w-3.5 h-3.5 rotate-45 border-t border-r ${toneClasses.tail}`}
                />
              )}
            </div>
          </div>

          {/* Enlarged Speaking Character Sprite anchored steadily in its own unobstructed right-hand column */}
          {portrait && (() => {
            const isRadiantThird = portrait.name === 'Третья личность';
            const isRadiantSecond = portrait.name === 'Вторая личность';
            const isRadiantEntity = isRadiantThird || isRadiantSecond;
            return (
              <div
                key={`${portrait.kind}:${portrait.spriteKey}:${portrait.name}`}
                className={`relative shrink-0 ${PORTRAIT_SLOT_CLASS} flex items-end justify-center self-end`}
              >
                <div
                  aria-hidden="true"
                  style={{
                    background: isRadiantSecond
                      ? 'radial-gradient(circle at 55% 56%, rgba(255, 255, 255, 0.72) 0%, rgba(244, 114, 182, 0.36) 44%, rgba(0, 0, 0, 0) 76%)'
                      : isRadiantThird
                        ? 'radial-gradient(circle at 55% 56%, rgba(254, 240, 138, 0.62) 0%, rgba(167, 139, 250, 0.38) 44%, rgba(0, 0, 0, 0) 76%)'
                        : portraitGlow,
                  }}
                  className={`pointer-events-none absolute -inset-5 sm:-inset-7 rounded-full blur-xl ${
                    isRadiantEntity ? 'animate-pulse' : ''
                  }`}
                />
                <div
                  className={`relative w-full h-full ${
                    isRadiantEntity ? 'animate-pulse' : 'drop-shadow-[0_14px_30px_rgba(0,0,0,0.9)]'
                  }`}
                  style={
                    isRadiantSecond
                      ? {
                          filter:
                            'brightness(1.32) contrast(1.1) drop-shadow(0 0 18px rgba(255,255,255,0.95)) drop-shadow(0 0 36px rgba(244,114,182,0.8))',
                        }
                      : isRadiantThird
                        ? {
                            filter:
                              'brightness(1.24) contrast(1.06) drop-shadow(0 0 16px rgba(251,191,36,0.95)) drop-shadow(0 0 32px rgba(167,139,250,0.85))',
                          }
                        : undefined
                  }
                >
                  {portrait.kind === 'hero' ? (
                    <PixelHeroSprite
                      classId={portrait.classId ?? 'wanderer'}
                      gender={portrait.gender ?? 'male'}
                      className="w-full h-full"
                    />
                  ) : (
                    <PixelNpcSprite
                      spriteKey={portrait.spriteKey}
                      name={portrait.name}
                      fallbackGender={portrait.gender ?? 'male'}
                      className="w-full h-full"
                    />
                  )}
                </div>
              </div>
            );
          })()}
          </div>
        </div>
      </div>
    </div>
  );
};

export const EldoriaDialogueOverlay: React.FC<EldoriaDialogueOverlayProps> = ({
  world,
  state,
  currentLocation,
  locationNpcs,
  safeTopPx = 0,
  safeBottomPx = 0,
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
  onStartQuestSkirmish,
  onRecruitCompanion,
  onDismissCompanion,
  snezhokRoomGreeting,
  snezhokRoomGreetingAudioUrl,
  onCycleSnezhokComment,
  ugolyokRoomGreeting,
  ugolyokRoomGreetingAudioUrl,
  onCycleUgolyokComment,
  onOpenCastleBlackjack,
  onOpenCastleConstruction,
  onOpenCastleInventory,
  castleActiveBuildSummary,
  hiddenForCutscene = false,
  onActiveSpeakerChange,
}) => {
  const hero = state.hero;
  const fatigueSettings = state.fatigue_settings;

  const overlayRootRef = useRef<HTMLDivElement | null>(null);
  const bottomDockRef = useRef<HTMLDivElement | null>(null);

  const isModeA = Boolean(stageCompletion);
  const isModeB = Boolean(!isModeA && stageActiveQuestEntry && stageActiveQuestDef);
  const isModeC = Boolean(!isModeA && !isModeB && stageDialogueNpc);
  const isModeD = Boolean(!isModeA && !isModeB && !isModeC && activeAmbientNpc);
  const isModeE = Boolean(
    !isModeA && !isModeB && !isModeC && !isModeD && selectedTavernPatron
  );

  const modeBProg = useMemo(() => {
    if (!isModeB || !stageActiveQuestEntry || !stageActiveQuestDef) return null;
    return evaluateQuestProgress(stageActiveQuestDef, stageActiveQuestEntry);
  }, [evaluateQuestProgress, isModeB, stageActiveQuestDef, stageActiveQuestEntry]);

  const modeBDialogueLines = useMemo(() => {
    if (!modeBProg || modeBProg.hasPendingObjectives || !modeBProg.stage?.dialogue) {
      return [];
    }
    return modeBProg.stage.dialogue;
  }, [modeBProg]);

  const stageIdentityKey =
    isModeB && stageActiveQuestDef?.id && modeBProg?.stage?.id
      ? `${stageActiveQuestDef.id}::${modeBProg.stage.id}`
      : '';

  const modeBHasDialogue = isModeB && modeBDialogueLines.length > 0;
  const stageEntryKey =
    isModeB && stageIdentityKey
      ? `${stageIdentityKey}::${modeBHasDialogue ? 'dlg' : 'obj'}`
      : '';

  const [dialogueCursor, setDialogueCursor] = useState<{
    stageKey: string;
    lineIdx: number;
  }>({ stageKey: '', lineIdx: 0 });
  const [reachedEndStageKey, setReachedEndStageKey] = useState<string>('');
  const skipOpeningHeroLineStageKeyRef = useRef<string | null>(null);
  const resolvedStageStartRef = useRef<{ key: string; startIdx: number } | null>(null);
  const stageEntryKeyRef = useRef<string>(stageEntryKey);
  stageEntryKeyRef.current = stageEntryKey;
  const modeBDialogueLinesRef = useRef(modeBDialogueLines);
  modeBDialogueLinesRef.current = modeBDialogueLines;
  const activeSequenceEntriesRef = useRef<{ lineIdx: number; url: string }[]>([]);
  const [playingStageTrackIdx, setPlayingStageTrackIdx] = useState<number | null>(null);
  const [playingSingleAudioUrl, setPlayingSingleAudioUrl] = useState<string | null>(null);
  const [activeAudioUrl, setActiveAudioUrl] = useState<string | null>(null);
  const isAnyDialogueModeOpen = isModeA || isModeB || isModeC || isModeD || isModeE;
  const wasAnyDialogueModeOpenRef = useRef<boolean>(isAnyDialogueModeOpen);

  // Derive the effective line index for the current stage so a longer prior stage's index never leaks across transitions.
  const activeLineIdx =
    stageEntryKey && dialogueCursor.stageKey === stageEntryKey
      ? dialogueCursor.lineIdx
      : resolvedStageStartRef.current?.key === stageEntryKey
        ? resolvedStageStartRef.current.startIdx
        : 0;

  const setActiveLineForStage = useCallback((nextIdx: number, expectedStageKey?: string) => {
    const targetKey = expectedStageKey ?? stageEntryKeyRef.current;
    if (!targetKey || targetKey !== stageEntryKeyRef.current) return;
    setDialogueCursor({ stageKey: targetKey, lineIdx: nextIdx });
  }, []);

  // Collect the contiguous non-hero voiced segment containing the current line (for the "Озвучить всё" button)
  const voicedStageEntries = useMemo(() => {
    if (modeBDialogueLines.length === 0) return [];
    const safeIdx = clamp(activeLineIdx, 0, modeBDialogueLines.length - 1);
    let blockStart = safeIdx;
    if (modeBDialogueLines[blockStart]?.speakerRole === 'hero') {
      return [];
    }
    while (blockStart > 0 && modeBDialogueLines[blockStart - 1]?.speakerRole !== 'hero') {
      blockStart -= 1;
    }
    return getContiguousVoicedSegment(modeBDialogueLines, blockStart);
  }, [modeBDialogueLines, activeLineIdx]);

  const playVoicedSegment = useCallback(
    (lines: readonly QuestDialogueLine[], startIdx: number, forceUnmuted = false): boolean => {
      stopDialogueAudio();
      setPlayingStageTrackIdx(null);
      setPlayingSingleAudioUrl(null);
      const sequenceStageKey = stageEntryKeyRef.current;
      const segment = getContiguousVoicedSegment(lines, startIdx);
      activeSequenceEntriesRef.current = segment;
      if (segment.length === 0) {
        return false;
      }
      if (segment.length === 1) {
        const url = segment[0].url;
        const started = playCustomAudioTrack(url, {
          forceUnmuted,
          onEnded: () => setPlayingSingleAudioUrl(null),
        });
        if (started) {
          setPlayingSingleAudioUrl(url);
        }
        return started;
      }
      const urls = segment.map((e) => e.url);
      const started = playCustomAudioSequence(urls, {
        forceUnmuted,
        onTrackChange: (_url, idx) => {
          if (sequenceStageKey !== stageEntryKeyRef.current) return;
          setPlayingStageTrackIdx(idx >= 0 ? idx : null);
          if (idx >= 0) {
            const entry = activeSequenceEntriesRef.current[idx];
            if (entry) {
              setActiveLineForStage(entry.lineIdx, sequenceStageKey);
            }
          }
        },
      });
      if (!started) {
        setPlayingStageTrackIdx(null);
      }
      return started;
    },
    [setActiveLineForStage]
  );

  useEffect(() => {
    return subscribeCustomAudioState(setActiveAudioUrl);
  }, []);

  useEffect(() => {
    if (!stageEntryKey) {
      resolvedStageStartRef.current = null;
      setDialogueCursor({ stageKey: '', lineIdx: 0 });
      setReachedEndStageKey('');
      return;
    }
    // Entering or switching any quest stage immediately silences any NPC greeting or prior audio
    stopDialogueAudio();
    setPlayingStageTrackIdx(null);
    setPlayingSingleAudioUrl(null);

    const lines = modeBDialogueLinesRef.current;
    if (resolvedStageStartRef.current?.key === stageEntryKey) {
      setDialogueCursor({ stageKey: stageEntryKey, lineIdx: resolvedStageStartRef.current.startIdx });
      return;
    }

    if (
      stageIdentityKey &&
      skipOpeningHeroLineStageKeyRef.current === stageIdentityKey &&
      lines[0]?.speakerRole === 'hero'
    ) {
      skipOpeningHeroLineStageKeyRef.current = null;
      if (lines.length > 1) {
        resolvedStageStartRef.current = { key: stageEntryKey, startIdx: 1 };
        setDialogueCursor({ stageKey: stageEntryKey, lineIdx: 1 });
        setReachedEndStageKey('');
      } else {
        resolvedStageStartRef.current = { key: stageEntryKey, startIdx: 0 };
        setDialogueCursor({ stageKey: stageEntryKey, lineIdx: 0 });
        setReachedEndStageKey(stageIdentityKey);
      }
      return;
    }

    skipOpeningHeroLineStageKeyRef.current = null;
    resolvedStageStartRef.current = { key: stageEntryKey, startIdx: 0 };
    setDialogueCursor({ stageKey: stageEntryKey, lineIdx: 0 });
    setReachedEndStageKey('');
  }, [stageEntryKey, stageIdentityKey]);

  const lastLineIsHero =
    modeBDialogueLines.length > 0 &&
    modeBDialogueLines[modeBDialogueLines.length - 1]?.speakerRole === 'hero';

  useEffect(() => {
    if (
      stageIdentityKey &&
      stageEntryKey &&
      dialogueCursor.stageKey === stageEntryKey &&
      modeBDialogueLines.length > 0 &&
      dialogueCursor.lineIdx >= modeBDialogueLines.length - 1 &&
      !lastLineIsHero
    ) {
      setReachedEndStageKey(stageIdentityKey);
    }
  }, [
    dialogueCursor.stageKey,
    dialogueCursor.lineIdx,
    stageEntryKey,
    modeBDialogueLines.length,
    lastLineIsHero,
    stageIdentityKey,
  ]);

  useEffect(() => {
    if (!stageEntryKey || hiddenForCutscene) {
      if (stageEntryKey && hiddenForCutscene) {
        stopDialogueAudio();
        setPlayingStageTrackIdx(null);
        setPlayingSingleAudioUrl(null);
      }
      return;
    }
    const lines = modeBDialogueLinesRef.current;
    if (lines.length === 0) {
      stopDialogueAudio();
      setPlayingStageTrackIdx(null);
      setPlayingSingleAudioUrl(null);
      return;
    }
    const startIdx =
      resolvedStageStartRef.current?.key === stageEntryKey
        ? resolvedStageStartRef.current.startIdx
        : 0;
    playVoicedSegment(lines, startIdx);
    return () => {
      stopDialogueAudio();
      setPlayingStageTrackIdx(null);
      setPlayingSingleAudioUrl(null);
    };
  }, [stageEntryKey, hiddenForCutscene, playVoicedSegment]);

  useEffect(() => {
    if (wasAnyDialogueModeOpenRef.current && !isAnyDialogueModeOpen) {
      stopDialogueAudio();
      setPlayingStageTrackIdx(null);
      setPlayingSingleAudioUrl(null);
    }
    wasAnyDialogueModeOpenRef.current = isAnyDialogueModeOpen;
  }, [isAnyDialogueModeOpen]);

  useEffect(() => {
    return () => {
      stopDialogueAudio();
    };
  }, []);

  // Notify parent of active Mode B speaker name (used e.g. to trigger Aman's glowing model on "Третья личность")
  useEffect(() => {
    if (!onActiveSpeakerChange) return;
    if (!isModeB || modeBDialogueLines.length === 0) {
      onActiveSpeakerChange(null);
      return;
    }
    const idx = clamp(activeLineIdx, 0, modeBDialogueLines.length - 1);
    let speakerLine = modeBDialogueLines[idx];
    if (speakerLine?.speakerRole === 'hero') {
      for (let i = idx - 1; i >= 0; i -= 1) {
        if (modeBDialogueLines[i]?.speakerRole !== 'hero') {
          speakerLine = modeBDialogueLines[i];
          break;
        }
      }
    }
    onActiveSpeakerChange(speakerLine?.speaker ?? null);
  }, [activeLineIdx, isModeB, modeBDialogueLines, onActiveSpeakerChange]);

  const stepToDialogueLine = useCallback(
    (nextIdx: number, autoplayContiguousSegment = false) => {
      if (modeBDialogueLines.length === 0) return;
      const clamped = clamp(nextIdx, 0, modeBDialogueLines.length - 1);
      setActiveLineForStage(clamped);
      if (autoplayContiguousSegment) {
        playVoicedSegment(modeBDialogueLines, clamped);
        return;
      }
      stopDialogueAudio();
      setPlayingStageTrackIdx(null);
      setPlayingSingleAudioUrl(null);
      const nextLine = modeBDialogueLines[clamped];
      const nextAudio = nextLine?.speakerRole !== 'hero' ? nextLine?.audioUrl?.trim() : '';
      if (nextAudio) {
        const started = playCustomAudioTrack(nextAudio, {
          onEnded: () => setPlayingSingleAudioUrl(null),
        });
        if (started) {
          setPlayingSingleAudioUrl(nextAudio);
        }
      }
    },
    [modeBDialogueLines, playVoicedSegment, setActiveLineForStage]
  );

  // Compute pending hero reply that must be answered via the bottom response panel (never above hero's head)
  const safeModeBLineIdx = clamp(activeLineIdx, 0, Math.max(0, modeBDialogueLines.length - 1));
  const currentModeBLine = modeBDialogueLines[safeModeBLineIdx] ?? null;
  const pendingHeroReply: {
    line: QuestDialogueLine;
    heroLineIdx: number;
    nextTargetIdx: number;
  } | null = (() => {
    if (!isModeB || modeBDialogueLines.length === 0 || !currentModeBLine) return null;
    if (currentModeBLine.speakerRole === 'hero') {
      if (
        safeModeBLineIdx === modeBDialogueLines.length - 1 &&
        reachedEndStageKey === stageIdentityKey
      ) {
        return null;
      }
      return {
        line: currentModeBLine,
        heroLineIdx: safeModeBLineIdx,
        nextTargetIdx: safeModeBLineIdx + 1,
      };
    }
    const nextLine = modeBDialogueLines[safeModeBLineIdx + 1];
    if (nextLine && nextLine.speakerRole === 'hero') {
      if (
        safeModeBLineIdx + 1 === modeBDialogueLines.length - 1 &&
        reachedEndStageKey === stageIdentityKey
      ) {
        return null;
      }
      return {
        line: nextLine,
        heroLineIdx: safeModeBLineIdx + 1,
        nextTargetIdx: safeModeBLineIdx + 2,
      };
    }
    return null;
  })();

  const handleSubmitHeroReply = useCallback(() => {
    if (!pendingHeroReply) return;
    if (pendingHeroReply.nextTargetIdx < modeBDialogueLines.length) {
      stepToDialogueLine(pendingHeroReply.nextTargetIdx, true);
    } else {
      setActiveLineForStage(modeBDialogueLines.length - 1);
      if (stageIdentityKey) {
        setReachedEndStageKey(stageIdentityKey);
      }
      stopDialogueAudio();
      setPlayingStageTrackIdx(null);
      setPlayingSingleAudioUrl(null);
    }
  }, [
    pendingHeroReply,
    modeBDialogueLines.length,
    stepToDialogueLine,
    stageIdentityKey,
    setActiveLineForStage,
  ]);

  const canStepForwardDialogue =
    !pendingHeroReply && safeModeBLineIdx < modeBDialogueLines.length - 1;

  const stepForwardDialogue = useCallback(() => {
    if (!canStepForwardDialogue) return;
    stepToDialogueLine(safeModeBLineIdx + 1, true);
  }, [
    canStepForwardDialogue,
    safeModeBLineIdx,
    stepToDialogueLine,
  ]);

  const stepBackwardDialogue = useCallback(() => {
    if (safeModeBLineIdx <= 0) return;
    let targetIdx = safeModeBLineIdx - 1;
    while (targetIdx > 0 && modeBDialogueLines[targetIdx]?.speakerRole === 'hero') {
      targetIdx -= 1;
    }
    stepToDialogueLine(targetIdx, false);
  }, [safeModeBLineIdx, modeBDialogueLines, stepToDialogueLine]);

  // Keyboard ergonomics: Escape closes dialogue; Left/Right steps multi-character lines
  useEffect(() => {
    if (!isAnyDialogueModeOpen || hiddenForCutscene) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isModeA) {
          onCloseCompletion();
        } else {
          onCloseAll();
        }
        return;
      }
      if (isModeB && modeBDialogueLines.length > 0) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          stepForwardDialogue();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          stepBackwardDialogue();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    hiddenForCutscene,
    isAnyDialogueModeOpen,
    isModeA,
    isModeB,
    modeBDialogueLines.length,
    onCloseAll,
    onCloseCompletion,
    stepBackwardDialogue,
    stepForwardDialogue,
  ]);

  if (!isAnyDialogueModeOpen) {
    return null;
  }

  // Compute the current speaker portrait + phrase across all 5 dialogue modes
  let speechBubble: ActiveSpeechBubble | null = null;

  const toNpcPortrait = (npc: NpcDefinition | null | undefined): SpeakerPortraitSpec | null =>
    npc
      ? {
          kind: 'npc',
          spriteKey: npc.spriteKey,
          name: npc.name,
          roleTitle: npc.roleTitle,
          gender: npc.gender,
        }
      : null;

  if (isModeA && stageCompletion) {
    speechBubble = {
      speakerKey: stageDialogueNpc ? `npc:${stageDialogueNpc.id}` : null,
      fallbackSpeakerLabel: stageDialogueNpc?.name ?? stageCompletion.quest_title,
      speakerRoleTitle: stageDialogueNpc?.roleTitle ?? null,
      portrait: toNpcPortrait(stageDialogueNpc),
      text: stageCompletion.outcome.narrative,
      tone: 'npc',
      quoteWrapped: false,
    };
  } else if (isModeB && stageActiveQuestDef && modeBProg) {
    const questNpc = world.npcMap[stageActiveQuestDef.npcId];
    const fallbackNpc = stageDialogueNpc ?? questNpc ?? null;
    if (modeBProg.hasPendingObjectives) {
      const pendingText =
        modeBProg.stage?.narrative?.trim() ||
        stageActiveQuestDef.summary ||
        stageActiveQuestDef.title;
      speechBubble = {
        speakerKey: fallbackNpc ? `npc:${fallbackNpc.id}` : null,
        fallbackSpeakerLabel: fallbackNpc?.name ?? stageActiveQuestDef.title,
        speakerRoleTitle: fallbackNpc?.roleTitle ?? null,
        portrait: toNpcPortrait(fallbackNpc),
        text: pendingText,
        tone: 'npc',
        quoteWrapped: false,
      };
    } else if (modeBDialogueLines.length > 0) {
      const safeIdx = clamp(activeLineIdx, 0, modeBDialogueLines.length - 1);
      // Spotlight dialogue belongs strictly to NPCs/narrator — never display hero phrases as overhead/portrait bubbles.
      let displayNpcLineIdx = safeIdx;
      if (modeBDialogueLines[displayNpcLineIdx]?.speakerRole === 'hero') {
        displayNpcLineIdx = -1;
        for (let i = safeIdx - 1; i >= 0; i -= 1) {
          if (modeBDialogueLines[i]?.speakerRole !== 'hero') {
            displayNpcLineIdx = i;
            break;
          }
        }
      }

      if (displayNpcLineIdx >= 0) {
        const currentLine = modeBDialogueLines[displayNpcLineIdx];
        const matchedNpc = resolveDialogueLineNpc(currentLine, world);
        const speakingNpc =
          currentLine.speakerRole === 'narrator' ? null : matchedNpc ?? fallbackNpc;
        const speakerKey =
          currentLine.speakerRole === 'narrator'
            ? null
            : speakingNpc
              ? `npc:${speakingNpc.id}`
              : null;
        const fallbackLabel =
          currentLine.speakerRole === 'narrator' ? null : currentLine.speaker;
        const lineAudioUrl = currentLine.audioUrl?.trim() || null;
        const voicedTrackIdx = lineAudioUrl
          ? voicedStageEntries.findIndex((e) => e.lineIdx === displayNpcLineIdx)
          : -1;
        const isLinePlaying =
          Boolean(lineAudioUrl) &&
          ((playingStageTrackIdx !== null && playingStageTrackIdx === voicedTrackIdx) ||
            playingSingleAudioUrl === lineAudioUrl ||
            activeAudioUrl === lineAudioUrl);

        const explicitSpeakerName =
          currentLine.speakerRole !== 'narrator' && currentLine.speaker?.trim()
            ? currentLine.speaker.trim()
            : null;
        const basePortrait = toNpcPortrait(speakingNpc);
        const overriddenRoleTitle =
          explicitSpeakerName === 'Третья личность'
            ? 'Нечто большее · Некто больший'
            : explicitSpeakerName === 'Вторая личность'
              ? 'Пробудившаяся угроза'
              : speakingNpc?.roleTitle ?? null;
        const resolvedPortrait: SpeakerPortraitSpec | null =
          basePortrait && explicitSpeakerName && explicitSpeakerName !== basePortrait.name
            ? {
                ...basePortrait,
                name: explicitSpeakerName,
                roleTitle: overriddenRoleTitle ?? undefined,
              }
            : basePortrait;

        speechBubble = {
          speakerKey,
          fallbackSpeakerLabel: fallbackLabel,
          speakerRoleTitle: overriddenRoleTitle,
          portrait: resolvedPortrait,
          text: currentLine.text,
          tone:
            currentLine.speakerRole === 'villain'
              ? 'villain'
              : currentLine.speakerRole === 'narrator'
                ? 'narrator'
                : 'npc',
          quoteWrapped: currentLine.speakerRole !== 'narrator',
          hasAudio: Boolean(lineAudioUrl),
          isAudioPlaying: isLinePlaying,
          onToggleAudio: lineAudioUrl
            ? () => {
                if (isLinePlaying) {
                  stopDialogueAudio();
                  setPlayingStageTrackIdx(null);
                  setPlayingSingleAudioUrl(null);
                } else {
                  setPlayingStageTrackIdx(null);
                  setPlayingSingleAudioUrl(lineAudioUrl);
                  playCustomAudioTrack(lineAudioUrl, {
                    forceUnmuted: true,
                    onEnded: () => setPlayingSingleAudioUrl(null),
                  });
                }
              }
            : undefined,
        };
      } else {
        const openingNarrative = modeBProg.stage?.narrative?.trim();
        if (openingNarrative) {
          speechBubble = {
            speakerKey: fallbackNpc ? `npc:${fallbackNpc.id}` : null,
            fallbackSpeakerLabel: fallbackNpc?.name ?? stageActiveQuestDef.title,
            speakerRoleTitle: fallbackNpc?.roleTitle ?? null,
            portrait: toNpcPortrait(fallbackNpc),
            text: openingNarrative,
            tone: 'narrator',
            quoteWrapped: false,
          };
        } else if (fallbackNpc) {
          speechBubble = {
            speakerKey: `npc:${fallbackNpc.id}`,
            fallbackSpeakerLabel: fallbackNpc.name,
            speakerRoleTitle: fallbackNpc.roleTitle,
            portrait: toNpcPortrait(fallbackNpc),
            text: fallbackNpc.id === 'aman' ? AMAN_PRIMARY_GREETING : fallbackNpc.greeting,
            tone: 'npc',
            quoteWrapped: true,
          };
        }
      }
    } else if (modeBProg.stage) {
      speechBubble = {
        speakerKey: fallbackNpc ? `npc:${fallbackNpc.id}` : null,
        fallbackSpeakerLabel: fallbackNpc?.name ?? stageActiveQuestDef.title,
        speakerRoleTitle: fallbackNpc?.roleTitle ?? null,
        portrait: toNpcPortrait(fallbackNpc),
        text: modeBProg.stage.narrative,
        tone: 'npc',
        quoteWrapped: false,
      };
    }
  } else if (isModeC && stageDialogueNpc) {
    const isAman = stageDialogueNpc.id === 'aman';
    const isSnezhok = stageDialogueNpc.id === CASTLE_MAID_NPC_ID;
    const isUgolyok = stageDialogueNpc.id === CASTLE_UGOLYOK_NPC_ID;
    const greetingText = isAman
      ? AMAN_PRIMARY_GREETING
      : isSnezhok && snezhokRoomGreeting
        ? snezhokRoomGreeting
        : isUgolyok && ugolyokRoomGreeting
          ? ugolyokRoomGreeting
          : stageDialogueNpc.greeting;
    const greetingAudioUrl = isAman
      ? stageDialogueNpc.greetingAudioUrl?.trim() || AMAN_FALLBACK_AUDIO_URL
      : isSnezhok
        ? snezhokRoomGreetingAudioUrl?.trim() || stageDialogueNpc.greetingAudioUrl?.trim() || null
        : isUgolyok
          ? ugolyokRoomGreetingAudioUrl?.trim() || stageDialogueNpc.greetingAudioUrl?.trim() || null
          : stageDialogueNpc.greetingAudioUrl?.trim() || null;
    const isGreetingPlaying = Boolean(greetingAudioUrl && activeAudioUrl === greetingAudioUrl);

    speechBubble = {
      speakerKey: `npc:${stageDialogueNpc.id}`,
      fallbackSpeakerLabel: stageDialogueNpc.name,
      speakerRoleTitle: stageDialogueNpc.roleTitle,
      portrait: toNpcPortrait(stageDialogueNpc),
      text: greetingText,
      tone: 'npc',
      quoteWrapped: true,
      hasAudio: Boolean(greetingAudioUrl),
      isAudioPlaying: isGreetingPlaying,
      onToggleAudio: greetingAudioUrl
        ? () => {
            if (isCustomAudioTrackPlaying(greetingAudioUrl)) {
              stopDialogueAudio();
              return;
            }
            if (isAman) {
              playAmanGreetingVoiceSfx(
                true,
                stageDialogueNpc.greetingAudioUrl?.trim() || undefined
              );
            } else {
              playCustomAudioTrack(greetingAudioUrl, { forceUnmuted: true });
            }
          }
        : undefined,
    };
  } else if (isModeD && activeAmbientNpc) {
    speechBubble = {
      speakerKey: `ambient:${activeAmbientNpc.id}`,
      fallbackSpeakerLabel: activeAmbientNpc.name,
      speakerRoleTitle: activeAmbientNpc.roleTitle,
      portrait: {
        kind: 'npc',
        spriteKey: activeAmbientNpc.spriteKey,
        name: activeAmbientNpc.name,
        roleTitle: activeAmbientNpc.roleTitle,
      },
      text: activeAmbientNpc.line,
      tone: 'npc',
      quoteWrapped: true,
    };
  } else if (isModeE && selectedTavernPatron) {
    speechBubble = {
      speakerKey: `patron:${selectedTavernPatron.user_id}`,
      fallbackSpeakerLabel: selectedTavernPatron.character_name,
      speakerRoleTitle: `${selectedTavernPatron.class_name} · Ур. ${selectedTavernPatron.level}`,
      portrait: {
        kind: 'hero',
        spriteKey: selectedTavernPatron.class_id,
        name: selectedTavernPatron.character_name,
        roleTitle: `${selectedTavernPatron.class_name} · Ур. ${selectedTavernPatron.level}`,
        classId: selectedTavernPatron.class_id,
        gender: selectedTavernPatron.gender,
      },
      text: selectedTavernPatron.toast_line,
      tone: 'npc',
      quoteWrapped: true,
    };
  }

  // Render bottom-edge player responses & actions dock (with optional side block attached to the right)
  const renderBottomDockParts = (): { main: React.ReactNode | null; side: React.ReactNode | null } | null => {
    // MODE A: Quest Completion Bottom Bar
    if (isModeA && stageCompletion) {
      return {
        main: (
          <div className="space-y-2">
            {stageCompletion.outcome.roll !== null && (
              <p className="text-[11px] font-mono text-[#C7C2B8] bg-white/[0.04] border border-white/[0.08] rounded-lg px-2.5 py-1.5">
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

            {stageCompletion.talisman_granted &&
              (() => {
                const tal = getTalismanById(stageCompletion.talisman_granted);
                if (!tal) return null;
                return (
                  <div className="rounded-lg border border-[#D4A853]/50 bg-[#231D11] px-2.5 py-1.5 text-xs flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <Flame className="w-3.5 h-3.5 shrink-0" style={{ color: tal.accentHex }} />
                    <span className="font-semibold" style={{ color: tal.accentHex }}>
                      Получена {tal.name} ({tal.powerName})!
                    </span>
                    <span className="font-mono text-[#F5E0A8]">{tal.buffSummary}</span>
                  </div>
                );
              })()}

            {stageCompletion.talisman_submitted &&
              (() => {
                const tal = getTalismanById(stageCompletion.talisman_submitted);
                if (!tal) return null;
                return (
                  <div className="rounded-lg border border-[#22C55E]/40 bg-[#102117] px-2.5 py-1.5 text-xs flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[#BBF7D0]">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
                    <span>
                      <strong>{tal.name}</strong> сдана в Хранилище ({vaultedTalismanIds.length}/12)!
                    </span>
                  </div>
                );
              })()}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono">
                <span className="text-[#4ADE80] font-semibold font-sans">Задание выполнено</span>
                <span className="text-[#F5F3EE]">+{stageCompletion.xp_gained} XP</span>
                <span className="text-[#FBBF24]">+{stageCompletion.gold_gained} з.</span>
                {stageCompletion.site_coins_awarded > 0 && (
                  <span className="text-[#4ADE80] font-semibold">
                    +{stageCompletion.site_coins_awarded} Е
                  </span>
                )}
                {stageCompletion.rpg_items_awarded.map((it) => (
                  <span key={it.id} className="text-[#60A5FA]">
                    +{it.name}
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 ml-auto">
                {nextStoryQuestDef &&
                  (() => {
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
                        onClick={() =>
                          onTravel(nextStoryQuestDef.locationId, nextStoryQuestDef.npcId)
                        }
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
                  className="px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-xs text-[#E5E2DC] cursor-pointer"
                >
                  Продолжить
                </button>
              </div>
            </div>
          </div>
        ),
        side: null,
      };
    }

    // MODE B: Active Quest Player Responses & Multi-Character Controls (controls attached to the right)
    if (isModeB && stageActiveQuestEntry && stageActiveQuestDef && modeBProg) {
      const {
        stage,
        visitLoc,
        needsVisit,
        talkNpc,
        talkNpcLoc,
        needsTalk,
        needsKills,
        needsSkirmish,
        needsRestToZero,
        battleLoc,
        targetEnemy,
        stageReqLoc,
        stageNeedsLoc,
        stageReqNpc,
        stageReqNpcLoc,
        stageNeedsNpc,
        hasPendingObjectives,
        choiceLockedByPlace,
      } = modeBProg;
      const safeLineIdx = clamp(activeLineIdx, 0, Math.max(0, modeBDialogueLines.length - 1));
      const hasMultipleLines = modeBDialogueLines.length > 1;
      const choiceLockedByDialogue =
        modeBDialogueLines.length > 0 &&
        reachedEndStageKey !== stageIdentityKey &&
        (Boolean(pendingHeroReply) || safeLineIdx < modeBDialogueLines.length - 1);
      const showStageChoices = Boolean(stage && !choiceLockedByDialogue);
      const canStepForward = canStepForwardDialogue;
      const isAnyStageAudioPlaying =
        playingStageTrackIdx !== null || playingSingleAudioUrl !== null;

      const hasMainPanel = Boolean(
        latestOutcome ||
          hasPendingObjectives ||
          (stage && (choiceLockedByPlace || pendingHeroReply || showStageChoices))
      );

      const sidePanel = (
        <div className="flex flex-wrap sm:flex-col items-center sm:items-stretch gap-1.5">
          {hasMultipleLines && (
            <div className="inline-flex items-center justify-between gap-0.5 rounded-lg border border-[#D4A853]/40 bg-black/40 p-0.5">
              <button
                type="button"
                disabled={safeLineIdx <= 0}
                onClick={stepBackwardDialogue}
                aria-label="Предыдущая реплика"
                className="p-1 rounded-md text-[#FDE68A] hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-default cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-1 text-[11px] font-mono tabular-nums text-[#E5DEC9]">
                {safeLineIdx + 1}/{modeBDialogueLines.length}
              </span>
              <button
                type="button"
                disabled={!canStepForward}
                onClick={stepForwardDialogue}
                title={
                  pendingHeroReply
                    ? 'Выберите реплику героя ниже, чтобы продолжить диалог'
                    : undefined
                }
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[11px] transition-colors disabled:bg-transparent disabled:hover:bg-transparent disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer ${
                  choiceLockedByDialogue && !pendingHeroReply
                    ? 'bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] font-semibold'
                    : 'bg-[#D4A853]/20 hover:bg-[#D4A853]/35 text-[#FDE68A] font-medium'
                }`}
              >
                <span>Далее</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {voicedStageEntries.length > 1 && (
            <button
              type="button"
              onClick={() => {
                if (isAnyStageAudioPlaying) {
                  stopDialogueAudio();
                  setPlayingStageTrackIdx(null);
                  setPlayingSingleAudioUrl(null);
                } else if (voicedStageEntries[0]) {
                  playVoicedSegment(modeBDialogueLines, voicedStageEntries[0].lineIdx, true);
                }
              }}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg border border-[#D4A853]/40 bg-[#241A14]/85 hover:bg-[#31231A] text-[11px] font-medium text-[#FDE68A] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Volume2 className="w-3 h-3 shrink-0" />
              <span>{isAnyStageAudioPlaying ? 'Стоп' : 'Озвучить всё'}</span>
            </button>
          )}

          {fatigueSettings.quest_cost > 0 && !hasPendingObjectives && (
            <span className="text-[10px] font-mono text-[#9A968E] text-center px-1">
              +{fatigueSettings.quest_cost} уст.
            </span>
          )}

          <div className="flex items-center gap-1.5 sm:justify-between">
            {stageDialogueNpc && (
              <button
                type="button"
                onClick={onBackToNpc}
                className="flex-1 px-2.5 py-1 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-[#E5DFD2] cursor-pointer whitespace-nowrap"
              >
                Назад
              </button>
            )}
            <button
              type="button"
              onClick={onCloseAll}
              aria-label="Закрыть диалог"
              className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] text-[11px] text-[#CFCAC0] hover:text-[#F5F3EE] cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Закрыть</span>
            </button>
          </div>
        </div>
      );

      const mainPanel = hasMainPanel ? (
        <div className="space-y-2">
          {latestOutcome && (
            <div
              className={`rounded-lg border px-2.5 py-1.5 text-xs space-y-0.5 ${
                latestOutcome.passed
                  ? 'border-[#22C55E]/40 bg-[#102018]/90 text-[#DCFCE7]'
                  : 'border-[#F59E0B]/45 bg-[#231A0F]/90 text-[#FDE68A]'
              }`}
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-semibold">
                  {latestOutcome.choice_label} ·{' '}
                  {latestOutcome.passed ? 'Успех!' : 'Провал'}
                </span>
                {latestOutcome.roll !== null && (
                  <span className="font-mono text-[11px] opacity-90">
                    d20 ({latestOutcome.roll}) + {RPG_STAT_LABELS[latestOutcome.stat!]} (
                    {latestOutcome.stat_bonus})
                    {latestOutcome.class_bonus ? ` + класс (${latestOutcome.class_bonus})` : ''} ={' '}
                    {latestOutcome.total} / DC {latestOutcome.dc}
                    {latestOutcome.hp_lost > 0 ? ` · −${latestOutcome.hp_lost} HP` : ''}
                  </span>
                )}
              </div>
              <p className="text-[11px] opacity-95">{latestOutcome.narrative}</p>
            </div>
          )}

          {hasPendingObjectives ? (
            <div className="space-y-1.5">
              {needsVisit && visitLoc && (
                <div className="rounded-lg border border-[#38BDF8]/35 bg-[#101924]/90 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-xs text-[#BAE6FD]">
                    <span className="font-semibold text-[#7DD3FC]">Цель:</span> отправляйтесь в «
                    {visitLoc.name}»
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
                <div className="rounded-lg border border-[#D4A853]/35 bg-[#1C1810]/90 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-xs text-[#F5E0A8]">
                    <span className="font-semibold text-[#E5BC6B]">Цель:</span> поговорите с{' '}
                    {talkNpc.name}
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
                <div className="rounded-lg border border-[#FB923C]/35 bg-[#1D1510]/90 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1 flex-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="text-[#FDBA74] font-medium">
                        {targetEnemy
                          ? `Победите «${targetEnemy.name}»${
                              battleLoc ? ` в «${battleLoc.name}»` : ''
                            }`
                          : `Победите врагов в «${battleLoc?.name ?? 'боевой зоне'}»`}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-[#F5F3EE] shrink-0">
                        {stageActiveQuestEntry.kills_done} / {stageActiveQuestEntry.kills_required}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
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

              {needsRestToZero && (
                <div className="rounded-lg border border-[#818CF8]/45 bg-[#131526]/90 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-xs text-[#C7D2FE]">
                    <span className="font-semibold text-[#E0E7FF]">Отдохните до 0 усталости</span>
                    <span className="font-mono tabular-nums text-[#A5B4FC]">
                      {' '}
                      · сейчас {hero.fatigue}/{hero.max_fatigue} уст.
                    </span>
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
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#818CF8] hover:bg-[#6366F1] disabled:opacity-40 text-[#0B0B0E] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Moon className="w-3.5 h-3.5" />
                      <span>Лечь спать ({sleepDurationLabel})</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onTravel('oakshield_citadel')}
                      className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      В «Дубовый Щит»
                    </button>
                  )}
                </div>
              )}

              {needsSkirmish && stageActiveQuestDef.skirmishChallenge && (
                <div className="rounded-lg border border-[#D4A853]/45 bg-[#1D1710]/90 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-xs text-[#FDE68A]">
                    <span className="font-semibold">
                      «{stageActiveQuestDef.skirmishChallenge.title}»
                    </span>
                    <span className="text-[#CFCAC0]">
                      {' '}
                      · {stageActiveQuestDef.skirmishChallenge.waveEnemyIds.length} раунда
                    </span>
                  </div>
                  {onStartQuestSkirmish && (
                    <button
                      type="button"
                      disabled={isBusy || hero.is_sleeping}
                      onClick={() => onStartQuestSkirmish(stageActiveQuestDef.id)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Swords className="w-3.5 h-3.5" />
                      <span>Начать стычку</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : stage ? (
            <div className="space-y-2">
              {choiceLockedByPlace && (
                <div className="rounded-lg border border-[#F59E0B]/45 bg-[#241B0E]/90 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#FDE68A]">
                  <span>
                    {stageNeedsLoc && stageReqLoc
                      ? `Выбор доступен в локации «${stageReqLoc.name}».`
                      : stageNeedsNpc && stageReqNpc
                        ? `Найдите ${stageReqNpc.name}${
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
                      className="px-3 py-1 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Отправиться
                    </button>
                  )}
                </div>
              )}

              {pendingHeroReply && (
                <button
                  type="button"
                  onClick={handleSubmitHeroReply}
                  className="w-full group text-left rounded-lg border border-[#4ADE80]/60 hover:border-[#86EFAC] bg-gradient-to-r from-[#0F241A]/95 via-[#132920]/95 to-[#122026]/95 hover:from-[#163425] hover:to-[#182B33] px-3 py-2.5 transition-colors duration-150 cursor-pointer"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-[#4ADE80] group-hover:bg-[#86EFAC] text-[#08130D] text-[10px] font-extrabold uppercase tracking-wide shrink-0">
                      {heroDisplayName}
                    </span>
                    <span className="flex-1 text-xs sm:text-[13px] font-medium text-[#F0FDF4] group-hover:text-white leading-snug">
                      «{pendingHeroReply.line.text}»
                    </span>
                    <ChevronRight className="w-4 h-4 mt-0.5 text-[#86EFAC] shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              )}

              {showStageChoices && (
                <div
                  className={`grid grid-cols-1 gap-1.5 ${
                    stage.choices.length > 1 ? 'sm:grid-cols-2' : ''
                  }`}
                >
                  {stage.choices.map((choice, choiceIdx) => {
                    const calc = choice.check
                      ? computeCheckSuccessChance(choice.check, hero.stats, hero.class_id)
                      : null;
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={
                          isBusy ||
                          actionsBlockedByFatigue ||
                          choiceLockedByPlace
                        }
                        onClick={() => onChooseQuestOption(stageActiveQuestDef.id, choice.id)}
                        className="group text-left rounded-lg border px-2.5 py-2 transition-colors duration-150 border-[#D4A853]/60 hover:border-[#FBBF24] bg-gradient-to-r from-[#241B14]/95 via-[#1D1615]/95 to-[#17121A]/95 hover:from-[#32251A] hover:to-[#221926] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <div className="flex items-start gap-2">
                          <span className="mt-0.5 inline-flex items-center justify-center w-4 h-4 rounded font-mono text-[10px] font-extrabold shrink-0 transition-colors bg-[#D4A853] group-hover:bg-[#FBBF24] text-[#0B0B0E]">
                            {choiceIdx + 1}
                          </span>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-xs font-bold leading-snug transition-colors text-[#FFFDF7] group-hover:text-[#FDE68A]">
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
                                  {stageActiveQuestDef.id === 'aman_erudition_quiz'
                                    ? 'Ответ'
                                    : 'Без риска'}
                                </span>
                              )}
                            </div>
                            {choice.description && (
                              <p className="text-[11px] text-[#DED7C8] leading-snug">
                                {choice.description}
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
      ) : null;

      return { main: mainPanel, side: sidePanel };
    }

    // MODE C: Standing / Bar-Counter NPC Bottom Actions (quests on left, Sleep/Shop/Party/Close attached on right)
    if (isModeC && stageDialogueNpc) {
      const hasShop =
        (stageDialogueNpc.shopItemIds && stageDialogueNpc.shopItemIds.length > 0) ||
        (stageDialogueNpc.shopConsumableIds && stageDialogueNpc.shopConsumableIds.length > 0);
      const canOfferRest = stageDialogueNpc.canRest && !hero.is_sleeping && needsRest;
      const canRecruit =
        isNpcRecruitable(stageDialogueNpc, state.completed_quest_ids) &&
        Boolean(onRecruitCompanion && onDismissCompanion);
      const isInParty = (state.companions ?? []).some(
        (c) => c.npc_id === stageDialogueNpc.id
      );
      const partyFull = (state.companions ?? []).length >= (state.max_companions ?? 3);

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

      const renderQuestRow = (quest: QuestDefinition) => {
        const activeEntry = state.active_quests.find((aq) => aq.quest_id === quest.id);
        const isDonePermanent = state.completed_quest_ids.includes(quest.id);
        const isDoneToday = state.daily_completed_quest_ids.includes(quest.id);
        const levelLocked = hero.level < quest.minLevel;
        const grantTal = quest.grantsTalismanId ? getTalismanById(quest.grantsTalismanId) : null;
        const submitTal = quest.submitsTalismanId ? getTalismanById(quest.submitsTalismanId) : null;
        const activeStage = activeEntry ? quest.stages[activeEntry.stage_id] : null;
        const needsKills =
          activeEntry &&
          activeEntry.kills_required > 0 &&
          activeEntry.kills_done < activeEntry.kills_required;
        const needsStageSkirmish = Boolean(
          activeEntry && activeStage?.requiredSkirmishComplete && !activeEntry.skirmish_completed
        );
        const needsRestToZero = Boolean(
          activeEntry &&
            activeStage?.requiredFatigueZero &&
            !activeEntry.rested_to_zero &&
            hero.fatigue > 0
        );
        const openingHeroQuestion =
          activeEntry &&
          !needsKills &&
          !needsStageSkirmish &&
          !needsRestToZero &&
          activeStage?.requiredNpcId === stageDialogueNpc.id &&
          activeStage.dialogue?.[0]?.speakerRole === 'hero'
            ? activeStage.dialogue[0]
            : null;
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

        if (openingHeroQuestion && activeStage) {
          return (
            <button
              key={quest.id}
              type="button"
              disabled={actionsBlockedByFatigue}
              onClick={() => {
                stopDialogueAudio();
                skipOpeningHeroLineStageKeyRef.current = `${quest.id}::${activeStage.id}`;
                onOpenQuestStage(quest.id);
              }}
              className="w-full group text-left rounded-lg border border-[#D4A853]/65 hover:border-[#FBBF24] bg-gradient-to-r from-[#241B14]/95 via-[#1D1615]/95 to-[#17121A]/95 hover:from-[#32251A] hover:to-[#221926] disabled:opacity-45 px-3 py-2.5 transition-colors duration-150 cursor-pointer"
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-[#D4A853] group-hover:bg-[#FBBF24] text-[#0B0B0E] text-[10px] font-extrabold uppercase tracking-wide shrink-0">
                  Вопрос
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs sm:text-[13px] font-semibold text-[#FFFDF7] group-hover:text-[#FDE68A] leading-snug">
                    «{openingHeroQuestion.text}»
                  </p>
                  <p className="text-[10px] text-[#C7B998] truncate">
                    {quest.title} · {activeStage.title}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 mt-0.5 text-[#FDE68A] shrink-0 transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>
          );
        }

        return (
          <div
            key={quest.id}
            className={`rounded-lg border px-2.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
              quest.storylineId === 'twelve_seals' && !isDonePermanent
                ? 'border-[#D4A853]/50 bg-[#1C1612]/90'
                : isDonePermanent || isDoneToday
                  ? 'border-white/[0.07] bg-white/[0.02] opacity-80'
                  : 'border-white/[0.1] bg-white/[0.04]'
            }`}
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                {quest.storylineId === 'twelve_seals' && (
                  <span className="text-[10px] font-semibold text-[#E5BC6B]">
                    Гл. {quest.storylineStep}/25 ·
                  </span>
                )}
                <span className="text-xs font-semibold text-[#F5F3EE] leading-snug">
                  {quest.title}
                </span>
                {quest.repeatableDaily && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#38BDF8]/15 border border-[#38BDF8]/35 text-[9px] font-semibold text-[#7DD3FC] whitespace-nowrap leading-none">
                    <RefreshCw className="w-2.5 h-2.5 shrink-0" />
                    Повт.
                  </span>
                )}
                {grantTal && (
                  <span className="text-[10px]" style={{ color: grantTal.accentHex }}>
                    · {grantTal.name}
                  </span>
                )}
                {submitTal && (
                  <span className="text-[10px] text-[#86EFAC]">· Сдача: {submitTal.name}</span>
                )}
              </div>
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

            <div className="flex items-center justify-end shrink-0">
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
                    className="w-full sm:w-auto px-3 py-1.5 rounded-lg bg-[#FB923C] hover:bg-[#F97316] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    В бой ({activeEntry.kills_done}/{activeEntry.kills_required})
                  </button>
                ) : needsRestToZero ? (
                  currentLocation.type === 'peaceful' && !hero.is_sleeping ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onRest}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#818CF8] hover:bg-[#6366F1] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      <Moon className="w-3.5 h-3.5" />
                      <span className="tabular-nums">
                        Отдохнуть ({hero.fatigue}→0)
                      </span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-[#C7D2FE] px-2 py-1 rounded-lg border border-[#818CF8]/35 bg-[#131526]/80 whitespace-nowrap">
                      <Moon className="w-3 h-3 shrink-0" />
                      {hero.is_sleeping
                        ? `Сон (${hero.fatigue}→0)`
                        : `Нужен отдых (${hero.fatigue}→0)`}
                    </span>
                  )
                ) : needsStageSkirmish && onStartQuestSkirmish ? (
                  <button
                    type="button"
                    disabled={isBusy || hero.is_sleeping}
                    onClick={() => onStartQuestSkirmish(quest.id)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    <Swords className="w-3.5 h-3.5" />
                    <span>Начать стычку</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={actionsBlockedByFatigue}
                    onClick={() => {
                      stopDialogueAudio();
                      onOpenQuestStage(quest.id);
                    }}
                    className="w-full sm:w-auto px-3 py-1.5 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] disabled:opacity-40 text-[#052E16] text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Продолжить диалог
                  </button>
                )
              ) : isDonePermanent ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-[#4ADE80] px-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Выполнено
                </span>
              ) : isDoneToday ? (
                <span className="text-[11px] text-[#9A968E] px-1">Выполнено сегодня</span>
              ) : (
                <button
                  type="button"
                  disabled={isBusy || levelLocked || actionsBlockedByFatigue}
                  onClick={() => {
                    stopDialogueAudio();
                    onAcceptQuest(quest.id);
                  }}
                  className="w-full sm:w-auto px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  {levelLocked ? `Нужен ур. ${quest.minLevel}` : 'Принять задание'}
                </button>
              )}
            </div>
          </div>
        );
      };

      const regularStageQuests = openStageQuests.filter((q) => !q.repeatableDaily);
      const repeatableStageQuests = openStageQuests.filter((q) => Boolean(q.repeatableDaily));
      const hasVisibleQuests =
        regularStageQuests.length > 0 ||
        repeatableStageQuests.length > 0 ||
        (showCompletedStageQuests && completedStageQuests.length > 0);

      const mainQuestsPanel = hasVisibleQuests ? (
        <div className="space-y-1.5">
          {regularStageQuests.map(renderQuestRow)}
          {repeatableStageQuests.length > 0 && (
            <div className="space-y-1.5">
              {repeatableStageQuests.map(renderQuestRow)}
            </div>
          )}
          {showCompletedStageQuests && completedStageQuests.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-white/[0.06]">
              {completedStageQuests.map(renderQuestRow)}
            </div>
          )}
        </div>
      ) : null;

      const isCastleMaidInCastle =
        isCastleMaidNpcId(stageDialogueNpc.id) && currentLocation.id === 'player_castle';
      const isUgolyokInCastle =
        stageDialogueNpc.id === CASTLE_UGOLYOK_NPC_ID && currentLocation.id === 'player_castle';
      const activeMaidCycleHandler = isUgolyokInCastle
        ? onCycleUgolyokComment
        : onCycleSnezhokComment;

      const sideActionsPanel = (
        <div
          className={`flex flex-wrap items-center gap-1.5 ${
            hasVisibleQuests ? 'sm:flex-col sm:items-stretch' : ''
          }`}
        >
          {isCastleMaidInCastle && onOpenCastleConstruction && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onOpenCastleConstruction}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#FBBF24]/70 bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 text-xs font-bold text-[#0B0B0E] transition-colors cursor-pointer whitespace-nowrap shadow-[0_4px_14px_rgba(212,168,83,0.28)]"
            >
              <Hammer className="w-3.5 h-3.5 shrink-0" />
              <span>
                {castleActiveBuildSummary ? (
                  <>Строительство · {castleActiveBuildSummary}</>
                ) : (
                  'Строительство'
                )}
              </span>
            </button>
          )}

          {isCastleMaidInCastle && onOpenCastleInventory && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onOpenCastleInventory}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4A853]/55 bg-[#241C0E] hover:bg-[#312512] disabled:opacity-45 text-xs font-semibold text-[#F5E0A8] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Package className="w-3.5 h-3.5 shrink-0" />
              <span>Инвентарь замка</span>
            </button>
          )}

          {isCastleMaidInCastle && onOpenCastleBlackjack && !hero.is_sleeping && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onOpenCastleBlackjack(isUgolyokInCastle ? 'ugolyok' : 'snezhok')}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg disabled:opacity-45 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                isUgolyokInCastle
                  ? 'border border-[#FB7185]/60 bg-[#32131D] hover:bg-[#461A28] text-[#FFE4E6]'
                  : 'border border-[#FBBF24]/55 bg-[#2B2010] hover:bg-[#3B2B14] text-[#FDE68A]'
              }`}
            >
              <Dice5 className="w-3.5 h-3.5 shrink-0" />
              <span>{isUgolyokInCastle ? 'Игры с Угольком' : 'Игры со Снежком'}</span>
            </button>
          )}

          {isCastleMaidInCastle && activeMaidCycleHandler && (
            <button
              type="button"
              disabled={isBusy}
              onClick={activeMaidCycleHandler}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4A853]/45 bg-[#221A0E] hover:bg-[#2F2312] disabled:opacity-45 text-xs font-medium text-[#F5E0A8] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span>Ещё комментарий</span>
            </button>
          )}

          {canOfferRest && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onRest}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#818CF8]/50 bg-[#161830] hover:bg-[#1E2140] text-xs font-medium text-[#C7D2FE] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Moon className="w-3.5 h-3.5 shrink-0" />
              <span>Лечь спать ({sleepDurationLabel})</span>
            </button>
          )}

          {hasShop && (
            <button
              type="button"
              onClick={() => onOpenNpcShop(stageDialogueNpc.id)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4A853]/55 bg-[#241C0E] hover:bg-[#312512] text-xs font-medium text-[#F5E0A8] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
              <span>Лавка</span>
            </button>
          )}

          {canRecruit &&
            (isInParty ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onDismissCompanion?.(stageDialogueNpc.id)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#EF4444]/45 bg-[#281216] hover:bg-[#38181D] text-xs font-medium text-[#FCA5A5] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <UserMinus className="w-3.5 h-3.5 shrink-0" />
                <span>В отряде · Отпустить</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isBusy || partyFull}
                onClick={() => onRecruitCompanion?.(stageDialogueNpc.id)}
                title={
                  partyFull
                    ? `Отряд полон (макс. ${state.max_companions ?? 3})`
                    : `Взять «${stageDialogueNpc.name}» в отряд`
                }
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#22C55E]/45 bg-[#0F2418] hover:bg-[#163322] text-xs font-medium text-[#86EFAC] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                <span>{partyFull ? 'Отряд полон' : 'Взять в отряд'}</span>
              </button>
            ))}

          {completedStageQuests.length > 0 && (
            <button
              type="button"
              onClick={onToggleCompletedStageQuests}
              aria-expanded={showCompletedStageQuests}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-[11px] font-medium text-[#C7C2B8] hover:text-[#F5F3EE] transition-colors cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-3 h-3 text-[#4ADE80] shrink-0" />
              <span>Выполненные ({completedStageQuests.length})</span>
              {showCompletedStageQuests ? (
                <ChevronUp className="w-3 h-3 opacity-80 shrink-0" />
              ) : (
                <ChevronDown className="w-3 h-3 opacity-80 shrink-0" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onCloseAll}
            aria-label="Завершить диалог"
            className={`${
              hasVisibleQuests ? 'ml-auto sm:ml-0' : 'ml-auto'
            } inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] text-xs text-[#CFCAC0] hover:text-[#F5F3EE] cursor-pointer whitespace-nowrap`}
          >
            <X className="w-3.5 h-3.5 shrink-0" />
            <span>Уйти</span>
          </button>
        </div>
      );

      return { main: mainQuestsPanel, side: sideActionsPanel };
    }

    // MODE D: Ambient Townsfolk Bottom Bar
    if (isModeD && activeAmbientNpc) {
      const hasShopNpc = locationNpcs.some(
        (n) =>
          (n.shopItemIds && n.shopItemIds.length > 0) ||
          (n.shopConsumableIds && n.shopConsumableIds.length > 0)
      );
      const showRestAction =
        activeAmbientNpc.quickAction === 'rest' && !hero.is_sleeping && needsRest;
      const showShopAction = activeAmbientNpc.quickAction === 'open_shop' && hasShopNpc;

      return {
        main: (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {showRestAction && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onRest}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#818CF8]/45 bg-[#161830] hover:bg-[#1E2140] text-xs font-medium text-[#C7D2FE] transition-colors cursor-pointer"
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Лечь спать ({sleepDurationLabel})</span>
                </button>
              )}
              {showShopAction && (
                <button
                  type="button"
                  onClick={onOpenTownShop}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4A853]/45 bg-[#241C0E] hover:bg-[#312512] text-xs font-medium text-[#F5E0A8] transition-colors cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Открыть городскую лавку</span>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={onCloseAll}
              aria-label="Закрыть реплику"
              className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] text-xs text-[#CFCAC0] hover:text-[#F5F3EE] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Уйти</span>
            </button>
          </div>
        ),
        side: null,
      };
    }

    // MODE E: Visiting Player Hero at Tavern Table Bottom Bar
    if (isModeE && selectedTavernPatron) {
      return {
        main: (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] text-[#C7C2B8] flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
              <span style={{ color: selectedTavernPatron.class_accent_hex }} className="font-medium">
                {selectedTavernPatron.class_name}
              </span>
              <span aria-hidden="true" className="text-white/25">
                ·
              </span>
              <span className="font-mono text-[#E5E2DC]">Ур. {selectedTavernPatron.level}</span>
              <span aria-hidden="true" className="text-white/25">
                ·
              </span>
              <span>Побед: {selectedTavernPatron.battles_won}</span>
              <span aria-hidden="true" className="text-white/25">
                ·
              </span>
              <span>Заданий: {selectedTavernPatron.quests_completed_count}</span>
              {selectedTavernPatron.equipped_weapon_name && (
                <>
                  <span aria-hidden="true" className="text-white/25">
                    ·
                  </span>
                  <span className="text-[#D4A853]">{selectedTavernPatron.equipped_weapon_name}</span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={onCloseAll}
              aria-label="Закрыть диалог"
              className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] text-xs text-[#CFCAC0] hover:text-[#F5F3EE] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Уйти</span>
            </button>
          </div>
        ),
        side: null,
      };
    }

    return null;
  };

  const dockParts = renderBottomDockParts();
  const hasSidePortrait = Boolean(speechBubble?.portrait);

  return (
    <div
      ref={overlayRootRef}
      className={`pointer-events-none absolute inset-0 z-[35] overflow-hidden transition-opacity duration-200 ease-out ${
        hiddenForCutscene ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Dimmed Backdrop + Enlarged Right-Edge Speaker Sprite + Left-Adjacent NPC Phrase */}
      {speechBubble && (
        <PortraitSpotlightDialogue
          bubble={speechBubble}
          bottomDockRef={bottomDockRef}
          safeTopPx={safeTopPx}
          safeBottomPx={safeBottomPx}
          hidden={hiddenForCutscene}
        />
      )}

      {/* Bottom-Edge Player Actions & Dialogue Choices Dock (shifted left of sprite on sm+ so nothing overlaps) */}
      {dockParts && (dockParts.main || dockParts.side) && (
        <div
          style={{
            bottom: safeBottomPx > 0 ? `${safeBottomPx}px` : 0,
          }}
          className={`pointer-events-none absolute inset-x-0 z-[37] px-2 pb-2 sm:pb-2.5 flex justify-center ${
            hasSidePortrait ? PORTRAIT_DOCK_RESERVE_CLASS : 'sm:px-3'
          }`}
        >
          <div
            ref={bottomDockRef}
            className={`w-full max-w-[960px] flex flex-col sm:flex-row items-stretch sm:items-end ${
              hasSidePortrait ? 'justify-center sm:justify-end' : 'justify-center'
            } gap-2 transition-transform duration-200 ease-out ${
              hiddenForCutscene ? 'pointer-events-none translate-y-2' : 'pointer-events-auto translate-y-0'
            }`}
          >
            {dockParts.main && (
              <div
                role="dialog"
                aria-label="Варианты ответа и действия"
                className="flex-1 min-w-0 max-w-[780px] max-h-[38vh] sm:max-h-[210px] overflow-y-auto overscroll-contain rounded-xl border border-[#D4A853]/60 bg-[#0E0D13]/92 backdrop-blur-xl px-3 py-2.5 shadow-[0_-8px_28px_rgba(0,0,0,0.75)]"
              >
                {dockParts.main}
              </div>
            )}

            {dockParts.side && (
              <div
                role="group"
                aria-label="Действия диалога"
                className={`shrink-0 max-h-[38vh] sm:max-h-[210px] overflow-y-auto overscroll-contain rounded-xl border border-[#D4A853]/55 bg-[#0E0D13]/92 backdrop-blur-xl px-2.5 py-2 shadow-[0_-8px_28px_rgba(0,0,0,0.75)] ${
                  dockParts.main ? 'sm:min-w-[138px] lg:min-w-[152px]' : 'w-fit max-w-full self-center'
                }`}
              >
                {dockParts.side}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
