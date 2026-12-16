import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Backpack,
  CheckCircle2,
  Coins,
  Compass,
  Crown,
  Dice5,
  Flame,
  Heart,
  List,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  RefreshCw,
  ScrollText,
  Shield,
  ShoppingBag,
  Sparkles,
  Swords,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../components/Layout';
import { getEquipmentClasses, RPG_CLASS_LIST, resolveCharacterClass } from '../../idleRpg/classes';
import { getEquipmentById, getEquipmentByIds } from '../../idleRpg/equipment';
import { RPG_QUEST_LIST, TALISMAN_STORY_QUESTS } from '../../idleRpg/quests';
import {
  getNpcVoiceTone,
  isRpgSfxMuted,
  playAllTwelveTalismansSfx,
  playDialogueSceneSfx,
  playNpcDialogueOpenSfx,
  playQuestAcceptSfx,
  playQuestChoiceOutcomeSfx,
  playQuestCompleteSfx,
  playTalismanObtainSfx,
  playTalismanVaultSfx,
  setRpgSfxMuted,
} from '../../idleRpg/soundEffects';
import { getTalismanById, RPG_TALISMAN_LIST, sumTalismanBonuses } from '../../idleRpg/talismans';
import {
  getLocationById,
  RPG_ENEMY_MAP,
  RPG_LOCATION_LIST,
  RPG_NPC_LIST,
  RPG_NPC_MAP,
} from '../../idleRpg/world';
import {
  EQUIPMENT_SLOT_LABELS,
  EQUIPMENT_SLOT_ORDER,
  RPG_LOCATION_KIND_META,
  RPG_RARITY_META,
  RPG_STAT_LABELS,
  type EquipmentSlot,
  type EquipmentTemplate,
  type IdleRpgStateDTO,
  type IdleSummaryReportDTO,
  type LocationAmbientNpc,
  type QuestCheckOutcomeDTO,
  type QuestCompletionRewardDTO,
  type QuestStatCheck,
  type RpgClassId,
  type RpgStatsBlock,
} from '../../types';
import { RPG_GENDER_LABELS } from '../../idleRpg/characterCreation';
import { PixelEnemySprite, PixelEquipIcon, PixelHeroSprite, PixelNpcSprite } from './PixelSprites';
import {
  CharacterCreationScreen,
  type CharacterCreationSubmitPayload,
} from './CharacterCreationScreen';
import { WorldMapPanel } from './WorldMapPanel';

type AdventureTab = 'locations' | 'npcs' | 'quests' | 'log';

function computeCheckSuccessChance(
  check: QuestStatCheck,
  stats: RpgStatsBlock,
  classId: RpgClassId
): { chancePct: number; statBonus: number; classBonus: number } {
  const statBonus = stats[check.stat] * 2;
  const classBonus = check.favoredClasses?.includes(classId) ? 4 : 0;
  // Natural 1 always fails, natural 20 always succeeds
  let winningRolls = 0;
  for (let d = 1; d <= 20; d++) {
    if (d === 20 || (d !== 1 && d + statBonus + classBonus >= check.dc)) {
      winningRolls += 1;
    }
  }
  return {
    chancePct: Math.round((winningRolls / 20) * 100),
    statBonus,
    classBonus,
  };
}

function formatStatBadges(stats: Partial<RpgStatsBlock>): string[] {
  const out: string[] = [];
  if (stats.damage) out.push(`+${stats.damage} Урон`);
  if (stats.defense) out.push(`+${stats.defense} Защ`);
  if (stats.maxHp) out.push(`+${stats.maxHp} HP`);
  if (stats.critChance) out.push(`+${stats.critChance}% Крит`);
  if (stats.strength) out.push(`+${stats.strength} Сил`);
  if (stats.agility) out.push(`+${stats.agility} Лов`);
  if (stats.intellect) out.push(`+${stats.intellect} Инт`);
  if (stats.charisma) out.push(`+${stats.charisma} Хар`);
  return out;
}

const COMPARE_STAT_DEFS: readonly {
  key: keyof RpgStatsBlock;
  shortLabel: string;
  suffix: string;
}[] = [
  { key: 'damage', shortLabel: 'Урон', suffix: '' },
  { key: 'defense', shortLabel: 'Защ', suffix: '' },
  { key: 'maxHp', shortLabel: 'HP', suffix: '' },
  { key: 'critChance', shortLabel: 'Крит', suffix: '%' },
  { key: 'strength', shortLabel: 'Сил', suffix: '' },
  { key: 'agility', shortLabel: 'Лов', suffix: '' },
  { key: 'intellect', shortLabel: 'Инт', suffix: '' },
  { key: 'charisma', shortLabel: 'Хар', suffix: '' },
];

interface StatComparisonItem {
  key: keyof RpgStatsBlock;
  shortLabel: string;
  suffix: string;
  itemValue: number;
  equippedValue: number;
  diff: number;
}

function compareEquipmentStats(
  itemStats: Partial<RpgStatsBlock>,
  equippedStats: Partial<RpgStatsBlock> | null
): StatComparisonItem[] {
  const entries: StatComparisonItem[] = [];
  for (const def of COMPARE_STAT_DEFS) {
    const itemValue = itemStats[def.key] ?? 0;
    const equippedValue = equippedStats?.[def.key] ?? 0;
    if (itemValue === 0 && equippedValue === 0) continue;
    entries.push({
      key: def.key,
      shortLabel: def.shortLabel,
      suffix: def.suffix,
      itemValue,
      equippedValue,
      diff: itemValue - equippedValue,
    });
  }
  return entries;
}

