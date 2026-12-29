import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Backpack,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crosshair,
  Flame,
  Heart,
  Keyboard,
  Lock,
  Music,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Wind,
  XCircle,
} from 'lucide-react';
import type {
  EnemyDefinition,
  IdleRpgHeroDTO,
  RpgCompanionDTO,
  RpgInventoryItemDTO,
} from '../../types/idleRpg';
import {
  buildEnemySquadForWave,
  buildPlayerSquadForSkirmish,
  buildRandomSkirmishWaves,
  buildSkirmishConsumableBag,
  getActiveBuffList,
  getActiveDebuffList,
  getEffectivenessFromTypingOutcome,
  getEffectiveTypingConfig,
  getSkillAvailability,
  isUnitExhaustedVulnerable,
  pickEnemyTargetUid,
  planEnemyTurnAction,
  preparePlayersForNextRound,
  resolveEnemyAttackAction,
  resolveEnemySkipTurnAction,
  resolvePlayerAttackAction,
  resolvePlayerSkipTurnAction,
  resolvePlayerUseConsumableAction,
  rollRoundInitiative,
  shouldOfferSkipTurnSkill,
  SKIRMISH_MAX_CONSUMABLES_PER_ROUND,
  SKIRMISH_MAX_CONSUMABLES_PER_TURN,
  SKIRMISH_MAX_ROUNDS,
  type SkirmishConfig,
  type SkirmishConsumableBagEntry,
  type SkirmishCriticalHitEvent,
  type SkirmishFloatingPopup,
  type SkirmishPhase,
  type SkirmishStatsTracker,
  type SkirmishTypingOutcome,
  type SkirmishUnit,
} from '../../idleRpg/skirmishEngine';
import {
  DEFAULT_SANDBOX_SKIRMISH_ARENA,
  getCanonicalSkirmishFormationSlots,
  getSkirmishArenaById,
} from '../../idleRpg/skirmishArenaSpec';
import {
  AMAN_FINAL_BOSS_BGM_TRACK,
  buildSkirmishBgmPlaylist,
  isSkirmishBgmMuted,
  playSkirmishBgmTrack,
  resetSkirmishBgmMuteOverride,
  setSkirmishBgmMuted,
  stopSkirmishBgm,
  type SkirmishBgmTrack,
} from '../../idleRpg/skirmishMusic';
import {
  pickSkirmishPrompt,
  resolveEnemySkirmishSkills,
  resolveUnitSkirmishSkills,
  SKIRMISH_BUFF_CATALOG,
  SKIRMISH_DEBUFF_CATALOG,
  SKIRMISH_SKIP_DEFENSE_SKILL,
  SKIRMISH_SKIP_DEFENSE_SKILL_ID,
  SKIRMISH_SKIP_TURN_RELIEF_PCT,
  SKIRMISH_SKIP_TURN_SKILL,
  SKIRMISH_SKIP_TURN_SKILL_ID,
  SKIRMISH_TYPING_TIER_LABELS,
  type SkirmishSkillDefinition,
} from '../../idleRpg/skirmishSkills';
import {
  playCombatVfxSfx,
  playSkirmishInitiativeRollSfx,
  playSkirmishKeyTickSfx,
  playSkirmishTypingFailSfx,
  playSkirmishTypingSuccessSfx,
} from '../../idleRpg/soundEffects';
import { PixelEnemySprite, PixelHeroSprite, PixelEquipIcon, PixelNpcSprite } from './PixelSprites';
import {
  SkirmishCritCutscene,
  drawNextCritSceneIndex,
  preloadSkirmishCritBackdrops,
} from './SkirmishCritCutscene';
import { SkirmishDieBadge, SkirmishInitiativeDiceModal } from './SkirmishInitiativeDiceModal';
import { SkirmishTutorialModal } from './SkirmishTutorialModal';
import {
  SkirmishVfxOverlay,
  resolveConsumableVfxPlan,
  resolveEnemyAttackVfxPlan,
  resolvePlayerSkillVfxPlan,
  type SkirmishShakeLevel,
  type SkirmishVfxCue,
  type SkirmishVfxPoint,
} from './SkirmishVfxOverlay';

interface ActiveCritCutsceneState {
  sceneIndex: number;
  attacker: SkirmishUnit;
  defender: SkirmishUnit;
  event: SkirmishCriticalHitEvent;
  onFinish: () => void;
}

export interface SkirmishCompletionSummary {
  rounds_cleared: number;
  enemies_defeated: number;
  total_damage_dealt: number;
  turns_played: number;
  typing_attempts: number;
}

interface SkirmishArenaOverlayProps {
  config: SkirmishConfig;
  hero: IdleRpgHeroDTO;
  companions: readonly RpgCompanionDTO[];
  inventory: readonly RpgInventoryItemDTO[];
  allEnemies: readonly EnemyDefinition[];
  /** Admin-only flag for internal testing controls (never enabled for regular players). */
  isAdmin?: boolean;
  onConsumeItem?: (instanceId: string, targetNpcId?: string | null) => Promise<void> | void;
  onComplete?: (outcome: 'victory' | 'defeat', summary: SkirmishCompletionSummary) => Promise<void> | void;
  completionStatus?: 'idle' | 'saving' | 'saved' | 'error';
  completionError?: string | null;
  onRetryComplete?: () => Promise<void> | void;
  onExit: (options?: { force?: boolean }) => Promise<void> | void;
}

interface TypingChallengeState {
  role: 'attack' | 'defense';
  skill: SkirmishSkillDefinition;
  targetText: string;
  typedCount: number;
  startedAt: number;
  deadlineAt: number;
  durationMs: number;
  outcome: SkirmishTypingOutcome;
  wrongKey: string | null;
  isDisoriented: boolean;
  isFocused: boolean;
}

type PlayerMenuFocus = 'target' | 'skill';
type PlayerActionTab = 'skills' | 'items';

const INITIAL_STATS: SkirmishStatsTracker = {
  roundsCleared: 0,
  enemiesDefeated: 0,
  damageDealt: 0,
  damageTaken: 0,
  damageMitigated: 0,
  fatigueSpent: 0,
  itemsUsed: 0,
  typingSuccesses: 0,
  typingFailures: 0,
};

/**
 * Russian ЙЦУКЕН -> English QWERTY mapping so players on RU keyboard layout
 * can type English words without switching layouts (also backed by KeyboardEvent.code).
 */
const RU_TO_EN_CHAR_MAP: Readonly<Record<string, string>> = {
  й: 'q',
  ц: 'w',
  у: 'e',
  к: 'r',
  е: 't',
  н: 'y',
  г: 'u',
  ш: 'i',
  щ: 'o',
  з: 'p',
  ф: 'a',
  ы: 's',
  в: 'd',
  а: 'f',
  п: 'g',
  р: 'h',
  о: 'j',
  л: 'k',
  д: 'l',
  я: 'z',
  ч: 'x',
  с: 'c',
  м: 'v',
  и: 'b',
  т: 'n',
  ь: 'm',
  х: '[',
  ъ: ']',
  ж: ';',
  э: "'",
  б: ',',
  ю: '.',
  ё: '`',
};

function mapCharToLatinKey(rawChar: string): string {
  const lower = rawChar.toLowerCase();
  return RU_TO_EN_CHAR_MAP[lower] ?? lower;
}

function resolveLatinCharFromKeyEvent(e: KeyboardEvent): { char: string; display: string } | null {
  const code = typeof e.code === 'string' ? e.code : '';
  const key = typeof e.key === 'string' ? e.key : '';
  if (code === 'Space') {
    return { char: ' ', display: 'Пробел' };
  }
  if (/^Key[A-Z]$/.test(code)) {
    const latin = code.slice(3).toLowerCase();
    return { char: latin, display: latin };
  }
  if (key.length === 1) {
    const mapped = mapCharToLatinKey(key);
    return {
      char: mapped,
      display: mapped === ' ' ? 'Пробел' : mapped,
    };
  }
  return null;
}

function resolveDigitShortcut(e: KeyboardEvent): number | null {
  const code = typeof e.code === 'string' ? e.code : '';
  const key = typeof e.key === 'string' ? e.key : '';
  if (/^Digit[1-9]$/.test(code)) {
    return Number(code.slice(5));
  }
  const n = Number(key);
  if (Number.isInteger(n) && n >= 1 && n <= 9) {
    return n;
  }
  return null;
}

/**
 * Classic JRPG over-the-shoulder perspective formation (FFX / Dragon Quest HD-2D inspired):
 * - Distant enemies stand along the far perspective horizon (~28-34% Y), slightly smaller.
 * - Player party stands close to the camera in the lower foreground (~75-82% Y), significantly larger.
 */
function getJrpgFormationSlots(
  count: number,
  side: 'player' | 'enemy'
): { x: number; y: number }[] {
  const safeCount = Math.max(1, Math.min(4, count));

  if (side === 'enemy') {
    if (safeCount === 1) return [{ x: 46, y: 31 }];
    if (safeCount === 2) {
      return [
        { x: 35, y: 32 },
        { x: 58, y: 30 },
      ];
    }
    if (safeCount === 3) {
      return [
        { x: 25, y: 34 },
        { x: 46, y: 28 },
        { x: 67, y: 33 },
      ];
    }
    return [
      { x: 20, y: 35 },
      { x: 38, y: 28 },
      { x: 56, y: 28 },
      { x: 74, y: 35 },
    ];
  }

  // Foreground player squad (shifted slightly left-center so right-side skill flyouts & JRPG HUD breathe cleanly)
  if (safeCount === 1) return [{ x: 36, y: 79 }];
  if (safeCount === 2) {
    return [
      { x: 26, y: 80 },
      { x: 52, y: 76 },
    ];
  }
  if (safeCount === 3) {
    return [
      { x: 18, y: 81 },
      { x: 42, y: 76 },
      { x: 64, y: 80 },
    ];
  }
  return [
    { x: 14, y: 82 },
    { x: 33, y: 76 },
    { x: 52, y: 76 },
    { x: 69, y: 82 },
  ];
}

