import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MapPin,
  MessageSquare,
  Moon,
  RefreshCw,
  ScrollText,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import { resolveCharacterClass } from '../../../idleRpg/classes';
import { getTalismanById } from '../../../idleRpg/talismans';
import { areQuestPrerequisitesMet } from '../../../idleRpg/quests';
import { formatNpcDutyLabel, getPrimaryStationDuty } from '../../../idleRpg/npcMobility';
import { CASTLE_ROOM_LABELS, type CastleRoomKey } from '../../../idleRpg/castleLife';
import { useVisibleNowMs } from '../LiveCountdownText';
import {
  EQUIPMENT_SLOT_LABELS,
  RPG_RARITY_META,
  type EquipmentSlot,
  type EquipmentTemplate,
  type IdleRpgFatigueSettingsDTO,
  type IdleRpgStateDTO,
  type LocationDefinition,
  type LocationZoneDefinition,
  type NpcDefinition,
  type NpcRuntimeLocationDTO,
  type QuestDefinition,
  type RpgCompanionDTO,
  type RpgInventoryItemDTO,
} from '../../../types';
import type { EldoriaWorldView } from '../useEldoriaWorld';
import {
  formatCountdownRu,
  formatDurationMinutesShort,
  type NpcConversationEntry,
} from '../idleRpgUiUtils';
import { PixelEquipIcon, PixelNpcSprite } from '../PixelSprites';
import { EquipmentStatComparison } from '../EquipmentStatComparison';

export interface NpcAndShopOverlayProps {
  state: IdleRpgStateDTO;
  world: EldoriaWorldView;
  baseWorld: EldoriaWorldView;
  currentLocation: LocationDefinition;
  displayedZone: LocationZoneDefinition | null;
  locationNpcs: NpcDefinition[];
  companions: RpgCompanionDTO[];
  heroDisplayName: string;
  isBusy: boolean;
  needsRest: boolean;
  sleepDurationLabel: string;
  actionsBlockedByFatigue: boolean;
  fatigueSettings: IdleRpgFatigueSettingsDTO;
  npcCatalogScope: 'location' | 'all';
  setNpcCatalogScope: (scope: 'location' | 'all') => void;
  selectedNpcId: string | null;
  setSelectedNpcId: (npcId: string | null) => void;
  npcShopOverlayOpen: boolean;
  setNpcShopOverlayOpen: (open: boolean) => void;
  showCompletedNpcOverlayQuests: boolean;
  setShowCompletedNpcOverlayQuests: React.Dispatch<React.SetStateAction<boolean>>;
  expandedNpcHistoryIds: Record<string, boolean>;
  setExpandedNpcHistoryIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  npcHistoryMap: Record<string, NpcConversationEntry[]>;
  dedupeNpcHistoryList: (entries: NpcConversationEntry[]) => NpcConversationEntry[];
  nextStoryQuestDef: QuestDefinition | null;
  stableNpcRuntime: Record<string, NpcRuntimeLocationDTO> | null | undefined;
  liveNpcRuntime: Record<string, NpcRuntimeLocationDTO> | null | undefined;
  npcTransitShiftMs: Record<string, number>;
  activeTransitPause: { transitKey: string; startedAtMs: number } | null;
  nowMs?: number;
  serverTimeOffsetMs: number;
  isInPlayerCastle: boolean;
  castleRoomKey: CastleRoomKey;
  castleCompanionRooms: Record<string, CastleRoomKey>;
  equippedBySlot: Partial<Record<EquipmentSlot, RpgInventoryItemDTO | null>>;
  previewClassIfEquipped: (tpl: EquipmentTemplate) => string | null;
  npcHasReadyQuest: (npcId: string) => boolean;
  npcHasTurnInQuest: (npcId: string) => boolean;
  onFocus: () => void;
  onClose: () => void;
  onFocusNpc: (npcId: string, openDialogue: boolean) => void;
  onTravelToNpcLocation: (npcId: string, locationId: string) => void;
  onTravelToOakshield: () => void;
  onRest: () => void;
  onBuyItem: (npcId: string, templateId: string) => void;
  onOpenQuestInJournal: (questId: string) => void;
}