export function IdleRpgPage() {
  const { user, updateBalanceLocal } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<AdventureTab>('locations');
  const [locationsView, setLocationsView] = useState<'map' | 'list'>('map');
  const [inventoryTab, setInventoryTab] = useState<'bag' | 'seals'>('bag');
  const [selectedNpcId, setSelectedNpcId] = useState<string | null>(null);
  const [stageDialogueNpcId, setStageDialogueNpcId] = useState<string | null>(null);
  const [stageQuestId, setStageQuestId] = useState<string | null>(null);
  const [stageCompletion, setStageCompletion] = useState<QuestCompletionRewardDTO | null>(null);
  const [activeZoneId, setActiveZoneId] = useState<string | null>(null);
  const [panoramaLocked, setPanoramaLocked] = useState<boolean>(false);
  const [activeAmbientNpc, setActiveAmbientNpc] = useState<LocationAmbientNpc | null>(null);
  const [dismissedReport, setDismissedReport] = useState<boolean>(false);
  const [latestIdleReport, setLatestIdleReport] = useState<IdleSummaryReportDTO | null>(null);
  const [latestCompletion, setLatestCompletion] = useState<QuestCompletionRewardDTO | null>(null);
  const [latestOutcome, setLatestOutcome] = useState<QuestCheckOutcomeDTO | null>(null);
  const [showClassGuide, setShowClassGuide] = useState<boolean>(false);
  const [tickProgress, setTickProgress] = useState<number>(0);
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => isRpgSfxMuted());

  const handleToggleSfx = useCallback(() => {
    setSfxMuted((prev) => {
      const next = !prev;
      setRpgSfxMuted(next);
      if (!next) {
        playDialogueSceneSfx();
      }
      return next;
    });
  }, []);

  const stageSectionRef = useRef<HTMLElement | null>(null);
  const pendingNpcAfterTravelRef = useRef<string | null>(null);

  const stateQuery = useQuery({
    queryKey: ['idle-rpg-state'],
    queryFn: api.getIdleRpgState,
  });

  const state = stateQuery.data;

  const syncState = useCallback(
    (next: IdleRpgStateDTO) => {
      queryClient.setQueryData(['idle-rpg-state'], next);
      updateBalanceLocal(next.hero.coins_balance);
      if (next.idle_report && next.idle_report.ticks_processed >= 2) {
        setLatestIdleReport(next.idle_report);
        setDismissedReport(false);
      }
    },
    [queryClient, updateBalanceLocal]
  );

  // Capture initial offline report when state first loads (only after character creation)
  useEffect(() => {
    if (
      state?.hero.character_created &&
      state?.idle_report &&
      state.idle_report.ticks_processed >= 2 &&
      !latestIdleReport
    ) {
      setLatestIdleReport(state.idle_report);
      setDismissedReport(false);
    }
    if (state) {
      updateBalanceLocal(state.hero.coins_balance);
    }
  }, [state, latestIdleReport, updateBalanceLocal]);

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
      queryClient.setQueryData(['idle-rpg-state'], next);
      updateBalanceLocal(next.hero.coins_balance);
    },
  });

  // Live idle heartbeat: progress bar + automatic server tick every 6s while page is open
  const tickIntervalMs = state?.tick_interval_ms ?? 6000;
  useEffect(() => {
    if (!state || !state.hero.character_created) return;
    let elapsed = 0;
    const stepMs = 200;
    const timer = window.setInterval(() => {
      elapsed += stepMs;
      setTickProgress(Math.min(100, Math.round((elapsed / tickIntervalMs) * 100)));
      if (elapsed >= tickIntervalMs) {
        elapsed = 0;
        setTickProgress(0);
        if (!tickMutation.isPending) {
          tickMutation.mutate();
        }
      }
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [state?.hero.character_created, state?.hero.location_id, tickIntervalMs]);

  const travelMutation = useMutation({
    mutationFn: (locationId: string) => api.travelIdleRpg(locationId),
    onSuccess: (next) => {
      syncState(next);
      const loc = getLocationById(next.hero.location_id);
      if (loc) notify(`Герой прибыл в «${loc.name}».`, 'info');
    },
    onError: handleError,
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
      notify('Снаряжение добавлено в рюкзак героя!', 'success');
    },
    onError: handleError,
  });

  const restMutation = useMutation({
    mutationFn: api.restIdleRpg,
    onSuccess: (next) => {
      syncState(next);
      notify('Здоровье полностью восстановлено!', 'success');
    },
    onError: handleError,
  });

  const acceptQuestMutation = useMutation({
    mutationFn: (questId: string) => api.acceptIdleRpgQuest(questId),
    onSuccess: (next, questId) => {
      syncState(next);
      const acceptedDef = RPG_QUEST_LIST.find((q) => q.id === questId);
      if (acceptedDef) {
        setSelectedNpcId(acceptedDef.npcId);
        setStageDialogueNpcId(acceptedDef.npcId);
        setStageQuestId(acceptedDef.id);
        setStageCompletion(null);
        setLatestOutcome(null);
        const loc = getLocationById(next.hero.location_id);
        const matchingZone = loc?.zones?.find((z) => z.npcIds.includes(acceptedDef.npcId));
        if (matchingZone) {
          setActiveZoneId(matchingZone.id);
        }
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
    onSuccess: ({ state: next, completion, outcome }) => {
      syncState(next);
      setLatestOutcome(outcome);
      if (completion) {
        const completedDef = RPG_QUEST_LIST.find((q) => q.id === completion.quest_id);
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
        queryClient.invalidateQueries({ queryKey: ['my-transactions'] });
        queryClient.invalidateQueries({ queryKey: ['den'] });
        const grantedTalisman = completion.talisman_granted
          ? getTalismanById(completion.talisman_granted)
          : null;
        const submittedTalisman = completion.talisman_submitted
          ? getTalismanById(completion.talisman_submitted)
          : null;
        notify(
          `Квест «${completion.quest_title}» выполнен!${
            grantedTalisman ? ` · Бафф: ${grantedTalisman.name}!` : ''
          }${submittedTalisman ? ` · ${submittedTalisman.name} сдана в Хранилище!` : ''}${
            completion.site_coins_awarded > 0 ? ` +${completion.site_coins_awarded} Е` : ''
          }${completion.site_item_awarded ? ` · Реликвия «${completion.site_item_awarded.name}»` : ''}`,
          'success'
        );
      } else {
        playQuestChoiceOutcomeSfx(outcome.passed);
      }
    },
    onError: handleError,
  });

  const currentLocation = useMemo(
    () => (state ? getLocationById(state.hero.location_id) ?? RPG_LOCATION_LIST[0] : RPG_LOCATION_LIST[0]),
    [state]
  );

  const locationZones = currentLocation.zones ?? [];
  const hasPanoramicZones = locationZones.length > 0;

  const scrollToStage = useCallback(() => {
    if (typeof window === 'undefined' || !stageSectionRef.current) return;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    stageSectionRef.current.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'nearest',
    });
  }, []);

  // Reset zoomed zone & townsfolk speech bubble when changing locations (or focus pending NPC after travel)
  useEffect(() => {
    const pendingNpcId = pendingNpcAfterTravelRef.current;
    if (pendingNpcId) {
      const pendingNpc = RPG_NPC_MAP[pendingNpcId];
      if (pendingNpc && pendingNpc.locationId === currentLocation.id) {
        pendingNpcAfterTravelRef.current = null;
        const matchingZone = (currentLocation.zones ?? []).find((z) =>
          z.npcIds.includes(pendingNpcId)
        );
        setActiveZoneId(matchingZone?.id ?? null);
        setSelectedNpcId(pendingNpcId);
        setStageDialogueNpcId(pendingNpcId);
        setStageQuestId(null);
        setStageCompletion(null);
        setActiveAmbientNpc(null);
        setPanoramaLocked(false);
        playNpcDialogueOpenSfx(getNpcVoiceTone(pendingNpcId));
        return;
      }
    }
    setActiveZoneId(null);
    setPanoramaLocked(false);
    setActiveAmbientNpc(null);
    setStageDialogueNpcId(null);
    setStageQuestId(null);
    setStageCompletion(null);
  }, [currentLocation.id, currentLocation.zones]);

  const activeZone = useMemo(
    () => (activeZoneId ? locationZones.find((z) => z.id === activeZoneId) ?? null : null),
    [activeZoneId, locationZones]
  );

  const cameraTransformStyle = useMemo<React.CSSProperties>(() => {
    if (!activeZone) {
      return {
        transformOrigin: '0% 0%',
        transform: 'translate3d(0%, 0%, 0) scale(1)',
      };
    }
    const z = activeZone.zoom;
    const minT = 100 - 100 * z;
    const tx = Math.max(minT, Math.min(0, 50 - activeZone.focusX * z));
    const ty = Math.max(minT, Math.min(0, 50 - activeZone.focusY * z));
    return {
      transformOrigin: '0% 0%',
      transform: `translate3d(${tx}%, ${ty}%, 0) scale(${z})`,
    };
  }, [activeZone]);

  const locationNpcs = useMemo(
    () => RPG_NPC_LIST.filter((n) => n.locationId === currentLocation.id),
    [currentLocation.id]
  );

  const stageNpcs = useMemo(() => {
    if (hasPanoramicZones) {
      if (!activeZone) return [];
      return activeZone.npcIds
        .map((id) => RPG_NPC_MAP[id])
        .filter((n): n is NonNullable<typeof n> => Boolean(n));
    }
    return locationNpcs.slice(0, 2);
  }, [hasPanoramicZones, activeZone, locationNpcs]);

  const stageAmbientNpcs = useMemo(
    () => (activeZone?.ambientNpcs ? [...activeZone.ambientNpcs] : []),
    [activeZone]
  );

  const handleSelectZone = useCallback(
    (zoneId: string | null) => {
      setActiveZoneId(zoneId);
      setActiveAmbientNpc(null);
      setStageQuestId(null);
      setStageCompletion(null);
      setPanoramaLocked(zoneId === null && currentLocation.type === 'hostile');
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
    [locationZones, currentLocation.type, stageDialogueNpcId]
  );

  const handleFocusNpc = useCallback(
    (npcId: string, openInStage = true) => {
      setSelectedNpcId(npcId);
      setActiveAmbientNpc(null);
      const matchingZone = locationZones.find((z) => z.npcIds.includes(npcId));
      if (matchingZone) {
        setActiveZoneId(matchingZone.id);
      }
      if (openInStage) {
        setStageDialogueNpcId(npcId);
        setStageQuestId(null);
        setStageCompletion(null);
        playNpcDialogueOpenSfx(getNpcVoiceTone(npcId));
      }
    },
    [locationZones]
  );

  const activeNpc = useMemo(() => {
    if (locationNpcs.length === 0) return null;
    if (selectedNpcId && locationNpcs.some((n) => n.id === selectedNpcId)) {
      return RPG_NPC_MAP[selectedNpcId];
    }
    return locationNpcs[0];
  }, [locationNpcs, selectedNpcId]);

  const equippedBySlot = useMemo(() => {
    const map: Partial<Record<EquipmentSlot, IdleRpgStateDTO['inventory'][number]>> = {};
    if (!state) return map;
    for (const item of state.inventory) {
      if (item.equipped_slot) {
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
        } else if (equippedBySlot[slot]) {
          simulated.push(equippedBySlot[slot]!.template);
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
      return RPG_ENEMY_MAP[state.active_combat.enemy_id] ?? null;
    }
    const idx = (state?.hero.battles_won ?? 0) % currentLocation.enemyIds.length;
    return RPG_ENEMY_MAP[currentLocation.enemyIds[idx]] ?? null;
  }, [currentLocation, state?.active_combat, state?.hero.battles_won]);

  // Auto-glide panoramic camera onto the active enemy's hunting zone in hostile locations
  useEffect(() => {
    if (
      currentLocation.type !== 'hostile' ||
      !stageEnemy ||
      locationZones.length === 0 ||
      panoramaLocked
    ) {
      return;
    }
    const enemyZone = locationZones.find((z) => z.enemyIds?.includes(stageEnemy.id));
    if (enemyZone) {
      setActiveZoneId(enemyZone.id);
    }
  }, [currentLocation.type, stageEnemy, locationZones, panoramaLocked]);

  const activeCombat =
    currentLocation.type === 'hostile' &&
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

  const heldTalismanIds = hero.held_talisman_ids ?? [];
  const vaultedTalismanIds = hero.vaulted_talisman_ids ?? [];
  const heldTalismans = heldTalismanIds
    .map((id) => getTalismanById(id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));
  const allTwelveTalismansHeld = heldTalismans.length === RPG_TALISMAN_LIST.length;
  const combinedTalismanBonuses =
    heldTalismanIds.length > 0 ? sumTalismanBonuses(heldTalismanIds) : null;

  const completedStoryCount = TALISMAN_STORY_QUESTS.filter((q) =>
    state.completed_quest_ids.includes(q.id)
  ).length;
  const activeStoryQuestDef =
    TALISMAN_STORY_QUESTS.find((q) => state.active_quests.some((aq) => aq.quest_id === q.id)) ??
    null;
  const nextStoryQuestDef =
    TALISMAN_STORY_QUESTS.find(
      (q) =>
        !state.completed_quest_ids.includes(q.id) &&
        !state.active_quests.some((aq) => aq.quest_id === q.id) &&
        (!q.prerequisiteQuestId || state.completed_quest_ids.includes(q.prerequisiteQuestId))
    ) ?? null;

  const npcHasReadyQuest = (npcId: string): boolean =>
    RPG_QUEST_LIST.some((q) => {
      if (q.npcId !== npcId) return false;
      if (state.active_quests.some((aq) => aq.quest_id === q.id)) return false;
      if (state.completed_quest_ids.includes(q.id)) return false;
      if (q.repeatableDaily && state.daily_completed_quest_ids.includes(q.id)) return false;
      if (q.prerequisiteQuestId && !state.completed_quest_ids.includes(q.prerequisiteQuestId)) {
        return false;
      }
      return hero.level >= q.minLevel;
    });

  const npcHasTurnInQuest = (npcId: string): boolean =>
    state.active_quests.some((aq) => {
      const q = RPG_QUEST_LIST.find((item) => item.id === aq.quest_id);
      if (!q || q.npcId !== npcId) return false;
      return aq.kills_required === 0 || aq.kills_done >= aq.kills_required;
    });

  const stageDialogueNpc =
    stageDialogueNpcId && locationNpcs.some((n) => n.id === stageDialogueNpcId)
      ? RPG_NPC_MAP[stageDialogueNpcId] ?? null
      : null;

  const stageActiveQuestEntry = stageQuestId
    ? state.active_quests.find((aq) => aq.quest_id === stageQuestId) ?? null
    : null;
  const stageActiveQuestDef = stageActiveQuestEntry
    ? RPG_QUEST_LIST.find((q) => q.id === stageActiveQuestEntry.quest_id) ?? null
    : null;

  const stageDialogueQuests = stageDialogueNpc
    ? RPG_QUEST_LIST.filter((q) => {
        if (q.npcId !== stageDialogueNpc.id) return false;
        if (!q.prerequisiteQuestId) return true;
        return (
          state.completed_quest_ids.includes(q.prerequisiteQuestId) ||
          state.completed_quest_ids.includes(q.id) ||
          state.active_quests.some((aq) => aq.quest_id === q.id)
        );
      })
    : [];

  const showStageDialogueBox = Boolean(
    stageCompletion || (stageActiveQuestEntry && stageActiveQuestDef) || stageDialogueNpc
  );

  const isBusy =
    travelMutation.isPending ||
    equipMutation.isPending ||
    unequipMutation.isPending ||
    sellMutation.isPending ||
    buyMutation.isPending ||
    restMutation.isPending ||
    acceptQuestMutation.isPending ||
    chooseQuestMutation.isPending;

  return (
    <div className="space-y-6 pb-10">
      {/* Page Title & Cross-Site Reward Strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE]">
            Хроники Элдории
          </h1>
          <p className="mt-1.5 text-sm text-[#9A968E] max-w-2xl">
            Пиксельная фэнтези Idle RPG: ваш класс определяется экипировкой, а задания NPC с
            выборами и проверками характеристик приносят е-баллы и реликвии в инвентарь сайта.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm">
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
        </div>
      </div>

      {/* Offline / Idle Catch-Up Summary Banner */}
      {latestIdleReport && !dismissedReport && (
        <div className="rounded-xl border border-[#D4A853]/35 bg-[#17161E] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 text-sm">
            <p className="font-semibold text-[#E5BC6B]">
              Отчёт похода · обработано ходов: {latestIdleReport.ticks_processed}
            </p>
            <p className="text-[#C7C2B8]">
              {latestIdleReport.battles_won > 0 && `Побед в бою: ${latestIdleReport.battles_won} · `}
              {latestIdleReport.xp_gained > 0 && `+${latestIdleReport.xp_gained} XP · `}
              {latestIdleReport.gold_gained > 0 && `+${latestIdleReport.gold_gained} золота`}
              {latestIdleReport.items_found.length > 0 &&
                ` · Добыто предметов: ${latestIdleReport.items_found.length} (${latestIdleReport.items_found
                  .map((i) => i.name)
                  .slice(0, 3)
                  .join(', ')})`}
              {latestIdleReport.retreated_to_town &&
                ' · Герой отступил в Дубовый Щит для восстановления сил.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDismissedReport(true)}
            className="self-start sm:self-center p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] cursor-pointer"
            aria-label="Закрыть отчёт"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pixel-Art Adventure Diorama Stage (Dominant Focal Anchor) */}
      <section
        ref={stageSectionRef}
        className="relative rounded-2xl border border-[#D4A853]/25 bg-[#101116] overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.55)]"
      >
        {/* Top Stage Status Strip */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 px-4 sm:px-6 py-3 bg-[#0B0B0E]/85 border-b border-white/[0.08] text-xs sm:text-sm">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold text-[#F5F3EE]">{currentLocation.name}</span>
            <span aria-hidden="true" className="text-white/20">
              ·
            </span>
            <span
              className={
                currentLocation.type === 'peaceful' ? 'text-[#4ADE80]' : 'text-[#FB923C]'
              }
            >
              {currentLocation.type === 'peaceful' ? 'Мирная зона' : 'Враждебная зона · Автобой'}
            </span>
            <span aria-hidden="true" className="text-white/20">
              ·
            </span>
            <span className="text-[#B8B4AA] font-mono tabular-nums">
              Золото: <strong className="text-[#FBBF24]">{hero.gold} з.</strong>
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {activeTab !== 'locations' && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('locations');
                  setLocationsView('map');
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#D4A853]/35 bg-[#D4A853]/10 hover:bg-[#D4A853]/20 text-xs text-[#E5BC6B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span>Карта</span>
              </button>
            )}
            <div className="flex items-center gap-2 text-xs text-[#9A968E]">
              <span>Ход</span>
              <div className="w-20 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#D4A853] transition-[width] duration-200"
                  style={{ width: `${tickProgress}%` }}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={handleToggleSfx}
              title={sfxMuted ? 'Включить звуковые эффекты' : 'Выключить звуковые эффекты'}
              aria-label={sfxMuted ? 'Включить звуковые эффекты' : 'Выключить звуковые эффекты'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
              disabled={tickMutation.isPending}
              onClick={() => tickMutation.mutate()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/15 bg-white/[0.04] hover:bg-white/[0.1] text-xs text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${tickMutation.isPending ? 'animate-spin' : ''}`}
              />
              <span>Обновить</span>
            </button>
          </div>
        </div>

        {/* Panoramic Zone Switcher Strip (when location has zoomable sub-zones) */}
        {hasPanoramicZones && (
          <div className="relative z-10 flex items-center gap-1.5 px-4 sm:px-6 py-2 bg-[#0F1016] border-b border-white/[0.07] overflow-x-auto">
            <button
              type="button"
              onClick={() => handleSelectZone(null)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                activeZone === null
                  ? 'border-[#D4A853] bg-[#D4A853]/18 text-[#F5E0A8]'
                  : 'border-white/10 bg-white/[0.03] text-[#B5B0A6] hover:border-white/25 hover:text-[#F5F3EE]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Вся панорама</span>
            </button>
            {locationZones.map((zone) => {
              const isSelected = activeZone?.id === zone.id;
              const zoneHasTurnIn = zone.npcIds.some((id) => npcHasTurnInQuest(id));
              const zoneHasNewQuest = zone.npcIds.some((id) => npcHasReadyQuest(id));
              return (
                <button
                  key={zone.id}
                  type="button"
                  onClick={() => handleSelectZone(zone.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    isSelected
                      ? 'border-[#D4A853] bg-[#D4A853]/18 text-[#F5E0A8]'
                      : 'border-white/10 bg-white/[0.03] text-[#B5B0A6] hover:border-white/25 hover:text-[#F5F3EE]'
                  }`}
                >
                  <MapPin className="w-3 h-3 opacity-80" />
                  <span>{zone.name}</span>
                  {zoneHasTurnIn ? (
                    <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-[#4ADE80] text-[#052E16] text-[9px] font-bold">
                      ?
                    </span>
                  ) : zoneHasNewQuest ? (
                    <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-[#D4A853] text-[#0B0B0E] text-[9px] font-bold">
                      !
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}

        {/* Pixel Diorama Canvas */}
        <div
          className={`relative w-full overflow-hidden bg-[#0B0B0E] ${
            hasPanoramicZones
              ? 'h-[260px] sm:h-[360px] lg:h-[400px]'
              : 'h-[230px] sm:h-[290px]'
          }`}
        >
          {/* Zoomable Panoramic Camera Layer */}
          <div
            className="absolute inset-0 transition-transform duration-700 ease-out will-change-transform"
            style={cameraTransformStyle}
          >
            <img
              src={currentLocation.backdropUrl}
              alt={currentLocation.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-bottom select-none"
              draggable={false}
              style={{ imageRendering: 'pixelated' }}
            />

            {/* Clickable Building Hotspots in Full-Panorama Overview */}
            {hasPanoramicZones && !activeZone && (
              <div className="absolute inset-0 z-10">
                {locationZones.map((zone) => {
                  const zoneHasTurnIn = zone.npcIds.some((id) => npcHasTurnInQuest(id));
                  const zoneHasNewQuest = zone.npcIds.some((id) => npcHasReadyQuest(id));
                  return (
                    <button
                      key={zone.id}
                      type="button"
                      onClick={() => handleSelectZone(zone.id)}
                      style={{
                        left: `${zone.hotspot.left}%`,
                        top: `${zone.hotspot.top}%`,
                        width: `${zone.hotspot.width}%`,
                        height: `${zone.hotspot.height}%`,
                      }}
                      className="group absolute rounded-xl border border-transparent hover:border-[#D4A853]/80 hover:bg-[#D4A853]/10 transition-all duration-200 cursor-pointer flex flex-col items-center justify-start pt-2 sm:pt-3"
                      aria-label={`Перейти в зону: ${zone.name}`}
                    >
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#0B0B0E]/82 border border-[#D4A853]/45 group-hover:border-[#D4A853] group-hover:bg-[#0B0B0E]/95 text-[10px] sm:text-xs font-medium text-[#F5F3EE] shadow-[0_4px_12px_rgba(0,0,0,0.75)] transition-transform group-hover:-translate-y-0.5 whitespace-nowrap">
                        <span>{zone.name}</span>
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
          </div>

          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0B0E]/90 via-transparent to-[#0B0B0E]/30" />

          {/* Active Zoomed Zone Header & Back-to-Panorama Button */}
          {hasPanoramicZones && activeZone && (
            <div className="absolute top-3 left-3 sm:top-4 sm:left-5 z-30 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleSelectZone(null)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0B0B0E]/85 hover:bg-[#15161F] border border-[#D4A853]/50 text-xs font-medium text-[#F5E0A8] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Вся панорама</span>
              </button>
              <div className="px-3 py-1 rounded-lg bg-[#0B0B0E]/80 border border-white/12 text-xs text-[#E5E2DC]">
                <span className="font-semibold text-[#F5F3EE]">{activeZone.name}</span>
                <span className="hidden sm:inline text-[#9A968E]"> · {activeZone.subtitle}</span>
              </div>
            </div>
          )}

          {/* Ambient Townsfolk Dialogue Bubble (when clicked inside a zoomed town zone) */}
          {activeAmbientNpc && activeZone && (
            <div className="absolute top-12 right-3 sm:top-4 sm:right-5 z-30 max-w-[320px] sm:max-w-[360px] rounded-xl border border-[#D4A853]/55 bg-[#0D0E14]/92 backdrop-blur-sm p-3.5 shadow-[0_12px_30px_rgba(0,0,0,0.75)] space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[#F5E0A8]">
                    {activeAmbientNpc.name}
                  </div>
                  <div className="text-[10px] text-[#9A968E]">{activeAmbientNpc.roleTitle}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveAmbientNpc(null)}
                  className="p-0.5 rounded text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                  aria-label="Закрыть реплику"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-xs text-[#E3DFD6] leading-relaxed">«{activeAmbientNpc.line}»</p>
              {activeAmbientNpc.quickAction === 'rest' && hero.hp < hero.max_hp && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => restMutation.mutate()}
                  className="w-full px-3 py-1.5 rounded-lg border border-[#4ADE80]/45 bg-[#10241A] hover:bg-[#143022] text-xs font-medium text-[#86EFAC] transition-colors cursor-pointer"
                >
                  Отдохнуть и восстановить HP ({hero.hp}/{hero.max_hp})
                </button>
              )}
              {activeAmbientNpc.quickAction === 'open_shop' && (
                <button
                  type="button"
                  onClick={() => {
                    const shopNpc = locationNpcs.find(
                      (n) => n.shopItemIds && n.shopItemIds.length > 0
                    );
                    if (shopNpc) setSelectedNpcId(shopNpc.id);
                    setActiveTab('npcs');
                  }}
                  className="w-full px-3 py-1.5 rounded-lg border border-[#D4A853]/45 bg-[#241C0E] hover:bg-[#312512] text-xs font-medium text-[#F5E0A8] transition-colors cursor-pointer"
                >
                  Открыть городскую лавку
                </button>
              )}
            </div>
          )}

          {/* Standing Sprites */}
          <div className="pointer-events-none absolute inset-x-0 bottom-3 sm:bottom-5 px-5 sm:px-14 z-20 flex items-end justify-between">
            {/* Player Hero */}
            <div className="pointer-events-auto flex flex-col items-center gap-1.5">
              <div className="px-2.5 py-1 rounded bg-[#0B0B0E]/85 border border-white/15 text-[11px] font-medium text-[#F5F3EE] whitespace-nowrap">
                <span>{heroDisplayName}</span>
                <span className="mx-1.5 text-white/25">·</span>
                <span style={{ color: hero.class_info.accentHex }}>{hero.class_info.name}</span>
                <span className="mx-1.5 text-white/25">·</span>
                <span className="font-mono tabular-nums">Ур. {hero.level}</span>
              </div>
              {activeCombat && activeCombat.hero_effects.length > 0 && (
                <div className="flex flex-wrap justify-center gap-1 max-w-[200px]">
                  {activeCombat.hero_effects.map((eff) => (
                    <span
                      key={eff.id}
                      title={`${eff.name}: ${eff.description} (${eff.remaining_ticks} тик.)`}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-medium border whitespace-nowrap ${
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
              <PixelHeroSprite
                classId={hero.class_id}
                gender={hero.gender}
                className={`${
                  hasPanoramicZones && !activeZone && currentLocation.type !== 'hostile'
                    ? 'w-20 h-20 sm:w-28 sm:h-28'
                    : 'w-28 h-28 sm:w-36 sm:h-36'
                } drop-shadow-[0_8px_14px_rgba(0,0,0,0.85)] animate-bounce [animation-duration:2.6s] transition-all duration-500`}
              />
            </div>

            {/* Center Combat Indicator or Peaceful Notice */}
            <div className="hidden md:flex flex-col items-center pb-5 text-center gap-1.5">
              {currentLocation.type === 'hostile' ? (
                <div className="px-3.5 py-1.5 rounded-lg bg-[#0B0B0E]/85 border border-[#FB923C]/40 text-xs text-[#FDBA74] flex items-center gap-2">
                  <Swords className="w-4 h-4 text-[#FB923C]" />
                  <span>
                    {activeCombat
                      ? `Бой · Тик ${activeCombat.round}/8 · Побед: ${hero.battles_won}`
                      : `Автоматическая охота · Побед: ${hero.battles_won}`}
                  </span>
                </div>
              ) : hasPanoramicZones && !activeZone ? (
                <div className="px-3.5 py-1.5 rounded-lg bg-[#0B0B0E]/85 border border-[#D4A853]/40 text-xs text-[#F5E0A8] flex items-center gap-2">
                  <Compass className="w-4 h-4 text-[#D4A853]" />
                  <span>Нажмите на любое здание на панораме, чтобы подойти к жителям</span>
                </div>
              ) : stageNpcs.length > 0 && !showStageDialogueBox ? (
                <div className="px-3.5 py-1.5 rounded-lg bg-[#0B0B0E]/82 border border-[#D4A853]/40 text-xs text-[#F5E0A8] flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#D4A853]" />
                  <span>Нажмите на персонажа справа, чтобы начать диалог и взять задание</span>
                </div>
              ) : (
                <div className="px-3.5 py-1.5 rounded-lg bg-[#0B0B0E]/80 border border-[#4ADE80]/35 text-xs text-[#86EFAC] flex items-center gap-2">
                  <Heart className="w-4 h-4 text-[#4ADE80]" />
                  <span>
                    Спокойная зона · +{currentLocation.peacefulGoldPerTick ?? 4} з. и восстановление
                    HP
                  </span>
                </div>
              )}
            </div>

            {/* Enemy OR Town NPCs */}
            {currentLocation.type === 'hostile' && stageEnemy ? (
              <div className="pointer-events-auto flex flex-col items-center gap-1.5">
                <div className="px-2.5 py-1 rounded bg-[#0B0B0E]/85 border border-[#FB923C]/40 text-[11px] font-medium text-[#FDBA74] whitespace-nowrap">
                  {stageEnemy.name}
                  <span className="mx-1.5 text-white/25">·</span>
                  <span className="font-mono tabular-nums">Ур. {stageEnemy.level}</span>
                </div>
                {activeCombat && (
                  <div className="w-32 sm:w-40 space-y-0.5 bg-[#0B0B0E]/80 px-2 py-1 rounded border border-white/10">
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#FDBA74]">
                      <span>HP врага</span>
                      <span>
                        {activeCombat.enemy_hp}/{activeCombat.enemy_max_hp}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                      <div
                        className="h-full bg-[#FB923C] transition-[width] duration-300"
                        style={{
                          width: `${Math.max(
                            0,
                            Math.min(
                              100,
                              Math.round(
                                (activeCombat.enemy_hp / Math.max(1, activeCombat.enemy_max_hp)) *
                                  100
                              )
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
                {activeCombat && activeCombat.enemy_effects.length > 0 && (
                  <div className="flex flex-wrap justify-center gap-1 max-w-[200px]">
                    {activeCombat.enemy_effects.map((eff) => (
                      <span
                        key={eff.id}
                        title={`${eff.name}: ${eff.description} (${eff.remaining_ticks} тик.)`}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium border whitespace-nowrap ${
                          eff.type === 'debuff'
                            ? 'bg-[#0E261A]/90 border-[#22C55E]/55 text-[#4ADE80]'
                            : 'bg-[#2B1216]/90 border-[#FB923C]/55 text-[#FDBA74]'
                        }`}
                      >
                        {eff.name} ({eff.remaining_ticks})
                      </span>
                    ))}
                  </div>
                )}
                <PixelEnemySprite
                  spriteKey={stageEnemy.spriteKey}
                  name={stageEnemy.name}
                  className={`${
                    stageEnemy.isBoss
                      ? 'w-28 h-28 sm:w-40 sm:h-40'
                      : 'w-24 h-24 sm:w-36 sm:h-36'
                  } drop-shadow-[0_6px_12px_rgba(0,0,0,0.85)] animate-pulse [animation-duration:2.4s]`}
                />
              </div>
            ) : (
              <div
                key={activeZone?.id ?? 'overview'}
                className="pointer-events-auto flex items-end gap-2 sm:gap-4"
              >
                {stageNpcs.map((npc) => {
                  const npcClass = resolveCharacterClass(getEquipmentByIds(npc.equippedIds));
                  const isTalkingToNpc = stageDialogueNpc?.id === npc.id;
                  const hasTurnIn = npcHasTurnInQuest(npc.id);
                  const hasNewQuest = npcHasReadyQuest(npc.id);
                  return (
                    <button
                      key={npc.id}
                      type="button"
                      onClick={() => {
                        setSelectedNpcId(npc.id);
                        setActiveAmbientNpc(null);
                        setStageCompletion(null);
                        if (isTalkingToNpc && !stageQuestId) {
                          setStageDialogueNpcId(null);
                        } else {
                          setStageDialogueNpcId(npc.id);
                          setStageQuestId(null);
                          playNpcDialogueOpenSfx(getNpcVoiceTone(npc.id));
                        }
                      }}
                      className="flex flex-col items-center gap-1 group cursor-pointer"
                    >
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-medium whitespace-nowrap transition-colors ${
                          isTalkingToNpc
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
                      <PixelNpcSprite
                        spriteKey={npc.spriteKey}
                        name={npc.name}
                        fallbackClassId={npcClass.id}
                        fallbackGender={npc.gender}
                        className={`w-24 h-24 sm:w-36 sm:h-36 drop-shadow-[0_6px_12px_rgba(0,0,0,0.85)] transition-transform ${
                          isTalkingToNpc ? '-translate-y-1 scale-[1.03]' : 'group-hover:-translate-y-1'
                        }`}
                      />
                    </button>
                  );
                })}
                {stageAmbientNpcs.map((amb) => {
                  const isTalking = activeAmbientNpc?.id === amb.id;
                  return (
                    <button
                      key={amb.id}
                      type="button"
                      onClick={() => {
                        setStageDialogueNpcId(null);
                        setStageQuestId(null);
                        setStageCompletion(null);
                        if (activeAmbientNpc?.id !== amb.id) {
                          playNpcDialogueOpenSfx('warm');
                        }
                        setActiveAmbientNpc((prev) => (prev?.id === amb.id ? null : amb));
                      }}
                      className="flex flex-col items-center gap-1 group cursor-pointer"
                    >
                      <span
                        className={`px-2 py-0.5 rounded bg-[#0B0B0E]/85 border text-[11px] whitespace-nowrap transition-colors ${
                          isTalking
                            ? 'border-[#D4A853] text-[#F5E0A8]'
                            : 'border-white/25 text-[#E5E2DC] group-hover:border-[#D4A853]/70'
                        }`}
                      >
                        {amb.name}
                      </span>
                      <PixelNpcSprite
                        spriteKey={amb.spriteKey}
                        name={amb.name}
                        className="w-24 h-24 sm:w-36 sm:h-36 drop-shadow-[0_6px_12px_rgba(0,0,0,0.85)] transition-transform group-hover:-translate-y-1"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Integrated In-Stage RPG Dialogue & Quest Box (directly beneath the standing characters) */}
        {showStageDialogueBox && (
          <div className="border-t-2 border-[#D4A853]/45 bg-[#0D0E15] px-4 sm:px-6 py-4 space-y-3.5">
            {/* MODE A: Quest Completion Epilogue inside the Game Window */}
            {stageCompletion ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#4ADE80]">
                      Задание выполнено
                    </p>
                    <h3 className="font-display text-lg sm:text-xl font-semibold text-[#F5F3EE]">
                      {stageCompletion.quest_title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStageCompletion(null)}
                    className="p-1 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] cursor-pointer"
                    aria-label="Закрыть диалог"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-xs sm:text-sm text-[#E5E0D6] leading-relaxed">
                  {stageCompletion.outcome.narrative}
                </p>

                {stageCompletion.outcome.roll !== null && (
                  <p className="text-xs font-mono text-[#B8B4AA]">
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
                    <div className="rounded-xl border border-[#D4A853]/50 bg-[#231D11] px-3.5 py-2.5 text-xs flex flex-wrap items-center gap-x-2.5 gap-y-1">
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
                    <div className="rounded-xl border border-[#22C55E]/40 bg-[#102117] px-3.5 py-2.5 text-xs flex flex-wrap items-center gap-x-2 gap-y-1 text-[#BBF7D0]">
                      <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" />
                      <span>
                        <strong>{tal.name}</strong> сдана в Хранилище ({vaultedTalismanIds.length}
                        /12)!
                      </span>
                    </div>
                  );
                })()}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.08]">
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs font-mono">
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
                      const nextNpc = RPG_NPC_MAP[nextStoryQuestDef.npcId];
                      const nextLoc = getLocationById(nextStoryQuestDef.locationId);
                      const sameLoc = currentLocation.id === nextStoryQuestDef.locationId;
                      const locLocked = nextLoc ? hero.level < nextLoc.minLevel : false;
                      return sameLoc ? (
                        <button
                          type="button"
                          onClick={() => handleFocusNpc(nextStoryQuestDef.npcId, true)}
                          className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold cursor-pointer"
                        >
                          Глава {nextStoryQuestDef.storylineStep}: к {nextNpc?.name ?? 'NPC'} →
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy || locLocked}
                          onClick={() => {
                            pendingNpcAfterTravelRef.current = nextStoryQuestDef.npcId;
                            travelMutation.mutate(nextStoryQuestDef.locationId);
                          }}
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
                      onClick={() => setStageCompletion(null)}
                      className="px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs text-[#C7C2B8] cursor-pointer"
                    >
                      Продолжить
                    </button>
                  </div>
                </div>
              </div>
            ) : stageActiveQuestEntry && stageActiveQuestDef ? (
              /* MODE B: Active Quest Dialogue & Skill-Check Choices inside the Game Window */
              (() => {
                const stage = stageActiveQuestDef.stages[stageActiveQuestEntry.stage_id];
                const questNpc = RPG_NPC_MAP[stageActiveQuestDef.npcId];
                const needsKills =
                  stageActiveQuestEntry.kills_required > 0 &&
                  stageActiveQuestEntry.kills_done < stageActiveQuestEntry.kills_required;
                const battleLoc = stageActiveQuestDef.requiredBattleLocationId
                  ? getLocationById(stageActiveQuestDef.requiredBattleLocationId)
                  : null;
                const grantTal = stageActiveQuestDef.grantsTalismanId
                  ? getTalismanById(stageActiveQuestDef.grantsTalismanId)
                  : null;

                return (
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#D4A853]">
                          <span className="font-semibold">{questNpc?.name ?? 'Наставник'}</span>
                          {stageActiveQuestDef.storylineStep && (
                            <span className="text-[#9A968E]">
                              · Глава {stageActiveQuestDef.storylineStep}/25
                            </span>
                          )}
                          {grantTal && (
                            <span style={{ color: grantTal.accentHex }}>
                              · Бафф: {grantTal.name} ({grantTal.buffSummary})
                            </span>
                          )}
                        </div>
                        <h3 className="font-display text-lg font-semibold text-[#F5F3EE] mt-0.5">
                          {stageActiveQuestDef.title}
                        </h3>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {stageDialogueNpc && (
                          <button
                            type="button"
                            onClick={() => setStageQuestId(null)}
                            className="px-2.5 py-1 rounded-md border border-white/12 bg-white/[0.04] hover:bg-white/[0.08] text-xs text-[#C7C2B8] cursor-pointer"
                          >
                            ← К NPC
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setStageQuestId(null);
                            setStageDialogueNpcId(null);
                          }}
                          className="p-1 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] cursor-pointer"
                          aria-label="Закрыть диалог"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {latestOutcome && (
                      <div
                        className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1 ${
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
                            {latestOutcome.class_bonus
                              ? ` + класс (${latestOutcome.class_bonus})`
                              : ''}{' '}
                            = {latestOutcome.total} против DC {latestOutcome.dc}
                            {latestOutcome.hp_lost > 0 ? ` · −${latestOutcome.hp_lost} HP` : ''}
                          </p>
                        )}
                        <p>{latestOutcome.narrative}</p>
                      </div>
                    )}

                    {needsKills ? (
                      <div className="rounded-xl border border-[#FB923C]/35 bg-[#1D1510] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1.5 flex-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[#FDBA74] font-medium">
                              Боевая цель: победите врагов в «{battleLoc?.name ?? 'боевой зоне'}»
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE]">
                              {stageActiveQuestEntry.kills_done} /{' '}
                              {stageActiveQuestEntry.kills_required}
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
                            disabled={isBusy || hero.level < battleLoc.minLevel}
                            onClick={() => travelMutation.mutate(battleLoc.id)}
                            className="px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {hero.level < battleLoc.minLevel
                              ? `Нужен ур. ${battleLoc.minLevel}`
                              : `В бой: «${battleLoc.name}»`}
                          </button>
                        )}
                      </div>
                    ) : stage ? (
                      <div className="space-y-3">
                        <div className="space-y-1">
                          <h4 className="text-xs sm:text-sm font-semibold text-[#E5BC6B]">
                            {stage.title}
                          </h4>
                          <p className="text-xs sm:text-sm text-[#D8D3C8] leading-relaxed">
                            {stage.narrative}
                          </p>
                        </div>

                        {stage.dialogue && stage.dialogue.length > 0 && (
                          <div className="rounded-xl border border-white/[0.08] bg-[#12131C] p-3 space-y-2">
                            {stage.dialogue.map((line, idx) => {
                              const speakerLabel =
                                line.speakerRole === 'hero' && line.speaker === 'Герой'
                                  ? heroDisplayName
                                  : line.speaker;
                              const roleBorder =
                                line.speakerRole === 'hero'
                                  ? 'border-[#4ADE80]/55 bg-[#0E1E16]/60'
                                  : line.speakerRole === 'villain'
                                    ? 'border-[#FB923C]/60 bg-[#211310]/60'
                                    : line.speakerRole === 'narrator'
                                      ? 'border-white/20 bg-white/[0.02]'
                                      : 'border-[#D4A853]/55 bg-[#1B170F]/60';
                              const speakerColor =
                                line.speakerRole === 'hero'
                                  ? 'text-[#4ADE80]'
                                  : line.speakerRole === 'villain'
                                    ? 'text-[#FB923C]'
                                    : line.speakerRole === 'narrator'
                                      ? 'text-[#9A968E]'
                                      : 'text-[#E5BC6B]';

                              return (
                                <div
                                  key={`stage-${stage.id}-dlg-${idx}`}
                                  className={`rounded-r-lg border-l-2 px-3 py-1.5 text-xs sm:text-[13px] leading-relaxed ${roleBorder}`}
                                >
                                  <span className={`font-semibold ${speakerColor}`}>
                                    {speakerLabel}:{' '}
                                  </span>
                                  <span
                                    className={
                                      line.speakerRole === 'narrator'
                                        ? 'italic text-[#B8B4AA]'
                                        : 'text-[#EBE7DF]'
                                    }
                                  >
                                    «{line.text}»
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {stage.choices.map((choice) => {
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
                                disabled={isBusy}
                                onClick={() =>
                                  chooseQuestMutation.mutate({
                                    questId: stageActiveQuestDef.id,
                                    choiceId: choice.id,
                                  })
                                }
                                className="text-left rounded-xl border border-white/12 hover:border-[#D4A853]/75 bg-[#14151F] hover:bg-[#1B1C28] p-3 transition-colors space-y-1 cursor-pointer disabled:opacity-50"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <span className="text-xs sm:text-sm font-semibold text-[#F5F3EE]">
                                    {choice.label}
                                  </span>
                                  {calc && choice.check ? (
                                    <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums shrink-0">
                                      <Dice5 className="w-3.5 h-3.5 text-[#D4A853]" />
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
                                    <span className="text-[11px] text-[#4ADE80] shrink-0">
                                      Без риска
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-[#9A968E]">{choice.description}</p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })()
            ) : stageDialogueNpc ? (
              /* MODE C: Talking to a Standing NPC & Accepting Quests right inside the Game Window */
              (() => {
                const npcClass = resolveCharacterClass(getEquipmentByIds(stageDialogueNpc.equippedIds));
                return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-lg font-semibold text-[#F5F3EE]">
                            {stageDialogueNpc.name}
                          </h3>
                          <span
                            className="text-xs font-semibold"
                            style={{ color: npcClass.accentHex }}
                          >
                            {npcClass.name}
                          </span>
                          <span className="text-xs text-[#9A968E]">
                            · {stageDialogueNpc.roleTitle}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs sm:text-sm text-[#E5E0D6] leading-relaxed border-l-2 border-[#D4A853]/60 pl-3 py-0.5 bg-[#17150F]/60 rounded-r-lg">
                          «{stageDialogueNpc.greeting}»
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {stageDialogueNpc.canRest && hero.hp < hero.max_hp && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => restMutation.mutate()}
                            className="px-2.5 py-1 rounded-lg border border-[#4ADE80]/45 bg-[#10241A] hover:bg-[#143022] text-xs font-medium text-[#86EFAC] cursor-pointer"
                          >
                            Отдохнуть (100% HP)
                          </button>
                        )}
                        {stageDialogueNpc.shopItemIds && stageDialogueNpc.shopItemIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedNpcId(stageDialogueNpc.id);
                              setActiveTab('npcs');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#D4A853]/45 bg-[#241C0E] hover:bg-[#312512] text-xs font-medium text-[#F5E0A8] cursor-pointer"
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                            <span>Лавка</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setStageDialogueNpcId(null)}
                          className="p-1 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] cursor-pointer"
                          aria-label="Завершить диалог"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {stageDialogueQuests.length === 0 ? (
                      <p className="text-xs text-[#9A968E]">
                        У этого персонажа сейчас нет новых поручений.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2.5">
                        {stageDialogueQuests.map((quest) => {
                          const activeEntry = state.active_quests.find(
                            (aq) => aq.quest_id === quest.id
                          );
                          const isDonePermanent = state.completed_quest_ids.includes(quest.id);
                          const isDoneToday = state.daily_completed_quest_ids.includes(quest.id);
                          const levelLocked = hero.level < quest.minLevel;
                          const grantTal = quest.grantsTalismanId
                            ? getTalismanById(quest.grantsTalismanId)
                            : null;
                          const submitTal = quest.submitsTalismanId
                            ? getTalismanById(quest.submitsTalismanId)
                            : null;
                          const needsKills =
                            activeEntry &&
                            activeEntry.kills_required > 0 &&
                            activeEntry.kills_done < activeEntry.kills_required;
                          const battleLoc = quest.requiredBattleLocationId
                            ? getLocationById(quest.requiredBattleLocationId)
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
                              className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                quest.storylineId === 'twelve_seals' && !isDonePermanent
                                  ? 'border-[#D4A853]/45 bg-[#18150E]'
                                  : 'border-white/[0.08] bg-[#13141D]'
                              }`}
                            >
                              <div className="space-y-1 min-w-0">
                                {quest.storylineId === 'twelve_seals' && (
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-[#E5BC6B]">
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
                                        · Выдаёт ВСЕ 12 Печатей!
                                      </span>
                                    )}
                                  </div>
                                )}
                                <div className="text-sm font-semibold text-[#F5F3EE]">
                                  {quest.title}
                                </div>
                                <p className="text-xs text-[#9A968E]">{quest.summary}</p>
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono text-[#C7C2B8]">
                                  {displaySiteCoins > 0 && (
                                    <span className="text-[#4ADE80]">+{displaySiteCoins} Е</span>
                                  )}
                                  <span className="text-[#FBBF24]">+{quest.rewards.gold} з.</span>
                                  <span>+{quest.rewards.xp} XP</span>
                                  {displaySiteItemName && (
                                    <span className="text-[#E5BC6B]">
                                      +{displaySiteItemName} (сайт)
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {activeEntry ? (
                                  needsKills && battleLoc ? (
                                    <button
                                      type="button"
                                      disabled={isBusy || hero.level < battleLoc.minLevel}
                                      onClick={() => travelMutation.mutate(battleLoc.id)}
                                      className="px-3.5 py-1.5 rounded-lg bg-[#FB923C] hover:bg-[#F97316] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                                    >
                                      В бой ({activeEntry.kills_done}/{activeEntry.kills_required})
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        playDialogueSceneSfx();
                                        setStageQuestId(quest.id);
                                        setStageCompletion(null);
                                        setLatestOutcome(null);
                                      }}
                                      className="px-3.5 py-1.5 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#052E16] text-xs font-semibold whitespace-nowrap cursor-pointer"
                                    >
                                      Продолжить диалог
                                    </button>
                                  )
                                ) : isDonePermanent ? (
                                  <span className="inline-flex items-center gap-1 text-xs text-[#4ADE80]">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Выполнено
                                  </span>
                                ) : isDoneToday ? (
                                  <span className="text-xs text-[#9A968E]">Выполнено сегодня</span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy || levelLocked}
                                    onClick={() => acceptQuestMutation.mutate(quest.id)}
                                    className="px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                                  >
                                    {levelLocked
                                      ? `Нужен ур. ${quest.minLevel}`
                                      : 'Принять задание'}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()
            ) : null}
          </div>
        )}

        {/* Bottom Vital Bars (HP + XP) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 px-4 sm:px-6 py-3.5 bg-[#121218] border-t border-white/[0.08]">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#9A968E]">Здоровье (HP)</span>
              <span className="font-mono tabular-nums text-[#F5F3EE]">
                {hero.hp} / {hero.max_hp}
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#EF4444] transition-[width] duration-300"
                style={{ width: `${hpPercent}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#9A968E]">Опыт (Ур. {hero.level})</span>
              <span className="font-mono tabular-nums text-[#F5F3EE]">
                {hero.xp} / {hero.xp_to_next} XP
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#D4A853] transition-[width] duration-300"
                style={{ width: `${xpPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* Active Talisman Buff Strip (shown while hero holds 1 or all 12 Ancient Zodiac Seals) */}
        {heldTalismans.length > 0 && (
          <div
            className={`px-4 sm:px-6 py-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-xs ${
              allTwelveTalismansHeld
                ? 'bg-gradient-to-r from-[#2A180D] via-[#261E0E] to-[#2A1214] border-[#FBBF24]/50'
                : 'bg-[#191610] border-[#D4A853]/30'
            }`}
          >
            {allTwelveTalismansHeld && combinedTalismanBonuses ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#FDE047]">
                  <Crown className="w-4 h-4 text-[#FBBF24]" />
                  <span>ВСЕ 12 ПЕЧАТЕЙ ЗВЕРЕЙ АКТИВНЫ!</span>
                </span>
                <span className="font-mono text-[#F5E0A8]">
                  {formatStatBadges(combinedTalismanBonuses).join(' · ')}
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {heldTalismans.map((tal) => (
                  <div key={tal.id} className="inline-flex flex-wrap items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5 shrink-0" style={{ color: tal.accentHex }} />
                    <span className="font-semibold" style={{ color: tal.accentHex }}>
                      {tal.name}
                    </span>
                    <span className="text-[#9A968E]">({tal.powerName})</span>
                    <span className="font-mono text-[#F5E0A8]">{tal.buffSummary}</span>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('quests')}
              className="text-[11px] text-[#E5BC6B] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {allTwelveTalismansHeld
                ? 'Финальная битва с Шэнем →'
                : 'Бафф активен до сдачи в Хранилище'}
            </button>
          </div>
        )}

        {/* Live Latest Combat Tick Strip in Hostile Zones */}
        {currentLocation.type === 'hostile' && latestCombatLog && (
          <div className="px-4 sm:px-6 py-2.5 bg-[#0D0E13] border-t border-white/[0.07] flex items-center justify-between gap-3 text-xs">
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
            {activeTab !== 'log' && (
              <button
                type="button"
                onClick={() => setActiveTab('log')}
                className="text-[11px] text-[#E5BC6B] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Весь журнал
              </button>
            )}
          </div>
        )}
      </section>

      {/* Main 2-Column RPG Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (5 cols): Character Class, Stats, Equipped Slots & Separate In-Game RPG Inventory */}
        <div className="lg:col-span-5 space-y-6">
          {/* Hero Class & Core Attributes */}
          <section className="rounded-2xl border border-white/[0.09] bg-[#14141A] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-[#9A968E]">
                  {heroDisplayName} · {RPG_GENDER_LABELS[hero.gender]} · Класс определяется
                  снаряжением
                </p>
                <h2
                  className="mt-0.5 font-display text-2xl font-semibold"
                  style={{ color: hero.class_info.accentHex }}
                >
                  {hero.class_info.name}
                </h2>
                <p className="text-xs text-[#C7C2B8] mt-1">{hero.class_info.bonusSummary}</p>
                <p className="text-xs text-[#9A968E] mt-1">
                  Предыстория:{' '}
                  <span className="text-[#E5BC6B] font-medium">{hero.backstory_info.name}</span>{' '}
                  <span className="text-[#8E8A82]">({hero.backstory_info.bonusSummary})</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowClassGuide((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg border border-white/12 bg-white/[0.04] hover:bg-white/[0.08] text-xs text-[#D4A853] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {showClassGuide ? 'Скрыть классы' : 'Все классы'}
              </button>
            </div>

            {showClassGuide && (
              <div className="rounded-xl border border-white/[0.08] bg-[#0F1016] p-3.5 space-y-2 text-xs">
                {RPG_CLASS_LIST.map((cls) => (
                  <div
                    key={cls.id}
                    className={`flex flex-col gap-0.5 py-1.5 border-b border-white/[0.05] last:border-b-0 ${
                      cls.id === hero.class_id ? 'text-[#F5F3EE]' : 'text-[#9A968E]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold" style={{ color: cls.accentHex }}>
                        {cls.name} {cls.id === hero.class_id ? '(активен)' : ''}
                      </span>
                      <span className="text-[11px] text-[#B8B4AA]">{cls.requirementHint}</span>
                    </div>
                    <span className="text-[11px] text-[#7E7B74]">{cls.bonusSummary}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Combat & Skill-Check Attributes Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
              {(
                [
                  ['damage', hero.stats.damage, 'text-[#FB923C]'],
                  ['defense', hero.stats.defense, 'text-[#60A5FA]'],
                  ['critChance', `${hero.stats.critChance}%`, 'text-[#FBBF24]'],
                  ['maxHp', hero.stats.maxHp, 'text-[#F87171]'],
                  ['strength', hero.stats.strength, 'text-[#F5F3EE]'],
                  ['agility', hero.stats.agility, 'text-[#4ADE80]'],
                  ['intellect', hero.stats.intellect, 'text-[#C084FC]'],
                  ['charisma', hero.stats.charisma, 'text-[#E5BC6B]'],
                ] as const
              ).map(([key, val, colorCls]) => (
                <div
                  key={key}
                  className="rounded-lg border border-white/[0.07] bg-[#0F1016] px-3 py-2"
                >
                  <div className="text-[11px] text-[#8E8A82]">{RPG_STAT_LABELS[key]}</div>
                  <div className={`font-mono text-sm font-semibold tabular-nums mt-0.5 ${colorCls}`}>
                    {val}
                  </div>
                </div>
              ))}
            </div>

            {/* 5 Equipment Slots */}
            <div className="space-y-2 pt-2 border-t border-white/[0.07]">
              <h3 className="text-xs font-semibold text-[#C7C2B8]">Экипировка героя</h3>
              <div className="space-y-2">
                {EQUIPMENT_SLOT_ORDER.map((slot) => {
                  const equippedItem = equippedBySlot[slot];
                  const rarity = equippedItem ? RPG_RARITY_META[equippedItem.template.rarity] : null;
                  return (
                    <div
                      key={slot}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                        rarity
                          ? `${rarity.borderClass} ${rarity.bgClass}`
                          : 'border-white/[0.07] bg-[#0F1016]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-[#0B0B0E]/80 border border-white/10 flex items-center justify-center shrink-0">
                          {equippedItem ? (
                            <PixelEquipIcon iconKey={equippedItem.template.iconKey} className="w-7 h-7" />
                          ) : (
                            <Shield className="w-4 h-4 text-white/20" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] text-[#8E8A82]">
                            {EQUIPMENT_SLOT_LABELS[slot]}
                            {rarity ? ` · ${rarity.label}` : ''}
                          </div>
                          {equippedItem ? (
                            <>
                              <div className={`text-sm font-semibold truncate ${rarity!.textClass}`}>
                                {equippedItem.template.name}
                              </div>
                              <div className="text-[11px] text-[#B8B4AA] truncate">
                                {formatStatBadges(equippedItem.template.stats).join(' · ')}
                              </div>
                            </>
                          ) : (
                            <div className="text-xs text-[#68655F]">Слот пуст</div>
                          )}
                        </div>
                      </div>

                      {equippedItem && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => unequipMutation.mutate(slot)}
                          className="px-2.5 py-1 rounded-md border border-white/15 bg-black/30 hover:bg-black/50 text-xs text-[#C7C2B8] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Снять
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Separate In-Game RPG Inventory Bag & Equipped Seals */}
          <section className="rounded-2xl border border-white/[0.09] bg-[#14141A] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                {inventoryTab === 'seals' ? (
                  <Flame className="w-4 h-4 text-[#D4A853]" />
                ) : (
                  <Backpack className="w-4 h-4 text-[#D4A853]" />
                )}
                <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
                  Игровой инвентарь
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <div
                  role="tablist"
                  aria-label="Разделы инвентаря"
                  className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-white/[0.1] bg-[#0F1016]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={inventoryTab === 'bag'}
                    onClick={() => setInventoryTab('bag')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      inventoryTab === 'bag'
                        ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                        : 'text-[#B5B0A6] hover:text-[#F5F3EE]'
                    }`}
                  >
                    <Backpack className="w-3.5 h-3.5" />
                    <span>Рюкзак</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        inventoryTab === 'bag' ? 'text-[#0B0B0E]/80' : 'text-[#8E8A82]'
                      }`}
                    >
                      {state.inventory.length}/48
                    </span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={inventoryTab === 'seals'}
                    onClick={() => setInventoryTab('seals')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      inventoryTab === 'seals'
                        ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                        : heldTalismans.length > 0
                          ? 'text-[#FDE68A] hover:text-[#F5F3EE]'
                          : 'text-[#B5B0A6] hover:text-[#F5F3EE]'
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5" />
                    <span>Печати</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        inventoryTab === 'seals'
                          ? 'text-[#0B0B0E]/80'
                          : heldTalismans.length > 0
                            ? 'text-[#FBBF24]'
                            : 'text-[#8E8A82]'
                      }`}
                    >
                      ({heldTalismans.length})
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {inventoryTab === 'seals' ? (
              heldTalismans.length === 0 ? (
                <div className="py-5 px-4 text-center border border-dashed border-white/10 rounded-xl space-y-2.5">
                  <p className="text-xs text-[#9A968E] leading-relaxed">
                    Сейчас на герое нет надетых Печатей Зверей. Проходите главы «Хроники
                    Двенадцати Печатей», чтобы находить печати и получать мощные баффы!
                  </p>
                  {vaultedTalismanIds.length > 0 && (
                    <p className="text-[11px] font-mono text-[#86EFAC]">
                      Сдано в Хранилище: {vaultedTalismanIds.length} / {RPG_TALISMAN_LIST.length}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('quests')}
                    className="px-3 py-1.5 rounded-lg border border-[#D4A853]/45 bg-[#1B1810] hover:bg-[#262115] text-xs font-medium text-[#E5BC6B] cursor-pointer"
                  >
                    Открыть Хронику Печатей
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {allTwelveTalismansHeld && combinedTalismanBonuses && (
                    <div className="rounded-xl border border-[#FBBF24]/50 bg-gradient-to-r from-[#2A180D] via-[#261E0E] to-[#2A1214] p-3 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#FDE047]">
                        <Crown className="w-4 h-4 text-[#FBBF24] shrink-0" />
                        <span>Резонанс всех 12 Печатей Зверей активен!</span>
                      </div>
                      <p className="text-[11px] font-mono text-[#F5E0A8] leading-relaxed">
                        Суммарно: {formatStatBadges(combinedTalismanBonuses).join(' · ')}
                      </p>
                    </div>
                  )}

                  {heldTalismans.map((tal) => (
                    <div
                      key={tal.id}
                      className="rounded-xl border border-[#D4A853]/40 bg-[#191610] p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div
                            className="w-9 h-9 rounded-lg bg-[#0B0B0E]/90 border flex items-center justify-center shrink-0 mt-0.5"
                            style={{ borderColor: `${tal.accentHex}88` }}
                          >
                            <Flame className="w-5 h-5" style={{ color: tal.accentHex }} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className="text-sm font-semibold leading-tight"
                                style={{ color: tal.accentHex }}
                              >
                                {tal.name}
                              </span>
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#D4A853]/18 text-[#F5E0A8]">
                                Надета
                              </span>
                            </div>
                            <div className="text-[11px] text-[#B8B4AA] mt-0.5">
                              {tal.powerName} · Печать #{tal.order} из 12
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-[#4ADE80] mt-1">
                              {formatStatBadges(tal.stats).join(' · ')}
                            </div>
                          </div>
                        </div>
                      </div>
                      <p className="text-[11px] text-[#9A968E] leading-relaxed">{tal.lore}</p>
                    </div>
                  ))}

                  <div className="flex items-center justify-between text-[11px] text-[#8E8A82] pt-1 px-0.5">
                    <span>Действуют до сдачи в Хранилище по сюжету</span>
                    <span className="font-mono tabular-nums text-[#86EFAC]">
                      В Хранилище: {vaultedTalismanIds.length}/12
                    </span>
                  </div>
                </div>
              )
            ) : bagItems.length === 0 ? (
              <p className="text-xs text-[#8E8A82] py-4 text-center border border-dashed border-white/10 rounded-xl">
                В рюкзаке пока пусто. Сражайтесь во враждебных локациях или купите снаряжение у
                кузнеца!
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {bagItems.map((item) => {
                  const rarity = RPG_RARITY_META[item.template.rarity];
                  const nextClassName = previewClassIfEquipped(item.template);
                  const levelLocked = hero.level < item.template.levelReq;
                  const equippedInSlot = equippedBySlot[item.template.slot]?.template ?? null;
                  const statComparisons = compareEquipmentStats(
                    item.template.stats,
                    equippedInSlot?.stats ?? null
                  );
                  const matchingClasses = getEquipmentClasses(item.template);

                  return (
                    <div
                      key={item.instance_id}
                      className={`rounded-xl border p-3 space-y-2 ${rarity.borderClass} ${rarity.bgClass}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-[#0B0B0E]/80 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
                            <PixelEquipIcon iconKey={item.template.iconKey} className="w-7 h-7" />
                          </div>
                          <div className="min-w-0">
                            <div className={`text-sm font-semibold leading-tight ${rarity.textClass}`}>
                              {item.template.name}
                            </div>
                            <div className="text-[11px] text-[#9A968E] mt-0.5">
                              {EQUIPMENT_SLOT_LABELS[item.template.slot]} · {rarity.label} · Ур.{' '}
                              {item.template.levelReq}+
                            </div>
                            <div className="text-[11px] text-[#9A968E] mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5">
                              <span>Класс:</span>
                              {matchingClasses.length > 0 ? (
                                matchingClasses.map((cls, idx) => (
                                  <React.Fragment key={cls.id}>
                                    <span className="font-medium" style={{ color: cls.accentHex }}>
                                      {cls.name}
                                    </span>
                                    {idx < matchingClasses.length - 1 && (
                                      <span className="text-white/25">/</span>
                                    )}
                                  </React.Fragment>
                                ))
                              ) : (
                                <span className="font-medium text-[#C7C2B8]">Любой класс</span>
                              )}
                            </div>
                            <div
                              className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums mt-1.5"
                              title={
                                equippedInSlot
                                  ? `Сравнение с надетым: ${equippedInSlot.name}`
                                  : 'Слот сейчас пуст'
                              }
                            >
                              {statComparisons.map((entry) => {
                                const colorClass =
                                  entry.diff > 0
                                    ? 'text-[#4ADE80]'
                                    : entry.diff < 0
                                      ? 'text-[#F87171]'
                                      : 'text-[#D8D3C8]';
                                const deltaLabel =
                                  equippedInSlot && entry.diff !== 0
                                    ? ` (${entry.diff > 0 ? '+' : ''}${entry.diff}${entry.suffix})`
                                    : '';
                                const label =
                                  entry.itemValue > 0
                                    ? `+${entry.itemValue}${entry.suffix} ${entry.shortLabel}${deltaLabel}`
                                    : `${entry.diff}${entry.suffix} ${entry.shortLabel}`;
                                return (
                                  <span key={entry.key} className={colorClass}>
                                    {label}
                                  </span>
                                );
                              })}
                            </div>
                            {equippedInSlot && (
                              <div className="text-[10px] text-[#7E7B74] mt-0.5 truncate">
                                Сравнение с: {equippedInSlot.name}
                              </div>
                            )}
                            {nextClassName && (
                              <div className="text-[11px] text-[#E5BC6B] mt-1">
                                Сменит класс на: <strong>{nextClassName}</strong>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => sellMutation.mutate(item.instance_id)}
                          className="px-2.5 py-1.5 rounded-md border border-white/12 bg-black/25 hover:bg-black/45 text-xs text-[#C7C2B8] whitespace-nowrap cursor-pointer"
                        >
                          Продать (+{item.template.sellGold} з.)
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || levelLocked}
                          onClick={() => equipMutation.mutate(item.instance_id)}
                          className="px-3 py-1.5 rounded-md bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 disabled:cursor-not-allowed text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                        >
                          {levelLocked ? `Нужен ур. ${item.template.levelReq}` : 'Надеть'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (7 cols): Locations, World NPCs & Shop, Branching Quests, Expedition Log */}
        <div className="lg:col-span-7 space-y-5">
          {/* Segmented Hub Tabs */}
          <div
            role="tablist"
            aria-label="Разделы игры"
            className="flex flex-wrap items-center gap-1 p-1 rounded-xl border border-white/[0.1] bg-[#14141A]"
          >
            {(
              [
                ['locations', 'Карта мира', MapIcon, null],
                ['npcs', 'NPC и лавка', Users, locationNpcs.length || null],
                ['quests', 'Задания', ScrollText, state.active_quests.length || null],
                ['log', 'Журнал', Sparkles, null],
              ] as const
            ).map(([id, label, Icon, count]) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`flex-1 min-w-[110px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                      : 'text-[#B5B0A6] hover:text-[#F5F3EE] hover:bg-white/[0.05]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                  {count ? (
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        active ? 'text-[#0B0B0E]/80' : 'text-[#D4A853]'
                      }`}
                    >
                      ({count})
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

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

          {/* TAB 1: INTERACTIVE WORLD MAP & LOCATIONS LIST */}
          {activeTab === 'locations' && (
            <section className="space-y-4">
              {/* View Switcher: Interactive Map vs. Full Locations List */}
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-[#9A968E]">
                  {locationsView === 'map'
                    ? 'Выбирайте мирные города, локации и подземелья прямо на карте'
                    : 'Полный перечень всех регионов Элдории'}
                </p>
                <div
                  role="group"
                  aria-label="Режим отображения локаций"
                  className="inline-flex items-center gap-1 p-1 rounded-lg border border-white/[0.1] bg-[#14141A] shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => setLocationsView('map')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      locationsView === 'map'
                        ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                        : 'text-[#B5B0A6] hover:text-[#F5F3EE]'
                    }`}
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    <span>Карта</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocationsView('list')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      locationsView === 'list'
                        ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                        : 'text-[#B5B0A6] hover:text-[#F5F3EE]'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Список</span>
                  </button>
                </div>
              </div>

              {locationsView === 'map' ? (
                <WorldMapPanel
                  state={state}
                  isBusy={isBusy}
                  onTravel={(locationId) => travelMutation.mutate(locationId)}
                  onRest={() => restMutation.mutate()}
                  onOpenNpcs={() => setActiveTab('npcs')}
                  onOpenQuests={() => setActiveTab('quests')}
                />
              ) : (
                <>
                  {currentLocation.type === 'peaceful' && hero.hp < hero.max_hp && (
                    <div className="rounded-xl border border-[#4ADE80]/30 bg-[#102018] px-4 py-3 flex items-center justify-between gap-3">
                      <span className="text-xs sm:text-sm text-[#BBF7D0]">
                        Вы в мирной локации — можно бесплатно восстановить все очки здоровья.
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => restMutation.mutate()}
                        className="px-3 py-1.5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-[#052E16] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Отдохнуть (100% HP)
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3.5">
                    {RPG_LOCATION_LIST.map((loc) => {
                      const isHere = loc.id === currentLocation.id;
                      const locked = hero.level < loc.minLevel;
                      const kindMeta = RPG_LOCATION_KIND_META[loc.locationKind];
                      const enemies = loc.enemyIds
                        .map((id) => RPG_ENEMY_MAP[id]?.name)
                        .filter(Boolean);
                      const npcs = loc.npcIds
                        .map((id) => RPG_NPC_MAP[id]?.name)
                        .filter(Boolean);

                      return (
                        <div
                          key={loc.id}
                          className={`rounded-2xl border overflow-hidden bg-[#14141A] grid grid-cols-1 sm:grid-cols-12 ${
                            isHere ? 'border-[#D4A853]/70' : 'border-white/[0.08]'
                          }`}
                        >
                          <div className="sm:col-span-4 h-36 sm:h-auto relative bg-[#0B0B0E]">
                            <img
                              src={loc.backdropUrl}
                              alt={loc.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                              style={{ imageRendering: 'pixelated' }}
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                            <span
                              className={`absolute bottom-2 left-2.5 text-[11px] font-semibold ${kindMeta.textClass}`}
                            >
                              {kindMeta.label} · Ур. {loc.minLevel}+
                            </span>
                          </div>

                          <div className="sm:col-span-8 p-4 flex flex-col justify-between gap-3">
                            <div>
                              <div className="flex items-start justify-between gap-2">
                                <h3 className="font-display text-lg font-semibold text-[#F5F3EE]">
                                  {loc.name}
                                </h3>
                                {isHere && (
                                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#D4A853] whitespace-nowrap">
                                    <MapPin className="w-3.5 h-3.5" />
                                    Вы здесь
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#9A968E] mt-1 leading-relaxed">
                                {loc.description}
                              </p>
                              <div className="mt-2 text-[11px] text-[#C7C2B8]">
                                {loc.type === 'peaceful' ? (
                                  <span>NPC: {npcs.join(', ')}</span>
                                ) : (
                                  <span>Враги: {enemies.join(', ')}</span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-2">
                              {isHere && loc.type === 'peaceful' && (
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('npcs')}
                                  className="px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs text-[#F5F3EE] whitespace-nowrap cursor-pointer"
                                >
                                  К наставникам
                                </button>
                              )}
                              {!isHere && (
                                <button
                                  type="button"
                                  disabled={isBusy || locked}
                                  onClick={() => travelMutation.mutate(loc.id)}
                                  className="px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 disabled:cursor-not-allowed text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                                >
                                  {locked ? `Откроется на ур. ${loc.minLevel}` : 'Отправиться'}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          )}

          {/* TAB 2: WORLD NPCs, QUEST GIVERS & RPG MERCHANT */}
          {activeTab === 'npcs' && (
            <section className="space-y-4">
              {locationNpcs.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#14141A] p-6 text-center space-y-3">
                  <p className="text-sm text-[#C7C2B8]">
                    В локации «{currentLocation.name}» нет мирных NPC — здесь идёт охота на
                    монстров.
                  </p>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => travelMutation.mutate('oakshield_citadel')}
                    className="px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold cursor-pointer"
                  >
                    Вернуться в Крепость Дубовый Щит
                  </button>
                </div>
              ) : (
                <>
                  {/* NPC Selector Tabs */}
                  <div className="flex flex-wrap gap-2">
                    {locationNpcs.map((npc) => {
                      const npcClass = resolveCharacterClass(getEquipmentByIds(npc.equippedIds));
                      const isSel = activeNpc?.id === npc.id;
                      const hasReady = npcHasReadyQuest(npc.id);
                      const isNextStoryNpc = nextStoryQuestDef?.npcId === npc.id;
                      return (
                        <button
                          key={npc.id}
                          type="button"
                          onClick={() => handleFocusNpc(npc.id)}
                          className={`px-3.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                            isSel
                              ? 'border-[#D4A853] bg-[#D4A853]/12 text-[#F5F3EE]'
                              : isNextStoryNpc
                                ? 'border-[#D4A853]/55 bg-[#1B1810] text-[#F5F3EE] hover:border-[#D4A853]'
                                : 'border-white/10 bg-[#14141A] text-[#B5B0A6] hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 text-sm font-semibold">
                            <span>{npc.name}</span>
                            {hasReady && (
                              <span
                                className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#D4A853] text-[#0B0B0E] text-[10px] font-bold shrink-0"
                                title={
                                  isNextStoryNpc
                                    ? 'Следующая глава «Хроники Двенадцати Печатей»'
                                    : 'Есть доступное задание'
                                }
                              >
                                !
                              </span>
                            )}
                          </div>
                          <div className="text-[11px]" style={{ color: npcClass.accentHex }}>
                            {npcClass.name} · {npc.roleTitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {activeNpc && (() => {
                    const npcEquip = getEquipmentByIds(activeNpc.equippedIds);
                    const npcClass = resolveCharacterClass(npcEquip);
                    const npcQuests = RPG_QUEST_LIST.filter((q) => {
                      if (q.npcId !== activeNpc.id) return false;
                      if (!q.prerequisiteQuestId) return true;
                      return (
                        state.completed_quest_ids.includes(q.prerequisiteQuestId) ||
                        state.completed_quest_ids.includes(q.id) ||
                        state.active_quests.some((aq) => aq.quest_id === q.id)
                      );
                    });

                    return (
                      <div className="rounded-2xl border border-white/[0.09] bg-[#14141A] p-5 space-y-5">
                        {/* NPC Header + Class & Equipped Gear */}
                        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                          <div className="w-28 h-28 rounded-xl border border-white/12 bg-[#0D0E13] flex items-end justify-center p-1.5 shrink-0">
                            <PixelNpcSprite
                              spriteKey={activeNpc.spriteKey}
                              name={activeNpc.name}
                              fallbackClassId={npcClass.id}
                              fallbackGender={activeNpc.gender}
                              className="w-24 h-24 drop-shadow-[0_4px_8px_rgba(0,0,0,0.8)]"
                            />
                          </div>
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-display text-xl font-semibold text-[#F5F3EE]">
                                {activeNpc.name}
                              </h3>
                              <span
                                className="text-xs font-semibold"
                                style={{ color: npcClass.accentHex }}
                              >
                                {npcClass.name}
                              </span>
                            </div>
                            <p className="text-sm text-[#D8D3C8] leading-relaxed">
                              «{activeNpc.greeting}»
                            </p>
                            <p className="text-[11px] text-[#8E8A82]">
                              Снаряжение NPC: {npcEquip.map((e) => e.name).join(' · ')}
                            </p>
                          </div>
                        </div>

                        {activeNpc.canRest && hero.hp < hero.max_hp && (
                          <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/[0.07]">
                            <span className="text-xs text-[#9A968E]">
                              Восстановить силы перед новым походом
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => restMutation.mutate()}
                              className="px-3 py-1.5 rounded-lg border border-[#4ADE80]/40 bg-[#10241A] hover:bg-[#143022] text-xs font-medium text-[#86EFAC] whitespace-nowrap cursor-pointer"
                            >
                              Отдохнуть ({hero.hp}/{hero.max_hp} HP)
                            </button>
                          </div>
                        )}

                        {/* Quests Offered by this NPC */}
                        {npcQuests.length > 0 && (
                          <div className="space-y-3 pt-4 border-t border-white/[0.08]">
                            <h4 className="text-xs font-semibold text-[#E5BC6B]">
                              Задания наставника
                            </h4>
                            {npcQuests.map((quest) => {
                              const isActive = state.active_quests.some(
                                (aq) => aq.quest_id === quest.id
                              );
                              const isDonePermanent = state.completed_quest_ids.includes(quest.id);
                              const isDoneToday = state.daily_completed_quest_ids.includes(quest.id);
                              const levelLocked = hero.level < quest.minLevel;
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
                                  className={`rounded-xl border p-4 space-y-2.5 ${
                                    quest.storylineId === 'twelve_seals' && !isDonePermanent
                                      ? 'border-[#D4A853]/40 bg-[#17150F]'
                                      : 'border-white/[0.08] bg-[#0F1016]'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                      {quest.storylineId === 'twelve_seals' && (
                                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#E5BC6B] mb-1">
                                          <span>
                                            Хроника Двенадцати Печатей · Глава {quest.storylineStep}/25
                                          </span>
                                          {grantTal && (
                                            <span style={{ color: grantTal.accentHex }}>
                                              · Даёт бафф: {grantTal.name} ({grantTal.buffSummary})
                                            </span>
                                          )}
                                          {submitTal && (
                                            <span className="text-[#86EFAC]">
                                              · Сдача: {submitTal.name} в Хранилище
                                            </span>
                                          )}
                                          {quest.equipsAllTalismansOnAccept && (
                                            <span className="text-[#FDE047] font-semibold">
                                              · Выдаёт ВСЕ 12 Печатей на финал!
                                            </span>
                                          )}
                                        </div>
                                      )}
                                      <h5 className="text-sm font-semibold text-[#F5F3EE]">
                                        {quest.title}
                                      </h5>
                                      <p className="text-xs text-[#9A968E] mt-0.5">
                                        {quest.summary}
                                      </p>
                                    </div>
                                    <span className="text-[11px] font-mono text-[#9A968E] whitespace-nowrap">
                                      Ур. {quest.minLevel}+
                                      {quest.repeatableDaily ? ' · Ежедневное' : ''}
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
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
                                      <button
                                        type="button"
                                        onClick={() => setActiveTab('quests')}
                                        className="px-3 py-1.5 rounded-lg border border-[#D4A853]/50 text-xs font-medium text-[#E5BC6B] cursor-pointer"
                                      >
                                        Перейти к квесту
                                      </button>
                                    ) : isDonePermanent ? (
                                      <span className="inline-flex items-center gap-1 text-xs text-[#4ADE80]">
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        Выполнено
                                      </span>
                                    ) : isDoneToday ? (
                                      <span className="text-xs text-[#9A968E]">
                                        Выполнено сегодня
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={isBusy || levelLocked}
                                        onClick={() => acceptQuestMutation.mutate(quest.id)}
                                        className="px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
                                      >
                                        {levelLocked
                                          ? `Нужен ур. ${quest.minLevel}`
                                          : 'Принять задание'}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* NPC Merchant RPG Gear Shop */}
                        {activeNpc.shopItemIds && activeNpc.shopItemIds.length > 0 && (
                          <div className="space-y-3 pt-4 border-t border-white/[0.08]">
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="text-xs font-semibold text-[#E5BC6B] flex items-center gap-1.5">
                                <ShoppingBag className="w-3.5 h-3.5" />
                                Лавка снаряжения (за игровое золото)
                              </h4>
                              <span className="font-mono text-xs text-[#FBBF24] tabular-nums">
                                У вас: {hero.gold} з.
                              </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {activeNpc.shopItemIds.map((tplId) => {
                                const tpl = getEquipmentById(tplId);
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
                                        <PixelEquipIcon iconKey={tpl.iconKey} className="w-6 h-6" />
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
                                        <div className="text-[11px] text-[#D8D3C8] mt-1">
                                          {formatStatBadges(tpl.stats).join(' · ')}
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
                                      disabled={isBusy || !canAfford}
                                      onClick={() =>
                                        buyMutation.mutate({
                                          npcId: activeNpc.id,
                                          templateId: tpl.id,
                                        })
                                      }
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
                    );
                  })()}
                </>
              )}
            </section>
          )}

          {/* TAB 3: ACTIVE BRANCHING QUESTS & STAT CHECKS */}
          {activeTab === 'quests' && (
            <section className="space-y-4">
              {/* 25-Chapter Comedic Storyline Tracker: Хроника Двенадцати Печатей */}
              <div className="rounded-2xl border border-[#D4A853]/35 bg-[#15141B] p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Crown className="w-4 h-4 text-[#D4A853] shrink-0" />
                    <h3 className="font-display text-base sm:text-lg font-semibold text-[#F5F3EE]">
                      Хроника Двенадцати Печатей
                    </h3>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[#E5BC6B]">
                    {completedStoryCount}/25 глав · {vaultedTalismanIds.length}/12 в Хранилище
                  </span>
                </div>

                {/* 12 Zodiac Seals Vault Strip */}
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-1.5">
                  {RPG_TALISMAN_LIST.map((tal) => {
                    const isHeld = heldTalismanIds.includes(tal.id);
                    const isVaulted = vaultedTalismanIds.includes(tal.id);
                    return (
                      <div
                        key={tal.id}
                        title={`${tal.name} (${tal.powerName})\nБафф: ${tal.buffSummary}\n${tal.lore}`}
                        className={`rounded-lg border px-2 py-1.5 text-center transition-colors ${
                          isHeld
                            ? 'border-[#FBBF24] bg-[#29200E] text-[#FDE68A] shadow-[0_0_12px_rgba(251,191,36,0.22)]'
                            : isVaulted
                              ? 'border-[#22C55E]/40 bg-[#0F2017] text-[#86EFAC]'
                              : 'border-white/[0.07] bg-[#0D0E14] text-[#6E6B64]'
                        }`}
                      >
                        <div className="text-[11px] font-semibold truncate">
                          {isHeld ? '✦ ' : isVaulted ? '✓ ' : ''}
                          {tal.animal}
                        </div>
                        <div className="text-[9px] truncate opacity-80">
                          {isHeld ? 'Бафф!' : isVaulted ? 'В сейфе' : `Печать #${tal.order}`}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Next Storyline Chapter Guide & 1-Click Navigation */}
                {completedStoryCount >= TALISMAN_STORY_QUESTS.length ? (
                  <div className="rounded-xl border border-[#22C55E]/35 bg-[#102018] px-3.5 py-2.5 text-xs text-[#BBF7D0]">
                    Сюжетная линия пройдена! Пепельный Император Шэнь снова превращён в каменную
                    статую, а все 12 Печатей Зверей запечатаны в Хранилище Элдории.
                  </div>
                ) : activeStoryQuestDef ? (
                  <div className="rounded-xl border border-[#D4A853]/30 bg-[#1B1810] px-3.5 py-2.5 text-xs text-[#F5E0A8] flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Активна глава {activeStoryQuestDef.storylineStep}/25:{' '}
                      <strong>{activeStoryQuestDef.title}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        handleFocusNpc(activeStoryQuestDef.npcId, true);
                        setStageQuestId(activeStoryQuestDef.id);
                        setStageCompletion(null);
                        scrollToStage();
                      }}
                      className="px-2.5 py-1 rounded-md bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-[11px] font-semibold cursor-pointer"
                    >
                      Открыть диалог в сцене
                    </button>
                  </div>
                ) : nextStoryQuestDef ? (() => {
                  const nextNpc = RPG_NPC_MAP[nextStoryQuestDef.npcId];
                  const nextLoc = getLocationById(nextStoryQuestDef.locationId);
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
                          <span className="text-[#D8D3C8]">{nextNpc?.name ?? 'Наставник'}</span> ·{' '}
                          <span>{nextLoc?.name ?? ''}</span>
                          {questLevelLocked ? ` · Требуется ур. ${nextStoryQuestDef.minLevel}` : ''}
                        </div>
                      </div>
                      {inSameLoc ? (
                        <button
                          type="button"
                          onClick={() => {
                            handleFocusNpc(nextStoryQuestDef.npcId, true);
                            scrollToStage();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Поговорить с {nextNpc?.name ?? 'NPC'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy || locLevelLocked}
                          onClick={() => {
                            pendingNpcAfterTravelRef.current = nextStoryQuestDef.npcId;
                            setSelectedNpcId(nextStoryQuestDef.npcId);
                            travelMutation.mutate(nextStoryQuestDef.locationId);
                            scrollToStage();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {locLevelLocked && nextLoc
                            ? `Откроется на ур. ${nextLoc.minLevel}`
                            : `Отправиться в «${nextLoc?.name ?? 'город'}»`}
                        </button>
                      )}
                    </div>
                  );
                })() : null}
              </div>

              {latestOutcome && !latestCompletion && (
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

              {state.active_quests.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#14141A] p-6 text-center space-y-3">
                  <p className="text-sm text-[#C7C2B8]">
                    У вас нет активных заданий. Начните следующую главу «Хроники Двенадцати
                    Печатей» или поговорите с наставниками в городе!
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('npcs')}
                    className="px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold cursor-pointer"
                  >
                    Открыть NPC и задания
                  </button>
                </div>
              ) : (
                state.active_quests.map((aq) => {
                  const quest = RPG_QUEST_LIST.find((q) => q.id === aq.quest_id);
                  if (!quest) return null;
                  const stage = quest.stages[aq.stage_id];
                  const npc = RPG_NPC_MAP[quest.npcId];
                  const needsKills = aq.kills_required > 0 && aq.kills_done < aq.kills_required;
                  const battleLoc = quest.requiredBattleLocationId
                    ? getLocationById(quest.requiredBattleLocationId)
                    : null;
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
                      className="rounded-2xl border border-[#D4A853]/30 bg-[#14141A] p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/[0.08] pb-3">
                        <div>
                          <p className="text-xs text-[#D4A853]">
                            От: {npc?.name ?? 'Наставник'}
                            {quest.storylineStep ? ` · Глава ${quest.storylineStep}/25` : ''}
                          </p>
                          <h3 className="font-display text-xl font-semibold text-[#F5F3EE]">
                            {quest.title}
                          </h3>
                          {grantTal && (
                            <p className="text-xs mt-1" style={{ color: grantTal.accentHex }}>
                              Награда-бафф: {grantTal.name} ({grantTal.buffSummary})
                            </p>
                          )}
                          {submitTal && (
                            <p className="text-xs text-[#86EFAC] mt-1">
                              После испытания сдайте «{submitTal.name}» в Хранилище
                            </p>
                          )}
                        </div>
                        <div className="text-xs font-mono text-[#9A968E] text-right">
                          {displaySiteCoins > 0 && (
                            <>
                              <span className="text-[#4ADE80]">+{displaySiteCoins} Е</span>
                              {' · '}
                            </>
                          )}
                          <span className="text-[#FBBF24]">+{quest.rewards.gold} з.</span>
                          {displaySiteItemName && (
                            <div className="text-[#E5BC6B] mt-0.5">
                              + {displaySiteItemName} (сайт)
                            </div>
                          )}
                        </div>
                      </div>

                      {needsKills ? (
                        <div className="rounded-xl border border-[#FB923C]/35 bg-[#1D1510] p-4 space-y-3">
                          <div className="flex items-center justify-between text-xs sm:text-sm">
                            <span className="text-[#FDBA74] font-medium">
                              Победите врагов в «{battleLoc?.name ?? 'боевой зоне'}»
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE]">
                              {aq.kills_done} / {aq.kills_required}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-[#FB923C] transition-[width] duration-300"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.round((aq.kills_done / aq.kills_required) * 100)
                                )}%`,
                              }}
                            />
                          </div>
                          {battleLoc && currentLocation.id !== battleLoc.id && (
                            <button
                              type="button"
                              disabled={isBusy || hero.level < battleLoc.minLevel}
                              onClick={() => travelMutation.mutate(battleLoc.id)}
                              className="px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 text-[#0B0B0E] text-xs font-semibold cursor-pointer"
                            >
                              Отправиться в «{battleLoc.name}»
                            </button>
                          )}
                          {battleLoc && currentLocation.id === battleLoc.id && (
                            <p className="text-xs text-[#C7C2B8]">
                              Автобой уже идёт! Дождитесь {aq.kills_required - aq.kills_done} побед
                              или нажмите «Обновить» выше.
                            </p>
                          )}
                        </div>
                      ) : stage ? (
                        <div className="space-y-4">
                          <div className="space-y-1.5">
                            <h4 className="text-sm font-semibold text-[#E5BC6B]">{stage.title}</h4>
                            <p className="text-sm text-[#DDD8CE] leading-relaxed">
                              {stage.narrative}
                            </p>
                          </div>

                          {/* Comedic RPG Character Dialogue Transcript */}
                          {stage.dialogue && stage.dialogue.length > 0 && (
                            <div className="rounded-xl border border-white/[0.08] bg-[#0D0E14] p-3.5 space-y-2.5">
                              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#9A968E]">
                                <MessageSquare className="w-3.5 h-3.5 text-[#D4A853]" />
                                <span>Диалог сцены</span>
                              </div>
                              <div className="space-y-2">
                                {stage.dialogue.map((line, idx) => {
                                  const speakerLabel =
                                    line.speakerRole === 'hero' && line.speaker === 'Герой'
                                      ? heroDisplayName
                                      : line.speaker;
                                  const roleBorder =
                                    line.speakerRole === 'hero'
                                      ? 'border-[#4ADE80]/55 bg-[#0E1E16]/60'
                                      : line.speakerRole === 'villain'
                                        ? 'border-[#FB923C]/60 bg-[#211310]/60'
                                        : line.speakerRole === 'narrator'
                                          ? 'border-white/20 bg-white/[0.02]'
                                          : 'border-[#D4A853]/55 bg-[#1B170F]/60';
                                  const speakerColor =
                                    line.speakerRole === 'hero'
                                      ? 'text-[#4ADE80]'
                                      : line.speakerRole === 'villain'
                                        ? 'text-[#FB923C]'
                                        : line.speakerRole === 'narrator'
                                          ? 'text-[#9A968E]'
                                          : 'text-[#E5BC6B]';

                                  return (
                                    <div
                                      key={`${stage.id}-dlg-${idx}`}
                                      className={`rounded-r-lg border-l-2 px-3 py-2 text-xs sm:text-[13px] leading-relaxed ${roleBorder}`}
                                    >
                                      <span className={`font-semibold ${speakerColor}`}>
                                        {speakerLabel}:{' '}
                                      </span>
                                      <span
                                        className={
                                          line.speakerRole === 'narrator'
                                            ? 'italic text-[#B8B4AA]'
                                            : 'text-[#E7E3DA]'
                                        }
                                      >
                                        «{line.text}»
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <div className="space-y-2.5">
                            {stage.choices.map((choice) => {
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
                                  disabled={isBusy}
                                  onClick={() =>
                                    chooseQuestMutation.mutate({
                                      questId: quest.id,
                                      choiceId: choice.id,
                                    })
                                  }
                                  className="w-full text-left rounded-xl border border-white/12 hover:border-[#D4A853]/70 bg-[#0F1016] hover:bg-[#191922] p-3.5 transition-colors space-y-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-sm font-semibold text-[#F5F3EE]">
                                      {choice.label}
                                    </span>
                                    {calc && choice.check ? (
                                      <span className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums">
                                        <Dice5 className="w-3.5 h-3.5 text-[#D4A853]" />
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
                                      <span className="text-xs text-[#4ADE80]">Без риска</span>
                                    )}
                                  </div>
                                  <p className="text-xs text-[#9A968E]">{choice.description}</p>
                                  {calc && choice.check && (
                                    <p className="text-[11px] font-mono text-[#B8B4AA]">
                                      Ваш модификатор: +{calc.statBonus} (
                                      {RPG_STAT_LABELS[choice.check.stat]})
                                      {calc.classBonus > 0
                                        ? ` +${calc.classBonus} (бонус класса «${hero.class_info.name}»)`
                                        : ''}{' '}
                                      против DC {choice.check.dc}
                                    </p>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}

              {/* Completed Quest Archive */}
              {state.completed_quest_ids.length > 0 && (
                <div className="rounded-xl border border-white/[0.07] bg-[#14141A] p-4 space-y-2">
                  <h4 className="text-xs font-semibold text-[#9A968E]">
                    Завершённые сюжетные задания ({state.completed_quest_ids.length})
                  </h4>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#86EFAC]">
                    {state.completed_quest_ids.map((qid) => {
                      const q = RPG_QUEST_LIST.find((item) => item.id === qid);
                      return q ? <span key={qid}>✓ {q.title}</span> : null;
                    })}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* TAB 4: EXPEDITION LOG */}
          {activeTab === 'log' && (
            <section className="rounded-2xl border border-white/[0.09] bg-[#14141A] p-5 space-y-3">
              <h3 className="font-display text-lg font-semibold text-[#F5F3EE]">Журнал хроник</h3>
              {state.recent_log.length === 0 ? (
                <p className="text-xs text-[#8E8A82]">Записей пока нет.</p>
              ) : (
                <ul className="space-y-2 max-h-[460px] overflow-y-auto pr-1 text-xs sm:text-sm">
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
      </div>
    </div>
  );
}