export function SkirmishArenaOverlay({
  config,
  hero,
  companions,
  inventory,
  allEnemies,
  isAdmin = false,
  onConsumeItem,
  onComplete,
  completionStatus = 'idle',
  completionError = null,
  onRetryComplete,
  onExit,
}: SkirmishArenaOverlayProps) {
  const [activeConfig, setActiveConfig] = useState<SkirmishConfig>(config);
  const [roundNumber, setRoundNumber] = useState(1);
  const [units, setUnits] = useState<SkirmishUnit[]>([]);
  const [turnOrderUids, setTurnOrderUids] = useState<string[]>([]);
  const [turnCursor, setTurnCursor] = useState(0);
  const [phase, setPhase] = useState<SkirmishPhase>(
    config.showTutorial ? 'TUTORIAL' : 'ROUND_INIT'
  );
  const [tutorialStepIndex, setTutorialStepIndex] = useState(0);

  const [selectedEnemyUid, setSelectedEnemyUid] = useState<string | null>(null);
  const [selectedAllyUid, setSelectedAllyUid] = useState<string | null>(null);
  const [enemyTargetUid, setEnemyTargetUid] = useState<string | null>(null);
  const recentEnemyTargetsRef = useRef<string[]>([]);
  const [enemyPlannedAttack, setEnemyPlannedAttack] = useState<{
    skill: SkirmishSkillDefinition;
    attackSkillIds: string[];
  } | null>(null);

  // JRPG contextual menu state anchored near the active/defending player unit
  const [actionTab, setActionTab] = useState<PlayerActionTab>('skills');
  const [menuFocus, setMenuFocus] = useState<PlayerMenuFocus>('target');
  const [highlightedSkillIdx, setHighlightedSkillIdx] = useState<number>(0);
  const [hoveredSkillIdx, setHoveredSkillIdx] = useState<number | null>(null);
  const [highlightedItemIdx, setHighlightedItemIdx] = useState<number>(0);
  const [hoveredItemIdx, setHoveredItemIdx] = useState<number | null>(null);
  const [consumableBag, setConsumableBag] = useState<SkirmishConsumableBagEntry[]>([]);
  const [consumablesUsedThisTurn, setConsumablesUsedThisTurn] = useState(0);
  const [consumablesUsedThisRound, setConsumablesUsedThisRound] = useState(0);
  const [isConsumingItem, setIsConsumingItem] = useState(false);
  const isConsumingItemRef = useRef(false);

  const [typingState, setTypingState] = useState<TypingChallengeState | null>(null);
  const [typingRemainingMs, setTypingRemainingMs] = useState(0);
  const [lastPromptText, setLastPromptText] = useState<string | null>(null);

  const [actionLog, setActionLog] = useState<string>('Бросок инициативы...');
  const [popups, setPopups] = useState<SkirmishFloatingPopup[]>([]);
  const [lungeUid, setLungeUid] = useState<string | null>(null);
  const [hitUids, setHitUids] = useState<string[]>([]);
  const [vfxCues, setVfxCues] = useState<SkirmishVfxCue[]>([]);
  const [arenaShake, setArenaShake] = useState<SkirmishShakeLevel>('none');
  const [stats, setStats] = useState<SkirmishStatsTracker>(INITIAL_STATS);
  const [finalOutcome, setFinalOutcome] = useState<'victory' | 'defeat' | null>(null);
  const [activeBgmTrack, setActiveBgmTrack] = useState<SkirmishBgmTrack | null>(null);
  const [bgmMuted, setBgmMuted] = useState<boolean>(() => isSkirmishBgmMuted());
  const [activeCritCutscene, setActiveCritCutscene] = useState<ActiveCritCutsceneState | null>(null);

  const timersRef = useRef<number[]>([]);
  const bgmPlaylistRef = useRef<SkirmishBgmTrack[]>([]);
  const critSceneBagRef = useRef<number[]>([]);
  const pendingPlayersRef = useRef<SkirmishUnit[]>([]);
  const skipTutorialOnReplayRef = useRef(false);
  const completionReportedRef = useRef(false);
  const turnsPlayedRef = useRef(0);
  const battlefieldRef = useRef<HTMLDivElement | null>(null);
  const actionMenuRef = useRef<HTMLDivElement | null>(null);
  const typingInputRef = useRef<HTMLInputElement | null>(null);
  const typingResolvedRef = useRef(false);
  const initDismissedRef = useRef(false);
  const advanceAfterActionRef = useRef<
    (
      nextUnits: SkirmishUnit[],
      currentOrder: string[],
      currentCursor: number,
      prioritizeVictory?: boolean
    ) => void
  >(() => {});
  const [flyoutPlacement, setFlyoutPlacement] = useState<{
    mode: 'right' | 'left' | 'top';
    maxHeight: number;
    maxWidth: number;
  }>({ mode: 'right', maxHeight: 520, maxWidth: 288 });

  const clearScheduledTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    return () => {
      clearScheduledTimers();
      stopSkirmishBgm();
      resetSkirmishBgmMuteOverride();
    };
  }, [clearScheduledTimers]);

  const isAmanFinalBossSkirmish = useMemo(
    () =>
      activeConfig.tutorialQuestId === 'newyear_gnomes_07_observatory_finale' ||
      activeConfig.waves.some((w) =>
        w.enemies.some((e) => e.id === 'aman_third_personality_boss')
      ),
    [activeConfig.tutorialQuestId, activeConfig.waves]
  );

  const handleToggleBgmMute = useCallback(() => {
    if (isAmanFinalBossSkirmish) return;
    setBgmMuted((prev) => {
      const next = !prev;
      setSkirmishBgmMuted(next);
      return next;
    });
  }, [isAmanFinalBossSkirmish]);

  const activeUnitUid = turnOrderUids[turnCursor] ?? null;
  const activeUnit = useMemo(
    () => units.find((u) => u.uid === activeUnitUid) ?? null,
    [units, activeUnitUid]
  );

  const playerUnits = useMemo(() => units.filter((u) => u.side === 'player'), [units]);
  const livingPlayers = useMemo(() => playerUnits.filter((u) => u.hp > 0), [playerUnits]);
  const enemyUnits = useMemo(() => units.filter((u) => u.side === 'enemy'), [units]);
  const livingEnemies = useMemo(() => enemyUnits.filter((u) => u.hp > 0), [enemyUnits]);

  const activeSkirmishArena = useMemo(() => {
    const byId = getSkirmishArenaById(activeConfig.arenaId);
    if (byId) return byId;
    if (!activeConfig.backdropUrl && activeConfig.mode === 'sandbox') {
      return DEFAULT_SANDBOX_SKIRMISH_ARENA;
    }
    return null;
  }, [activeConfig.arenaId, activeConfig.backdropUrl, activeConfig.mode]);

  const resolvedBackdropUrl = activeConfig.backdropUrl ?? activeSkirmishArena?.backdropUrl ?? null;
  const hasIllustratedBackdrop = Boolean(resolvedBackdropUrl);

  const playerSlots = useMemo(
    () =>
      hasIllustratedBackdrop
        ? getCanonicalSkirmishFormationSlots(playerUnits.length, 'player', activeSkirmishArena)
        : getJrpgFormationSlots(playerUnits.length, 'player'),
    [activeSkirmishArena, hasIllustratedBackdrop, playerUnits.length]
  );
  const enemySlots = useMemo(
    () =>
      hasIllustratedBackdrop
        ? getCanonicalSkirmishFormationSlots(enemyUnits.length, 'enemy', activeSkirmishArena)
        : getJrpgFormationSlots(enemyUnits.length, 'enemy'),
    [activeSkirmishArena, enemyUnits.length, hasIllustratedBackdrop]
  );

  const getUnitVfxPoint = useCallback(
    (uid: string, sourceUnits: readonly SkirmishUnit[]): SkirmishVfxPoint => {
      const pList = sourceUnits.filter((u) => u.side === 'player');
      const pIdx = pList.findIndex((u) => u.uid === uid);
      if (pIdx >= 0) {
        const pSlots = hasIllustratedBackdrop
          ? getCanonicalSkirmishFormationSlots(pList.length, 'player', activeSkirmishArena)
          : getJrpgFormationSlots(pList.length, 'player');
        const slot = pSlots[pIdx] ?? { x: 36, y: 79 };
        return { x: slot.x, y: Math.max(8, slot.y - 2.5) };
      }

      const eList = sourceUnits.filter((u) => u.side === 'enemy');
      const eIdx = eList.findIndex((u) => u.uid === uid);
      if (eIdx >= 0) {
        const eSlots = hasIllustratedBackdrop
          ? getCanonicalSkirmishFormationSlots(eList.length, 'enemy', activeSkirmishArena)
          : getJrpgFormationSlots(eList.length, 'enemy');
        const slot = eSlots[eIdx] ?? { x: 46, y: 31 };
        return { x: slot.x, y: Math.min(92, slot.y + 4) };
      }

      return { x: 50, y: 50 };
    },
    [activeSkirmishArena, hasIllustratedBackdrop]
  );

  const triggerVfx = useCallback(
    (cues: readonly SkirmishVfxCue[], shake: SkirmishShakeLevel = 'none') => {
      if (cues.length > 0) {
        const ids = new Set(cues.map((c) => c.id));
        setVfxCues((prev) => [...prev, ...cues]);
        scheduleTimeout(() => {
          setVfxCues((prev) => prev.filter((c) => !ids.has(c.id)));
        }, 1500);
      }
      if (shake !== 'none') {
        setArenaShake('none');
        window.requestAnimationFrame(() => {
          setArenaShake(shake);
        });
        scheduleTimeout(
          () => {
            setArenaShake('none');
          },
          shake === 'heavy' ? 500 : shake === 'medium' ? 400 : 280
        );
      }
    },
    [scheduleTimeout]
  );

  const effectiveSelectedEnemyUid = useMemo(() => {
    if (selectedEnemyUid && livingEnemies.some((e) => e.uid === selectedEnemyUid)) {
      return selectedEnemyUid;
    }
    return livingEnemies[0]?.uid ?? null;
  }, [selectedEnemyUid, livingEnemies]);

  const effectiveSelectedAllyUid = useMemo(() => {
    if (selectedAllyUid && livingPlayers.some((p) => p.uid === selectedAllyUid)) {
      return selectedAllyUid;
    }
    if (activeUnit && activeUnit.side === 'player' && activeUnit.hp > 0) {
      return activeUnit.uid;
    }
    return livingPlayers[0]?.uid ?? null;
  }, [activeUnit, livingPlayers, selectedAllyUid]);

  const totalConsumablesCount = useMemo(
    () => consumableBag.reduce((acc, entry) => acc + entry.quantity, 0),
    [consumableBag]
  );

  const actingDefenderUnit = useMemo(
    () => units.find((u) => u.uid === enemyTargetUid) ?? null,
    [units, enemyTargetUid]
  );

  const activePlayerAttackSkills = useMemo(() => {
    if (!activeUnit || activeUnit.side !== 'player') return [];
    const baseAttackSkills = resolveUnitSkirmishSkills({
      classId: activeUnit.classId,
      level: activeUnit.level,
      equippedItemIds: activeUnit.equippedItemIds,
      equippedItemTags: activeUnit.equippedItemTags,
    }).attackSkills;
    if (shouldOfferSkipTurnSkill(activeUnit, baseAttackSkills)) {
      return [...baseAttackSkills, SKIRMISH_SKIP_TURN_SKILL];
    }
    return baseAttackSkills;
  }, [activeUnit]);

  const activeDefenseSkills = useMemo(() => {
    if (!actingDefenderUnit || actingDefenderUnit.side !== 'player') return [];
    const baseDefenseSkills = resolveUnitSkirmishSkills({
      classId: actingDefenderUnit.classId,
      level: actingDefenderUnit.level,
      equippedItemIds: actingDefenderUnit.equippedItemIds,
      equippedItemTags: actingDefenderUnit.equippedItemTags,
    }).defenseSkills;
    if (shouldOfferSkipTurnSkill(actingDefenderUnit, baseDefenseSkills)) {
      return [...baseDefenseSkills, SKIRMISH_SKIP_DEFENSE_SKILL];
    }
    return baseDefenseSkills;
  }, [actingDefenderUnit]);

  const beginTurnForCursor = useCallback(
    (currentUnits: SkirmishUnit[], orderUids: string[], cursor: number) => {
      const uid = orderUids[cursor];
      const unit = currentUnits.find((u) => u.uid === uid && u.hp > 0);
      if (!unit) return;

      turnsPlayedRef.current += 1;
      setTurnCursor(cursor);
      setTypingState(null);
      setLungeUid(null);
      setHitUids([]);
      setHoveredSkillIdx(null);
      setHoveredItemIdx(null);

      if (unit.side === 'player') {
        setEnemyPlannedAttack(null);
        setActionTab('skills');
        setConsumablesUsedThisTurn(0);
        setSelectedAllyUid(unit.uid);
        setHighlightedItemIdx(0);
        const baseAtkSkills = resolveUnitSkirmishSkills({
          classId: unit.classId,
          level: unit.level,
          equippedItemIds: unit.equippedItemIds,
          equippedItemTags: unit.equippedItemTags,
        }).attackSkills;
        const menuAtkSkills = shouldOfferSkipTurnSkill(unit, baseAtkSkills)
          ? [...baseAtkSkills, SKIRMISH_SKIP_TURN_SKILL]
          : baseAtkSkills;
        const firstReadyIdx = Math.max(
          0,
          menuAtkSkills.findIndex(
            (s) => s.id === SKIRMISH_SKIP_TURN_SKILL_ID || getSkillAvailability(unit, s).available
          )
        );
        setHighlightedSkillIdx(firstReadyIdx);

        const firstLivingEnemy = currentUnits.find((u) => u.side === 'enemy' && u.hp > 0);
        setSelectedEnemyUid((prev) =>
          prev && currentUnits.some((u) => u.side === 'enemy' && u.uid === prev && u.hp > 0)
            ? prev
            : firstLivingEnemy?.uid ?? null
        );
        setEnemyTargetUid(null);
        setMenuFocus('target');
        if (
          typeof document !== 'undefined' &&
          document.activeElement instanceof HTMLElement &&
          document.activeElement !== typingInputRef.current
        ) {
          document.activeElement.blur();
        }
        setPhase('PLAYER_SELECT');
        setActionLog(
          `Ход ${unit.name}: выберите цель и навык атаки, или откройте «Припасы» (I) для лечения и баффов.`
        );
      } else {
        // Symmetric enemy turn: check fatigue/cooldowns for enemy's unlocked skills
        const plan = planEnemyTurnAction(unit);
        if (plan.kind === 'skip_turn') {
          setEnemyTargetUid(null);
          setEnemyPlannedAttack(null);
          setPhase('RESOLVE_ACTION');
          setActionLog(`${unit.name} слишком устал для атаки и переводит дыхание...`);
          scheduleTimeout(() => {
            const skipRes = resolveEnemySkipTurnAction({
              enemy: unit,
              units: currentUnits,
              attackSkillIds: plan.attackSkillIds,
            });
            setUnits(skipRes.updatedUnits);
            setActionLog(skipRes.summary.logText);
            setPopups(skipRes.summary.popups);
            const enemyPos = getUnitVfxPoint(unit.uid, currentUnits);
            triggerVfx(
              [
                {
                  id: `enemy-rest-${unit.uid}-${Date.now()}`,
                  kind: 'aura_rest',
                  tone: 'frost',
                  from: enemyPos,
                  to: enemyPos,
                  intensity: 0.9,
                  targetDepth: 'far',
                },
              ],
              'none'
            );
            playSkirmishKeyTickSfx(3);

            scheduleTimeout(() => {
              setPopups([]);
              advanceAfterActionRef.current(skipRes.updatedUnits, orderUids, cursor);
            }, 900);
          }, 420);
          return;
        }

        const chosenTargetUid = pickEnemyTargetUid(currentUnits, recentEnemyTargetsRef.current);
        if (chosenTargetUid) {
          recentEnemyTargetsRef.current = [...recentEnemyTargetsRef.current.slice(-11), chosenTargetUid];
        }
        const chosenTarget = currentUnits.find((u) => u.uid === chosenTargetUid);
        const baseDefSkills = chosenTarget
          ? resolveUnitSkirmishSkills({
              classId: chosenTarget.classId,
              level: chosenTarget.level,
              equippedItemIds: chosenTarget.equippedItemIds,
              equippedItemTags: chosenTarget.equippedItemTags,
            }).defenseSkills
          : [];
        const menuDefSkills =
          chosenTarget && shouldOfferSkipTurnSkill(chosenTarget, baseDefSkills)
            ? [...baseDefSkills, SKIRMISH_SKIP_DEFENSE_SKILL]
            : baseDefSkills;
        const firstReadyDefIdx = chosenTarget
          ? Math.max(
              0,
              menuDefSkills.findIndex(
                (s) =>
                  s.id === SKIRMISH_SKIP_DEFENSE_SKILL_ID ||
                  getSkillAvailability(chosenTarget, s).available
              )
            )
          : 0;

        setEnemyPlannedAttack({ skill: plan.skill, attackSkillIds: plan.attackSkillIds });
        setEnemyTargetUid(chosenTargetUid);
        setMenuFocus('skill');
        setPhase('ENEMY_INTENT');
        setActionLog(
          `${unit.name} готовит «${plan.skill.name}» по ${chosenTarget?.name ?? 'отряду'} — приготовьтесь к защите!`
        );
        scheduleTimeout(() => {
          setPhase('DEFENSE_SELECT');
          setHighlightedSkillIdx(firstReadyDefIdx);
          setHoveredSkillIdx(null);
          setActionLog(
            `${unit.name} применяет «${plan.skill.name}» по ${chosenTarget?.name ?? 'бойцу'}! Выберите защиту (↑↓, Enter).`
          );
        }, 640);
      }
    },
    [getUnitVfxPoint, scheduleTimeout, triggerVfx]
  );

  const handleDismissInitiative = useCallback(() => {
    if (initDismissedRef.current) return;
    if (turnOrderUids.length === 0 || units.length === 0) return;
    initDismissedRef.current = true;
    clearScheduledTimers();
    beginTurnForCursor(units, turnOrderUids, 0);
  }, [beginTurnForCursor, clearScheduledTimers, turnOrderUids, units]);

  const startRound = useCallback(
    (roundIdx: number, survivingPlayers: SkirmishUnit[], cfg: SkirmishConfig) => {
      clearScheduledTimers();
      initDismissedRef.current = false;
      const wave = cfg.waves[roundIdx - 1];
      if (!wave) return;

      const waveEnemies = buildEnemySquadForWave(wave, cfg.mode);
      const combined = [...survivingPlayers, ...waveEnemies];
      const { updatedUnits, turnOrderUids: nextOrder } = rollRoundInitiative(combined);

      setRoundNumber(roundIdx);
      setConsumablesUsedThisTurn(0);
      setConsumablesUsedThisRound(0);
      setUnits(updatedUnits);
      setTurnOrderUids(nextOrder);
      setTurnCursor(0);
      setSelectedEnemyUid(waveEnemies[0]?.uid ?? null);
      setEnemyTargetUid(null);
      recentEnemyTargetsRef.current = [];
      setEnemyPlannedAttack(null);
      setTypingState(null);
      setPopups([]);
      setLungeUid(null);
      setHitUids([]);
      setVfxCues([]);
      setArenaShake('none');
      setHighlightedSkillIdx(0);
      setHoveredSkillIdx(null);
      setMenuFocus('target');
      setPhase('ROUND_INIT');
      setActionLog(`Раунд ${roundIdx} из ${cfg.maxRounds}: бросок кубиков инициативы...`);
      playSkirmishInitiativeRollSfx();

      const dedicatedBossTrack =
        cfg.customBgmTrack ??
        (cfg.waves.some((w) => w.enemies.some((e) => e.id === 'aman_third_personality_boss'))
          ? AMAN_FINAL_BOSS_BGM_TRACK
          : null);
      if (dedicatedBossTrack) {
        bgmPlaylistRef.current = Array.from(
          { length: Math.max(1, cfg.maxRounds) },
          () => dedicatedBossTrack
        );
      } else if (bgmPlaylistRef.current.length < cfg.maxRounds) {
        bgmPlaylistRef.current = buildSkirmishBgmPlaylist(cfg.maxRounds);
      }
      const roundTrack = bgmPlaylistRef.current[roundIdx - 1] ?? null;
      setActiveBgmTrack(roundTrack);
      playSkirmishBgmTrack(roundTrack);

      // Safety fallback in case modal timer is interrupted
      scheduleTimeout(() => {
        if (!initDismissedRef.current && nextOrder.length > 0) {
          initDismissedRef.current = true;
          beginTurnForCursor(updatedUnits, nextOrder, 0);
        }
      }, 4800);
    },
    [beginTurnForCursor, clearScheduledTimers, scheduleTimeout]
  );

  const handleStartFromTutorial = useCallback(() => {
    const squad = activeConfig.resetFatigueToZero
      ? pendingPlayersRef.current.map((u) => ({ ...u, fatigue: 0 }))
      : pendingPlayersRef.current;
    if (squad.length === 0) return;
    startRound(1, squad, activeConfig);
  }, [activeConfig, startRound]);

  // Initialize skirmish when activeConfig changes
  useEffect(() => {
    clearScheduledTimers();
    stopSkirmishBgm();
    preloadSkirmishCritBackdrops();
    const dedicatedTrack =
      activeConfig.customBgmTrack ??
      (activeConfig.waves.some((w) =>
        w.enemies.some((e) => e.id === 'aman_third_personality_boss')
      )
        ? AMAN_FINAL_BOSS_BGM_TRACK
        : null);
    bgmPlaylistRef.current = dedicatedTrack
      ? Array.from({ length: Math.max(1, activeConfig.maxRounds) }, () => dedicatedTrack)
      : buildSkirmishBgmPlaylist(activeConfig.maxRounds);
    setActiveBgmTrack(null);
    setActiveCritCutscene(null);

    const initialPlayers = buildPlayerSquadForSkirmish(
      hero,
      companions,
      inventory,
      activeConfig.mode,
      { resetFatigueToZero: activeConfig.resetFatigueToZero }
    );
    const initialBag = buildSkirmishConsumableBag(inventory, activeConfig.mode);
    pendingPlayersRef.current = initialPlayers;
    completionReportedRef.current = false;
    turnsPlayedRef.current = 0;
    setConsumableBag(initialBag);
    setStats(INITIAL_STATS);
    setFinalOutcome(null);

    const shouldShowTutorial = Boolean(activeConfig.showTutorial && !skipTutorialOnReplayRef.current);
    skipTutorialOnReplayRef.current = false;

    if (shouldShowTutorial) {
      const firstWave = activeConfig.waves[0];
      const previewEnemies = firstWave ? buildEnemySquadForWave(firstWave, activeConfig.mode) : [];
      setRoundNumber(1);
      setUnits([...initialPlayers, ...previewEnemies]);
      setTurnOrderUids([]);
      setTurnCursor(0);
      setSelectedEnemyUid(previewEnemies[0]?.uid ?? null);
      setTutorialStepIndex(0);
      setPhase('TUTORIAL');
      setActionLog('Инструктаж Aman перед первой стычкой: ознакомьтесь с правилами.');
      return;
    }

    startRound(1, initialPlayers, activeConfig);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConfig]);

  // Report victory / defeat to parent once per run
  useEffect(() => {
    if (phase === 'SUMMARY' && finalOutcome && !completionReportedRef.current) {
      completionReportedRef.current = true;
      onComplete?.(finalOutcome, {
        rounds_cleared: stats.roundsCleared,
        enemies_defeated: stats.enemiesDefeated,
        total_damage_dealt: stats.damageDealt,
        turns_played: Math.max(turnsPlayedRef.current, stats.roundsCleared),
        typing_attempts: stats.typingSuccesses + stats.typingFailures,
      });
    }
  }, [finalOutcome, onComplete, phase, stats]);

  const advanceAfterAction = useCallback(
    (
      nextUnits: SkirmishUnit[],
      currentOrder: string[],
      currentCursor: number,
      prioritizeVictory = false
    ) => {
      const aliveEnemies = nextUnits.filter((u) => u.side === 'enemy' && u.hp > 0);
      const alivePlayers = nextUnits.filter((u) => u.side === 'player' && u.hp > 0);

      const handleEnemiesCleared = () => {
        setStats((prev) => ({ ...prev, roundsCleared: roundNumber }));
        triggerVfx(
          [
            {
              id: `victory-rays-${roundNumber}-${Date.now()}`,
              kind: 'victory_rays',
              tone: 'gold',
              from: { x: 50, y: 50 },
              to: { x: 50, y: 50 },
              intensity: roundNumber >= activeConfig.maxRounds ? 1.25 : 0.95,
              targetDepth: 'near',
            },
          ],
          'none'
        );
        if (roundNumber >= activeConfig.maxRounds) {
          stopSkirmishBgm();
          setFinalOutcome('victory');
          setPhase('SUMMARY');
          setActionLog('Победа! Все вражеские отряды повержены.');
          playCombatVfxSfx('victory_burst', true);
          return;
        }

        const nextRound = roundNumber + 1;
        setPhase('ROUND_TRANSITION');
        setActionLog(
          `Раунд ${roundNumber}/${activeConfig.maxRounds} зачищен! Здоровье +50%, усталость −50%, перезарядка навыков сброшена.`
        );
        playCombatVfxSfx('victory_burst', false);

        scheduleTimeout(() => {
          const playersOnly = preparePlayersForNextRound(
            nextUnits.filter((u) => u.side === 'player')
          );
          startRound(nextRound, playersOnly, activeConfig);
        }, 1450);
      };

      if (prioritizeVictory && aliveEnemies.length === 0) {
        handleEnemiesCleared();
        return;
      }

      if (alivePlayers.length === 0) {
        stopSkirmishBgm();
        setFinalOutcome('defeat');
        setPhase('SUMMARY');
        setActionLog('Отряд потерпел поражение в стычке.');
        return;
      }

      if (aliveEnemies.length === 0) {
        handleEnemiesCleared();
        return;
      }

      const len = currentOrder.length;
      if (len === 0) return;

      for (let step = 1; step <= len; step += 1) {
        const nextIdx = (currentCursor + step) % len;
        const candidateUid = currentOrder[nextIdx];
        const candidate = nextUnits.find((u) => u.uid === candidateUid && u.hp > 0);
        if (candidate) {
          beginTurnForCursor(nextUnits, currentOrder, nextIdx);
          return;
        }
      }
    },
    [activeConfig, beginTurnForCursor, roundNumber, scheduleTimeout, startRound, triggerVfx]
  );

  advanceAfterActionRef.current = advanceAfterAction;

  const finalizeTypingAndResolve = useCallback(
    (challenge: TypingChallengeState, outcome: Exclude<SkirmishTypingOutcome, 'pending'>) => {
      const effectiveness = getEffectivenessFromTypingOutcome(outcome);

      setStats((prev) => ({
        ...prev,
        typingSuccesses: prev.typingSuccesses + (outcome === 'success' ? 1 : 0),
        typingFailures: prev.typingFailures + (outcome !== 'success' ? 1 : 0),
      }));

      if (outcome === 'success') {
        playSkirmishTypingSuccessSfx();
      } else {
        playSkirmishTypingFailSfx();
      }

      const delayBeforeImpact = outcome === 'success' ? 240 : 480;

      const remainingFraction =
        challenge.durationMs > 0
          ? Math.max(0, (challenge.deadlineAt - performance.now()) / challenge.durationMs)
          : 0;
      const fastTypingCritBonus =
        outcome === 'success' && remainingFraction >= 0.35 ? 12 : 0;

      scheduleTimeout(() => {
        if (!activeUnit) return;

        setTypingState(null);

        if (challenge.role === 'attack') {
          const targetUid = effectiveSelectedEnemyUid ?? livingEnemies[0]?.uid ?? '';
          const sameCategorySkillIds = resolveUnitSkirmishSkills({
            classId: activeUnit.classId,
            level: activeUnit.level,
            equippedItemIds: activeUnit.equippedItemIds,
            equippedItemTags: activeUnit.equippedItemTags,
          }).attackSkills.map((s) => s.id);
          const result = resolvePlayerAttackAction({
            attacker: activeUnit,
            primaryTargetUid: targetUid,
            units,
            skill: challenge.skill,
            sameCategorySkillIds,
            effectiveness,
            typingOutcome: outcome,
            bonusCritChancePct: fastTypingCritBonus,
          });

          const applyPlayerAttackResolution = (fromCutscene: boolean) => {
            setPhase('RESOLVE_ACTION');
            setUnits(result.updatedUnits);
            setActionLog(result.summary.logText);
            setPopups(result.summary.popups);
            setLungeUid(fromCutscene ? null : result.summary.actingUid);
            setHitUids(result.summary.affectedUids);

            const attackerPos = getUnitVfxPoint(activeUnit.uid, units);
            const primaryTargetPos = getUnitVfxPoint(targetUid, units);
            const secondaryTargetPositions = result.summary.affectedUids
              .filter((uid) => uid !== targetUid)
              .map((uid) => getUnitVfxPoint(uid, units));
            const vfxPlan = resolvePlayerSkillVfxPlan({
              attacker: activeUnit,
              skill: challenge.skill,
              from: attackerPos,
              primaryTarget: primaryTargetPos,
              secondaryTargets: secondaryTargetPositions,
              succeeded: outcome === 'success',
              popups: result.summary.popups,
              primaryTargetUid: targetUid,
            });
            triggerVfx(vfxPlan.cues, fromCutscene ? 'heavy' : vfxPlan.shake);
            if (!fromCutscene) {
              playCombatVfxSfx(result.summary.sfxKind, outcome === 'success');
            }

            setStats((prev) => ({
              ...prev,
              damageDealt: prev.damageDealt + result.totalDamageDealt,
              damageTaken: prev.damageTaken + result.damageTaken,
              enemiesDefeated: prev.enemiesDefeated + result.newlyDefeatedCount,
              fatigueSpent: prev.fatigueSpent + result.fatigueGained,
            }));

            scheduleTimeout(
              () => {
                setLungeUid(null);
                setHitUids([]);
                setPopups([]);
                advanceAfterAction(result.updatedUnits, turnOrderUids, turnCursor, true);
              },
              fromCutscene ? 640 : 960
            );
          };

          const critEvent = result.summary.criticalHit;
          const critDefender = critEvent
            ? units.find((u) => u.uid === critEvent.defenderUid) ?? null
            : null;
          if (critEvent && critDefender) {
            setActionLog(result.summary.logText);
            setPhase('CRIT_CUTSCENE');
            setActiveCritCutscene({
              sceneIndex: drawNextCritSceneIndex(critSceneBagRef.current),
              attacker: activeUnit,
              defender: critDefender,
              event: critEvent,
              onFinish: () => {
                setActiveCritCutscene(null);
                applyPlayerAttackResolution(true);
              },
            });
          } else {
            applyPlayerAttackResolution(false);
          }
        } else {
          const defenderUid = enemyTargetUid ?? '';
          const defender = units.find((u) => u.uid === defenderUid);
          const regularDefenseSkills = defender
            ? resolveUnitSkirmishSkills({
                classId: defender.classId,
                level: defender.level,
                equippedItemIds: defender.equippedItemIds,
                equippedItemTags: defender.equippedItemTags,
              }).defenseSkills
            : [];
          const sameCategorySkillIds = regularDefenseSkills.map((s) => s.id);
          const fallbackEnemySkills = resolveEnemySkirmishSkills(
            activeUnit.level,
            activeUnit.isBoss,
            activeUnit.enemySkillCount
          );
          const enemySkill = enemyPlannedAttack?.skill ?? fallbackEnemySkills.attackSkills[0];
          const enemyAttackSkillIds =
            enemyPlannedAttack?.attackSkillIds ?? fallbackEnemySkills.attackSkills.map((s) => s.id);

          const result = resolveEnemyAttackAction({
            attacker: activeUnit,
            enemySkill,
            enemyAttackSkillIds,
            defenderUid,
            units,
            defenseSkill: challenge.skill,
            sameCategorySkillIds,
            regularDefenseSkills,
            effectiveness,
            typingOutcome: outcome,
          });

          const applyEnemyAttackResolution = (fromCutscene: boolean) => {
            setPhase('RESOLVE_ACTION');
            setUnits(result.updatedUnits);
            setActionLog(result.summary.logText);
            setPopups(result.summary.popups);
            setLungeUid(fromCutscene ? null : result.summary.actingUid);
            setHitUids(result.summary.affectedUids);

            const enemyPos = getUnitVfxPoint(activeUnit.uid, units);
            const defenderPos = getUnitVfxPoint(defenderUid, units);
            const splashTargetPositions = result.summary.affectedUids
              .filter((uid) => uid !== defenderUid && uid !== activeUnit.uid)
              .map((uid) => getUnitVfxPoint(uid, units));
            const enemyVfxPlan = resolveEnemyAttackVfxPlan({
              attacker: activeUnit,
              enemySkill,
              defenseSkill: challenge.skill,
              from: enemyPos,
              defenderPos,
              splashTargets: splashTargetPositions,
              popups: result.summary.popups,
              damageMitigated: result.damageMitigated,
              counterDamageDealt: result.counterDamageDealt,
              typingSucceeded: outcome === 'success',
            });
            triggerVfx(enemyVfxPlan.cues, fromCutscene ? 'heavy' : enemyVfxPlan.shake);
            if (!fromCutscene) {
              playCombatVfxSfx(result.summary.sfxKind, outcome === 'success');
            }

            setStats((prev) => ({
              ...prev,
              damageTaken: prev.damageTaken + result.damageTaken,
              damageMitigated: prev.damageMitigated + result.damageMitigated,
              damageDealt: prev.damageDealt + result.counterDamageDealt,
              enemiesDefeated: prev.enemiesDefeated + result.newlyDefeatedEnemies,
              fatigueSpent: prev.fatigueSpent + result.fatigueGained,
            }));

            scheduleTimeout(
              () => {
                setLungeUid(null);
                setHitUids([]);
                setPopups([]);
                advanceAfterAction(result.updatedUnits, turnOrderUids, turnCursor);
              },
              fromCutscene ? 640 : 980
            );
          };

          const critEvent = result.summary.criticalHit;
          if (critEvent && defender) {
            setActionLog(result.summary.logText);
            setPhase('CRIT_CUTSCENE');
            setActiveCritCutscene({
              sceneIndex: drawNextCritSceneIndex(critSceneBagRef.current),
              attacker: activeUnit,
              defender,
              event: critEvent,
              onFinish: () => {
                setActiveCritCutscene(null);
                applyEnemyAttackResolution(true);
              },
            });
          } else {
            applyEnemyAttackResolution(false);
          }
        }
      }, delayBeforeImpact);
    },
    [
      activeUnit,
      advanceAfterAction,
      effectiveSelectedEnemyUid,
      enemyPlannedAttack,
      enemyTargetUid,
      getUnitVfxPoint,
      livingEnemies,
      scheduleTimeout,
      triggerVfx,
      turnCursor,
      turnOrderUids,
      units,
    ]
  );

  const startTypingChallenge = useCallback(
    (skill: SkirmishSkillDefinition, role: 'attack' | 'defense', ownerUnit: SkirmishUnit) => {
      const typingCfg = getEffectiveTypingConfig(ownerUnit, skill);
      const prompt = pickSkirmishPrompt(typingCfg.tier, lastPromptText);
      const now = performance.now();
      typingResolvedRef.current = false;
      setLastPromptText(prompt);
      setTypingRemainingMs(typingCfg.timerMs);
      setTypingState({
        role,
        skill,
        targetText: prompt,
        typedCount: 0,
        startedAt: now,
        deadlineAt: now + typingCfg.timerMs,
        durationMs: typingCfg.timerMs,
        outcome: 'pending',
        wrongKey: null,
        isDisoriented: typingCfg.isDisoriented,
        isFocused: typingCfg.isFocused,
      });
      setPhase('TYPING_CHALLENGE');
      setActionLog(
        typingCfg.isFocused
          ? `Ясный ум (+25% времени)! Введите слово для «${skill.name}» без ошибок.`
          : typingCfg.isDisoriented
            ? `Дезориентация! Введите усложнённую фразу для «${skill.name}» (время -25%).`
            : `Введите английское слово для «${skill.name}» без ошибок (раскладка EN или RU учитывается автоматически).`
      );
      scheduleTimeout(() => {
        typingInputRef.current?.focus();
      }, 20);
    },
    [lastPromptText, scheduleTimeout]
  );

  const executeSkipTurn = useCallback(
    (ownerUnit: SkirmishUnit) => {
      const attackSkillIds = resolveUnitSkirmishSkills({
        classId: ownerUnit.classId,
        level: ownerUnit.level,
        equippedItemIds: ownerUnit.equippedItemIds,
        equippedItemTags: ownerUnit.equippedItemTags,
      }).attackSkills.map((s) => s.id);

      const result = resolvePlayerSkipTurnAction({
        unit: ownerUnit,
        units,
        attackSkillIds,
      });

      setPhase('RESOLVE_ACTION');
      setTypingState(null);
      setUnits(result.updatedUnits);
      setActionLog(result.summary.logText);
      setPopups(result.summary.popups);
      setLungeUid(null);
      setHitUids([]);
      const ownerPos = getUnitVfxPoint(ownerUnit.uid, units);
      triggerVfx(
        [
          {
            id: `player-rest-${ownerUnit.uid}-${Date.now()}`,
            kind: 'aura_rest',
            tone: 'frost',
            from: ownerPos,
            to: ownerPos,
            intensity: 1.0,
            targetDepth: 'near',
          },
        ],
        'none'
      );
      playSkirmishTypingSuccessSfx();

      scheduleTimeout(() => {
        setPopups([]);
        advanceAfterAction(result.updatedUnits, turnOrderUids, turnCursor);
      }, 780);
    },
    [advanceAfterAction, getUnitVfxPoint, scheduleTimeout, triggerVfx, turnCursor, turnOrderUids, units]
  );

  const turnConsumableLimitReached = consumablesUsedThisTurn >= SKIRMISH_MAX_CONSUMABLES_PER_TURN;
  const roundConsumableLimitReached =
    consumablesUsedThisRound >= SKIRMISH_MAX_CONSUMABLES_PER_ROUND;
  const canUseConsumableNow = !turnConsumableLimitReached && !roundConsumableLimitReached;

  const heroLevel = hero.level;

  const executeUseConsumable = useCallback(
    async (entry: SkirmishConsumableBagEntry, actorUnit: SkirmishUnit | null) => {
      if (!actorUnit || entry.quantity <= 0 || isConsumingItemRef.current) return;
      if (entry.template.levelReq > heroLevel) {
        setActionLog(
          `Расходник «${entry.template.name}» требует ${entry.template.levelReq} ур. героя (сейчас ${heroLevel} ур.).`
        );
        return;
      }
      if (consumablesUsedThisRound >= SKIRMISH_MAX_CONSUMABLES_PER_ROUND) {
        setActionLog(
          `Лимит расходников за раунд исчерпан (${SKIRMISH_MAX_CONSUMABLES_PER_ROUND}/${SKIRMISH_MAX_CONSUMABLES_PER_ROUND}).`
        );
        return;
      }
      if (consumablesUsedThisTurn >= SKIRMISH_MAX_CONSUMABLES_PER_TURN) {
        setActionLog(
          `За этот ход уже использован расходник (${SKIRMISH_MAX_CONSUMABLES_PER_TURN}/${SKIRMISH_MAX_CONSUMABLES_PER_TURN}). Выберите навык атаки.`
        );
        return;
      }

      const targetUid = effectiveSelectedAllyUid ?? actorUnit.uid;
      const usedInstanceId = entry.instanceIds[0] ?? null;

      // In world mode, await backend confirmation before mutating local skirmish state
      if (
        activeConfig.mode === 'world' &&
        !entry.isSandboxSample &&
        usedInstanceId &&
        onConsumeItem
      ) {
        const targetNpcId = targetUid.startsWith('comp_') ? targetUid.slice(5) : null;
        isConsumingItemRef.current = true;
        setIsConsumingItem(true);
        try {
          await onConsumeItem(usedInstanceId, targetNpcId);
        } catch (err) {
          const message =
            err instanceof Error && err.message
              ? err.message
              : 'Не удалось применить расходник.';
          setActionLog(`Не удалось применить «${entry.template.name}»: ${message}`);
          return;
        } finally {
          isConsumingItemRef.current = false;
          setIsConsumingItem(false);
        }
      }

      // Update local skirmish bag only after backend confirmation (or immediately in sandbox)
      setConsumableBag((prev) =>
        prev
          .map((item) =>
            item.templateId === entry.templateId
              ? {
                  ...item,
                  quantity: Math.max(0, item.quantity - 1),
                  instanceIds: item.instanceIds.slice(1),
                }
              : item
          )
          .filter((item) => item.quantity > 0)
      );

      const result = resolvePlayerUseConsumableAction({
        actor: actorUnit,
        targetUid,
        units,
        consumable: entry.template,
      });

      const nextTurnCount = consumablesUsedThisTurn + 1;
      const nextRoundCount = consumablesUsedThisRound + 1;
      setConsumablesUsedThisTurn(nextTurnCount);
      setConsumablesUsedThisRound(nextRoundCount);

      setUnits(result.updatedUnits);
      setPopups(result.summary.popups);
      setActionLog(
        `${result.summary.logText} Ход не потрачен — выберите атаку (расходники: ${nextTurnCount}/${SKIRMISH_MAX_CONSUMABLES_PER_TURN} за ход, ${nextRoundCount}/${SKIRMISH_MAX_CONSUMABLES_PER_ROUND} за раунд).`
      );
      setStats((prev) => ({
        ...prev,
        itemsUsed: prev.itemsUsed + 1,
      }));
      const targetPos = getUnitVfxPoint(targetUid, units);
      const consumableCues = resolveConsumableVfxPlan({
        consumable: entry.template,
        targetPos,
        popups: result.summary.popups,
      });
      triggerVfx(consumableCues, 'none');
      playCombatVfxSfx(result.summary.sfxKind, true);

      // Keep the same unit's turn active and switch back to skills so the player can attack immediately
      const updatedActor = result.updatedUnits.find((u) => u.uid === actorUnit.uid) ?? actorUnit;
      const baseAtkSkills = resolveUnitSkirmishSkills({
        classId: updatedActor.classId,
        level: updatedActor.level,
        equippedItemIds: updatedActor.equippedItemIds,
        equippedItemTags: updatedActor.equippedItemTags,
      }).attackSkills;
      const menuAtkSkills = shouldOfferSkipTurnSkill(updatedActor, baseAtkSkills)
        ? [...baseAtkSkills, SKIRMISH_SKIP_TURN_SKILL]
        : baseAtkSkills;
      const firstReadyIdx = Math.max(
        0,
        menuAtkSkills.findIndex(
          (s) =>
            s.id === SKIRMISH_SKIP_TURN_SKILL_ID ||
            getSkillAvailability(updatedActor, s).available
        )
      );
      setActionTab('skills');
      setHoveredItemIdx(null);
      setHighlightedItemIdx(0);
      setHighlightedSkillIdx(firstReadyIdx);
      setMenuFocus(
        result.updatedUnits.filter((u) => u.side === 'enemy' && u.hp > 0).length > 1
          ? 'target'
          : 'skill'
      );
      setPhase('PLAYER_SELECT');

      scheduleTimeout(() => {
        setPopups([]);
      }, 1100);
    },
    [
      activeConfig.mode,
      consumablesUsedThisRound,
      consumablesUsedThisTurn,
      effectiveSelectedAllyUid,
      getUnitVfxPoint,
      heroLevel,
      onConsumeItem,
      scheduleTimeout,
      triggerVfx,
      units,
    ]
  );

  const executeSkipDefense = useCallback(
    (ownerUnit: SkirmishUnit) => {
      if (!activeUnit) return;
      const regularDefenseSkills = resolveUnitSkirmishSkills({
        classId: ownerUnit.classId,
        level: ownerUnit.level,
        equippedItemIds: ownerUnit.equippedItemIds,
        equippedItemTags: ownerUnit.equippedItemTags,
      }).defenseSkills;
      const sameCategorySkillIds = regularDefenseSkills.map((s) => s.id);
      const fallbackEnemySkills = resolveEnemySkirmishSkills(
        activeUnit.level,
        activeUnit.isBoss,
        activeUnit.enemySkillCount
      );
      const enemySkill = enemyPlannedAttack?.skill ?? fallbackEnemySkills.attackSkills[0];
      const enemyAttackSkillIds =
        enemyPlannedAttack?.attackSkillIds ?? fallbackEnemySkills.attackSkills.map((s) => s.id);

      const result = resolveEnemyAttackAction({
        attacker: activeUnit,
        enemySkill,
        enemyAttackSkillIds,
        defenderUid: ownerUnit.uid,
        units,
        defenseSkill: SKIRMISH_SKIP_DEFENSE_SKILL,
        sameCategorySkillIds,
        regularDefenseSkills,
        effectiveness: 1,
        typingOutcome: 'success',
      });

      setTypingState(null);

      const applySkipDefenseResolution = (fromCutscene: boolean) => {
        setPhase('RESOLVE_ACTION');
        setUnits(result.updatedUnits);
        setActionLog(result.summary.logText);
        setPopups(result.summary.popups);
        setLungeUid(fromCutscene ? null : result.summary.actingUid);
        setHitUids(result.summary.affectedUids);

        const enemyPos = getUnitVfxPoint(activeUnit.uid, units);
        const defenderPos = getUnitVfxPoint(ownerUnit.uid, units);
        const splashTargetPositions = result.summary.affectedUids
          .filter((uid) => uid !== ownerUnit.uid && uid !== activeUnit.uid)
          .map((uid) => getUnitVfxPoint(uid, units));
        const skipDefVfxPlan = resolveEnemyAttackVfxPlan({
          attacker: activeUnit,
          enemySkill,
          defenseSkill: SKIRMISH_SKIP_DEFENSE_SKILL,
          from: enemyPos,
          defenderPos,
          splashTargets: splashTargetPositions,
          popups: result.summary.popups,
          damageMitigated: result.damageMitigated,
          counterDamageDealt: 0,
          typingSucceeded: true,
        });
        triggerVfx(skipDefVfxPlan.cues, fromCutscene ? 'heavy' : skipDefVfxPlan.shake);
        if (!fromCutscene) {
          playCombatVfxSfx(result.summary.sfxKind, false);
        }

        setStats((prev) => ({
          ...prev,
          damageTaken: prev.damageTaken + result.damageTaken,
          damageMitigated: prev.damageMitigated + result.damageMitigated,
        }));

        scheduleTimeout(
          () => {
            setLungeUid(null);
            setHitUids([]);
            setPopups([]);
            advanceAfterAction(result.updatedUnits, turnOrderUids, turnCursor);
          },
          fromCutscene ? 640 : 960
        );
      };

      const critEvent = result.summary.criticalHit;
      if (critEvent) {
        setActionLog(result.summary.logText);
        setPhase('CRIT_CUTSCENE');
        setActiveCritCutscene({
          sceneIndex: drawNextCritSceneIndex(critSceneBagRef.current),
          attacker: activeUnit,
          defender: ownerUnit,
          event: critEvent,
          onFinish: () => {
            setActiveCritCutscene(null);
            applySkipDefenseResolution(true);
          },
        });
      } else {
        applySkipDefenseResolution(false);
      }
    },
    [
      activeUnit,
      advanceAfterAction,
      enemyPlannedAttack,
      getUnitVfxPoint,
      scheduleTimeout,
      triggerVfx,
      turnCursor,
      turnOrderUids,
      units,
    ]
  );

  const tryStartSkillChallenge = useCallback(
    (skill: SkirmishSkillDefinition, role: 'attack' | 'defense', ownerUnit: SkirmishUnit | null) => {
      if (!ownerUnit) return;
      if (skill.id === SKIRMISH_SKIP_TURN_SKILL_ID) {
        executeSkipTurn(ownerUnit);
        return;
      }
      if (skill.id === SKIRMISH_SKIP_DEFENSE_SKILL_ID) {
        executeSkipDefense(ownerUnit);
        return;
      }
      const avail = getSkillAvailability(ownerUnit, skill);
      if (!avail.available) {
        playSkirmishTypingFailSfx();
        if (avail.cooldownRemaining > 0) {
          setActionLog(
            `«${skill.name}» на перезарядке ещё ${avail.cooldownRemaining} х. Выберите другое умение.`
          );
        } else {
          setActionLog(
            `Недостаточно сил для «${skill.name}» (+${avail.effectiveFatigueCost} уст.). Используйте лёгкий навык или пропустите ход.`
          );
        }
        return;
      }
      startTypingChallenge(skill, role, ownerUnit);
    },
    [executeSkipDefense, executeSkipTurn, startTypingChallenge]
  );

  // Live countdown ticker during TYPING_CHALLENGE
  useEffect(() => {
    if (phase !== 'TYPING_CHALLENGE' || !typingState || typingState.outcome !== 'pending') {
      return;
    }

    let rafId = 0;
    const tick = () => {
      const remaining = Math.max(0, typingState.deadlineAt - performance.now());
      setTypingRemainingMs(remaining);
      if (remaining <= 0) {
        if (!typingResolvedRef.current) {
          typingResolvedRef.current = true;
          const failedState: TypingChallengeState = {
            ...typingState,
            outcome: 'timeout',
          };
          setTypingState(failedState);
          finalizeTypingAndResolve(failedState, 'timeout');
        }
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [finalizeTypingAndResolve, phase, typingState]);

  const handleNormalizedLatinChar = useCallback(
    (latinChar: string, displayLabel?: string) => {
      if (
        phase !== 'TYPING_CHALLENGE' ||
        !typingState ||
        typingState.outcome !== 'pending' ||
        typingResolvedRef.current
      ) {
        return;
      }

      const expectedChar = typingState.targetText[typingState.typedCount];
      if (!expectedChar) return;

      const normalizedInput = mapCharToLatinKey(latinChar);
      const normalizedExpected = expectedChar.toLowerCase();

      if (normalizedInput === normalizedExpected) {
        const nextCount = typingState.typedCount + 1;
        playSkirmishKeyTickSfx(nextCount);

        if (nextCount >= typingState.targetText.length) {
          typingResolvedRef.current = true;
          const succeeded: TypingChallengeState = {
            ...typingState,
            typedCount: nextCount,
            outcome: 'success',
          };
          setTypingState(succeeded);
          finalizeTypingAndResolve(succeeded, 'success');
        } else {
          setTypingState((prev) => (prev ? { ...prev, typedCount: nextCount } : prev));
        }
      } else {
        // Strict mode: first wrong key immediately fails (-70% effectiveness)
        typingResolvedRef.current = true;
        const failed: TypingChallengeState = {
          ...typingState,
          outcome: 'typo',
          wrongKey: displayLabel ?? (normalizedInput === ' ' ? 'Пробел' : normalizedInput),
        };
        setTypingState(failed);
        finalizeTypingAndResolve(failed, 'typo');
      }
    },
    [finalizeTypingAndResolve, phase, typingState]
  );

  // Global keyboard handler:
  // 1) Layout-independent strict typing during TYPING_CHALLENGE (EN + RU)
  // 2) Full JRPG arrow-key navigation (↑↓←→, Enter, Esc, 1-4) for Target & Skill menus
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (phase === 'TUTORIAL') {
        return;
      }

      // ---- ROUND INIT DICE FAST-FORWARD ----
      if (phase === 'CRIT_CUTSCENE') {
        return;
      }

      if (phase === 'ROUND_INIT') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleDismissInitiative();
        }
        return;
      }

      // ---- TYPING PHASE ----
      if (phase === 'TYPING_CHALLENGE' && typingState?.outcome === 'pending') {
        if (
          e.key === 'Shift' ||
          e.key === 'CapsLock' ||
          e.key === 'Tab' ||
          e.key === 'Dead' ||
          e.key === 'Escape' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'Enter' ||
          e.key === 'Process' ||
          e.key === 'Unidentified'
        ) {
          return;
        }
        if (e.key === 'Backspace') {
          e.preventDefault();
          return;
        }
        const resolved = resolveLatinCharFromKeyEvent(e);
        if (resolved) {
          e.preventDefault();
          handleNormalizedLatinChar(resolved.char, resolved.display);
        }
        return;
      }

      // ---- PLAYER TURN MENU NAVIGATION ----
      if (phase === 'PLAYER_SELECT') {
        // Quick toggle between Skills and Consumables using I (EN) / Ш (RU)
        if (e.code === 'KeyI') {
          e.preventDefault();
          const nextTab: PlayerActionTab = actionTab === 'skills' ? 'items' : 'skills';
          setActionTab(nextTab);
          setHoveredSkillIdx(null);
          setHoveredItemIdx(null);
          if (nextTab === 'items') {
            setHighlightedItemIdx(0);
            setMenuFocus(livingPlayers.length > 1 ? 'target' : 'skill');
          } else {
            setMenuFocus('target');
          }
          playSkirmishKeyTickSfx(3);
          return;
        }

        if (actionTab === 'items') {
          const digit = resolveDigitShortcut(e);
          if (digit !== null && digit >= 1 && digit <= consumableBag.length) {
            e.preventDefault();
            void executeUseConsumable(consumableBag[digit - 1], activeUnit);
            return;
          }

          if (menuFocus === 'target' && livingPlayers.length > 1) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const currentIdx = Math.max(
                0,
                livingPlayers.findIndex((p) => p.uid === effectiveSelectedAllyUid)
              );
              const delta = e.key === 'ArrowDown' ? 1 : -1;
              const nextIdx = (currentIdx + delta + livingPlayers.length) % livingPlayers.length;
              setSelectedAllyUid(livingPlayers[nextIdx].uid);
              playSkirmishKeyTickSfx(nextIdx);
              return;
            }
            if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              setMenuFocus('skill');
              setHighlightedItemIdx((prev) =>
                consumableBag.length > 0 ? Math.min(prev, consumableBag.length - 1) : 0
              );
              setHoveredItemIdx(null);
              playSkirmishKeyTickSfx(4);
              return;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              setActionTab('skills');
              setMenuFocus('target');
              playSkirmishKeyTickSfx(0);
              return;
            }
          } else {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              if (consumableBag.length === 0) return;
              const delta = e.key === 'ArrowDown' ? 1 : -1;
              setHoveredItemIdx(null);
              setHighlightedItemIdx(
                (prev) => (prev + delta + consumableBag.length) % consumableBag.length
              );
              playSkirmishKeyTickSfx(2);
              return;
            }
            if (e.key === 'ArrowLeft' || e.key === 'Escape' || e.key === 'Tab') {
              e.preventDefault();
              setHoveredItemIdx(null);
              if (livingPlayers.length > 1) {
                setMenuFocus('target');
              } else {
                setActionTab('skills');
                setMenuFocus('target');
              }
              playSkirmishKeyTickSfx(0);
              return;
            }
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              const chosen = consumableBag[highlightedItemIdx] ?? consumableBag[0];
              if (chosen) {
                void executeUseConsumable(chosen, activeUnit);
              }
              return;
            }
          }
          return;
        }

        const digit = resolveDigitShortcut(e);
        if (digit !== null && digit >= 1 && digit <= activePlayerAttackSkills.length) {
          e.preventDefault();
          tryStartSkillChallenge(activePlayerAttackSkills[digit - 1], 'attack', activeUnit);
          return;
        }

        const isArrowDown = e.key === 'ArrowDown' || e.code === 'ArrowDown';
        const isArrowUp = e.key === 'ArrowUp' || e.code === 'ArrowUp';
        const isArrowRight = e.key === 'ArrowRight' || e.code === 'ArrowRight';
        const isArrowLeft = e.key === 'ArrowLeft' || e.code === 'ArrowLeft';

        if (menuFocus === 'target') {
          if (isArrowDown || isArrowUp) {
            e.preventDefault();
            if (livingEnemies.length === 0) return;
            const currentIdx = Math.max(
              0,
              livingEnemies.findIndex((en) => en.uid === effectiveSelectedEnemyUid)
            );
            const delta = isArrowDown ? 1 : -1;
            const nextIdx = (currentIdx + delta + livingEnemies.length) % livingEnemies.length;
            setSelectedEnemyUid(livingEnemies[nextIdx].uid);
            playSkirmishKeyTickSfx(nextIdx);
            return;
          }
          if (isArrowRight || e.key === 'Enter' || e.key === 'Tab') {
            e.preventDefault();
            const firstReadyIdx = activeUnit
              ? Math.max(
                  0,
                  activePlayerAttackSkills.findIndex(
                    (s) =>
                      s.id === SKIRMISH_SKIP_TURN_SKILL_ID ||
                      getSkillAvailability(activeUnit, s).available
                  )
                )
              : 0;
            setMenuFocus('skill');
            setHighlightedSkillIdx(firstReadyIdx);
            setHoveredSkillIdx(null);
            playSkirmishKeyTickSfx(4);
            return;
          }
        } else {
          // menuFocus === 'skill'
          if (isArrowDown || isArrowUp) {
            e.preventDefault();
            if (activePlayerAttackSkills.length === 0) return;
            const delta = isArrowDown ? 1 : -1;
            setHoveredSkillIdx(null);
            setHighlightedSkillIdx(
              (prev) => (prev + delta + activePlayerAttackSkills.length) % activePlayerAttackSkills.length
            );
            playSkirmishKeyTickSfx(2);
            return;
          }
          if (isArrowLeft || e.key === 'Escape' || e.key === 'Tab') {
            e.preventDefault();
            setMenuFocus('target');
            setHoveredSkillIdx(null);
            playSkirmishKeyTickSfx(0);
            return;
          }
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            const chosen = activePlayerAttackSkills[highlightedSkillIdx] ?? activePlayerAttackSkills[0];
            if (chosen) {
              tryStartSkillChallenge(chosen, 'attack', activeUnit);
            }
            return;
          }
        }
        return;
      }

      // ---- ENEMY TURN DEFENSE MENU NAVIGATION ----
      if (phase === 'DEFENSE_SELECT') {
        const digit = resolveDigitShortcut(e);
        if (digit !== null && digit >= 1 && digit <= activeDefenseSkills.length) {
          e.preventDefault();
          tryStartSkillChallenge(activeDefenseSkills[digit - 1], 'defense', actingDefenderUnit);
          return;
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (activeDefenseSkills.length === 0) return;
          const delta = e.key === 'ArrowDown' ? 1 : -1;
          setHoveredSkillIdx(null);
          setHighlightedSkillIdx(
            (prev) => (prev + delta + activeDefenseSkills.length) % activeDefenseSkills.length
          );
          playSkirmishKeyTickSfx(2);
          return;
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const chosen = activeDefenseSkills[highlightedSkillIdx] ?? activeDefenseSkills[0];
          if (chosen) {
            tryStartSkillChallenge(chosen, 'defense', actingDefenderUnit);
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    actingDefenderUnit,
    actionTab,
    activeDefenseSkills,
    activePlayerAttackSkills,
    activeUnit,
    consumableBag,
    effectiveSelectedAllyUid,
    effectiveSelectedEnemyUid,
    executeUseConsumable,
    handleDismissInitiative,
    handleNormalizedLatinChar,
    highlightedItemIdx,
    highlightedSkillIdx,
    livingEnemies,
    livingPlayers,
    menuFocus,
    phase,
    tryStartSkillChallenge,
    typingState?.outcome,
  ]);

  const handleReplay = useCallback(() => {
    clearScheduledTimers();
    skipTutorialOnReplayRef.current = true;
    const nextWaves = activeConfig.fixedWaves
      ? activeConfig.waves
      : buildRandomSkirmishWaves(allEnemies, SKIRMISH_MAX_ROUNDS, 3);
    setActiveConfig({
      ...activeConfig,
      waves: nextWaves,
    });
  }, [activeConfig, allEnemies, clearScheduledTimers]);

  const [isWaitingExit, setIsWaitingExit] = useState(false);

  const handleSafeExit = useCallback(
    async (force = false) => {
      if (isWaitingExit) return;
      if (
        !force &&
        phase === 'SUMMARY' &&
        finalOutcome === 'victory' &&
        activeConfig.tutorialQuestId &&
        completionStatus === 'saving'
      ) {
        setIsWaitingExit(true);
        try {
          await onExit({ force: false });
        } finally {
          setIsWaitingExit(false);
        }
        return;
      }
      clearScheduledTimers();
      setActiveCritCutscene(null);
      stopSkirmishBgm();
      await onExit({ force });
    },
    [
      activeConfig.tutorialQuestId,
      clearScheduledTimers,
      completionStatus,
      finalOutcome,
      isWaitingExit,
      onExit,
      phase,
    ]
  );

  const canUseDebugWin = Boolean(isAdmin && import.meta.env.DEV && !isAmanFinalBossSkirmish);

  // Admin-only dev testing helper: instantly wins the current skirmish round (disabled in prod and on final boss).
  const handleDebugWinRound = useCallback(() => {
    if (!canUseDebugWin) return;
    if (phase === 'SUMMARY' || phase === 'ROUND_TRANSITION' || phase === 'TUTORIAL') return;

    clearScheduledTimers();
    initDismissedRef.current = true;
    setTypingState(null);
    setActiveCritCutscene(null);
    setLungeUid(null);
    setHitUids([]);
    setPopups([]);

    const livingWaveEnemies = units.filter((u) => u.side === 'enemy' && u.hp > 0);
    const defeatedNow = livingWaveEnemies.length;
    const remainingEnemyHp = livingWaveEnemies.reduce((sum, u) => sum + u.hp, 0);
    const nextUnits = units.map((u) => {
      if (u.side === 'enemy') {
        return { ...u, hp: 0 };
      }
      return u;
    });
    const anyAlivePlayer = nextUnits.some((u) => u.side === 'player' && u.hp > 0);
    const finalizedUnits = anyAlivePlayer
      ? nextUnits
      : nextUnits.map((u, idx) =>
          u.side === 'player' && idx === 0 ? { ...u, hp: Math.max(1, u.hp) } : u
        );

    turnsPlayedRef.current = Math.max(turnsPlayedRef.current + 1, roundNumber);
    setUnits(finalizedUnits);
    if (defeatedNow > 0 || remainingEnemyHp > 0) {
      setStats((prev) => ({
        ...prev,
        enemiesDefeated: prev.enemiesDefeated + defeatedNow,
        damageDealt: prev.damageDealt + remainingEnemyHp,
      }));
    }
    advanceAfterAction(finalizedUnits, turnOrderUids, turnCursor);
  }, [
    advanceAfterAction,
    canUseDebugWin,
    clearScheduledTimers,
    phase,
    turnCursor,
    turnOrderUids,
    units,
  ]);

  const totalTypingAttempts = stats.typingSuccesses + stats.typingFailures;
  const typingAccuracyPct =
    totalTypingAttempts > 0 ? Math.round((stats.typingSuccesses / totalTypingAttempts) * 100) : 100;

  const typingProgressPct = typingState
    ? Math.max(0, Math.min(100, (typingRemainingMs / Math.max(1, typingState.durationMs)) * 100))
    : 0;

  const isActionMenuVisible = phase === 'PLAYER_SELECT' || phase === 'DEFENSE_SELECT';

  const recomputeFlyoutPlacement = useCallback(() => {
    const arena = battlefieldRef.current;
    const menu = actionMenuRef.current;
    if (!arena || !menu) return;
    const arenaRect = arena.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const pad = 12;
    const gap = 10;
    const spaceRight = Math.floor(arenaRect.right - menuRect.right - gap - pad);
    const spaceLeft = Math.floor(menuRect.left - arenaRect.left - gap - pad);
    const spaceAboveMenuBottom = Math.floor(menuRect.bottom - arenaRect.top - pad);
    const spaceAboveMenuTop = Math.floor(menuRect.top - arenaRect.top - gap - pad);
    const minSideWidth = 228;
    const maxCardWidth = 304;
    const preferredLeft = menu.dataset.preferLeft === '1';

    let nextMode: 'right' | 'left' | 'top' = 'top';
    let nextMaxWidth = Math.max(200, Math.floor(menuRect.width));
    let nextMaxHeight = Math.max(120, spaceAboveMenuTop);

    if (preferredLeft && spaceLeft >= minSideWidth) {
      nextMode = 'left';
      nextMaxWidth = Math.min(maxCardWidth, spaceLeft);
      nextMaxHeight = Math.max(140, spaceAboveMenuBottom);
    } else if (!preferredLeft && spaceRight >= minSideWidth) {
      nextMode = 'right';
      nextMaxWidth = Math.min(maxCardWidth, spaceRight);
      nextMaxHeight = Math.max(140, spaceAboveMenuBottom);
    } else if (spaceRight >= minSideWidth) {
      nextMode = 'right';
      nextMaxWidth = Math.min(maxCardWidth, spaceRight);
      nextMaxHeight = Math.max(140, spaceAboveMenuBottom);
    } else if (spaceLeft >= minSideWidth) {
      nextMode = 'left';
      nextMaxWidth = Math.min(maxCardWidth, spaceLeft);
      nextMaxHeight = Math.max(140, spaceAboveMenuBottom);
    } else {
      // Narrow / mobile viewport: stack cleanly above the menu, capped to the battlefield top
      const fullArenaWidth = Math.max(200, Math.floor(arenaRect.width - pad * 2));
      nextMode = 'top';
      nextMaxWidth = Math.min(maxCardWidth, fullArenaWidth);
      nextMaxHeight = Math.max(120, spaceAboveMenuTop);
    }

    setFlyoutPlacement((prev) =>
      prev.mode === nextMode &&
      prev.maxHeight === nextMaxHeight &&
      prev.maxWidth === nextMaxWidth
        ? prev
        : { mode: nextMode, maxHeight: nextMaxHeight, maxWidth: nextMaxWidth }
    );
  }, []);

  useLayoutEffect(() => {
    if (!isActionMenuVisible) return;
    recomputeFlyoutPlacement();
  }, [
    isActionMenuVisible,
    recomputeFlyoutPlacement,
    activeUnitUid,
    enemyTargetUid,
    actionTab,
    playerUnits.length,
    consumableBag.length,
    highlightedItemIdx,
    hoveredItemIdx,
    highlightedSkillIdx,
    hoveredSkillIdx,
  ]);

  useEffect(() => {
    if (!isActionMenuVisible) return;
    let rafId = 0;
    const handleResize = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        recomputeFlyoutPlacement();
      });
    };
    window.addEventListener('resize', handleResize);
    const observer =
      typeof ResizeObserver !== 'undefined' && battlefieldRef.current
        ? new ResizeObserver(handleResize)
        : null;
    if (observer && battlefieldRef.current) {
      observer.observe(battlefieldRef.current);
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      observer?.disconnect();
    };
  }, [isActionMenuVisible, recomputeFlyoutPlacement]);

  /**
   * Renders the compact JRPG contextual menu anchored right beside the active/defending player unit.
   * Shows ONLY skill/item names in the list; selecting with arrow keys or hovering reveals a single
   * description panel clamped inside the battlefield bounds so it never clips or overflows.
   */
  const renderContextualJrpgMenu = (
    role: 'attack' | 'defense',
    skills: readonly SkirmishSkillDefinition[],
    slotX: number,
    ownerUnit: SkirmishUnit
  ) => {
    const isAttack = role === 'attack';
    const isItemsView = isAttack && actionTab === 'items';
    const showSkillDescriptionIndex =
      hoveredSkillIdx !== null
        ? hoveredSkillIdx
        : !isAttack || menuFocus === 'skill'
          ? highlightedSkillIdx
          : null;
    const showItemDescriptionIndex =
      hoveredItemIdx !== null
        ? hoveredItemIdx
        : livingPlayers.length <= 1 || menuFocus === 'skill'
          ? highlightedItemIdx
          : null;
    const placeMenuLeft = slotX > 52;
    const ownerRemainingFatigue = Math.max(0, ownerUnit.maxFatigue - ownerUnit.fatigue);

    const highlightedConsumableEntry =
      isItemsView && showItemDescriptionIndex !== null
        ? consumableBag[showItemDescriptionIndex] ?? null
        : null;
    const highlightedSkill =
      !isItemsView && showSkillDescriptionIndex !== null
        ? skills[showSkillDescriptionIndex] ?? null
        : null;

    const flyoutPositionClass =
      flyoutPlacement.mode === 'left'
        ? 'bottom-0 right-[calc(100%+10px)]'
        : flyoutPlacement.mode === 'right'
          ? 'bottom-0 left-[calc(100%+10px)]'
          : 'bottom-[calc(100%+8px)] left-1/2 -translate-x-1/2';

    const flyoutStyle: React.CSSProperties = {
      maxHeight: `${flyoutPlacement.maxHeight}px`,
      width: `${flyoutPlacement.maxWidth}px`,
    };

    const renderDescriptionFlyout = () => {
      if (isItemsView && highlightedConsumableEntry) {
        const tpl = highlightedConsumableEntry.template;
        const buffMeta = tpl.skirmishBuffId
          ? SKIRMISH_BUFF_CATALOG[tpl.skirmishBuffId]
          : null;
        const buffTurns = tpl.skirmishBuffTurns ?? buffMeta?.defaultDuration ?? 3;
        return (
          <div
            style={flyoutStyle}
            className={`absolute ${flyoutPositionClass} z-50 overflow-y-auto overscroll-contain break-words rounded-xl border-2 border-slate-900 bg-white text-slate-900 p-3 shadow-[0_14px_34px_rgba(15,23,42,0.28)]`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs sm:text-sm font-bold text-slate-900 leading-tight flex items-start gap-1.5 min-w-0">
                <PixelEquipIcon iconKey={tpl.iconKey} className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="break-words min-w-0">{tpl.name}</span>
              </span>
              <span className="font-mono text-[11px] font-bold text-amber-700 whitespace-nowrap shrink-0">
                В наличии: {highlightedConsumableEntry.quantity}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-700 leading-relaxed whitespace-pre-line break-words">
              {tpl.description}
            </p>

            <div className="mt-2 pt-1.5 border-t border-slate-200 flex flex-wrap gap-1.5 text-[11px] font-mono font-semibold">
              {(tpl.restoreHp ?? 0) > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800">
                  +{tpl.restoreHp} HP
                </span>
              )}
              {(tpl.restoreFatigue ?? 0) > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800">
                  -{tpl.restoreFatigue} уст.
                </span>
              )}
              {tpl.cleansesDebuffs && (
                <span className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-800">
                  Снимает все дебаффы
                </span>
              )}
            </div>

            {buffMeta && (
              <div className="mt-2 rounded-md bg-amber-50 border border-amber-200 px-2 py-1.5 text-[11px] text-amber-950 break-words">
                <div className="font-bold text-amber-800">
                  Бафф «{buffMeta.name}» ({buffTurns} х.)
                </div>
                <div className="mt-0.5 text-amber-900/90 leading-snug break-words">
                  {buffMeta.description}
                </div>
              </div>
            )}

            {(roundConsumableLimitReached || turnConsumableLimitReached) && (
              <div className="mt-2 rounded-md bg-amber-50 border border-amber-200 px-2 py-1 text-[11px] font-semibold text-amber-800 break-words">
                {roundConsumableLimitReached
                  ? `Лимит на раунд исчерпан (${consumablesUsedThisRound}/${SKIRMISH_MAX_CONSUMABLES_PER_ROUND}). Доступно в следующем раунде.`
                  : `Лимит на этот ход исчерпан (${consumablesUsedThisTurn}/${SKIRMISH_MAX_CONSUMABLES_PER_TURN}). Выберите навык атаки.`}
              </div>
            )}

            <div className="mt-2 pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-500">
              <span>
                Не тратит ход · {SKIRMISH_MAX_CONSUMABLES_PER_TURN}/ход · {SKIRMISH_MAX_CONSUMABLES_PER_ROUND}/раунд
              </span>
              {highlightedConsumableEntry.isSandboxSample && (
                <span className="text-amber-700 font-semibold shrink-0">Песочница</span>
              )}
            </div>
          </div>
        );
      }

      if (!isItemsView && highlightedSkill) {
        const skill = highlightedSkill;
        const isSkipTurn =
          skill.id === SKIRMISH_SKIP_TURN_SKILL_ID ||
          skill.id === SKIRMISH_SKIP_DEFENSE_SKILL_ID;
        const isSkipDefense = skill.id === SKIRMISH_SKIP_DEFENSE_SKILL_ID;
        const avail = isSkipTurn
          ? {
              available: true,
              cooldownRemaining: 0,
              fatigueBlocked: false,
              willExhaust: false,
              effectiveFatigueCost: 0,
            }
          : getSkillAvailability(ownerUnit, skill);
        const skipReliefPreview = Math.min(
          ownerUnit.fatigue,
          Math.max(1, Math.round(ownerUnit.maxFatigue * SKIRMISH_SKIP_TURN_RELIEF_PCT))
        );
        const regularSkillsOnly = skills.filter(
          (s) => s.id !== SKIRMISH_SKIP_TURN_SKILL_ID && s.id !== SKIRMISH_SKIP_DEFENSE_SKILL_ID
        );
        const ownerCanOnlySkip = isUnitExhaustedVulnerable(ownerUnit, regularSkillsOnly);
        const typingPreview = getEffectiveTypingConfig(ownerUnit, skill);
        const costInflated = avail.effectiveFatigueCost > skill.fatigueCost;
        const costDiscounted = avail.effectiveFatigueCost < skill.fatigueCost;

        return (
          <div
            style={flyoutStyle}
            className={`absolute ${flyoutPositionClass} z-50 overflow-y-auto overscroll-contain break-words rounded-xl border-2 border-slate-900 bg-white text-slate-900 p-3 shadow-[0_14px_34px_rgba(15,23,42,0.28)]`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs sm:text-sm font-bold text-slate-900 leading-tight break-words min-w-0">
                {skill.name}
              </span>
              <span
                className={`font-mono text-[11px] font-bold whitespace-nowrap shrink-0 ${
                  isSkipTurn
                    ? 'text-teal-700'
                    : skill.source === 'item'
                      ? 'text-amber-700'
                      : isAttack
                        ? 'text-rose-600'
                        : 'text-blue-600'
                }`}
              >
                {isSkipTurn ? `-${skipReliefPreview} уст.` : skill.statTag}
              </span>
            </div>
            {skill.source === 'item' && (
              <div className="mt-1 text-[10px] font-mono font-bold uppercase tracking-wide text-amber-700">
                Уникальный навык экипировки · скейл от статов
              </div>
            )}
            <p className="mt-1.5 text-xs text-slate-700 leading-relaxed whitespace-pre-line break-words">
              {skill.shortDescription}
            </p>

            {isSkipTurn ? (
              <div className="mt-2 pt-1.5 border-t border-slate-200 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono text-teal-700 font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <Wind className="w-3 h-3 shrink-0" />
                    <span>
                      Сброс: -{skipReliefPreview} ({Math.round(SKIRMISH_SKIP_TURN_RELIEF_PCT * 100)}%)
                    </span>
                  </span>
                  <span className="text-slate-600">
                    {isSkipDefense ? 'Без блока' : 'Без ввода'}
                  </span>
                </div>
                {isSkipDefense && ownerCanOnlySkip && (
                  <div className="rounded-md bg-rose-50 border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-700 break-words">
                    Полное истощение: входящий урон +35% и повышенный шанс негативного эффекта
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="mt-2 pt-1.5 border-t border-slate-200 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] font-mono">
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      avail.fatigueBlocked
                        ? 'text-rose-600'
                        : costInflated
                          ? 'text-purple-700'
                          : costDiscounted
                            ? 'text-emerald-700'
                            : avail.willExhaust
                              ? 'text-amber-600'
                              : 'text-sky-700'
                    }`}
                  >
                    <Flame className="w-3 h-3 shrink-0" />
                    <span>
                      Уст. +{avail.effectiveFatigueCost}
                      {costInflated ? ' (+40%)' : costDiscounted ? ' (-30%)' : ''}
                    </span>
                  </span>
                  <span
                    className={`text-right font-semibold ${
                      avail.cooldownRemaining > 0 ? 'text-amber-700' : 'text-slate-600'
                    }`}
                  >
                    {skill.cooldownTurns > 0 ? `КД: ${skill.cooldownTurns} х.` : 'Без КД'}
                  </span>
                  {isAttack && skill.effect.targetFatigueDamage && (
                    <>
                      <span className="text-indigo-700 font-semibold">
                        Врагу: +{skill.effect.targetFatigueDamage} уст.
                      </span>
                      <span className="text-right text-purple-700 font-semibold">
                        Эффект: {skill.effect.debuffChancePct ?? 24}%
                      </span>
                    </>
                  )}
                  <span
                    className={
                      typingPreview.isDisoriented
                        ? 'text-purple-700 font-semibold'
                        : typingPreview.isFocused
                          ? 'text-emerald-700 font-semibold'
                          : 'text-slate-600'
                    }
                  >
                    Ввод: {SKIRMISH_TYPING_TIER_LABELS[typingPreview.tier]}
                  </span>
                  <span
                    className={`inline-flex items-center justify-end gap-1 tabular-nums font-semibold ${
                      typingPreview.isDisoriented
                        ? 'text-purple-700'
                        : typingPreview.isFocused
                          ? 'text-emerald-700'
                          : 'text-slate-800'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    {(typingPreview.timerMs / 1000).toFixed(1)}с
                  </span>
                </div>

                {avail.cooldownRemaining > 0 ? (
                  <div className="mt-2 rounded-md bg-amber-50 border border-amber-200 px-2 py-1 text-[11px] font-semibold text-amber-800 break-words">
                    На перезарядке: осталось {avail.cooldownRemaining} х.
                  </div>
                ) : avail.fatigueBlocked ? (
                  <div className="mt-2 rounded-md bg-rose-50 border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-700 break-words">
                    Недостаточно сил (запас {ownerRemainingFatigue} / нужно {avail.effectiveFatigueCost})
                  </div>
                ) : avail.willExhaust ? (
                  <div className="mt-2 rounded-md bg-amber-50 border border-amber-200 px-2 py-1 text-[11px] font-semibold text-amber-800 break-words">
                    Заполнит усталость — далее доступен только пропуск хода (+35% урона по вам)
                  </div>
                ) : null}
              </>
            )}
          </div>
        );
      }

      return null;
    };

    return (
      <div
        ref={actionMenuRef}
        data-prefer-left={placeMenuLeft ? '1' : '0'}
        onMouseLeave={() => {
          setHoveredItemIdx(null);
          setHoveredSkillIdx(null);
        }}
        className={`absolute bottom-[calc(100%+10px)] left-1/2 -translate-x-1/2 sm:bottom-6 sm:translate-x-0 ${
          placeMenuLeft
            ? 'sm:left-auto sm:right-[calc(100%+14px)]'
            : 'sm:left-[calc(100%+14px)]'
        } z-40 w-60 sm:w-68 max-w-[calc(100vw-1.5rem)] rounded-xl border-2 border-slate-900 bg-slate-900/95 text-white shadow-[0_18px_42px_rgba(15,23,42,0.34)] backdrop-blur-sm`}
      >
        {/* TOP MODE SWITCHER: SKILLS vs INVENTORY CONSUMABLES (Player Turn Only) */}
        {isAttack && (
          <div className="grid grid-cols-2 border-b border-slate-700/90 rounded-t-[10px] overflow-hidden bg-slate-950/70">
            <button
              type="button"
              onClick={() => {
                setActionTab('skills');
                setMenuFocus('target');
                setHoveredItemIdx(null);
                playSkirmishKeyTickSfx(1);
              }}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-[11px] font-bold transition-colors cursor-pointer ${
                !isItemsView
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800/80'
              }`}
            >
              <Swords className="w-3.5 h-3.5 shrink-0" />
              <span>Навыки</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActionTab('items');
                setHoveredSkillIdx(null);
                setHighlightedItemIdx(0);
                setMenuFocus(livingPlayers.length > 1 ? 'target' : 'skill');
                playSkirmishKeyTickSfx(3);
              }}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-[11px] font-bold transition-colors cursor-pointer border-l border-slate-700/80 ${
                isItemsView
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800/80'
              }`}
            >
              <Backpack className="w-3.5 h-3.5 shrink-0" />
              <span>Припасы</span>
              <span
                className={`font-mono text-[10px] px-1 rounded tabular-nums ${
                  isItemsView
                    ? 'bg-slate-950/20 text-slate-950'
                    : 'bg-slate-800 text-amber-300'
                }`}
              >
                {totalConsumablesCount}
              </span>
            </button>
          </div>
        )}

        {isItemsView ? (
          <>
            {/* ALLY TARGET SELECTOR (when player has companions) */}
            {livingPlayers.length > 1 && (
              <div
                className={`p-2 border-b border-slate-700/90 transition-colors ${
                  menuFocus === 'target' ? 'bg-slate-800/80' : 'opacity-85'
                }`}
              >
                <div className="flex items-center justify-between gap-1 px-1 pb-1 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
                    <Heart className="w-3 h-3" />
                    <span>Кому применить</span>
                  </span>
                  <span>{menuFocus === 'target' ? '↑↓ · Enter →' : '← сменить'}</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  {playerUnits.map((ally) => {
                    const isDeadAlly = ally.hp <= 0;
                    const isPicked = effectiveSelectedAllyUid === ally.uid && !isDeadAlly;
                    const isCursorHere = menuFocus === 'target' && isPicked;
                    const allyDebuffCount = getActiveDebuffList(ally).length;
                    return (
                      <button
                        key={`menu-ally-${ally.uid}`}
                        type="button"
                        disabled={isDeadAlly}
                        onMouseEnter={() => {
                          if (!isDeadAlly) setSelectedAllyUid(ally.uid);
                        }}
                        onClick={() => {
                          if (!isDeadAlly) {
                            setSelectedAllyUid(ally.uid);
                            setMenuFocus('skill');
                            setHighlightedItemIdx(0);
                            playSkirmishKeyTickSfx(3);
                          }
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md text-left text-xs transition-colors ${
                          isDeadAlly
                            ? 'text-slate-500 line-through cursor-not-allowed'
                            : isCursorHere
                              ? 'bg-emerald-500 text-slate-950 font-bold cursor-pointer'
                              : isPicked
                                ? 'bg-emerald-500/20 text-emerald-200 font-semibold border border-emerald-500/40 cursor-pointer'
                                : 'text-slate-200 hover:bg-slate-700/70 cursor-pointer'
                        }`}
                      >
                        <span className="truncate flex items-center gap-1 min-w-0">
                          <span className="w-3 shrink-0 font-mono text-[10px]">
                            {isCursorHere ? '▶' : isPicked ? '•' : ''}
                          </span>
                          <span className="truncate">
                            {ally.name}
                            {ally.uid === ownerUnit.uid ? ' (вы)' : ''}
                          </span>
                          {allyDebuffCount > 0 && (
                            <span className="px-1 rounded bg-purple-600 text-white font-mono text-[9px] leading-tight shrink-0">
                              !{allyDebuffCount}
                            </span>
                          )}
                        </span>
                        <span
                          className={`font-mono text-[10px] tabular-nums shrink-0 ${
                            isCursorHere ? 'text-slate-950/90' : 'text-slate-400'
                          }`}
                        >
                          {ally.hp}/{ally.maxHp}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* CONSUMABLES LIST FROM INVENTORY */}
            <div className="p-2 bg-slate-900/95 rounded-b-[10px]">
              <div className="flex items-center justify-between gap-1 px-1 pb-1 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                  <Sparkles className="w-3 h-3" />
                  <span>
                    {consumableBag.some((e) => e.isSandboxSample)
                      ? 'Пробный подсумок'
                      : 'Инвентарь'}
                  </span>
                </span>
                <span
                  className={`tabular-nums font-semibold ${
                    roundConsumableLimitReached || turnConsumableLimitReached
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {consumablesUsedThisTurn}/{SKIRMISH_MAX_CONSUMABLES_PER_TURN} ход ·{' '}
                  {consumablesUsedThisRound}/{SKIRMISH_MAX_CONSUMABLES_PER_ROUND} р.
                </span>
              </div>

              {(roundConsumableLimitReached || turnConsumableLimitReached) && (
                <div className="mb-1.5 rounded-md border border-amber-500/40 bg-amber-950/55 px-2 py-1 text-[10px] text-amber-200 leading-snug">
                  {roundConsumableLimitReached
                    ? `Лимит раунда исчерпан (${SKIRMISH_MAX_CONSUMABLES_PER_ROUND}/${SKIRMISH_MAX_CONSUMABLES_PER_ROUND})`
                    : `Лимит хода исчерпан (${SKIRMISH_MAX_CONSUMABLES_PER_TURN}/${SKIRMISH_MAX_CONSUMABLES_PER_TURN})`}
                </div>
              )}

              {consumableBag.length === 0 ? (
                <div className="rounded-lg border border-slate-700/80 bg-slate-800/60 px-2.5 py-3 text-center text-[11px] text-slate-300 leading-relaxed">
                  В инвентаре нет расходников. Купите зелья и травы у торговцев Элдории!
                </div>
              ) : (
                <div className="flex flex-col gap-0.5 max-h-[min(280px,36vh)] overflow-y-auto pr-0.5">
                  {consumableBag.map((entry, idx) => {
                    const tpl = entry.template;
                    const isLevelLocked = tpl.levelReq > heroLevel;
                    const isEntryDisabled =
                      !canUseConsumableNow || isLevelLocked || isConsumingItem;
                    const isHighlighted = showItemDescriptionIndex === idx;
                    const isKeyboardCursor =
                      (livingPlayers.length <= 1 || menuFocus === 'skill') &&
                      highlightedItemIdx === idx;

                    return (
                      <div key={entry.templateId} className="relative">
                        <button
                          type="button"
                          aria-disabled={isEntryDisabled}
                          title={
                            isLevelLocked
                              ? `Требуется ${tpl.levelReq} уровень героя (сейчас ${heroLevel})`
                              : undefined
                          }
                          onMouseEnter={() => {
                            setHoveredItemIdx(idx);
                            setHighlightedItemIdx(idx);
                            setMenuFocus('skill');
                          }}
                          onFocus={() => {
                            setHighlightedItemIdx(idx);
                            setMenuFocus('skill');
                          }}
                          onClick={() => void executeUseConsumable(entry, ownerUnit)}
                          className={`w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md text-left text-xs transition-colors ${
                            isEntryDisabled
                              ? isHighlighted
                                ? 'bg-slate-700/90 text-slate-300 font-semibold cursor-not-allowed'
                                : 'text-slate-400/80 hover:bg-slate-800/70 cursor-not-allowed'
                              : isHighlighted
                                ? 'bg-amber-400 text-slate-950 font-bold shadow-xs cursor-pointer'
                                : 'text-slate-100 hover:bg-slate-800 cursor-pointer'
                          }`}
                        >
                          <span className="truncate flex items-center gap-1.5 min-w-0">
                            <span className="w-3 shrink-0 font-mono text-[10px]">
                              {isHighlighted || isKeyboardCursor ? '▶' : `${idx + 1}`}
                            </span>
                            <PixelEquipIcon iconKey={tpl.iconKey} className="w-4 h-4 shrink-0" />
                            <span className="truncate">{tpl.name}</span>
                          </span>
                          <span className="flex items-center gap-1 shrink-0 font-mono text-[10px] tabular-nums">
                            {isLevelLocked && (
                              <span className="px-1 py-0.5 rounded bg-rose-950/80 text-rose-300 font-semibold">
                                Ур.{tpl.levelReq}
                              </span>
                            )}
                            <span
                              className={`px-1 py-0.5 rounded font-bold ${
                                isHighlighted && !isEntryDisabled
                                  ? 'bg-slate-950/15 text-slate-950'
                                  : 'bg-slate-800 text-amber-300'
                              }`}
                            >
                              ×{entry.quantity}
                            </span>
                            <ChevronRight
                              className={`w-3.5 h-3.5 transition-opacity ${
                                isHighlighted ? 'opacity-100' : 'opacity-30'
                              }`}
                            />
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            {/* TARGET SELECTOR SECTION (Player Attack Turn Only) */}
            {isAttack && (
              <div
                className={`p-2 border-b border-slate-700/90 transition-colors ${
                  menuFocus === 'target' ? 'bg-slate-800/80' : 'opacity-85'
                }`}
              >
                <div
                  onClick={() => setMenuFocus('target')}
                  className="flex items-center justify-between gap-1 px-1 pb-1 text-[10px] font-mono uppercase tracking-wider text-slate-400 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1 font-semibold text-rose-300">
                    <Crosshair className="w-3 h-3" />
                    <span>Цель</span>
                  </span>
                  <span>{menuFocus === 'target' ? '↑↓ · Enter →' : '← сменить цель'}</span>
                </div>

                <div className="flex flex-col gap-0.5">
                  {enemyUnits.map((enemy) => {
                    const deadEnemy = enemy.hp <= 0;
                    const isPicked = effectiveSelectedEnemyUid === enemy.uid && !deadEnemy;
                    const isCursorHere = menuFocus === 'target' && isPicked;

                    return (
                      <button
                        key={`menu-target-${enemy.uid}`}
                        type="button"
                        disabled={deadEnemy}
                        onMouseMove={() => {
                          if (!deadEnemy && effectiveSelectedEnemyUid !== enemy.uid) {
                            setSelectedEnemyUid(enemy.uid);
                          }
                        }}
                        onClick={() => {
                          if (!deadEnemy) {
                            const firstReadyIdx = Math.max(
                              0,
                              skills.findIndex((s) => getSkillAvailability(ownerUnit, s).available)
                            );
                            setSelectedEnemyUid(enemy.uid);
                            setMenuFocus('skill');
                            setHighlightedSkillIdx(firstReadyIdx);
                            playSkirmishKeyTickSfx(3);
                          }
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md text-left text-xs transition-colors ${
                          deadEnemy
                            ? 'text-slate-500 line-through cursor-not-allowed'
                            : isCursorHere
                              ? 'bg-rose-600 text-white font-semibold cursor-pointer'
                              : isPicked
                                ? 'bg-rose-500/25 text-rose-200 font-semibold border border-rose-500/40 cursor-pointer'
                                : 'text-slate-200 hover:bg-slate-700/70 cursor-pointer'
                        }`}
                      >
                        <span className="truncate flex items-center gap-1 min-w-0">
                          <span className="w-3 shrink-0 font-mono text-[10px]">
                            {isCursorHere ? '▶' : isPicked ? '•' : ''}
                          </span>
                          <span className="truncate">{enemy.name}</span>
                        </span>
                        <span
                          className={`font-mono text-[10px] tabular-nums shrink-0 ${
                            isCursorHere ? 'text-white/95' : 'text-slate-400'
                          }`}
                        >
                          {deadEnemy ? '0' : `${enemy.hp}/${enemy.maxHp}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* SKILLS LIST (NAMES + COMPACT COST/COOLDOWN STATE; HOVER/ARROW UNFOLDS FULL DESCRIPTION TO THE RIGHT) */}
            <div
              className={`p-2 transition-colors ${
                !isAttack || menuFocus === 'skill'
                  ? 'bg-slate-900/95 rounded-b-[10px]'
                  : 'bg-slate-900/70 rounded-b-[10px]'
              } ${!isAttack ? 'rounded-t-[10px]' : ''}`}
            >
              <div className="flex items-center justify-between gap-1 px-1 pb-1 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                <span
                  className={`inline-flex items-center gap-1 font-semibold ${
                    isAttack ? 'text-emerald-300' : 'text-sky-300'
                  }`}
                >
                  {isAttack ? <Swords className="w-3 h-3" /> : <Shield className="w-3 h-3" />}
                  <span>{isAttack ? 'Навыки атаки' : 'Навыки защиты'}</span>
                </span>
                <span className="tabular-nums text-sky-300/90">
                  уст. {ownerUnit.fatigue}/{ownerUnit.maxFatigue}
                </span>
              </div>

              <div className="flex flex-col gap-0.5 max-h-[min(280px,36vh)] overflow-y-auto pr-0.5">
                {skills.map((skill, idx) => {
                  const isSkipTurn =
                    skill.id === SKIRMISH_SKIP_TURN_SKILL_ID ||
                    skill.id === SKIRMISH_SKIP_DEFENSE_SKILL_ID;
                  const isSkipDefense = skill.id === SKIRMISH_SKIP_DEFENSE_SKILL_ID;
                  const isHighlighted = showSkillDescriptionIndex === idx;
                  const isKeyboardCursor =
                    (!isAttack || menuFocus === 'skill') && highlightedSkillIdx === idx;
                  const avail = isSkipTurn
                    ? {
                        available: true,
                        cooldownRemaining: 0,
                        fatigueBlocked: false,
                        willExhaust: false,
                        effectiveFatigueCost: 0,
                      }
                    : getSkillAvailability(ownerUnit, skill);
                  const isLocked = !avail.available;
                  const skipReliefPreview = Math.min(
                    ownerUnit.fatigue,
                    Math.max(1, Math.round(ownerUnit.maxFatigue * SKIRMISH_SKIP_TURN_RELIEF_PCT))
                  );
                  const costInflated = avail.effectiveFatigueCost > skill.fatigueCost;
                  const costDiscounted = avail.effectiveFatigueCost < skill.fatigueCost;

                  return (
                    <div key={skill.id} className={isSkipTurn ? 'relative mt-1 pt-1 border-t border-slate-700/80' : 'relative'}>
                      <button
                        type="button"
                        aria-disabled={isLocked}
                        onMouseEnter={() => {
                          setHoveredSkillIdx(idx);
                          setHighlightedSkillIdx(idx);
                        }}
                        onFocus={() => {
                          setHighlightedSkillIdx(idx);
                        }}
                        onClick={() => tryStartSkillChallenge(skill, role, ownerUnit)}
                        className={`w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md text-left text-xs sm:text-[13px] transition-colors ${
                          isLocked
                            ? isHighlighted
                              ? 'bg-slate-700/90 text-slate-300 font-semibold cursor-not-allowed'
                              : 'text-slate-400/80 hover:bg-slate-800/70 cursor-not-allowed'
                            : isSkipTurn
                              ? isHighlighted
                                ? 'bg-teal-400 text-slate-950 font-bold shadow-xs cursor-pointer'
                                : 'bg-teal-950/70 text-teal-200 hover:bg-teal-900/80 border border-teal-500/40 cursor-pointer'
                              : skill.source === 'item'
                                ? isHighlighted
                                  ? 'bg-amber-400 text-slate-950 font-bold shadow-xs cursor-pointer'
                                  : 'bg-amber-950/45 text-amber-200 hover:bg-amber-900/60 border border-amber-500/40 cursor-pointer'
                                : isHighlighted
                                  ? isAttack
                                    ? 'bg-emerald-500 text-slate-950 font-bold shadow-xs cursor-pointer'
                                    : 'bg-sky-500 text-slate-950 font-bold shadow-xs cursor-pointer'
                                  : 'text-slate-100 hover:bg-slate-800 cursor-pointer'
                        }`}
                      >
                        <span className="truncate flex items-center gap-1.5 min-w-0">
                          <span className="w-3 shrink-0 font-mono text-[10px]">
                            {isLocked ? (
                              <Lock className="w-2.5 h-2.5 text-amber-400" />
                            ) : isSkipTurn ? (
                              <Wind className={`w-3 h-3 ${isHighlighted ? 'text-slate-950' : 'text-teal-300'}`} />
                            ) : isHighlighted || isKeyboardCursor ? (
                              '▶'
                            ) : (
                              `${idx + 1}`
                            )}
                          </span>
                          <span className="truncate">{skill.name}</span>
                        </span>

                        <span className="flex items-center gap-1 shrink-0 font-mono text-[10px] tabular-nums">
                          {isSkipTurn ? (
                            <span
                              className={`px-1 py-0.5 rounded font-bold ${
                                isHighlighted
                                  ? 'bg-slate-900/15 text-slate-950'
                                  : 'bg-teal-500/20 text-teal-300'
                              }`}
                            >
                              -{skipReliefPreview}
                            </span>
                          ) : avail.cooldownRemaining > 0 ? (
                            <span className="px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">
                              КД {avail.cooldownRemaining}
                            </span>
                          ) : avail.fatigueBlocked ? (
                            <span className="px-1 py-0.5 rounded bg-rose-500/25 text-rose-300 font-bold">
                              +{avail.effectiveFatigueCost}
                            </span>
                          ) : (
                            <span
                              className={`font-semibold ${
                                isHighlighted
                                  ? 'text-slate-900/80'
                                  : costInflated
                                    ? 'text-purple-300'
                                    : costDiscounted
                                      ? 'text-emerald-300'
                                      : avail.willExhaust
                                        ? 'text-amber-300'
                                        : 'text-sky-300/85'
                              }`}
                            >
                              +{avail.effectiveFatigueCost}
                            </span>
                          )}
                          <ChevronRight
                            className={`w-3.5 h-3.5 transition-opacity ${
                              isHighlighted ? 'opacity-100' : 'opacity-30'
                            }`}
                          />
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* Single clamped description panel anchored to menu container so it never clips */}
        {renderDescriptionFlyout()}
      </div>
    );
  };

  return (
    <div
      aria-label={`Арена стычки: ${activeConfig.title}`}
      className="relative flex flex-col w-full min-h-[860px] sm:min-h-[940px] lg:min-h-[1000px] bg-white text-slate-900 select-none overflow-hidden"
    >
      {/* ORNAMENTED DARK-GOLD TOP HEADER STRIP */}
      <div className="relative shrink-0 z-30 overflow-hidden bg-gradient-to-r from-[#131018] via-[#1D1622] to-[#131018] border-b border-[#D4A853]/40 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-[0_6px_22px_rgba(0,0,0,0.45)]">
        {/* Subtle decorative medieval filigree & diamond lattice pattern */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.22]"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern
              id="skirmish-header-filigree"
              width="56"
              height="28"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M0 14 L14 2 L28 14 L42 2 L56 14 L42 26 L28 14 L14 26 Z"
                fill="none"
                stroke="#D4A853"
                strokeWidth="0.75"
                strokeOpacity="0.65"
              />
              <path
                d="M14 2 C18 8, 24 8, 28 2 M42 2 C46 8, 52 8, 56 2 M14 26 C18 20, 24 20, 28 26 M42 26 C46 20, 52 20, 56 26"
                fill="none"
                stroke="#FDE68A"
                strokeWidth="0.55"
                strokeOpacity="0.45"
              />
              <circle cx="14" cy="14" r="1.4" fill="#E5BC6B" fillOpacity="0.7" />
              <circle cx="42" cy="14" r="1.4" fill="#E5BC6B" fillOpacity="0.7" />
              <circle cx="28" cy="14" r="2.1" fill="none" stroke="#D4A853" strokeWidth="0.65" strokeOpacity="0.75" />
            </pattern>
            <linearGradient id="skirmish-header-sheen" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#D4A853" stopOpacity="0.06" />
              <stop offset="50%" stopColor="#F59E0B" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#D4A853" stopOpacity="0.06" />
            </linearGradient>
          </defs>
          <rect width="100%" height="100%" fill="url(#skirmish-header-filigree)" />
          <rect width="100%" height="100%" fill="url(#skirmish-header-sheen)" />
        </svg>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#FDE68A]/55 to-transparent"
        />

        <div className="relative z-10 flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          <div className="flex items-center gap-1.5 font-display text-sm sm:text-base font-bold text-[#F5EFE2] drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">
            <Swords className="w-4 h-4 text-[#E5BC6B] shrink-0" />
            <span>{activeConfig.title}</span>
          </div>
          <span aria-hidden="true" className="text-[#D4A853]/40">
            ◆
          </span>
          <span className="font-mono text-xs sm:text-sm font-semibold tabular-nums text-[#FDE68A]">
            Раунд {roundNumber} / {activeConfig.maxRounds}
          </span>
          {activeConfig.mode === 'sandbox' && (
            <>
              <span aria-hidden="true" className="text-[#D4A853]/35 hidden sm:inline">
                |
              </span>
              <span className="text-[11px] sm:text-xs font-medium text-[#C8BFB0]">
                Песочница · HP в Элдории не тратится
              </span>
            </>
          )}
        </div>

        <div className="relative z-10 flex items-center gap-2 shrink-0">
          {canUseDebugWin &&
            phase !== 'SUMMARY' &&
            phase !== 'ROUND_TRANSITION' &&
            phase !== 'TUTORIAL' && (
              <button
                type="button"
                onClick={handleDebugWinRound}
                title="Тестовая кнопка администратора (только dev): мгновенно завершить текущий раунд победой"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-400/55 bg-emerald-950/85 hover:bg-emerald-900/90 hover:border-emerald-300 text-xs font-semibold text-emerald-200 transition-colors cursor-pointer shrink-0 backdrop-blur-xs"
              >
                <Trophy className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>Пройти стычку</span>
              </button>
            )}
          {activeBgmTrack && !isAmanFinalBossSkirmish && (
            <button
              type="button"
              onClick={handleToggleBgmMute}
              title={
                bgmMuted
                  ? `Включить музыку (${activeBgmTrack.title})`
                  : `Выключить музыку (${activeBgmTrack.title})`
              }
              aria-label={bgmMuted ? 'Включить боевую музыку' : 'Выключить боевую музыку'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#D4A853]/35 bg-[#0D0B12]/75 hover:bg-[#211A28] hover:border-[#E5BC6B]/65 text-xs font-medium text-[#F0E7D5] transition-colors cursor-pointer backdrop-blur-xs"
            >
              {bgmMuted ? (
                <VolumeX className="w-3.5 h-3.5 text-[#8E867B] shrink-0" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
              )}
              <Music className="w-3 h-3 text-[#D4A853]/75 hidden md:inline shrink-0" />
              <span className="hidden md:inline max-w-[170px] truncate">{activeBgmTrack.title}</span>
            </button>
          )}
          <button
            type="button"
            disabled={isWaitingExit || completionStatus === 'saving'}
            onClick={() => void handleSafeExit(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-[#D4A853]/40 bg-[#0D0B12]/80 hover:bg-[#241B29] hover:border-[#FDE68A]/65 disabled:opacity-50 text-xs font-semibold text-[#F5EFE2] transition-colors cursor-pointer shrink-0 backdrop-blur-xs"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#E5BC6B]" />
            <span>{completionStatus === 'saving' ? 'Сохраняем…' : 'Покинуть стычку'}</span>
          </button>
        </div>
      </div>

      {/* FULL-HEIGHT JRPG OVER-THE-SHOULDER PERSPECTIVE BATTLEFIELD (or 2D Critical Cutscene) */}
      <div
        ref={battlefieldRef}
        className={`relative flex-1 w-full overflow-hidden ${
          phase === 'CRIT_CUTSCENE' && activeCritCutscene
            ? 'bg-[#07060B]'
            : hasIllustratedBackdrop
              ? 'bg-[#121318]'
              : 'bg-white'
        }`}
      >
        {phase === 'CRIT_CUTSCENE' && activeCritCutscene ? (
          <SkirmishCritCutscene
            sceneIndex={activeCritCutscene.sceneIndex}
            attacker={activeCritCutscene.attacker}
            defender={activeCritCutscene.defender}
            event={activeCritCutscene.event}
            onComplete={activeCritCutscene.onFinish}
          />
        ) : (
        <>
        {/* SHAKABLE BATTLEFIELD STAGE (Backdrop + Units + Realistic Eldoria Canvas VFX) */}
        <div
          className={`absolute inset-0 ${
            arenaShake === 'heavy'
              ? 'battle-shake-heavy'
              : arenaShake === 'medium'
                ? 'battle-shake-medium'
                : arenaShake === 'light'
                  ? 'battle-shake-light'
                  : ''
          }`}
        >
        {hasIllustratedBackdrop && resolvedBackdropUrl ? (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <img
              src={resolvedBackdropUrl}
              alt={activeSkirmishArena?.name ?? activeConfig.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover select-none scale-[1.03]"
              style={{
                objectPosition: activeSkirmishArena?.objectPosition ?? 'center bottom',
                filter: activeSkirmishArena?.imageFilter,
                imageRendering: 'pixelated',
              }}
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  activeSkirmishArena?.ambientOverlayCss ??
                  'linear-gradient(180deg, rgba(15,23,42,0.22) 0%, rgba(15,23,42,0) 20%, rgba(15,23,42,0) 80%, rgba(11,13,20,0.34) 100%)',
              }}
            />
          </div>
        ) : (
          /* 3D PERSPECTIVE WHITE JRPG ARENA FLOOR (Fallback when no illustrated backdrop is set) */
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
            style={{ perspective: '760px', perspectiveOrigin: '50% 24%' }}
          >
            {/* Horizon sky-to-floor clean studio white gradient */}
            <div
              className="absolute inset-x-0 top-0 h-[36%]"
              style={{
                background: 'linear-gradient(180deg, #F8FAFC 0%, #FFFFFF 100%)',
              }}
            />
            {/* Subtle receding 3D perspective floor plane */}
            <div
              className="absolute left-[-28%] right-[-28%] top-[27%] bottom-[-22%] origin-top"
              style={{
                transform: 'rotateX(67deg)',
                backgroundColor: '#FFFFFF',
                backgroundImage:
                  'linear-gradient(to right, rgba(148, 163, 184, 0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.24) 1px, transparent 1px)',
                backgroundSize: '84px 84px',
              }}
            />
            {/* Soft atmospheric horizon fade so the perspective grid emerges cleanly from pure white */}
            <div
              className="absolute inset-x-0 top-[20%] h-[22%]"
              style={{
                background:
                  'linear-gradient(180deg, #FFFFFF 0%, rgba(255,255,255,0.88) 45%, rgba(255,255,255,0) 100%)',
              }}
            />
            {/* Soft side vignette into pure white */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 75% 70% at 50% 62%, rgba(255,255,255,0) 55%, rgba(255,255,255,0.92) 100%)',
              }}
            />
          </div>
        )}

        {/* FAR HORIZON: ENEMY SQUAD (Smaller distant perspective, facing player) */}
        {enemyUnits.map((unit, idx) => {
          const slot = enemySlots[idx] ?? { x: 46, y: 31 };
          const hpPct = Math.max(0, Math.min(100, Math.round((unit.hp / Math.max(1, unit.maxHp)) * 100)));
          const enemyFatiguePct = Math.max(
            0,
            Math.min(100, Math.round((unit.fatigue / Math.max(1, unit.maxFatigue)) * 100))
          );
          const enemyDefSkills = resolveEnemySkirmishSkills(
            unit.level,
            unit.isBoss,
            unit.enemySkillCount
          ).defenseSkills;
          const enemyExhausted = isUnitExhaustedVulnerable(unit, enemyDefSkills);
          const enemyDebuffs = getActiveDebuffList(unit);
          const isDead = unit.hp <= 0;
          const isTargetable = phase === 'PLAYER_SELECT' && !isDead;
          const isSelectedTarget =
            effectiveSelectedEnemyUid === unit.uid &&
            !isDead &&
            (phase === 'PLAYER_SELECT' ||
              (phase === 'TYPING_CHALLENGE' && typingState?.role === 'attack'));
          const isActingEnemy =
            activeUnitUid === unit.uid &&
            !isDead &&
            (phase === 'ENEMY_INTENT' ||
              phase === 'DEFENSE_SELECT' ||
              (phase === 'TYPING_CHALLENGE' && typingState?.role === 'defense'));
          const isLunging = lungeUid === unit.uid;
          const isHit = hitUids.includes(unit.uid);
          const unitPopups = popups.filter((p) => p.targetUid === unit.uid);

          return (
            <button
              key={unit.uid}
              type="button"
              disabled={!isTargetable}
              onClick={() => {
                if (isTargetable) {
                  setSelectedEnemyUid(unit.uid);
                  setMenuFocus('skill');
                }
              }}
              style={{
                left: `${slot.x}%`,
                top: `${slot.y}%`,
                zIndex: 12 + idx,
                transform: `translate(-50%, -50%) ${
                  isLunging ? 'translateY(48px) scale(1.16)' : isHit ? 'translateY(-12px) scale(0.95)' : ''
                }`,
              }}
              className={`absolute flex flex-col items-center transition-transform duration-150 focus:outline-none ${
                isDead
                  ? 'opacity-25 grayscale cursor-default'
                  : isTargetable
                    ? 'cursor-pointer group'
                    : 'cursor-default'
              }`}
            >
              {/* Floating combat / fatigue / debuff popups */}
              {unitPopups.length > 0 && (
                <div className="pointer-events-none absolute -top-12 inset-x-0 flex flex-col items-center gap-0.5 z-30">
                  {unitPopups.map((p) => (
                    <span
                      key={p.id}
                      className={`px-2 py-0.5 rounded font-mono text-xs sm:text-sm font-bold whitespace-nowrap shadow-sm animate-bounce ${
                        p.tone === 'crit'
                          ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-rose-500 text-slate-950 ring-2 ring-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.75)]'
                          : p.tone === 'damage'
                            ? 'bg-rose-600 text-white'
                            : p.tone === 'counter'
                              ? 'bg-amber-600 text-white'
                              : p.tone === 'dodge'
                                ? 'bg-blue-600 text-white'
                                : p.tone === 'heal'
                                  ? 'bg-emerald-600 text-white'
                                  : p.tone === 'fatigue'
                                    ? 'bg-sky-500 text-slate-950'
                                    : p.tone === 'rest'
                                      ? 'bg-teal-400 text-slate-950'
                                      : p.tone === 'debuff'
                                        ? 'bg-purple-600 text-white'
                                        : p.tone === 'fail'
                                          ? 'bg-rose-800 text-amber-200'
                                          : 'bg-slate-700 text-slate-100'
                      }`}
                    >
                      {p.text}
                    </span>
                  ))}
                </div>
              )}

              {/* Classic JRPG downward target pointer above targeted enemy */}
              <div className="mb-1 min-h-[20px] flex flex-col items-center gap-0.5">
                {isSelectedTarget && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold uppercase tracking-wider shadow-sm animate-bounce">
                    <span>▼ Цель</span>
                  </span>
                )}
                {isActingEnemy && (
                  <span className="px-2 py-0.5 rounded bg-amber-600 text-white text-[10px] font-bold tracking-wide shadow-sm whitespace-nowrap">
                    {enemyPlannedAttack ? `«${enemyPlannedAttack.skill.name}»` : 'Атакует'}
                  </span>
                )}
              </div>

              {/* Enemy Name, Tier, HP & Fatigue Bars + Debuffs */}
              <div
                className={`mb-1 flex flex-col items-center gap-0.5 ${
                  hasIllustratedBackdrop
                    ? 'px-2 py-1 rounded-lg bg-slate-950/82 border border-white/15 backdrop-blur-[2px] shadow-[0_6px_16px_rgba(0,0,0,0.45)]'
                    : ''
                }`}
              >
                <div
                  title={`${unit.subtitle} · Умений: ${unit.enemySkillCount ?? 2}`}
                  className={
                    hasIllustratedBackdrop
                      ? `text-[11px] font-semibold whitespace-nowrap flex items-center gap-1.5 ${
                          isSelectedTarget ? 'text-rose-300' : 'text-slate-100'
                        }`
                      : `px-2 py-0.5 rounded border text-[11px] font-semibold shadow-xs whitespace-nowrap flex items-center gap-1.5 ${
                          isSelectedTarget
                            ? 'border-rose-500 bg-rose-50 text-rose-950'
                            : 'border-slate-300 bg-white/95 text-slate-900'
                        }`
                  }
                >
                  <span>{unit.name}</span>
                  {unit.enemySkillCount && (
                    <span
                      className={`font-mono text-[9px] ${
                        hasIllustratedBackdrop ? 'text-amber-300/85' : 'text-slate-500'
                      }`}
                    >
                      Ур.{unit.level}·{unit.enemySkillCount}ум.
                    </span>
                  )}
                </div>

                {/* Enemy HP Bar */}
                <div className="w-26 sm:w-30 flex items-center gap-1">
                  <div
                    className={`flex-1 h-1.5 rounded-sm overflow-hidden ${
                      hasIllustratedBackdrop
                        ? 'bg-slate-800 border border-slate-700'
                        : 'bg-slate-200 border border-slate-300'
                    }`}
                  >
                    <div
                      className="h-full bg-rose-500 transition-[width] duration-200"
                      style={{ width: `${hpPct}%` }}
                    />
                  </div>
                  <span
                    className={`font-mono text-[10px] font-bold tabular-nums shrink-0 ${
                      hasIllustratedBackdrop ? 'text-slate-100' : 'text-slate-700'
                    }`}
                  >
                    {unit.hp}/{unit.maxHp}
                  </span>
                </div>

                {/* Enemy Fatigue Bar right under HP */}
                <div
                  className="w-26 sm:w-30 flex items-center gap-1"
                  title={
                    enemyExhausted
                      ? 'Враг истощён: не может защищаться (+35% урона и выше шанс эффекта)'
                      : `Усталость врага: ${unit.fatigue}/${unit.maxFatigue}`
                  }
                >
                  <div
                    className={`flex-1 h-1 rounded-sm overflow-hidden ${
                      hasIllustratedBackdrop
                        ? 'bg-slate-800 border border-slate-700/90'
                        : 'bg-slate-200 border border-slate-300/80'
                    }`}
                  >
                    <div
                      className={`h-full transition-[width] duration-200 ${
                        enemyExhausted
                          ? 'bg-rose-500'
                          : enemyFatiguePct >= 70
                            ? 'bg-amber-400'
                            : 'bg-sky-400'
                      }`}
                      style={{ width: `${enemyFatiguePct}%` }}
                    />
                  </div>
                  <span
                    className={`font-mono text-[9px] font-bold tabular-nums shrink-0 ${
                      enemyExhausted
                        ? hasIllustratedBackdrop
                          ? 'text-rose-300'
                          : 'text-rose-600'
                        : enemyFatiguePct >= 70
                          ? hasIllustratedBackdrop
                            ? 'text-amber-300'
                            : 'text-amber-700'
                          : hasIllustratedBackdrop
                            ? 'text-sky-300'
                            : 'text-sky-700'
                    }`}
                  >
                    {enemyExhausted ? '+35%' : `${unit.fatigue}/${unit.maxFatigue}`}
                  </span>
                </div>

                {/* Active Enemy Debuffs */}
                {enemyDebuffs.length > 0 && !isDead && (
                  <div className="flex flex-wrap items-center justify-center gap-1 mt-0.5">
                    {enemyDebuffs.map(({ id, turns }) => {
                      const meta = SKIRMISH_DEBUFF_CATALOG[id];
                      return (
                        <span
                          key={`edeb-${unit.uid}-${id}`}
                          title={`${meta.name} (${turns} х.): ${meta.description}`}
                          className="px-1.5 py-0.5 rounded bg-purple-700 text-white font-mono text-[9px] font-bold leading-none shadow-xs"
                        >
                          {meta.shortLabel} {turns}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Distant enemy sprite facing forward toward the player */}
              {(() => {
                const isAmanFinalBoss = unit.spriteKey === 'aman_radiant_boss';
                return (
                  <>
                    <div
                      className={`relative p-1 rounded-xl transition-all duration-150 ${
                        isSelectedTarget
                          ? hasIllustratedBackdrop
                            ? 'ring-2 ring-rose-500 bg-rose-500/20 shadow-[0_0_20px_rgba(244,63,94,0.45)]'
                            : 'ring-2 ring-rose-600 bg-rose-50/70 shadow-sm'
                          : isActingEnemy
                            ? hasIllustratedBackdrop
                              ? 'ring-2 ring-amber-400 bg-amber-400/20 shadow-[0_0_20px_rgba(251,191,36,0.45)]'
                              : 'ring-2 ring-amber-500 bg-amber-50/70 shadow-sm'
                            : isTargetable
                              ? hasIllustratedBackdrop
                                ? 'group-hover:ring-2 group-hover:ring-amber-300/75 group-hover:bg-white/10'
                                : 'group-hover:ring-2 group-hover:ring-slate-400 group-hover:bg-slate-100/60'
                              : ''
                      }`}
                    >
                      <PixelEnemySprite
                        spriteKey={unit.spriteKey}
                        name={unit.name}
                        className={`${
                          isAmanFinalBoss
                            ? 'w-36 h-36 sm:w-48 sm:h-48'
                            : 'w-18 h-18 sm:w-24 sm:h-24'
                        } transition-[filter] duration-150 ${
                          isHit
                            ? 'brightness-150 saturate-150 drop-shadow-[0_0_16px_rgba(244,63,94,0.88)]'
                            : hasIllustratedBackdrop
                              ? 'drop-shadow-[0_8px_10px_rgba(0,0,0,0.65)]'
                              : 'drop-shadow-[0_6px_6px_rgba(15,23,42,0.16)]'
                        }`}
                      />
                    </div>

                    {/* Distant ground perspective shadow */}
                    <div
                      aria-hidden="true"
                      className={`${
                        isAmanFinalBoss ? 'w-28 sm:w-36 h-3.5' : 'w-14 sm:w-18 h-2.5'
                      } rounded-full blur-[2px] -mt-1.5 ${
                        hasIllustratedBackdrop ? 'bg-black/55' : 'bg-slate-900/16'
                      }`}
                    />
                  </>
                );
              })()}
            </button>
          );
        })}

        {/* NEAR FOREGROUND: PLAYER SQUAD (Larger over-the-shoulder perspective looking forward toward enemies) */}
        {playerUnits.map((unit, idx) => {
          const slot = playerSlots[idx] ?? { x: 36, y: 79 };
          const isDead = unit.hp <= 0;
          const isActingAttack =
            activeUnitUid === unit.uid &&
            !isDead &&
            (phase === 'PLAYER_SELECT' ||
              (phase === 'TYPING_CHALLENGE' && typingState?.role === 'attack') ||
              (phase === 'RESOLVE_ACTION' && lungeUid === unit.uid));
          const isTargetedDefense =
            enemyTargetUid === unit.uid &&
            !isDead &&
            (phase === 'ENEMY_INTENT' ||
              phase === 'DEFENSE_SELECT' ||
              (phase === 'TYPING_CHALLENGE' && typingState?.role === 'defense'));

          const showAttackMenu = activeUnitUid === unit.uid && !isDead && phase === 'PLAYER_SELECT';
          const showDefenseMenu = enemyTargetUid === unit.uid && !isDead && phase === 'DEFENSE_SELECT';

          const isLunging = lungeUid === unit.uid;
          const isHit = hitUids.includes(unit.uid);
          const unitPopups = popups.filter((p) => p.targetUid === unit.uid);

          return (
            <div
              key={unit.uid}
              style={{
                left: `${slot.x}%`,
                top: `${slot.y}%`,
                zIndex: showAttackMenu || showDefenseMenu ? 34 : 22 + idx,
                transform: `translate(-50%, -50%) ${
                  isLunging ? 'translateY(-54px) scale(0.88)' : isHit ? 'translateY(16px)' : ''
                }`,
              }}
              className={`absolute flex flex-col items-center transition-transform duration-150 ${
                isDead ? 'opacity-30 grayscale' : ''
              }`}
            >
              {/* CONTEXTUAL JRPG COMMAND MENU (TARGETS + SKILLS) RIGHT NEXT TO THE ACTIVE/DEFENDING UNIT */}
              {showAttackMenu && renderContextualJrpgMenu('attack', activePlayerAttackSkills, slot.x, unit)}
              {showDefenseMenu && renderContextualJrpgMenu('defense', activeDefenseSkills, slot.x, unit)}

              {/* Floating combat popups */}
              {unitPopups.length > 0 && (
                <div className="pointer-events-none absolute -top-12 inset-x-0 flex flex-col items-center gap-0.5 z-40">
                  {unitPopups.map((p) => (
                    <span
                      key={p.id}
                      className={`px-2.5 py-0.5 rounded font-mono text-xs sm:text-sm font-bold whitespace-nowrap shadow-sm animate-bounce ${
                        p.tone === 'crit'
                          ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-rose-500 text-slate-950 ring-2 ring-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.75)]'
                          : p.tone === 'dodge'
                            ? 'bg-blue-600 text-white'
                            : p.tone === 'heal'
                              ? 'bg-emerald-600 text-white'
                              : p.tone === 'cleanse'
                                ? 'bg-teal-300 text-slate-950'
                                : p.tone === 'buff'
                                  ? 'bg-amber-400 text-slate-950'
                                  : p.tone === 'rest'
                                    ? 'bg-teal-400 text-slate-950'
                                    : p.tone === 'fatigue'
                                      ? 'bg-sky-500 text-slate-950'
                                      : p.tone === 'debuff'
                                        ? 'bg-purple-600 text-white'
                                        : p.tone === 'counter'
                                          ? 'bg-amber-600 text-white'
                                          : p.tone === 'damage'
                                            ? 'bg-rose-600 text-white'
                                            : p.tone === 'fail'
                                              ? 'bg-rose-600 text-white'
                                              : 'bg-slate-900 text-amber-300'
                      }`}
                    >
                      {p.text}
                    </span>
                  ))}
                </div>
              )}

              {/* FFX-style active/incoming overhead triangle indicator */}
              <div className="mb-1 min-h-[22px] flex items-center justify-center">
                {isActingAttack && (
                  <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wider shadow-sm">
                    ▼ Ход
                  </span>
                )}
                {isTargetedDefense && (
                  <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold uppercase tracking-wider animate-pulse shadow-sm">
                    ▼ Под ударом
                  </span>
                )}
              </div>

              {/* Large Foreground Over-the-Shoulder Sprite */}
              <div
                className={`relative p-2 rounded-2xl transition-all duration-150 ${
                  isTargetedDefense
                    ? hasIllustratedBackdrop
                      ? 'ring-1 ring-rose-400/60 bg-rose-950/20 shadow-[0_0_24px_rgba(244,63,94,0.32)]'
                      : 'ring-2 ring-rose-500 bg-rose-50/75'
                    : isActingAttack
                      ? hasIllustratedBackdrop
                        ? 'ring-1 ring-emerald-400/45 bg-emerald-950/15 shadow-[0_0_22px_rgba(16,185,129,0.24)]'
                        : 'ring-2 ring-emerald-500 bg-emerald-50/65'
                      : ''
                }`}
              >
                {/* Deeper foreground contrast & warm over-the-shoulder rim depth (+ impact flash) */}
                <div
                  className={`transition-[filter] duration-150 ${
                    isHit
                      ? '[filter:brightness(1.4)_contrast(1.16)_drop-shadow(0_0_16px_rgba(244,63,94,0.88))]'
                      : '[filter:brightness(0.9)_contrast(1.08)]'
                  }`}
                >
                  {unit.spriteKind === 'hero' ? (
                    <PixelHeroSprite
                      classId={unit.classId}
                      gender={unit.gender}
                      className="w-28 h-28 sm:w-40 sm:h-40 drop-shadow-[0_14px_14px_rgba(15,23,42,0.25)]"
                    />
                  ) : (
                    <PixelNpcSprite
                      spriteKey={unit.spriteKey}
                      name={unit.name}
                      fallbackClassId={unit.classId}
                      fallbackGender={unit.gender}
                      className="w-24 h-24 sm:w-34 sm:h-34 drop-shadow-[0_14px_14px_rgba(15,23,42,0.25)]"
                    />
                  )}
                </div>
              </div>

              {/* Wide Foreground Perspective Contact Shadow */}
              <div
                aria-hidden="true"
                className="w-24 sm:w-32 h-3 rounded-full bg-slate-900/20 blur-[3px] -mt-2.5"
              />

              {/* Compact unit name plate under feet */}
              <div className="mt-1 px-2 py-0.5 rounded border border-slate-300 bg-white/95 text-[11px] font-bold text-slate-900 shadow-xs whitespace-nowrap">
                {unit.name}
              </div>
            </div>
          );
        })}

        {/* PROCEDURAL REALISTIC ELDORIA COMBAT VFX CANVAS */}
        <SkirmishVfxOverlay cues={vfxCues} />
        </div>

        {/* TOP-LEFT JRPG HELP / ACTION BANNER (Steady HUD outside shakable stage) */}
        <div className="pointer-events-none absolute top-3 left-3 sm:left-5 right-36 sm:right-52 z-20">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-slate-900/90 text-white text-xs sm:text-sm font-medium shadow-sm max-w-full">
            <span className="font-mono text-[10px] uppercase tracking-wider text-amber-400 shrink-0">
              БОЙ
            </span>
            <span className="truncate sm:whitespace-normal">{actionLog}</span>
          </div>
        </div>

        {/* TOP-RIGHT VERTICAL JRPG INITIATIVE TURN-ORDER RAIL (Steady HUD outside shakable stage) */}
        <div className="absolute top-3 right-3 sm:right-4 z-20 w-36 sm:w-48 rounded-xl border border-slate-300 bg-white/94 backdrop-blur-xs shadow-md overflow-hidden">
          <div className="px-2.5 py-1.5 bg-slate-900 text-white flex items-center justify-between text-[10px] font-mono uppercase tracking-wider">
            <span className="inline-flex items-center gap-1">
              <SkirmishDieBadge side="player" value={20} size={15} />
              <SkirmishDieBadge side="enemy" value={20} size={15} />
              <span className="ml-0.5">Очередь</span>
            </span>
            <span className="text-slate-400">Иниц.</span>
          </div>
          <div className="divide-y divide-slate-100 max-h-[268px] overflow-y-auto">
            {turnOrderUids.map((uid, idx) => {
              const unit = units.find((u) => u.uid === uid);
              if (!unit) return null;
              const isDead = unit.hp <= 0;
              const isCurrent =
                idx === turnCursor &&
                phase !== 'ROUND_INIT' &&
                phase !== 'ROUND_TRANSITION' &&
                phase !== 'SUMMARY';
              const isPlayer = unit.side === 'player';

              return (
                <div
                  key={`init-${uid}`}
                  title={`${unit.name}: d20(${unit.initiativeRoll}) + ловк.(${unit.initiativeBonus}) = ${unit.initiativeTotal}`}
                  className={`px-2 py-1.5 flex items-center justify-between gap-1.5 text-[11px] transition-colors ${
                    isDead
                      ? 'bg-slate-50 text-slate-400 line-through opacity-50'
                      : isCurrent
                        ? isPlayer
                          ? 'bg-emerald-600 text-white font-bold'
                          : 'bg-rose-600 text-white font-bold'
                        : isPlayer
                          ? 'bg-white text-slate-800'
                          : 'bg-rose-50/55 text-rose-950'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <SkirmishDieBadge side={unit.side} value={unit.initiativeRoll} size={19} />
                    <span className="truncate">{unit.name}</span>
                  </span>
                  <span
                    className={`font-mono text-[10px] tabular-nums shrink-0 ${
                      isCurrent ? 'text-white' : 'text-slate-500'
                    }`}
                  >
                    {isCurrent ? `◀ ${unit.initiativeTotal}` : unit.initiativeTotal}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* BOTTOM-RIGHT COMPACT JRPG PARTY HP & FATIGUE PANEL */}
        <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 z-20 w-60 sm:w-68 rounded-xl border border-slate-300 bg-slate-900/94 text-white p-2.5 shadow-lg">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400 pb-1 mb-1.5 border-b border-slate-700/80">
            <span>Отряд</span>
            <span>HP / Усталость</span>
          </div>
          <div className="space-y-2">
            {playerUnits.map((u) => {
              const pct = Math.max(0, Math.min(100, Math.round((u.hp / Math.max(1, u.maxHp)) * 100)));
              const fatiguePct = Math.max(
                0,
                Math.min(100, Math.round((u.fatigue / Math.max(1, u.maxFatigue)) * 100))
              );
              const uSkills = resolveUnitSkirmishSkills({
                classId: u.classId,
                level: u.level,
                equippedItemIds: u.equippedItemIds,
                equippedItemTags: u.equippedItemTags,
              });
              const isExhausted =
                isUnitExhaustedVulnerable(u, uSkills.defenseSkills) ||
                isUnitExhaustedVulnerable(u, uSkills.attackSkills);
              const unitDebuffs = getActiveDebuffList(u);
              const unitBuffs = getActiveBuffList(u);
              const isAct = activeUnitUid === u.uid && phase !== 'SUMMARY';
              const isTarget =
                enemyTargetUid === u.uid && (phase === 'ENEMY_INTENT' || phase === 'DEFENSE_SELECT');
              return (
                <div
                  key={`hud-${u.uid}`}
                  className={`rounded-md px-1.5 py-1 transition-colors ${
                    isTarget
                      ? 'bg-rose-500/25 ring-1 ring-rose-500/60'
                      : isAct
                        ? 'bg-emerald-500/20 ring-1 ring-emerald-500/50'
                        : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold text-white">{u.name}</span>
                    <span className="font-mono text-[11px] font-bold tabular-nums text-slate-200 shrink-0">
                      {u.hp}/{u.maxHp}
                    </span>
                  </div>
                  <div className="mt-0.5 h-1.5 rounded-xs bg-slate-700 overflow-hidden">
                    <div
                      className={`h-full transition-[width] duration-200 ${
                        pct > 45 ? 'bg-emerald-400' : pct > 20 ? 'bg-amber-400' : 'bg-rose-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  {/* Fatigue Bar */}
                  <div className="mt-1 flex items-center justify-between gap-2 text-[10px] font-mono">
                    <span
                      className={`inline-flex items-center gap-0.5 ${
                        isExhausted
                          ? 'text-rose-400 font-bold'
                          : fatiguePct >= 70
                            ? 'text-amber-300'
                            : 'text-sky-300/90'
                      }`}
                    >
                      <Flame className="w-2.5 h-2.5 shrink-0" />
                      <span>{isExhausted ? 'Уязвим (+35% ур.)' : 'Уст.'}</span>
                    </span>
                    <span className="tabular-nums text-slate-300">
                      {u.fatigue}/{u.maxFatigue}
                    </span>
                  </div>
                  <div className="mt-0.5 h-1 rounded-xs bg-slate-700/90 overflow-hidden">
                    <div
                      className={`h-full transition-[width] duration-200 ${
                        isExhausted
                          ? 'bg-rose-500'
                          : fatiguePct >= 70
                            ? 'bg-amber-400'
                            : 'bg-sky-400'
                      }`}
                      style={{ width: `${fatiguePct}%` }}
                    />
                  </div>
                  {/* Active Buffs & Debuffs */}
                  {(unitBuffs.length > 0 || unitDebuffs.length > 0) && u.hp > 0 && (
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {unitBuffs.map(({ id, turns }) => {
                        const meta = SKIRMISH_BUFF_CATALOG[id];
                        return (
                          <span
                            key={`pbuff-${u.uid}-${id}`}
                            title={`${meta.name} (${turns} х.): ${meta.description}`}
                            className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-mono text-[9px] font-bold leading-none"
                          >
                            +{meta.shortLabel} {turns}
                          </span>
                        );
                      })}
                      {unitDebuffs.map(({ id, turns }) => {
                        const meta = SKIRMISH_DEBUFF_CATALOG[id];
                        return (
                          <span
                            key={`pdeb-${u.uid}-${id}`}
                            title={`${meta.name} (${turns} х.): ${meta.description}`}
                            className="px-1.5 py-0.5 rounded bg-purple-600/90 text-white font-mono text-[9px] font-bold leading-none"
                          >
                            {meta.shortLabel} {turns}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* BOTTOM-LEFT SUBTLE KEYBOARD CONTROLS LEGEND */}
        <div className="pointer-events-none hidden md:flex absolute bottom-3 left-4 z-20 items-center gap-3 px-3 py-1.5 rounded-lg border border-slate-200 bg-white/90 text-[11px] text-slate-600 shadow-xs">
          <span>
            <strong className="font-mono text-slate-900">↑↓</strong> выбор
          </span>
          <span>
            <strong className="font-mono text-slate-900">←→ / Enter</strong> цель ↔ действие
          </span>
          <span>
            <strong className="font-mono text-slate-900">I</strong> припасы
          </span>
          <span>
            <strong className="font-mono text-slate-900">
              1–{Math.max(4, activePlayerAttackSkills.length)}
            </strong>{' '}
            быстрый выбор
          </span>
        </div>

        {/* CENTER FLOATING ENGLISH TYPING CHALLENGE WINDOW OVER THE MIDDLE OF THE BATTLE */}
        {phase === 'TYPING_CHALLENGE' && typingState && (
          <div
            onClick={() => typingInputRef.current?.focus()}
            className="absolute inset-0 z-50 flex items-center justify-center bg-white/55 backdrop-blur-[2px] p-4 cursor-text"
          >
            {/* Invisible mobile-friendly text input with RU->EN conversion */}
            <input
              ref={typingInputRef}
              type="text"
              value=""
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-label="Ввод английского слова для активации умения"
              onChange={(e) => {
                const val = e.target.value;
                if (val.length > 0) {
                  const lastCh = val[val.length - 1];
                  const mapped = mapCharToLatinKey(lastCh);
                  handleNormalizedLatinChar(mapped, mapped === ' ' ? 'Пробел' : mapped);
                }
              }}
              className="sr-only"
            />

            <div className="w-fit min-w-[min(100%,22rem)] sm:min-w-[34rem] max-w-[min(96vw,68rem)] rounded-2xl border-2 border-slate-900 bg-slate-900 text-white p-5 sm:p-6 shadow-[0_24px_60px_rgba(15,23,42,0.38)] flex flex-col items-center gap-3.5">
              <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                <div className="flex items-center gap-2">
                  <Keyboard className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="font-semibold text-white">
                    {typingState.role === 'attack' ? 'Атака' : 'Защита'}:{' '}
                    <span className="text-amber-300">{typingState.skill.name}</span>
                  </span>
                </div>
                <div
                  className={`font-mono text-base font-bold tabular-nums flex items-center gap-1 ${
                    typingState.outcome === 'typo' || typingState.outcome === 'timeout'
                      ? 'text-rose-400'
                      : typingState.outcome === 'success'
                        ? 'text-emerald-400'
                        : typingProgressPct < 30
                          ? 'text-rose-400'
                          : 'text-amber-300'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                  <span>{(typingRemainingMs / 1000).toFixed(1)}с</span>
                </div>
              </div>

              {typingState.isFocused && (
                <div className="w-full rounded-lg border border-emerald-400/50 bg-emerald-950/70 px-3 py-1.5 text-center text-xs font-semibold text-emerald-200">
                  Ясный ум: время на ввод увеличено на 25% · иммунитет к Дезориентации
                </div>
              )}

              {typingState.isDisoriented && (
                <div className="w-full rounded-lg border border-purple-400/50 bg-purple-950/70 px-3 py-1.5 text-center text-xs font-semibold text-purple-200">
                  Дезориентация: слово длиннее на ступень · время ввода снижено на 25%
                </div>
              )}

              {/* Crisp High-Contrast Word / Phrase Prompt Box */}
              <div
                className={`w-full rounded-xl border-2 px-4 py-4 sm:px-6 sm:py-5 flex flex-wrap items-center justify-center gap-x-0.5 gap-y-2 font-mono text-2xl sm:text-4xl font-bold tracking-wider transition-colors ${
                  typingState.outcome === 'success'
                    ? 'border-emerald-400 bg-emerald-950/70'
                    : typingState.outcome === 'typo' || typingState.outcome === 'timeout'
                      ? 'border-rose-500 bg-rose-950/80'
                      : 'border-slate-300 bg-white text-slate-900'
                }`}
              >
                {(() => {
                  const groups: Array<Array<{ ch: string; idx: number }>> = [];
                  let currentGroup: Array<{ ch: string; idx: number }> = [];
                  for (let i = 0; i < typingState.targetText.length; i += 1) {
                    const ch = typingState.targetText[i];
                    currentGroup.push({ ch, idx: i });
                    if (ch === ' ') {
                      groups.push(currentGroup);
                      currentGroup = [];
                    }
                  }
                  if (currentGroup.length > 0) {
                    groups.push(currentGroup);
                  }
                  return groups.map((group, gIdx) => (
                    <span
                      key={`grp-${gIdx}`}
                      className="inline-flex flex-nowrap items-center gap-0.5 whitespace-nowrap"
                    >
                      {group.map(({ ch, idx }) => {
                        const isTyped = idx < typingState.typedCount;
                        const isCurrent =
                          idx === typingState.typedCount && typingState.outcome === 'pending';
                        const isErrorSlot =
                          idx === typingState.typedCount && typingState.outcome === 'typo';
                        const displayChar =
                          ch === ' ' ? (isCurrent || isErrorSlot ? '␣' : '\u00A0') : ch;

                        return (
                          <span
                            key={`ch-${idx}`}
                            className={`inline-flex items-center justify-center min-w-[18px] sm:min-w-[24px] px-0.5 rounded transition-colors ${
                              typingState.outcome === 'success'
                                ? 'text-emerald-300'
                                : isErrorSlot
                                  ? 'bg-rose-600 text-white'
                                  : isTyped
                                    ? 'text-emerald-600 bg-emerald-100'
                                    : isCurrent
                                      ? 'bg-slate-900 text-white'
                                      : typingState.outcome === 'typo' ||
                                          typingState.outcome === 'timeout'
                                        ? 'text-rose-200/70'
                                        : 'text-slate-700'
                            }`}
                          >
                            {displayChar}
                          </span>
                        );
                      })}
                    </span>
                  ));
                })()}
              </div>

              {/* Countdown progress bar */}
              <div className="w-full h-2.5 rounded-sm bg-slate-800 overflow-hidden border border-slate-700">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    typingState.outcome === 'success'
                      ? 'bg-emerald-400'
                      : typingState.outcome === 'typo' || typingState.outcome === 'timeout'
                        ? 'bg-rose-500'
                        : typingProgressPct < 30
                          ? 'bg-rose-500'
                          : typingProgressPct < 55
                            ? 'bg-amber-400'
                            : 'bg-emerald-400'
                  }`}
                  style={{ width: `${typingProgressPct}%` }}
                />
              </div>

              {/* Live status feedback */}
              <div className="min-h-[20px] flex items-center justify-center text-xs sm:text-sm font-semibold text-center">
                {typingState.outcome === 'success' ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Точно! Умение выполняется на 100% силы</span>
                  </span>
                ) : typingState.outcome === 'typo' ? (
                  <span className="inline-flex items-center gap-1.5 text-rose-400">
                    <XCircle className="w-4 h-4" />
                    <span>
                      Опечатка («{typingState.wrongKey}») — эффективность снижена на 70% (сила 30%)
                    </span>
                  </span>
                ) : typingState.outcome === 'timeout' ? (
                  <span className="inline-flex items-center gap-1.5 text-rose-400">
                    <XCircle className="w-4 h-4" />
                    <span>Время вышло — эффективность снижена на 70% (сила 30%)</span>
                  </span>
                ) : (
                  <span className="text-slate-300 font-normal text-xs">
                    Строгий режим (ошибка = сила -70%) · Раскладки EN и RU распознаются автоматически
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* PRE-COMBAT INTERACTIVE SKIRMISH RULES TUTORIAL */}
        {phase === 'TUTORIAL' && (
          <SkirmishTutorialModal
            stepIndex={tutorialStepIndex}
            waves={activeConfig.waves}
            onStepChange={setTutorialStepIndex}
            onStartBattle={handleStartFromTutorial}
          />
        )}

        {/* ANIMATED INITIATIVE DICE ROLL & COMPARISON MODAL */}
        {phase === 'ROUND_INIT' && units.length > 0 && (
          <SkirmishInitiativeDiceModal
            roundNumber={roundNumber}
            maxRounds={activeConfig.maxRounds}
            units={units}
            turnOrderUids={turnOrderUids}
            onContinue={handleDismissInitiative}
          />
        )}

        {/* ROUND TRANSITION CENTER BANNER */}
        {phase === 'ROUND_TRANSITION' && (
          <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-white/60 backdrop-blur-[1px]">
            <div className="px-6 py-4 rounded-xl bg-slate-900 text-white border border-slate-700 shadow-xl text-center">
              <div className="text-xs font-mono uppercase tracking-widest text-amber-400">
                Раунд {roundNumber} завершён
              </div>
              <div className="mt-1 font-display text-xl sm:text-2xl font-bold">
                Выходит следующий отряд врагов
              </div>
              <div className="mt-1.5 text-xs text-emerald-300">
                Здоровье +50% · усталость −50% · перезарядка всех навыков сброшена
              </div>
            </div>
          </div>
        )}

        {/* VICTORY / DEFEAT SUMMARY MODAL OVER WHITE ARENA */}
        {phase === 'SUMMARY' && finalOutcome && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-white/85 backdrop-blur-[2px] p-4">
            <div className="w-full max-w-md rounded-2xl border border-slate-300 bg-slate-900 text-white p-5 sm:p-6 shadow-2xl">
              <div className="flex items-center gap-3">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                    finalOutcome === 'victory'
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                      : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                  }`}
                >
                  {finalOutcome === 'victory' ? (
                    <Trophy className="w-6 h-6" />
                  ) : (
                    <XCircle className="w-6 h-6" />
                  )}
                </div>
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    {activeConfig.mode === 'sandbox' && !activeConfig.tutorialQuestId
                      ? `Тестовая стычка · ${activeConfig.locationName ?? activeSkirmishArena?.name ?? 'Песочница'}`
                      : [
                          activeConfig.questTitle ?? activeConfig.title,
                          activeConfig.locationName ?? activeSkirmishArena?.name ?? null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                    {finalOutcome === 'victory' ? 'Победа в стычке!' : 'Отряд повержен'}
                  </h2>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg bg-slate-800/90 border border-slate-700 p-2.5">
                  <div className="text-slate-400">Пройдено раундов</div>
                  <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-white">
                    {stats.roundsCleared} / {activeConfig.maxRounds}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-800/90 border border-slate-700 p-2.5">
                  <div className="text-slate-400">Повержено врагов</div>
                  <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-white">
                    {stats.enemiesDefeated}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-800/90 border border-slate-700 p-2.5">
                  <div className="text-slate-400">Точность ввода</div>
                  <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-emerald-400">
                    {typingAccuracyPct}%{' '}
                    <span className="text-xs font-normal text-slate-400">
                      ({stats.typingSuccesses}/{totalTypingAttempts})
                    </span>
                  </div>
                </div>
                <div className="rounded-lg bg-slate-800/90 border border-slate-700 p-2.5">
                  <div className="text-slate-400">Нанесено / Блокировано</div>
                  <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-amber-300">
                    {stats.damageDealt} / {stats.damageMitigated}
                  </div>
                </div>
                <div className="col-span-2 rounded-lg bg-slate-800/90 border border-slate-700 p-2.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-slate-300">
                    <Flame className="w-3.5 h-3.5 text-sky-400" />
                    <span>Накоплено усталости за стычку</span>
                  </span>
                  <span className="font-mono text-base font-bold tabular-nums text-sky-300">
                    +{stats.fatigueSpent}
                  </span>
                </div>
                {stats.itemsUsed > 0 && (
                  <div className="col-span-2 rounded-lg bg-slate-800/90 border border-slate-700 p-2.5 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-slate-300">
                      <Backpack className="w-3.5 h-3.5 text-amber-400" />
                      <span>Использовано припасов</span>
                    </span>
                    <span className="font-mono text-base font-bold tabular-nums text-amber-300">
                      {stats.itemsUsed}
                    </span>
                  </div>
                )}
              </div>

              {activeConfig.tutorialQuestId && finalOutcome === 'victory' ? (
                completionStatus === 'error' ? (
                  <div className="mt-3 rounded-lg border border-red-400/45 bg-red-950/55 px-3 py-2 text-xs text-red-200">
                    {completionError ??
                      'Не удалось отправить результат победы на сервер. Повторите попытку, чтобы не потерять прогресс стычки.'}
                  </div>
                ) : completionStatus === 'saving' ? (
                  <p className="mt-3 text-xs text-amber-200/95">
                    Сохраняем победу в стычке «{activeConfig.title}» на сервере…
                  </p>
                ) : (
                  <p className="mt-3 text-xs text-emerald-300/95">
                    {activeConfig.victoryNotice ??
                      `Стычка «${activeConfig.title}» пройдена! Нажмите «Завершить стычку», чтобы продолжить задание «${activeConfig.questTitle ?? activeConfig.title}».`}
                  </p>
                )
              ) : activeConfig.mode === 'sandbox' ? (
                <p className="mt-3 text-xs text-slate-400">
                  Режим песочницы: здоровье, усталость и инвентарь вашего героя в Элдории остались
                  без изменений.
                </p>
              ) : null}

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                {finalOutcome !== 'victory' && (
                  <button
                    type="button"
                    onClick={handleReplay}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Сыграть ещё раз</span>
                  </button>
                )}
                {activeConfig.tutorialQuestId &&
                  finalOutcome === 'victory' &&
                  completionStatus === 'error' &&
                  onRetryComplete && (
                    <button
                      type="button"
                      onClick={() => void onRetryComplete()}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Повторить отправку</span>
                    </button>
                  )}
                <button
                  type="button"
                  disabled={
                    isWaitingExit ||
                    (Boolean(activeConfig.tutorialQuestId) &&
                      finalOutcome === 'victory' &&
                      completionStatus === 'saving')
                  }
                  onClick={() =>
                    void handleSafeExit(
                      Boolean(
                        activeConfig.tutorialQuestId &&
                          finalOutcome === 'victory' &&
                          completionStatus === 'error'
                      )
                    )
                  }
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-bold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait whitespace-nowrap ${
                    finalOutcome === 'victory' && completionStatus !== 'error'
                      ? activeConfig.tutorialQuestId
                        ? 'bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E]'
                        : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                      : 'border border-slate-600 bg-slate-800 hover:bg-slate-700 text-white font-semibold'
                  }`}
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>
                    {completionStatus === 'saving' || isWaitingExit
                      ? 'Сохраняем победу…'
                      : completionStatus === 'error' &&
                          activeConfig.tutorialQuestId &&
                          finalOutcome === 'victory'
                        ? 'Выйти без сохранения'
                        : 'Завершить стычку'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
        </>
        )}
      </div>
    </div>
  );
}