export function NpcAndShopOverlay({
  state,
  world,
  baseWorld,
  currentLocation,
  displayedZone,
  locationNpcs,
  companions,
  heroDisplayName,
  isBusy,
  needsRest,
  sleepDurationLabel,
  actionsBlockedByFatigue,
  fatigueSettings,
  npcCatalogScope,
  setNpcCatalogScope,
  selectedNpcId,
  setSelectedNpcId,
  npcShopOverlayOpen,
  setNpcShopOverlayOpen,
  showCompletedNpcOverlayQuests,
  setShowCompletedNpcOverlayQuests,
  expandedNpcHistoryIds,
  setExpandedNpcHistoryIds,
  npcHistoryMap,
  dedupeNpcHistoryList,
  nextStoryQuestDef,
  stableNpcRuntime,
  liveNpcRuntime,
  npcTransitShiftMs,
  activeTransitPause,
  nowMs,
  serverTimeOffsetMs,
  isInPlayerCastle,
  castleRoomKey,
  castleCompanionRooms,
  equippedBySlot,
  previewClassIfEquipped,
  npcHasReadyQuest,
  npcHasTurnInQuest,
  onFocus,
  onClose,
  onFocusNpc,
  onTravelToNpcLocation,
  onTravelToOakshield,
  onRest,
  onBuyItem,
  onOpenQuestInJournal,
}: NpcAndShopOverlayProps) {
  const { hero } = state;
  const localNowMs = useVisibleNowMs(nowMs === undefined);
  const effectiveNowMs = nowMs ?? localNowMs;

  const overlayNpcList = npcCatalogScope === 'all' ? world.npcs : locationNpcs;
  const overlayActiveNpc =
    overlayNpcList.length === 0
      ? null
      : (selectedNpcId && overlayNpcList.find((n) => n.id === selectedNpcId)) || overlayNpcList[0];

  return (
    <div
      role="dialog"
      aria-label="NPC и лавка"
      onMouseDown={onFocus}
      className="absolute inset-0 z-40 flex flex-col bg-[#141419]/60 backdrop-blur-xl overflow-hidden"
    >
      {/* Window Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 bg-[#0B0C11]/45 border-b border-white/[0.08] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Users className="w-4 h-4 text-[#D4A853] shrink-0" />
          <h3 className="font-display text-base sm:text-lg font-semibold text-[#F5F3EE] truncate">
            {npcCatalogScope === 'all'
              ? `Каталог NPC Элдории · ${world.npcs.length}`
              : `NPC и лавка · ${currentLocation.name}`}
          </h3>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-white/10 bg-[#14141A]/50 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setNpcCatalogScope('location');
                setNpcShopOverlayOpen(false);
              }}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                npcCatalogScope === 'location'
                  ? 'bg-[#D4A853] text-[#0B0B0E]'
                  : 'text-[#9A968E] hover:text-[#F5F3EE]'
              }`}
            >
              В локации ({locationNpcs.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setNpcCatalogScope('all');
                setNpcShopOverlayOpen(false);
              }}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                npcCatalogScope === 'all'
                  ? 'bg-[#D4A853] text-[#0B0B0E]'
                  : 'text-[#9A968E] hover:text-[#F5F3EE]'
              }`}
            >
              Все герои ({world.npcs.length})
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.08] cursor-pointer"
            aria-label="Закрыть NPC и лавку"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {overlayNpcList.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="rounded-2xl border border-white/[0.08] bg-[#14141A] p-6 text-center space-y-3 max-w-md">
            <p className="text-sm text-[#C7C2B8]">
              В локации «{currentLocation.name}» нет мирных NPC — здесь идёт охота на монстров.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={onTravelToOakshield}
                className="px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold cursor-pointer"
              >
                Вернуться в Крепость Дубовый Щит
              </button>
              <button
                type="button"
                onClick={() => setNpcCatalogScope('all')}
                className="px-4 py-2 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] text-[#F5F3EE] text-xs font-medium cursor-pointer"
              >
                Весь каталог NPC ({world.npcs.length})
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
          {/* LEFT SIDEBAR: Vertical NPC List with Independent Scroll */}
          <aside
            aria-label="Список персонажей"
            className="w-full sm:w-[235px] shrink-0 max-h-[168px] sm:max-h-none border-b sm:border-b-0 sm:border-r border-white/[0.08] bg-[#0D0E14]/38 flex flex-col overflow-hidden"
          >
            <div className="px-3.5 py-2 border-b border-white/[0.06] text-[11px] font-medium text-[#8E8A82] flex items-center justify-between shrink-0">
              <span>{npcCatalogScope === 'all' ? 'Все персонажи' : 'Персонажи'}</span>
              <span className="font-mono tabular-nums">{overlayNpcList.length}</span>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain p-2 space-y-1.5">
              {overlayNpcList.map((npc) => {
                const npcClass = resolveCharacterClass(world.getEquipmentByIds(npc.equippedIds));
                const isSel = overlayActiveNpc?.id === npc.id;
                const hasReady = npcHasReadyQuest(npc.id);
                const hasTurnIn = npcHasTurnInQuest(npc.id);
                const isNextStoryNpc = nextStoryQuestDef?.npcId === npc.id;
                const npcHasShop = Boolean(
                  (npc.shopItemIds && npc.shopItemIds.length > 0) ||
                    (npc.shopConsumableIds && npc.shopConsumableIds.length > 0)
                );

                return (
                  <button
                    key={npc.id}
                    type="button"
                    onClick={() => {
                      setNpcShopOverlayOpen(false);
                      if (npc.locationId === currentLocation.id) {
                        onFocusNpc(npc.id, false);
                      } else {
                        setSelectedNpcId(npc.id);
                      }
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                      isSel
                        ? 'border-[#D4A853] bg-[#D4A853]/14 text-[#F5F3EE]'
                        : isNextStoryNpc
                          ? 'border-[#D4A853]/45 bg-[#1B1810]/55 text-[#F5F3EE] hover:border-[#D4A853]'
                          : 'border-white/[0.07] bg-[#14141A]/45 text-[#B5B0A6] hover:border-white/25 hover:text-[#F5F3EE]'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-lg border border-white/10 bg-[#0A0B0F] flex items-end justify-center p-0.5 shrink-0">
                      <PixelNpcSprite
                        spriteKey={npc.spriteKey}
                        name={npc.name}
                        fallbackClassId={npcClass.id}
                        fallbackGender={npc.gender}
                        className="w-9 h-9"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold truncate">{npc.name}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          {npcHasShop && (
                            <ShoppingBag
                              className="w-3 h-3 text-[#E5BC6B]"
                              aria-label="Есть лавка"
                            />
                          )}
                          {hasTurnIn ? (
                            <span
                              className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#4ADE80] text-[#052E16] text-[10px] font-bold"
                              title="Активное задание готово к диалогу"
                            >
                              ?
                            </span>
                          ) : hasReady ? (
                            <span
                              className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#D4A853] text-[#0B0B0E] text-[10px] font-bold"
                              title={
                                isNextStoryNpc
                                  ? 'Следующая глава «Хроники Двенадцати Печатей»'
                                  : 'Есть доступное задание'
                              }
                            >
                              !
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <div
                        className="text-[10px] truncate mt-0.5"
                        style={{ color: npcClass.accentHex }}
                      >
                        {npcClass.name}
                      </div>
                      <div className="text-[10px] text-[#8E8A82] truncate">{npc.roleTitle}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* RIGHT PANE: Dialogue Page (History + Quests + Shop Button) + In-Window Shop Overlay */}
          <div className="relative flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-[#12131A]/25">
            {overlayActiveNpc &&
              (() => {
                const activeNpc = overlayActiveNpc;
                const isNpcInCurrentLocation = activeNpc.locationId === currentLocation.id;
                const npcLocationName =
                  world.locationMap[activeNpc.locationId]?.name ??
                  (activeNpc.locationId || 'Не размещён');
                const npcEquip = world.getEquipmentByIds(activeNpc.equippedIds);
                const npcClass = resolveCharacterClass(npcEquip);
                const hasShop = Boolean(
                  isNpcInCurrentLocation &&
                    ((activeNpc.shopItemIds && activeNpc.shopItemIds.length > 0) ||
                      (activeNpc.shopConsumableIds && activeNpc.shopConsumableIds.length > 0))
                );
                const npcQuests = world.quests.filter((q) => {
                  if (q.npcId !== activeNpc.id) return false;
                  return (
                    areQuestPrerequisitesMet(q, state.completed_quest_ids) ||
                    state.completed_quest_ids.includes(q.id) ||
                    state.active_quests.some((aq) => aq.quest_id === q.id)
                  );
                });

                // Gather recorded session/persisted dialogue history + past/active quest dialogues with this NPC
                const rawRecordedHistory = dedupeNpcHistoryList(
                  npcHistoryMap[activeNpc.id] ?? []
                );
                const questDialogueArchive: {
                  questId: string;
                  questTitle: string;
                  status: 'active' | 'completed';
                  lines: {
                    speaker: string;
                    speakerRole: 'npc' | 'hero' | 'villain' | 'narrator';
                    text: string;
                  }[];
                }[] = [];
                const archivedLineKeys = new Set<string>();

                for (const q of npcQuests) {
                  const activeAq = state.active_quests.find((aq) => aq.quest_id === q.id);
                  const isDone =
                    state.completed_quest_ids.includes(q.id) ||
                    state.daily_completed_quest_ids.includes(q.id);
                  if (!activeAq && !isDone) continue;

                  const collectedLines: {
                    speaker: string;
                    speakerRole: 'npc' | 'hero' | 'villain' | 'narrator';
                    text: string;
                  }[] = [];
                  const questSeenLines = new Set<string>();
                  const pushUniqueLine = (ln: {
                    speaker: string;
                    speakerRole?: 'npc' | 'hero' | 'villain' | 'narrator';
                    text: string;
                  }) => {
                    const normKey = `${ln.speaker.trim()}||${ln.text
                      .trim()
                      .replace(/\s+/g, ' ')}`;
                    if (questSeenLines.has(normKey)) return;
                    questSeenLines.add(normKey);
                    archivedLineKeys.add(normKey);
                    collectedLines.push({
                      speaker: ln.speaker,
                      speakerRole: ln.speakerRole ?? 'npc',
                      text: ln.text,
                    });
                  };

                  if (q.introDialogue && q.introDialogue.length > 0) {
                    for (const ln of q.introDialogue) {
                      pushUniqueLine(ln);
                    }
                  }

                  const stageIdsToShow = activeAq
                    ? Array.from(new Set([q.initialStageId, activeAq.stage_id]))
                    : [q.initialStageId];

                  for (const sid of stageIdsToShow) {
                    const st = q.stages[sid];
                    if (st?.dialogue && st.dialogue.length > 0) {
                      for (const ln of st.dialogue) {
                        pushUniqueLine(ln);
                      }
                    }
                  }

                  if (collectedLines.length > 0) {
                    questDialogueArchive.push({
                      questId: q.id,
                      questTitle: q.title,
                      status: activeAq ? 'active' : 'completed',
                      lines: collectedLines,
                    });
                  }
                }

                const recordedHistory = rawRecordedHistory.filter((entry) => {
                  const normKey = `${entry.speaker.trim()}||${entry.text
                    .trim()
                    .replace(/\s+/g, ' ')}`;
                  return !archivedLineKeys.has(normKey);
                });

                const hasConversationHistory =
                  recordedHistory.length > 0 || questDialogueArchive.length > 0;

                return (
                  <>
                    {/* Scrollable Dialogue & Quests Page */}
                    <section className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
                      {/* NPC Profile Header + Actions (Shop / Talk / Rest) */}
                      <div className="rounded-xl border border-white/[0.08] bg-[#161720]/45 p-4 space-y-3">
                        <div className="flex items-start gap-3.5">
                          <div className="w-20 h-20 rounded-xl border border-white/12 bg-[#0B0C11]/55 flex items-end justify-center p-1 shrink-0">
                            <PixelNpcSprite
                              spriteKey={activeNpc.spriteKey}
                              name={activeNpc.name}
                              fallbackClassId={npcClass.id}
                              fallbackGender={activeNpc.gender}
                              className="w-16 h-16 drop-shadow-[0_4px_8px_rgba(0,0,0,0.8)]"
                            />
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <h4 className="font-display text-lg sm:text-xl font-semibold text-[#F5F3EE]">
                                {activeNpc.name}
                              </h4>
                              <span
                                className="text-xs font-semibold"
                                style={{ color: npcClass.accentHex }}
                              >
                                {npcClass.name}
                              </span>
                            </div>
                            <p className="text-xs text-[#9A968E]">
                              {activeNpc.roleTitle}
                              {' · '}
                              <span className="text-[#CFCAC0]">{npcLocationName}</span>
                              {(() => {
                                const locObj = world.locationMap[activeNpc.locationId];
                                const zoneObj =
                                  locObj?.zones?.find((z) => z.id === activeNpc.zoneId) ??
                                  locObj?.zones?.find((z) => z.npcIds.includes(activeNpc.id));
                                return zoneObj ? ` (${zoneObj.name})` : '';
                              })()}
                            </p>
                            {(() => {
                              const rt =
                                stableNpcRuntime?.[activeNpc.id] ??
                                state.npc_runtime?.[activeNpc.id];
                              const placement = state.npc_placements?.[activeNpc.id];
                              const homeLocId =
                                rt?.home_location_id ??
                                baseWorld.npcMap[activeNpc.id]?.homeLocationId ??
                                baseWorld.npcMap[activeNpc.id]?.locationId ??
                                activeNpc.locationId;
                              const homeZoneId =
                                rt?.home_zone_id ??
                                baseWorld.npcMap[activeNpc.id]?.homeZoneId ??
                                baseWorld.npcMap[activeNpc.id]?.zoneId ??
                                null;
                              const homeLocObj = baseWorld.locationMap[homeLocId];
                              const homeName = homeLocObj?.name ?? (homeLocId || 'Не размещён');
                              const homeZoneObj = homeZoneId
                                ? homeLocObj?.zones?.find((z) => z.id === homeZoneId)
                                : undefined;
                              const homeLabel = `${homeName}${homeZoneObj ? ` (${homeZoneObj.name})` : ''}`;

                              if (rt?.mode === 'in_transit' && rt.transit) {
                                const fromLocObj =
                                  baseWorld.locationMap[rt.transit.from_location_id];
                                const fromZoneObj = rt.transit.from_zone_id
                                  ? fromLocObj?.zones?.find(
                                      (z) => z.id === rt.transit?.from_zone_id
                                    )
                                  : undefined;
                                const fromLabel =
                                  fromZoneObj?.name ??
                                  fromLocObj?.name ??
                                  rt.transit.from_location_id;

                                const toLocId =
                                  rt.destination_location_id ?? rt.transit.to_location_id;
                                const toZoneId =
                                  rt.destination_zone_id !== undefined
                                    ? rt.destination_zone_id
                                    : rt.transit.to_zone_id;
                                const toLocObj = baseWorld.locationMap[toLocId];
                                const toZoneObj = toZoneId
                                  ? toLocObj?.zones?.find((z) => z.id === toZoneId)
                                  : undefined;
                                const toLabel = toZoneObj?.name ?? toLocObj?.name ?? toLocId;

                                return (
                                  <p className="text-[11px] text-sky-300/95">
                                    В пути: «{fromLabel}» → «{toLabel}»
                                  </p>
                                );
                              }

                              if (rt?.mode === 'roaming') {
                                return (
                                  <p className="text-[11px] text-sky-300/90">
                                    Прогуливается здесь · базовая локация: {homeLabel}
                                  </p>
                                );
                              }

                              if (
                                rt?.mode === 'quest_relocated' ||
                                rt?.mode === 'manual_relocated' ||
                                placement
                              ) {
                                const isQuest = rt
                                  ? rt.mode === 'quest_relocated'
                                  : placement?.source === 'quest';
                                const awayFromHome =
                                  homeLocId !== activeNpc.locationId ||
                                  (homeZoneId ?? null) !== (activeNpc.zoneId ?? null);
                                return (
                                  <p className="text-[11px] text-[#E5BC6B]">
                                    {isQuest ? 'Перемещён по сюжету' : 'Перемещён вручную'}
                                    {awayFromHome ? ` · базовая локация: ${homeLabel}` : ''}
                                  </p>
                                );
                              }

                              if (rt) {
                                const primaryDuty = getPrimaryStationDuty(rt.duties);
                                if (primaryDuty) {
                                  return (
                                    <p className="text-[11px] text-[#C8B992]">
                                      {formatNpcDutyLabel(primaryDuty)}
                                      {rt.home_is_overridden ? ' · дом изменён по сюжету' : ''}
                                    </p>
                                  );
                                }
                                if (rt.home_is_overridden) {
                                  return (
                                    <p className="text-[11px] text-[#C8B992]">
                                      Новая базовая локация по сюжету
                                    </p>
                                  );
                                }
                              }

                              return null;
                            })()}
                            {npcEquip.length > 0 && (
                              <p className="text-[11px] text-[#7D7971] truncate">
                                Снаряжение: {npcEquip.map((e) => e.name).join(' · ')}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Current Greeting Speech Bubble */}
                        <div className="rounded-r-lg border-l-2 border-[#D4A853]/65 bg-[#1B170F]/45 px-3.5 py-2.5 text-xs sm:text-sm text-[#EBE7DF] leading-relaxed">
                          <span className="font-semibold text-[#E5BC6B]">{activeNpc.name}: </span>
                          <span>«{activeNpc.greeting}»</span>
                        </div>

                        {/* Dialogue Page Action Strip */}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {(() => {
                            const isCompanionNpc = companions.some(
                              (c) => c.npc_id === activeNpc.id
                            );
                            const rt =
                              liveNpcRuntime?.[activeNpc.id] ??
                              stableNpcRuntime?.[activeNpc.id] ??
                              state.npc_runtime?.[activeNpc.id];

                            const formatLivePlace = (
                              locId?: string | null,
                              zoneId?: string | null
                            ) => {
                              if (!locId) return 'Не размещён';
                              const locObj =
                                baseWorld.locationMap[locId] ?? world.locationMap[locId];
                              const zoneObj = zoneId
                                ? locObj?.zones?.find((z) => z.id === zoneId)
                                : locObj?.zones?.find((z) => z.npcIds.includes(activeNpc.id));
                              const locName = locObj?.name ?? locId;
                              return zoneObj ? `${locName} · ${zoneObj.name}` : locName;
                            };

                            let dotClass = 'bg-[#D4A853]';
                            let borderClass = 'border-[#D4A853]/35 bg-[#1B170F]/55 text-[#F5E6C4]';
                            let label = formatLivePlace(activeNpc.locationId, activeNpc.zoneId);
                            let subNote: string | null = null;

                            if (isCompanionNpc && isInPlayerCastle) {
                              const roomKey = castleCompanionRooms[activeNpc.id] ?? 'overview';
                              dotClass =
                                'bg-[#38BDF8] animate-pulse shadow-[0_0_6px_rgba(56,189,248,0.85)]';
                              borderClass = 'border-[#38BDF8]/45 bg-[#0C1826]/70 text-[#E0F2FE]';
                              label = `Ваш замок · ${CASTLE_ROOM_LABELS[roomKey]}`;
                              subNote = 'в отряде';
                            } else if (isCompanionNpc) {
                              dotClass =
                                'bg-[#4ADE80] animate-pulse shadow-[0_0_6px_rgba(74,222,128,0.85)]';
                              borderClass = 'border-[#4ADE80]/40 bg-[#0B1F16]/70 text-[#DCFCE7]';
                              label = `${currentLocation.name}${
                                displayedZone ? ` · ${displayedZone.name}` : ''
                              }`;
                              subNote = 'рядом в отряде';
                            } else if (
                              activeNpc.id === 'maid_snezhok' ||
                              activeNpc.id === 'maid_ugolyok'
                            ) {
                              dotClass =
                                'bg-[#4ADE80] animate-pulse shadow-[0_0_6px_rgba(74,222,128,0.85)]';
                              borderClass = 'border-[#4ADE80]/40 bg-[#0B1F16]/70 text-[#DCFCE7]';
                              label = isInPlayerCastle
                                ? `Ваш замок · ${CASTLE_ROOM_LABELS[castleRoomKey]}`
                                : 'Ваш замок';
                            } else if (rt?.mode === 'in_transit' && rt.transit) {
                              const key = `${activeNpc.id}:${rt.transit.started_at_ms}`;
                              const shift = npcTransitShiftMs[key] ?? 0;
                              const isPausedHere = activeTransitPause?.transitKey === key;
                              const evalNowMs = isPausedHere
                                ? activeTransitPause.startedAtMs + serverTimeOffsetMs
                                : effectiveNowMs + serverTimeOffsetMs;
                              const shiftedArriveMs = rt.transit.arrives_at_ms + shift;
                              const remainingMs = Math.max(0, shiftedArriveMs - evalNowMs);
                              const activeLeg = rt.transit.legs.find((leg) => {
                                const s = leg.start_ms + shift;
                                const e = leg.end_ms + shift;
                                return evalNowMs >= s && evalNowMs < e;
                              });
                              const fromLocId =
                                activeLeg?.location_id ?? rt.transit.from_location_id;
                              const fromZoneId =
                                activeLeg !== undefined
                                  ? activeLeg.zone_id
                                  : rt.transit.from_zone_id;
                              const toLocId =
                                rt.destination_location_id ?? rt.transit.to_location_id;
                              const toZoneId =
                                rt.destination_zone_id !== undefined
                                  ? rt.destination_zone_id
                                  : rt.transit.to_zone_id;
                              const fromLabel = formatLivePlace(fromLocId, fromZoneId);
                              const toLabel = formatLivePlace(toLocId, toZoneId);
                              dotClass =
                                'bg-[#38BDF8] animate-pulse shadow-[0_0_6px_rgba(56,189,248,0.85)]';
                              borderClass = 'border-[#38BDF8]/45 bg-[#0C1826]/70 text-[#E0F2FE]';
                              label =
                                fromLabel === toLabel
                                  ? `В пути по «${toLabel}»`
                                  : `${fromLabel} → ${toLabel}`;
                              subNote = isPausedHere
                                ? 'остановился'
                                : remainingMs > 0
                                  ? formatCountdownRu(remainingMs)
                                  : 'прибывает';
                            } else if (rt?.mode === 'roaming') {
                              dotClass =
                                'bg-[#38BDF8] animate-pulse shadow-[0_0_6px_rgba(56,189,248,0.85)]';
                              borderClass = 'border-[#38BDF8]/45 bg-[#0C1826]/70 text-[#E0F2FE]';
                              subNote = 'прогуливается';
                            } else if (isNpcInCurrentLocation) {
                              dotClass =
                                'bg-[#4ADE80] animate-pulse shadow-[0_0_6px_rgba(74,222,128,0.85)]';
                              borderClass = 'border-[#4ADE80]/40 bg-[#0B1F16]/70 text-[#DCFCE7]';
                            }

                            return (
                              <div
                                title="Текущее положение NPC в реальном времени"
                                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs min-w-0 max-w-full ${borderClass}`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`}
                                />
                                <MapPin className="w-3.5 h-3.5 shrink-0 opacity-85" />
                                <span className="text-[11px] opacity-75 shrink-0">Сейчас:</span>
                                <span className="font-semibold truncate">{label}</span>
                                {subNote && (
                                  <span className="text-[11px] font-mono tabular-nums opacity-80 shrink-0">
                                    · {subNote}
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                          {!isNpcInCurrentLocation &&
                            activeNpc.locationId &&
                            (() => {
                              const targetNpcLoc = world.locationMap[activeNpc.locationId];
                              const targetLocLevelLocked = Boolean(
                                targetNpcLoc && hero.level < targetNpcLoc.minLevel
                              );
                              const targetLocHostileBlocked = Boolean(
                                targetNpcLoc &&
                                  targetNpcLoc.type === 'hostile' &&
                                  hero.is_exhausted
                              );
                              return (
                                <button
                                  type="button"
                                  disabled={
                                    isBusy ||
                                    hero.is_sleeping ||
                                    targetLocLevelLocked ||
                                    targetLocHostileBlocked
                                  }
                                  title={`Отправиться в «${npcLocationName}»`}
                                  onClick={() =>
                                    onTravelToNpcLocation(activeNpc.id, activeNpc.locationId)
                                  }
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                                >
                                  <MapPin className="w-3.5 h-3.5" />
                                  <span>
                                    {targetLocLevelLocked && targetNpcLoc
                                      ? `Локация с ур. ${targetNpcLoc.minLevel}`
                                      : 'Отправиться в локацию'}
                                  </span>
                                </button>
                              );
                            })()}

                          {hasShop && (
                            <button
                              type="button"
                              onClick={() => setNpcShopOverlayOpen(true)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                              <span>Открыть лавку</span>
                            </button>
                          )}

                          {isNpcInCurrentLocation &&
                            activeNpc.canRest &&
                            !hero.is_sleeping &&
                            needsRest && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={onRest}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#818CF8]/45 bg-[#161830] hover:bg-[#1E2140] disabled:opacity-40 text-xs font-medium text-[#C7D2FE] whitespace-nowrap cursor-pointer"
                              >
                                <Moon className="w-3.5 h-3.5" />
                                <span>Лечь спать ({sleepDurationLabel})</span>
                              </button>
                            )}
                        </div>
                      </div>

                      {/* Quests Offered by this NPC */}
                      {(() => {
                        const openNpcQuests: typeof npcQuests = [];
                        const completedNpcQuests: typeof npcQuests = [];
                        for (const q of npcQuests) {
                          const isActiveQ = state.active_quests.some((aq) => aq.quest_id === q.id);
                          const isDoneQ =
                            state.completed_quest_ids.includes(q.id) ||
                            state.daily_completed_quest_ids.includes(q.id);
                          if (!isActiveQ && isDoneQ) {
                            completedNpcQuests.push(q);
                          } else {
                            openNpcQuests.push(q);
                          }
                        }

                        const renderNpcOverlayQuestCard = (quest: (typeof npcQuests)[number]) => {
                          const activeEntry = state.active_quests.find(
                            (aq) => aq.quest_id === quest.id
                          );
                          const isActive = Boolean(activeEntry);
                          const isDonePermanent = state.completed_quest_ids.includes(quest.id);
                          const isDoneToday = state.daily_completed_quest_ids.includes(quest.id);
                          const targetNpcLoc = world.locationMap[activeNpc.locationId];
                          const targetLocLevelLocked = Boolean(
                            targetNpcLoc && hero.level < targetNpcLoc.minLevel
                          );
                          const targetLocHostileBlocked = Boolean(
                            targetNpcLoc && targetNpcLoc.type === 'hostile' && hero.is_exhausted
                          );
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

                          return (
                            <div
                              key={quest.id}
                              className={`rounded-xl border p-3.5 space-y-2.5 ${
                                quest.storylineId === 'twelve_seals' && !isDonePermanent
                                  ? 'border-[#D4A853]/40 bg-[#17150F]/50'
                                  : isDonePermanent || isDoneToday
                                    ? 'border-white/[0.06] bg-[#0D0E14]/40 opacity-85'
                                    : 'border-white/[0.08] bg-[#0F1016]/45'
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0">
                                  {quest.storylineId === 'twelve_seals' && (
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-[#E5BC6B] mb-1">
                                      <span>Глава {quest.storylineStep}/25</span>
                                      {grantTal && (
                                        <span style={{ color: grantTal.accentHex }}>
                                          · Бафф: {grantTal.name} ({grantTal.buffSummary})
                                        </span>
                                      )}
                                      {submitTal && (
                                        <span className="text-[#86EFAC]">
                                          · Сдача: {submitTal.name}
                                        </span>
                                      )}
                                      {quest.equipsAllTalismansOnAccept && (
                                        <span className="text-[#FDE047] font-semibold">
                                          · ВСЕ 12 Печатей!
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h6 className="text-sm font-semibold text-[#F5F3EE]">
                                      {quest.title}
                                    </h6>
                                    {quest.repeatableDaily && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#38BDF8]/15 border border-[#38BDF8]/35 text-[10px] font-semibold text-[#7DD3FC] whitespace-nowrap">
                                        <RefreshCw className="w-2.5 h-2.5 shrink-0" />
                                        Повторяемое
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-[#9A968E] mt-0.5">{quest.summary}</p>
                                </div>
                                <span className="text-[11px] font-mono text-[#9A968E] whitespace-nowrap shrink-0">
                                  Ур. {quest.minLevel}+
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                                <div className="text-xs text-[#C7C2B8] space-x-2">
                                  {displaySiteCoins > 0 && (
                                    <>
                                      <span className="text-[#4ADE80] font-mono">
                                        +{displaySiteCoins} Е
                                      </span>
                                      <span>·</span>
                                    </>
                                  )}
                                  <span className="font-mono text-[#FBBF24]">
                                    +{quest.rewards.gold} з.
                                  </span>
                                  <span>·</span>
                                  <span className="font-mono">+{quest.rewards.xp} XP</span>
                                  {displaySiteItemName && (
                                    <>
                                      <span>·</span>
                                      <span className="text-[#E5BC6B]">
                                        +{displaySiteItemName} (сайт)
                                      </span>
                                    </>
                                  )}
                                </div>

                                {isActive ? (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => onOpenQuestInJournal(quest.id)}
                                      className="px-3 py-1.5 rounded-lg border border-[#D4A853]/50 hover:bg-[#D4A853]/12 text-xs font-medium text-[#E5BC6B] cursor-pointer"
                                    >
                                      К заданию
                                    </button>
                                  </div>
                                ) : isDonePermanent ? (
                                  <span className="inline-flex items-center gap-1 text-xs text-[#4ADE80]">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Выполнено
                                  </span>
                                ) : isDoneToday ? (
                                  <span className="text-xs text-[#9A968E]">Выполнено сегодня</span>
                                ) : isNpcInCurrentLocation ? null : activeNpc.locationId ? (
                                  <button
                                    type="button"
                                    disabled={
                                      isBusy ||
                                      hero.is_sleeping ||
                                      targetLocLevelLocked ||
                                      targetLocHostileBlocked
                                    }
                                    title={`Перейти в «${npcLocationName}»`}
                                    onClick={() =>
                                      onTravelToNpcLocation(activeNpc.id, activeNpc.locationId)
                                    }
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                                  >
                                    <MapPin className="w-3.5 h-3.5" />
                                    <span>
                                      {targetLocLevelLocked && targetNpcLoc
                                        ? `Локация с ур. ${targetNpcLoc.minLevel}`
                                        : 'Перейти на локацию'}
                                    </span>
                                  </button>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-white/[0.03] text-[11px] text-[#8E8A82] whitespace-nowrap">
                                    Не размещён
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        };

                        return (
                          <div className="space-y-3">
                            <h5 className="text-xs font-semibold text-[#E5BC6B] flex items-center gap-1.5">
                              <ScrollText className="w-3.5 h-3.5" />
                              <span>
                                Задания персонажа ({openNpcQuests.length}
                                {completedNpcQuests.length > 0
                                  ? ` · выполнено: ${completedNpcQuests.length}`
                                  : ''}
                                )
                              </span>
                            </h5>

                            {npcQuests.length === 0 ? (
                              <p className="text-xs text-[#8E8A82] rounded-xl border border-dashed border-white/10 p-3.5">
                                У этого персонажа сейчас нет поручений.
                              </p>
                            ) : (
                              <>
                                {openNpcQuests.length > 0 ? (
                                  (() => {
                                    const regularNpcQuests = openNpcQuests.filter(
                                      (q) => !q.repeatableDaily
                                    );
                                    const repeatableNpcQuests = openNpcQuests.filter((q) =>
                                      Boolean(q.repeatableDaily)
                                    );
                                    return (
                                      <div className="space-y-3">
                                        {regularNpcQuests.length > 0 && (
                                          <div className="space-y-2.5">
                                            {regularNpcQuests.map(renderNpcOverlayQuestCard)}
                                          </div>
                                        )}
                                        {repeatableNpcQuests.length > 0 && (
                                          <div
                                            className={
                                              regularNpcQuests.length > 0
                                                ? 'pt-2 border-t border-white/[0.08] space-y-2.5'
                                                : 'space-y-2.5'
                                            }
                                          >
                                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#7DD3FC]">
                                              <RefreshCw className="w-3 h-3 shrink-0" />
                                              <span>
                                                Повторяемые и ежедневные (
                                                {repeatableNpcQuests.length})
                                              </span>
                                            </div>
                                            {repeatableNpcQuests.map(renderNpcOverlayQuestCard)}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })()
                                ) : (
                                  <p className="text-xs text-[#8E8A82] rounded-xl border border-dashed border-white/10 p-3.5">
                                    Все доступные поручения этого персонажа уже выполнены.
                                  </p>
                                )}

                                {completedNpcQuests.length > 0 && (
                                  <div className="pt-1 space-y-2.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setShowCompletedNpcOverlayQuests((prev) => !prev)
                                      }
                                      aria-expanded={showCompletedNpcOverlayQuests}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.12] bg-white/[0.03] hover:bg-white/[0.07] hover:border-[#D4A853]/40 text-xs font-medium text-[#C7C2B8] hover:text-[#F5F3EE] transition-colors cursor-pointer"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80]" />
                                      <span>
                                        {showCompletedNpcOverlayQuests
                                          ? 'Скрыть выполненные задания'
                                          : 'Показать выполненные задания'}{' '}
                                        ({completedNpcQuests.length})
                                      </span>
                                      {showCompletedNpcOverlayQuests ? (
                                        <ChevronUp className="w-3.5 h-3.5 opacity-80" />
                                      ) : (
                                        <ChevronDown className="w-3.5 h-3.5 opacity-80" />
                                      )}
                                    </button>
                                    {showCompletedNpcOverlayQuests && (
                                      <div className="space-y-2.5">
                                        {completedNpcQuests.map(renderNpcOverlayQuestCard)}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        );
                      })()}

                      {/* Conversation History (collapsible, collapsed by default) */}
                      {hasConversationHistory &&
                        (() => {
                          const isHistoryExpanded = Boolean(expandedNpcHistoryIds[activeNpc.id]);
                          const totalHistoryLines =
                            recordedHistory.length +
                            questDialogueArchive.reduce((acc, q) => acc + q.lines.length, 0);
                          return (
                            <div className="rounded-xl border border-white/[0.08] bg-[#0E0F15]/45 overflow-hidden">
                              <button
                                type="button"
                                aria-expanded={isHistoryExpanded}
                                onClick={() =>
                                  setExpandedNpcHistoryIds((prev) => ({
                                    ...prev,
                                    [activeNpc.id]: !prev[activeNpc.id],
                                  }))
                                }
                                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-white/[0.04] transition-colors cursor-pointer"
                              >
                                <span className="text-xs font-semibold text-[#E5BC6B] flex items-center gap-1.5">
                                  <MessageSquare className="w-3.5 h-3.5" />
                                  <span>История разговоров</span>
                                </span>
                                <span className="inline-flex items-center gap-2 text-[11px] text-[#7D7971] font-mono tabular-nums shrink-0">
                                  <span>{totalHistoryLines} репл.</span>
                                  {isHistoryExpanded ? (
                                    <ChevronUp className="w-3.5 h-3.5 text-[#9A968E]" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5 text-[#9A968E]" />
                                  )}
                                </span>
                              </button>

                              {isHistoryExpanded && (
                                <div className="px-3.5 pb-3.5 pt-1 border-t border-white/[0.06] space-y-3.5 max-h-[290px] overflow-y-auto">
                                  {questDialogueArchive.map((item) => (
                                    <div key={item.questId} className="space-y-2">
                                      <div className="flex items-center justify-between gap-2 text-xs text-[#ABA69C]">
                                        <span className="font-semibold text-[#E8E3D9] truncate">
                                          {item.questTitle}
                                        </span>
                                        <span
                                          className={
                                            item.status === 'completed'
                                              ? 'text-[#4ADE80] shrink-0'
                                              : 'text-[#FDE68A] shrink-0'
                                          }
                                        >
                                          {item.status === 'completed' ? 'Завершено' : 'Активно'}
                                        </span>
                                      </div>
                                      {item.lines.map((line, idx) => {
                                        const speakerLabel =
                                          line.speakerRole === 'hero' && line.speaker === 'Герой'
                                            ? heroDisplayName
                                            : line.speaker;
                                        const roleCard =
                                          line.speakerRole === 'hero'
                                            ? 'border-[#4ADE80]/30 bg-[#102119]/50'
                                            : line.speakerRole === 'villain'
                                              ? 'border-[#FB923C]/35 bg-[#231512]/50'
                                              : line.speakerRole === 'narrator'
                                                ? 'border-white/10 bg-[#171923]/45'
                                                : 'border-[#D4A853]/30 bg-[#1D1A12]/50';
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
                                            key={`${item.questId}-hist-${idx}`}
                                            className={`rounded-lg border px-3.5 py-2.5 space-y-1 ${roleCard}`}
                                          >
                                            <div className={`text-xs font-bold ${speakerColor}`}>
                                              {speakerLabel}
                                            </div>
                                            <p
                                              className={`text-sm leading-[1.6] ${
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
                                  ))}

                                  {recordedHistory.length > 0 && (
                                    <div className="space-y-2">
                                      {questDialogueArchive.length > 0 && (
                                        <div className="text-xs font-medium text-[#ABA69C] pt-1.5 border-t border-white/[0.08]">
                                          Недавние реплики и выборы
                                        </div>
                                      )}
                                      {recordedHistory.map((entry) => {
                                        const speakerLabel =
                                          entry.speakerRole === 'hero' && entry.speaker === 'Герой'
                                            ? heroDisplayName
                                            : entry.speaker;
                                        const roleCard =
                                          entry.speakerRole === 'hero'
                                            ? 'border-[#4ADE80]/30 bg-[#102119]/50'
                                            : entry.speakerRole === 'villain'
                                              ? 'border-[#FB923C]/35 bg-[#231512]/50'
                                              : entry.speakerRole === 'narrator'
                                                ? 'border-white/10 bg-[#171923]/45'
                                                : 'border-[#D4A853]/30 bg-[#1D1A12]/50';
                                        const speakerColor =
                                          entry.speakerRole === 'hero'
                                            ? 'text-[#6EE7B7]'
                                            : entry.speakerRole === 'villain'
                                              ? 'text-[#FDBA74]'
                                              : entry.speakerRole === 'narrator'
                                                ? 'text-[#B5B0A6]'
                                                : 'text-[#FDE68A]';
                                        return (
                                          <div
                                            key={entry.id}
                                            className={`rounded-lg border px-3.5 py-2.5 space-y-1 ${roleCard}`}
                                          >
                                            <div className="flex items-center justify-between gap-2 text-[11px] text-[#9A968E]">
                                              <span className={`font-bold text-xs ${speakerColor}`}>
                                                {speakerLabel}
                                                {entry.questTitle ? ` · ${entry.questTitle}` : ''}
                                              </span>
                                              <span className="font-mono tabular-nums shrink-0">
                                                {new Date(entry.timestamp).toLocaleTimeString(
                                                  'ru-RU',
                                                  {
                                                    hour: '2-digit',
                                                    minute: '2-digit',
                                                  }
                                                )}
                                              </span>
                                            </div>
                                            <p
                                              className={`text-sm leading-[1.6] ${
                                                entry.speakerRole === 'narrator'
                                                  ? 'italic text-[#CFCAC0]'
                                                  : 'text-[#F7F4EC]'
                                              }`}
                                            >
                                              {entry.text}
                                            </p>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                    </section>

                    {/* IN-WINDOW SHOP OVERLAY (OPENS OVER THE DIALOGUE PANE INSIDE THE SAME WINDOW) */}
                    {npcShopOverlayOpen && hasShop && (
                      <div
                        role="region"
                        aria-label={`Лавка: ${activeNpc.name}`}
                        className="absolute inset-0 z-20 flex flex-col bg-[#141419]/75 backdrop-blur-xl"
                      >
                        {/* Shop Overlay Sub-Header */}
                        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#0B0C11]/50 border-b border-[#D4A853]/30 shrink-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => setNpcShopOverlayOpen(false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.1] text-xs font-medium text-[#E5E0D6] whitespace-nowrap cursor-pointer"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                              <span>К диалогу</span>
                            </button>
                            <div className="flex items-center gap-1.5 min-w-0">
                              <ShoppingBag className="w-4 h-4 text-[#D4A853] shrink-0" />
                              <h4 className="text-sm font-semibold text-[#F5F3EE] truncate">
                                Лавка · {activeNpc.name}
                              </h4>
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5 text-xs font-mono tabular-nums shrink-0">
                            {fatigueSettings.trade_cost > 0 && (
                              <span className="text-[#38BDF8]">
                                +{fatigueSettings.trade_cost} уст.
                              </span>
                            )}
                            <span className="text-[#FBBF24] font-semibold">
                              У вас: {hero.gold} з.
                            </span>
                          </div>
                        </div>

                        {/* Shop Overlay Scrollable Goods */}
                        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
                          {activeNpc.shopConsumableIds &&
                            activeNpc.shopConsumableIds.length > 0 && (
                              <div className="space-y-2.5">
                                <p className="text-xs font-semibold text-[#7DD3FC]">
                                  Провизия и эликсиры (снятие усталости и баффы бодрости)
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                  {activeNpc.shopConsumableIds.map((consId) => {
                                    const cons = world.getConsumableById(consId);
                                    if (!cons || !cons.buyGold) return null;
                                    const rarity = RPG_RARITY_META[cons.rarity];
                                    const canAfford = hero.gold >= cons.buyGold;

                                    return (
                                      <div
                                        key={cons.id}
                                        className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 ${rarity.borderClass} ${rarity.bgClass}`}
                                      >
                                        <div className="flex items-start gap-2.5">
                                          <div className="w-8 h-8 rounded-lg bg-[#0B0B0E]/80 border border-white/10 flex items-center justify-center shrink-0">
                                            <PixelEquipIcon
                                              iconKey={cons.iconKey}
                                              className="w-6 h-6"
                                            />
                                          </div>
                                          <div className="min-w-0">
                                            <div
                                              className={`text-xs font-semibold leading-tight ${rarity.textClass}`}
                                            >
                                              {cons.name}
                                            </div>
                                            <div className="text-[11px] text-[#9A968E] mt-0.5">
                                              Припас · Ур. {cons.levelReq}+
                                            </div>
                                            <p className="text-[11px] text-[#C7C2B8] mt-1 leading-snug">
                                              {cons.description}
                                            </p>
                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums mt-1">
                                              {cons.restoreFatigue > 0 && (
                                                <span className="text-[#38BDF8]">
                                                  −{cons.restoreFatigue} уст.
                                                </span>
                                              )}
                                              {cons.restoreHp && cons.restoreHp > 0 && (
                                                <span className="text-[#4ADE80]">
                                                  +{cons.restoreHp} HP
                                                </span>
                                              )}
                                              {cons.buffName &&
                                                cons.buffMaxFatigue &&
                                                cons.buffDurationMinutes && (
                                                  <span className="text-[#FBBF24]">
                                                    +{cons.buffMaxFatigue} макс. уст. (
                                                    {formatDurationMinutesShort(
                                                      cons.buffDurationMinutes
                                                    )}
                                                    )
                                                  </span>
                                                )}
                                            </div>
                                          </div>
                                        </div>

                                        <button
                                          type="button"
                                          disabled={isBusy || !canAfford || actionsBlockedByFatigue}
                                          onClick={() => onBuyItem(activeNpc.id, cons.id)}
                                          className="w-full py-1.5 rounded-lg bg-[#38BDF8] hover:bg-[#7DD3FC] disabled:opacity-35 disabled:cursor-not-allowed text-[#0B0B0E] text-xs font-semibold cursor-pointer"
                                        >
                                          Купить за {cons.buyGold} з.
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                          {activeNpc.shopItemIds && activeNpc.shopItemIds.length > 0 && (
                            <div className="space-y-2.5">
                              <p className="text-xs font-semibold text-[#E5BC6B]">Снаряжение</p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {activeNpc.shopItemIds.map((tplId) => {
                                  const tpl = world.getEquipmentById(tplId);
                                  if (!tpl || !tpl.buyGold) return null;
                                  const rarity = RPG_RARITY_META[tpl.rarity];
                                  const canAfford = hero.gold >= tpl.buyGold;
                                  const nextClassName = previewClassIfEquipped(tpl);

                                  return (
                                    <div
                                      key={tpl.id}
                                      className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 ${rarity.borderClass} ${rarity.bgClass}`}
                                    >
                                      <div className="flex items-start gap-2.5">
                                        <div className="w-8 h-8 rounded-lg bg-[#0B0B0E]/80 border border-white/10 flex items-center justify-center shrink-0">
                                          <PixelEquipIcon
                                            iconKey={tpl.iconKey}
                                            className="w-6 h-6"
                                          />
                                        </div>
                                        <div className="min-w-0">
                                          <div
                                            className={`text-xs font-semibold leading-tight ${rarity.textClass}`}
                                          >
                                            {tpl.name}
                                          </div>
                                          <div className="text-[11px] text-[#9A968E] mt-0.5">
                                            {EQUIPMENT_SLOT_LABELS[tpl.slot]} · Ур. {tpl.levelReq}+
                                          </div>
                                          <div className="mt-1">
                                            <EquipmentStatComparison
                                              itemStats={tpl.stats}
                                              equippedItem={
                                                equippedBySlot[tpl.slot]?.template ?? null
                                              }
                                              className="text-[11px]"
                                            />
                                          </div>
                                          {nextClassName && (
                                            <div className="text-[11px] text-[#E5BC6B] mt-0.5">
                                              Класс → {nextClassName}
                                            </div>
                                          )}
                                        </div>
                                      </div>

                                      <button
                                        type="button"
                                        disabled={isBusy || !canAfford || actionsBlockedByFatigue}
                                        onClick={() => onBuyItem(activeNpc.id, tpl.id)}
                                        className="w-full py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-35 disabled:cursor-not-allowed text-[#0B0B0E] text-xs font-semibold cursor-pointer"
                                      >
                                        Купить за {tpl.buyGold} з.
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
          </div>
        </div>
      )}
    </div>
  );
}
