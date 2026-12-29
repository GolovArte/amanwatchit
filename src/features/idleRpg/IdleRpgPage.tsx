import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BatteryCharging,
  CheckCircle2,
  Coins,
  Compass,
  CornerDownLeft,
  CornerDownRight,
  Dice5,
  Flame,
  Footprints,
  Hammer,
  Heart,
  Home,
  KeyRound,
  Lock,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  Moon,
  Move,
  RefreshCw,
  Save,
  ScrollText,
  Shield,
  Sparkles,
  Sun,
  Swords,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useToast } from '../../components/Layout';
import { resolveCharacterClass } from '../../idleRpg/classes';
import {
  getNpcVoiceTone,
  isRpgSfxMuted,
  playAllTwelveTalismansSfx,
  playAmanGreetingVoiceSfx,
  playCombatVfxSfx,
  playCustomAudioTrack,
  playDialogueSceneSfx,
  playNpcDialogueOpenSfx,
  playQuestAcceptSfx,
  playQuestChoiceOutcomeSfx,
  playQuestCompleteSfx,
  playTalismanObtainSfx,
  playTalismanVaultSfx,
  setRpgSfxMuted,
  stopDialogueAudio,
} from '../../idleRpg/soundEffects';
import { getTalismanById } from '../../idleRpg/talismans';
import { isLocationRaidUnlocked, isLocationUnlocked, isZoneUnlocked } from '../../idleRpg/world';
import { areQuestPrerequisitesMet } from '../../idleRpg/quests';
import { getBattleArenaById, pickRandomBattleArena } from '../../idleRpg/battleArenas';
import { advanceNpcRuntimeAtTime, getActiveTransitLeg } from '../../idleRpg/npcMobility';
import {
  EQUIPMENT_SLOT_ORDER,
  RPG_STAT_LABELS,
  type ActiveQuestProgressDTO,
  type EnemyDefinition,
  type EquipmentSlot,
  type EquipmentTemplate,
  type IdleRpgStateDTO,
  type LocationAmbientNpc,
  type LocationZoneDefinition,
  type NpcTransitLegDTO,
  type QuestCheckOutcomeDTO,
  type QuestCompletionRewardDTO,
  type QuestDefinition,
  type RpgWalkableBounds,
  type TavernPatronDTO,
} from '../../types';
import {
  hasHeroWalkFrames,
  hasNpcWalkFrames,
  NPC_SPRITE_URLS,
  PixelHeroSprite,
  PixelNpcSprite,
} from './PixelSprites';
import {
  CharacterCreationScreen,
  type CharacterCreationSubmitPayload,
} from './CharacterCreationScreen';
import { useEldoriaWorld, type EldoriaWorldView } from './useEldoriaWorld';
import { AdminEldoriaStudioPanel } from './admin/AdminEldoriaStudioPanel';
import { EldoriaOrnamentalFrame } from './EldoriaOrnamentalFrame';
import {
  computeStageBackdropLayout,
  DEFAULT_INTERIOR_WALKABLE_BOUNDS,
  DEFAULT_PANORAMA_WALKABLE_BOUNDS,
  ELDORIA_STAGE_SPEC,
  resolveSceneWalkableBounds,
} from '../../idleRpg/stageSpec';
import { RPG_LOCATION_MAP } from '../../idleRpg/world';
import { useEldoriaPortal } from './EldoriaPortalTransition';
import { CastleCozyTransition } from './CastleCozyTransition';
import {
  buildAmbientSkirmishBeat,
  buildCombatAnimationSequence,
  type BattleShakeIntensity,
  type BattleVfxEvent,
  type FloatingCombatText,
  type PlannedCombatBeat,
  type SpriteCombatPose,
} from './BattleVfxOverlay';
import { EldoriaDialogueOverlay } from './EldoriaDialogueOverlay';
import { HeroAndCompanionsPanel } from './HeroAndCompanionsPanel';
import { WalkableBoundsControls, WalkableBoundsOverlay } from './WalkableBoundsEditor';
import { useStageMovement } from './useStageMovement';
import {
  SkirmishArenaOverlay,
  type SkirmishCompletionSummary,
} from './SkirmishArenaOverlay';
import { LiveCountdownText } from './LiveCountdownText';
import { CastleBlackjackOverlay } from './CastleBlackjackOverlay';
import {
  CastleGamesHubOverlay,
  type CastleSnezhokGameId,
} from './CastleGamesHubOverlay';
import { CastleRunicSlotsOverlay } from './CastleRunicSlotsOverlay';
import { CastleDicePokerOverlay } from './CastleDicePokerOverlay';
import { SewerKeyholeMinigameOverlay } from './SewerKeyholeMinigameOverlay';
import { MirroredDenBackdrop } from './MirroredDenBackdrop';
import { ObservatoryFlybyCutscene } from './ObservatoryFlybyCutscene';
import { WhiteoutAwakeningOverlay } from './WhiteoutAwakeningOverlay';
import {
  CastleManagementModal,
  type CastleManagementTab,
} from './CastleManagementModal';
import { CastleWelcomePlaque } from './CastleWelcomePlaque';
import {
  CASTLE_INITIAL_UNLOCKED_ROOM_IDS,
  EMPTY_CASTLE_MATERIALS,
  formatCastleCountdown,
  getCastleRoomBlueprint,
  isCastleRoomUnlocked,
} from '../../idleRpg/castleConstruction';
import {
  CASTLE_MAID_NPC_ID,
  CASTLE_ROOM_LABELS,
  CASTLE_UGOLYOK_NPC_ID,
  getSnezhokRoomCommentAudioUrl,
  getSnezhokRoomCommentKey,
  getUgolyokRoomCommentAudioUrl,
  hasUnplayedSnezhokRoomComment,
  normalizeCastleRoomKey,
  pickCastleCompanionStatus,
  pickInitialCastleCompanionRooms,
  pickNextCastleCompanionRoom,
  pickSnezhokRoomComment,
  pickUgolyokRoomComment,
  readPreferredCastleGameHost,
  writePreferredCastleGameHost,
  type CastleGameHost,
  type CastleRoomKey,
} from '../../idleRpg/castleLife';
import { useNyQuest } from '../nyQuest/NyQuestProvider';
import {
  buildFixedSkirmishWaves,
  buildRandomSkirmishWaves,
  SKIRMISH_MAX_ROUNDS,
  type SkirmishConfig,
} from '../../idleRpg/skirmishEngine';
import {
  DEFAULT_SANDBOX_SKIRMISH_ARENA,
  getSkirmishArenaById,
} from '../../idleRpg/skirmishArenaSpec';
import {
  computeCheckSuccessChance,
  formatCountdownRu,
  formatDurationMinutesShort,
  type NpcConversationEntry,
} from './idleRpgUiUtils';
import { BattleArenaOverlay, IdleTickProgressFill } from './overlays/BattleArenaOverlay';
import { WorldMapOverlay } from './overlays/WorldMapOverlay';
import { NpcAndShopOverlay } from './overlays/NpcAndShopOverlay';
import { QuestsJournalOverlay } from './overlays/QuestsJournalOverlay';
import { InventoryPickerModal } from './overlays/InventoryPickerModal';

type OverlayPanelId = 'locations' | 'npcs' | 'quests' | 'party';

const OVERLAY_EXCLUSIVE_WITH: Record<OverlayPanelId, readonly OverlayPanelId[]> = {
  locations: ['npcs', 'quests', 'party'],
  npcs: ['locations', 'quests', 'party'],
  quests: ['locations', 'npcs', 'party'],
  party: ['locations', 'npcs', 'quests'],
};


const TAVERN_TABLE_SEATS: ReadonlyArray<{
  leftPct: number;
  topPct: number;
  sizeClass: string;
  flipX?: boolean;
  tableLabel: string;
}> = [
  {
    // Mid-left wooden table with 2 candles
    leftPct: 23.5,
    topPct: 62.5,
    sizeClass: 'w-14 h-14 sm:w-[86px] sm:h-[86px]',
    tableLabel: 'Столик у свечей',
  },
  {
    // Center-back round wooden table near the barrel & lute
    leftPct: 40.5,
    topPct: 61.5,
    sizeClass: 'w-14 h-14 sm:w-[80px] sm:h-[80px]',
    flipX: true,
    tableLabel: 'Круглый стол у бочки',
  },
  {
    // Left foreground wooden table with frothy ale mug & candles
    leftPct: 12.5,
    topPct: 64.5,
    sizeClass: 'w-14 h-14 sm:w-[88px] sm:h-[88px]',
    tableLabel: 'Столик у стены со шкурами',
  },
];


export function IdleRpgPage() {
  const { user, updateBalanceLocal } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const { isTransitioning: isPortalTransitioning, startReturnToDenPortal } = useEldoriaPortal();
  const baseWorld = useEldoriaWorld();
  const isAdmin = user?.role === 'admin';

  const [openOverlays, setOpenOverlays] = useState<OverlayPanelId[]>([]);
  const [adminModalOpen, setAdminModalOpen] = useState<boolean>(false);
  const [skirmishConfig, setSkirmishConfig] = useState<SkirmishConfig | null>(null);
  const lastWonSkirmishQuestIdRef = useRef<string | null>(null);
  const activeSkirmishSessionTokenRef = useRef<{ questId: string; token: string } | null>(null);
  const pendingSkirmishCompleteRef = useRef<Promise<boolean> | null>(null);
  const lastSkirmishVictoryRef = useRef<{
    questId: string;
    summary: SkirmishCompletionSummary;
  } | null>(null);
  const [skirmishCompleteStatus, setSkirmishCompleteStatus] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');
  const [skirmishCompleteError, setSkirmishCompleteError] = useState<string | null>(null);
  const skirmishCompleteStatusRef = useRef(skirmishCompleteStatus);
  skirmishCompleteStatusRef.current = skirmishCompleteStatus;
  const startQuestSkirmishRef = useRef<(questId: string, preIssuedToken?: string) => void>(
    () => {}
  );
  const [boundsEditActive, setBoundsEditActive] = useState<boolean>(false);
  const [draftBounds, setDraftBounds] = useState<RpgWalkableBounds | null>(null);
  const [npcShopOverlayOpen, setNpcShopOverlayOpen] = useState<boolean>(false);
  const [locationsView, setLocationsView] = useState<'map' | 'list'>('map');
  const [questsJournalTab, setQuestsJournalTab] = useState<'quests' | 'log'>('quests');
  const [selectedQuestJournalId, setSelectedQuestJournalId] = useState<string | null>(null);
  const [questJournalFilter, setQuestJournalFilter] = useState<
    'active' | 'available' | 'completed'
  >('active');
  const [expandedQuestBlocks, setExpandedQuestBlocks] = useState<Record<string, boolean>>({});
  const [inventoryModalMode, setInventoryModalMode] = useState<
    null | { kind: 'slot'; slot: EquipmentSlot } | { kind: 'all' }
  >(null);

  const normalizeHistoryEntryKey = useCallback(
    (entry: { speaker: string; text: string; questTitle?: string }) =>
      `${entry.speaker.trim()}||${(entry.questTitle ?? '').trim()}||${entry.text
        .trim()
        .replace(/\s+/g, ' ')}`,
    []
  );

  const dedupeNpcHistoryList = useCallback(
    (entries: NpcConversationEntry[]): NpcConversationEntry[] => {
      const seen = new Set<string>();
      const out: NpcConversationEntry[] = [];
      for (const entry of entries) {
        if (!entry || typeof entry.speaker !== 'string' || typeof entry.text !== 'string') {
          continue;
        }
        const key = normalizeHistoryEntryKey(entry);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(entry);
      }
      return out.slice(-40);
    },
    [normalizeHistoryEntryKey]
  );

  const dedupeNpcHistoryMap = useCallback(
    (raw: unknown): { map: Record<string, NpcConversationEntry[]>; changed: boolean } => {
      if (!raw || typeof raw !== 'object') {
        return { map: {}, changed: false };
      }
      const next: Record<string, NpcConversationEntry[]> = {};
      let changed = false;
      for (const [npcId, list] of Object.entries(raw as Record<string, unknown>)) {
        if (!Array.isArray(list)) {
          changed = true;
          continue;
        }
        const cleaned = dedupeNpcHistoryList(list as NpcConversationEntry[]);
        if (cleaned.length !== list.length) {
          changed = true;
        }
        if (cleaned.length > 0) {
          next[npcId] = cleaned;
        }
      }
      return { map: next, changed };
    },
    [dedupeNpcHistoryList]
  );

  const npcHistoryStorageKey = `eldoria_npc_history_${user?.id ?? 'guest'}`;
  const [npcHistoryMap, setNpcHistoryMap] = useState<Record<string, NpcConversationEntry[]>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(`eldoria_npc_history_${user?.id ?? 'guest'}`);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return {};
      const cleaned: Record<string, NpcConversationEntry[]> = {};
      for (const [npcId, list] of Object.entries(parsed as Record<string, unknown>)) {
        if (!Array.isArray(list)) continue;
        const seen = new Set<string>();
        const out: NpcConversationEntry[] = [];
        for (const entry of list as NpcConversationEntry[]) {
          if (!entry || typeof entry.speaker !== 'string' || typeof entry.text !== 'string') {
            continue;
          }
          const key = `${entry.speaker.trim()}||${(entry.questTitle ?? '').trim()}||${entry.text
            .trim()
            .replace(/\s+/g, ' ')}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push(entry);
        }
        if (out.length > 0) {
          cleaned[npcId] = out.slice(-40);
        }
      }
      return cleaned;
    } catch {
      return {};
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(npcHistoryStorageKey);
      if (!raw) {
        setNpcHistoryMap({});
        return;
      }
      const parsed = JSON.parse(raw);
      const { map, changed } = dedupeNpcHistoryMap(parsed);
      setNpcHistoryMap(map);
      if (changed) {
        try {
          window.localStorage.setItem(npcHistoryStorageKey, JSON.stringify(map));
        } catch {
          // ignore storage quota issues
        }
      }
    } catch {
      setNpcHistoryMap({});
    }
  }, [npcHistoryStorageKey, dedupeNpcHistoryMap]);

  const appendNpcHistory = useCallback(
    (npcId: string, entries: Omit<NpcConversationEntry, 'id' | 'timestamp'>[]) => {
      if (!npcId || entries.length === 0) return;
      const now = Date.now();
      setNpcHistoryMap((prev) => {
        const existing = dedupeNpcHistoryList(prev[npcId] ?? []);
        const seenKeys = new Set(existing.map((e) => normalizeHistoryEntryKey(e)));
        const nextList = [...existing];
        let addedAny = false;
        for (let i = 0; i < entries.length; i++) {
          const item = entries[i];
          const key = normalizeHistoryEntryKey(item);
          if (seenKeys.has(key)) {
            continue;
          }
          seenKeys.add(key);
          addedAny = true;
          nextList.push({
            ...item,
            id: `${now}-${i}-${Math.random().toString(36).slice(2, 7)}`,
            timestamp: now,
          });
        }
        if (!addedAny && existing.length === (prev[npcId]?.length ?? 0)) {
          return prev;
        }
        const trimmed = nextList.slice(-40);
        const updated = { ...prev, [npcId]: trimmed };
        try {
          window.localStorage.setItem(npcHistoryStorageKey, JSON.stringify(updated));
        } catch {
          // ignore storage quota issues
        }
        return updated;
      });
    },
    [npcHistoryStorageKey, dedupeNpcHistoryList, normalizeHistoryEntryKey]
  );

  const isOverlayOpen = useCallback(
    (id: OverlayPanelId) => openOverlays.includes(id),
    [openOverlays]
  );

  const openOverlay = useCallback((id: OverlayPanelId) => {
    setOpenOverlays((prev) => {
      const excluded = OVERLAY_EXCLUSIVE_WITH[id];
      return [...prev.filter((item) => item !== id && !excluded.includes(item)), id];
    });
  }, []);

  const closeOverlay = useCallback((id: OverlayPanelId) => {
    if (id === 'npcs') {
      setNpcShopOverlayOpen(false);
    }
    if (id === 'npcs' || id === 'quests') {
      stopDialogueAudio();
    }
    setOpenOverlays((prev) => prev.filter((item) => item !== id));
  }, []);

  const toggleOverlay = useCallback((id: OverlayPanelId) => {
    setOpenOverlays((prev) => {
      if (prev.includes(id)) {
        if (id === 'npcs') {
          setNpcShopOverlayOpen(false);
        }
        if (id === 'npcs' || id === 'quests') {
          stopDialogueAudio();
        }
        return prev.filter((item) => item !== id);
      }
      const excluded = OVERLAY_EXCLUSIVE_WITH[id];
      return [...prev.filter((item) => !excluded.includes(item)), id];
    });
  }, []);

  const focusOverlay = useCallback((id: OverlayPanelId) => {
    setOpenOverlays((prev) => {
      if (!prev.includes(id) || prev[prev.length - 1] === id) return prev;
      return [...prev.filter((item) => item !== id), id];
    });
  }, []);

  const hasBlockingModalOpen =
    adminModalOpen || inventoryModalMode !== null;

  useBodyScrollLock(hasBlockingModalOpen);

  useEffect(() => {
    if (!adminModalOpen && !inventoryModalMode && openOverlays.length === 0) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (adminModalOpen) {
        setAdminModalOpen(false);
        return;
      }
      if (inventoryModalMode) {
        setInventoryModalMode(null);
        return;
      }
      if (npcShopOverlayOpen && openOverlays[openOverlays.length - 1] === 'npcs') {
        setNpcShopOverlayOpen(false);
        return;
      }
      setOpenOverlays((prev) => {
        const popped = prev[prev.length - 1];
        if (popped === 'npcs') {
          setNpcShopOverlayOpen(false);
        }
        if (popped === 'npcs' || popped === 'quests') {
          stopDialogueAudio();
        }
        return prev.slice(0, -1);
      });
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [adminModalOpen, inventoryModalMode, npcShopOverlayOpen, openOverlays]);
  const [selectedNpcId, setSelectedNpcId] = useState<string | null>(null);
  const [npcCatalogScope, setNpcCatalogScope] = useState<'location' | 'all'>('location');
  const [stageDialogueNpcId, setStageDialogueNpcId] = useState<string | null>(null);
  const [stageQuestId, setStageQuestId] = useState<string | null>(null);
  const [stageCompletion, setStageCompletion] = useState<QuestCompletionRewardDTO | null>(null);
  const [npcEntrance, setNpcEntrance] = useState<{
    npcIds: string[];
    npcNames: string[];
    durationMs: number;
    key: number;
  } | null>(null);
  const npcEntranceTimerRef = useRef<number | null>(null);
  const npcEntranceSeqRef = useRef<number>(1);
  const questsNavButtonRef = useRef<HTMLButtonElement | null>(null);
  const prevQuestSnapshotRef = useRef<{
    activeMap: Map<
      string,
      {
        stage_id: string;
        visit_done: boolean;
        talk_done: boolean;
        kills_done: number;
        kills_required: number;
      }
    >;
    completedSet: Set<string>;
  } | null>(null);
  const questStarSeqRef = useRef<number>(1);
  const questStarTimersRef = useRef<number[]>([]);
  const pendingTalkQuestStarsRef = useRef<number>(0);
  const isDialogueOpenRef = useRef<boolean>(false);
  isDialogueOpenRef.current = Boolean(stageDialogueNpcId || stageQuestId);
  const [flyingQuestStars, setFlyingQuestStars] = useState<
    Array<{
      id: number;
      startX: number;
      startY: number;
      dx: number;
      dy: number;
      midX: number;
      midY: number;
      delayMs: number;
    }>
  >([]);
  const [questButtonPulseKey, setQuestButtonPulseKey] = useState<number>(0);
  const [showCompletedStageQuests, setShowCompletedStageQuests] = useState<boolean>(false);
  const [showCompletedNpcOverlayQuests, setShowCompletedNpcOverlayQuests] = useState<boolean>(false);
  const [expandedNpcHistoryIds, setExpandedNpcHistoryIds] = useState<Record<string, boolean>>({});
  const [activeZoneId, setActiveZoneId] = useState<string | null>(null);
  const [displayedZoneId, setDisplayedZoneId] = useState<string | null>(null);
  const [panoramaLocked, setPanoramaLocked] = useState<boolean>(false);
  const [activeAmbientNpc, setActiveAmbientNpc] = useState<LocationAmbientNpc | null>(null);
  const {
    snezhokMissing,
    isLoading: nyQuestLoading,
    questState: nyQuestState,
  } = useNyQuest();
  const isSnezhokCastleVoiceBlocked = snezhokMissing || nyQuestLoading || !nyQuestState;
  const [castleGameView, setCastleGameView] = useState<null | 'hub' | CastleSnezhokGameId>(null);
  const [castleGameHost, setCastleGameHost] = useState<CastleGameHost>(() =>
    readPreferredCastleGameHost()
  );
  const effectiveCastleGameHost: CastleGameHost = snezhokMissing ? 'ugolyok' : castleGameHost;
  const handleChangeCastleGameHost = useCallback(
    (next: CastleGameHost) => {
      if (snezhokMissing && next === 'snezhok') return;
      setCastleGameHost(next);
      writePreferredCastleGameHost(next);
    },
    [snezhokMissing]
  );
  const isCastleGameOpen = castleGameView !== null;
  const [keyholeMinigameOpen, setKeyholeMinigameOpen] = useState<boolean>(false);
  const [observatoryFlybyOpen, setObservatoryFlybyOpen] = useState<boolean>(false);
  const [whiteoutAwakeningOpen, setWhiteoutAwakeningOpen] = useState<boolean>(false);
  const [amanObservatoryGlowing, setAmanObservatoryGlowing] = useState<boolean>(false);
  const spookyCastleAutoOpenedRef = useRef<Record<string, boolean>>({});
  const [castleModalTab, setCastleModalTab] = useState<CastleManagementTab | null>(null);
  const [snezhokRoomComment, setSnezhokRoomComment] = useState<string>('');
  const [snezhokDialogueMode, setSnezhokDialogueMode] = useState<'greeting' | 'comment'>('greeting');
  const [ugolyokRoomComment, setUgolyokRoomComment] = useState<string>('');
  const [ugolyokDialogueMode, setUgolyokDialogueMode] = useState<'greeting' | 'comment'>('greeting');
  const [castleDockMaid, setCastleDockMaid] = useState<CastleGameHost>('snezhok');
  const [castleCompanionRooms, setCastleCompanionRooms] = useState<Record<string, CastleRoomKey>>(
    {}
  );
  const [castleCompanionStatuses, setCastleCompanionStatuses] = useState<Record<string, string>>(
    {}
  );
  const ambientSnezhokAudioUrlRef = useRef<string | null>(null);
  const ambientSnezhokRotateTimerRef = useRef<number | null>(null);
  const [tavernVisitKey, setTavernVisitKey] = useState<number>(0);
  const [selectedTavernPatron, setSelectedTavernPatron] = useState<TavernPatronDTO | null>(null);
  const wasInTavernRef = useRef<boolean>(false);
  const [latestCompletion, setLatestCompletion] = useState<QuestCompletionRewardDTO | null>(null);
  const [latestOutcome, setLatestOutcome] = useState<QuestCheckOutcomeDTO | null>(null);
  const tickProgressValueRef = useRef<number>(0);
  const tickProgressListenersRef = useRef<Set<(pct: number) => void>>(new Set());
  const subscribeTickProgress = useCallback((listener: (pct: number) => void) => {
    tickProgressListenersRef.current.add(listener);
    listener(tickProgressValueRef.current);
    return () => {
      tickProgressListenersRef.current.delete(listener);
    };
  }, []);
  const emitTickProgress = useCallback((pct: number) => {
    tickProgressValueRef.current = pct;
    for (const listener of tickProgressListenersRef.current) {
      listener(pct);
    }
  }, []);
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => isRpgSfxMuted());
  const [walkAnimationsEnabled, setWalkAnimationsEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem('eldoria_walk_animations_enabled') !== 'false';
    } catch {
      return true;
    }
  });
  const [battleVfxEvents, setBattleVfxEvents] = useState<BattleVfxEvent[]>([]);
  const [floatingCombatTexts, setFloatingCombatTexts] = useState<FloatingCombatText[]>([]);
  const [stageShake, setStageShake] = useState<{
    key: number;
    intensity: BattleShakeIntensity;
  }>({ key: 0, intensity: 'none' });
  const [heroCombatPose, setHeroCombatPose] = useState<{
    key: number;
    pose: SpriteCombatPose;
  }>({ key: 0, pose: 'idle' });
  const [enemyCombatPose, setEnemyCombatPose] = useState<{
    key: number;
    pose: SpriteCombatPose;
  }>({ key: 0, pose: 'idle' });

  const handleToggleSfx = useCallback(() => {
    setSfxMuted((prev) => {
      const next = !prev;
      setRpgSfxMuted(next);
      if (next) {
        stopDialogueAudio();
      } else {
        playDialogueSceneSfx();
      }
      return next;
    });
  }, []);

  const handleToggleWalkAnimations = useCallback(() => {
    setWalkAnimationsEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('eldoria_walk_animations_enabled', next ? 'true' : 'false');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const playNpcGreetingVoice = useCallback(
    (npcId: string, greetingAudioUrl?: string | null) => {
      if (isSnezhokCastleVoiceBlocked && npcId === CASTLE_MAID_NPC_ID) {
        return;
      }
      stopDialogueAudio();
      const storageKey = 'eldoria_greeted_npcs_session_v1';
      let greetedIds: string[] = [];
      try {
        const raw = window.sessionStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            greetedIds = parsed.filter((id): id is string => typeof id === 'string');
          }
        }
      } catch {
        // Ignore sessionStorage errors
      }
      if (greetedIds.includes(npcId)) {
        return;
      }
      try {
        window.sessionStorage.setItem(storageKey, JSON.stringify([...greetedIds, npcId]));
      } catch {
        // Ignore sessionStorage errors
      }
      const customAudio = greetingAudioUrl?.trim();
      const playedCustomVoice =
        npcId === 'aman'
          ? playAmanGreetingVoiceSfx(false, customAudio || undefined)
          : customAudio
            ? playCustomAudioTrack(customAudio)
            : false;
      if (!playedCustomVoice) {
        playNpcDialogueOpenSfx(getNpcVoiceTone(npcId));
      }
    },
    [isSnezhokCastleVoiceBlocked]
  );

  useEffect(() => {
    return () => {
      stopDialogueAudio();
    };
  }, []);

  const stageSectionRef = useRef<HTMLElement | null>(null);
  const stageShakeRef = useRef<HTMLDivElement | null>(null);
  const heroPoseRef = useRef<HTMLDivElement | null>(null);
  const enemyPoseRef = useRef<HTMLDivElement | null>(null);
  const pendingNpcAfterTravelRef = useRef<string | null>(null);
  const pendingZoneOnlyNpcIdRef = useRef<string | null>(null);
  const [castleTransitionActive, setCastleTransitionActive] = useState(false);
  const [castleTransitionKey, setCastleTransitionKey] = useState(0);
  const castleTransitionActiveRef = useRef(false);
  castleTransitionActiveRef.current = castleTransitionActive;
  const prevLocIdForCastleFxRef = useRef<string | null>(null);
  const triggerCastleTransition = useCallback(() => {
    setCastleTransitionKey((k) => k + 1);
    setCastleTransitionActive(true);
  }, []);
  const castleWelcomeStorageKey = `eldoria_castle_welcome_seen_v1_${user?.id ?? 'guest'}`;
  const [castleWelcomeOpen, setCastleWelcomeOpen] = useState(false);
  const dismissCastleWelcome = useCallback(() => {
    setCastleWelcomeOpen(false);
    try {
      window.localStorage.setItem(castleWelcomeStorageKey, '1');
    } catch {
      // Ignore storage errors
    }
  }, [castleWelcomeStorageKey]);
  const heroBlockedBySleepOrFatigueRef = useRef<boolean>(false);
  const wasStageDialogueAnyOpenRef = useRef<boolean>(false);
  const wakeTickTriggeredForRef = useRef<number | null>(null);
  const combatTimersRef = useRef<number[]>([]);
  const sceneTimersRef = useRef<number[]>([]);
  const arenaTimersRef = useRef<number[]>([]);
  const [arenaTransition, setArenaTransition] = useState<
    'idle' | 'entering' | 'entered' | 'exiting' | 'exited'
  >('idle');
  const prevSceneLocationIdRef = useRef<string | null>(null);
  const prevSceneZoneRef = useRef<LocationZoneDefinition | null>(null);
  const [pendingStageAction, setPendingStageAction] = useState<
    | {
        type: 'enter_zone';
        zoneId: string;
        zoneName: string;
        targetX: number;
        targetY: number;
      }
    | {
        type: 'exit_zone';
        targetX: number;
        targetY: number;
      }
    | {
        type: 'travel_location';
        locationId: string;
        locationName: string;
        targetX: number;
        targetY: number;
      }
    | {
        type: 'engage_enemy';
        enemyId: string;
        enemyName: string;
        targetX: number;
        targetY: number;
      }
    | null
  >(null);
  const sceneReadyAtRef = useRef<number>(Date.now());
  const triggeredTransitionKeyRef = useRef<string | null>(null);
  const blockedEdgeWarnKeyRef = useRef<string | null>(null);
  const lastScrollableEntryRef = useRef<{ locationId: string; x: number; y: number } | null>(null);
  const lastAnimatedCombatLogIdRef = useRef<string | null>(null);
  const prevBattlesWonRef = useRef<number | null>(null);
  const prevCombatRoundRef = useRef<number | null>(null);
  const lastCombatAnimAtRef = useRef<number>(0);
  const skirmishCounterRef = useRef<number>(0);
  const combatSeededRef = useRef<boolean>(false);

  const clearArenaTimers = useCallback(() => {
    for (const id of arenaTimersRef.current) {
      window.clearTimeout(id);
    }
    arenaTimersRef.current = [];
  }, []);

  useEffect(() => clearArenaTimers, [clearArenaTimers]);

  const restartElementAnim = useCallback((el: HTMLDivElement | null, className: string) => {
    if (!el) return;
    el.classList.remove(
      'battle-shake-light',
      'battle-shake-medium',
      'battle-shake-heavy',
      'battle-hero-lunge',
      'battle-enemy-lunge',
      'battle-hit-recoil-left',
      'battle-hit-recoil-right',
      'battle-hero-dodge',
      'battle-enemy-defeat'
    );
    // Force reflow once to restart CSS animation cleanly without remounting React children
    void el.offsetWidth;
    if (className) {
      el.classList.add(className);
    }
  }, []);

  const clearCombatTimers = useCallback(() => {
    for (const id of combatTimersRef.current) {
      window.clearTimeout(id);
    }
    combatTimersRef.current = [];
  }, []);

  useEffect(() => clearCombatTimers, [clearCombatTimers]);

  const scheduleCombatTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      combatTimersRef.current = combatTimersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    combatTimersRef.current.push(id);
    return id;
  }, []);

  const triggerCombatBeats = useCallback(
    (beats: PlannedCombatBeat[]) => {
      if (beats.length === 0) return;
      lastCombatAnimAtRef.current = Date.now();

      for (const beat of beats) {
        scheduleCombatTimeout(() => {
          const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          const primaryEvent: BattleVfxEvent = { ...beat.vfx, id: `${stamp}-p` };
          const eventsToAdd: BattleVfxEvent[] = [primaryEvent];

          if (beat.secondaryVfx) {
            eventsToAdd.push({ ...beat.secondaryVfx, id: `${stamp}-s` });
          }

          setBattleVfxEvents((prev) => [...prev.slice(-6), ...eventsToAdd]);
          scheduleCombatTimeout(() => {
            const removeIds = new Set(eventsToAdd.map((e) => e.id));
            setBattleVfxEvents((prev) => prev.filter((e) => !removeIds.has(e.id)));
          }, 760);

          if (beat.shake !== 'none') {
            const shakeClass =
              beat.shake === 'heavy'
                ? 'battle-shake-heavy'
                : beat.shake === 'medium'
                  ? 'battle-shake-medium'
                  : 'battle-shake-light';
            restartElementAnim(stageShakeRef.current, shakeClass);
            setStageShake((prev) => ({ key: prev.key + 1, intensity: beat.shake }));
            scheduleCombatTimeout(() => {
              setStageShake((prev) =>
                prev.intensity === beat.shake ? { key: prev.key, intensity: 'none' } : prev
              );
            }, 500);
          }

          if (beat.heroPose) {
            const nextPose = beat.heroPose;
            const poseClass =
              nextPose === 'lunge'
                ? 'battle-hero-lunge'
                : nextPose === 'hit'
                  ? 'battle-hit-recoil-left'
                  : nextPose === 'dodge'
                    ? 'battle-hero-dodge'
                    : '';
            restartElementAnim(heroPoseRef.current, poseClass);
            setHeroCombatPose((prev) => ({ key: prev.key + 1, pose: nextPose }));
            scheduleCombatTimeout(() => {
              setHeroCombatPose((prev) =>
                prev.pose === nextPose ? { key: prev.key, pose: 'idle' } : prev
              );
            }, 470);
          }

          if (beat.enemyPose) {
            const nextPose = beat.enemyPose;
            const poseClass =
              nextPose === 'lunge'
                ? 'battle-enemy-lunge'
                : nextPose === 'hit'
                  ? 'battle-hit-recoil-right'
                  : nextPose === 'defeat'
                    ? 'battle-enemy-defeat'
                    : '';
            restartElementAnim(enemyPoseRef.current, poseClass);
            setEnemyCombatPose((prev) => ({ key: prev.key + 1, pose: nextPose }));
            scheduleCombatTimeout(() => {
              setEnemyCombatPose((prev) =>
                prev.pose === nextPose ? { key: prev.key, pose: 'idle' } : prev
              );
            }, nextPose === 'defeat' ? 580 : 470);
          }

          const textsToAdd: FloatingCombatText[] = [];
          if (beat.floatingText) {
            textsToAdd.push({ ...beat.floatingText, id: `${stamp}-ft1` });
          }
          if (beat.secondaryFloatingText) {
            textsToAdd.push({ ...beat.secondaryFloatingText, id: `${stamp}-ft2` });
          }
          if (textsToAdd.length > 0) {
            setFloatingCombatTexts((prev) => [...prev.slice(-6), ...textsToAdd]);
            scheduleCombatTimeout(() => {
              const removeIds = new Set(textsToAdd.map((t) => t.id));
              setFloatingCombatTexts((prev) => prev.filter((t) => !removeIds.has(t.id)));
            }, 1180);
          }

          playCombatVfxSfx(beat.sfx, Boolean(beat.isCrit));
        }, beat.delayMs);
      }
    },
    [restartElementAnim, scheduleCombatTimeout]
  );

  const stateQuery = useQuery({
    queryKey: ['idle-rpg-state'],
    queryFn: api.getIdleRpgState,
    refetchInterval: (query) => {
      if (
        hasBlockingModalOpen ||
        adminModalOpen ||
        Boolean(stageDialogueNpcId) ||
        Boolean(stageQuestId) ||
        Boolean(activeAmbientNpc) ||
        Boolean(selectedTavernPatron) ||
        Boolean(stageCompletion) ||
        arenaTransition !== 'idle'
      ) {
        return false;
      }
      const d = query.state.data;
      if (!d || d.hero.is_sleeping) return false;
      const loc = baseWorld.locationMap[d.hero.location_id];
      if (loc?.type === 'hostile' && d.hero.in_battle_arena) return false;
      const nowServerMs =
        d.server_time_ms && query.state.dataUpdatedAt
          ? d.server_time_ms + (Date.now() - query.state.dataUpdatedAt)
          : Date.now();
      let soonestMs = 45_000;
      if (d.npc_runtime) {
        for (const rt of Object.values(d.npc_runtime)) {
          if (typeof rt.next_move_at_ms === 'number' && rt.next_move_at_ms > 0) {
            const delta = rt.next_move_at_ms - nowServerMs + 600;
            if (delta < soonestMs) {
              soonestMs = delta;
            }
          }
        }
      }
      return Math.max(10_000, Math.min(60_000, Math.round(soonestMs)));
    },
  });

  const state = stateQuery.data;

  const serverTimeOffsetMs = useMemo(() => {
    if (!state?.server_time_ms || !stateQuery.dataUpdatedAt) return 0;
    return state.server_time_ms - stateQuery.dataUpdatedAt;
  }, [state?.server_time_ms, stateQuery.dataUpdatedAt]);

  const [npcTickNowMs, setNpcTickNowMs] = useState<number>(() => Date.now());
  const [npcTransitShiftMs, setNpcTransitShiftMs] = useState<Record<string, number>>({});
  const [activeTransitPause, setActiveTransitPause] = useState<{
    npcId: string;
    transitKey: string;
    startedAtMs: number;
  } | null>(null);
  const activeTransitPauseRef = useRef(activeTransitPause);
  activeTransitPauseRef.current = activeTransitPause;

  const commitActiveTransitPause = useCallback(() => {
    const prev = activeTransitPauseRef.current;
    if (!prev) return;
    const elapsed = Math.max(0, Date.now() - prev.startedAtMs);
    activeTransitPauseRef.current = null;
    setActiveTransitPause(null);
    if (elapsed > 0) {
      setNpcTransitShiftMs((cur) => ({
        ...cur,
        [prev.transitKey]: (cur[prev.transitKey] ?? 0) + elapsed,
      }));
    }
    setNpcTickNowMs(Date.now());
  }, []);

  const beginNpcTransitPause = useCallback(
    (npcId: string) => {
      const cur = activeTransitPauseRef.current;
      if (cur && cur.npcId === npcId) return;
      if (cur) {
        commitActiveTransitPause();
      }
      const rawRt = state?.npc_runtime?.[npcId];
      if (!rawRt || rawRt.mode !== 'in_transit' || !rawRt.transit) return;
      const next = {
        npcId,
        transitKey: `${npcId}:${rawRt.transit.started_at_ms}`,
        startedAtMs: Date.now(),
      };
      activeTransitPauseRef.current = next;
      setActiveTransitPause(next);
    },
    [state?.npc_runtime, commitActiveTransitPause]
  );

  // Sync transit pause lifecycle with the active dialogue NPC
  useEffect(() => {
    const cur = activeTransitPauseRef.current;
    if (!stageDialogueNpcId) {
      if (cur) {
        commitActiveTransitPause();
      }
      return;
    }
    if (cur && cur.npcId !== stageDialogueNpcId) {
      commitActiveTransitPause();
    }
    if (!activeTransitPauseRef.current) {
      beginNpcTransitPause(stageDialogueNpcId);
    }
  }, [stageDialogueNpcId, beginNpcTransitPause, commitActiveTransitPause]);

  useEffect(() => {
    setNpcTickNowMs(Date.now());
  }, [state?.npc_runtime, serverTimeOffsetMs]);

  useEffect(() => {
    const runtime = state?.npc_runtime;
    if (!runtime) return;
    const nowServerMs = Date.now() + serverTimeOffsetMs;
    const pausedNpcIdNow = activeTransitPause?.npcId ?? stageDialogueNpcId ?? null;
    let soonestDelayMs: number | null = null;
    for (const rt of Object.values(runtime)) {
      if (rt.mode !== 'in_transit' || !rt.transit) continue;
      if (pausedNpcIdNow && rt.npc_id === pausedNpcIdNow) continue;
      const key = `${rt.npc_id}:${rt.transit.started_at_ms}`;
      const shift = npcTransitShiftMs[key] ?? 0;
      for (const leg of rt.transit.legs) {
        const shiftedEnd = leg.end_ms + shift;
        if (shiftedEnd > nowServerMs) {
          const delay = shiftedEnd - nowServerMs + 80;
          if (soonestDelayMs === null || delay < soonestDelayMs) {
            soonestDelayMs = delay;
          }
          break;
        }
      }
      const shiftedArrive = rt.transit.arrives_at_ms + shift;
      if (shiftedArrive > nowServerMs) {
        const delay = shiftedArrive - nowServerMs + 80;
        if (soonestDelayMs === null || delay < soonestDelayMs) {
          soonestDelayMs = delay;
        }
      }
    }
    if (soonestDelayMs === null) return;
    const clampedDelay = Math.max(180, Math.min(60_000, Math.round(soonestDelayMs)));
    const timer = window.setTimeout(() => {
      setNpcTickNowMs(Date.now());
    }, clampedDelay);
    return () => {
      window.clearTimeout(timer);
    };
  }, [
    state?.npc_runtime,
    serverTimeOffsetMs,
    npcTickNowMs,
    npcTransitShiftMs,
    activeTransitPause?.npcId,
    stageDialogueNpcId,
  ]);

  const liveNpcRuntime = useMemo<IdleRpgStateDTO['npc_runtime'] | undefined>(() => {
    const raw = state?.npc_runtime;
    if (!raw) return undefined;
    const nowServerMs = npcTickNowMs + serverTimeOffsetMs;
    let changed = false;
    const out: NonNullable<IdleRpgStateDTO['npc_runtime']> = {};
    for (const [id, rt] of Object.entries(raw)) {
      if (rt.mode === 'in_transit' && rt.transit) {
        const key = `${id}:${rt.transit.started_at_ms}`;
        const accShift = npcTransitShiftMs[key] ?? 0;
        const isPausedHere = activeTransitPause?.transitKey === key;
        const shiftedRt =
          accShift > 0
            ? {
                ...rt,
                next_move_at_ms:
                  rt.next_move_at_ms !== null ? rt.next_move_at_ms + accShift : null,
                transit: {
                  ...rt.transit,
                  arrives_at_ms: rt.transit.arrives_at_ms + accShift,
                  legs: rt.transit.legs.map((leg) => ({
                    ...leg,
                    start_ms: leg.start_ms + accShift,
                    end_ms: leg.end_ms + accShift,
                  })),
                },
              }
            : rt;
        const evalNowMs = isPausedHere
          ? activeTransitPause.startedAtMs + serverTimeOffsetMs
          : nowServerMs;
        const next = advanceNpcRuntimeAtTime(shiftedRt, evalNowMs);
        out[id] = next;
        if (next !== rt) changed = true;
      } else {
        const next = advanceNpcRuntimeAtTime(rt, nowServerMs);
        out[id] = next;
        if (next !== rt) changed = true;
      }
    }
    return changed ? out : raw;
  }, [
    state?.npc_runtime,
    npcTickNowMs,
    serverTimeOffsetMs,
    npcTransitShiftMs,
    activeTransitPause,
  ]);

  const npcPlacementsJson = useMemo(
    () => JSON.stringify(state?.npc_placements ?? null),
    [state?.npc_placements]
  );
  const stableNpcPlacements = useMemo(
    () => state?.npc_placements ?? null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [npcPlacementsJson]
  );

  const npcRuntimeJson = useMemo(
    () => JSON.stringify(liveNpcRuntime ?? null),
    [liveNpcRuntime]
  );
  const stableNpcRuntime = useMemo(
    () => liveNpcRuntime ?? null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [npcRuntimeJson]
  );

  // Overlay per-player dynamic NPC placements and roaming schedules onto baseWorld
  const world = useMemo<EldoriaWorldView>(() => {
    const placements = stableNpcPlacements;
    const runtime = stableNpcRuntime;
    const hasPlacements = Boolean(placements && Object.keys(placements).length > 0);
    const hasRuntime = Boolean(runtime && Object.keys(runtime).length > 0);
    if (!hasPlacements && !hasRuntime) {
      return baseWorld;
    }

    const resolveMove = (npcId: string) => {
      const rt = runtime?.[npcId];
      if (rt && baseWorld.locationMap[rt.location_id]) {
        return {
          locationId: rt.location_id,
          zoneId: rt.zone_id,
          greetingOverride: rt.greeting_override,
          homeLocationId: rt.home_location_id,
          homeZoneId: rt.home_zone_id,
        };
      }
      const pl = placements?.[npcId];
      if (pl && baseWorld.locationMap[pl.location_id]) {
        return {
          locationId: pl.location_id,
          zoneId: pl.zone_id,
          greetingOverride: pl.greeting_override,
          homeLocationId: undefined,
          homeZoneId: undefined,
        };
      }
      return null;
    };

    const effectiveNpcs = baseWorld.npcs.map((npc) => {
      const mv = resolveMove(npc.id);
      if (!mv) return npc;
      return {
        ...npc,
        locationId: mv.locationId,
        zoneId: mv.zoneId ?? undefined,
        ...(mv.homeLocationId ? { homeLocationId: mv.homeLocationId } : {}),
        ...(mv.homeZoneId ? { homeZoneId: mv.homeZoneId } : { homeZoneId: undefined }),
        ...(mv.greetingOverride ? { greeting: mv.greetingOverride } : {}),
      };
    });

    const effectiveNpcMap: Record<string, (typeof effectiveNpcs)[number]> = {};
    for (const n of effectiveNpcs) effectiveNpcMap[n.id] = n;

    const effectiveLocations = baseWorld.locations.map((loc) => ({
      ...loc,
      npcIds: [...loc.npcIds],
      ...(loc.zones
        ? {
            zones: loc.zones.map((z) => ({
              ...z,
              npcIds: [...z.npcIds],
            })),
          }
        : {}),
    }));

    const effectiveLocationMap: Record<string, (typeof effectiveLocations)[number]> = {};
    for (const loc of effectiveLocations) effectiveLocationMap[loc.id] = loc;

    for (const npc of effectiveNpcs) {
      const mv = resolveMove(npc.id);
      if (!mv) continue;

      // Strip NPC from all non-target locations and zones
      for (const loc of effectiveLocations) {
        if (loc.id !== npc.locationId) {
          const idx = (loc.npcIds as string[]).indexOf(npc.id);
          if (idx !== -1) (loc.npcIds as string[]).splice(idx, 1);
          if (loc.zones) {
            for (const z of loc.zones) {
              const zIdx = (z.npcIds as string[]).indexOf(npc.id);
              if (zIdx !== -1) (z.npcIds as string[]).splice(zIdx, 1);
            }
          }
        }
      }

      const targetLoc = effectiveLocationMap[npc.locationId];
      if (!targetLoc) continue;
      if (!targetLoc.npcIds.includes(npc.id)) {
        (targetLoc.npcIds as string[]).push(npc.id);
      }
      if (targetLoc.zones && targetLoc.zones.length > 0) {
        if (mv.zoneId && targetLoc.zones.some((z) => z.id === mv.zoneId)) {
          for (const z of targetLoc.zones) {
            const list = z.npcIds as string[];
            const existingIdx = list.indexOf(npc.id);
            if (z.id === mv.zoneId) {
              if (existingIdx === -1) list.push(npc.id);
            } else if (existingIdx !== -1) {
              list.splice(existingIdx, 1);
            }
          }
        } else if (mv.zoneId === null) {
          // zoneId === null means walking/roaming the location's streets or overview square
          for (const z of targetLoc.zones) {
            const list = z.npcIds as string[];
            const existingIdx = list.indexOf(npc.id);
            if (existingIdx !== -1) list.splice(existingIdx, 1);
          }
        } else if (!targetLoc.zones.some((z) => z.npcIds.includes(npc.id))) {
          (targetLoc.zones[0].npcIds as string[]).push(npc.id);
        }
      }
    }

    const fallbackLoc = effectiveLocations[0] ?? baseWorld.locations[0];
    return {
      ...baseWorld,
      npcs: effectiveNpcs,
      npcMap: effectiveNpcMap,
      locations: effectiveLocations,
      locationMap: effectiveLocationMap,
      getLocationById: (id: string) => effectiveLocationMap[id] ?? fallbackLoc,
      getLocationByIdStrict: (id: string) => effectiveLocationMap[id],
    };
  }, [baseWorld, stableNpcPlacements, stableNpcRuntime]);

  const syncState = useCallback(
    (next: IdleRpgStateDTO) => {
      queryClient.setQueryData(['idle-rpg-state'], next);
      updateBalanceLocal(next.hero.coins_balance);
    },
    [queryClient, updateBalanceLocal]
  );

  const clearNpcEntrance = useCallback(() => {
    if (npcEntranceTimerRef.current !== null) {
      window.clearTimeout(npcEntranceTimerRef.current);
      npcEntranceTimerRef.current = null;
    }
    setNpcEntrance(null);
  }, []);

  useEffect(() => {
    return () => {
      if (npcEntranceTimerRef.current !== null) {
        window.clearTimeout(npcEntranceTimerRef.current);
        npcEntranceTimerRef.current = null;
      }
    };
  }, []);

  const getEffectiveSceneNpcIds = useCallback(
    (
      placements: IdleRpgStateDTO['npc_placements'] | undefined,
      runtime: IdleRpgStateDTO['npc_runtime'] | undefined,
      locationId: string,
      zoneId: string | null
    ): Set<string> => {
      const targetBaseLoc = baseWorld.locationMap[locationId];
      const result = new Set<string>();
      if (!targetBaseLoc) return result;
      const hasZones = Boolean(targetBaseLoc.zones && targetBaseLoc.zones.length > 0);

      const locNpcIds = new Set<string>(targetBaseLoc.npcIds);
      const zoneNpcIdsMap = new Map<string, Set<string>>();
      if (hasZones && targetBaseLoc.zones) {
        for (const z of targetBaseLoc.zones) {
          zoneNpcIdsMap.set(z.id, new Set<string>(z.npcIds));
        }
      }
      const firstZoneId = hasZones && targetBaseLoc.zones ? targetBaseLoc.zones[0].id : null;

      for (const npc of baseWorld.npcs) {
        const rt = runtime?.[npc.id];
        const pl = placements?.[npc.id];
        const targetLocId =
          rt && baseWorld.locationMap[rt.location_id]
            ? rt.location_id
            : pl && baseWorld.locationMap[pl.location_id]
              ? pl.location_id
              : null;
        if (!targetLocId) continue;
        const targetZoneId =
          rt && baseWorld.locationMap[rt.location_id]
            ? rt.zone_id
            : pl?.zone_id ?? null;

        if (targetLocId !== locationId) {
          locNpcIds.delete(npc.id);
          for (const zSet of zoneNpcIdsMap.values()) {
            zSet.delete(npc.id);
          }
          continue;
        }

        locNpcIds.add(npc.id);
        if (hasZones) {
          if (targetZoneId && zoneNpcIdsMap.has(targetZoneId)) {
            for (const [zId, zSet] of zoneNpcIdsMap.entries()) {
              if (zId === targetZoneId) {
                zSet.add(npc.id);
              } else {
                zSet.delete(npc.id);
              }
            }
          } else if (targetZoneId === null) {
            for (const zSet of zoneNpcIdsMap.values()) {
              zSet.delete(npc.id);
            }
          } else {
            let inAnyZone = false;
            for (const zSet of zoneNpcIdsMap.values()) {
              if (zSet.has(npc.id)) {
                inAnyZone = true;
                break;
              }
            }
            if (!inAnyZone && firstZoneId) {
              zoneNpcIdsMap.get(firstZoneId)?.add(npc.id);
            }
          }
        }
      }

      if (hasZones && zoneId) {
        const targetZoneSet = zoneNpcIdsMap.get(zoneId);
        if (targetZoneSet) {
          for (const id of targetZoneSet) result.add(id);
        }
        return result;
      }

      if (hasZones && !zoneId) {
        const zonedIds = new Set<string>();
        for (const zSet of zoneNpcIdsMap.values()) {
          for (const id of zSet) zonedIds.add(id);
        }
        for (const id of locNpcIds) {
          if (!zonedIds.has(id)) result.add(id);
        }
        return result;
      }

      for (const id of locNpcIds) result.add(id);
      return result;
    },
    [baseWorld]
  );

  const triggerNpcEntranceIfNeeded = useCallback(
    (
      prevState: IdleRpgStateDTO | undefined,
      nextState: IdleRpgStateDTO,
      locationId: string,
      zoneId: string | null,
      extraDelayMs = 0
    ): boolean => {
      if (!prevState) return false;
      if (prevState.hero.location_id !== nextState.hero.location_id) return false;
      if (nextState.hero.location_id !== locationId) return false;

      const companionIds = new Set((nextState.companions ?? []).map((c) => c.npc_id));
      const prevIds = getEffectiveSceneNpcIds(
        prevState.npc_placements,
        prevState.npc_runtime,
        locationId,
        zoneId
      );
      const nextIds = getEffectiveSceneNpcIds(
        nextState.npc_placements,
        nextState.npc_runtime,
        locationId,
        zoneId
      );

      const enteringIds: string[] = [];
      for (const id of nextIds) {
        if (!prevIds.has(id) && !companionIds.has(id) && baseWorld.npcMap[id]) {
          enteringIds.push(id);
        }
      }
      if (enteringIds.length === 0) return false;

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const staggerTotalMs = Math.max(0, enteringIds.length - 1) * 240;
      const durationMs = prefersReducedMotion
        ? 450
        : 1700 + staggerTotalMs + Math.max(0, extraDelayMs);

      const npcNames = enteringIds.map((id) => baseWorld.npcMap[id]?.name ?? id);
      const key = npcEntranceSeqRef.current++;

      if (npcEntranceTimerRef.current !== null) {
        window.clearTimeout(npcEntranceTimerRef.current);
      }
      stopDialogueAudio();
      setNpcEntrance({ npcIds: enteringIds, npcNames, durationMs, key });
      npcEntranceTimerRef.current = window.setTimeout(() => {
        npcEntranceTimerRef.current = null;
        setNpcEntrance((cur) => (cur?.key === key ? null : cur));
      }, durationMs);
      return true;
    },
    [baseWorld.npcMap, getEffectiveSceneNpcIds]
  );

  // Keep global navbar balance synced when RPG state updates
  useEffect(() => {
    if (state) {
      updateBalanceLocal(state.hero.coins_balance);
    }
  }, [state, updateBalanceLocal]);

  // Cleanup any pending flying quest star timers on unmount
  useEffect(() => {
    return () => {
      for (const timerId of questStarTimersRef.current) {
        window.clearTimeout(timerId);
      }
      questStarTimersRef.current = [];
    };
  }, []);

  const launchQuestStars = useCallback((count: number) => {
    if (count <= 0) return;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      setQuestButtonPulseKey((k) => k + 1);
      return;
    }

    const starCount = Math.min(3, count);
    const startX = window.innerWidth / 2;
    const startY = window.innerHeight / 2;
    const btnRect = questsNavButtonRef.current?.getBoundingClientRect();
    const targetX = btnRect ? btnRect.left + btnRect.width / 2 : window.innerWidth * 0.78;
    const targetY = btnRect ? btnRect.top + btnRect.height / 2 : window.innerHeight - 64;
    const dx = targetX - startX;
    const dy = targetY - startY;
    const arcOffset = dx >= 0 ? -56 : 56;
    const midX = dx * 0.5 + arcOffset;
    const midY = dy * 0.42 - 48;

    const newStars = Array.from({ length: starCount }, (_, idx) => ({
      id: questStarSeqRef.current++,
      startX,
      startY,
      dx,
      dy,
      midX,
      midY,
      delayMs: idx * 150,
    }));

    setFlyingQuestStars((cur) => [...cur, ...newStars]);

    newStars.forEach((star) => {
      const impactTimer = window.setTimeout(() => {
        setQuestButtonPulseKey((k) => k + 1);
      }, star.delayMs + 820);
      const removeTimer = window.setTimeout(() => {
        setFlyingQuestStars((cur) => cur.filter((s) => s.id !== star.id));
      }, star.delayMs + 1020);
      questStarTimersRef.current.push(impactTimer, removeTimer);
    });
  }, []);

  // Flush any talk-objective stars when the NPC/quest dialogue finishes
  useEffect(() => {
    if (!stageDialogueNpcId && !stageQuestId && pendingTalkQuestStarsRef.current > 0) {
      const pending = pendingTalkQuestStarsRef.current;
      pendingTalkQuestStarsRef.current = 0;
      launchQuestStars(pending);
    }
  }, [stageDialogueNpcId, stageQuestId, launchQuestStars]);

  // Launch a golden star from screen center to the "Задания и журнал" button on objective/quest completion
  useEffect(() => {
    if (!state) return;

    const nextActiveMap = new Map<
      string,
      {
        stage_id: string;
        visit_done: boolean;
        talk_done: boolean;
        kills_done: number;
        kills_required: number;
      }
    >();
    for (const aq of state.active_quests) {
      const qDef = world.getQuestById(aq.quest_id);
      const visitedIds = aq.visited_location_ids ?? [];
      const talkedIds = aq.talked_npc_ids ?? [];
      const visitDone = Boolean(
        qDef?.requiredVisitLocationId &&
          visitedIds.includes(qDef.requiredVisitLocationId)
      );
      const talkDone = Boolean(
        qDef?.requiredTalkNpcId && talkedIds.includes(qDef.requiredTalkNpcId)
      );
      nextActiveMap.set(aq.quest_id, {
        stage_id: aq.stage_id,
        visit_done: visitDone,
        talk_done: talkDone,
        kills_done: aq.kills_done,
        kills_required: aq.kills_required,
      });
    }
    const nextCompletedSet = new Set<string>([
      ...state.completed_quest_ids,
      ...state.daily_completed_quest_ids,
    ]);

    const prev = prevQuestSnapshotRef.current;
    prevQuestSnapshotRef.current = {
      activeMap: nextActiveMap,
      completedSet: nextCompletedSet,
    };

    if (!prev) return;

    let completedEvents = 0;
    for (const aq of state.active_quests) {
      const prevAq = prev.activeMap.get(aq.quest_id);
      const nextAq = nextActiveMap.get(aq.quest_id);
      if (!prevAq || !nextAq) continue;
      if (!prevAq.visit_done && nextAq.visit_done) completedEvents += 1;
      if (!prevAq.talk_done && nextAq.talk_done) {
        if (isDialogueOpenRef.current) {
          pendingTalkQuestStarsRef.current += 1;
        } else {
          completedEvents += 1;
        }
      }
      if (
        aq.kills_required > 0 &&
        prevAq.kills_done < aq.kills_required &&
        aq.kills_done >= aq.kills_required
      ) {
        completedEvents += 1;
      }
    }

    for (const prevQuestId of prev.activeMap.keys()) {
      if (!prev.completedSet.has(prevQuestId) && nextCompletedSet.has(prevQuestId)) {
        completedEvents += 1;
      }
    }

    if (completedEvents <= 0) return;

    launchQuestStars(completedEvents);
  }, [state, world, launchQuestStars]);

  const handleError = useCallback(
    (err: unknown) => {
      const msg = err instanceof ApiError ? err.detail : 'Не удалось выполнить действие.';
      notify(msg, 'error');
    },
    [notify]
  );

  const createCharacterMutation = useMutation({
    mutationFn: (payload: CharacterCreationSubmitPayload) => api.createIdleRpgCharacter(payload),
    onSuccess: (next) => {
      syncState(next);
      queryClient.invalidateQueries({ queryKey: ['den-state'] });
      queryClient.invalidateQueries({ queryKey: ['den-player-state'] });
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      });
      notify(
        `Добро пожаловать в Элдорию, ${next.hero.character_name || next.hero.class_info.name}!`,
        'success'
      );
    },
    onError: handleError,
  });

  const tickMutation = useMutation({
    mutationFn: api.tickIdleRpg,
    onSuccess: (next) => {
      syncState(next);
    },
  });

  const tickMutationRef = useRef(tickMutation);
  tickMutationRef.current = tickMutation;

  // Automatically wake hero when real-time sleep countdown finishes (no 1Hz root re-renders)
  useEffect(() => {
    const endsAt = state?.hero.sleep_ends_at_ms;
    if (!state?.hero.is_sleeping || !endsAt) {
      wakeTickTriggeredForRef.current = null;
      return;
    }

    const triggerWakeIfDue = () => {
      if (
        Date.now() >= endsAt &&
        wakeTickTriggeredForRef.current !== endsAt &&
        !tickMutationRef.current.isPending
      ) {
        wakeTickTriggeredForRef.current = endsAt;
        tickMutationRef.current.mutate();
      }
    };

    const delayMs = Math.max(0, endsAt - Date.now()) + 150;
    const timeoutId = window.setTimeout(triggerWakeIfDue, delayMs);
    const onVisibility = () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
        triggerWakeIfDue();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [state?.hero.is_sleeping, state?.hero.sleep_ends_at_ms]);

  // Live idle heartbeat: progress bar (DOM ref subscription, zero page re-renders) + automatic server tick every 6s while page is visible
  const tickIntervalMs = state?.tick_interval_ms ?? 6000;
  useEffect(() => {
    if (!state || !state.hero.character_created) {
      emitTickProgress(0);
      return;
    }
    let elapsed = 0;
    const stepMs = 200;
    emitTickProgress(0);
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      elapsed += stepMs;
      emitTickProgress(Math.min(100, Math.round((elapsed / tickIntervalMs) * 100)));
      if (elapsed >= tickIntervalMs) {
        elapsed = 0;
        emitTickProgress(0);
        if (!tickMutationRef.current.isPending) {
          tickMutationRef.current.mutate();
        }
      }
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [
    state?.hero.character_created,
    state?.hero.location_id,
    state?.hero.in_battle_arena,
    tickIntervalMs,
    emitTickProgress,
  ]);

  const travelMutation = useMutation({
    mutationFn: (locationId: string) => api.travelIdleRpg(locationId),
    onMutate: (locationId) => {
      stopDialogueAudio();
      clearNpcEntrance();
      clearArenaTimers();
      setArenaTransition('idle');
      if (
        locationId === 'player_castle' &&
        state?.hero.location_id !== 'player_castle' &&
        !castleTransitionActiveRef.current
      ) {
        triggerCastleTransition();
      }
    },
    onSuccess: (next) => {
      syncState(next);
      const loc = world.getLocationByIdStrict(next.hero.location_id);
      if (loc) notify(`Герой прибыл в «${loc.name}».`, 'info');
    },
    onError: (err) => {
      setCastleTransitionActive(false);
      handleError(err);
    },
  });

  const enterArenaMutation = useMutation({
    mutationFn: (enemyId?: string) => api.enterIdleRpgBattleArena(enemyId),
    onSuccess: (next) => {
      syncState(next);
      setArenaTransition('entered');
      const id = window.setTimeout(() => {
        arenaTimersRef.current = arenaTimersRef.current.filter((t) => t !== id);
        setArenaTransition('idle');
      }, 460);
      arenaTimersRef.current.push(id);
    },
    onError: (err) => {
      clearArenaTimers();
      setArenaTransition('idle');
      handleError(err);
    },
  });

  const leaveArenaMutation = useMutation({
    mutationFn: () => api.leaveIdleRpgBattleArena(),
    onSuccess: (next) => {
      syncState(next);
      setArenaTransition('exited');
      const id = window.setTimeout(() => {
        arenaTimersRef.current = arenaTimersRef.current.filter((t) => t !== id);
        setArenaTransition('idle');
      }, 380);
      arenaTimersRef.current.push(id);
    },
    onError: (err) => {
      clearArenaTimers();
      setArenaTransition('idle');
      handleError(err);
    },
  });

  const equipMutation = useMutation({
    mutationFn: (instanceId: string) => api.equipIdleRpgItem(instanceId),
    onSuccess: (next) => {
      syncState(next);
      queryClient.invalidateQueries({ queryKey: ['den-state'] });
      queryClient.invalidateQueries({ queryKey: ['den-player-state'] });
      notify(`Класс героя: ${next.hero.class_info.name}.`, 'success');
    },
    onError: handleError,
  });

  const unequipMutation = useMutation({
    mutationFn: (slot: EquipmentSlot) => api.unequipIdleRpgSlot(slot),
    onSuccess: (next) => {
      syncState(next);
      queryClient.invalidateQueries({ queryKey: ['den-state'] });
      queryClient.invalidateQueries({ queryKey: ['den-player-state'] });
    },
    onError: handleError,
  });

  const sellMutation = useMutation({
    mutationFn: (instanceId: string) => api.sellIdleRpgItem(instanceId),
    onSuccess: (next) => {
      syncState(next);
      notify('Предмет продан за игровое золото.', 'info');
    },
    onError: handleError,
  });

  const buyMutation = useMutation({
    mutationFn: ({ npcId, templateId }: { npcId: string; templateId: string }) =>
      api.buyIdleRpgShopItem(npcId, templateId),
    onSuccess: (next) => {
      syncState(next);
      notify('Покупка добавлена в рюкзак героя!', 'success');
    },
    onError: handleError,
  });

  const restMutation = useMutation({
    mutationFn: api.restIdleRpg,
    onSuccess: (next) => {
      syncState(next);
      stopDialogueAudio();
      setStageDialogueNpcId(null);
      setStageQuestId(null);
      setActiveAmbientNpc(null);
      const sleepLabel = formatDurationMinutesShort(next.fatigue_settings.sleep_duration_minutes);
      notify(
        `Герой лёг спать в городе на ${sleepLabel}. Усталость постепенно снижается — вы можете проснуться в любой момент.`,
        'info'
      );
    },
    onError: handleError,
  });

  const wakeMutation = useMutation({
    mutationFn: api.wakeIdleRpg,
    onSuccess: (next) => {
      syncState(next);
      notify(
        `Герой проснулся! Текущая усталость: ${next.hero.fatigue}/${next.hero.max_fatigue}, HP: ${next.hero.hp}/${next.hero.max_hp}.`,
        'success'
      );
    },
    onError: handleError,
  });

  const talkMutation = useMutation({
    mutationFn: ({ npcId, isAmbient }: { npcId: string; isAmbient: boolean }) =>
      api.talkIdleRpgNpc(npcId, isAmbient),
    onSuccess: (next, variables) => {
      syncState(next);
      if (!variables.isAmbient) {
        const talkedNpc = world.npcMap[variables.npcId];
        if (talkedNpc) {
          appendNpcHistory(talkedNpc.id, [
            {
              speaker: talkedNpc.name,
              speakerRole: 'npc',
              text: talkedNpc.greeting,
            },
          ]);
        }
      }
    },
    onError: handleError,
  });

  const useConsumableMutation = useMutation({
    mutationFn: (payload: string | { instanceId: string; targetNpcId?: string | null }) => {
      if (typeof payload === 'string') {
        return api.useIdleRpgConsumable(payload);
      }
      return api.useIdleRpgConsumable(payload.instanceId, payload.targetNpcId);
    },
    onSuccess: (next, payload) => {
      syncState(next);
      const targetNpcId = typeof payload === 'string' ? null : payload.targetNpcId;
      if (targetNpcId) {
        const comp = next.companions?.find((c) => c.npc_id === targetNpcId);
        notify(`Припас использован для спутника «${comp?.name ?? targetNpcId}»!`, 'success');
      } else {
        notify('Припас использован — силы восстановлены!', 'success');
      }
    },
    onError: handleError,
  });

  const recruitCompanionMutation = useMutation({
    mutationFn: (npcId: string) => api.recruitIdleRpgCompanion(npcId),
    onSuccess: (next, npcId) => {
      syncState(next);
      const npc = world.npcMap[npcId];
      notify(`«${npc?.name ?? npcId}» присоединился к вашему отряду!`, 'success');
    },
    onError: handleError,
  });

  const dismissCompanionMutation = useMutation({
    mutationFn: (npcId: string) => api.dismissIdleRpgCompanion(npcId),
    onSuccess: (next, npcId) => {
      syncState(next);
      const npc = world.npcMap[npcId];
      notify(`«${npc?.name ?? npcId}» покинул отряд. Снаряжение возвращено в рюкзак.`, 'info');
    },
    onError: handleError,
  });

  const equipCompanionMutation = useMutation({
    mutationFn: ({ npcId, instanceId }: { npcId: string; instanceId: string }) =>
      api.equipIdleRpgCompanionItem(npcId, instanceId),
    onSuccess: (next, vars) => {
      syncState(next);
      const comp = next.companions?.find((c) => c.npc_id === vars.npcId);
      notify(`Снаряжение надето на спутника «${comp?.name ?? vars.npcId}».`, 'success');
    },
    onError: handleError,
  });

  const unequipCompanionMutation = useMutation({
    mutationFn: ({ npcId, slot }: { npcId: string; slot: EquipmentSlot }) =>
      api.unequipIdleRpgCompanionSlot(npcId, slot),
    onSuccess: (next) => {
      syncState(next);
    },
    onError: handleError,
  });

  const startCastleConstructionMutation = useMutation({
    mutationFn: (roomId: string) => api.startCastleConstruction(roomId),
    onSuccess: (next, roomId) => {
      syncState(next);
      const bp = getCastleRoomBlueprint(roomId);
      notify(
        bp
          ? `Начато строительство комнаты «${bp.name}»!`
          : 'Строительство комнаты в замке начато!',
        'success'
      );
    },
    onError: handleError,
  });

  const syncCastleConstructionMutation = useMutation({
    mutationFn: () => api.syncCastleConstruction(),
    onSuccess: (next) => {
      const prevBuilt = new Set(state?.castle?.built_room_ids ?? []);
      const newlyBuilt = (next.castle?.built_room_ids ?? []).filter((id) => !prevBuilt.has(id));
      syncState(next);
      for (const roomId of newlyBuilt) {
        const bp = getCastleRoomBlueprint(roomId);
        if (bp) {
          notify(`Строительство завершено! Комната «${bp.name}» теперь открыта.`, 'success');
        }
      }
    },
  });

  const saveWalkableBoundsMutation = useMutation({
    mutationFn: async ({
      locationId,
      zoneId,
      bounds,
    }: {
      locationId: string;
      zoneId: string | null;
      bounds: RpgWalkableBounds;
    }) => {
      const rawLoc = baseWorld.locationMap[locationId];
      if (!rawLoc) {
        throw new Error('Локация не найдена в реестре.');
      }
      const nextLoc = zoneId
        ? {
            ...rawLoc,
            zones: (rawLoc.zones ?? []).map((z) =>
              z.id === zoneId ? { ...z, walkableBounds: bounds } : z
            ),
          }
        : {
            ...rawLoc,
            walkableBounds: bounds,
          };
      return api.upsertAdminIdleRpgEntity('location', nextLoc);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['idle-rpg-world'] });
      setBoundsEditActive(false);
      setDraftBounds(null);
      notify('Рамки передвижения для сцены сохранены!', 'success');
    },
    onError: handleError,
  });

  const acceptQuestMutation = useMutation({
    mutationFn: (questId: string) => api.acceptIdleRpgQuest(questId),
    onSuccess: (next, questId) => {
      const prevState = queryClient.getQueryData<IdleRpgStateDTO>(['idle-rpg-state']) ?? state;
      syncState(next);
      const acceptedDef = world.getQuestById(questId);
      let targetZoneId: string | null = activeZoneId;
      let zoomedFromOverview = false;
      if (acceptedDef) {
        stopDialogueAudio();
        setSelectedNpcId(acceptedDef.npcId);
        setStageDialogueNpcId(acceptedDef.npcId);
        setStageQuestId(acceptedDef.id);
        setStageCompletion(null);
        setActiveAmbientNpc(null);
        setSelectedTavernPatron(null);
        setLatestOutcome(null);
        const startStage = acceptedDef.stages[acceptedDef.initialStageId];
        const rawLines = [
          ...(acceptedDef.introDialogue ?? []),
          ...(startStage?.dialogue ?? []),
        ];
        const stageLines =
          rawLines.length > 0
            ? rawLines.map((line) => ({
                speaker: line.speaker,
                speakerRole: line.speakerRole ?? ('npc' as const),
                text: line.text,
                questTitle: acceptedDef.title,
              }))
            : [
                {
                  speaker: 'Хроника',
                  speakerRole: 'narrator' as const,
                  text: `Принято задание «${acceptedDef.title}». ${acceptedDef.summary}`,
                  questTitle: acceptedDef.title,
                },
              ];
        appendNpcHistory(acceptedDef.npcId, stageLines);
        const loc = world.getLocationByIdStrict(next.hero.location_id);
        const matchingZone = loc?.zones?.find((z) => z.npcIds.includes(acceptedDef.npcId));
        if (matchingZone) {
          if (activeZoneId === null) {
            targetZoneId = matchingZone.id;
            zoomedFromOverview = true;
          }
          setActiveZoneId((prev) => prev ?? matchingZone.id);
        }
        triggerNpcEntranceIfNeeded(
          prevState,
          next,
          next.hero.location_id,
          targetZoneId,
          zoomedFromOverview ? 550 : 0
        );
      }
      if (acceptedDef?.equipsAllTalismansOnAccept) {
        playAllTwelveTalismansSfx();
        notify(
          'Все 12 Печатей Зверей активированы! Колоссальный бафф готов к битве с Драконом Шэнем!',
          'success'
        );
      } else {
        playQuestAcceptSfx();
        notify('Задание принято!', 'success');
      }
    },
    onError: handleError,
  });

  const chooseQuestMutation = useMutation({
    mutationFn: ({ questId, choiceId }: { questId: string; choiceId: string }) =>
      api.chooseIdleRpgQuestOption(questId, choiceId),
    onSuccess: (
      { state: next, completion, outcome, skirmish_session_token: skirmishSessionToken },
      variables
    ) => {
      const prevState = queryClient.getQueryData<IdleRpgStateDTO>(['idle-rpg-state']) ?? state;
      stopDialogueAudio();
      syncState(next);
      setLatestOutcome(outcome);
      const questDef = world.getQuestById(variables.questId);
      if (stageDialogueNpcId || stageQuestId || stageCompletion) {
        triggerNpcEntranceIfNeeded(prevState, next, next.hero.location_id, activeZoneId);
      }
      if (questDef) {
        appendNpcHistory(questDef.npcId, [
          {
            speaker: next.hero.character_name || 'Герой',
            speakerRole: 'hero',
            text: outcome.choice_label,
            questTitle: questDef.title,
          },
          {
            speaker: world.npcMap[questDef.npcId]?.name ?? 'Хроника',
            speakerRole: 'narrator',
            text: outcome.narrative,
            questTitle: questDef.title,
          },
        ]);
      }
      if (completion) {
        const completedDef = world.getQuestById(completion.quest_id);
        if (completion.talisman_granted) {
          playTalismanObtainSfx();
        } else if (completion.talisman_submitted) {
          playTalismanVaultSfx();
        } else if (completedDef?.sealsAllTalismansOnComplete) {
          playAllTwelveTalismansSfx();
        } else {
          playQuestCompleteSfx();
        }
        setLatestCompletion(completion);
        setStageCompletion(completion);
        setStageQuestId(null);
        queryClient.invalidateQueries({ queryKey: ['my-inventory'] });
        queryClient.invalidateQueries({ queryKey: ['shop-items'] });
        queryClient.invalidateQueries({ queryKey: ['shop-craft-recipes'] });
        queryClient.invalidateQueries({ queryKey: ['my-transactions'] });
        queryClient.invalidateQueries({ queryKey: ['den'] });
        const grantedTalisman = completion.talisman_granted
          ? getTalismanById(completion.talisman_granted)
          : null;
        const submittedTalisman = completion.talisman_submitted
          ? getTalismanById(completion.talisman_submitted)
          : null;
        const autoJoinedNames = (completion.auto_recruited_companions ?? [])
          .map((c) => c.name)
          .join(', ');
        const unlockedNames = (completion.unlocked_recruit_companions ?? [])
          .map((c) => c.name)
          .join(', ');
        notify(
          `Квест «${completion.quest_title}» выполнен!${
            autoJoinedNames ? ` · В отряд вступил(а): ${autoJoinedNames}!` : ''
          }${
            unlockedNames
              ? ` · Доступен найм: ${unlockedNames} («Взять в отряд»)!`
              : ''
          }${grantedTalisman ? ` · Бафф: ${grantedTalisman.name}!` : ''}${
            submittedTalisman ? ` · ${submittedTalisman.name} сдана в Хранилище!` : ''
          }${completion.site_coins_awarded > 0 ? ` +${completion.site_coins_awarded} Е` : ''}${
            completion.site_item_awarded ? ` · Реликвия «${completion.site_item_awarded.name}»` : ''
          }`,
          'success'
        );
        if (
          variables.questId === 'newyear_gnomes_06_spooky_castle' &&
          variables.choiceId === 'chase_aman_into_secret_passage'
        ) {
          notify(
            'Aman скрылся в тайном проходе справа — идите за ним в Большую обсерваторию!',
            'info'
          );
        } else if (
          variables.questId === 'newyear_gnomes_07_observatory_finale' &&
          variables.choiceId === 'finish_newyear_story_to_castle'
        ) {
          const castleLoc = world.locations.find((l) => l.id === 'player_castle');
          if (
            castleLoc &&
            isLocationUnlocked(
              castleLoc,
              next.completed_quest_ids,
              next.hero.castle_visited,
              next.hero.castle_unlocked
            )
          ) {
            travelMutation.mutate('player_castle');
          }
        }
      } else {
        playQuestChoiceOutcomeSfx(outcome.passed);
        let launchedSkirmish = false;
        if (questDef && outcome.passed) {
          const prevActive = prevState?.active_quests.find(
            (aq) => aq.quest_id === variables.questId
          );
          const prevStage = prevActive ? questDef.stages[prevActive.stage_id] : undefined;
          const chosenObj = prevStage?.choices.find((c) => c.id === variables.choiceId);
          if (chosenObj?.triggersSkirmishOnSuccess && questDef.skirmishChallenge) {
            launchedSkirmish = true;
            startQuestSkirmishRef.current(questDef.id, skirmishSessionToken ?? undefined);
          }
        }
        if (!launchedSkirmish && questDef) {
          if (
            variables.questId === 'newyear_gnomes_06_spooky_castle' &&
            variables.choiceId === 'head_to_adjacent_room' &&
            outcome.passed
          ) {
            setStageQuestId(null);
            setStageDialogueNpcId(null);
            notify(
              'Из соседней комнаты доносится шум — войдите в приоткрытую дверь справа.',
              'info'
            );
          } else {
            const nextActive = next.active_quests.find(
              (aq) => aq.quest_id === variables.questId
            );
            const nextStage = nextActive ? questDef.stages[nextActive.stage_id] : undefined;
            const nextReqNpcId = nextStage?.requiredNpcId;
            if (nextReqNpcId && stageDialogueNpcId && nextReqNpcId !== stageDialogueNpcId) {
              setStageQuestId(null);
              setStageDialogueNpcId(null);
              const targetNpc = world.npcMap[nextReqNpcId];
              if (targetNpc) {
                notify(
                  `Найдите персонажа «${targetNpc.name}», чтобы продолжить расследование.`,
                  'info'
                );
              }
            }
          }
        }
      }
    },
    onError: handleError,
  });

  const completeQuestSkirmishMutation = useMutation({
    mutationFn: ({
      questId,
      sessionToken,
      summary,
    }: {
      questId: string;
      sessionToken: string;
      summary: SkirmishCompletionSummary;
    }) => api.completeIdleRpgQuestSkirmish(questId, sessionToken, summary),
    onSuccess: (next, { questId }) => {
      activeSkirmishSessionTokenRef.current = null;
      lastSkirmishVictoryRef.current = null;
      lastWonSkirmishQuestIdRef.current = questId;
      setSkirmishCompleteStatus('saved');
      setSkirmishCompleteError(null);
      syncState(next);
      const qDef = world.getQuestById(questId);
      const giverName = qDef ? (world.npcMap[qDef.npcId]?.name ?? 'NPC') : 'NPC';
      notify(
        qDef?.skirmishChallenge?.victoryNotice ??
          `Победа в стычке «${qDef?.skirmishChallenge?.title ?? 'сюжетный бой'}» засчитана! Вернитесь к ${giverName}, чтобы продолжить задание.`,
        'success'
      );
    },
    onError: (err) => {
      lastWonSkirmishQuestIdRef.current = null;
      const errMsg =
        err instanceof ApiError
          ? err.message
          : 'Не удалось отправить результат победы на сервер. Повторите попытку.';
      setSkirmishCompleteStatus('error');
      setSkirmishCompleteError(errMsg);
      handleError(err);
    },
  });

  const completeQuestSkirmishMutateAsyncRef = useRef(completeQuestSkirmishMutation.mutateAsync);
  completeQuestSkirmishMutateAsyncRef.current = completeQuestSkirmishMutation.mutateAsync;
  const useConsumableMutateAsyncRef = useRef(useConsumableMutation.mutateAsync);
  useConsumableMutateAsyncRef.current = useConsumableMutation.mutateAsync;
  const skirmishConfigRef = useRef(skirmishConfig);
  skirmishConfigRef.current = skirmishConfig;
  const worldRef = useRef(world);
  worldRef.current = world;

  const submitQuestSkirmishVictory = useCallback(
    async (questId: string, summary: SkirmishCompletionSummary): Promise<boolean> => {
      const sessionToken =
        activeSkirmishSessionTokenRef.current?.questId === questId
          ? activeSkirmishSessionTokenRef.current.token
          : '';
      lastSkirmishVictoryRef.current = { questId, summary };
      setSkirmishCompleteStatus('saving');
      setSkirmishCompleteError(null);
      const promise = completeQuestSkirmishMutateAsyncRef
        .current({ questId, sessionToken, summary })
        .then(() => true)
        .catch(() => false)
        .finally(() => {
          if (pendingSkirmishCompleteRef.current === promise) {
            pendingSkirmishCompleteRef.current = null;
          }
        });
      pendingSkirmishCompleteRef.current = promise;
      return promise;
    },
    []
  );

  const handleSkirmishConsumeItem = useCallback(
    async (instanceId: string, targetNpcId?: string | null) => {
      await useConsumableMutateAsyncRef.current({ instanceId, targetNpcId });
    },
    []
  );

  const handleSkirmishComplete = useCallback(
    async (outcome: 'victory' | 'defeat', summary: SkirmishCompletionSummary) => {
      const questId = skirmishConfigRef.current?.tutorialQuestId;
      if (outcome === 'victory' && questId) {
        await submitQuestSkirmishVictory(questId, summary);
      }
    },
    [submitQuestSkirmishVictory]
  );

  const handleRetrySkirmishComplete = useCallback(async () => {
    const saved = lastSkirmishVictoryRef.current;
    if (!saved) return;
    await submitQuestSkirmishVictory(saved.questId, saved.summary);
  }, [submitQuestSkirmishVictory]);

  const handleSkirmishExit = useCallback(async (options?: { force?: boolean }) => {
    const force = Boolean(options?.force);
    if (!force && pendingSkirmishCompleteRef.current) {
      await pendingSkirmishCompleteRef.current;
    }
    if (
      !force &&
      skirmishCompleteStatusRef.current === 'error' &&
      lastSkirmishVictoryRef.current &&
      activeSkirmishSessionTokenRef.current
    ) {
      // Keep overlay open and preserve session token so player can retry without replaying
      return;
    }
    const completedQuestId = lastWonSkirmishQuestIdRef.current;
    lastWonSkirmishQuestIdRef.current = null;
    lastSkirmishVictoryRef.current = null;
    activeSkirmishSessionTokenRef.current = null;
    setSkirmishCompleteStatus('idle');
    setSkirmishCompleteError(null);
    setSkirmishConfig(null);
    if (completedQuestId) {
      const qDef = worldRef.current.getQuestById(completedQuestId);
      if (qDef) {
        if (
          qDef.id === 'newyear_gnomes_06_spooky_castle' ||
          qDef.id === 'newyear_gnomes_07_observatory_finale'
        ) {
          setStageDialogueNpcId(null);
        } else {
          setSelectedNpcId(qDef.npcId);
          setStageDialogueNpcId(qDef.npcId);
        }
        setStageQuestId(qDef.id);
        setStageCompletion(null);
        setLatestOutcome(null);
      }
    }
  }, []);

  const currentLocation = useMemo(
    () => (state ? world.getLocationById(state.hero.location_id) : world.locations[0]),
    [state, world]
  );

  const spookyCastleQuestEntry = useMemo(
    () =>
      state?.active_quests.find(
        (aq) => aq.quest_id === 'newyear_gnomes_06_spooky_castle'
      ) ?? null,
    [state?.active_quests]
  );
  const spookyCastleQuestCompleted = Boolean(
    state?.completed_quest_ids.includes('newyear_gnomes_06_spooky_castle')
  );
  const observatoryQuestEntry = useMemo(
    () =>
      state?.active_quests.find(
        (aq) => aq.quest_id === 'newyear_gnomes_07_observatory_finale'
      ) ?? null,
    [state?.active_quests]
  );
  const observatoryQuestCompleted = Boolean(
    state?.completed_quest_ids.includes('newyear_gnomes_07_observatory_finale')
  );
  const isSpookyCastleDoorUnlocked =
    spookyCastleQuestCompleted ||
    Boolean(
      spookyCastleQuestEntry &&
        spookyCastleQuestEntry.stage_id !== 'sewer_locked_door_stage'
    );
  const isMirroredDenAccessible =
    spookyCastleQuestCompleted ||
    Boolean(
      spookyCastleQuestEntry &&
        (spookyCastleQuestEntry.stage_id === 'mirrored_den_aman_reveal' ||
          spookyCastleQuestEntry.stage_id === 'before_boss_cliffhanger')
    );
  const isAmanObservatoryGlowing =
    amanObservatoryGlowing ||
    observatoryQuestEntry?.stage_id === 'observatory_second_personality_whiteout';

  const locationZones = useMemo(
    () =>
      (currentLocation.zones ?? []).filter((z) =>
        isZoneUnlocked(z, state?.completed_quest_ids ?? [])
      ),
    [currentLocation.zones, state?.completed_quest_ids]
  );
  const hasPanoramicZones = locationZones.length > 0;
  const isCurrentLocationRaidUnlocked = useMemo(
    () => isLocationRaidUnlocked(currentLocation, state?.completed_quest_ids ?? []),
    [currentLocation, state?.completed_quest_ids]
  );
  const inBattleArena = Boolean(
    state?.hero.in_battle_arena &&
      currentLocation.type === 'hostile' &&
      isCurrentLocationRaidUnlocked &&
      !state?.hero.is_sleeping
  );
  const activeBattleArena = useMemo(() => {
    if (currentLocation.type !== 'hostile' || !inBattleArena) return null;
    return getBattleArenaById(state?.hero.location_arena_id) ?? pickRandomBattleArena();
  }, [currentLocation.type, inBattleArena, state?.hero.location_arena_id]);

  const scrollToStage = useCallback(() => {
    if (typeof window === 'undefined' || !stageSectionRef.current) return;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    stageSectionRef.current.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'nearest',
    });
  }, []);

  const isWorldMapOpen = openOverlays.includes('locations');
  useEffect(() => {
    if (isWorldMapOpen) {
      scrollToStage();
    }
  }, [isWorldMapOpen, scrollToStage]);

  heroBlockedBySleepOrFatigueRef.current = Boolean(
    state?.hero.is_sleeping || state?.hero.is_exhausted
  );

  // Stop any playing dialogue audio whenever all stage dialogue states close
  const isAnyStageDialogueStateOpen = Boolean(
    stageCompletion ||
      stageQuestId ||
      stageDialogueNpcId ||
      activeAmbientNpc ||
      selectedTavernPatron
  );
  useEffect(() => {
    if (wasStageDialogueAnyOpenRef.current && !isAnyStageDialogueStateOpen) {
      stopDialogueAudio();
    }
    wasStageDialogueAnyOpenRef.current = isAnyStageDialogueStateOpen;
  }, [isAnyStageDialogueStateOpen]);

  const latestWorldNpcMapRef = useRef(world.npcMap);
  latestWorldNpcMapRef.current = world.npcMap;
  const latestLocationZonesRef = useRef(currentLocation.zones);
  latestLocationZonesRef.current = currentLocation.zones;
  const lastVisitedLocationIdRef = useRef<string | null>(null);

  // Reset zoomed zone & townsfolk speech bubble ONLY when actually traveling to a different location
  useEffect(() => {
    if (lastVisitedLocationIdRef.current === currentLocation.id) {
      return;
    }
    const isInitialMount = lastVisitedLocationIdRef.current === null;
    lastVisitedLocationIdRef.current = currentLocation.id;

    setNpcShopOverlayOpen(false);
    const pendingNpcId = pendingNpcAfterTravelRef.current;
    if (pendingNpcId) {
      const pendingNpc = latestWorldNpcMapRef.current[pendingNpcId];
      if (pendingNpc && pendingNpc.locationId === currentLocation.id) {
        pendingNpcAfterTravelRef.current = null;
        const matchingZone = (latestLocationZonesRef.current ?? []).find((z) =>
          z.npcIds.includes(pendingNpcId)
        );
        setActiveZoneId(matchingZone?.id ?? null);
        setSelectedNpcId(pendingNpcId);
        setStageDialogueNpcId(pendingNpcId);
        setStageQuestId(null);
        setStageCompletion(null);
        setActiveAmbientNpc(null);
        setPanoramaLocked(false);
        if (!heroBlockedBySleepOrFatigueRef.current) {
          playNpcGreetingVoice(pendingNpcId, pendingNpc.greetingAudioUrl);
        }
        return;
      }
    }
    const pendingZoneNpcId = pendingZoneOnlyNpcIdRef.current;
    if (pendingZoneNpcId) {
      const pendingNpc = latestWorldNpcMapRef.current[pendingZoneNpcId];
      if (pendingNpc && pendingNpc.locationId === currentLocation.id) {
        pendingZoneOnlyNpcIdRef.current = null;
        const matchingZone = (latestLocationZonesRef.current ?? []).find(
          (z) => z.id === pendingNpc.zoneId || z.npcIds.includes(pendingZoneNpcId)
        );
        stopDialogueAudio();
        clearArenaTimers();
        setArenaTransition('idle');
        setActiveZoneId(matchingZone?.id ?? null);
        setSelectedNpcId(pendingZoneNpcId);
        setStageDialogueNpcId(null);
        setStageQuestId(null);
        setStageCompletion(null);
        setActiveAmbientNpc(null);
        setPanoramaLocked(false);
        return;
      }
    }
    if (isInitialMount) {
      return;
    }
    stopDialogueAudio();
    clearArenaTimers();
    setArenaTransition('idle');
    setActiveZoneId(null);
    setPanoramaLocked(false);
    setActiveAmbientNpc(null);
    setStageDialogueNpcId(null);
    setStageQuestId(null);
    setStageCompletion(null);
  }, [currentLocation.id, playNpcGreetingVoice, clearArenaTimers]);

  const activeZone = useMemo(
    () => (activeZoneId ? locationZones.find((z) => z.id === activeZoneId) ?? null : null),
    [activeZoneId, locationZones]
  );

  const displayedZone = useMemo(
    () => (displayedZoneId ? locationZones.find((z) => z.id === displayedZoneId) ?? null : null),
    [displayedZoneId, locationZones]
  );

  const isInGoldenGobletTavern =
    currentLocation.id === 'oakshield_citadel' && activeZone?.id === 'tavern';

  useEffect(() => {
    if (isInGoldenGobletTavern && !wasInTavernRef.current) {
      setTavernVisitKey((prev) => prev + 1);
      setSelectedTavernPatron(null);
    } else if (!isInGoldenGobletTavern && wasInTavernRef.current) {
      setSelectedTavernPatron(null);
    }
    wasInTavernRef.current = isInGoldenGobletTavern;
  }, [isInGoldenGobletTavern]);

  const tavernPatronsQuery = useQuery({
    queryKey: ['idle-rpg-tavern-patrons', tavernVisitKey],
    queryFn: () => api.getIdleRpgTavernPatrons(),
    enabled: isInGoldenGobletTavern && tavernVisitKey > 0,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });

  const tavernPatrons = useMemo(
    () => (isInGoldenGobletTavern ? tavernPatronsQuery.data?.patrons ?? [] : []),
    [isInGoldenGobletTavern, tavernPatronsQuery.data?.patrons]
  );

  const computePanoramaTransform = useCallback(
    (zone: LocationZoneDefinition, zoomMultiplier = 1): string => {
      const z = zone.zoom * zoomMultiplier;
      const minT = 100 - 100 * z;
      const tx = Math.max(minT, Math.min(0, 50 - zone.focusX * z));
      const ty = Math.max(minT, Math.min(0, 50 - zone.focusY * z));
      return `translate3d(${tx}%, ${ty}%, 0) scale(${z})`;
    },
    []
  );

  const [sceneCamera, setSceneCamera] = useState<{
    backdropUrl: string;
    mode: 'panorama' | 'zone_interior';
    transformOrigin: string;
    transform: string;
    transition: string;
    veilOpacity: number;
    isTransitioning: boolean;
  }>(() => ({
    backdropUrl: currentLocation.backdropUrl,
    mode: 'panorama',
    transformOrigin: '0% 0%',
    transform: 'translate3d(0%, 0%, 0) scale(1)',
    transition: 'transform 700ms cubic-bezier(0.22, 1, 0.36, 1)',
    veilOpacity: 0,
    isTransitioning: false,
  }));

  const dioramaStageRef = useRef<HTMLDivElement | null>(null);
  const backdropImgRef = useRef<HTMLImageElement | null>(null);
  const [dioramaStageSize, setDioramaStageSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [backdropNaturalSizes, setBackdropNaturalSizes] = useState<
    Record<string, { width: number; height: number }>
  >({});

  useEffect(() => {
    const el = dioramaStageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const syncSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      setDioramaStageSize((prev) =>
        Math.abs(prev.width - rect.width) > 0.5 || Math.abs(prev.height - rect.height) > 0.5
          ? { width: rect.width, height: rect.height }
          : prev
      );
    };
    syncSize();
    let rafId = 0;
    const observer = new ResizeObserver(() => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        syncSize();
      });
    });
    observer.observe(el);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [state?.hero.character_created]);

  const recordBackdropNaturalSize = useCallback((url: string, width: number, height: number) => {
    if (!url || width <= 0 || height <= 0) return;
    setBackdropNaturalSizes((prev) => {
      const existing = prev[url];
      if (existing && existing.width === width && existing.height === height) return prev;
      return { ...prev, [url]: { width, height } };
    });
  }, []);

  useEffect(() => {
    const img = backdropImgRef.current;
    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      recordBackdropNaturalSize(sceneCamera.backdropUrl, img.naturalWidth, img.naturalHeight);
    }
  }, [sceneCamera.backdropUrl, recordBackdropNaturalSize]);

  const scrollableWorld = useMemo(
    () =>
      !displayedZone && !activeZone && !inBattleArena
        ? currentLocation.scrollableWorld ??
          RPG_LOCATION_MAP[currentLocation.id]?.scrollableWorld ??
          null
        : null,
    [displayedZone, activeZone, inBattleArena, currentLocation]
  );

  const stageBackdropLayout = useMemo(() => {
    const nat = backdropNaturalSizes[sceneCamera.backdropUrl];
    const computed = computeStageBackdropLayout({
      stageWidth: dioramaStageSize.width,
      stageHeight: dioramaStageSize.height,
      naturalWidth: nat?.width ?? 0,
      naturalHeight: nat?.height ?? 0,
    });
    if (scrollableWorld) {
      return {
        ...computed,
        needsOrnamentalFrame: false,
        topFramePx: 0,
        bottomFramePx: 0,
        artworkTopPx: 0,
        artworkHeightPx: Math.max(0, dioramaStageSize.height),
      };
    }
    if (currentLocation.id === 'player_castle') {
      const baseArtworkHeight = computed.needsOrnamentalFrame
        ? computed.artworkHeightPx
        : Math.max(0, dioramaStageSize.height);
      const rawTotalGap = Math.max(0, Math.round(dioramaStageSize.height - baseArtworkHeight));
      const minCastleBottomPx = dioramaStageSize.width < 640 ? 96 : 108;
      const bottomFramePx = Math.max(minCastleBottomPx, rawTotalGap);
      const artworkHeightPx = Math.max(0, Math.round(dioramaStageSize.height - bottomFramePx));
      return {
        ...computed,
        needsOrnamentalFrame: bottomFramePx > 0,
        topFramePx: 0,
        bottomFramePx,
        artworkTopPx: 0,
        artworkHeightPx,
      };
    }
    return computed;
  }, [
    backdropNaturalSizes,
    sceneCamera.backdropUrl,
    dioramaStageSize.width,
    dioramaStageSize.height,
    scrollableWorld,
    currentLocation.id,
  ]);

  const clearSceneTimers = useCallback(() => {
    for (const id of sceneTimersRef.current) {
      window.clearTimeout(id);
    }
    sceneTimersRef.current = [];
  }, []);

  useEffect(() => clearSceneTimers, [clearSceneTimers]);

  // Gently preload segment interior backdrops one-by-one after initial render to avoid burst traffic
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urls = Array.from(
      new Set<string>([
        currentLocation.backdropUrl,
        ...(activeBattleArena ? [activeBattleArena.backdropUrl] : []),
        ...locationZones.map((z) => z.backdropUrl).filter((u): u is string => Boolean(u)),
      ])
    );
    let cancelled = false;
    const timers: number[] = [];
    const imgs: HTMLImageElement[] = [];

    urls.forEach((url, index) => {
      const id = window.setTimeout(() => {
        if (cancelled) return;
        const img = new Image();
        img.src = url;
        imgs.push(img);
      }, 600 + index * 350);
      timers.push(id);
    });

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
      imgs.length = 0;
    };
  }, [currentLocation.backdropUrl, activeBattleArena, locationZones]);

  // Collapse completed quests whenever the player switches to another NPC
  useEffect(() => {
    setShowCompletedStageQuests(false);
  }, [stageDialogueNpcId]);

  useEffect(() => {
    setShowCompletedNpcOverlayQuests(false);
  }, [selectedNpcId]);

  // Cinematic camera transition engine: zoom deeply into building -> swap to dedicated segment scene -> zoom out onto interior
  useEffect(() => {
    const locChanged = prevSceneLocationIdRef.current !== currentLocation.id;
    const prevZone = locChanged ? null : prevSceneZoneRef.current;
    const targetZone = activeZone;
    const prevBackdrop = prevZone?.backdropUrl || currentLocation.backdropUrl;
    const nextBackdrop = targetZone?.backdropUrl || currentLocation.backdropUrl;

    // Ignore world/NPC metadata refreshes for the exact same zone & backdrop (never interrupt transitions or eject hero)
    if (!locChanged && prevZone?.id === targetZone?.id && prevBackdrop === nextBackdrop) {
      prevSceneZoneRef.current = targetZone;
      return;
    }

    clearSceneTimers();

    prevSceneLocationIdRef.current = currentLocation.id;
    prevSceneZoneRef.current = targetZone;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const scheduleSceneStep = (fn: () => void, delayMs: number) => {
      const tid = window.setTimeout(fn, delayMs);
      sceneTimersRef.current.push(tid);
    };

    // Location travel or initial load: land directly on the target scene without stale pan from previous town
    if (locChanged) {
      lastScrollableEntryRef.current = null;
      setDisplayedZoneId(targetZone?.id ?? null);
      if (targetZone?.backdropUrl) {
        if (prefersReducedMotion) {
          setSceneCamera({
            backdropUrl: targetZone.backdropUrl,
            mode: 'zone_interior',
            transformOrigin: '50% 56%',
            transform: 'translate3d(0%, 0%, 0) scale(1)',
            transition: 'none',
            veilOpacity: 0,
            isTransitioning: false,
          });
        } else {
          setSceneCamera({
            backdropUrl: targetZone.backdropUrl,
            mode: 'zone_interior',
            transformOrigin: '50% 56%',
            transform: 'translate3d(0%, 0%, 0) scale(1.24)',
            transition: 'none',
            veilOpacity: 0.7,
            isTransitioning: true,
          });
          scheduleSceneStep(() => {
            setSceneCamera({
              backdropUrl: targetZone.backdropUrl!,
              mode: 'zone_interior',
              transformOrigin: '50% 56%',
              transform: 'translate3d(0%, 0%, 0) scale(1)',
              transition: 'transform 520ms cubic-bezier(0.16, 1, 0.3, 1)',
              veilOpacity: 0,
              isTransitioning: false,
            });
          }, 36);
        }
      } else {
        setSceneCamera({
          backdropUrl: currentLocation.backdropUrl,
          mode: 'panorama',
          transformOrigin: '0% 0%',
          transform: targetZone
            ? computePanoramaTransform(targetZone, 1)
            : 'translate3d(0%, 0%, 0) scale(1)',
          transition: prefersReducedMotion
            ? 'none'
            : 'transform 650ms cubic-bezier(0.22, 1, 0.36, 1)',
          veilOpacity: 0,
          isTransitioning: false,
        });
      }
      return;
    }

    // Same zone (e.g., admin edited backdropUrl live): sync image URL silently without replaying transition
    if (prevZone?.id === targetZone?.id) {
      setDisplayedZoneId(targetZone?.id ?? null);
      setSceneCamera((prev) => ({
        ...prev,
        backdropUrl: targetZone?.backdropUrl || currentLocation.backdropUrl,
        mode: targetZone?.backdropUrl ? 'zone_interior' : 'panorama',
        veilOpacity: 0,
        isTransitioning: false,
      }));
      return;
    }

    // Reduced-motion fallback: crisp instant swap with no multi-stage zoom animation
    if (prefersReducedMotion) {
      setDisplayedZoneId(targetZone?.id ?? null);
      if (targetZone?.backdropUrl) {
        setSceneCamera({
          backdropUrl: targetZone.backdropUrl,
          mode: 'zone_interior',
          transformOrigin: '50% 56%',
          transform: 'translate3d(0%, 0%, 0) scale(1)',
          transition: 'none',
          veilOpacity: 0,
          isTransitioning: false,
        });
      } else {
        setSceneCamera({
          backdropUrl: currentLocation.backdropUrl,
          mode: 'panorama',
          transformOrigin: '0% 0%',
          transform: targetZone
            ? computePanoramaTransform(targetZone, 1)
            : 'translate3d(0%, 0%, 0) scale(1)',
          transition: 'none',
          veilOpacity: 0,
          isTransitioning: false,
        });
      }
      return;
    }

    const prevHasInterior = Boolean(prevZone?.backdropUrl);
    const targetHasInterior = Boolean(targetZone?.backdropUrl);
    const isScrollableLocation = Boolean(
      currentLocation.scrollableWorld ?? RPG_LOCATION_MAP[currentLocation.id]?.scrollableWorld
    );

    // CASE 1: Entering a dedicated interior segment from full panorama (or from a non-interior zone)
    // Deep zoom right into the building -> brief doorway veil -> swap to segment scene zoomed-in -> zoom out onto room with NPCs!
    if (!prevHasInterior && targetHasInterior && targetZone) {
      if (isScrollableLocation) {
        setSceneCamera((prev) => ({
          ...prev,
          veilOpacity: 1,
          isTransitioning: true,
        }));

        scheduleSceneStep(() => {
          setDisplayedZoneId(targetZone.id);
          setSceneCamera({
            backdropUrl: targetZone.backdropUrl!,
            mode: 'zone_interior',
            transformOrigin: '50% 56%',
            transform: 'translate3d(0%, 0%, 0) scale(1.24)',
            transition: 'none',
            veilOpacity: 1,
            isTransitioning: true,
          });

          scheduleSceneStep(() => {
            setSceneCamera({
              backdropUrl: targetZone.backdropUrl!,
              mode: 'zone_interior',
              transformOrigin: '50% 56%',
              transform: 'translate3d(0%, 0%, 0) scale(1)',
              transition: 'transform 520ms cubic-bezier(0.16, 1, 0.3, 1)',
              veilOpacity: 0,
              isTransitioning: false,
            });
          }, 36);
        }, 180);
        return;
      }

      setSceneCamera({
        backdropUrl: currentLocation.backdropUrl,
        mode: 'panorama',
        transformOrigin: '0% 0%',
        transform: computePanoramaTransform(targetZone, 1.55),
        transition: 'transform 460ms cubic-bezier(0.32, 0.08, 0.24, 1)',
        veilOpacity: 0,
        isTransitioning: true,
      });

      scheduleSceneStep(() => {
        setSceneCamera((prev) => ({
          ...prev,
          veilOpacity: 1,
        }));
      }, 290);

      scheduleSceneStep(() => {
        setDisplayedZoneId(targetZone.id);
        setSceneCamera({
          backdropUrl: targetZone.backdropUrl!,
          mode: 'zone_interior',
          transformOrigin: '50% 56%',
          transform: 'translate3d(0%, 0%, 0) scale(1.42)',
          transition: 'none',
          veilOpacity: 1,
          isTransitioning: true,
        });

        scheduleSceneStep(() => {
          setSceneCamera({
            backdropUrl: targetZone.backdropUrl!,
            mode: 'zone_interior',
            transformOrigin: '50% 56%',
            transform: 'translate3d(0%, 0%, 0) scale(1)',
            transition: 'transform 600ms cubic-bezier(0.16, 1, 0.3, 1)',
            veilOpacity: 0,
            isTransitioning: false,
          });
        }, 40);
      }, 480);
      return;
    }

    // CASE 2: Exiting an interior segment back to the full panorama
    // Brief pull + doorway veil -> swap back to panorama pre-zoomed on exited building -> zoom out to full panorama!
    if (prevHasInterior && !targetZone && prevZone) {
      if (isScrollableLocation) {
        setSceneCamera((prev) => ({
          ...prev,
          transform: 'translate3d(0%, 0%, 0) scale(1.08)',
          transition: 'transform 180ms ease-in',
          veilOpacity: 1,
          isTransitioning: true,
        }));

        scheduleSceneStep(() => {
          setDisplayedZoneId(null);
          setSceneCamera({
            backdropUrl: currentLocation.backdropUrl,
            mode: 'panorama',
            transformOrigin: '0% 0%',
            transform: 'translate3d(0%, 0%, 0) scale(1)',
            transition: 'none',
            veilOpacity: 1,
            isTransitioning: true,
          });

          scheduleSceneStep(() => {
            setSceneCamera((prev) => ({
              ...prev,
              veilOpacity: 0,
              isTransitioning: false,
            }));
          }, 40);
        }, 190);
        return;
      }

      setSceneCamera((prev) => ({
        ...prev,
        transform: 'translate3d(0%, 0%, 0) scale(1.14)',
        transition: 'transform 220ms ease-in',
        veilOpacity: 1,
        isTransitioning: true,
      }));

      scheduleSceneStep(() => {
        setDisplayedZoneId(null);
        setSceneCamera({
          backdropUrl: currentLocation.backdropUrl,
          mode: 'panorama',
          transformOrigin: '0% 0%',
          transform: computePanoramaTransform(prevZone, 1.4),
          transition: 'none',
          veilOpacity: 1,
          isTransitioning: true,
        });

        scheduleSceneStep(() => {
          setSceneCamera({
            backdropUrl: currentLocation.backdropUrl,
            mode: 'panorama',
            transformOrigin: '0% 0%',
            transform: 'translate3d(0%, 0%, 0) scale(1)',
            transition: 'transform 580ms cubic-bezier(0.16, 1, 0.3, 1)',
            veilOpacity: 0,
            isTransitioning: false,
          });
        }, 40);
      }, 235);
      return;
    }

    // CASE 3: Switching directly from one dedicated interior segment to another dedicated interior segment
    if (prevHasInterior && targetHasInterior && targetZone) {
      setSceneCamera((prev) => ({
        ...prev,
        transform: 'translate3d(0%, 0%, 0) scale(1.16)',
        transition: 'transform 210ms ease-in',
        veilOpacity: 1,
        isTransitioning: true,
      }));

      scheduleSceneStep(() => {
        setDisplayedZoneId(targetZone.id);
        setSceneCamera({
          backdropUrl: targetZone.backdropUrl!,
          mode: 'zone_interior',
          transformOrigin: '50% 56%',
          transform: 'translate3d(0%, 0%, 0) scale(1.38)',
          transition: 'none',
          veilOpacity: 1,
          isTransitioning: true,
        });

        scheduleSceneStep(() => {
          setSceneCamera({
            backdropUrl: targetZone.backdropUrl!,
            mode: 'zone_interior',
            transformOrigin: '50% 56%',
            transform: 'translate3d(0%, 0%, 0) scale(1)',
            transition: 'transform 580ms cubic-bezier(0.16, 1, 0.3, 1)',
            veilOpacity: 0,
            isTransitioning: false,
          });
        }, 40);
      }, 225);
      return;
    }

    // CASE 4: Switching from an interior segment into a panorama-zoom zone without dedicated backdropUrl
    if (prevHasInterior && targetZone && !targetHasInterior) {
      setSceneCamera((prev) => ({
        ...prev,
        transform: 'translate3d(0%, 0%, 0) scale(1.12)',
        transition: 'transform 210ms ease-in',
        veilOpacity: 1,
        isTransitioning: true,
      }));

      scheduleSceneStep(() => {
        setDisplayedZoneId(targetZone.id);
        setSceneCamera({
          backdropUrl: currentLocation.backdropUrl,
          mode: 'panorama',
          transformOrigin: '0% 0%',
          transform: computePanoramaTransform(targetZone, 1.25),
          transition: 'none',
          veilOpacity: 1,
          isTransitioning: true,
        });

        scheduleSceneStep(() => {
          setSceneCamera({
            backdropUrl: currentLocation.backdropUrl,
            mode: 'panorama',
            transformOrigin: '0% 0%',
            transform: computePanoramaTransform(targetZone, 1),
            transition: 'transform 520ms cubic-bezier(0.16, 1, 0.3, 1)',
            veilOpacity: 0,
            isTransitioning: false,
          });
        }, 40);
      }, 225);
      return;
    }

    // CASE 5: Standard smooth panoramic zoom (zones without dedicated interior art, e.g. hunting areas)
    setDisplayedZoneId(targetZone?.id ?? null);
    setSceneCamera({
      backdropUrl: currentLocation.backdropUrl,
      mode: 'panorama',
      transformOrigin: '0% 0%',
      transform: targetZone
        ? computePanoramaTransform(targetZone, 1)
        : 'translate3d(0%, 0%, 0) scale(1)',
      transition: 'transform 700ms cubic-bezier(0.22, 1, 0.36, 1)',
      veilOpacity: 0,
      isTransitioning: false,
    });
  }, [activeZone, clearSceneTimers, computePanoramaTransform, currentLocation.backdropUrl, currentLocation.id, currentLocation.scrollableWorld]);

  const cameraTransformStyle = useMemo<React.CSSProperties>(
    () => ({
      transformOrigin: sceneCamera.transformOrigin,
      transform: sceneCamera.transform,
      transition: sceneCamera.transition,
    }),
    [sceneCamera.transform, sceneCamera.transformOrigin, sceneCamera.transition]
  );

  const locationNpcs = useMemo(
    () =>
      world.npcs.filter(
        (n) => n.locationId === currentLocation.id && !(snezhokMissing && n.id === CASTLE_MAID_NPC_ID)
      ),
    [currentLocation.id, snezhokMissing, world.npcs]
  );

  const companions = useMemo(() => state?.companions ?? [], [state?.companions]);
  const companionNpcIdSet = useMemo(
    () => new Set(companions.map((c) => c.npc_id)),
    [companions]
  );

  const barAmanNpc = useMemo(() => {
    if (
      currentLocation.id !== 'oakshield_citadel' ||
      displayedZone?.id !== 'tavern' ||
      companionNpcIdSet.has('aman')
    ) {
      return null;
    }
    const tavernIds = displayedZone.npcIds ?? [];
    if (!tavernIds.includes('aman')) return null;
    return world.npcMap['aman'] ?? null;
  }, [currentLocation.id, displayedZone, world.npcMap, companionNpcIdSet]);

  const isInPlayerCastle = currentLocation.id === 'player_castle';
  const castleRoomKey = normalizeCastleRoomKey(displayedZone?.id ?? activeZoneId ?? null);

  const stageNpcs = useMemo(() => {
    let list: (typeof locationNpcs)[number][];
    if (hasPanoramicZones) {
      if (!displayedZone) {
        const zonedIds = new Set<string>();
        for (const z of locationZones) {
          for (const zid of z.npcIds) zonedIds.add(zid);
        }
        list = locationNpcs.filter(
          (n) => !zonedIds.has(n.id) && !n.zoneId && !companionNpcIdSet.has(n.id)
        );
      } else {
        list = displayedZone.npcIds
          .filter(
            (id) =>
              !companionNpcIdSet.has(id) &&
              !(
                currentLocation.id === 'oakshield_citadel' &&
                displayedZone.id === 'tavern' &&
                id === 'aman'
              )
          )
          .map((id) => world.npcMap[id])
          .filter((n): n is NonNullable<typeof n> => Boolean(n));
      }
    } else {
      list = locationNpcs.filter((n) => !companionNpcIdSet.has(n.id));
    }

    // Snezhok & Ugolyok serve exclusively inside the player's castle and walk through every room
    if (!snezhokMissing && isInPlayerCastle && !companionNpcIdSet.has(CASTLE_MAID_NPC_ID)) {
      const snezhok = world.npcMap[CASTLE_MAID_NPC_ID];
      if (snezhok && !list.some((n) => n.id === CASTLE_MAID_NPC_ID)) {
        list = [...list, snezhok];
      }
    }
    if (isInPlayerCastle && !companionNpcIdSet.has(CASTLE_UGOLYOK_NPC_ID)) {
      const ugolyok = world.npcMap[CASTLE_UGOLYOK_NPC_ID];
      if (ugolyok && !list.some((n) => n.id === CASTLE_UGOLYOK_NPC_ID)) {
        list = [...list, ugolyok];
      }
    }
    if (snezhokMissing) {
      list = list.filter((n) => n.id !== CASTLE_MAID_NPC_ID);
    }

    return list;
  }, [
    hasPanoramicZones,
    displayedZone,
    locationZones,
    locationNpcs,
    world.npcMap,
    currentLocation.id,
    companionNpcIdSet,
    isInPlayerCastle,
    snezhokMissing,
  ]);

  // Close Castle Games & Castle Management modal if player leaves castle or enters skirmish
  useEffect(() => {
    if (!isInPlayerCastle || state?.hero.is_sleeping || Boolean(skirmishConfig)) {
      setCastleGameView(null);
    }
    if (!isInPlayerCastle || Boolean(skirmishConfig)) {
      setCastleModalTab(null);
    }
  }, [isInPlayerCastle, state?.hero.is_sleeping, skirmishConfig]);

  const castleState = useMemo(
    () =>
      state?.castle ?? {
        materials: { ...EMPTY_CASTLE_MATERIALS },
        unlocked_room_ids: [...CASTLE_INITIAL_UNLOCKED_ROOM_IDS],
        built_room_ids: [],
        rooms: [],
        active_build: null,
      },
    [state?.castle]
  );

  const unlockedCastleRoomIdSet = useMemo(
    () => new Set<string>(castleState.unlocked_room_ids),
    [castleState.unlocked_room_ids]
  );

  const allowedCastleRoomKeys = useMemo<CastleRoomKey[]>(() => {
    const keys: CastleRoomKey[] = ['overview'];
    for (const id of castleState.unlocked_room_ids) {
      const normalized = normalizeCastleRoomKey(id);
      if (normalized !== 'overview' && !keys.includes(normalized)) {
        keys.push(normalized);
      }
    }
    return keys;
  }, [castleState.unlocked_room_ids]);

  const allowedCastleRoomKeysKey = useMemo(
    () => allowedCastleRoomKeys.join(','),
    [allowedCastleRoomKeys]
  );

  const castleActiveBuild = castleState.active_build;
  const formatCastleBuildCountdown = useCallback(
    (ms: number) => (ms <= 0 ? 'готово' : formatCastleCountdown(ms)),
    []
  );
  const castleActiveBuildSummaryNode = castleActiveBuild ? (
    <LiveCountdownText
      targetMs={castleActiveBuild.completes_at_ms}
      offsetMs={serverTimeOffsetMs}
      formatter={formatCastleBuildCountdown}
    />
  ) : null;

  // Auto-sync castle construction on the exact moment the server timer finishes
  const castleAutoSyncedEndRef = useRef<number | null>(null);
  useEffect(() => {
    if (!castleActiveBuild) {
      castleAutoSyncedEndRef.current = null;
      return;
    }
    const targetEnd = castleActiveBuild.completes_at_ms;
    const delayMs = Math.max(0, targetEnd - (Date.now() + serverTimeOffsetMs)) + 350;
    const timer = window.setTimeout(() => {
      if (castleAutoSyncedEndRef.current === targetEnd) return;
      castleAutoSyncedEndRef.current = targetEnd;
      syncCastleConstructionMutation.mutate();
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [castleActiveBuild, serverTimeOffsetMs, syncCastleConstructionMutation]);

  // If hero somehow ended up in an unbuilt castle room, return to Grand Hall
  useEffect(() => {
    if (
      isInPlayerCastle &&
      activeZoneId &&
      !isCastleRoomUnlocked(activeZoneId, castleState.unlocked_room_ids)
    ) {
      setActiveZoneId(null);
      setDisplayedZoneId(null);
    }
  }, [isInPlayerCastle, activeZoneId, castleState.unlocked_room_ids]);

  // Snezhok comments on whichever room of the castle the hero enters (fireplace portal joke prioritized in living room)
  const snezhokPlayedSessionKey = 'idle_rpg_snezhok_played_room_lines_v1';
  const snezhokPlayedAudioSessionKey = 'idle_rpg_snezhok_played_room_audios_v1';
  const readSessionSet = (storageKey: string): Set<string> => {
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      if (!raw) return new Set<string>();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? new Set(parsed.filter((v): v is string => typeof v === 'string'))
        : new Set<string>();
    } catch {
      return new Set<string>();
    }
  };
  const playedSnezhokRoomLinesRef = useRef<Set<string> | null>(null);
  if (playedSnezhokRoomLinesRef.current === null) {
    playedSnezhokRoomLinesRef.current = readSessionSet(snezhokPlayedSessionKey);
  }
  const playedSnezhokRoomAudiosRef = useRef<Set<string> | null>(null);
  if (playedSnezhokRoomAudiosRef.current === null) {
    playedSnezhokRoomAudiosRef.current = readSessionSet(snezhokPlayedAudioSessionKey);
  }
  const markSnezhokRoomLinePlayed = useCallback(
    (roomKey: CastleRoomKey, text: string | null | undefined, audioUrl?: string | null) => {
      if (text && playedSnezhokRoomLinesRef.current) {
        const key = getSnezhokRoomCommentKey(roomKey, text);
        if (!playedSnezhokRoomLinesRef.current.has(key)) {
          playedSnezhokRoomLinesRef.current.add(key);
          try {
            window.sessionStorage.setItem(
              snezhokPlayedSessionKey,
              JSON.stringify(Array.from(playedSnezhokRoomLinesRef.current))
            );
          } catch {
            // Ignore storage errors
          }
        }
      }
      if (audioUrl && playedSnezhokRoomAudiosRef.current) {
        if (!playedSnezhokRoomAudiosRef.current.has(audioUrl)) {
          playedSnezhokRoomAudiosRef.current.add(audioUrl);
          try {
            window.sessionStorage.setItem(
              snezhokPlayedAudioSessionKey,
              JSON.stringify(Array.from(playedSnezhokRoomAudiosRef.current))
            );
          } catch {
            // Ignore storage errors
          }
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!isInPlayerCastle) {
      if (ambientSnezhokRotateTimerRef.current !== null) {
        window.clearTimeout(ambientSnezhokRotateTimerRef.current);
        ambientSnezhokRotateTimerRef.current = null;
      }
      if (ambientSnezhokAudioUrlRef.current) {
        ambientSnezhokAudioUrlRef.current = null;
        stopDialogueAudio();
      }
      return;
    }
    setSnezhokRoomComment((prev) =>
      pickSnezhokRoomComment(
        castleRoomKey,
        prev,
        castleRoomKey === 'castle_living_room',
        playedSnezhokRoomLinesRef.current ?? undefined
      )
    );
    setUgolyokRoomComment((prev) =>
      pickUgolyokRoomComment(
        castleRoomKey,
        prev,
        castleRoomKey === 'castle_living_room'
      )
    );
  }, [isInPlayerCastle, castleRoomKey]);

  const snezhokRoomCommentAudioUrl = useMemo(
    () =>
      isInPlayerCastle && !isSnezhokCastleVoiceBlocked
        ? getSnezhokRoomCommentAudioUrl(castleRoomKey, snezhokRoomComment)
        : null,
    [isInPlayerCastle, isSnezhokCastleVoiceBlocked, castleRoomKey, snezhokRoomComment]
  );

  const ugolyokRoomCommentAudioUrl = useMemo(
    () =>
      isInPlayerCastle ? getUgolyokRoomCommentAudioUrl(castleRoomKey, ugolyokRoomComment) : null,
    [isInPlayerCastle, castleRoomKey, ugolyokRoomComment]
  );

  // Fallback trigger if hero enters player_castle via a non-travelMutation path (skipped on initial mount/refresh)
  useEffect(() => {
    const prev = prevLocIdForCastleFxRef.current;
    prevLocIdForCastleFxRef.current = currentLocation.id;
    if (
      prev !== null &&
      prev !== 'player_castle' &&
      currentLocation.id === 'player_castle' &&
      !castleTransitionActiveRef.current
    ) {
      triggerCastleTransition();
    }
  }, [currentLocation.id, triggerCastleTransition]);

  // Trigger the ceremonial Castle Welcome Plaque once on the player's first arrival in player_castle
  useEffect(() => {
    if (!isInPlayerCastle) {
      setCastleWelcomeOpen(false);
      return;
    }
    if (
      castleTransitionActive ||
      Boolean(skirmishConfig) ||
      Boolean(stageQuestId) ||
      Boolean(stageDialogueNpcId) ||
      Boolean(stageCompletion)
    ) {
      return;
    }
    try {
      if (window.localStorage.getItem(castleWelcomeStorageKey) === '1') {
        return;
      }
    } catch {
      // If storage is unavailable, still show once per session via state
    }
    setCastleWelcomeOpen(true);
  }, [
    isInPlayerCastle,
    castleTransitionActive,
    skirmishConfig,
    stageQuestId,
    stageDialogueNpcId,
    stageCompletion,
    castleWelcomeStorageKey,
  ]);

  const isCastleAmbientVoiceAllowed =
    isInPlayerCastle &&
    castleDockMaid === 'snezhok' &&
    !isSnezhokCastleVoiceBlocked &&
    !castleTransitionActive &&
    !castleWelcomeOpen &&
    !isCastleGameOpen &&
    !skirmishConfig &&
    !stageDialogueNpcId &&
    !stageQuestId &&
    !stageCompletion &&
    !activeAmbientNpc &&
    !selectedTavernPatron &&
    !state?.hero.is_sleeping;

  // Auto-play Snezhok's room voiceover while exploring the castle and chain the next quip cleanly after it finishes
  useEffect(() => {
    if (ambientSnezhokRotateTimerRef.current !== null) {
      window.clearTimeout(ambientSnezhokRotateTimerRef.current);
      ambientSnezhokRotateTimerRef.current = null;
    }
    if (!isCastleAmbientVoiceAllowed || !snezhokRoomComment) {
      if (ambientSnezhokAudioUrlRef.current) {
        ambientSnezhokAudioUrlRef.current = null;
        stopDialogueAudio();
      }
      return;
    }

    const scheduleNextComment = (delayMs: number) => {
      if (ambientSnezhokRotateTimerRef.current !== null) {
        window.clearTimeout(ambientSnezhokRotateTimerRef.current);
      }
      const playedSet = playedSnezhokRoomLinesRef.current ?? undefined;
      if (playedSet && !hasUnplayedSnezhokRoomComment(castleRoomKey, playedSet)) {
        return;
      }
      ambientSnezhokRotateTimerRef.current = window.setTimeout(() => {
        ambientSnezhokRotateTimerRef.current = null;
        setSnezhokRoomComment((prev) =>
          pickSnezhokRoomComment(
            castleRoomKey,
            prev,
            false,
            playedSnezhokRoomLinesRef.current ?? undefined
          )
        );
      }, delayMs);
    };

    const currentLineKey = getSnezhokRoomCommentKey(castleRoomKey, snezhokRoomComment);
    const alreadyPlayedLine =
      Boolean(playedSnezhokRoomLinesRef.current?.has(currentLineKey)) ||
      Boolean(
        snezhokRoomCommentAudioUrl &&
          playedSnezhokRoomAudiosRef.current?.has(snezhokRoomCommentAudioUrl)
      );

    if (!sfxMuted && snezhokRoomCommentAudioUrl && !alreadyPlayedLine) {
      ambientSnezhokAudioUrlRef.current = snezhokRoomCommentAudioUrl;
      const started = playCustomAudioTrack(snezhokRoomCommentAudioUrl, {
        onEnded: () => {
          if (ambientSnezhokAudioUrlRef.current === snezhokRoomCommentAudioUrl) {
            ambientSnezhokAudioUrlRef.current = null;
          }
          scheduleNextComment(7000);
        },
      });
      if (started) {
        markSnezhokRoomLinePlayed(castleRoomKey, snezhokRoomComment, snezhokRoomCommentAudioUrl);
      } else {
        ambientSnezhokAudioUrlRef.current = null;
        scheduleNextComment(16000);
      }
    } else {
      if (ambientSnezhokAudioUrlRef.current) {
        ambientSnezhokAudioUrlRef.current = null;
        stopDialogueAudio();
      }
      if (!snezhokRoomCommentAudioUrl && !alreadyPlayedLine) {
        markSnezhokRoomLinePlayed(castleRoomKey, snezhokRoomComment, null);
      }
      scheduleNextComment(16000);
    }

    return () => {
      if (ambientSnezhokRotateTimerRef.current !== null) {
        window.clearTimeout(ambientSnezhokRotateTimerRef.current);
        ambientSnezhokRotateTimerRef.current = null;
      }
      if (ambientSnezhokAudioUrlRef.current) {
        ambientSnezhokAudioUrlRef.current = null;
        stopDialogueAudio();
      }
    };
  }, [
    isCastleAmbientVoiceAllowed,
    castleRoomKey,
    snezhokRoomComment,
    snezhokRoomCommentAudioUrl,
    sfxMuted,
    markSnezhokRoomLinePlayed,
  ]);

  const castleCompanionIdsKey = useMemo(
    () => companions.map((c) => c.npc_id).join(','),
    [companions]
  );

  // Give party companions their own independent random routes across unlocked castle rooms (they do NOT follow the player)
  useEffect(() => {
    if (!isInPlayerCastle || companions.length === 0) {
      setCastleCompanionRooms({});
      return;
    }
    const ids = castleCompanionIdsKey ? castleCompanionIdsKey.split(',').filter(Boolean) : [];
    setCastleCompanionRooms((prev) =>
      pickInitialCastleCompanionRooms(ids, prev, allowedCastleRoomKeys)
    );

    let cursor = 0;
    const timer = window.setInterval(() => {
      if (ids.length === 0) return;
      const targetId = ids[cursor % ids.length];
      cursor += 1;
      setCastleCompanionRooms((prev) => {
        const curRoom = prev[targetId] ?? 'overview';
        const nextRoom = pickNextCastleCompanionRoom(curRoom, allowedCastleRoomKeys);
        if (nextRoom === curRoom) return prev;
        return {
          ...prev,
          [targetId]: nextRoom,
        };
      });
    }, 13000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInPlayerCastle, castleCompanionIdsKey, companions.length, allowedCastleRoomKeysKey]);

  const castleCompanionRoomsKey = useMemo(
    () =>
      Object.entries(castleCompanionRooms)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([id, room]) => `${id}:${room}`)
        .join(','),
    [castleCompanionRooms]
  );

  // Assign and gently rotate funny overhead statuses matching the room each companion is actually in
  useEffect(() => {
    if (!isInPlayerCastle || companions.length === 0) {
      setCastleCompanionStatuses({});
      return;
    }
    const ids = castleCompanionIdsKey ? castleCompanionIdsKey.split(',').filter(Boolean) : [];
    setCastleCompanionStatuses((prev) => {
      const next: Record<string, string> = {};
      for (const npcId of ids) {
        const compRoom = castleCompanionRooms[npcId] ?? 'overview';
        next[npcId] = pickCastleCompanionStatus(npcId, compRoom, prev[npcId]);
      }
      return next;
    });

    let cursor = 0;
    const timer = window.setInterval(() => {
      if (ids.length === 0) return;
      const targetId = ids[cursor % ids.length];
      cursor += 1;
      const compRoom = castleCompanionRooms[targetId] ?? 'overview';
      setCastleCompanionStatuses((prev) => ({
        ...prev,
        [targetId]: pickCastleCompanionStatus(targetId, compRoom, prev[targetId]),
      }));
    }, 5500);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInPlayerCastle, castleCompanionIdsKey, castleCompanionRoomsKey, companions.length]);

  const visibleStageCompanions = useMemo(() => {
    if (!isInPlayerCastle) return companions;
    return companions.filter(
      (c) => (castleCompanionRooms[c.npc_id] ?? 'overview') === castleRoomKey
    );
  }, [isInPlayerCastle, companions, castleCompanionRooms, castleRoomKey]);

  const handleCycleSnezhokComment = useCallback(() => {
    if (isSnezhokCastleVoiceBlocked) return;
    if (ambientSnezhokRotateTimerRef.current !== null) {
      window.clearTimeout(ambientSnezhokRotateTimerRef.current);
      ambientSnezhokRotateTimerRef.current = null;
    }
    ambientSnezhokAudioUrlRef.current = null;
    const nextComment = pickSnezhokRoomComment(
      castleRoomKey,
      snezhokRoomComment,
      false,
      playedSnezhokRoomLinesRef.current ?? undefined
    );
    setSnezhokDialogueMode('comment');
    setSnezhokRoomComment(nextComment);
    if (!isCastleAmbientVoiceAllowed) {
      const nextAudio = getSnezhokRoomCommentAudioUrl(castleRoomKey, nextComment);
      const nextKey = getSnezhokRoomCommentKey(castleRoomKey, nextComment);
      const alreadyPlayed =
        Boolean(playedSnezhokRoomLinesRef.current?.has(nextKey)) ||
        Boolean(nextAudio && playedSnezhokRoomAudiosRef.current?.has(nextAudio));
      if (nextAudio && !alreadyPlayed) {
        const started = playCustomAudioTrack(nextAudio);
        if (started) {
          markSnezhokRoomLinePlayed(castleRoomKey, nextComment, nextAudio);
        }
      }
    }
  }, [
    isSnezhokCastleVoiceBlocked,
    castleRoomKey,
    snezhokRoomComment,
    isCastleAmbientVoiceAllowed,
    markSnezhokRoomLinePlayed,
  ]);

  const handleCycleUgolyokComment = useCallback(() => {
    if (ambientSnezhokRotateTimerRef.current !== null) {
      window.clearTimeout(ambientSnezhokRotateTimerRef.current);
      ambientSnezhokRotateTimerRef.current = null;
    }
    ambientSnezhokAudioUrlRef.current = null;
    stopDialogueAudio();
    const nextComment = pickUgolyokRoomComment(castleRoomKey, ugolyokRoomComment, false);
    setUgolyokDialogueMode('comment');
    setUgolyokRoomComment(nextComment);
    const nextAudio = getUgolyokRoomCommentAudioUrl(castleRoomKey, nextComment);
    if (nextAudio) {
      playCustomAudioTrack(nextAudio);
    }
  }, [castleRoomKey, ugolyokRoomComment]);

  const handleStartSnezhokDialogue = useCallback(
    (npc: (typeof world.npcs)[number]) => {
      if (isSnezhokCastleVoiceBlocked) return;
      if (ambientSnezhokRotateTimerRef.current !== null) {
        window.clearTimeout(ambientSnezhokRotateTimerRef.current);
        ambientSnezhokRotateTimerRef.current = null;
      }
      ambientSnezhokAudioUrlRef.current = null;
      stopDialogueAudio();
      setCastleDockMaid('snezhok');
      setSnezhokDialogueMode('greeting');
      setSelectedNpcId(npc.id);
      setActiveAmbientNpc(null);
      setSelectedTavernPatron(null);
      setStageCompletion(null);
      beginNpcTransitPause(npc.id);
      talkMutation.mutate(
        { npcId: npc.id, isAmbient: false },
        {
          onSuccess: () => {
            setStageDialogueNpcId(npc.id);
            setStageQuestId(null);
            const dialogueAudio = npc.greetingAudioUrl?.trim();
            if (dialogueAudio) {
              playCustomAudioTrack(dialogueAudio);
            }
          },
          onError: () => {
            commitActiveTransitPause();
          },
        }
      );
    },
    [beginNpcTransitPause, commitActiveTransitPause, isSnezhokCastleVoiceBlocked, talkMutation]
  );

  const handleStartUgolyokDialogue = useCallback(
    (npc: (typeof world.npcs)[number]) => {
      if (ambientSnezhokRotateTimerRef.current !== null) {
        window.clearTimeout(ambientSnezhokRotateTimerRef.current);
        ambientSnezhokRotateTimerRef.current = null;
      }
      ambientSnezhokAudioUrlRef.current = null;
      stopDialogueAudio();
      setCastleDockMaid('ugolyok');
      setUgolyokDialogueMode('greeting');
      setSelectedNpcId(npc.id);
      setActiveAmbientNpc(null);
      setSelectedTavernPatron(null);
      setStageCompletion(null);
      beginNpcTransitPause(npc.id);
      talkMutation.mutate(
        { npcId: npc.id, isAmbient: false },
        {
          onSuccess: () => {
            setStageDialogueNpcId(npc.id);
            setStageQuestId(null);
            const dialogueAudio = npc.greetingAudioUrl?.trim();
            if (dialogueAudio) {
              playCustomAudioTrack(dialogueAudio);
            }
          },
          onError: () => {
            commitActiveTransitPause();
          },
        }
      );
    },
    [beginNpcTransitPause, commitActiveTransitPause, talkMutation]
  );

  const handleOpenCastleGamesHub = useCallback(
    (preferredHost?: CastleGameHost) => {
      if (!isInPlayerCastle || state?.hero.is_sleeping) return;
      if (preferredHost) {
        handleChangeCastleGameHost(preferredHost);
      }
      ambientSnezhokAudioUrlRef.current = null;
      stopDialogueAudio();
      setStageCompletion(null);
      setStageQuestId(null);
      setStageDialogueNpcId(null);
      setActiveAmbientNpc(null);
      setSelectedTavernPatron(null);
      setCastleModalTab(null);
      setCastleGameView('hub');
    },
    [handleChangeCastleGameHost, isInPlayerCastle, state?.hero.is_sleeping]
  );

  const handleOpenCastleManagement = useCallback(
    (tab: CastleManagementTab) => {
      if (!isInPlayerCastle) return;
      ambientSnezhokAudioUrlRef.current = null;
      stopDialogueAudio();
      setStageCompletion(null);
      setStageQuestId(null);
      setStageDialogueNpcId(null);
      setActiveAmbientNpc(null);
      setSelectedTavernPatron(null);
      setCastleGameView(null);
      setCastleModalTab(tab);
    },
    [isInPlayerCastle]
  );

  const handleOpenCastleConstruction = useCallback(() => {
    handleOpenCastleManagement('construction');
  }, [handleOpenCastleManagement]);

  const handleOpenCastleInventory = useCallback(() => {
    handleOpenCastleManagement('inventory');
  }, [handleOpenCastleManagement]);

  const handleBlockedCastleRoomClick = useCallback(
    (zoneId: string, zoneName: string) => {
      const activeBuild = castleState.active_build;
      if (activeBuild && activeBuild.room_id === zoneId) {
        const remMs = Math.max(0, activeBuild.completes_at_ms - (Date.now() + serverTimeOffsetMs));
        notify(
          `Комната «${zoneName}» сейчас строится — осталось ${formatCastleCountdown(remMs)}.`,
          'info'
        );
      } else {
        notify(
          `Комната «${zoneName}» ещё не построена. Откройте строительство в меню Снежка.`,
          'info'
        );
      }
      handleOpenCastleManagement('construction');
    },
    [castleState.active_build, serverTimeOffsetMs, notify, handleOpenCastleManagement]
  );

  const handleSyncBlackjackIdleState = useCallback(
    (nextState: IdleRpgStateDTO) => {
      queryClient.setQueryData(['idle-rpg-state'], nextState);
    },
    [queryClient]
  );

  const stageAmbientNpcs = useMemo(
    () => (displayedZone?.ambientNpcs ? [...displayedZone.ambientNpcs] : []),
    [displayedZone]
  );

  const savedSceneWalkableBounds = useMemo(
    () => resolveSceneWalkableBounds(currentLocation, displayedZone),
    [currentLocation, displayedZone]
  );

  const defaultSceneWalkableBounds = useMemo(
    () =>
      displayedZone
        ? DEFAULT_INTERIOR_WALKABLE_BOUNDS
        : DEFAULT_PANORAMA_WALKABLE_BOUNDS,
    [displayedZone]
  );

  const activeWalkableBounds = boundsEditActive && draftBounds ? draftBounds : savedSceneWalkableBounds;

  // Reset live bounds editor whenever the player moves to another location or zone
  useEffect(() => {
    setBoundsEditActive(false);
    setDraftBounds(null);
  }, [currentLocation.id, displayedZone?.id]);

  const stageSceneKey = `${currentLocation.id}:${displayedZone?.id ?? 'overview'}`;
  const companionIdsForStage = useMemo(
    () => visibleStageCompanions.map((c) => c.npc_id),
    [visibleStageCompanions]
  );
  const stageNpcIdsForMovement = useMemo(
    () => [
      ...stageNpcs.map((n) => n.id),
      ...stageAmbientNpcs.map((a) => `ambient:${a.id}`),
    ],
    [stageNpcs, stageAmbientNpcs]
  );

  const handleClearPendingStageAction = useCallback(() => {
    setPendingStageAction(null);
  }, []);

  const scrollableInitialSpawn = useMemo(() => {
    if (!scrollableWorld) return undefined;
    const saved = lastScrollableEntryRef.current;
    if (saved && saved.locationId === currentLocation.id) {
      return { x: saved.x, y: saved.y };
    }
    return scrollableWorld.spawnX !== undefined && scrollableWorld.spawnY !== undefined
      ? { x: scrollableWorld.spawnX, y: scrollableWorld.spawnY }
      : undefined;
  }, [scrollableWorld, currentLocation.id]);

  const upperDistrictNpcSpawns = useMemo<Record<string, { x: number; y: number }> | undefined>(
    () => {
      if (!scrollableWorld || currentLocation.id !== 'oakshield_upper_district') {
        return undefined;
      }
      const spawns: Record<string, { x: number; y: number }> = {
        herald_bramwell: { x: 50.5, y: 49.0 },
        courier_iris: { x: 24.5, y: 46.5 },
        gardener_fiona: { x: 75.5, y: 46.5 },
        lamplighter_tobias: { x: 50.5, y: 69.5 },
      };
      const visitorAnchors = [
        { x: 40.0, y: 48.0 },
        { x: 61.0, y: 48.0 },
        { x: 18.0, y: 47.0 },
        { x: 82.0, y: 47.0 },
        { x: 32.0, y: 47.5 },
        { x: 68.0, y: 47.5 },
        { x: 50.5, y: 58.0 },
        { x: 50.5, y: 40.5 },
      ];
      let anchorIdx = 0;
      for (const npc of world.npcs) {
        if (npc.locationId !== 'oakshield_upper_district') continue;
        if (npc.zoneId) continue;
        if (spawns[npc.id]) continue;
        const pt = visitorAnchors[anchorIdx % visitorAnchors.length];
        spawns[npc.id] = pt;
        anchorIdx += 1;
      }
      return spawns;
    },
    [scrollableWorld, currentLocation.id, world.npcs]
  );

  const stageNpcTransits = useMemo<Record<string, NpcTransitLegDTO>>(() => {
    const out: Record<string, NpcTransitLegDTO> = {};
    if (!stableNpcRuntime) return out;
    const nowServerMs = npcTickNowMs + serverTimeOffsetMs;
    const activeZoneId = displayedZone?.id ?? null;
    for (const npc of stageNpcs) {
      const rt = stableNpcRuntime[npc.id];
      if (!rt || rt.mode !== 'in_transit' || !rt.transit) continue;
      const key = `${npc.id}:${rt.transit.started_at_ms}`;
      const evalMs =
        activeTransitPause?.transitKey === key
          ? activeTransitPause.startedAtMs + serverTimeOffsetMs
          : nowServerMs;
      const active = getActiveTransitLeg(rt.transit, evalMs);
      if (
        active &&
        active.leg.location_id === currentLocation.id &&
        active.leg.zone_id === activeZoneId
      ) {
        out[npc.id] = active.leg;
      }
    }
    return out;
  }, [
    stableNpcRuntime,
    stageNpcs,
    currentLocation.id,
    displayedZone?.id,
    npcTickNowMs,
    serverTimeOffsetMs,
    activeTransitPause,
  ]);

  const stageMovement = useStageMovement({
    sceneKey: stageSceneKey,
    bounds: activeWalkableBounds,
    isHostile: inBattleArena,
    companionIds: companionIdsForStage,
    companionRoamMode: isInPlayerCastle ? 'autonomous' : 'follow',
    npcIds: stageNpcIdsForMovement,
    pausedNpcId:
      stageDialogueNpcId ??
      activeTransitPause?.npcId ??
      (activeAmbientNpc ? `ambient:${activeAmbientNpc.id}` : null),
    disableKeyboard:
      Boolean(skirmishConfig) ||
      isCastleGameOpen ||
      boundsEditActive ||
      inBattleArena ||
      arenaTransition !== 'idle' ||
      adminModalOpen ||
      openOverlays.length > 0 ||
      Boolean(inventoryModalMode) ||
      Boolean(stageDialogueNpcId) ||
      Boolean(stageQuestId) ||
      Boolean(activeAmbientNpc) ||
      Boolean(selectedTavernPatron) ||
      Boolean(stageCompletion),
    speedScaleX: scrollableWorld ? 1 / Math.max(1, scrollableWorld.widthScale) : 1,
    speedScaleY: scrollableWorld ? 1 / Math.max(1, scrollableWorld.heightScale) : 1,
    initialSpawn: scrollableInitialSpawn,
    npcSpawnOverrides: upperDistrictNpcSpawns,
    npcTransits: stageNpcTransits,
    serverTimeOffsetMs,
    obstacles: scrollableWorld?.obstacles,
    onManualMoveInput: handleClearPendingStageAction,
  });

  // Smooth clamped 2D camera offset following the hero horizontally & vertically on large scrollable districts
  const scrollableCameraView = useMemo(() => {
    if (!scrollableWorld) return null;
    const w = Math.max(1, scrollableWorld.widthScale);
    const h = Math.max(1, scrollableWorld.heightScale);
    const hx = stageMovement.heroPos.x;
    const hy = stageMovement.heroPos.y;
    const minTx = -(1 - 1 / w) * 100;
    const minTy = -(1 - 1 / h) * 100;
    const rawTx = (0.5 / w - hx / 100) * 100;
    const rawTy = (0.5 / h - hy / 100) * 100;
    const tx = Math.max(minTx, Math.min(0, rawTx));
    const ty = Math.max(minTy, Math.min(0, rawTy));
    const viewW = (1 / w) * 100;
    const viewH = (1 / h) * 100;
    const viewLeft = -tx;
    const viewTop = -ty;
    return {
      style: {
        width: `${w * 100}%`,
        height: `${h * 100}%`,
        left: 0,
        top: 0,
        transform: `translate3d(${tx.toFixed(3)}%, ${ty.toFixed(3)}%, 0)`,
        transition: 'transform 75ms linear',
      } as React.CSSProperties,
      viewportRect: {
        leftPct: viewLeft,
        topPct: viewTop,
        widthPct: viewW,
        heightPct: viewH,
      },
    };
  }, [scrollableWorld, stageMovement.heroPos.x, stageMovement.heroPos.y]);

  const handleSelectZone = useCallback(
    (zoneId: string | null) => {
      if (
        isInPlayerCastle &&
        zoneId &&
        !isCastleRoomUnlocked(zoneId, castleState.unlocked_room_ids)
      ) {
        const targetZone = locationZones.find((z) => z.id === zoneId);
        handleBlockedCastleRoomClick(zoneId, targetZone?.name ?? zoneId);
        return;
      }
      if (zoneId === null || zoneId !== activeZoneId) {
        stopDialogueAudio();
        clearNpcEntrance();
      }
      triggeredTransitionKeyRef.current = null;
      setPendingStageAction(null);
      setActiveZoneId(zoneId);
      setActiveAmbientNpc(null);
      setSelectedTavernPatron(null);
      setStageQuestId(null);
      setStageCompletion(null);
      setPanoramaLocked(zoneId === null && currentLocation.type === 'hostile');
      if (zoneId === activeZoneId && (displayedZoneId !== zoneId || sceneCamera.isTransitioning)) {
        clearSceneTimers();
        const targetZone = zoneId ? locationZones.find((z) => z.id === zoneId) ?? null : null;
        prevSceneZoneRef.current = targetZone;
        setDisplayedZoneId(zoneId);
        setSceneCamera({
          backdropUrl: targetZone?.backdropUrl || currentLocation.backdropUrl,
          mode: targetZone?.backdropUrl ? 'zone_interior' : 'panorama',
          transformOrigin: targetZone?.backdropUrl ? '50% 56%' : '0% 0%',
          transform:
            targetZone && !targetZone.backdropUrl
              ? computePanoramaTransform(targetZone, 1)
              : 'translate3d(0%, 0%, 0) scale(1)',
          transition: 'none',
          veilOpacity: 0,
          isTransitioning: false,
        });
      }
      if (zoneId) {
        const zone = locationZones.find((z) => z.id === zoneId);
        if (zone && zone.npcIds.length > 0) {
          setSelectedNpcId(zone.npcIds[0]);
          if (stageDialogueNpcId && !zone.npcIds.includes(stageDialogueNpcId)) {
            setStageDialogueNpcId(null);
          }
        } else {
          setStageDialogueNpcId(null);
        }
      } else {
        setStageDialogueNpcId(null);
      }
    },
    [
      isInPlayerCastle,
      castleState.unlocked_room_ids,
      handleBlockedCastleRoomClick,
      activeZoneId,
      displayedZoneId,
      sceneCamera.isTransitioning,
      clearSceneTimers,
      computePanoramaTransform,
      locationZones,
      currentLocation.backdropUrl,
      currentLocation.type,
      stageDialogueNpcId,
      clearNpcEntrance,
    ]
  );

  // Connected location exits positioned along the left and right edges of the walkable road
  const overviewLocationExits = useMemo(() => {
    if (displayedZone || activeZone) return [];
    const portalTargetIds = new Set(
      (currentLocation.overviewPortals ?? []).map((p) => p.targetLocationId)
    );
    const completedIds = state?.completed_quest_ids ?? [];
    const castleVisited = Boolean(state?.hero.castle_visited);
    const castleUnlocked = Boolean(state?.hero.castle_unlocked);
    const connectedLocs = currentLocation.connectedLocationIds
      .filter((id) => !portalTargetIds.has(id))
      .map((id) => world.getLocationById(id))
      .filter(
        (loc): loc is NonNullable<typeof loc> =>
          Boolean(loc) && isLocationUnlocked(loc, completedIds, castleVisited, castleUnlocked)
      );
    if (connectedLocs.length === 0) return [];

    const leftList: typeof connectedLocs = [];
    const rightList: typeof connectedLocs = [];
    for (const dest of connectedLocs) {
      if (dest.mapPosition.x < currentLocation.mapPosition.x) {
        leftList.push(dest);
      } else {
        rightList.push(dest);
      }
    }
    if (leftList.length === 0 && rightList.length >= 2) {
      rightList.sort((a, b) => a.minLevel - b.minLevel || a.mapPosition.x - b.mapPosition.x);
      const moved = rightList.shift();
      if (moved) leftList.push(moved);
    } else if (rightList.length === 0 && leftList.length >= 2) {
      leftList.sort((a, b) => a.mapPosition.x - b.mapPosition.x || a.minLevel - b.minLevel);
      const moved = leftList.pop();
      if (moved) rightList.push(moved);
    }

    leftList.sort((a, b) => a.mapPosition.y - b.mapPosition.y || a.minLevel - b.minLevel);
    rightList.sort((a, b) => a.mapPosition.y - b.mapPosition.y || a.minLevel - b.minLevel);

    const spanY = Math.max(1, activeWalkableBounds.maxY - activeWalkableBounds.minY);
    const heroLevel = state?.hero.level ?? 1;
    const isSleeping = Boolean(state?.hero.is_sleeping);
    const isExhausted = Boolean(state?.hero.is_exhausted);

    const buildSideExits = (list: typeof connectedLocs, side: 'left' | 'right') => {
      const count = list.length;
      return list.map((dest, idx) => {
        const bandMinY = activeWalkableBounds.minY + (idx / count) * spanY;
        const bandMaxY = activeWalkableBounds.minY + ((idx + 1) / count) * spanY;
        const customScrollLeftY =
          scrollableWorld?.leftExitY !== undefined && side === 'left' && count === 1
            ? scrollableWorld.leftExitY
            : null;
        const anchorY =
          customScrollLeftY !== null
            ? customScrollLeftY
            : count === 1
              ? activeWalkableBounds.minY + spanY * 0.52
              : idx === 0
                ? activeWalkableBounds.minY
                : idx === count - 1
                  ? activeWalkableBounds.maxY
                  : bandMinY + (bandMaxY - bandMinY) * 0.5;
        const walkTargetY =
          customScrollLeftY !== null
            ? customScrollLeftY
            : count === 1
              ? activeWalkableBounds.minY + spanY * 0.52
              : idx === 0
                ? activeWalkableBounds.minY + spanY * 0.22
                : idx === count - 1
                  ? activeWalkableBounds.maxY - spanY * 0.22
                  : bandMinY + (bandMaxY - bandMinY) * 0.5;
        const anchorX = side === 'left' ? activeWalkableBounds.minX : activeWalkableBounds.maxX;
        const walkTargetX =
          side === 'left'
            ? activeWalkableBounds.minX + 0.6
            : activeWalkableBounds.maxX - 0.6;

        let blockReason: string | null = null;
        if (isSleeping) {
          blockReason = 'Герой спит — разбудите его, чтобы отправиться в путь.';
        } else if (heroLevel < dest.minLevel) {
          blockReason = `Локация «${dest.name}» открывается с ${dest.minLevel} уровня.`;
        } else if (dest.type === 'hostile' && isExhausted) {
          blockReason =
            'Вы слишком устали для враждебной локации — отдохните в городе или используйте припас.';
        }

        return {
          key: `${currentLocation.id}:${dest.id}`,
          location: dest,
          side,
          idx,
          count,
          bandMinY,
          bandMaxY,
          anchorX,
          anchorY,
          walkTargetX,
          walkTargetY,
          blockReason,
        };
      });
    };

    return [...buildSideExits(leftList, 'left'), ...buildSideExits(rightList, 'right')];
  }, [
    displayedZone,
    activeZone,
    currentLocation,
    scrollableWorld,
    world,
    activeWalkableBounds,
    state?.hero.level,
    state?.hero.is_sleeping,
    state?.hero.is_exhausted,
    state?.completed_quest_ids,
    state?.hero.castle_visited,
    state?.hero.castle_unlocked,
  ]);

  const overviewPortalEntries = useMemo(() => {
    if (displayedZone || activeZone) return [];
    const portals = currentLocation.overviewPortals ?? [];
    if (portals.length === 0) return [];
    const heroLevel = state?.hero.level ?? 1;
    const isSleeping = Boolean(state?.hero.is_sleeping);
    const isExhausted = Boolean(state?.hero.is_exhausted);
    const spanY = Math.max(1, activeWalkableBounds.maxY - activeWalkableBounds.minY);

    const completedIds = state?.completed_quest_ids ?? [];
    const castleVisited = Boolean(state?.hero.castle_visited);
    const castleUnlocked = Boolean(state?.hero.castle_unlocked);
    return portals
      .map((portal) => {
        const dest = world.getLocationByIdStrict(portal.targetLocationId);
        if (!dest || !isLocationUnlocked(dest, completedIds, castleVisited, castleUnlocked)) return null;
        let blockReason: string | null = null;
        if (isSleeping) {
          blockReason = 'Герой спит — разбудите его, чтобы отправиться в путь.';
        } else if (heroLevel < dest.minLevel) {
          blockReason = `Локация «${dest.name}» открывается с ${dest.minLevel} уровня.`;
        } else if (dest.type === 'hostile' && isExhausted) {
          blockReason =
            'Вы слишком устали для враждебной локации — отдохните в городе или используйте припас.';
        }
        const rawX = portal.walkTarget?.x ?? portal.hotspot.left + portal.hotspot.width / 2;
        const rawY =
          portal.walkTarget?.y ?? activeWalkableBounds.minY + Math.min(2.2, spanY * 0.25);
        return {
          key: `${currentLocation.id}:portal:${dest.id}`,
          portal,
          location: dest,
          label: portal.label ?? dest.name,
          placement: portal.placement ?? ('hotspot' as const),
          walkTargetX: Math.max(activeWalkableBounds.minX, Math.min(activeWalkableBounds.maxX, rawX)),
          walkTargetY: Math.max(activeWalkableBounds.minY, Math.min(activeWalkableBounds.maxY, rawY)),
          blockReason,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  }, [
    displayedZone,
    activeZone,
    currentLocation,
    world,
    activeWalkableBounds,
    state?.hero.level,
    state?.hero.is_sleeping,
    state?.hero.is_exhausted,
    state?.completed_quest_ids,
    state?.hero.castle_visited,
    state?.hero.castle_unlocked,
  ]);

  const interiorCornerExits = useMemo(() => {
    if (!hasPanoramicZones || !displayedZone) return [];
    const spanY = Math.max(1, activeWalkableBounds.maxY - activeWalkableBounds.minY);
    const cornerY = Math.max(
      activeWalkableBounds.minY,
      activeWalkableBounds.maxY - Math.min(1.2, spanY * 0.12)
    );
    const side: 'left' | 'right' = displayedZone.exitCorner ?? 'left';
    return [
      {
        corner: side,
        anchorX: side === 'right' ? activeWalkableBounds.maxX : activeWalkableBounds.minX,
        anchorY: activeWalkableBounds.maxY,
        walkTargetX:
          side === 'right' ? activeWalkableBounds.maxX - 0.8 : activeWalkableBounds.minX + 0.8,
        walkTargetY: cornerY,
      },
    ];
  }, [hasPanoramicZones, displayedZone, activeWalkableBounds]);

  const startApproachToZone = useCallback(
    (zone: LocationZoneDefinition) => {
      if (
        isInPlayerCastle &&
        !isCastleRoomUnlocked(zone.id, castleState.unlocked_room_ids)
      ) {
        handleBlockedCastleRoomClick(zone.id, zone.name);
        return;
      }
      if (
        boundsEditActive ||
        sceneCamera.isTransitioning ||
        travelMutation.isPending
      ) {
        return;
      }
      const hotspotCenterX = zone.hotspot.left + zone.hotspot.width / 2;
      const targetX = Math.max(
        activeWalkableBounds.minX,
        Math.min(activeWalkableBounds.maxX, zone.entryX ?? hotspotCenterX)
      );
      const spanY = Math.max(1, activeWalkableBounds.maxY - activeWalkableBounds.minY);
      const fallbackY = scrollableWorld
        ? zone.hotspot.top + zone.hotspot.height + 2.5
        : activeWalkableBounds.minY + Math.min(2.2, spanY * 0.28);
      const targetY = Math.max(
        activeWalkableBounds.minY,
        Math.min(activeWalkableBounds.maxY, zone.entryY ?? fallbackY)
      );
      if (scrollableWorld) {
        lastScrollableEntryRef.current = {
          locationId: currentLocation.id,
          x: targetX,
          y: targetY,
        };
      }
      setPendingStageAction({
        type: 'enter_zone',
        zoneId: zone.id,
        zoneName: zone.name,
        targetX,
        targetY,
      });
      stageMovement.walkHeroTo(targetX, targetY, {
        allowFullWidth: true,
        speedMultiplier: scrollableWorld ? 1.2 : 1.45,
      });
    },
    [
      isInPlayerCastle,
      castleState.unlocked_room_ids,
      handleBlockedCastleRoomClick,
      boundsEditActive,
      sceneCamera.isTransitioning,
      travelMutation.isPending,
      activeWalkableBounds,
      scrollableWorld,
      currentLocation.id,
      stageMovement,
    ]
  );

  const startWalkToZoneExit = useCallback(
    (corner: 'left' | 'right') => {
      if (
        boundsEditActive ||
        sceneCamera.isTransitioning ||
        travelMutation.isPending
      ) {
        return;
      }
      const target = interiorCornerExits.find((c) => c.corner === corner);
      if (!target) {
        handleSelectZone(displayedZone?.parentZoneId ?? null);
        return;
      }
      triggeredTransitionKeyRef.current = null;
      const dist = Math.hypot(
        stageMovement.heroPos.x - target.walkTargetX,
        stageMovement.heroPos.y - target.walkTargetY
      );
      if (dist <= 5.5 || pendingStageAction?.type === 'exit_zone') {
        handleSelectZone(displayedZone?.parentZoneId ?? null);
        return;
      }
      setPendingStageAction({
        type: 'exit_zone',
        targetX: target.walkTargetX,
        targetY: target.walkTargetY,
      });
      stageMovement.walkHeroTo(target.walkTargetX, target.walkTargetY, {
        allowFullWidth: true,
        speedMultiplier: 1.45,
      });
    },
    [
      boundsEditActive,
      sceneCamera.isTransitioning,
      travelMutation.isPending,
      interiorCornerExits,
      displayedZone?.parentZoneId,
      handleSelectZone,
      pendingStageAction?.type,
      stageMovement,
    ]
  );

  const startWalkToLocationExit = useCallback(
    (exit: {
      location: { id: string; name: string };
      walkTargetX: number;
      walkTargetY: number;
      blockReason: string | null;
    }) => {
      if (
        boundsEditActive ||
        sceneCamera.isTransitioning ||
        travelMutation.isPending
      ) {
        return;
      }
      if (exit.blockReason) {
        notify(exit.blockReason, 'info');
        return;
      }
      setPendingStageAction({
        type: 'travel_location',
        locationId: exit.location.id,
        locationName: exit.location.name,
        targetX: exit.walkTargetX,
        targetY: exit.walkTargetY,
      });
      stageMovement.walkHeroTo(exit.walkTargetX, exit.walkTargetY, {
        allowFullWidth: true,
        speedMultiplier: 1.45,
      });
    },
    [
      boundsEditActive,
      sceneCamera.isTransitioning,
      travelMutation.isPending,
      notify,
      stageMovement,
    ]
  );

  // Available enemies for raiding the current hostile location / zone
  const availableRaidEnemies = useMemo(() => {
    if (currentLocation.type !== 'hostile' || inBattleArena) return [];
    const sourceIds =
      displayedZone?.enemyIds && displayedZone.enemyIds.length > 0
        ? displayedZone.enemyIds
        : currentLocation.enemyIds;
    const uniqueEnemies: EnemyDefinition[] = [];
    const seen = new Set<string>();
    for (const id of sourceIds) {
      if (seen.has(id)) continue;
      const def = world.enemyMap[id];
      if (def) {
        seen.add(id);
        uniqueEnemies.push(def);
      }
    }
    return uniqueEnemies;
  }, [currentLocation.type, currentLocation.enemyIds, inBattleArena, displayedZone, world.enemyMap]);

  const beginEnterBattleArena = useCallback(
    (enemyId?: string) => {
      if (
        arenaTransition !== 'idle' ||
        enterArenaMutation.isPending ||
        leaveArenaMutation.isPending
      ) {
        return;
      }
      stopDialogueAudio();
      clearArenaTimers();
      setStageDialogueNpcId(null);
      setStageQuestId(null);
      setStageCompletion(null);
      setActiveAmbientNpc(null);
      setArenaTransition('entering');
      playCombatVfxSfx('sword_slash');
      const id = window.setTimeout(() => {
        arenaTimersRef.current = arenaTimersRef.current.filter((t) => t !== id);
        enterArenaMutation.mutate(enemyId);
      }, 290);
      arenaTimersRef.current.push(id);
    },
    [
      arenaTransition,
      enterArenaMutation,
      leaveArenaMutation.isPending,
      clearArenaTimers,
    ]
  );

  const handleLeaveBattleArena = useCallback(() => {
    if (
      !inBattleArena ||
      arenaTransition !== 'idle' ||
      leaveArenaMutation.isPending ||
      enterArenaMutation.isPending
    ) {
      return;
    }
    clearCombatTimers();
    clearArenaTimers();
    setArenaTransition('exiting');
    playDialogueSceneSfx();
    const id = window.setTimeout(() => {
      arenaTimersRef.current = arenaTimersRef.current.filter((t) => t !== id);
      leaveArenaMutation.mutate();
    }, 290);
    arenaTimersRef.current.push(id);
  }, [
    inBattleArena,
    arenaTransition,
    leaveArenaMutation,
    enterArenaMutation.isPending,
    clearCombatTimers,
    clearArenaTimers,
  ]);

  const handleStartRaid = useCallback(() => {
    if (
      boundsEditActive ||
      sceneCamera.isTransitioning ||
      travelMutation.isPending ||
      inBattleArena ||
      arenaTransition !== 'idle' ||
      enterArenaMutation.isPending ||
      leaveArenaMutation.isPending
    ) {
      return;
    }
    if (state?.hero.is_sleeping) {
      notify('Герой спит — разбудите его, чтобы начать рейд.', 'info');
      return;
    }
    if (state?.hero.is_exhausted) {
      notify(
        'Усталость заполнена — отдохните в мирном городе или используйте припас из рюкзака.',
        'info'
      );
      return;
    }
    if (!isCurrentLocationRaidUnlocked) {
      notify(
        currentLocation.raidRequiredCompletedQuestId === 'newyear_gnomes_07_observatory_finale'
          ? 'Рейд в канализацию откроется после прохождения новогоднего сюжета.'
          : 'Рейд в этой локации пока закрыт.',
        'info'
      );
      return;
    }
    if (availableRaidEnemies.length === 0) {
      notify('В этой локации нет врагов для рейда.', 'info');
      return;
    }
    const picked =
      availableRaidEnemies[Math.floor(Math.random() * availableRaidEnemies.length)];
    beginEnterBattleArena(picked?.id);
  }, [
    boundsEditActive,
    sceneCamera.isTransitioning,
    travelMutation.isPending,
    inBattleArena,
    arenaTransition,
    enterArenaMutation.isPending,
    leaveArenaMutation.isPending,
    state?.hero.is_sleeping,
    state?.hero.is_exhausted,
    isCurrentLocationRaidUnlocked,
    currentLocation.raidRequiredCompletedQuestId,
    availableRaidEnemies,
    beginEnterBattleArena,
    notify,
  ]);

  const handleStartTestSkirmish = useCallback(() => {
    if (world.enemies.length === 0) {
      notify('Нет доступных врагов для тестовой стычки.', 'info');
      return;
    }
    stopDialogueAudio();
    setStageDialogueNpcId(null);
    setStageQuestId(null);
    setOpenOverlays([]);
    setInventoryModalMode(null);
    setAdminModalOpen(false);
    setBoundsEditActive(false);

    const waves = buildRandomSkirmishWaves(world.enemies, SKIRMISH_MAX_ROUNDS, 3);
    pendingSkirmishCompleteRef.current = null;
    lastSkirmishVictoryRef.current = null;
    setSkirmishCompleteStatus('idle');
    setSkirmishCompleteError(null);
    setSkirmishConfig({
      mode: 'sandbox',
      title: `Тестовая стычка · ${DEFAULT_SANDBOX_SKIRMISH_ARENA.name}`,
      arenaTheme: 'location',
      arenaId: DEFAULT_SANDBOX_SKIRMISH_ARENA.id,
      backdropUrl: DEFAULT_SANDBOX_SKIRMISH_ARENA.backdropUrl,
      maxRounds: SKIRMISH_MAX_ROUNDS,
      waves,
    });
  }, [world.enemies, notify]);

  const handleStartQuestSkirmish = useCallback(
    (questId: string, preIssuedToken?: string) => {
      const quest = world.getQuestById(questId);
      const challenge = quest?.skirmishChallenge;
      if (!quest || !challenge) return;
      const waves = buildFixedSkirmishWaves(world.enemies, challenge.waveEnemyIds);
      if (waves.length === 0) {
        notify('Не удалось подготовить врагов для этой стычки.', 'info');
        return;
      }

      const openOverlayWithToken = (token: string) => {
        activeSkirmishSessionTokenRef.current = { questId: quest.id, token };
        pendingSkirmishCompleteRef.current = null;
        lastSkirmishVictoryRef.current = null;
        setSkirmishCompleteStatus('idle');
        setSkirmishCompleteError(null);
        const arena = getSkirmishArenaById(challenge.arenaId) ?? DEFAULT_SANDBOX_SKIRMISH_ARENA;
        lastWonSkirmishQuestIdRef.current = null;
        stopDialogueAudio();
        setStageDialogueNpcId(null);
        setStageQuestId(null);
        setOpenOverlays([]);
        setInventoryModalMode(null);
        setAdminModalOpen(false);
        setBoundsEditActive(false);

        setSkirmishConfig({
          mode: challenge.mode,
          title: challenge.title,
          arenaTheme: 'location',
          arenaId: arena.id,
          backdropUrl: arena.backdropUrl,
          maxRounds: waves.length,
          waves,
          fixedWaves: true,
          showTutorial: Boolean(challenge.showTutorial),
          tutorialQuestId: quest.id,
          questTitle: quest.title,
          locationName: arena.name,
          victoryNotice: challenge.victoryNotice,
          resetFatigueToZero: Boolean(challenge.resetFatigueToZero),
          customBgmTrack: challenge.customBgmTrack,
        });
      };

      if (preIssuedToken) {
        openOverlayWithToken(preIssuedToken);
        return;
      }

      void api
        .startIdleRpgQuestSkirmish(quest.id)
        .then((res) => {
          syncState(res.state);
          if (!res.skirmish_session_token) {
            notify('Эта стычка уже засчитана.', 'info');
            return;
          }
          openOverlayWithToken(res.skirmish_session_token);
        })
        .catch(handleError);
    },
    [world, notify, syncState, handleError]
  );

  startQuestSkirmishRef.current = handleStartQuestSkirmish;

  // Reset scene transition guards when switching scene, leaving arena, or finishing camera transition
  useEffect(() => {
    setPendingStageAction(null);
    triggeredTransitionKeyRef.current = null;
    blockedEdgeWarnKeyRef.current = null;
    sceneReadyAtRef.current = Date.now();
  }, [stageSceneKey, inBattleArena]);

  useEffect(() => {
    if (!sceneCamera.isTransitioning) {
      sceneReadyAtRef.current = Date.now();
    }
  }, [sceneCamera.isTransitioning]);

  const stageOverlayOrDialogueActive = Boolean(
    stageCompletion ||
      stageQuestId ||
      stageDialogueNpcId ||
      (activeAmbientNpc && activeZone) ||
      (selectedTavernPatron &&
        currentLocation.id === 'oakshield_citadel' &&
        activeZone?.id === 'tavern')
  );

  // Handle arrival for explicit walk-up goals AND manual WASD/click walking into corner/edge exits
  useEffect(() => {
    if (
      !state?.hero.character_created ||
      sceneCamera.isTransitioning ||
      boundsEditActive ||
      inBattleArena ||
      arenaTransition !== 'idle' ||
      stageOverlayOrDialogueActive ||
      hasBlockingModalOpen ||
      isWorldMapOpen ||
      travelMutation.isPending ||
      enterArenaMutation.isPending ||
      leaveArenaMutation.isPending
    ) {
      return;
    }

    const heroPos = stageMovement.heroPos;

    // 1. Explicit click-triggered walk-up / exit approach / enemy engagement
    if (pendingStageAction) {
      const dist = Math.hypot(
        heroPos.x - pendingStageAction.targetX,
        heroPos.y - pendingStageAction.targetY
      );
      if (dist <= 3.2 || (!heroPos.isMoving && dist <= 5.2)) {
        const action = pendingStageAction;
        setPendingStageAction(null);
        if (action.type === 'engage_enemy') {
          beginEnterBattleArena(action.enemyId);
          return;
        }
        if (triggeredTransitionKeyRef.current === stageSceneKey) {
          return;
        }
        triggeredTransitionKeyRef.current = stageSceneKey;
        if (action.type === 'enter_zone') {
          handleSelectZone(action.zoneId);
        } else if (action.type === 'exit_zone') {
          handleSelectZone(displayedZone?.parentZoneId ?? null);
        } else if (action.type === 'travel_location') {
          travelMutation.mutate(action.locationId);
        }
      }
      return;
    }

    // 2. Manual WASD / floor-click proximity into corners or world road exits
    if (!stageMovement.hasMoved || Date.now() - sceneReadyAtRef.current < 420) {
      return;
    }

    const spanX = Math.max(1, activeWalkableBounds.maxX - activeWalkableBounds.minX);
    const spanY = Math.max(1, activeWalkableBounds.maxY - activeWalkableBounds.minY);

    // 2a. Internal sub-zone bottom-left (or bottom-right) corner exit back to overview
    if (hasPanoramicZones && displayedZone) {
      const cornerPadX = Math.min(4.2, spanX * 0.08);
      const cornerPadY = Math.min(5.2, spanY * 0.34);
      const exitSide = displayedZone.exitCorner ?? 'left';
      const inExitCorner =
        exitSide === 'right'
          ? heroPos.x >= activeWalkableBounds.maxX - cornerPadX &&
            heroPos.y >= activeWalkableBounds.maxY - cornerPadY
          : heroPos.x <= activeWalkableBounds.minX + cornerPadX &&
            heroPos.y >= activeWalkableBounds.maxY - cornerPadY;
      if (inExitCorner && triggeredTransitionKeyRef.current !== stageSceneKey) {
        triggeredTransitionKeyRef.current = stageSceneKey;
        handleSelectZone(displayedZone.parentZoneId ?? null);
      }
      return;
    }

    // 2b. Overview road left/right edge portal transition between world locations
    if (!displayedZone && !activeZone && overviewLocationExits.length > 0) {
      const edgePadX = Math.min(2.6, spanX * 0.055);
      const hitLeft = heroPos.x <= activeWalkableBounds.minX + edgePadX;
      const hitRight = heroPos.x >= activeWalkableBounds.maxX - edgePadX;

      if (hitLeft || hitRight) {
        const hitSide = hitLeft ? 'left' : 'right';
        const sideExits = overviewLocationExits.filter((ex) => ex.side === hitSide);
        const matched =
          sideExits.length === 1
            ? scrollableWorld && Math.abs(heroPos.y - sideExits[0].anchorY) > 14
              ? undefined
              : sideExits[0]
            : sideExits.find(
                (ex, idx) =>
                  heroPos.y >= ex.bandMinY - (idx === 0 ? 1 : 0) &&
                  heroPos.y <= ex.bandMaxY + (idx === sideExits.length - 1 ? 1 : 0)
              ) ?? sideExits[0];

        if (matched) {
          if (matched.blockReason) {
            if (blockedEdgeWarnKeyRef.current !== matched.key) {
              blockedEdgeWarnKeyRef.current = matched.key;
              notify(matched.blockReason, 'info');
            }
          } else if (triggeredTransitionKeyRef.current !== stageSceneKey) {
            triggeredTransitionKeyRef.current = stageSceneKey;
            travelMutation.mutate(matched.location.id);
          }
          return;
        }
      }

      if (blockedEdgeWarnKeyRef.current !== null) {
        blockedEdgeWarnKeyRef.current = null;
      }
    }
  }, [
    state?.hero.character_created,
    sceneCamera.isTransitioning,
    boundsEditActive,
    inBattleArena,
    arenaTransition,
    stageOverlayOrDialogueActive,
    hasBlockingModalOpen,
    isWorldMapOpen,
    travelMutation,
    enterArenaMutation.isPending,
    leaveArenaMutation.isPending,
    stageMovement.heroPos,
    stageMovement.hasMoved,
    pendingStageAction,
    stageSceneKey,
    activeWalkableBounds,
    hasPanoramicZones,
    displayedZone,
    activeZone,
    overviewLocationExits,
    scrollableWorld,
    beginEnterBattleArena,
    handleSelectZone,
    notify,
  ]);

  const handleFocusNpc = useCallback(
    (npcId: string, openInStage = true, suppressGreeting = false) => {
      setSelectedNpcId(npcId);
      setActiveAmbientNpc(null);
      setSelectedTavernPatron(null);
      const matchingZone = locationZones.find((z) => z.npcIds.includes(npcId));
      if (matchingZone) {
        setActiveZoneId(matchingZone.id);
      }
      if (openInStage) {
        setStageDialogueNpcId(npcId);
        setStageQuestId(null);
        setStageCompletion(null);
        if (suppressGreeting) {
          stopDialogueAudio();
        } else if (!heroBlockedBySleepOrFatigueRef.current) {
          const targetNpc = world.npcMap[npcId];
          if (npcId === CASTLE_MAID_NPC_ID && isInPlayerCastle) {
            ambientSnezhokAudioUrlRef.current = null;
            stopDialogueAudio();
            if (!isSnezhokCastleVoiceBlocked) {
              setCastleDockMaid('snezhok');
              setSnezhokDialogueMode('greeting');
              const dialogueAudio = targetNpc?.greetingAudioUrl?.trim();
              if (dialogueAudio) {
                playCustomAudioTrack(dialogueAudio);
              }
            }
          } else if (npcId === CASTLE_UGOLYOK_NPC_ID && isInPlayerCastle) {
            ambientSnezhokAudioUrlRef.current = null;
            stopDialogueAudio();
            setCastleDockMaid('ugolyok');
            setUgolyokDialogueMode('greeting');
          } else {
            playNpcGreetingVoice(npcId, targetNpc?.greetingAudioUrl);
          }
        }
      }
    },
    [
      locationZones,
      world.npcMap,
      playNpcGreetingVoice,
      isInPlayerCastle,
      isSnezhokCastleVoiceBlocked,
    ]
  );

  const activeNpc = useMemo(() => {
    if (locationNpcs.length === 0) return null;
    if (selectedNpcId && locationNpcs.some((n) => n.id === selectedNpcId)) {
      return world.npcMap[selectedNpcId] ?? locationNpcs[0];
    }
    return locationNpcs[0];
  }, [locationNpcs, selectedNpcId, world.npcMap]);

  const equippedBySlot = useMemo(() => {
    const map: Partial<Record<EquipmentSlot, IdleRpgStateDTO['inventory'][number]>> = {};
    if (!state) return map;
    for (const item of state.inventory) {
      if (item.equipped_slot && !item.companion_npc_id) {
        map[item.equipped_slot] = item;
      }
    }
    return map;
  }, [state]);

  const bagItems = useMemo(
    () => (state ? state.inventory.filter((i) => i.equipped_slot === null) : []),
    [state]
  );

  const previewClassIfEquipped = useCallback(
    (candidate: EquipmentTemplate): string | null => {
      if (!state) return null;
      const simulated: EquipmentTemplate[] = [];
      for (const slot of EQUIPMENT_SLOT_ORDER) {
        if (slot === candidate.slot) {
          simulated.push(candidate);
        } else {
          const equippedTpl = equippedBySlot[slot]?.template;
          if (equippedTpl) {
            simulated.push(equippedTpl);
          }
        }
      }
      const nextClass = resolveCharacterClass(simulated);
      if (nextClass.id !== state.hero.class_id) {
        return nextClass.name;
      }
      return null;
    },
    [equippedBySlot, state]
  );

  const stageEnemy = useMemo(() => {
    if (currentLocation.type !== 'hostile' || currentLocation.enemyIds.length === 0) return null;
    if (state?.active_combat && currentLocation.enemyIds.includes(state.active_combat.enemy_id)) {
      return world.enemyMap[state.active_combat.enemy_id] ?? null;
    }
    const idx = (state?.hero.battles_won ?? 0) % currentLocation.enemyIds.length;
    return world.enemyMap[currentLocation.enemyIds[idx]] ?? null;
  }, [currentLocation, state?.active_combat, state?.hero.battles_won, world.enemyMap]);

  const activeCombat =
    inBattleArena &&
    state?.active_combat &&
    currentLocation.enemyIds.includes(state.active_combat.enemy_id)
      ? state.active_combat
      : null;

  const latestCombatLog = useMemo(() => {
    if (!state) return null;
    return (
      state.recent_log.find(
        (entry) => entry.kind === 'combat' || entry.kind === 'buff' || entry.kind === 'debuff'
      ) ?? null
    );
  }, [state]);

  // Reset active battle animations cleanly when outside Battle Arena or falling asleep
  useEffect(() => {
    if (
      !inBattleArena ||
      state?.hero.is_sleeping ||
      state?.hero.is_exhausted
    ) {
      clearCombatTimers();
      setBattleVfxEvents([]);
      setFloatingCombatTexts([]);
      setStageShake((prev) => (prev.intensity === 'none' ? prev : { key: prev.key, intensity: 'none' }));
      setHeroCombatPose((prev) => (prev.pose === 'idle' ? prev : { key: prev.key, pose: 'idle' }));
      setEnemyCombatPose((prev) => (prev.pose === 'idle' ? prev : { key: prev.key, pose: 'idle' }));
    }
  }, [
    currentLocation.id,
    inBattleArena,
    state?.hero.is_sleeping,
    state?.hero.is_exhausted,
    clearCombatTimers,
  ]);

  // Trigger full choreographed battle VFX on every real server combat tick inside Battle Arena
  useEffect(() => {
    if (!state || !state.hero.character_created) return;

    const latestId = latestCombatLog?.id ?? null;
    const currentWins = state.hero.battles_won;
    const currentRound = state.active_combat?.round ?? null;

    if (!combatSeededRef.current) {
      combatSeededRef.current = true;
      lastAnimatedCombatLogIdRef.current = latestId;
      prevBattlesWonRef.current = currentWins;
      prevCombatRoundRef.current = currentRound;
      return;
    }

    const logChanged = latestId !== null && latestId !== lastAnimatedCombatLogIdRef.current;
    const winsIncreased =
      prevBattlesWonRef.current !== null && currentWins > prevBattlesWonRef.current;
    const roundChanged =
      currentRound !== null &&
      currentRound > 0 &&
      currentRound !== prevCombatRoundRef.current;

    lastAnimatedCombatLogIdRef.current = latestId;
    prevBattlesWonRef.current = currentWins;
    prevCombatRoundRef.current = currentRound;

    if (
      (!logChanged && !winsIncreased && !roundChanged) ||
      !inBattleArena ||
      state.hero.is_sleeping ||
      state.hero.is_exhausted
    ) {
      return;
    }

    const logText = latestCombatLog?.text ?? '';
    const isVictory = winsIncreased || /враг повержен/i.test(logText);
    const isDefeat = /пал в бою|отступил/i.test(logText);
    const weaponTemplate = equippedBySlot.weapon?.template ?? null;

    const beats = buildCombatAnimationSequence({
      logEntry: latestCombatLog,
      heroClassId: state.hero.class_id,
      weaponTemplate,
      heldTalismans: state.hero.held_talisman_ids ?? [],
      enemy: stageEnemy,
      round: currentRound ?? Math.max(1, currentWins),
      isVictory,
      isDefeat,
    });

    triggerCombatBeats(beats);
  }, [
    state,
    latestCombatLog,
    inBattleArena,
    equippedBySlot.weapon,
    stageEnemy,
    triggerCombatBeats,
  ]);

  // Lively mid-round skirmish animations strictly inside the active Battle Arena
  useEffect(() => {
    if (
      !state ||
      !state.hero.character_created ||
      !inBattleArena ||
      arenaTransition !== 'idle' ||
      !stageEnemy ||
      state.hero.is_sleeping ||
      state.hero.is_exhausted ||
      hasBlockingModalOpen ||
      isWorldMapOpen
    ) {
      return;
    }

    const weaponTemplate = equippedBySlot.weapon?.template ?? null;
    const fireSkirmish = () => {
      // Avoid colliding with a real server combat tick that just fired
      if (Date.now() - lastCombatAnimAtRef.current < 1650) return;
      skirmishCounterRef.current += 1;
      const beat = buildAmbientSkirmishBeat(
        state.hero.class_id,
        weaponTemplate,
        state.hero.held_talisman_ids ?? [],
        stageEnemy,
        skirmishCounterRef.current
      );
      triggerCombatBeats([beat]);
    };

    const initialTimer = window.setTimeout(fireSkirmish, 1300);
    const loopTimer = window.setInterval(fireSkirmish, 2900);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(loopTimer);
    };
  }, [
    state?.hero.character_created,
    state?.hero.class_id,
    state?.hero.held_talisman_ids,
    state?.hero.is_sleeping,
    state?.hero.is_exhausted,
    currentLocation.id,
    inBattleArena,
    arenaTransition,
    stageEnemy,
    equippedBySlot.weapon,
    hasBlockingModalOpen,
    isWorldMapOpen,
    triggerCombatBeats,
  ]);

  // Auto-open Chapters 6 & 7 story dialogues when entering the Spooky Castle Foyer, Fireplace Hall, or Grand Observatory
  useEffect(() => {
    if (
      !state ||
      !state.hero.character_created ||
      currentLocation.id !== 'oakshield_sewers' ||
      sceneCamera.isTransitioning ||
      keyholeMinigameOpen ||
      observatoryFlybyOpen ||
      whiteoutAwakeningOpen ||
      skirmishConfig ||
      stageQuestId ||
      stageCompletion
    ) {
      return;
    }
    const stageId = spookyCastleQuestEntry?.stage_id;
    const obsStageId = observatoryQuestEntry?.stage_id;
    if (
      displayedZone?.id === 'spooky_castle_foyer' &&
      stageId === 'spooky_castle_foyer_dialogue' &&
      !spookyCastleAutoOpenedRef.current.spooky_castle_foyer_dialogue
    ) {
      spookyCastleAutoOpenedRef.current.spooky_castle_foyer_dialogue = true;
      stopDialogueAudio();
      playDialogueSceneSfx();
      setStageDialogueNpcId(null);
      setStageQuestId('newyear_gnomes_06_spooky_castle');
      setLatestOutcome(null);
    } else if (
      displayedZone?.id === 'spooky_castle_mirrored_den' &&
      stageId === 'mirrored_den_aman_reveal' &&
      !spookyCastleAutoOpenedRef.current.mirrored_den_aman_reveal
    ) {
      spookyCastleAutoOpenedRef.current.mirrored_den_aman_reveal = true;
      stopDialogueAudio();
      playDialogueSceneSfx();
      setStageDialogueNpcId(null);
      setStageQuestId('newyear_gnomes_06_spooky_castle');
      setLatestOutcome(null);
    } else if (
      displayedZone?.id === 'spooky_castle_observatory' &&
      obsStageId === 'observatory_15_minutes_ago' &&
      !spookyCastleAutoOpenedRef.current.observatory_15_minutes_ago
    ) {
      spookyCastleAutoOpenedRef.current.observatory_15_minutes_ago = true;
      stopDialogueAudio();
      playDialogueSceneSfx();
      setStageDialogueNpcId(null);
      setStageQuestId('newyear_gnomes_07_observatory_finale');
      setLatestOutcome(null);
    }
  }, [
    state,
    currentLocation.id,
    displayedZone?.id,
    keyholeMinigameOpen,
    observatoryFlybyOpen,
    observatoryQuestEntry?.stage_id,
    sceneCamera.isTransitioning,
    skirmishConfig,
    spookyCastleQuestEntry?.stage_id,
    stageCompletion,
    stageQuestId,
    whiteoutAwakeningOpen,
  ]);

  if (stateQuery.isLoading) {
    return (
      <div className="py-20 text-center text-sm text-[#9A968E]">
        Загружаем мир «Хроники Элдории»...
      </div>
    );
  }

  if (stateQuery.isError || !state) {
    return (
      <div className="rounded-xl border border-[#EF4444]/35 bg-[#1D1214] p-6 text-sm text-[#FCA5A5]">
        Не удалось загрузить Idle RPG. Попробуйте обновить страницу.
      </div>
    );
  }

  const { hero } = state;

  if (!hero.character_created) {
    return (
      <CharacterCreationScreen
        defaultName={user?.username}
        isSubmitting={createCharacterMutation.isPending}
        onSubmit={(payload) => createCharacterMutation.mutate(payload)}
      />
    );
  }

  const heroDisplayName = hero.character_name || hero.class_info.name;
  const hpPercent = Math.max(0, Math.min(100, Math.round((hero.hp / Math.max(1, hero.max_hp)) * 100)));
  const xpPercent = Math.max(
    0,
    Math.min(100, Math.round((hero.xp / Math.max(1, hero.xp_to_next)) * 100))
  );
  const fatiguePercent = Math.max(
    0,
    Math.min(100, Math.round((hero.fatigue / Math.max(1, hero.max_fatigue)) * 100))
  );
  const fatigueSettings = state.fatigue_settings;
  const sleepDurationLabel = formatDurationMinutesShort(fatigueSettings.sleep_duration_minutes);
  const needsRest = hero.fatigue > 0 || hero.hp < hero.max_hp;
  const actionsBlockedByFatigue = hero.is_sleeping || hero.is_exhausted;

  const heldTalismanIds = hero.held_talisman_ids ?? [];
  const vaultedTalismanIds = hero.vaulted_talisman_ids ?? [];

  const talismanStoryQuests = world.quests
    .filter((q) => q.storylineId === 'twelve_seals')
    .sort((a, b) => (a.storylineStep ?? 0) - (b.storylineStep ?? 0));

  const evaluateQuestProgress = (quest: QuestDefinition, aq: ActiveQuestProgressDTO) => {
    const stage = quest.stages[aq.stage_id];
    const visitedIds = aq.visited_location_ids ?? [];
    const talkedIds = aq.talked_npc_ids ?? [];
    const visitLoc = quest.requiredVisitLocationId
      ? world.getLocationByIdStrict(quest.requiredVisitLocationId)
      : null;
    const needsVisit = Boolean(
      quest.requiredVisitLocationId &&
        currentLocation.id !== quest.requiredVisitLocationId &&
        !visitedIds.includes(quest.requiredVisitLocationId)
    );
    const talkNpc = quest.requiredTalkNpcId ? world.npcMap[quest.requiredTalkNpcId] ?? null : null;
    const talkNpcLoc = talkNpc ? world.getLocationByIdStrict(talkNpc.locationId) : null;
    const needsTalk = Boolean(
      quest.requiredTalkNpcId && !talkedIds.includes(quest.requiredTalkNpcId)
    );
    const needsKills = aq.kills_required > 0 && aq.kills_done < aq.kills_required;
    const needsSkirmish = Boolean(stage?.requiredSkirmishComplete && !aq.skirmish_completed);
    const needsRestToZero = Boolean(
      stage?.requiredFatigueZero && !aq.rested_to_zero && hero.fatigue > 0
    );
    const battleLoc = quest.requiredBattleLocationId
      ? world.getLocationByIdStrict(quest.requiredBattleLocationId)
      : null;
    const targetEnemy = quest.requiredEnemyId ? world.enemyMap[quest.requiredEnemyId] ?? null : null;

    const effectiveStageNpcId =
      stage?.requiredNpcId ?? (!stage?.requiredLocationId ? quest.npcId : undefined);
    const stageReqNpc = effectiveStageNpcId ? world.npcMap[effectiveStageNpcId] ?? null : null;
    const stageReqNpcLoc = stageReqNpc ? world.getLocationByIdStrict(stageReqNpc.locationId) : null;
    const stageNeedsNpc = Boolean(
      stageReqNpc &&
        !companionNpcIdSet.has(stageReqNpc.id) &&
        currentLocation.id !== stageReqNpc.locationId
    );

    const effectiveStageLocId =
      stage?.requiredLocationId ?? (!stageReqNpc ? quest.locationId : undefined);
    const stageReqLoc = effectiveStageLocId
      ? world.getLocationByIdStrict(effectiveStageLocId)
      : null;
    const stageNeedsLoc = Boolean(
      effectiveStageLocId && currentLocation.id !== effectiveStageLocId
    );

    const hasPendingObjectives =
      needsVisit || needsTalk || needsKills || needsSkirmish || needsRestToZero;
    const choiceLockedByPlace = stageNeedsLoc || stageNeedsNpc;

    return {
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
    };
  };

  const completedStoryCount = talismanStoryQuests.filter((q) =>
    state.completed_quest_ids.includes(q.id)
  ).length;
  const activeStoryQuestDef =
    talismanStoryQuests.find((q) => state.active_quests.some((aq) => aq.quest_id === q.id)) ??
    null;
  const nextStoryQuestDef =
    talismanStoryQuests.find(
      (q) =>
        !state.completed_quest_ids.includes(q.id) &&
        !state.active_quests.some((aq) => aq.quest_id === q.id) &&
        areQuestPrerequisitesMet(q, state.completed_quest_ids)
    ) ?? null;

  const npcHasReadyQuest = (npcId: string): boolean =>
    world.quests.some((q) => {
      if (q.npcId !== npcId) return false;
      if (state.active_quests.some((aq) => aq.quest_id === q.id)) return false;
      if (state.completed_quest_ids.includes(q.id)) return false;
      if (q.repeatableDaily && state.daily_completed_quest_ids.includes(q.id)) return false;
      if (!areQuestPrerequisitesMet(q, state.completed_quest_ids)) {
        return false;
      }
      return hero.level >= q.minLevel;
    });

  const npcHasTurnInQuest = (npcId: string): boolean =>
    state.active_quests.some((aq) => {
      const q = world.getQuestById(aq.quest_id);
      if (!q) return false;
      const prog = evaluateQuestProgress(q, aq);
      if (prog.needsTalk && q.requiredTalkNpcId === npcId) return true;
      if (prog.stage?.requiredNpcId) {
        return prog.stage.requiredNpcId === npcId && !prog.hasPendingObjectives;
      }
      if (q.npcId !== npcId) return false;
      return !prog.hasPendingObjectives;
    });

  const readyToTurnInQuestCount = state.active_quests.reduce((acc, aq) => {
    const q = world.getQuestById(aq.quest_id);
    if (!q) return acc;
    const prog = evaluateQuestProgress(q, aq);
    return prog.hasPendingObjectives ? acc : acc + 1;
  }, 0);
  const inProgressQuestCount = Math.max(0, state.active_quests.length - readyToTurnInQuestCount);

  const stageDialogueNpc =
    stageDialogueNpcId &&
    (locationNpcs.some((n) => n.id === stageDialogueNpcId) ||
      companionNpcIdSet.has(stageDialogueNpcId))
      ? world.npcMap[stageDialogueNpcId] ?? null
      : null;

  const stageActiveQuestEntry = stageQuestId
    ? state.active_quests.find((aq) => aq.quest_id === stageQuestId) ?? null
    : null;
  const stageActiveQuestDef = stageActiveQuestEntry
    ? world.getQuestById(stageActiveQuestEntry.quest_id)
    : null;

  const stageDialogueQuests = stageDialogueNpc
    ? world.quests.filter((q) => {
        const activeEntry = state.active_quests.find((aq) => aq.quest_id === q.id);
        if (activeEntry) {
          const activeStage = q.stages[activeEntry.stage_id];
          if (activeStage?.requiredNpcId) {
            return activeStage.requiredNpcId === stageDialogueNpc.id;
          }
          return q.npcId === stageDialogueNpc.id;
        }
        if (q.npcId !== stageDialogueNpc.id) return false;
        return (
          areQuestPrerequisitesMet(q, state.completed_quest_ids) ||
          state.completed_quest_ids.includes(q.id)
        );
      })
    : [];

  const showStageDialogueBox = Boolean(
    stageCompletion ||
      (stageActiveQuestEntry && stageActiveQuestDef) ||
      stageDialogueNpc ||
      (activeAmbientNpc && activeZone) ||
      (selectedTavernPatron &&
        currentLocation.id === 'oakshield_citadel' &&
        activeZone?.id === 'tavern')
  );

  const isBusy =
    travelMutation.isPending ||
    enterArenaMutation.isPending ||
    leaveArenaMutation.isPending ||
    equipMutation.isPending ||
    unequipMutation.isPending ||
    sellMutation.isPending ||
    buyMutation.isPending ||
    restMutation.isPending ||
    wakeMutation.isPending ||
    talkMutation.isPending ||
    useConsumableMutation.isPending ||
    acceptQuestMutation.isPending ||
    chooseQuestMutation.isPending ||
    recruitCompanionMutation.isPending ||
    dismissCompanionMutation.isPending ||
    equipCompanionMutation.isPending ||
    unequipCompanionMutation.isPending ||
    saveWalkableBoundsMutation.isPending;

  return (
    <div className="space-y-4 pb-2">
      {/* Page Title & Cross-Site Reward Strip */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-white/[0.08] pb-3">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE] leading-tight whitespace-nowrap">
          Хроники Элдории
        </h1>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm">
          <div className="flex items-center gap-1.5">
            <Coins className="w-4 h-4 text-[#D4A853] shrink-0" />
            <span className="text-[#9A968E]">Е-баллы за RPG сегодня:</span>
            <span className="font-mono font-semibold tabular-nums text-[#D4A853]">
              {hero.site_coins_earned_today}/{hero.site_coins_daily_limit} Е
            </span>
          </div>
          <span aria-hidden="true" className="text-white/15">
            ·
          </span>
          <Link
            to="/shop"
            className="text-[#E5BC6B] hover:underline whitespace-nowrap shrink-0"
          >
            Инвентарь сайта
          </Link>
          {isAdmin && (
            <>
              <span aria-hidden="true" className="text-white/15">
                ·
              </span>
              <button
                type="button"
                onClick={() => setAdminModalOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  adminModalOpen
                    ? 'border-[#D4A853] bg-[#D4A853] text-[#0B0B0E]'
                    : 'border-[#D4A853]/45 bg-[#1B1810] hover:bg-[#272112] text-[#F5E0A8]'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Админка</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Pixel-Art Adventure Diorama Stage (Dominant Focal Anchor) */}
      <section
        ref={stageSectionRef}
        className="relative rounded-2xl border border-[#D4A853]/25 bg-[#101116] overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.55)]"
      >
        {/* Top Stage Status Strip */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 sm:px-4 py-1.5 bg-[#0B0B0E]/85 border-b border-white/[0.08] text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span className="font-semibold text-[#F5F3EE]">{currentLocation.name}</span>
            <span aria-hidden="true" className="text-white/20">
              ·
            </span>
            <span
              className={
                skirmishConfig
                  ? 'text-[#38BDF8]'
                  : hero.is_sleeping
                    ? 'text-[#A5B4FC]'
                    : hero.is_exhausted
                      ? 'text-[#FBBF24]'
                      : currentLocation.type === 'peaceful'
                        ? 'text-[#4ADE80]'
                        : 'text-[#FB923C]'
              }
            >
              {skirmishConfig ? (
                'Стычка · Пошаговый бой'
              ) : hero.is_sleeping ? (
                <>
                  Сон в городе (
                  <LiveCountdownText
                    targetMs={hero.sleep_ends_at_ms}
                    fallbackMs={hero.sleep_remaining_ms}
                    formatter={formatCountdownRu}
                  />
                  )
                </>
              ) : hero.is_exhausted ? (
                'Усталость 100% · нужен отдых'
              ) : currentLocation.type === 'peaceful' ? (
                'Мирная зона'
              ) : inBattleArena ? (
                'Рейд · Автобой'
              ) : (
                'Опасная зона · Вне боя'
              )}
            </span>
            <span aria-hidden="true" className="text-white/20">
              ·
            </span>
            <span className="text-[#B8B4AA] font-mono tabular-nums">
              Золото: <strong className="text-[#FBBF24]">{hero.gold} з.</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  if (skirmishConfig) {
                    void handleSkirmishExit();
                  } else {
                    handleStartTestSkirmish();
                  }
                }}
                title="Открыть пошаговую тестовую стычку на белой арене (3 раунда по 3 случайных врага, без потери HP)"
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  skirmishConfig
                    ? 'border-white bg-white text-slate-900'
                    : 'border-white/45 bg-white/12 hover:bg-white hover:text-slate-900 text-white'
                }`}
              >
                <Swords className="w-3.5 h-3.5" />
                <span>Тестовая стычка</span>
              </button>
            )}
            {hero.is_sleeping && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => wakeMutation.mutate()}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 text-[11px] sm:text-xs font-semibold text-[#0B0B0E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Проснуться</span>
              </button>
            )}
            {!isOverlayOpen('locations') && !skirmishConfig && !isCastleGameOpen && (
              <button
                type="button"
                onClick={() => {
                  openOverlay('locations');
                  setLocationsView('map');
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#D4A853]/35 bg-[#D4A853]/10 hover:bg-[#D4A853]/20 text-[11px] sm:text-xs text-[#E5BC6B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span>Карта</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleSfx}
              title={sfxMuted ? 'Включить звуковые эффекты' : 'Выключить звуковые эффекты'}
              aria-label={sfxMuted ? 'Включить звуковые эффекты' : 'Выключить звуковые эффекты'}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] sm:text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sfxMuted
                  ? 'border-white/10 bg-white/[0.02] text-[#7D7971] hover:text-[#D5D1C8]'
                  : 'border-[#D4A853]/35 bg-[#D4A853]/10 hover:bg-[#D4A853]/18 text-[#F5E0A8]'
              }`}
            >
              {sfxMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{sfxMuted ? 'Тихо' : 'Звук'}</span>
            </button>
            <button
              type="button"
              onClick={handleToggleWalkAnimations}
              title={
                walkAnimationsEnabled
                  ? 'Отключить анимацию ходьбы и покачивания'
                  : 'Включить анимацию ходьбы и покачивания'
              }
              aria-label={
                walkAnimationsEnabled
                  ? 'Отключить анимацию ходьбы'
                  : 'Включить анимацию ходьбы'
              }
              aria-pressed={walkAnimationsEnabled}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] sm:text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                walkAnimationsEnabled
                  ? 'border-[#D4A853]/35 bg-[#D4A853]/10 hover:bg-[#D4A853]/18 text-[#F5E0A8]'
                  : 'border-white/10 bg-white/[0.02] text-[#7D7971] hover:text-[#D5D1C8]'
              }`}
            >
              <Footprints className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {walkAnimationsEnabled ? 'Анимация' : 'Статика'}
              </span>
            </button>
            <button
              type="button"
              disabled={tickMutation.isPending}
              onClick={() => tickMutation.mutate()}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-white/15 bg-white/[0.04] hover:bg-white/[0.1] text-[11px] sm:text-xs text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${tickMutation.isPending ? 'animate-spin' : ''}`}
              />
              <span>Обновить</span>
            </button>
            <button
              type="button"
              disabled={isPortalTransitioning}
              onClick={async () => {
                stopDialogueAudio();
                if (skirmishConfig) {
                  await handleSkirmishExit();
                }
                setCastleGameView(null);
                startReturnToDenPortal();
              }}
              title="Вернуться в берлогу через очаг"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#F97316]/45 bg-[#F97316]/12 hover:bg-[#F97316]/24 disabled:opacity-50 text-[11px] sm:text-xs font-medium text-[#FED7AA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5 text-[#FB923C]" />
              <span>В берлогу</span>
            </button>
          </div>
        </div>

        {skirmishConfig ? (
          <SkirmishArenaOverlay
            config={skirmishConfig}
            hero={hero}
            companions={companions}
            inventory={state.inventory}
            allEnemies={world.enemies}
            isAdmin={isAdmin}
            onConsumeItem={handleSkirmishConsumeItem}
            onComplete={handleSkirmishComplete}
            completionStatus={skirmishCompleteStatus}
            completionError={skirmishCompleteError}
            onRetryComplete={handleRetrySkirmishComplete}
            onExit={handleSkirmishExit}
          />
        ) : castleGameView === 'hub' && isInPlayerCastle ? (
          <CastleGamesHubOverlay
            heroDisplayName={heroDisplayName}
            heroGold={hero.gold}
            gameHost={effectiveCastleGameHost}
            onChangeGameHost={handleChangeCastleGameHost}
            onSelectGame={(gameId) => setCastleGameView(gameId)}
            onExit={() => setCastleGameView(null)}
          />
        ) : castleGameView === 'blackjack' && isInPlayerCastle ? (
          <CastleBlackjackOverlay
            heroDisplayName={heroDisplayName}
            heroGold={hero.gold}
            gameHost={effectiveCastleGameHost}
            onChangeGameHost={handleChangeCastleGameHost}
            onSyncIdleState={handleSyncBlackjackIdleState}
            onBackToHub={() => setCastleGameView('hub')}
            onExit={() => setCastleGameView(null)}
          />
        ) : castleGameView === 'slots' && isInPlayerCastle ? (
          <CastleRunicSlotsOverlay
            heroDisplayName={heroDisplayName}
            heroGold={hero.gold}
            gameHost={effectiveCastleGameHost}
            onChangeGameHost={handleChangeCastleGameHost}
            onSyncIdleState={handleSyncBlackjackIdleState}
            onBackToHub={() => setCastleGameView('hub')}
            onExit={() => setCastleGameView(null)}
          />
        ) : castleGameView === 'dice_poker' && isInPlayerCastle ? (
          <CastleDicePokerOverlay
            heroDisplayName={heroDisplayName}
            heroGold={hero.gold}
            gameHost={effectiveCastleGameHost}
            onChangeGameHost={handleChangeCastleGameHost}
            onSyncIdleState={handleSyncBlackjackIdleState}
            onBackToHub={() => setCastleGameView('hub')}
            onExit={() => setCastleGameView(null)}
          />
        ) : (
        <div className="relative">
        {/* Panoramic Zone Switcher Strip (when location has zoomable sub-zones and not in Battle Arena) */}
        {hasPanoramicZones && !inBattleArena && (
          <div className="relative z-10 flex items-center gap-1.5 px-4 sm:px-6 py-2 bg-[#0F1016] border-b border-white/[0.07] overflow-x-auto">
            <button
              type="button"
              onClick={() => handleSelectZone(null)}
              title={
                isInPlayerCastle
                  ? (() => {
                      const here = companions
                        .filter((c) => (castleCompanionRooms[c.npc_id] ?? 'overview') === 'overview')
                        .map((c) => c.name);
                      return here.length > 0 ? `В зале сейчас: ${here.join(', ')}` : undefined;
                    })()
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                activeZone === null
                  ? 'border-[#D4A853] bg-[#D4A853]/18 text-[#F5E0A8]'
                  : 'border-white/10 bg-white/[0.03] text-[#B5B0A6] hover:border-white/25 hover:text-[#F5F3EE]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{currentLocation.overviewTabLabel ?? 'Вся панорама'}</span>
              {isInPlayerCastle &&
                companions.some(
                  (c) => (castleCompanionRooms[c.npc_id] ?? 'overview') === 'overview'
                ) && (
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-[#38BDF8] shadow-[0_0_6px_rgba(56,189,248,0.85)]"
                  />
                )}
            </button>
            {locationZones
              .filter((zone) => {
                if (zone.id === 'spooky_castle_foyer' && !isSpookyCastleDoorUnlocked) return false;
                if (zone.id === 'spooky_castle_mirrored_den' && !isMirroredDenAccessible) return false;
                return true;
              })
              .map((zone) => {
              const isSelected = activeZone?.id === zone.id;
              const isApproaching =
                pendingStageAction?.type === 'enter_zone' && pendingStageAction.zoneId === zone.id;
              const zoneHasTurnIn = zone.npcIds.some((id) => npcHasTurnInQuest(id));
              const zoneHasNewQuest =
                zone.npcIds.some((id) => npcHasReadyQuest(id)) ||
                (zone.id === 'sewer_canal_gallery' &&
                  spookyCastleQuestEntry?.stage_id === 'sewer_locked_door_stage') ||
                (zone.id === 'sewer_secret_door' &&
                  spookyCastleQuestEntry?.stage_id === 'sewer_locked_door_stage') ||
                (zone.id === 'spooky_castle_foyer' &&
                  spookyCastleQuestEntry?.stage_id === 'spooky_castle_foyer_dialogue') ||
                (zone.id === 'spooky_castle_mirrored_den' &&
                  (spookyCastleQuestEntry?.stage_id === 'mirrored_den_aman_reveal' ||
                    spookyCastleQuestEntry?.stage_id === 'before_boss_cliffhanger')) ||
                (zone.id === 'spooky_castle_observatory' &&
                  Boolean(
                    observatoryQuestEntry &&
                      observatoryQuestEntry.stage_id !== 'tavern_hangover_epilogue'
                  ));
              const isCastleLocked =
                isInPlayerCastle && !unlockedCastleRoomIdSet.has(zone.id);
              const isCastleBuilding =
                isCastleLocked && castleActiveBuild?.room_id === zone.id;
              const zoneCompanions =
                isInPlayerCastle && !isCastleLocked
                  ? companions.filter(
                      (c) => (castleCompanionRooms[c.npc_id] ?? 'overview') === zone.id
                    )
                  : [];
              return (
                <button
                  key={zone.id}
                  type="button"
                  title={
                    isCastleBuilding
                      ? `Строится комната «${zone.name}»`
                      : isCastleLocked
                        ? `Комната «${zone.name}» ещё не построена — откройте «Строительство» у Снежка`
                        : zoneCompanions.length > 0
                          ? `В комнате сейчас: ${zoneCompanions.map((c) => c.name).join(', ')}`
                          : undefined
                  }
                  onClick={() => {
                    if (isCastleLocked) {
                      handleBlockedCastleRoomClick(zone.id, zone.name);
                      return;
                    }
                    if (!activeZone && !displayedZone) {
                      startApproachToZone(zone);
                    } else {
                      handleSelectZone(zone.id);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    isCastleBuilding
                      ? 'border-[#FBBF24]/50 bg-[#2A1F0C]/85 text-[#FDE68A] hover:border-[#FBBF24]'
                      : isCastleLocked
                        ? 'border-white/10 bg-white/[0.02] text-[#7D786E] hover:border-[#D4A853]/45 hover:text-[#D5C9B6]'
                        : isSelected || isApproaching
                          ? 'border-[#D4A853] bg-[#D4A853]/18 text-[#F5E0A8]'
                          : 'border-white/10 bg-white/[0.03] text-[#B5B0A6] hover:border-white/25 hover:text-[#F5F3EE]'
                  }`}
                >
                  {isCastleBuilding ? (
                    <Hammer className="w-3 h-3 text-[#FBBF24] animate-pulse" />
                  ) : isCastleLocked ? (
                    <Lock className="w-3 h-3 opacity-75" />
                  ) : (
                    <MapPin className="w-3 h-3 opacity-80" />
                  )}
                  <span>{zone.name}</span>
                  {isCastleBuilding && castleActiveBuildSummaryNode && (
                    <span className="text-[10px] font-bold tabular-nums text-[#FBBF24]">
                      {castleActiveBuildSummaryNode}
                    </span>
                  )}
                  {zoneCompanions.length > 0 && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-[#38BDF8] shadow-[0_0_6px_rgba(56,189,248,0.85)]"
                    />
                  )}
                  {!isCastleLocked &&
                    (zoneHasTurnIn ? (
                      <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-[#4ADE80] text-[#052E16] text-[9px] font-bold">
                        ?
                      </span>
                    ) : zoneHasNewQuest ? (
                      <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-[#D4A853] text-[#0B0B0E] text-[9px] font-bold">
                        !
                      </span>
                    ) : null)}
                </button>
              );
            })}
          </div>
        )}

        {/* Pixel Diorama Canvas (expanded canonical stage height for spacious internal windows) */}
        <div
          ref={dioramaStageRef}
          className={`relative w-full overflow-hidden bg-[#0B0B0E] [container-type:size] ${ELDORIA_STAGE_SPEC.stageHeightClassName}`}
        >
          {/* Inner Stage Shake Layer (keeps outer rounded overflow crisp with zero remounts) */}
          <div
            ref={stageShakeRef}
            className={`absolute inset-0 ${
              stageShake.intensity === 'heavy'
                ? 'battle-shake-heavy'
                : stageShake.intensity === 'medium'
                  ? 'battle-shake-medium'
                  : stageShake.intensity === 'light'
                    ? 'battle-shake-light'
                    : ''
            }`}
          >
          {/* Zoomable Panoramic, Scrollable District & Segment Interior Camera Layer */}
          <div
            className={
              scrollableCameraView
                ? 'absolute will-change-transform'
                : 'absolute inset-0 will-change-transform'
            }
            style={scrollableCameraView ? scrollableCameraView.style : cameraTransformStyle}
          >
            <div
              className={
                stageBackdropLayout.needsOrnamentalFrame
                  ? 'absolute inset-x-0 overflow-hidden'
                  : 'absolute inset-0'
              }
              style={
                stageBackdropLayout.needsOrnamentalFrame
                  ? {
                      top: `${stageBackdropLayout.artworkTopPx}px`,
                      height: `${stageBackdropLayout.artworkHeightPx}px`,
                    }
                  : undefined
              }
            >
              {currentLocation.id === 'oakshield_sewers' &&
              displayedZone?.id === 'spooky_castle_mirrored_den' ? (
                <MirroredDenBackdrop hideAman={spookyCastleQuestCompleted} />
              ) : (
                <>
                  <img
                    ref={backdropImgRef}
                    src={sceneCamera.backdropUrl}
                    alt={displayedZone ? `${currentLocation.name} — ${displayedZone.name}` : currentLocation.name}
                    referrerPolicy="no-referrer"
                    onLoad={(e) => {
                      const { naturalWidth, naturalHeight } = e.currentTarget;
                      recordBackdropNaturalSize(sceneCamera.backdropUrl, naturalWidth, naturalHeight);
                    }}
                    className="w-full h-full object-cover object-center select-none"
                    draggable={false}
                    style={{ imageRendering: 'pixelated' }}
                  />
                  {/* Aman / Radiant Third Personality standing beneath the giant globe in the Grand Observatory */}
                  {currentLocation.id === 'oakshield_sewers' &&
                    displayedZone?.id === 'spooky_castle_observatory' &&
                    !observatoryQuestCompleted &&
                    observatoryQuestEntry?.stage_id !== 'tavern_hangover_epilogue' && (
                      <div
                        aria-hidden="true"
                        style={{
                          left: '66%',
                          bottom: '16%',
                          transform: 'translateX(-50%)',
                        }}
                        className="pointer-events-none absolute z-[20] flex flex-col items-center"
                      >
                        <div className="relative flex flex-col items-center">
                          {isAmanObservatoryGlowing && (
                            <>
                              <div
                                className="absolute -inset-8 rounded-full blur-2xl animate-pulse"
                                style={{
                                  background:
                                    'radial-gradient(circle, rgba(254,240,138,0.72) 0%, rgba(167,139,250,0.45) 48%, transparent 74%)',
                                }}
                              />
                              <div
                                className="absolute -inset-3 rounded-full border border-[#FDE047]/65 animate-ping"
                                style={{ animationDuration: '2.4s' }}
                              />
                            </>
                          )}
                          <div
                            className="absolute left-1/2 -translate-x-1/2 bottom-0 w-24 h-5 rounded-full blur-[5px]"
                            style={{
                              background: isAmanObservatoryGlowing
                                ? 'radial-gradient(ellipse at center, rgba(251, 191, 36, 0.72) 0%, rgba(167, 139, 250, 0) 75%)'
                                : 'radial-gradient(ellipse at center, rgba(6, 4, 3, 0.85) 0%, rgba(6, 4, 3, 0) 75%)',
                            }}
                          />
                          <div
                            className={isAmanObservatoryGlowing ? 'animate-pulse' : ''}
                            style={
                              isAmanObservatoryGlowing
                                ? {
                                    filter:
                                      'brightness(1.28) drop-shadow(0 0 18px rgba(251, 191, 36, 0.96)) drop-shadow(0 0 38px rgba(167, 139, 250, 0.9))',
                                  }
                                : undefined
                            }
                          >
                            <PixelNpcSprite
                              spriteKey="aman"
                              className="relative w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 drop-shadow-[0_10px_20px_rgba(0,0,0,0.85)]"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                </>
              )}

              {/* Subtle pinned landmark plaques on large scrollable districts (only for non-enterable landmarks) */}
              {scrollableWorld?.landmarks && scrollableWorld.landmarks.length > 0 && (
                <div className="pointer-events-none absolute inset-0 z-[12]">
                  {scrollableWorld.landmarks
                    .filter((lm) => !locationZones.some((z) => z.id === lm.id))
                    .map((lm) => (
                      <div
                        key={lm.id}
                        style={{
                          left: `${lm.x}%`,
                          top: `${lm.y}%`,
                          transform: 'translate(-50%, -50%)',
                        }}
                        className="absolute px-2 py-0.5 rounded bg-[#0B0B0E]/72 backdrop-blur-sm border border-[#D4A853]/35 text-[10px] sm:text-[11px] font-medium text-[#F5E0A8] whitespace-nowrap shadow-[0_4px_12px_rgba(0,0,0,0.65)]"
                      >
                        {lm.name}
                      </div>
                    ))}
                </div>
              )}

              {/* Clickable Building Hotspots in Full-Panorama Overview (scrollable maps render them above the click-to-walk hit-plane) */}
              {hasPanoramicZones &&
                !scrollableWorld &&
                sceneCamera.mode === 'panorama' &&
                !activeZone &&
                !sceneCamera.isTransitioning && (
                <div className="absolute inset-0 z-10">
                  {locationZones
                    .filter((zone) => !zone.parentZoneId)
                    .map((zone) => {
                    const zoneHasTurnIn = zone.npcIds.some((id) => npcHasTurnInQuest(id));
                    const zoneHasNewQuest =
                      zone.npcIds.some((id) => npcHasReadyQuest(id)) ||
                      (zone.id === 'sewer_canal_gallery' && Boolean(spookyCastleQuestEntry));
                    const isApproaching =
                      pendingStageAction?.type === 'enter_zone' &&
                      pendingStageAction.zoneId === zone.id;
                    const isCastleLocked =
                      isInPlayerCastle && !unlockedCastleRoomIdSet.has(zone.id);
                    const isCastleBuilding =
                      isCastleLocked && castleActiveBuild?.room_id === zone.id;
                    return (
                      <button
                        key={zone.id}
                        type="button"
                        onClick={() => {
                          if (isCastleLocked) {
                            handleBlockedCastleRoomClick(zone.id, zone.name);
                          } else {
                            startApproachToZone(zone);
                          }
                        }}
                        style={{
                          left: `${zone.hotspot.left}%`,
                          top: `${zone.hotspot.top}%`,
                          width: `${zone.hotspot.width}%`,
                          height: `${zone.hotspot.height}%`,
                        }}
                        className={`group absolute rounded-xl border transition-all duration-200 cursor-pointer flex flex-col items-center justify-start pt-2 sm:pt-3 ${
                          isCastleBuilding
                            ? 'border-[#FBBF24]/55 bg-[#2A1F0C]/20 hover:bg-[#2A1F0C]/35'
                            : isCastleLocked
                              ? 'border-white/15 bg-black/25 hover:border-[#D4A853]/55 hover:bg-black/35'
                              : isApproaching
                                ? 'border-[#FBBF24] bg-[#D4A853]/16 shadow-[0_0_24px_rgba(251,191,36,0.22)]'
                                : 'border-transparent hover:border-[#D4A853]/80 hover:bg-[#D4A853]/10'
                        }`}
                        aria-label={
                          isCastleLocked
                            ? `Комната не построена: ${zone.name}`
                            : `Подойти и войти в зону: ${zone.name}`
                        }
                      >
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] sm:text-xs font-medium shadow-[0_4px_12px_rgba(0,0,0,0.75)] transition-transform whitespace-nowrap ${
                            isCastleBuilding
                              ? 'bg-[#261A0A]/92 border-[#FBBF24]/70 text-[#FDE68A]'
                              : isCastleLocked
                                ? 'bg-[#0B0B0E]/88 border-white/25 text-[#B5AFA5] group-hover:border-[#D4A853]/70 group-hover:text-[#F5E0A8]'
                                : isApproaching
                                  ? 'bg-[#261E0F]/95 border-[#FBBF24] text-[#FDE68A] -translate-y-0.5'
                                  : 'bg-[#0B0B0E]/82 border-[#D4A853]/45 group-hover:border-[#D4A853] group-hover:bg-[#0B0B0E]/95 text-[#F5F3EE] group-hover:-translate-y-0.5'
                          }`}
                        >
                          {isCastleBuilding ? (
                            <Hammer className="w-3 h-3 text-[#FBBF24] animate-pulse shrink-0" />
                          ) : isCastleLocked ? (
                            <Lock className="w-3 h-3 text-[#C8B99B] shrink-0" />
                          ) : isApproaching ? (
                            <Footprints className="w-3 h-3 text-[#FBBF24] animate-pulse shrink-0" />
                          ) : null}
                          <span>
                            {isCastleBuilding ? (
                              <>
                                {zone.name} · {castleActiveBuildSummaryNode ?? 'Строится'}
                              </>
                            ) : isCastleLocked ? (
                              `${zone.name} · Построить`
                            ) : isApproaching ? (
                              `${zone.name}…`
                            ) : (
                              zone.name
                            )}
                          </span>
                          {!isCastleLocked &&
                            (zoneHasTurnIn ? (
                              <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#4ADE80] text-[#052E16] text-[10px] font-bold">
                                ?
                              </span>
                            ) : zoneHasNewQuest ? (
                              <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#D4A853] text-[#0B0B0E] text-[10px] font-bold">
                                !
                              </span>
                            ) : null)}
                        </span>
                      </button>
                    );
                  })}
                  {overviewPortalEntries
                    .filter((entry) => entry.placement !== 'bottom')
                    .map((entry) => {
                      const isApproaching =
                        pendingStageAction?.type === 'travel_location' &&
                        pendingStageAction.locationId === entry.location.id;
                      const isLocked = Boolean(entry.blockReason);
                      return (
                        <button
                          key={entry.key}
                          type="button"
                          onClick={() => startWalkToLocationExit(entry)}
                          style={{
                            left: `${entry.portal.hotspot.left}%`,
                            top: `${entry.portal.hotspot.top}%`,
                            width: `${entry.portal.hotspot.width}%`,
                            height: `${entry.portal.hotspot.height}%`,
                          }}
                          title={
                            entry.blockReason
                              ? `${entry.label} (${entry.blockReason})`
                              : `Перейти в локацию «${entry.label}»`
                          }
                          className={`group absolute rounded-xl border transition-all duration-200 cursor-pointer flex flex-col items-center justify-start pt-2 sm:pt-3 ${
                            isApproaching
                              ? 'border-[#FBBF24] bg-[#D4A853]/18 shadow-[0_0_24px_rgba(251,191,36,0.26)]'
                              : 'border-transparent hover:border-[#E5B85C]/85 hover:bg-[#D4A853]/12'
                          }`}
                          aria-label={`Перейти в локацию: ${entry.label}`}
                        >
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-[10px] sm:text-xs font-medium shadow-[0_4px_12px_rgba(0,0,0,0.78)] transition-transform whitespace-nowrap ${
                              isApproaching
                                ? 'bg-[#261E0F]/95 border-[#FBBF24] text-[#FDE68A] -translate-y-0.5'
                                : isLocked
                                  ? 'bg-[#121015]/82 border-white/20 text-[#9A968E]'
                                  : 'bg-[#17120B]/88 border-[#E5B85C]/65 group-hover:border-[#FBBF24] group-hover:bg-[#231A0E]/95 text-[#FDE68A] group-hover:-translate-y-0.5'
                            }`}
                          >
                            {isApproaching ? (
                              <Footprints className="w-3 h-3 text-[#FBBF24] animate-pulse shrink-0" />
                            ) : isLocked ? (
                              <Lock className="w-3 h-3 text-[#9A968E] shrink-0" />
                            ) : (
                              <Home className="w-3 h-3 text-[#E5B85C] shrink-0" />
                            )}
                            <span>{isApproaching ? `${entry.label}…` : entry.label}</span>
                          </span>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>
          </div>

          {/* Automatic Medieval Ornamental RPG Frame when location height is shorter than expanded stage */}
          {stageBackdropLayout.needsOrnamentalFrame && (
            <EldoriaOrnamentalFrame
              topHeightPx={stageBackdropLayout.topFramePx}
              bottomHeightPx={stageBackdropLayout.bottomFramePx}
              accentHex={currentLocation.accentHex}
            />
          )}

          {/* Castle Maids (Snezhok & Ugolyok) Icon & Live Phrases Dock inside the Enlarged Bottom Frame of the Player Castle */}
          {isInPlayerCastle &&
            !isCastleGameOpen &&
            !skirmishConfig &&
            !showStageDialogueBox &&
            stageBackdropLayout.needsOrnamentalFrame &&
            stageBackdropLayout.bottomFramePx > 0 &&
            (() => {
              const snezhokNpc = snezhokMissing ? null : world.npcMap[CASTLE_MAID_NPC_ID];
              const ugolyokNpc = world.npcMap[CASTLE_UGOLYOK_NPC_ID];
              const showUgolyok =
                (snezhokMissing || castleDockMaid === 'ugolyok') && Boolean(ugolyokNpc);
              const activeMaidNpc = showUgolyok ? ugolyokNpc : snezhokNpc;
              if (!activeMaidNpc) return null;
              const activeComment = showUgolyok
                ? ugolyokRoomComment || activeMaidNpc.greeting
                : snezhokRoomComment || activeMaidNpc.greeting;
              const openActiveMaid = () => {
                if (showUgolyok) {
                  handleStartUgolyokDialogue(activeMaidNpc);
                } else {
                  handleStartSnezhokDialogue(activeMaidNpc);
                }
              };
              return (
                <div
                  style={{ height: `${stageBackdropLayout.bottomFramePx}px` }}
                  className="pointer-events-auto absolute inset-x-0 bottom-0 z-[24] flex items-center gap-3 sm:gap-4 px-3.5 sm:px-6 pt-2 pb-1.5"
                >
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={openActiveMaid}
                    title={showUgolyok ? 'Поговорить с Угольком' : 'Поговорить со Снежком'}
                    className={`group relative shrink-0 w-14 h-14 sm:w-[74px] sm:h-[74px] rounded-xl bg-[#1B1410]/95 shadow-[0_6px_18px_rgba(0,0,0,0.85)] overflow-hidden cursor-pointer transition-colors disabled:opacity-60 border ${
                      showUgolyok
                        ? 'border-[#FB7185]/75 hover:border-[#FDA4AF]'
                        : 'border-[#D4A853]/75 hover:border-[#FEF08A]'
                    }`}
                  >
                    <PixelNpcSprite
                      spriteKey={activeMaidNpc.spriteKey}
                      name={activeMaidNpc.name}
                      className="w-full h-full object-contain scale-[1.08] group-hover:scale-[1.15] transition-transform"
                    />
                  </button>

                  <div className="flex-1 min-w-0 flex flex-col justify-center gap-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ugolyokNpc && snezhokNpc ? (
                        <div className="inline-flex items-center rounded-md border border-white/15 bg-black/45 p-0.5">
                          <button
                            type="button"
                            onClick={() => setCastleDockMaid('snezhok')}
                            className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                              !showUgolyok
                                ? 'bg-[#D4A853]/25 text-[#FDE68A]'
                                : 'text-[#B8AF9E] hover:text-[#FAF3E3]'
                            }`}
                          >
                            Снежок
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (ambientSnezhokRotateTimerRef.current !== null) {
                                window.clearTimeout(ambientSnezhokRotateTimerRef.current);
                                ambientSnezhokRotateTimerRef.current = null;
                              }
                              ambientSnezhokAudioUrlRef.current = null;
                              stopDialogueAudio();
                              setCastleDockMaid('ugolyok');
                            }}
                            className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                              showUgolyok
                                ? 'bg-[#9F1239]/50 text-[#FFE4E6]'
                                : 'text-[#B8AF9E] hover:text-[#FAF3E3]'
                            }`}
                          >
                            Уголёк
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs sm:text-sm font-bold text-[#FDE68A]">
                          {activeMaidNpc.name}
                        </span>
                      )}
                      <span className="text-[10px] sm:text-[11px] font-medium text-[#C8B99B]/85">
                        {CASTLE_ROOM_LABELS[castleRoomKey]}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={openActiveMaid}
                      className="text-left cursor-pointer disabled:opacity-60 group"
                    >
                      <p className="text-xs sm:text-[13px] leading-snug text-[#FAF3E3] group-hover:text-white line-clamp-2 sm:line-clamp-3 transition-colors">
                        «{activeComment}»
                      </p>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={showUgolyok ? handleCycleUgolyokComment : handleCycleSnezhokComment}
                      title={
                        showUgolyok ? 'Следующая фраза Уголька' : 'Следующая фраза Снежка'
                      }
                      aria-label={
                        showUgolyok ? 'Следующая фраза Уголька' : 'Следующая фраза Снежка'
                      }
                      className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors cursor-pointer ${
                        showUgolyok
                          ? 'border-[#FB7185]/45 bg-[#2A111A]/90 hover:bg-[#3F1826] hover:border-[#FDA4AF] text-[#FFE4E6]'
                          : 'border-[#D4A853]/45 bg-[#1D1610]/90 hover:bg-[#2C2014] hover:border-[#FBBF24] text-[#FDE68A]'
                      }`}
                    >
                      {showUgolyok ? (
                        <MessageSquare className="w-3.5 h-3.5" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={openActiveMaid}
                      className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                        showUgolyok
                          ? 'border-[#FB7185]/60 bg-[#9F1239]/25 hover:bg-[#9F1239]/40 text-[#FFE4E6]'
                          : 'border-[#D4A853]/60 bg-[#D4A853]/16 hover:bg-[#D4A853]/28 text-[#FDE68A]'
                      }`}
                    >
                      <span>Поговорить</span>
                    </button>
                  </div>
                </div>
              );
            })()}

          {/* Cinematic Doorway Transition Veil (bridges deep zoom-in -> interior scene swap -> zoom-out) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[25] bg-[radial-gradient(circle_at_center,rgba(26,20,14,0.88)_0%,rgba(8,9,14,0.97)_78%)] transition-opacity duration-200 ease-out"
            style={{ opacity: sceneCamera.veilOpacity }}
          />

          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0B0E]/80 via-transparent to-[#0B0B0E]/25" />

          {/* Native NPC Aman Behind the Bar & Visiting Other Players Seated at Tables in «Таверна «Золотой Кубок»» */}
          {currentLocation.id === 'oakshield_citadel' &&
            displayedZone?.id === 'tavern' &&
            !sceneCamera.isTransitioning &&
            (Boolean(barAmanNpc) || tavernPatrons.length > 0) && (
              <div
                aria-label="Гости за столами и бармен таверны"
                className={
                  stageBackdropLayout.needsOrnamentalFrame
                    ? 'pointer-events-none absolute inset-x-0 z-[18]'
                    : 'pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 z-[18]'
                }
                style={
                  stageBackdropLayout.needsOrnamentalFrame
                    ? {
                        top: `${stageBackdropLayout.artworkTopPx}px`,
                        height: `${stageBackdropLayout.artworkHeightPx}px`,
                      }
                    : {
                        width: 'max(100cqw, calc(100cqh * 16 / 9))',
                        height: 'max(100cqh, calc(100cqw * 9 / 16))',
                      }
                }
              >
                {/* Native Eldoria NPC Aman standing behind the wooden bar counter */}
                {barAmanNpc && (() => {
                  const isTalkingToAman = stageDialogueNpc?.id === barAmanNpc.id;
                  const amanHasTurnIn = npcHasTurnInQuest(barAmanNpc.id);
                  const amanHasNewQuest = npcHasReadyQuest(barAmanNpc.id);
                  const amanSpriteUrl = NPC_SPRITE_URLS[barAmanNpc.spriteKey];
                  const amanClass = resolveCharacterClass(
                    world.getEquipmentByIds(barAmanNpc.equippedIds)
                  );
                  return (
                    <button
                      type="button"
                      data-dialogue-speaker={`npc:${barAmanNpc.id}`}
                      disabled={isBusy}
                      onClick={() => {
                        setSelectedNpcId(barAmanNpc.id);
                        setActiveAmbientNpc(null);
                        setSelectedTavernPatron(null);
                        setStageCompletion(null);
                        if (isTalkingToAman && !stageQuestId) {
                          stopDialogueAudio();
                          setStageDialogueNpcId(null);
                          return;
                        }
                        talkMutation.mutate(
                          { npcId: barAmanNpc.id, isAmbient: false },
                          {
                            onSuccess: () => {
                              setStageDialogueNpcId(barAmanNpc.id);
                              setStageQuestId(null);
                              playNpcGreetingVoice(barAmanNpc.id, barAmanNpc.greetingAudioUrl);
                            },
                          }
                        );
                      }}
                      style={{
                        left: '61.5%',
                        top: '57.6%',
                      }}
                      title={`${barAmanNpc.name} — ${barAmanNpc.roleTitle}`}
                      className="pointer-events-auto absolute -translate-x-1/2 -translate-y-full flex flex-col items-center gap-0.5 group cursor-pointer disabled:opacity-60 focus-visible:outline-none"
                    >
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[10px] sm:text-[11px] font-medium whitespace-nowrap transition-colors ${
                          isTalkingToAman
                            ? 'bg-[#261E0F]/95 border-[#FBBF24] text-[#FDE68A] shadow-[0_0_12px_rgba(251,191,36,0.35)]'
                            : 'bg-[#0B0B0E]/88 border-[#D4A853]/55 text-[#F5E0A8] group-hover:border-[#D4A853]'
                        }`}
                      >
                        <span>{barAmanNpc.name}</span>
                        {amanHasTurnIn ? (
                          <span
                            className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#4ADE80] text-[#052E16] text-[10px] font-bold"
                            title="Активное задание готово к диалогу"
                          >
                            ?
                          </span>
                        ) : amanHasNewQuest ? (
                          <span
                            className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#D4A853] text-[#0B0B0E] text-[10px] font-bold"
                            title="Есть доступное задание"
                          >
                            !
                          </span>
                        ) : null}
                      </span>
                      <div className="relative h-[74px] sm:h-[106px] w-[104px] sm:w-[148px] overflow-hidden flex items-start justify-center">
                        {amanSpriteUrl ? (
                          <img
                            src={amanSpriteUrl}
                            alt={`${barAmanNpc.name} за барной стойкой`}
                            draggable={false}
                            referrerPolicy="no-referrer"
                            className={`w-[104px] h-[104px] sm:w-[148px] sm:h-[148px] object-contain object-top select-none drop-shadow-[0_6px_12px_rgba(0,0,0,0.88)] transition-transform duration-200 ${
                              isTalkingToAman ? '-translate-y-1 scale-[1.03]' : 'group-hover:-translate-y-1'
                            }`}
                            style={{ imageRendering: 'pixelated' }}
                          />
                        ) : (
                          <PixelNpcSprite
                            spriteKey={barAmanNpc.spriteKey}
                            name={barAmanNpc.name}
                            fallbackClassId={amanClass.id}
                            fallbackGender={barAmanNpc.gender}
                            className={`w-[84px] h-[84px] sm:w-[116px] sm:h-[116px] drop-shadow-[0_6px_12px_rgba(0,0,0,0.88)] transition-transform duration-200 ${
                              isTalkingToAman ? '-translate-y-1 scale-[1.03]' : 'group-hover:-translate-y-1'
                            }`}
                          />
                        )}
                      </div>
                    </button>
                  );
                })()}

                {/* Other players' real created heroes seated at the wooden tables */}
                {tavernPatrons.map((patron) => {
                  const seat = TAVERN_TABLE_SEATS[patron.table_slot] ?? TAVERN_TABLE_SEATS[0];
                  const isSelectedPatron = selectedTavernPatron?.user_id === patron.user_id;
                  return (
                    <button
                      key={`tavern-patron-${patron.user_id}`}
                      type="button"
                      data-dialogue-speaker={`patron:${patron.user_id}`}
                      onClick={() => {
                        setActiveAmbientNpc(null);
                        setStageDialogueNpcId(null);
                        setStageQuestId(null);
                        setStageCompletion(null);
                        if (isSelectedPatron) {
                          stopDialogueAudio();
                          setSelectedTavernPatron(null);
                          return;
                        }
                        stopDialogueAudio();
                        playNpcDialogueOpenSfx('warm');
                        setSelectedTavernPatron(patron);
                      }}
                      style={{
                        left: `${seat.leftPct}%`,
                        top: `${seat.topPct}%`,
                      }}
                      title={`${patron.character_name} (${patron.class_name}, Ур. ${patron.level}) — ${seat.tableLabel}`}
                      className="pointer-events-auto absolute -translate-x-1/2 -translate-y-full flex flex-col items-center gap-0.5 group cursor-pointer focus-visible:outline-none"
                    >
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0B0B0E]/86 border text-[10px] sm:text-[11px] font-medium whitespace-nowrap shadow-[0_3px_10px_rgba(0,0,0,0.8)] transition-colors ${
                          isSelectedPatron
                            ? 'border-[#FBBF24] text-[#FDE68A]'
                            : 'border-[#D4A853]/40 text-[#F5F3EE] group-hover:border-[#D4A853]'
                        }`}
                      >
                        <span className="max-w-[92px] sm:max-w-[120px] truncate">
                          {patron.character_name}
                        </span>
                        <span className="text-white/25" aria-hidden="true">
                          ·
                        </span>
                        <span
                          className="font-mono tabular-nums text-[10px]"
                          style={{ color: patron.class_accent_hex }}
                        >
                          Ур. {patron.level}
                        </span>
                      </span>
                      <div className="relative flex items-end justify-center">
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0.5 w-11 sm:w-14 h-2.5 rounded-full bg-black/55 blur-[2px]"
                        />
                        <div
                          className={`relative transition-transform duration-200 ${
                            isSelectedPatron ? '-translate-y-1 scale-[1.04]' : 'group-hover:-translate-y-1'
                          } ${seat.flipX ? '-scale-x-100' : ''}`}
                        >
                          <PixelHeroSprite
                            classId={patron.class_id}
                            gender={patron.gender}
                            className={`${seat.sizeClass} drop-shadow-[0_6px_12px_rgba(0,0,0,0.88)]`}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

          {/* Active Zoomed Zone Header */}
          {hasPanoramicZones && activeZone && (
            <div
              style={
                stageBackdropLayout.needsOrnamentalFrame
                  ? { top: `${Math.max(12, stageBackdropLayout.topFramePx + 10)}px` }
                  : undefined
              }
              className="absolute top-3 left-3 sm:top-4 sm:left-5 z-30 flex flex-wrap items-center gap-2"
            >
              <div className="px-3 py-1 rounded-lg bg-[#0B0B0E]/80 border border-white/12 text-xs text-[#E5E2DC]">
                <span className="font-semibold text-[#F5F3EE]">{activeZone.name}</span>
              </div>
            </div>
          )}

          {/* Unified Floating Dialogue Overlay (NPCs, Quests, Completions, Townsfolk & Tavern Guests) */}
          {!sceneCamera.isTransitioning && (
            <EldoriaDialogueOverlay
              world={world}
              state={state}
              currentLocation={currentLocation}
              locationNpcs={locationNpcs}
              hasPanoramicZoneHeader={Boolean(hasPanoramicZones && activeZone)}
              safeTopPx={
                stageBackdropLayout.needsOrnamentalFrame ? stageBackdropLayout.topFramePx : 0
              }
              safeBottomPx={
                stageBackdropLayout.needsOrnamentalFrame ? stageBackdropLayout.bottomFramePx : 0
              }
              heroDisplayName={heroDisplayName}
              needsRest={needsRest}
              sleepDurationLabel={sleepDurationLabel}
              actionsBlockedByFatigue={actionsBlockedByFatigue}
              isBusy={isBusy}
              vaultedTalismanIds={vaultedTalismanIds}
              stageCompletion={stageCompletion}
              stageActiveQuestEntry={stageActiveQuestEntry}
              stageActiveQuestDef={stageActiveQuestDef ?? null}
              stageDialogueNpc={stageDialogueNpc}
              stageDialogueQuests={stageDialogueQuests}
              activeAmbientNpc={activeAmbientNpc && activeZone ? activeAmbientNpc : null}
              selectedTavernPatron={
                selectedTavernPatron &&
                currentLocation.id === 'oakshield_citadel' &&
                activeZone?.id === 'tavern'
                  ? selectedTavernPatron
                  : null
              }
              latestOutcome={latestOutcome}
              nextStoryQuestDef={nextStoryQuestDef}
              showCompletedStageQuests={showCompletedStageQuests}
              onToggleCompletedStageQuests={() =>
                setShowCompletedStageQuests((prev) => !prev)
              }
              evaluateQuestProgress={evaluateQuestProgress}
              computeCheckSuccessChance={computeCheckSuccessChance}
              onCloseAll={() => {
                stopDialogueAudio();
                clearNpcEntrance();
                setStageCompletion(null);
                setStageQuestId(null);
                setStageDialogueNpcId(null);
                setActiveAmbientNpc(null);
                setSelectedTavernPatron(null);
              }}
              onCloseCompletion={() => {
                stopDialogueAudio();
                clearNpcEntrance();
                setStageCompletion(null);
              }}
              onBackToNpc={() => {
                stopDialogueAudio();
                clearNpcEntrance();
                setStageQuestId(null);
              }}
              onFocusNpc={(npcId, openInStage = true) => handleFocusNpc(npcId, openInStage)}
              onTravel={(locationId, pendingNpcId) => {
                stopDialogueAudio();
                if (pendingNpcId) {
                  pendingNpcAfterTravelRef.current = pendingNpcId;
                }
                travelMutation.mutate(locationId);
              }}
              onTalkNpc={(npcId, questIdToOpen) => {
                stopDialogueAudio();
                talkMutation.mutate(
                  { npcId, isAmbient: false },
                  {
                    onSuccess: () => {
                      handleFocusNpc(npcId, true, true);
                      setStageQuestId(questIdToOpen);
                    },
                  }
                );
              }}
              onRest={() => restMutation.mutate()}
              onOpenNpcShop={(npcId) => {
                setSelectedNpcId(npcId);
                setNpcShopOverlayOpen(true);
                openOverlay('npcs');
              }}
              onOpenTownShop={() => {
                const shopNpc = locationNpcs.find(
                  (n) =>
                    (n.shopItemIds && n.shopItemIds.length > 0) ||
                    (n.shopConsumableIds && n.shopConsumableIds.length > 0)
                );
                if (shopNpc) setSelectedNpcId(shopNpc.id);
                setNpcShopOverlayOpen(true);
                openOverlay('npcs');
              }}
              onOpenQuestStage={(questId) => {
                stopDialogueAudio();
                playDialogueSceneSfx();
                setStageQuestId(questId);
                setStageCompletion(null);
                setLatestOutcome(null);
              }}
              onAcceptQuest={(questId) => {
                stopDialogueAudio();
                acceptQuestMutation.mutate(questId);
              }}
              onChooseQuestOption={(questId, choiceId) => {
                stopDialogueAudio();
                if (
                  questId === 'newyear_gnomes_06_spooky_castle' &&
                  choiceId === 'unlock_sewer_door_success'
                ) {
                  setStageQuestId(null);
                  setStageDialogueNpcId(null);
                  if (activeZoneId !== 'sewer_secret_door') {
                    handleSelectZone('sewer_secret_door');
                  }
                  setKeyholeMinigameOpen(true);
                  return;
                }
                if (
                  questId === 'newyear_gnomes_07_observatory_finale' &&
                  choiceId === 'trigger_observatory_flyby'
                ) {
                  chooseQuestMutation.mutate(
                    { questId, choiceId },
                    {
                      onSuccess: () => {
                        setStageQuestId(null);
                        setStageDialogueNpcId(null);
                        setAmanObservatoryGlowing(false);
                        setObservatoryFlybyOpen(true);
                      },
                    }
                  );
                  return;
                }
                if (
                  questId === 'newyear_gnomes_07_observatory_finale' &&
                  choiceId === 'trigger_whiteout_awakening'
                ) {
                  if (!observatoryQuestEntry?.skirmish_completed) {
                    notify(
                      'Сначала одержите победу в финальной стычке с Третьей личностью.',
                      'info'
                    );
                    return;
                  }
                  setStageQuestId(null);
                  setStageDialogueNpcId(null);
                  setWhiteoutAwakeningOpen(true);
                  return;
                }
                chooseQuestMutation.mutate({ questId, choiceId });
              }}
              onActiveSpeakerChange={(speakerName) => {
                if (
                  speakerName === 'Третья личность' ||
                  speakerName === 'Вторая личность'
                ) {
                  setAmanObservatoryGlowing(true);
                }
              }}
              onStartQuestSkirmish={handleStartQuestSkirmish}
              onRecruitCompanion={(npcId) => recruitCompanionMutation.mutate(npcId)}
              onDismissCompanion={(npcId) => dismissCompanionMutation.mutate(npcId)}
              snezhokRoomGreeting={
                isInPlayerCastle && snezhokDialogueMode === 'comment' ? snezhokRoomComment : null
              }
              snezhokRoomGreetingAudioUrl={
                isInPlayerCastle && snezhokDialogueMode === 'comment'
                  ? snezhokRoomCommentAudioUrl
                  : null
              }
              onCycleSnezhokComment={isInPlayerCastle ? handleCycleSnezhokComment : undefined}
              ugolyokRoomGreeting={
                isInPlayerCastle && ugolyokDialogueMode === 'comment' ? ugolyokRoomComment : null
              }
              ugolyokRoomGreetingAudioUrl={
                isInPlayerCastle && ugolyokDialogueMode === 'comment'
                  ? ugolyokRoomCommentAudioUrl
                  : null
              }
              onCycleUgolyokComment={isInPlayerCastle ? handleCycleUgolyokComment : undefined}
              onOpenCastleBlackjack={isInPlayerCastle ? handleOpenCastleGamesHub : undefined}
              onOpenCastleConstruction={
                isInPlayerCastle ? handleOpenCastleConstruction : undefined
              }
              onOpenCastleInventory={isInPlayerCastle ? handleOpenCastleInventory : undefined}
              castleActiveBuildSummary={isInPlayerCastle ? castleActiveBuildSummaryNode : null}
              hiddenForCutscene={
                Boolean(npcEntrance) || observatoryFlybyOpen || whiteoutAwakeningOpen
              }
            />
          )}

          {/* NPC Entrance Cutscene Caption */}
          {npcEntrance && !sceneCamera.isTransitioning && (
            <div
              key={`npc-entrance-banner-${npcEntrance.key}`}
              style={{ animationDuration: `${npcEntrance.durationMs}ms` }}
              className="npc-entrance-banner pointer-events-none absolute top-4 left-1/2 z-[38] flex items-center gap-2 px-4 py-1.5 rounded-full border border-[#D4A853]/70 bg-[#120D16]/90 backdrop-blur-md shadow-[0_8px_28px_rgba(0,0,0,0.75)] text-xs sm:text-[13px] font-medium text-[#FDE68A] whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
              <span>
                {npcEntrance.npcNames.length === 1
                  ? `В локацию входит: ${npcEntrance.npcNames[0]}`
                  : `В локацию входят: ${npcEntrance.npcNames.join(', ')}`}
              </span>
            </div>
          )}

          {/* Top-Center Floating Status & Next-Turn Progress Bar (kept above road so walking characters never collide) */}
          {!showStageDialogueBox &&
            !boundsEditActive &&
            !sceneCamera.isTransitioning &&
            !inBattleArena && (
            <div
              style={
                stageBackdropLayout.needsOrnamentalFrame
                  ? { top: `${Math.max(10, stageBackdropLayout.topFramePx + 8)}px` }
                  : undefined
              }
              className="pointer-events-none hidden md:flex flex-col items-center gap-1.5 absolute top-3 left-1/2 -translate-x-1/2 z-[24] text-center"
            >
              {hero.is_sleeping ? (
                <div className="pointer-events-auto px-3.5 py-1 rounded-lg bg-[#0B0B0E]/88 border border-[#818CF8]/45 text-xs text-[#C7D2FE] flex items-center gap-2.5">
                  <Moon className="w-3.5 h-3.5 text-[#818CF8]" />
                  <span className="font-mono tabular-nums">
                    Спит · усталость {hero.fatigue}/{hero.max_fatigue} ·{' '}
                    <LiveCountdownText
                      targetMs={hero.sleep_ends_at_ms}
                      fallbackMs={hero.sleep_remaining_ms}
                      formatter={formatCountdownRu}
                    />
                  </span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => wakeMutation.mutate()}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 text-[#0B0B0E] text-[11px] font-semibold cursor-pointer"
                  >
                    <Sun className="w-3 h-3" />
                    <span>Проснуться</span>
                  </button>
                </div>
              ) : hero.is_exhausted ? (
                <div className="px-3.5 py-1 rounded-lg bg-[#0B0B0E]/86 border border-[#F59E0B]/45 text-xs text-[#FDE68A] flex items-center gap-2">
                  <BatteryCharging className="w-3.5 h-3.5 text-[#FBBF24]" />
                  <span>Усталость {hero.fatigue}/{hero.max_fatigue} · нужен отдых в мирном городе или припас</span>
                </div>
              ) : currentLocation.type === 'hostile' ? (
                isCurrentLocationRaidUnlocked ? (
                  <button
                    type="button"
                    disabled={
                      isBusy ||
                      arenaTransition !== 'idle' ||
                      availableRaidEnemies.length === 0
                    }
                    onClick={handleStartRaid}
                    className="pointer-events-auto inline-flex items-center gap-2 px-4 py-1.5 rounded-lg border border-[#FDBA74]/60 bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#F97316] hover:to-[#FB923C] active:scale-[0.98] disabled:opacity-45 text-xs font-semibold text-[#0B0B0E] shadow-[0_6px_22px_rgba(249,115,22,0.45)] transition-all cursor-pointer"
                  >
                    <Swords className="w-3.5 h-3.5 shrink-0" />
                    <span>Рейд</span>
                    {fatigueSettings.battle_cost > 0 && (
                      <span className="font-mono text-[10px] font-medium opacity-85">
                        +{fatigueSettings.battle_cost} уст.
                      </span>
                    )}
                  </button>
                ) : (
                  <div className="px-3.5 py-1 rounded-lg bg-[#0B0B0E]/86 border border-white/15 text-xs text-[#C7C2B8] flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                    <span>
                      {currentLocation.raidRequiredCompletedQuestId ===
                      'newyear_gnomes_07_observatory_finale'
                        ? 'Рейд откроется после новогоднего сюжета'
                        : 'Рейд пока закрыт'}
                    </span>
                  </div>
                )
              ) : hasPanoramicZones && !activeZone ? (
                <div className="px-3.5 py-1 rounded-lg bg-[#0B0B0E]/84 border border-[#D4A853]/40 text-xs text-[#F5E0A8] flex items-center gap-2">
                  <Compass className="w-3.5 h-3.5 text-[#D4A853]" />
                  <span>Нажмите на здание, чтобы войти, или на дорогу (WASD), чтобы пройтись</span>
                </div>
              ) : stageNpcs.length > 0 ? (
                <div className="px-3.5 py-1 rounded-lg bg-[#0B0B0E]/82 border border-[#D4A853]/40 text-xs text-[#F5E0A8] flex items-center gap-2">
                  <MessageSquare className="w-3.5 h-3.5 text-[#D4A853]" />
                  <span>
                    Нажмите на персонажа для диалога или на пол (WASD) для ходьбы
                    {fatigueSettings.dialogue_cost > 0
                      ? ` (+${fatigueSettings.dialogue_cost} уст.)`
                      : ''}
                  </span>
                </div>
              ) : scrollableWorld ? (
                <div className="px-3.5 py-1 rounded-lg bg-[#0B0B0E]/80 border border-[#D4A853]/40 text-xs text-[#F5E0A8] flex items-center gap-2">
                  <Compass className="w-3.5 h-3.5 text-[#D4A853]" />
                  <span>Прогулка по кварталу: WASD или клик по карте · камера следует за вами</span>
                </div>
              ) : (
                <div className="px-3.5 py-1 rounded-lg bg-[#0B0B0E]/80 border border-[#4ADE80]/35 text-xs text-[#86EFAC] flex items-center gap-2">
                  <Heart className="w-3.5 h-3.5 text-[#4ADE80]" />
                  <span>
                    Спокойная зона · +{currentLocation.peacefulGoldPerTick ?? 4} з. и восстановление HP
                  </span>
                </div>
              )}

              {currentLocation.type === 'peaceful' && (
                <div className="inline-flex items-center gap-2.5 px-3 py-1 rounded-lg bg-[#0B0B0E]/84 border border-[#D4A853]/35 shadow-[0_4px_12px_rgba(0,0,0,0.65)]">
                  <span className="text-[11px] font-medium text-[#E5E0D6] whitespace-nowrap">
                    Следующий ход
                  </span>
                  <div className="w-28 sm:w-36 h-1.5 rounded-full bg-white/15 overflow-hidden">
                    <IdleTickProgressFill
                      subscribe={subscribeTickProgress}
                      className="h-full transition-[width] duration-200 bg-gradient-to-r from-[#D4A853] to-[#FDE68A]"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Admin On-Stage Virtual Walkable Bounds Tool Toggle */}
          {isAdmin && !sceneCamera.isTransitioning && !showStageDialogueBox && !inBattleArena && (
            <div
              style={
                stageBackdropLayout.needsOrnamentalFrame
                  ? { top: `${Math.max(10, stageBackdropLayout.topFramePx + 8)}px` }
                  : undefined
              }
              className="absolute top-3 right-3 sm:top-4 sm:right-5 z-[46] flex items-center gap-2"
            >
              {!boundsEditActive ? (
                <button
                  type="button"
                  onClick={() => {
                    setDraftBounds({ ...savedSceneWalkableBounds });
                    setBoundsEditActive(true);
                  }}
                  title="Настроить виртуальные рамки передвижения для текущей сцены"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B0B0E]/88 hover:bg-[#132319] border border-[#22C55E]/50 text-[11px] font-semibold text-[#86EFAC] shadow-[0_4px_14px_rgba(0,0,0,0.75)] transition-colors cursor-pointer"
                >
                  <Move className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Рамки ходьбы</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={saveWalkableBoundsMutation.isPending}
                    onClick={() =>
                      saveWalkableBoundsMutation.mutate({
                        locationId: currentLocation.id,
                        zoneId: displayedZone?.id ?? null,
                        bounds: activeWalkableBounds,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 text-[#052E16] text-xs font-semibold shadow-lg cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saveWalkableBoundsMutation.isPending ? 'Сохранение…' : 'Сохранить'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBoundsEditActive(false);
                      setDraftBounds(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B0B0E]/90 hover:bg-[#1A1B24] border border-white/15 text-xs text-[#D8D3C8] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Отмена</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Admin Floating Walkable Bounds Numeric Controls Bar */}
          {isAdmin && boundsEditActive && (
            <div
              style={
                stageBackdropLayout.needsOrnamentalFrame
                  ? { bottom: `${Math.max(10, stageBackdropLayout.bottomFramePx + 8)}px` }
                  : undefined
              }
              className="absolute bottom-3 left-1/2 -translate-x-1/2 z-[46] max-w-[95%] rounded-xl border border-[#22C55E]/45 bg-[#0B0B0E]/94 backdrop-blur-md px-3 py-2 shadow-[0_12px_32px_rgba(0,0,0,0.85)]"
            >
              <WalkableBoundsControls
                bounds={activeWalkableBounds}
                defaultBounds={defaultSceneWalkableBounds}
                onChange={(next) => setDraftBounds(next)}
              />
            </div>
          )}

          {/* Bounded 2.5D Artwork-Aligned Stage Layer (Hero, Party Companions, NPCs, Ambient NPCs, Enemy) */}
          <div
            style={
              scrollableCameraView
                ? scrollableCameraView.style
                : stageBackdropLayout.needsOrnamentalFrame
                  ? {
                      top: `${stageBackdropLayout.artworkTopPx}px`,
                      height: `${stageBackdropLayout.artworkHeightPx}px`,
                    }
                  : undefined
            }
            className={`pointer-events-none absolute ${
              scrollableCameraView
                ? 'will-change-transform'
                : stageBackdropLayout.needsOrnamentalFrame
                  ? 'inset-x-0'
                  : 'inset-x-0 inset-y-0'
            } z-20 transition-opacity duration-300 ${
              sceneCamera.isTransitioning ? 'opacity-0' : 'opacity-100'
            }`}
          >
            {/* Click-to-Walk Floor Hit-Plane (clamped strictly to walkableBounds so background NPCs/hotspots stay clickable) */}
            {!boundsEditActive && !showStageDialogueBox && !sceneCamera.isTransitioning && (
              <div
                aria-label="Передвинуть героя по дороге"
                onClick={(e) => {
                  const parent = e.currentTarget.parentElement;
                  if (!parent) return;
                  const rect = parent.getBoundingClientRect();
                  if (rect.width <= 0 || rect.height <= 0) return;
                  const clickX = ((e.clientX - rect.left) / rect.width) * 100;
                  const clickY = ((e.clientY - rect.top) / rect.height) * 100;
                  setPendingStageAction(null);
                  stageMovement.walkHeroTo(clickX, clickY);
                }}
                style={{
                  left: `${activeWalkableBounds.minX}%`,
                  top: `${activeWalkableBounds.minY}%`,
                  width: `${Math.max(10, activeWalkableBounds.maxX - activeWalkableBounds.minX)}%`,
                  height: `${Math.max(8, activeWalkableBounds.maxY - activeWalkableBounds.minY)}%`,
                }}
                className="pointer-events-auto absolute z-[1] cursor-pointer"
              />
            )}

            {/* Clickable Building Hotspots on Large 2D Scrollable Districts (above hit-plane, below actors) */}
            {scrollableWorld &&
              hasPanoramicZones &&
              sceneCamera.mode === 'panorama' &&
              !activeZone &&
              !boundsEditActive &&
              !showStageDialogueBox &&
              !sceneCamera.isTransitioning && (
              <div className="pointer-events-none absolute inset-0 z-[15]">
                {locationZones
                  .filter((zone) => !zone.parentZoneId)
                  .map((zone) => {
                  const zoneHasTurnIn = zone.npcIds.some((id) => npcHasTurnInQuest(id));
                  const zoneHasNewQuest = zone.npcIds.some((id) => npcHasReadyQuest(id));
                  const isApproaching =
                    pendingStageAction?.type === 'enter_zone' &&
                    pendingStageAction.zoneId === zone.id;
                  return (
                    <button
                      key={`scroll-zone-${zone.id}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        startApproachToZone(zone);
                      }}
                      style={{
                        left: `${zone.hotspot.left}%`,
                        top: `${zone.hotspot.top}%`,
                        width: `${zone.hotspot.width}%`,
                        height: `${zone.hotspot.height}%`,
                      }}
                      className={`pointer-events-auto group absolute rounded-xl border transition-all duration-200 cursor-pointer flex flex-col items-center justify-center ${
                        isApproaching
                          ? 'border-[#FBBF24] bg-[#D4A853]/18 shadow-[0_0_24px_rgba(251,191,36,0.28)]'
                          : 'border-transparent hover:border-[#D4A853]/85 hover:bg-[#D4A853]/12'
                      }`}
                      aria-label={`Подойти и войти: ${zone.name}`}
                    >
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-[10px] sm:text-xs font-medium shadow-[0_4px_12px_rgba(0,0,0,0.82)] transition-transform whitespace-nowrap ${
                          isApproaching
                            ? 'bg-[#261E0F]/95 border-[#FBBF24] text-[#FDE68A] -translate-y-0.5'
                            : 'bg-[#0B0B0E]/85 border-[#D4A853]/55 group-hover:border-[#D4A853] group-hover:bg-[#0B0B0E]/95 text-[#F5E0A8] group-hover:-translate-y-0.5'
                        }`}
                      >
                        {isApproaching && (
                          <Footprints className="w-3 h-3 text-[#FBBF24] animate-pulse shrink-0" />
                        )}
                        <span>{isApproaching ? `${zone.name}…` : zone.name}</span>
                        {zoneHasTurnIn ? (
                          <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#4ADE80] text-[#052E16] text-[10px] font-bold">
                            ?
                          </span>
                        ) : zoneHasNewQuest ? (
                          <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#D4A853] text-[#0B0B0E] text-[10px] font-bold">
                            !
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Corner Exits Inside Internal Sub-Zones (click or walk into bottom-left / bottom-right corners to return to overview) */}
            {hasPanoramicZones &&
              displayedZone &&
              !sceneCamera.isTransitioning &&
              !boundsEditActive &&
              !showStageDialogueBox &&
              interiorCornerExits.map((cornerExit) => {
                const isTargetingThis =
                  pendingStageAction?.type === 'exit_zone' &&
                  Math.abs(pendingStageAction.targetX - cornerExit.walkTargetX) < 1;
                const isLeft = cornerExit.corner === 'left';
                return (
                  <button
                    key={`corner-exit-${cornerExit.corner}`}
                    type="button"
                    disabled={isBusy}
                    onClick={(e) => {
                      e.stopPropagation();
                      startWalkToZoneExit(cornerExit.corner);
                    }}
                    style={{
                      left: `${cornerExit.anchorX}%`,
                      top: `${cornerExit.anchorY}%`,
                      transform: isLeft ? 'translate(0%, -100%)' : 'translate(-100%, -100%)',
                    }}
                    title="Подойти в угол и вернуться на общую локацию"
                    className={`pointer-events-auto absolute z-[1200] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] sm:text-[11px] font-medium whitespace-nowrap transition-all cursor-pointer disabled:opacity-50 shadow-[0_6px_16px_rgba(0,0,0,0.8)] ${
                      isTargetingThis
                        ? 'bg-[#261E0F]/95 border-[#FBBF24] text-[#FDE68A] shadow-[0_0_14px_rgba(251,191,36,0.4)]'
                        : 'bg-[#0B0B0E]/82 hover:bg-[#171411]/95 border-[#D4A853]/45 hover:border-[#D4A853] text-[#F5E0A8]'
                    }`}
                  >
                    {(() => {
                      const parentZone = displayedZone.parentZoneId
                        ? locationZones.find((z) => z.id === displayedZone.parentZoneId)
                        : null;
                      const exitLabel = parentZone
                        ? parentZone.name
                        : currentLocation.exitCornerLabel ?? 'К обзору';
                      return isLeft ? (
                        <>
                          <CornerDownLeft className="w-3 h-3 text-[#D4A853] shrink-0" />
                          <span>{isTargetingThis ? 'Выходит…' : exitLabel}</span>
                        </>
                      ) : (
                        <>
                          <span>{isTargetingThis ? 'Выходит…' : exitLabel}</span>
                          <CornerDownRight className="w-3 h-3 text-[#D4A853] shrink-0" />
                        </>
                      );
                    })()}
                  </button>
                );
              })}

            {/* Nested Sub-Zone Doorways (e.g. Kitchen from Living Room, Armory from Garden Baths) */}
            {hasPanoramicZones &&
              displayedZone &&
              !sceneCamera.isTransitioning &&
              !boundsEditActive &&
              !showStageDialogueBox &&
              locationZones
                .filter((child) => child.parentZoneId === displayedZone.id && child.parentDoorPosition)
                .map((child) => {
                  const door = child.parentDoorPosition!;
                  const isCastleLocked =
                    isInPlayerCastle && !unlockedCastleRoomIdSet.has(child.id);
                  const isCastleBuilding =
                    isCastleLocked && castleActiveBuild?.room_id === child.id;
                  const isSewerKeyholeDoorLocked =
                    child.id === 'spooky_castle_foyer' && !isSpookyCastleDoorUnlocked;
                  const isFoyerDialoguePending =
                    child.id === 'spooky_castle_mirrored_den' && !isMirroredDenAccessible;
                  const hasChapter6StoryPulse =
                    (child.id === 'sewer_secret_door' &&
                      spookyCastleQuestEntry?.stage_id === 'sewer_locked_door_stage') ||
                    isSewerKeyholeDoorLocked ||
                    (child.id === 'spooky_castle_mirrored_den' &&
                      (spookyCastleQuestEntry?.stage_id === 'spooky_castle_foyer_dialogue' ||
                        spookyCastleQuestEntry?.stage_id === 'mirrored_den_aman_reveal')) ||
                    (child.id === 'spooky_castle_observatory' &&
                      Boolean(
                        observatoryQuestEntry &&
                          observatoryQuestEntry.stage_id !== 'tavern_hangover_epilogue'
                      ));
                  const childCompanions =
                    isInPlayerCastle && !isCastleLocked
                      ? companions.filter(
                          (c) => (castleCompanionRooms[c.npc_id] ?? 'overview') === child.id
                        )
                      : [];
                  return (
                    <button
                      key={`nested-door-${child.id}`}
                      type="button"
                      disabled={isBusy}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isCastleLocked) {
                          handleBlockedCastleRoomClick(child.id, child.name);
                        } else if (isSewerKeyholeDoorLocked) {
                          setKeyholeMinigameOpen(true);
                        } else if (isFoyerDialoguePending) {
                          stopDialogueAudio();
                          playDialogueSceneSfx();
                          setStageDialogueNpcId(null);
                          setStageQuestId('newyear_gnomes_06_spooky_castle');
                        } else {
                          handleSelectZone(child.id);
                        }
                      }}
                      style={{
                        left: `${door.x}%`,
                        top: `${door.y}%`,
                        transform: 'translate(-50%, -50%)',
                      }}
                      title={
                        isSewerKeyholeDoorLocked
                          ? 'Открыть запертую дверь ключом Вальмонта (мини-игра)'
                          : isFoyerDialoguePending
                            ? 'Сначала осмотритесь в прихожей с отрядом'
                            : isCastleBuilding
                              ? `Строится: ${child.name}`
                              : isCastleLocked
                                ? `Комната «${child.name}» ещё не построена — откройте «Строительство» у Снежка`
                                : childCompanions.length > 0
                                  ? `Войти: ${child.name} (внутри: ${childCompanions.map((c) => c.name).join(', ')})`
                                  : `Войти: ${child.name}`
                      }
                      className={`pointer-events-auto absolute z-[1200] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-semibold shadow-[0_6px_18px_rgba(0,0,0,0.85)] transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                        isSewerKeyholeDoorLocked
                          ? 'border-[#FBBF24] bg-[#241A0B]/94 hover:bg-[#33240E] text-[#FEF08A] shadow-[0_0_22px_rgba(251,191,36,0.35)]'
                          : isCastleBuilding
                            ? 'border-[#FBBF24]/75 bg-[#261A0A]/92 hover:bg-[#33220D] text-[#FDE68A]'
                            : isCastleLocked
                              ? 'border-white/25 bg-[#121110]/90 hover:bg-[#1E1A15]/95 hover:border-[#D4A853]/70 text-[#C8C0B4] hover:text-[#FDE68A]'
                              : 'border-[#D4A853]/70 bg-[#14100C]/90 hover:bg-[#241B11]/96 hover:border-[#FEF08A] text-[#FDE68A]'
                      }`}
                    >
                      {isSewerKeyholeDoorLocked ? (
                        <KeyRound className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
                      ) : isCastleBuilding ? (
                        <Hammer className="w-3.5 h-3.5 text-[#FBBF24] animate-pulse shrink-0" />
                      ) : isCastleLocked ? (
                        <Lock className="w-3.5 h-3.5 text-[#B5A894] shrink-0" />
                      ) : (
                        <ArrowRight className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                      )}
                      <span>
                        {isSewerKeyholeDoorLocked ? (
                          'Отпереть дверь ключом Вальмонта'
                        ) : child.id === 'spooky_castle_observatory' ? (
                          'Тайный проход · Большая обсерватория'
                        ) : isCastleBuilding ? (
                          <>
                            {child.name} · {castleActiveBuildSummaryNode ?? 'Строится'}
                          </>
                        ) : isCastleLocked ? (
                          `${child.name} · Построить`
                        ) : (
                          child.name
                        )}
                      </span>
                      {hasChapter6StoryPulse && (
                        <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#FBBF24] text-[#0B0B0E] text-[10px] font-bold animate-pulse">
                          !
                        </span>
                      )}
                      {childCompanions.length > 0 && (
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full bg-[#38BDF8] shadow-[0_0_6px_rgba(56,189,248,0.85)]"
                        />
                      )}
                    </button>
                  );
                })}

            {/* Private Home Rest Quick-Action inside Castle Bedroom & Garden Baths */}
            {currentLocation.id === 'player_castle' &&
              (displayedZone?.id === 'castle_bedroom' ||
                displayedZone?.id === 'castle_garden_baths') &&
              !sceneCamera.isTransitioning &&
              !boundsEditActive &&
              !showStageDialogueBox &&
              !hero.is_sleeping && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={(e) => {
                    e.stopPropagation();
                    restMutation.mutate();
                  }}
                  style={{
                    left: displayedZone.id === 'castle_bedroom' ? '78%' : '26%',
                    top: '68%',
                    transform: 'translate(-50%, -50%)',
                  }}
                  title="Отдохнуть дома, восстановить здоровье и снять усталость"
                  className="pointer-events-auto absolute z-[1200] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4A853]/65 bg-[#14110C]/88 hover:bg-[#231B0E]/95 hover:border-[#FBBF24] text-[11px] font-medium text-[#FDE68A] shadow-[0_6px_18px_rgba(0,0,0,0.82)] transition-all cursor-pointer disabled:opacity-50"
                >
                  <Moon className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
                  <span>
                    {displayedZone.id === 'castle_bedroom'
                      ? 'Отдохнуть в спальне'
                      : 'Отдохнуть в банях'}
                  </span>
                </button>
              )}

            {/* Castle Gambling Quick-Action inside Living Room (and available via Snezhok anywhere in Castle) */}
            {isInPlayerCastle &&
              displayedZone?.id === 'castle_living_room' &&
              !sceneCamera.isTransitioning &&
              !boundsEditActive &&
              !showStageDialogueBox &&
              !hero.is_sleeping && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenCastleGamesHub();
                  }}
                  style={{
                    left: '74%',
                    top: '68%',
                    transform: 'translate(-50%, -50%)',
                  }}
                  title="Открыть меню азартных игр на золото со Снежком и Угольком"
                  className="pointer-events-auto absolute z-[1200] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#FBBF24]/75 bg-[#19130B]/92 hover:bg-[#2A1F0F]/96 hover:border-[#FEF08A] text-[11px] font-semibold text-[#FDE68A] shadow-[0_6px_18px_rgba(0,0,0,0.85)] transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Dice5 className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
                  <span>
                    {effectiveCastleGameHost === 'ugolyok' ? 'Игры с Угольком' : 'Игры со Снежком'}
                  </span>
                </button>
              )}

            {/* Aman interactive story trigger standing inside the Fireplace Hall (Chapter 6) */}
            {currentLocation.id === 'oakshield_sewers' &&
              displayedZone?.id === 'spooky_castle_mirrored_den' &&
              !sceneCamera.isTransitioning &&
              !boundsEditActive &&
              !showStageDialogueBox &&
              spookyCastleQuestEntry &&
              (spookyCastleQuestEntry.stage_id === 'mirrored_den_aman_reveal' ||
                spookyCastleQuestEntry.stage_id === 'before_boss_cliffhanger') && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={(e) => {
                    e.stopPropagation();
                    stopDialogueAudio();
                    playDialogueSceneSfx();
                    setStageDialogueNpcId(null);
                    setStageQuestId('newyear_gnomes_06_spooky_castle');
                    setStageCompletion(null);
                    setLatestOutcome(null);
                  }}
                  style={{
                    left: '14.5%',
                    bottom: '28%',
                    transform: 'translateX(-50%)',
                  }}
                  title="Поговорить с Aman у камина"
                  className="pointer-events-auto absolute z-[1200] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#F59E0B]/85 bg-[#1B1209]/92 hover:bg-[#2E1E0E] hover:border-[#FEF08A] text-[11px] font-semibold text-[#FDE68A] shadow-[0_6px_20px_rgba(0,0,0,0.88)] transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
                  <span>Поговорить с Aman</span>
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#FBBF24] text-[#0B0B0E] text-[10px] font-bold animate-pulse">
                    !
                  </span>
                </button>
              )}

            {/* Aman / Third Personality interactive story trigger inside the Grand Observatory (Chapter 7) */}
            {currentLocation.id === 'oakshield_sewers' &&
              displayedZone?.id === 'spooky_castle_observatory' &&
              !sceneCamera.isTransitioning &&
              !boundsEditActive &&
              !showStageDialogueBox &&
              !observatoryFlybyOpen &&
              !whiteoutAwakeningOpen &&
              observatoryQuestEntry &&
              observatoryQuestEntry.stage_id !== 'tavern_hangover_epilogue' && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={(e) => {
                    e.stopPropagation();
                    stopDialogueAudio();
                    playDialogueSceneSfx();
                    setStageDialogueNpcId(null);
                    setStageQuestId('newyear_gnomes_07_observatory_finale');
                    setStageCompletion(null);
                    setLatestOutcome(null);
                  }}
                  style={{
                    left: '66%',
                    bottom: '42%',
                    transform: 'translateX(-50%)',
                  }}
                  title={
                    isAmanObservatoryGlowing
                      ? 'Продолжить разговор с Третьей личностью'
                      : 'Поговорить с Aman у гигантского глобуса'
                  }
                  className={`pointer-events-auto absolute z-[1200] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-semibold shadow-[0_6px_20px_rgba(0,0,0,0.88)] transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                    isAmanObservatoryGlowing
                      ? 'border-[#FDE047] bg-[#1F1533]/92 hover:bg-[#2F1F4D] text-[#FEF08A] shadow-[0_0_24px_rgba(251,191,36,0.45)]'
                      : 'border-[#F59E0B]/85 bg-[#1B1209]/92 hover:bg-[#2E1E0E] hover:border-[#FEF08A] text-[#FDE68A]'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
                  <span>
                    {isAmanObservatoryGlowing
                      ? 'Третья личность'
                      : 'Поговорить с Aman'}
                  </span>
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#FBBF24] text-[#0B0B0E] text-[10px] font-bold animate-pulse">
                    !
                  </span>
                </button>
              )}

            {/* Road Edge Portals on Overview Panorama (walk or click edge to travel to connected locations) */}
            {!displayedZone &&
              !activeZone &&
              !sceneCamera.isTransitioning &&
              !boundsEditActive &&
              !showStageDialogueBox &&
              overviewLocationExits.map((exit) => {
                const isTargetingThis =
                  pendingStageAction?.type === 'travel_location' &&
                  pendingStageAction.locationId === exit.location.id;
                const isLeft = exit.side === 'left';
                const isLocked = Boolean(exit.blockReason);
                const translateY =
                  exit.count > 1
                    ? exit.idx === 0
                      ? '-85%'
                      : exit.idx === exit.count - 1
                        ? '-15%'
                        : '-50%'
                    : '-50%';
                return (
                  <button
                    key={`road-exit-${exit.location.id}`}
                    type="button"
                    disabled={isBusy}
                    onClick={(e) => {
                      e.stopPropagation();
                      startWalkToLocationExit(exit);
                    }}
                    style={{
                      left: `${exit.anchorX}%`,
                      top: `${exit.anchorY}%`,
                      transform: isLeft
                        ? `translate(0%, ${translateY})`
                        : `translate(-100%, ${translateY})`,
                    }}
                    title={
                      exit.blockReason
                        ? `${exit.location.name} (${exit.blockReason})`
                        : `Подойти к краю дороги и перейти в «${exit.location.name}»`
                    }
                    className={`pointer-events-auto absolute z-[1200] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] sm:text-[11px] font-medium whitespace-nowrap transition-all cursor-pointer disabled:opacity-50 shadow-[0_6px_18px_rgba(0,0,0,0.85)] ${
                      isTargetingThis
                        ? 'bg-[#261E0F]/95 border-[#FBBF24] text-[#FDE68A] shadow-[0_0_16px_rgba(251,191,36,0.45)]'
                        : isLocked
                          ? 'bg-[#121015]/82 border-white/20 text-[#9A968E] hover:border-white/35'
                          : exit.location.type === 'hostile'
                            ? 'bg-[#161010]/86 hover:bg-[#231512]/95 border-[#FB923C]/50 hover:border-[#FB923C] text-[#FED7AA]'
                            : 'bg-[#0B0B0E]/86 hover:bg-[#171410]/95 border-[#D4A853]/50 hover:border-[#D4A853] text-[#F5E0A8]'
                    }`}
                  >
                    {isLeft &&
                      (isLocked ? (
                        <Lock className="w-3 h-3 text-[#9A968E] shrink-0" />
                      ) : (
                        <ArrowLeft className="w-3 h-3 shrink-0" />
                      ))}
                    <span className="max-w-[120px] sm:max-w-[170px] truncate">
                      {isTargetingThis ? `В путь: ${exit.location.name}…` : exit.location.name}
                    </span>
                    {exit.location.minLevel > 1 && (
                      <span
                        className={`font-mono text-[9px] px-1 rounded ${
                          hero.level < exit.location.minLevel
                            ? 'bg-[#EF4444]/20 text-[#FCA5A5]'
                            : 'bg-white/10 text-[#C9C4BA]'
                        }`}
                      >
                        Ур.{exit.location.minLevel}+
                      </span>
                    )}
                    {!isLeft &&
                      (isLocked ? (
                        <Lock className="w-3 h-3 text-[#9A968E] shrink-0" />
                      ) : (
                        <ArrowRight className="w-3 h-3 shrink-0" />
                      ))}
                  </button>
                );
              })}

            {/* Bottom-Center Location Exit Portals (e.g. exiting Player Castle back to Oakshield Citadel) */}
            {!displayedZone &&
              !activeZone &&
              !sceneCamera.isTransitioning &&
              !boundsEditActive &&
              !showStageDialogueBox &&
              overviewPortalEntries
                .filter((entry) => entry.placement === 'bottom')
                .map((entry) => {
                  const isTargetingThis =
                    pendingStageAction?.type === 'travel_location' &&
                    pendingStageAction.locationId === entry.location.id;
                  const isLocked = Boolean(entry.blockReason);
                  return (
                    <button
                      key={`bottom-portal-${entry.location.id}`}
                      type="button"
                      disabled={isBusy}
                      onClick={(e) => {
                        e.stopPropagation();
                        startWalkToLocationExit(entry);
                      }}
                      style={{
                        left: '50%',
                        top: `${Math.min(97.5, activeWalkableBounds.maxY + 2.5)}%`,
                        transform: 'translate(-50%, -100%)',
                      }}
                      title={
                        entry.blockReason
                          ? `${entry.label} (${entry.blockReason})`
                          : `Выйти в «${entry.label}»`
                      }
                      className={`pointer-events-auto absolute z-[1200] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-[10px] sm:text-[11px] font-medium whitespace-nowrap transition-all cursor-pointer disabled:opacity-50 shadow-[0_6px_18px_rgba(0,0,0,0.85)] ${
                        isTargetingThis
                          ? 'bg-[#261E0F]/95 border-[#FBBF24] text-[#FDE68A] shadow-[0_0_16px_rgba(251,191,36,0.45)]'
                          : isLocked
                            ? 'bg-[#121015]/82 border-white/20 text-[#9A968E]'
                            : 'bg-[#0B0B0E]/86 hover:bg-[#171410]/95 border-[#D4A853]/55 hover:border-[#D4A853] text-[#F5E0A8]'
                      }`}
                    >
                      {isLocked ? (
                        <Lock className="w-3 h-3 text-[#9A968E] shrink-0" />
                      ) : (
                        <ArrowDown className="w-3 h-3 text-[#D4A853] shrink-0" />
                      )}
                      <span>
                        {isTargetingThis ? `Выходит: ${entry.label}…` : `Выйти: ${entry.label}`}
                      </span>
                    </button>
                  );
                })}

            {/* Golden Destination Ripple Marker when Hero walks to clicked point */}
            {stageMovement.walkTargetMarker && !boundsEditActive && (
              <div
                aria-hidden="true"
                style={{
                  left: `${stageMovement.walkTargetMarker.x}%`,
                  top: `${stageMovement.walkTargetMarker.y}%`,
                  transform: 'translate(-50%, -50%)',
                }}
                className="pointer-events-none absolute z-[15] flex items-center justify-center"
              >
                <span className="w-8 h-3 rounded-full border-2 border-[#FBBF24]/85 bg-[#FBBF24]/20 animate-ping [animation-duration:0.85s]" />
                <span className="absolute w-3.5 h-1.5 rounded-full bg-[#FDE68A]/90 shadow-[0_0_8px_rgba(251,191,36,0.9)]" />
              </div>
            )}

            {/* Live Admin Interactive Walkable Bounds Overlay */}
            {isAdmin && boundsEditActive && (
              <div className="pointer-events-auto absolute inset-0 z-[45]">
                <WalkableBoundsOverlay
                  bounds={activeWalkableBounds}
                  onChange={(next) => setDraftBounds(next)}
                />
              </div>
            )}

            {(() => {
              const spanY = Math.max(1, activeWalkableBounds.maxY - activeWalkableBounds.minY);
              const computeDepthScale = (y: number) => {
                const ratio = Math.max(0, Math.min(1, (y - activeWalkableBounds.minY) / spanY));
                return 0.88 + ratio * 0.14;
              };
              const isOverviewPanorama =
                hasPanoramicZones &&
                !activeZone &&
                currentLocation.type !== 'hostile' &&
                !currentLocation.isPrivateHome;
              const heroSizeClass = scrollableWorld
                ? 'w-14 h-14 sm:w-20 sm:h-20'
                : isOverviewPanorama
                  ? 'w-16 h-16 sm:w-24 sm:h-24'
                  : 'w-24 h-24 sm:w-32 sm:h-32';
              const companionSizeClass = scrollableWorld
                ? 'w-12 h-12 sm:w-16 sm:h-16'
                : isOverviewPanorama
                  ? 'w-14 h-14 sm:w-20 sm:h-20'
                  : 'w-20 h-20 sm:w-28 sm:h-28';
              const npcSizeClass = scrollableWorld
                ? 'w-12 h-12 sm:w-16 sm:h-16'
                : isOverviewPanorama
                  ? 'w-16 h-16 sm:w-24 sm:h-24'
                  : stageNpcs.length >= 3
                    ? 'w-20 h-20 sm:w-28 sm:h-28'
                    : 'w-24 h-24 sm:w-32 sm:h-32';

              const heroDepthScale = computeDepthScale(stageMovement.heroPos.y);
              const heroZ = 100 + Math.round(stageMovement.heroPos.y * 10);

              const openNpcDialogue = (npc: (typeof world.npcs)[number]) => {
                const isTalkingToNpc = stageDialogueNpc?.id === npc.id;
                if (isTalkingToNpc && !stageQuestId) {
                  ambientSnezhokAudioUrlRef.current = null;
                  stopDialogueAudio();
                  setStageDialogueNpcId(null);
                  commitActiveTransitPause();
                  return;
                }
                if (npc.id === CASTLE_MAID_NPC_ID && isInPlayerCastle) {
                  handleStartSnezhokDialogue(npc);
                  return;
                }
                if (npc.id === CASTLE_UGOLYOK_NPC_ID && isInPlayerCastle) {
                  handleStartUgolyokDialogue(npc);
                  return;
                }
                setSelectedNpcId(npc.id);
                setActiveAmbientNpc(null);
                setSelectedTavernPatron(null);
                setStageCompletion(null);
                beginNpcTransitPause(npc.id);
                talkMutation.mutate(
                  { npcId: npc.id, isAmbient: false },
                  {
                    onSuccess: () => {
                      setStageDialogueNpcId(npc.id);
                      setStageQuestId(null);
                      playNpcGreetingVoice(npc.id, npc.greetingAudioUrl);
                    },
                    onError: () => {
                      commitActiveTransitPause();
                    },
                  }
                );
              };

              return (
                <>
                  {/* PLAYER HERO */}
                  <div
                    data-dialogue-speaker="hero"
                    style={{
                      left: `${stageMovement.heroPos.x}%`,
                      top: `${stageMovement.heroPos.y}%`,
                      zIndex: heroZ,
                      transform: `translate(-50%, -100%) scale(${heroDepthScale.toFixed(3)})`,
                      transformOrigin: 'bottom center',
                    }}
                    className="pointer-events-none absolute flex flex-col items-center gap-1 select-none"
                  >
                    <div className="px-2 py-0.5 rounded bg-[#0B0B0E]/88 border border-white/20 text-[10px] sm:text-[11px] font-medium text-[#F5F3EE] whitespace-nowrap">
                      <span>{heroDisplayName}</span>
                    </div>
                    {activeCombat && activeCombat.hero_effects.length > 0 && (
                      <div className="flex flex-wrap justify-center gap-1 max-w-[180px]">
                        {activeCombat.hero_effects.map((eff) => (
                          <span
                            key={eff.id}
                            title={`${eff.name}: ${eff.description} (${eff.remaining_ticks} тик.)`}
                            className={`px-1.5 py-0.5 rounded text-[9px] font-medium border whitespace-nowrap ${
                              eff.type === 'buff'
                                ? 'bg-[#0E261A]/90 border-[#22C55E]/55 text-[#4ADE80]'
                                : 'bg-[#2B1216]/90 border-[#EF4444]/55 text-[#FCA5A5]'
                            }`}
                          >
                            {eff.name} ({eff.remaining_ticks})
                          </span>
                        ))}
                      </div>
                    )}
                    <div
                      ref={!inBattleArena ? heroPoseRef : undefined}
                      className=""
                    >
                      <div
                        className={`transition-transform duration-150 ${
                          stageMovement.heroPos.facing === 'left' ? '-scale-x-100' : ''
                        }`}
                      >
                        <PixelHeroSprite
                          classId={hero.class_id}
                          gender={hero.gender}
                          isWalking={walkAnimationsEnabled && stageMovement.heroPos.isMoving}
                          className={`${heroSizeClass} drop-shadow-[0_6px_12px_rgba(0,0,0,0.85)] ${
                            !walkAnimationsEnabled
                              ? ''
                              : stageMovement.heroPos.isMoving
                                ? hasHeroWalkFrames(hero.class_id, hero.gender)
                                  ? ''
                                  : 'animate-bounce [animation-duration:0.42s]'
                                : 'animate-bounce [animation-duration:2.8s]'
                          }`}
                        />
                      </div>
                    </div>
                    <div
                      aria-hidden="true"
                      className="w-12 sm:w-16 h-2.5 rounded-full bg-black/55 blur-[2px] -mt-2.5"
                    />
                  </div>

                  {/* ACTIVE PARTY COMPANIONS */}
                  {visibleStageCompanions.map((comp) => {
                    const pos =
                      stageMovement.companionPositions[comp.npc_id] ?? stageMovement.heroPos;
                    const depthScale = computeDepthScale(pos.y);
                    const zIndex = 100 + Math.round(pos.y * 10);
                    const compNpcDef = world.npcMap[comp.npc_id];
                    const compHpPct = Math.max(
                      0,
                      Math.min(100, Math.round((comp.hp / Math.max(1, comp.max_hp)) * 100))
                    );
                    const isDown = comp.hp <= 0;

                    return (
                      <div
                        key={`stage-comp-${comp.npc_id}`}
                        data-dialogue-speaker={`npc:${comp.npc_id}`}
                        style={{
                          left: `${pos.x}%`,
                          top: `${pos.y}%`,
                          zIndex,
                          transform: `translate(-50%, -100%) scale(${depthScale.toFixed(3)})`,
                          transformOrigin: 'bottom center',
                        }}
                        className="pointer-events-auto absolute flex flex-col items-center gap-0.5 select-none"
                      >
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (compNpcDef) {
                              openNpcDialogue(compNpcDef);
                            } else {
                              openOverlay('party');
                            }
                          }}
                          title={`Спутник «${comp.name}» · Нажмите для разговора`}
                          className="group flex flex-col items-center gap-0.5 cursor-pointer disabled:opacity-60"
                        >
                          {isInPlayerCastle &&
                            !showStageDialogueBox &&
                            castleCompanionStatuses[comp.npc_id] && (
                              <div className="relative mb-1 max-w-[188px] px-2.5 py-1 rounded-lg border border-[#38BDF8]/45 bg-[#0B111C]/92 text-[10px] leading-snug text-[#E2EEF9] text-center shadow-[0_6px_16px_rgba(0,0,0,0.75)]">
                                <span>{castleCompanionStatuses[comp.npc_id]}</span>
                                <span
                                  aria-hidden="true"
                                  className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 rotate-45 border-r border-b border-[#38BDF8]/45 bg-[#0B111C]"
                                />
                              </div>
                            )}
                          <div className="px-2 py-0.5 rounded bg-[#0B0B0E]/88 border border-[#38BDF8]/55 group-hover:border-[#7DD3FC] text-[10px] font-medium text-[#E0F2FE] whitespace-nowrap flex items-center gap-1">
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: comp.class_info.accentHex }}
                            />
                            <span>{comp.name}</span>
                          </div>
                          {/* Compact Companion HP Bar */}
                          <div className="w-16 sm:w-20 h-1.5 rounded-full bg-black/75 border border-white/15 overflow-hidden">
                            <div
                              className={`h-full transition-[width] duration-300 ${
                                isDown ? 'bg-[#6B7280]' : 'bg-[#22C55E]'
                              }`}
                              style={{ width: `${compHpPct}%` }}
                            />
                          </div>
                          <div
                            className={`transition-transform duration-150 ${
                              pos.facing === 'left' ? '-scale-x-100' : ''
                            } ${isDown ? 'opacity-55 grayscale-[55%]' : ''}`}
                          >
                            <PixelNpcSprite
                              spriteKey={comp.sprite_key}
                              name={comp.name}
                              fallbackClassId={comp.class_id}
                              fallbackGender={comp.gender}
                              isWalking={walkAnimationsEnabled && pos.isMoving}
                              className={`${companionSizeClass} drop-shadow-[0_6px_12px_rgba(0,0,0,0.85)] ${
                                walkAnimationsEnabled &&
                                pos.isMoving &&
                                !hasNpcWalkFrames(comp.sprite_key)
                                  ? 'animate-bounce [animation-duration:0.44s]'
                                  : !pos.isMoving
                                    ? 'group-hover:-translate-y-0.5'
                                    : ''
                              }`}
                            />
                          </div>
                          <div
                            aria-hidden="true"
                            className="w-10 sm:w-14 h-2 rounded-full bg-black/50 blur-[2px] -mt-2"
                          />
                        </button>
                      </div>
                    );
                  })}

                  {/* STATIONED NPCs STROLLING INSIDE WALKABLE BOUNDS (PEACEFUL & HOSTILE OVERWORLD) */}
                  {!inBattleArena &&
                    stageNpcs.map((npc) => {
                      const pos = stageMovement.npcPositions[npc.id];
                      if (!pos) return null;
                      const npcClass = resolveCharacterClass(
                        world.getEquipmentByIds(npc.equippedIds)
                      );
                      const isTalkingToNpc = stageDialogueNpc?.id === npc.id;
                      const hasTurnIn = npcHasTurnInQuest(npc.id);
                      const hasNewQuest = npcHasReadyQuest(npc.id);
                      const depthScale = computeDepthScale(pos.y);
                      const entranceIdx = npcEntrance ? npcEntrance.npcIds.indexOf(npc.id) : -1;
                      const isEntering = entranceIdx !== -1;
                      const entranceDelayMs = isEntering ? entranceIdx * 240 : 0;
                      const zIndex = 100 + Math.round(pos.y * 10) + (isEntering ? 60 : 0);

                      return (
                        <button
                          key={npc.id}
                          type="button"
                          data-dialogue-speaker={`npc:${npc.id}`}
                          disabled={isBusy}
                          onClick={(e) => {
                            e.stopPropagation();
                            openNpcDialogue(npc);
                          }}
                          style={{
                            left: `${pos.x}%`,
                            top: `${pos.y}%`,
                            zIndex,
                            transform: `translate(-50%, -100%) scale(${depthScale.toFixed(3)})`,
                            transformOrigin: 'bottom center',
                          }}
                          className="pointer-events-auto absolute flex flex-col items-center gap-0.5 group cursor-pointer disabled:opacity-60 select-none"
                        >
                          <div
                            key={isEntering ? `${npc.id}-enter-${npcEntrance!.key}` : npc.id}
                            style={
                              isEntering
                                ? { animationDelay: `${entranceDelayMs}ms` }
                                : undefined
                            }
                            className={`relative flex flex-col items-center gap-0.5 ${
                              isEntering ? 'npc-stage-enter' : ''
                            }`}
                          >
                            {isEntering && (
                              <span
                                aria-hidden="true"
                                style={{ animationDelay: `${entranceDelayMs}ms` }}
                                className="npc-arrival-aura pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 w-24 h-8 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(251,191,36,0.58)_0%,rgba(212,168,83,0.18)_50%,transparent_75%)]"
                              />
                            )}
                            {/* Snezhok's live comments now live inside the enlarged bottom castle frame */}
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[10px] sm:text-[11px] font-medium whitespace-nowrap transition-colors ${
                                isEntering
                                  ? 'bg-[#261E0F]/95 border-[#FBBF24] text-[#FEF08A] shadow-[0_0_16px_rgba(251,191,36,0.55)]'
                                  : isTalkingToNpc
                                    ? 'bg-[#261E0F]/95 border-[#FBBF24] text-[#FDE68A] shadow-[0_0_12px_rgba(251,191,36,0.35)]'
                                    : 'bg-[#0B0B0E]/88 border-[#D4A853]/55 text-[#F5E0A8] group-hover:border-[#D4A853]'
                              }`}
                            >
                              <span>{npc.name}</span>
                              {hasTurnIn ? (
                                <span
                                  className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#4ADE80] text-[#052E16] text-[10px] font-bold"
                                  title="Активное задание готово к диалогу"
                                >
                                  ?
                                </span>
                              ) : hasNewQuest ? (
                                <span
                                  className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#D4A853] text-[#0B0B0E] text-[10px] font-bold"
                                  title="Есть доступное задание"
                                >
                                  !
                                </span>
                              ) : null}
                            </span>
                            {(() => {
                              const rt = stableNpcRuntime?.[npc.id];
                              if (!rt || rt.mode !== 'in_transit') return null;
                              const destLocId =
                                rt.destination_location_id ?? rt.transit?.to_location_id;
                              const destZoneId =
                                rt.destination_zone_id !== undefined
                                  ? rt.destination_zone_id
                                  : rt.transit?.to_zone_id;
                              if (!destLocId) return null;
                              const destLoc = baseWorld.locationMap[destLocId];
                              const destZone = destZoneId
                                ? destLoc?.zones?.find((z) => z.id === destZoneId)
                                : undefined;
                              const destLabel = destZone?.name ?? destLoc?.name;
                              if (!destLabel) return null;
                              return (
                                <span
                                  title={`Идёт в «${destLabel}»`}
                                  className="px-1.5 py-[1px] rounded bg-[#0B1220]/85 border border-sky-400/35 text-[9px] font-medium text-sky-200 whitespace-nowrap leading-tight"
                                >
                                  → {destLabel}
                                </span>
                              );
                            })()}
                            <div
                              className={`transition-transform duration-150 ${
                                pos.facing === 'left' ? '-scale-x-100' : ''
                              }`}
                            >
                              <PixelNpcSprite
                                spriteKey={npc.spriteKey}
                                name={npc.name}
                                fallbackClassId={npcClass.id}
                                fallbackGender={npc.gender}
                                isWalking={walkAnimationsEnabled && pos.isMoving}
                                className={`${npcSizeClass} drop-shadow-[0_6px_12px_rgba(0,0,0,0.85)] transition-transform ${
                                  walkAnimationsEnabled &&
                                  pos.isMoving &&
                                  !hasNpcWalkFrames(npc.spriteKey)
                                    ? 'animate-bounce [animation-duration:0.46s]'
                                    : pos.isMoving
                                      ? ''
                                      : isTalkingToNpc
                                        ? '-translate-y-1 scale-[1.03]'
                                        : 'group-hover:-translate-y-1'
                                }`}
                              />
                            </div>
                            <div
                              aria-hidden="true"
                              className="w-12 sm:w-16 h-2.5 rounded-full bg-black/50 blur-[2px] -mt-2"
                            />
                          </div>
                        </button>
                      );
                    })}

                  {/* AMBIENT NPCs STROLLING INSIDE WALKABLE BOUNDS */}
                  {!inBattleArena &&
                    stageAmbientNpcs.map((amb) => {
                      const pos = stageMovement.npcPositions[`ambient:${amb.id}`];
                      if (!pos) return null;
                      const isTalking = activeAmbientNpc?.id === amb.id;
                      const depthScale = computeDepthScale(pos.y);
                      const zIndex = 100 + Math.round(pos.y * 10);

                      return (
                        <button
                          key={amb.id}
                          type="button"
                          data-dialogue-speaker={`ambient:${amb.id}`}
                          disabled={isBusy}
                          onClick={(e) => {
                            e.stopPropagation();
                            setStageDialogueNpcId(null);
                            setStageQuestId(null);
                            setStageCompletion(null);
                            setSelectedTavernPatron(null);
                            if (activeAmbientNpc?.id === amb.id) {
                              stopDialogueAudio();
                              setActiveAmbientNpc(null);
                              return;
                            }
                            talkMutation.mutate(
                              { npcId: amb.id, isAmbient: true },
                              {
                                onSuccess: () => {
                                  stopDialogueAudio();
                                  playNpcDialogueOpenSfx('warm');
                                  setActiveAmbientNpc(amb);
                                },
                              }
                            );
                          }}
                          style={{
                            left: `${pos.x}%`,
                            top: `${pos.y}%`,
                            zIndex,
                            transform: `translate(-50%, -100%) scale(${depthScale.toFixed(3)})`,
                            transformOrigin: 'bottom center',
                          }}
                          className="pointer-events-auto absolute flex flex-col items-center gap-0.5 group cursor-pointer disabled:opacity-60 select-none"
                        >
                          <span
                            className={`px-2 py-0.5 rounded bg-[#0B0B0E]/85 border text-[10px] sm:text-[11px] whitespace-nowrap transition-colors ${
                              isTalking
                                ? 'border-[#D4A853] text-[#F5E0A8]'
                                : 'border-white/25 text-[#E5E2DC] group-hover:border-[#D4A853]/70'
                            }`}
                          >
                            {amb.name}
                          </span>
                          <div
                            className={`transition-transform duration-150 ${
                              pos.facing === 'left' ? '-scale-x-100' : ''
                            }`}
                          >
                            <PixelNpcSprite
                              spriteKey={amb.spriteKey}
                              name={amb.name}
                              isWalking={walkAnimationsEnabled && pos.isMoving}
                              className={`w-22 h-22 sm:w-30 sm:h-30 drop-shadow-[0_6px_12px_rgba(0,0,0,0.85)] transition-transform ${
                                walkAnimationsEnabled &&
                                pos.isMoving &&
                                !hasNpcWalkFrames(amb.spriteKey)
                                  ? 'animate-bounce [animation-duration:0.48s]'
                                  : !pos.isMoving
                                    ? 'group-hover:-translate-y-1'
                                    : ''
                              }`}
                            />
                          </div>
                          <div
                            aria-hidden="true"
                            className="w-12 sm:w-14 h-2 rounded-full bg-black/50 blur-[2px] -mt-2"
                          />
                        </button>
                      );
                    })}
                </>
              );
            })()}
          </div>

          {/* Clickable Minimap for Large 2D Scrollable Districts */}
          {scrollableWorld && scrollableCameraView && !boundsEditActive && !showStageDialogueBox && !sceneCamera.isTransitioning && (
            <div
              aria-label={`Миникарта: ${currentLocation.name}`}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;
                const clickX = ((e.clientX - rect.left) / rect.width) * 100;
                const clickY = ((e.clientY - rect.top) / rect.height) * 100;
                setPendingStageAction(null);
                stageMovement.walkHeroTo(clickX, clickY);
              }}
              title="Нажмите на миникарту, чтобы направить героя"
              className="pointer-events-auto absolute bottom-3 right-3 z-[26] w-32 sm:w-44 aspect-video rounded-lg overflow-hidden border border-[#D4A853]/55 bg-[#0B0B0E]/85 shadow-[0_8px_24px_rgba(0,0,0,0.85)] cursor-pointer select-none"
            >
              <img
                src={sceneCamera.backdropUrl}
                alt=""
                draggable={false}
                className="w-full h-full object-cover opacity-85"
                style={{ imageRendering: 'pixelated' }}
              />
              {/* Visible camera viewport frame */}
              <div
                aria-hidden="true"
                style={{
                  left: `${scrollableCameraView.viewportRect.leftPct}%`,
                  top: `${scrollableCameraView.viewportRect.topPct}%`,
                  width: `${scrollableCameraView.viewportRect.widthPct}%`,
                  height: `${scrollableCameraView.viewportRect.heightPct}%`,
                }}
                className="pointer-events-none absolute border border-[#F5E0A8]/85 bg-[#F5E0A8]/10 shadow-[0_0_8px_rgba(212,168,83,0.45)]"
              />
              {/* Landmark dots */}
              {scrollableWorld.landmarks?.map((lm) => (
                <span
                  key={`mm-${lm.id}`}
                  aria-hidden="true"
                  style={{ left: `${lm.x}%`, top: `${lm.y}%`, transform: 'translate(-50%, -50%)' }}
                  className="pointer-events-none absolute w-1.5 h-1.5 rounded-full bg-white/80 shadow-[0_0_4px_rgba(0,0,0,0.9)]"
                />
              ))}
              {/* Hero position marker */}
              <span
                aria-hidden="true"
                style={{
                  left: `${stageMovement.heroPos.x}%`,
                  top: `${stageMovement.heroPos.y}%`,
                  transform: 'translate(-50%, -50%)',
                }}
                className="pointer-events-none absolute w-2.5 h-2.5 rounded-full bg-[#FBBF24] border border-[#0B0B0E] shadow-[0_0_8px_rgba(251,191,36,0.95)]"
              />
              <span className="pointer-events-none absolute top-1 left-1.5 px-1 rounded bg-[#0B0B0E]/75 text-[9px] font-medium text-[#F5E0A8] leading-tight">
                {currentLocation.name}
              </span>
            </div>
          )}

          {/* Mobile Compact Status & Next-Turn Progress Bar (visible below md when outside Battle Arena) */}
          {!inBattleArena && (
            <div className="pointer-events-none md:hidden absolute top-2.5 inset-x-3 z-20 flex flex-col items-center gap-1">
              {currentLocation.type === 'hostile' &&
                !hero.is_sleeping &&
                !hero.is_exhausted &&
                (isCurrentLocationRaidUnlocked ? (
                  <button
                    type="button"
                    disabled={
                      isBusy ||
                      arenaTransition !== 'idle' ||
                      availableRaidEnemies.length === 0
                    }
                    onClick={handleStartRaid}
                    className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#FDBA74]/60 bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#F97316] hover:to-[#FB923C] disabled:opacity-45 text-xs font-semibold text-[#0B0B0E] shadow-[0_6px_20px_rgba(249,115,22,0.45)] cursor-pointer"
                  >
                    <Swords className="w-3.5 h-3.5 shrink-0" />
                    <span>Рейд</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0B0B0E]/86 border border-white/15 text-[11px] text-[#C7C2B8]">
                    <Lock className="w-3 h-3 text-[#D4A853] shrink-0" />
                    <span>
                      {currentLocation.raidRequiredCompletedQuestId ===
                      'newyear_gnomes_07_observatory_finale'
                        ? 'Рейд после новогоднего сюжета'
                        : 'Рейд закрыт'}
                    </span>
                  </div>
                ))}
              {currentLocation.type === 'peaceful' && (
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#0B0B0E]/85 border border-[#D4A853]/35">
                  <span className="text-[10px] font-medium text-[#E5E0D6]">Ход</span>
                  <div className="w-24 h-1.5 rounded-full bg-white/15 overflow-hidden">
                    <IdleTickProgressFill
                      subscribe={subscribeTickProgress}
                      className="h-full transition-[width] duration-200 bg-gradient-to-r from-[#D4A853] to-[#FDE68A]"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* DEDICATED FLAT BATTLE ARENA LAYER (Top 15% HUD / Clean Flat 70% Middle Battleground / Bottom 15% Frame) */}
          <BattleArenaOverlay
            inBattleArena={inBattleArena}
            activeBattleArena={activeBattleArena}
            arenaTransition={arenaTransition}
            isBusy={isBusy}
            hero={hero}
            heroDisplayName={heroDisplayName}
            hpPercent={hpPercent}
            companions={companions}
            activeCombat={activeCombat}
            stageEnemy={stageEnemy}
            subscribeTickProgress={subscribeTickProgress}
            heroCombatPose={heroCombatPose}
            enemyCombatPose={enemyCombatPose}
            heroPoseRef={heroPoseRef}
            enemyPoseRef={enemyPoseRef}
            battleVfxEvents={battleVfxEvents}
            floatingCombatTexts={floatingCombatTexts}
            onLeaveBattleArena={handleLeaveBattleArena}
          />
          </div>
        </div>

        {/* Bottom Vital Bars (HP + Fatigue + XP) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1.5 px-3 sm:px-4 py-2 bg-[#121218] border-t border-white/[0.08]">
          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-[11px] leading-tight">
              <span className="text-[#9A968E]">Здоровье (HP)</span>
              <span className="font-mono tabular-nums text-[#F5F3EE]">
                {hero.hp} / {hero.max_hp}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#EF4444] transition-[width] duration-300"
                style={{ width: `${hpPercent}%` }}
              />
            </div>
          </div>

          {(() => {
            const idleFloorPct = Math.max(0, 100 - fatigueSettings.idle_recovery_cap_pct);
            const idleFloorUnits = Math.floor((hero.max_fatigue * idleFloorPct) / 100);
            const showIdleRecoveryNote =
              fatigueSettings.idle_recovery_per_tick > 0 && fatigueSettings.idle_recovery_cap_pct > 0;
            return (
              <div
                className="space-y-0.5"
                title={
                  showIdleRecoveryNote
                    ? `Простой в городе: −${fatigueSettings.idle_recovery_per_tick}/ход до ${idleFloorPct}% (${idleFloorUnits} ед.)`
                    : undefined
                }
              >
                <div className="flex items-center justify-between gap-2 text-[11px] leading-tight">
                  <span className="inline-flex items-center gap-1 min-w-0 text-[#9A968E]">
                    <Zap className="w-3 h-3 text-[#38BDF8] shrink-0" />
                    <span>Усталость</span>
                    {showIdleRecoveryNote && (
                      <span className="hidden lg:inline truncate text-[10px] text-[#7D7971] font-mono tabular-nums">
                        · простой до {idleFloorPct}%
                      </span>
                    )}
                  </span>
                  <span
                    className={`font-mono tabular-nums shrink-0 ${
                      hero.is_exhausted
                        ? 'text-[#FCA5A5] font-semibold'
                        : fatiguePercent >= 65
                          ? 'text-[#FBBF24]'
                          : 'text-[#F5F3EE]'
                    }`}
                  >
                    {hero.fatigue} / {hero.max_fatigue}
                  </span>
                </div>
                <div className="relative h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-300 ${
                      hero.is_sleeping
                        ? 'bg-[#60A5FA]'
                        : hero.is_exhausted || fatiguePercent >= 90
                          ? 'bg-[#EF4444]'
                          : fatiguePercent >= 65
                            ? 'bg-[#F59E0B]'
                            : 'bg-[#38BDF8]'
                    }`}
                    style={{ width: `${fatiguePercent}%` }}
                  />
                  {fatigueSettings.idle_recovery_per_tick > 0 &&
                    fatigueSettings.idle_recovery_cap_pct > 0 &&
                    fatigueSettings.idle_recovery_cap_pct < 100 && (
                      <div
                        title={`Нижний порог снятия усталости при простое: ${idleFloorPct}%`}
                        className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-[#4ADE80]/80"
                        style={{ left: `${idleFloorPct}%` }}
                      />
                    )}
                </div>
              </div>
            );
          })()}

          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-[11px] leading-tight">
              <span className="text-[#9A968E]">Опыт (Ур. {hero.level})</span>
              <span className="font-mono tabular-nums text-[#F5F3EE]">
                {hero.xp} / {hero.xp_to_next} XP
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#D4A853] transition-[width] duration-300"
                style={{ width: `${xpPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* Live Latest Combat Tick Strip strictly while fighting on the Battle Arena */}
        {inBattleArena && latestCombatLog && (
          <div className="px-3 sm:px-4 py-1.5 bg-[#0D0E13] border-t border-white/[0.07] flex items-center justify-between gap-3 text-xs">
            <p
              className={`min-w-0 truncate ${
                latestCombatLog.kind === 'buff'
                  ? 'text-[#4ADE80]'
                  : latestCombatLog.kind === 'debuff'
                    ? 'text-[#FCA5A5]'
                    : 'text-[#D8D3C8]'
              }`}
              title={latestCombatLog.text}
            >
              {latestCombatLog.text}
            </p>
            {!(isOverlayOpen('quests') && questsJournalTab === 'log') && (
              <button
                type="button"
                onClick={() => {
                  setQuestsJournalTab('log');
                  openOverlay('quests');
                }}
                className="text-[11px] text-[#E5BC6B] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Весь журнал
              </button>
            )}
          </div>
        )}
        {/* WORLD MAP OVERLAY — FITTED STRICTLY INSIDE THE GAME SCREEN BOUNDARIES */}
        {isOverlayOpen('locations') && (
          <WorldMapOverlay
            state={state}
            world={world}
            currentLocation={currentLocation}
            locationsView={locationsView}
            setLocationsView={setLocationsView}
            isBusy={isBusy}
            needsRest={needsRest}
            sleepDurationLabel={sleepDurationLabel}
            onFocus={() => focusOverlay('locations')}
            onClose={() => closeOverlay('locations')}
            onTravel={(locationId) => travelMutation.mutate(locationId)}
            onRest={() => restMutation.mutate()}
            onWake={() => wakeMutation.mutate()}
            onOpenNpcs={() => openOverlay('npcs')}
            onOpenQuests={() => openOverlay('quests')}
          />
        )}

        {/* HERO & COMPANIONS OVERLAY — FITTED STRICTLY INSIDE THE GAME SCREEN BOUNDARIES */}
        {isOverlayOpen('party') && (
          <div
            role="dialog"
            aria-label="Герой и спутники"
            onMouseDown={() => focusOverlay('party')}
            className="absolute inset-0 z-40 flex flex-col bg-[#141419]/60 backdrop-blur-xl overflow-hidden"
          >
            <HeroAndCompanionsPanel
              world={world}
              state={state}
              currentLocationId={currentLocation.id}
              isBusy={isBusy}
              actionsBlockedByFatigue={actionsBlockedByFatigue}
              onClose={() => closeOverlay('party')}
              onEquipHero={(instanceId) => equipMutation.mutate(instanceId)}
              onUnequipHero={(slot) => unequipMutation.mutate(slot)}
              onEquipCompanion={(npcId, instanceId) =>
                equipCompanionMutation.mutate({ npcId, instanceId })
              }
              onUnequipCompanion={(npcId, slot) =>
                unequipCompanionMutation.mutate({ npcId, slot })
              }
              onUseConsumable={(instanceId, targetNpcId) =>
                useConsumableMutation.mutate({ instanceId, targetNpcId })
              }
              onSellItem={(instanceId) => sellMutation.mutate(instanceId)}
              onRecruitCompanion={(npcId) => recruitCompanionMutation.mutate(npcId)}
              onDismissCompanion={(npcId) => dismissCompanionMutation.mutate(npcId)}
              onOpenChronicle={() => {
                setSelectedQuestJournalId('__chronicle__');
                setQuestsJournalTab('quests');
                openOverlay('quests');
              }}
            />
          </div>
        )}

        {/* NPC & SHOP OVERLAY — FITTED STRICTLY INSIDE THE GAME SCREEN BOUNDARIES */}
        {isOverlayOpen('npcs') && (
          <NpcAndShopOverlay
            state={state}
            world={world}
            baseWorld={baseWorld}
            currentLocation={currentLocation}
            displayedZone={displayedZone}
            locationNpcs={locationNpcs}
            companions={companions}
            heroDisplayName={heroDisplayName}
            isBusy={isBusy}
            needsRest={needsRest}
            sleepDurationLabel={sleepDurationLabel}
            actionsBlockedByFatigue={actionsBlockedByFatigue}
            fatigueSettings={fatigueSettings}
            npcCatalogScope={npcCatalogScope}
            setNpcCatalogScope={setNpcCatalogScope}
            selectedNpcId={selectedNpcId}
            setSelectedNpcId={setSelectedNpcId}
            npcShopOverlayOpen={npcShopOverlayOpen}
            setNpcShopOverlayOpen={setNpcShopOverlayOpen}
            showCompletedNpcOverlayQuests={showCompletedNpcOverlayQuests}
            setShowCompletedNpcOverlayQuests={setShowCompletedNpcOverlayQuests}
            expandedNpcHistoryIds={expandedNpcHistoryIds}
            setExpandedNpcHistoryIds={setExpandedNpcHistoryIds}
            npcHistoryMap={npcHistoryMap}
            dedupeNpcHistoryList={dedupeNpcHistoryList}
            nextStoryQuestDef={nextStoryQuestDef}
            stableNpcRuntime={stableNpcRuntime}
            liveNpcRuntime={liveNpcRuntime}
            npcTransitShiftMs={npcTransitShiftMs}
            activeTransitPause={activeTransitPause}
            serverTimeOffsetMs={serverTimeOffsetMs}
            isInPlayerCastle={isInPlayerCastle}
            castleRoomKey={castleRoomKey}
            castleCompanionRooms={castleCompanionRooms}
            equippedBySlot={equippedBySlot}
            previewClassIfEquipped={previewClassIfEquipped}
            npcHasReadyQuest={npcHasReadyQuest}
            npcHasTurnInQuest={npcHasTurnInQuest}
            onFocus={() => focusOverlay('npcs')}
            onClose={() => closeOverlay('npcs')}
            onFocusNpc={(npcId, openDialogue) => handleFocusNpc(npcId, openDialogue)}
            onTravelToNpcLocation={(npcId, locationId) => {
              pendingNpcAfterTravelRef.current = null;
              pendingZoneOnlyNpcIdRef.current = npcId;
              setSelectedNpcId(npcId);
              setNpcShopOverlayOpen(false);
              travelMutation.mutate(locationId);
              closeOverlay('npcs');
              scrollToStage();
            }}
            onTravelToOakshield={() => {
              travelMutation.mutate('oakshield_citadel');
              setNpcShopOverlayOpen(false);
            }}
            onRest={() => restMutation.mutate()}
            onBuyItem={(npcId, templateId) => buyMutation.mutate({ npcId, templateId })}
            onOpenQuestInJournal={(questId) => {
              setSelectedQuestJournalId(questId);
              setQuestsJournalTab('quests');
              openOverlay('quests');
            }}
          />
        )}

        {/* QUESTS & JOURNAL OVERLAY — FITTED STRICTLY INSIDE THE GAME SCREEN BOUNDARIES */}
        {isOverlayOpen('quests') && (
          <QuestsJournalOverlay
            state={state}
            world={world}
            currentLocation={currentLocation}
            heroDisplayName={heroDisplayName}
            isBusy={isBusy}
            actionsBlockedByFatigue={actionsBlockedByFatigue}
            fatigueSettings={fatigueSettings}
            questsJournalTab={questsJournalTab}
            setQuestsJournalTab={setQuestsJournalTab}
            questJournalFilter={questJournalFilter}
            setQuestJournalFilter={setQuestJournalFilter}
            selectedQuestJournalId={selectedQuestJournalId}
            setSelectedQuestJournalId={setSelectedQuestJournalId}
            expandedQuestBlocks={expandedQuestBlocks}
            setExpandedQuestBlocks={setExpandedQuestBlocks}
            talismanStoryQuests={talismanStoryQuests}
            completedStoryCount={completedStoryCount}
            activeStoryQuestDef={activeStoryQuestDef}
            nextStoryQuestDef={nextStoryQuestDef}
            heldTalismanIds={heldTalismanIds}
            vaultedTalismanIds={vaultedTalismanIds}
            npcHistoryMap={npcHistoryMap}
            latestOutcome={latestOutcome}
            latestCompletion={latestCompletion}
            evaluateQuestProgress={evaluateQuestProgress}
            onFocus={() => focusOverlay('quests')}
            onClose={() => closeOverlay('quests')}
            onTravelToLocation={(locationId, focusNpcId) => {
              if (focusNpcId) {
                pendingNpcAfterTravelRef.current = null;
                pendingZoneOnlyNpcIdRef.current = focusNpcId;
                setSelectedNpcId(focusNpcId);
              }
              travelMutation.mutate(locationId);
              closeOverlay('quests');
              scrollToStage();
            }}
            onTalkToNpcAndOpenStage={(npcId) => {
              talkMutation.mutate(
                { npcId, isAmbient: false },
                {
                  onSuccess: () => {
                    handleFocusNpc(npcId, true);
                    closeOverlay('quests');
                    scrollToStage();
                  },
                }
              );
            }}
            onRest={() => restMutation.mutate()}
            onStartQuestSkirmish={(questId) => {
              handleStartQuestSkirmish(questId);
              scrollToStage();
            }}
            onOpenStageDialogueForStage={(questId, targetNpcId) => {
              if (targetNpcId) {
                handleFocusNpc(targetNpcId, true, true);
              } else {
                setStageDialogueNpcId(null);
              }
              setStageQuestId(questId);
              setStageCompletion(null);
              setLatestOutcome(null);
              closeOverlay('quests');
              scrollToStage();
            }}
            onOpenStageDialogueForNpc={(questId, npcId) => {
              handleFocusNpc(npcId, true);
              setStageQuestId(questId);
              setStageCompletion(null);
              closeOverlay('quests');
              scrollToStage();
            }}
            onChooseQuest={(questId, choiceId) =>
              chooseQuestMutation.mutate({ questId, choiceId })
            }
            onAcceptQuest={(questId) => acceptQuestMutation.mutate(questId)}
          />
        )}
        </div>
        )}

        {/* Game HUD Overlay Menu Bar (Attached Flush to Bottom of the Main Game Window) */}
        {!skirmishConfig && (
        <div
          role="toolbar"
          aria-label="Игровые окна поверх сцены"
          className="relative z-10 flex flex-wrap items-center gap-1.5 px-2 sm:px-3 py-2 bg-[#0B0C11] border-t border-[#D4A853]/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
        >
          {(
            [
              ['party', 'Герой и спутники', Shield, 1 + companions.length],
              ['locations', 'Карта мира', MapIcon, null],
              ['npcs', 'NPC и лавка', Users, locationNpcs.length || null],
              ['quests', 'Задания и журнал', ScrollText, state.active_quests.length || null],
            ] as const
          ).map(([id, label, Icon, count]) => {
            const active = isOverlayOpen(id);
            const isFocused = openOverlays[openOverlays.length - 1] === id;
            return (
              <button
                key={
                  id === 'quests' && questButtonPulseKey > 0
                    ? `${id}-pulse-${questButtonPulseKey}`
                    : id
                }
                ref={id === 'quests' ? questsNavButtonRef : undefined}
                type="button"
                aria-pressed={active}
                data-active={active ? (isFocused ? 'focused' : 'open') : 'closed'}
                onClick={() => toggleOverlay(id)}
                className={`relative flex-1 min-w-[120px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs transition-all whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A] ${
                  isFocused
                    ? 'bg-gradient-to-b from-[#F5C96B] to-[#D4A853] border-[#FEF08A] text-[#09090D] font-bold shadow-[0_0_0_1px_rgba(254,240,138,0.45),0_4px_14px_rgba(212,168,83,0.45)] before:content-[""] before:absolute before:top-0 before:inset-x-4 before:h-[2px] before:rounded-b-full before:bg-[#FFFBEB]'
                    : active
                      ? 'bg-[#2C2416] border-[#E5BC6B]/75 text-[#FEF08A] font-semibold shadow-[inset_0_1px_0_rgba(254,240,138,0.2)] hover:bg-[#382E1C] hover:border-[#FEF08A]'
                      : 'bg-[#1D202B] border-white/22 text-[#F3F1EC] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] hover:bg-[#282D3C] hover:border-[#E5BC6B]/70 hover:text-white active:bg-[#303547]'
                } ${id === 'quests' && questButtonPulseKey > 0 ? 'quest-btn-star-hit' : ''}`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isFocused
                      ? 'text-[#09090D]'
                      : active
                        ? 'text-[#FDE68A]'
                        : 'text-[#E5BC6B]'
                  }`}
                />
                <span>{label}</span>
                {id === 'quests' ? (
                  inProgressQuestCount > 0 || readyToTurnInQuestCount > 0 ? (
                    <span
                      title={`В процессе: ${inProgressQuestCount} · Готово к сдаче: ${readyToTurnInQuestCount}`}
                      className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums"
                    >
                      {inProgressQuestCount > 0 && (
                        <span
                          className={
                            isFocused
                              ? 'text-[#09090D]/85 font-semibold'
                              : 'text-[#F5C96B] font-semibold'
                          }
                        >
                          ({inProgressQuestCount})
                        </span>
                      )}
                      {readyToTurnInQuestCount > 0 && (
                        <span
                          className={
                            isFocused
                              ? 'px-1 rounded bg-[#052E16] border border-[#4ADE80]/55 text-[#4ADE80] font-semibold'
                              : 'text-[#4ADE80] font-semibold'
                          }
                        >
                          ({readyToTurnInQuestCount})
                        </span>
                      )}
                    </span>
                  ) : null
                ) : count ? (
                  <span
                    className={`font-mono text-[11px] tabular-nums font-semibold ${
                      isFocused
                        ? 'text-[#09090D]/85'
                        : active
                          ? 'text-[#FDE68A]'
                          : 'text-[#F5C96B]'
                    }`}
                  >
                    ({count})
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        )}
      </section>

      {/* Latest Quest Completion Celebration Card */}
      {latestCompletion && (
        <div className="rounded-2xl border border-[#D4A853]/55 bg-[#1B1914] p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-[#E5BC6B]">Задание выполнено</p>
              <h3 className="font-display text-xl font-semibold text-[#F5F3EE]">
                {latestCompletion.quest_title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setLatestCompletion(null)}
              className="p-1 text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
              aria-label="Закрыть награду"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-sm text-[#D8D3C8] leading-relaxed">
            {latestCompletion.outcome.narrative}
          </p>
          {latestCompletion.outcome.roll !== null && (
            <p className="text-xs font-mono text-[#B8B4AA]">
              Проверка ({RPG_STAT_LABELS[latestCompletion.outcome.stat!]}): d20 (
              {latestCompletion.outcome.roll}) + стат ({latestCompletion.outcome.stat_bonus})
              {latestCompletion.outcome.class_bonus
                ? ` + класс (${latestCompletion.outcome.class_bonus})`
                : ''}{' '}
              = {latestCompletion.outcome.total} против DC {latestCompletion.outcome.dc} ·{' '}
              <strong
                className={
                  latestCompletion.outcome.passed ? 'text-[#4ADE80]' : 'text-[#FCA5A5]'
                }
              >
                {latestCompletion.outcome.passed ? 'Успех' : 'Провал'}
              </strong>
            </p>
          )}
          {latestCompletion.talisman_granted && (() => {
            const tal = getTalismanById(latestCompletion.talisman_granted);
            if (!tal) return null;
            return (
              <div className="rounded-xl border border-[#D4A853]/50 bg-[#231D11] px-3.5 py-2.5 text-xs flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <Flame className="w-4 h-4 shrink-0" style={{ color: tal.accentHex }} />
                <span className="font-semibold" style={{ color: tal.accentHex }}>
                  Получена {tal.name} ({tal.powerName})!
                </span>
                <span className="font-mono text-[#F5E0A8]">{tal.buffSummary}</span>
                <span className="text-[#B8B4AA]">
                  — мощный бафф активен, пока печать при вас!
                </span>
              </div>
            );
          })()}
          {latestCompletion.talisman_submitted && (() => {
            const tal = getTalismanById(latestCompletion.talisman_submitted);
            if (!tal) return null;
            return (
              <div className="rounded-xl border border-[#22C55E]/40 bg-[#102117] px-3.5 py-2.5 text-xs flex flex-wrap items-center gap-x-2 gap-y-1 text-[#BBF7D0]">
                <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" />
                <span>
                  <strong>{tal.name}</strong> сдана в Хранилище ({vaultedTalismanIds.length}/12).
                  Открыта следующая глава «Хроники Двенадцати Печатей»!
                </span>
              </div>
            );
          })()}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-white/10 text-xs sm:text-sm">
            <span className="font-mono text-[#F5F3EE]">+{latestCompletion.xp_gained} XP</span>
            <span className="font-mono text-[#FBBF24]">
              +{latestCompletion.gold_gained} золота
            </span>
            {latestCompletion.site_coins_awarded > 0 && (
              <span className="font-mono font-semibold text-[#4ADE80]">
                +{latestCompletion.site_coins_awarded} Е на баланс сайта
              </span>
            )}
            {latestCompletion.rpg_items_awarded.map((it) => (
              <span key={it.id} className="text-[#60A5FA]">
                RPG: {it.name}
              </span>
            ))}
            {latestCompletion.site_item_awarded && (
              <Link
                to="/shop"
                className="font-semibold text-[#E5BC6B] underline underline-offset-2"
              >
                В инвентарь сайта: {latestCompletion.site_item_awarded.name}
              </Link>
            )}
          </div>
        </div>
      )}




      {/* INVENTORY / SLOT EQUIPMENT PICKER MODAL */}
      {inventoryModalMode && (
        <InventoryPickerModal
          mode={inventoryModalMode}
          setMode={setInventoryModalMode}
          state={state}
          world={world}
          locationNpcs={locationNpcs}
          bagItems={bagItems}
          equippedBySlot={equippedBySlot}
          isBusy={isBusy}
          actionsBlockedByFatigue={actionsBlockedByFatigue}
          previewClassIfEquipped={previewClassIfEquipped}
          onSellItem={(instanceId) => sellMutation.mutate(instanceId)}
          onUseConsumable={(instanceId) => useConsumableMutation.mutate(instanceId)}
          onEquipItem={(instanceId, closeOnSuccess) => {
            equipMutation.mutate(instanceId, {
              onSuccess: () => {
                if (closeOnSuccess) {
                  setInventoryModalMode(null);
                }
              },
            });
          }}
          onUnequipSlot={(slot) => unequipMutation.mutate(slot)}
          onUnequipCompanionSlot={(npcId, slot) =>
            unequipCompanionMutation.mutate({ npcId, slot })
          }
          onOpenMerchantShop={(merchantId) => {
            setSelectedNpcId(merchantId);
            setNpcShopOverlayOpen(true);
            setInventoryModalMode(null);
            openOverlay('npcs');
          }}
        />
      )}

      {/* ADMIN STUDIO MODAL OVERLAY (OPENED FROM HEADER BUTTON, ADMINS ONLY) */}
      {adminModalOpen && isAdmin && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Студия Элдории (Админка)"
          onClick={() => setAdminModalOpen(false)}
          className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-7xl max-h-[92vh] flex flex-col rounded-2xl border border-[#D4A853]/45 bg-[#141419]/65 backdrop-blur-xl shadow-[0_30px_90px_rgba(0,0,0,0.72)] overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-[#0B0C11]/50 border-b border-white/[0.08] shrink-0">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-[#D4A853]" />
                <h3 className="font-display text-lg font-semibold text-[#F5F3EE]">
                  Админка Элдории
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAdminModalOpen(false)}
                className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.08] cursor-pointer"
                aria-label="Закрыть админку"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
              <AdminEldoriaStudioPanel world={baseWorld} />
            </div>
          </div>
        </div>
      )}

      {/* Sewer Keyhole Lockpicking Mini-Game (New Year Quest Chapter 6) */}
      {keyholeMinigameOpen && (
        <SewerKeyholeMinigameOverlay
          onCancel={() => setKeyholeMinigameOpen(false)}
          onUnlocked={() => {
            setKeyholeMinigameOpen(false);
            if (spookyCastleQuestEntry?.stage_id === 'sewer_locked_door_stage') {
              chooseQuestMutation.mutate(
                {
                  questId: 'newyear_gnomes_06_spooky_castle',
                  choiceId: 'unlock_sewer_door_success',
                },
                {
                  onSuccess: () => {
                    setStageQuestId(null);
                    setStageDialogueNpcId(null);
                    handleSelectZone('spooky_castle_foyer');
                  },
                }
              );
            } else {
              handleSelectZone('spooky_castle_foyer');
            }
          }}
        />
      )}

      {/* 8-Second Grand Observatory Camera Flyby Cutscene (New Year Quest Chapter 7) */}
      {observatoryFlybyOpen && (
        <ObservatoryFlybyCutscene
          heroClassId={hero.class_id}
          heroGender={hero.gender}
          onComplete={() => {
            setObservatoryFlybyOpen(false);
            stopDialogueAudio();
            playDialogueSceneSfx();
            setStageDialogueNpcId(null);
            setStageQuestId('newyear_gnomes_07_observatory_finale');
            setStageCompletion(null);
            setLatestOutcome(null);
          }}
        />
      )}

      {/* Second Personality Screen Shake + 10-Second Whiteout Awakening into Aman's Tavern */}
      {whiteoutAwakeningOpen && (
        <WhiteoutAwakeningOverlay
          onWhitePeak={() => {
            setAmanObservatoryGlowing(false);
            chooseQuestMutation.mutate(
              {
                questId: 'newyear_gnomes_07_observatory_finale',
                choiceId: 'trigger_whiteout_awakening',
              },
              {
                onSuccess: () => {
                  setStageQuestId(null);
                  setStageDialogueNpcId(null);
                  setActiveZoneId('tavern');
                  setDisplayedZoneId('tavern');
                },
                onError: () => {
                  setWhiteoutAwakeningOpen(false);
                },
              }
            );
          }}
          onComplete={() => {
            setWhiteoutAwakeningOpen(false);
            stopDialogueAudio();
            playDialogueSceneSfx();
            setActiveZoneId('tavern');
            setDisplayedZoneId('tavern');
            setSelectedNpcId('aman');
            setStageDialogueNpcId('aman');
            setStageQuestId('newyear_gnomes_07_observatory_finale');
            setStageCompletion(null);
            setLatestOutcome(null);
          }}
        />
      )}

      {/* Flying Star VFX: Screen Center -> "Задания и журнал" button when a quest objective completes */}
      {flyingQuestStars.length > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[120] overflow-hidden"
        >
          {flyingQuestStars.map((star) => (
            <React.Fragment key={star.id}>
              <span
                style={{
                  left: `${star.startX}px`,
                  top: `${star.startY}px`,
                  animationDelay: `${star.delayMs}ms`,
                }}
                className="quest-star-burst absolute w-20 h-20 rounded-full border-2 border-[#FDE047]/80 bg-[radial-gradient(circle,rgba(254,240,138,0.65)_0%,rgba(251,191,36,0.2)_50%,transparent_72%)]"
              />
              <span
                style={
                  {
                    left: `${star.startX}px`,
                    top: `${star.startY}px`,
                    animationDelay: `${star.delayMs}ms`,
                    '--star-dx': `${star.dx}px`,
                    '--star-dy': `${star.dy}px`,
                    '--star-mid-x': `${star.midX}px`,
                    '--star-mid-y': `${star.midY}px`,
                  } as React.CSSProperties
                }
                className="quest-star-fly absolute inline-flex items-center justify-center w-11 h-11"
              >
                <svg
                  viewBox="0 0 36 36"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="w-11 h-11"
                >
                  <path
                    d="M18 1.5L22.1 13.9L34.5 18L22.1 22.1L18 34.5L13.9 22.1L1.5 18L13.9 13.9L18 1.5Z"
                    fill="#FEF08A"
                    stroke="#F59E0B"
                    strokeWidth="1.2"
                    strokeLinejoin="round"
                  />
                  <circle cx="18" cy="18" r="3.4" fill="#FFFFFF" />
                </svg>
              </span>
            </React.Fragment>
          ))}
        </div>
      )}

      {isInPlayerCastle && castleModalTab && state && (
        <CastleManagementModal
          activeTab={castleModalTab}
          onChangeTab={setCastleModalTab}
          onClose={() => setCastleModalTab(null)}
          castleState={castleState}
          heroLevel={state.hero.level}
          heroGold={state.hero.gold}
          isHeroSleeping={state.hero.is_sleeping}
          serverClockOffsetMs={serverTimeOffsetMs}
          isStartingBuild={startCastleConstructionMutation.isPending}
          onStartBuild={(roomId) => startCastleConstructionMutation.mutate(roomId)}
          onSyncConstruction={() => {
            if (!syncCastleConstructionMutation.isPending) {
              syncCastleConstructionMutation.mutate();
            }
          }}
          onEnterRoom={(roomId) => handleSelectZone(roomId)}
        />
      )}

      {isInPlayerCastle && castleWelcomeOpen && (
        <CastleWelcomePlaque
          heroName={hero.character_name}
          onDismiss={dismissCastleWelcome}
        />
      )}

      <CastleCozyTransition
        active={castleTransitionActive}
        triggerKey={castleTransitionKey}
        onComplete={() => setCastleTransitionActive(false)}
      />
    </div>
  );
}
