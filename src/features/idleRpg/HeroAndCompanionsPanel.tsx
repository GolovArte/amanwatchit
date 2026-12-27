import React, { useMemo, useRef, useState } from 'react';
import {
  Backpack,
  Coins,
  Crown,
  Flame,
  Heart,
  Package,
  Search,
  Shield,
  Sparkles,
  Swords,
  UserMinus,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  getEquipmentClasses,
  RPG_CLASS_LIST,
  RPG_CLASS_REGISTRY,
  resolveCharacterClass,
} from '../../idleRpg/classes';
import { RPG_GENDER_LABELS } from '../../idleRpg/characterCreation';
import { getSkirmishSkillsGrantedByItem } from '../../idleRpg/skirmishSkills';
import { isNpcRecruitable } from '../../idleRpg/stageSpec';
import { RPG_TALISMAN_LIST, getTalismanById } from '../../idleRpg/talismans';
import {
  EQUIPMENT_SLOT_LABELS,
  EQUIPMENT_SLOT_ORDER,
  RPG_RARITY_META,
  RPG_STAT_LABELS,
  type EquipmentSlot,
  type IdleRpgStateDTO,
  type RpgCompanionDTO,
  type RpgInventoryItemDTO,
  type RpgStatsBlock,
  type RpgStatKey,
  type RpgTalismanDefinition,
} from '../../types/idleRpg';
import {
  ClassIcon,
  EquipmentClassCornerBadges,
  groupInventoryByClass,
  INVENTORY_CLASS_ORDER,
  matchesInventoryClassFilter,
  type InventoryClassFilter,
} from './ClassIcon';
import { EquipmentStatComparison } from './EquipmentStatComparison';
import { PixelEquipIcon, PixelHeroSprite, PixelNpcSprite } from './PixelSprites';
import { useVisibleNowMs } from './LiveCountdownText';
import type { EldoriaWorldView } from './useEldoriaWorld';

interface HeroAndCompanionsPanelProps {
  world: EldoriaWorldView;
  state: IdleRpgStateDTO;
  currentLocationId: string;
  isBusy: boolean;
  actionsBlockedByFatigue?: boolean;
  onClose: () => void;
  onEquipHero: (instanceId: string) => void;
  onUnequipHero: (slot: EquipmentSlot) => void;
  onEquipCompanion: (npcId: string, instanceId: string) => void;
  onUnequipCompanion: (npcId: string, slot: EquipmentSlot) => void;
  onUseConsumable: (instanceId: string, targetNpcId?: string | null) => void;
  onSellItem: (instanceId: string) => void;
  onRecruitCompanion: (npcId: string) => void;
  onDismissCompanion: (npcId: string) => void;
  onOpenChronicle?: () => void;
  nowMs?: number;
}

function formatDurationMinutesShort(minutes: number): string {
  const safe = Math.max(1, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours > 0 && mins > 0) return `${hours} ч ${mins} мин`;
  if (hours > 0) return `${hours} ч`;
  return `${mins} мин`;
}

function formatStatBadges(stats: Partial<RpgStatsBlock>): string[] {
  const keys: RpgStatKey[] = [
    'damage',
    'defense',
    'maxHp',
    'maxFatigue',
    'critChance',
    'strength',
    'agility',
    'intellect',
    'charisma',
  ];
  const out: string[] = [];
  for (const k of keys) {
    const val = stats[k];
    if (typeof val === 'number' && val !== 0) {
      out.push(`${RPG_STAT_LABELS[k]} ${val > 0 ? `+${val}` : val}${k === 'critChance' ? '%' : ''}`);
    }
  }
  return out;
}

type SelectedTab = 'hero' | 'recruit' | `companion:${string}`;
type BagFilter = 'all' | 'equipment' | 'consumable' | EquipmentSlot;
type HeroGearSubTab = 'equipment' | 'seals';

export function HeroAndCompanionsPanel({
  world,
  state,
  currentLocationId,
  isBusy,
  actionsBlockedByFatigue = false,
  onClose,
  onEquipHero,
  onUnequipHero,
  onEquipCompanion,
  onUnequipCompanion,
  onUseConsumable,
  onSellItem,
  onRecruitCompanion,
  onDismissCompanion,
  onOpenChronicle,
  nowMs,
}: HeroAndCompanionsPanelProps) {
  const { hero, companions, max_companions: maxCompanions, inventory } = state;
  const localNowMs = useVisibleNowMs(
    nowMs === undefined && (hero.active_fatigue_buffs?.length ?? 0) > 0
  );
  const currentMs = nowMs ?? localNowMs;
  const [selectedTab, setSelectedTab] = useState<SelectedTab>('hero');
  const [bagFilter, setBagFilter] = useState<BagFilter>('all');
  const [bagClassFilter, setBagClassFilter] = useState<InventoryClassFilter>('all');
  const [heroGearSubTab, setHeroGearSubTab] = useState<HeroGearSubTab>('equipment');
  const [showClassGuide, setShowClassGuide] = useState(false);
  const [recruitSearch, setRecruitSearch] = useState('');
  const bagSectionRef = useRef<HTMLElement | null>(null);

  const handleSelectSlotFromInventory = (slot: EquipmentSlot) => {
    setBagFilter(slot);
    setBagClassFilter('all');
    bagSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const activeCompanion: RpgCompanionDTO | null = useMemo(() => {
    if (!selectedTab.startsWith('companion:')) return null;
    const npcId = selectedTab.slice('companion:'.length);
    return companions.find((c) => c.npc_id === npcId) ?? null;
  }, [companions, selectedTab]);

  // Fall back to hero if the currently inspected companion was dismissed
  const effectiveTab: SelectedTab =
    selectedTab.startsWith('companion:') && !activeCompanion ? 'hero' : selectedTab;

  const heroDisplayName = hero.character_name || hero.class_info.name;
  const companionIdSet = useMemo(
    () => new Set(companions.map((c) => c.npc_id)),
    [companions]
  );
  const companionNameMap = useMemo(
    () => Object.fromEntries(companions.map((c) => [c.npc_id, c.name])),
    [companions]
  );

  const heroEquippedBySlot = useMemo(() => {
    const map: Partial<Record<EquipmentSlot, RpgInventoryItemDTO>> = {};
    for (const item of inventory) {
      if (item.equipped_slot && !item.companion_npc_id && item.template) {
        map[item.equipped_slot] = item;
      }
    }
    return map;
  }, [inventory]);

  const bagClassCounts = useMemo(() => {
    const counts: Partial<Record<InventoryClassFilter, number>> = {};
    for (const item of inventory) {
      if (item.item_kind !== 'equipment' || !item.template) continue;
      const classes = getEquipmentClasses(item.template);
      if (classes.length === 0) {
        counts.universal = (counts.universal ?? 0) + 1;
      } else {
        for (const cls of classes) {
          counts[cls.id] = (counts[cls.id] ?? 0) + 1;
        }
      }
    }
    return counts;
  }, [inventory]);

  const filteredBagItems = useMemo(() => {
    return inventory.filter((item) => {
      if (bagFilter === 'equipment' && item.item_kind !== 'equipment') return false;
      if (bagFilter === 'consumable' && item.item_kind !== 'consumable') return false;
      if (
        bagFilter !== 'all' &&
        bagFilter !== 'equipment' &&
        bagFilter !== 'consumable' &&
        (item.item_kind !== 'equipment' || item.template?.slot !== bagFilter)
      ) {
        return false;
      }
      if (bagFilter !== 'consumable' && bagClassFilter !== 'all') {
        if (!matchesInventoryClassFilter(item, bagClassFilter)) return false;
      }
      return true;
    });
  }, [bagClassFilter, bagFilter, inventory]);

  const groupedBag = useMemo(() => groupInventoryByClass(filteredBagItems), [filteredBagItems]);

  const heldTalismans = useMemo(() => {
    return hero.held_talisman_ids
      .map((id) => getTalismanById(id))
      .filter((t): t is RpgTalismanDefinition => Boolean(t));
  }, [hero.held_talisman_ids]);

  const combinedTalismanBonuses = useMemo(() => {
    if (heldTalismans.length === 0) return null;
    const acc: Partial<RpgStatsBlock> = {};
    for (const tal of heldTalismans) {
      for (const [key, val] of Object.entries(tal.stats)) {
        if (typeof val === 'number' && val !== 0) {
          const statKey = key as RpgStatKey;
          acc[statKey] = (acc[statKey] ?? 0) + val;
        }
      }
    }
    return acc;
  }, [heldTalismans]);

  const allTwelveTalismansHeld = heldTalismans.length >= RPG_TALISMAN_LIST.length;

  const allRecruitableNpcs = useMemo(
    () => world.npcs.filter((npc) => isNpcRecruitable(npc, state.completed_quest_ids)),
    [world.npcs, state.completed_quest_ids]
  );

  const recruitableNpcs = useMemo(() => {
    const q = recruitSearch.trim().toLowerCase();
    return allRecruitableNpcs
      .filter((npc) => {
        if (!q) return true;
        return (
          npc.name.toLowerCase().includes(q) ||
          npc.roleTitle.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aInParty = companionIdSet.has(a.id) ? 1 : 0;
        const bInParty = companionIdSet.has(b.id) ? 1 : 0;
        if (aInParty !== bInParty) return bInParty - aInParty;
        const aHere = a.locationId === currentLocationId ? 1 : 0;
        const bHere = b.locationId === currentLocationId ? 1 : 0;
        if (aHere !== bHere) return bHere - aHere;
        return a.name.localeCompare(b.name, 'ru');
      });
  }, [allRecruitableNpcs, companionIdSet, currentLocationId, recruitSearch]);

  const hpPct = Math.max(0, Math.min(100, Math.round((hero.hp / Math.max(1, hero.max_hp)) * 100)));
  const fatiguePct = Math.max(
    0,
    Math.min(100, Math.round((hero.fatigue / Math.max(1, hero.max_fatigue)) * 100))
  );
  const xpPct = Math.max(
    0,
    Math.min(100, Math.round((hero.xp / Math.max(1, hero.xp_to_next)) * 100))
  );

  const fatigueBarColor = hero.is_sleeping
    ? 'bg-[#60A5FA]'
    : hero.is_exhausted || fatiguePct >= 90
      ? 'bg-[#EF4444]'
      : fatiguePct >= 65
        ? 'bg-[#F59E0B]'
        : 'bg-[#38BDF8]';

  const fatigueStatusText = hero.is_sleeping
    ? 'Сон · усталость снижается'
    : hero.is_exhausted
      ? 'Предел — нужен отдых'
      : fatiguePct === 0
        ? 'Полон сил'
        : fatiguePct >= 65
          ? 'Нарастает усталость'
          : 'В норме';

  const emptySlotsCount = Math.max(0, maxCompanions - companions.length);

  const renderBagSection = (
    target: { kind: 'hero' } | { kind: 'companion'; companion: RpgCompanionDTO }
  ) => {
    const targetName = target.kind === 'hero' ? heroDisplayName : target.companion.name;

    return (
      <section
        ref={bagSectionRef}
        className="rounded-xl border border-white/[0.08] bg-[#141419]/45 p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#F5F3EE]">
            <Backpack className="w-4 h-4 text-[#D4A853]" />
            <span>Общий инвентарь отряда</span>
            <span className="font-mono text-xs text-[#9A968E] tabular-nums">
              ({inventory.length}/48)
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-[#9A968E]">
            <span>
              Надеть на: <strong className="text-[#E5BC6B]">{targetName}</strong>
            </span>
            {bagFilter !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setBagFilter('all');
                  setBagClassFilter('all');
                }}
                className="px-2 py-0.5 rounded-md border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-[10px] text-[#E5E2DC] cursor-pointer"
              >
                Сбросить фильтр
              </button>
            )}
          </div>
        </div>

        {/* Bag Filter Strip */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', 'Все'],
              ['equipment', 'Снаряжение'],
              ['consumable', 'Припасы'],
              ...EQUIPMENT_SLOT_ORDER.map((s) => [s, EQUIPMENT_SLOT_LABELS[s]] as const),
            ] as ReadonlyArray<readonly [BagFilter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setBagFilter(id);
                if (id === 'consumable') setBagClassFilter('all');
              }}
              className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                bagFilter === id
                  ? 'border-[#D4A853] bg-[#D4A853]/18 text-[#FDE68A]'
                  : 'border-white/[0.08] bg-[#0B0B0E]/50 text-[#9A968E] hover:text-[#F5F3EE]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Class Filter Strip */}
        {bagFilter !== 'consumable' &&
          inventory.some((i) => i.item_kind === 'equipment' && i.template) && (
            <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-white/[0.05]">
              <span className="text-[10px] text-[#7E7B74] mr-1">Классы:</span>
              <button
                type="button"
                onClick={() => setBagClassFilter('all')}
                className={`px-2 py-0.5 rounded-md border text-[10px] font-medium transition-colors cursor-pointer ${
                  bagClassFilter === 'all'
                    ? 'border-[#D4A853]/70 bg-[#D4A853]/16 text-[#FDE68A]'
                    : 'border-transparent text-[#8E8A82] hover:bg-white/[0.04] hover:text-[#E5E2DC]'
                }`}
              >
                Все классы
              </button>
              {INVENTORY_CLASS_ORDER.map((classId) => {
                const count = bagClassCounts[classId] ?? 0;
                if (count === 0 && bagClassFilter !== classId) return null;
                const def = RPG_CLASS_REGISTRY[classId];
                const active = bagClassFilter === classId;
                return (
                  <button
                    key={classId}
                    type="button"
                    onClick={() => setBagClassFilter(classId)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-white/[0.08]'
                        : 'border-transparent text-[#9A968E] hover:bg-white/[0.04] hover:text-[#E5E2DC]'
                    }`}
                    style={
                      active
                        ? { borderColor: `${def.accentHex}88`, color: def.accentHex }
                        : undefined
                    }
                  >
                    <ClassIcon classId={classId} className="w-3 h-3" color={def.accentHex} />
                    <span>{def.name}</span>
                    <span className="font-mono text-[9px] opacity-75">{count}</span>
                  </button>
                );
              })}
              {((bagClassCounts.universal ?? 0) > 0 || bagClassFilter === 'universal') && (
                <button
                  type="button"
                  onClick={() => setBagClassFilter('universal')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-medium transition-colors cursor-pointer ${
                    bagClassFilter === 'universal'
                      ? 'border-[#94A3B8]/60 bg-white/[0.08] text-[#E2E8F0]'
                      : 'border-transparent text-[#9A968E] hover:bg-white/[0.04] hover:text-[#E5E2DC]'
                  }`}
                >
                  <span>Универсальные</span>
                  <span className="font-mono text-[9px] opacity-75">
                    {bagClassCounts.universal ?? 0}
                  </span>
                </button>
              )}
            </div>
          )}

        {/* Full-Width Bag Items Grouped by Class (scrolls with the entire inner page) */}
        {filteredBagItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#0B0B0E]/45 py-6 px-4 text-center text-xs text-[#8E8A82]">
            {inventory.length === 0
              ? 'Рюкзак пуст. Трофеи падают в бою, а снаряжение и припасы можно купить у торговцев.'
              : 'В выбранной категории предметов нет.'}
          </div>
        ) : (
          <div className="space-y-4">
            {(() => {
              const renderBagCard = (item: RpgInventoryItemDTO) => {
                const rarity = item.template?.rarity ?? item.consumable?.rarity ?? 'common';
                const meta = RPG_RARITY_META[rarity];
                const isWornByHero = Boolean(item.equipped_slot && !item.companion_npc_id);
                const isWornByCompanionId = item.companion_npc_id;
                const isWornByThisTarget =
                  target.kind === 'hero'
                    ? isWornByHero
                    : isWornByCompanionId === target.companion.npc_id;
                const isEquippedAnywhere = Boolean(item.equipped_slot);
                const equippedForTarget = item.template
                  ? target.kind === 'hero'
                    ? heroEquippedBySlot[item.template.slot]?.template ?? null
                    : target.companion.equipped[item.template.slot]?.template ?? null
                  : null;
                const levelReq = item.template?.levelReq ?? item.consumable?.levelReq ?? 1;
                const levelOk = hero.level >= levelReq;
                const equipDisabled = actionsBlockedByFatigue;

                return (
                  <div
                    key={item.instance_id}
                    className={`relative rounded-xl border p-2.5 flex flex-col justify-between gap-2 bg-[#0F1016]/90 ${meta.borderClass}`}
                  >
                    {item.template && (
                      <EquipmentClassCornerBadges template={item.template} size="sm" />
                    )}
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-start gap-2">
                        {item.template && (
                          <div className="w-8 h-8 rounded-lg bg-[#0B0B0E]/50 border border-white/[0.08] flex items-center justify-center shrink-0">
                            <PixelEquipIcon iconKey={item.template.iconKey} className="w-6 h-6" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-1.5">
                            <div className={`text-xs font-semibold leading-snug truncate ${meta.textClass}`}>
                              {item.template?.name ?? item.consumable?.name}
                            </div>
                            {isWornByHero ? (
                              <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#D4A853]/20 text-[#FDE68A] text-[9px] font-semibold">
                                На герое
                              </span>
                            ) : isWornByCompanionId ? (
                              <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#38BDF8]/18 text-[#7DD3FC] text-[9px] font-semibold max-w-[92px] truncate">
                                {companionNameMap[isWornByCompanionId] ?? 'Спутник'}
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[10px] text-[#8E8A82]">
                            {item.template
                              ? `${EQUIPMENT_SLOT_LABELS[item.template.slot]} · Ур. ${item.template.levelReq}+`
                              : `Припас · Ур. ${item.consumable?.levelReq ?? 1}+`}
                          </div>
                        </div>
                      </div>

                      {item.template ? (
                        <>
                          {isWornByThisTarget ? (
                            <div className="text-[10px] font-mono tabular-nums text-[#C7C2B8] leading-snug">
                              {formatStatBadges(item.template.stats).join(' · ') || item.template.description}
                            </div>
                          ) : (
                            <EquipmentStatComparison
                              itemStats={item.template.stats}
                              equippedItem={equippedForTarget}
                              className="text-[10px]"
                              emptyFallback={item.template.description}
                            />
                          )}
                          {(() => {
                            const grantedSkills = getSkirmishSkillsGrantedByItem(item.template.id);
                            if (grantedSkills.length === 0) return null;
                            const firstSkill = grantedSkills[0];
                            return (
                              <div className="text-[10px] text-[#F5C563] leading-snug">
                                {firstSkill.category === 'attack' ? 'Атака в стычке' : 'Защита в стычке'}: «{firstSkill.name}»
                              </div>
                            );
                          })()}
                        </>
                      ) : item.consumable ? (
                        <div className="text-[10px] font-mono tabular-nums text-[#7DD3FC] leading-snug">
                          {item.consumable.restoreFatigue > 0
                            ? `−${item.consumable.restoreFatigue} уст.`
                            : ''}
                          {item.consumable.restoreHp
                            ? `${item.consumable.restoreFatigue > 0 ? ' · ' : ''}+${item.consumable.restoreHp} HP`
                            : ''}
                          {item.consumable.buffName ? ` · ${item.consumable.buffName}` : ''}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-white/[0.06]">
                      {item.template ? (
                        isWornByThisTarget ? (
                          <button
                            type="button"
                            disabled={isBusy || equipDisabled}
                            onClick={() =>
                              target.kind === 'hero'
                                ? onUnequipHero(item.template!.slot)
                                : onUnequipCompanion(target.companion.npc_id, item.template!.slot)
                            }
                            className="flex-1 px-2 py-1 rounded-md border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-[10px] font-medium text-[#E5E2DC] cursor-pointer disabled:opacity-45"
                          >
                            Снять
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy || !levelOk || equipDisabled}
                            onClick={() =>
                              target.kind === 'hero'
                                ? onEquipHero(item.instance_id)
                                : onEquipCompanion(target.companion.npc_id, item.instance_id)
                            }
                            className="flex-1 px-2 py-1 rounded-md bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 text-[#0B0B0E] text-[10px] font-semibold cursor-pointer"
                          >
                            {levelOk ? 'Надеть' : `Нужен ур. ${levelReq}`}
                          </button>
                        )
                      ) : item.consumable ? (
                        <button
                          type="button"
                          disabled={isBusy || !levelOk || hero.is_sleeping}
                          onClick={() =>
                            onUseConsumable(
                              item.instance_id,
                              target.kind === 'companion' ? target.companion.npc_id : null
                            )
                          }
                          className="flex-1 px-2 py-1 rounded-md bg-[#38BDF8] hover:bg-[#7DD3FC] disabled:opacity-45 text-[#08121E] text-[10px] font-semibold cursor-pointer"
                        >
                          {target.kind === 'companion' && item.consumable.restoreHp
                            ? 'Вылечить спутника'
                            : 'Использовать'}
                        </button>
                      ) : null}

                      {!isEquippedAnywhere && (
                        <button
                          type="button"
                          disabled={isBusy || actionsBlockedByFatigue}
                          onClick={() => onSellItem(item.instance_id)}
                          title="Продать за золото"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-white/10 bg-[#0B0B0E]/50 hover:border-[#FBBF24]/50 text-[10px] font-mono text-[#FBBF24] cursor-pointer disabled:opacity-45"
                        >
                          <Coins className="w-3 h-3" />
                          <span>+{item.template?.sellGold ?? item.consumable?.sellGold ?? 0}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              };

              return (
                <>
                  {groupedBag.equipmentGroups.map((group) => (
                    <div key={group.key} className="space-y-2">
                      <div className="flex items-center gap-2 pb-1 border-b border-white/[0.06]">
                        {group.classDef ? (
                          <span
                            className="w-4.5 h-4.5 rounded flex items-center justify-center bg-[#0B0C12]/90 border"
                            style={{ borderColor: `${group.accentHex}70` }}
                          >
                            <ClassIcon
                              classId={group.classDef.id}
                              className="w-2.5 h-2.5"
                              color={group.accentHex}
                            />
                          </span>
                        ) : (
                          <span className="w-4.5 h-4.5 rounded flex items-center justify-center bg-[#0B0C12]/90 border border-white/15">
                            <Shield className="w-2.5 h-2.5 text-[#94A3B8]" />
                          </span>
                        )}
                        <h4
                          className="text-[11px] font-semibold tracking-wide"
                          style={{ color: group.accentHex }}
                        >
                          {group.label}
                        </h4>
                        <span className="font-mono text-[10px] tabular-nums text-[#7E7B74]">
                          {group.items.length}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 pt-0.5">
                        {group.items.map(renderBagCard)}
                      </div>
                    </div>
                  ))}

                  {groupedBag.consumables.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 pb-1 border-b border-white/[0.06]">
                        <span className="w-4.5 h-4.5 rounded flex items-center justify-center bg-[#0B0C12]/90 border border-[#38BDF8]/40">
                          <Package className="w-2.5 h-2.5 text-[#38BDF8]" />
                        </span>
                        <h4 className="text-[11px] font-semibold tracking-wide text-[#7DD3FC]">
                          Припасы и расходники
                        </h4>
                        <span className="font-mono text-[10px] tabular-nums text-[#7E7B74]">
                          {groupedBag.consumables.length}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 pt-0.5">
                        {groupedBag.consumables.map(renderBagCard)}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Users className="w-4 h-4 text-[#D4A853] shrink-0" />
          <h3 className="font-display text-base sm:text-lg font-semibold text-[#F5F3EE] truncate">
            Герой и спутники
          </h3>
          <span className="px-2 py-0.5 rounded-md bg-[#D4A853]/15 border border-[#D4A853]/35 text-[11px] font-mono tabular-nums text-[#FDE68A]">
            Отряд {1 + companions.length}/{1 + maxCompanions}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedTab(effectiveTab === 'recruit' ? 'hero' : 'recruit')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
              effectiveTab === 'recruit'
                ? 'border-[#D4A853] bg-[#D4A853] text-[#0B0B0E] font-semibold'
                : 'border-[#D4A853]/40 bg-[#D4A853]/12 text-[#F5E0A8] hover:bg-[#D4A853]/22'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Набор спутников</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно Герой и спутники"
            className="p-1.5 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.1] text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Party Member Selector Strip (Hero + Up to 3 Companions) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 py-2.5 border-b border-white/[0.07] shrink-0">
        {/* Hero Card */}
        <button
          type="button"
          onClick={() => setSelectedTab('hero')}
          className={`flex items-center gap-2.5 p-2 rounded-xl border text-left transition-colors cursor-pointer ${
            effectiveTab === 'hero'
              ? 'border-[#D4A853] bg-[#D4A853]/14 shadow-[0_0_16px_rgba(212,168,83,0.16)]'
              : 'border-white/[0.08] bg-[#141419]/45 hover:border-white/20'
          }`}
        >
          <div className="w-10 h-10 rounded-lg bg-[#0B0B0E]/50 border border-white/[0.1] flex items-center justify-center shrink-0 overflow-hidden">
            <PixelHeroSprite classId={hero.class_id} gender={hero.gender} className="w-9 h-9" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[#F5F3EE] truncate">{heroDisplayName}</div>
            <div className="text-[10px] truncate" style={{ color: hero.class_info.accentHex }}>
              {hero.class_info.name} · Ур. {hero.level}
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full bg-[#EF4444]" style={{ width: `${hpPct}%` }} />
            </div>
          </div>
        </button>

        {/* Active Companion Cards */}
        {companions.map((comp) => {
          const compHpPct = Math.max(
            0,
            Math.min(100, Math.round((comp.hp / Math.max(1, comp.max_hp)) * 100))
          );
          const selected = effectiveTab === `companion:${comp.npc_id}`;
          return (
            <button
              key={comp.npc_id}
              type="button"
              onClick={() => setSelectedTab(`companion:${comp.npc_id}`)}
              className={`flex items-center gap-2.5 p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                selected
                  ? 'border-[#38BDF8] bg-[#38BDF8]/14 shadow-[0_0_16px_rgba(56,189,248,0.16)]'
                  : 'border-white/[0.08] bg-[#141419]/45 hover:border-white/20'
              }`}
            >
              <div className="w-10 h-10 rounded-lg bg-[#0B0B0E]/50 border border-white/[0.1] flex items-center justify-center shrink-0 overflow-hidden">
                <PixelNpcSprite
                  spriteKey={comp.sprite_key}
                  name={comp.name}
                  fallbackClassId={comp.class_id}
                  fallbackGender={comp.gender}
                  className={`w-9 h-9 ${comp.is_knocked_out ? 'opacity-45 grayscale' : ''}`}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-[#F5F3EE] truncate">{comp.name}</span>
                  {comp.is_knocked_out && (
                    <span className="text-[9px] text-[#FCA5A5] shrink-0">КО</span>
                  )}
                </div>
                <div className="text-[10px] truncate" style={{ color: comp.class_info.accentHex }}>
                  {comp.class_info.name} · Ур. {comp.level}
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={comp.is_knocked_out ? 'h-full bg-[#64748B]' : 'h-full bg-[#22C55E]'}
                    style={{ width: `${compHpPct}%` }}
                  />
                </div>
              </div>
            </button>
          );
        })}

        {/* Empty Party Slot Buttons */}
        {Array.from({ length: emptySlotsCount }).map((_, idx) => (
          <button
            key={`empty-slot-${idx}`}
            type="button"
            onClick={() => setSelectedTab('recruit')}
            className={`flex items-center justify-center gap-1.5 p-2 rounded-xl border border-dashed text-xs transition-colors cursor-pointer ${
              effectiveTab === 'recruit'
                ? 'border-[#D4A853]/70 bg-[#D4A853]/10 text-[#FDE68A]'
                : 'border-white/[0.14] bg-[#0D0E14]/60 text-[#8E8A82] hover:border-[#D4A853]/50 hover:text-[#E5BC6B]'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Взять спутника</span>
          </button>
        ))}
      </div>

      {/* Unified Scrollable Inner Page */}
      <div className="flex-1 min-h-0 overflow-y-auto pt-3 pr-1 pb-2 space-y-4">
        {effectiveTab === 'recruit' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[#9A968E]">
                Спутники путешествуют вместе с героем по всем локациям и сражаются плечом к плечу в
                каждом бою. Занято мест в отряде:{' '}
                <strong className="text-[#F5F3EE] font-mono">
                  {companions.length}/{maxCompanions}
                </strong>
                .
              </p>
              {allRecruitableNpcs.length > 0 && (
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-[#7A766E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={recruitSearch}
                    onChange={(e) => setRecruitSearch(e.target.value)}
                    placeholder="Поиск спутника..."
                    className="w-full rounded-lg bg-[#0B0B0E]/50 border border-white/[0.1] pl-8 pr-3 py-1.5 text-xs text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]"
                  />
                </div>
              )}
            </div>

            {recruitableNpcs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.12] bg-[#121218] py-10 px-6 text-center space-y-1.5">
                <Users className="w-7 h-7 text-[#8E8A82] mx-auto opacity-70" />
                <p className="text-sm font-medium text-[#E5E2DC]">
                  {allRecruitableNpcs.length === 0
                    ? 'Сейчас нет NPC, доступных для набора в отряд'
                    : 'По вашему запросу спутники не найдены'}
                </p>
                <p className="text-xs text-[#8E8A82] max-w-md mx-auto">
                  {allRecruitableNpcs.length === 0
                    ? 'В каталоге NPC Элдории администратор может включить возможность брать отдельных персонажей в отряд.'
                    : 'Попробуйте изменить поисковый запрос.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {recruitableNpcs.map((npc) => {
                  const inParty = companionIdSet.has(npc.id);
                  const npcClass = resolveCharacterClass(world.getEquipmentByIds(npc.equippedIds));
                  const locName = world.locationMap[npc.locationId]?.name ?? npc.locationId;
                  const isHere = npc.locationId === currentLocationId;
                  const partyFull = companions.length >= maxCompanions;

                  return (
                    <div
                      key={npc.id}
                      className={`rounded-xl border p-3 flex items-center gap-3 ${
                        inParty
                          ? 'border-[#38BDF8]/45 bg-[#101C28]/70'
                          : 'border-white/[0.08] bg-[#141419]/45'
                      }`}
                    >
                      <div className="w-14 h-14 rounded-xl bg-[#0B0B0E]/50 border border-white/[0.1] flex items-center justify-center shrink-0 overflow-hidden">
                        <PixelNpcSprite
                          spriteKey={npc.spriteKey}
                          name={npc.name}
                          fallbackClassId={npcClass.id}
                          fallbackGender={npc.gender}
                          className="w-13 h-13"
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs sm:text-sm font-semibold text-[#F5F3EE] truncate">
                            {npc.name}
                          </span>
                          <span
                            className="text-[10px] font-medium shrink-0"
                            style={{ color: npcClass.accentHex }}
                          >
                            {npcClass.name}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#9A968E] truncate">{npc.roleTitle}</p>
                        <p className="text-[10px] text-[#7E7B74]">
                          {isHere ? (
                            <span className="text-[#4ADE80]">Рядом в «{locName}»</span>
                          ) : (
                            <span>Обычно в «{locName}»</span>
                          )}
                        </p>
                      </div>
                      <div className="shrink-0 flex flex-col gap-1">
                        {inParty ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setSelectedTab(`companion:${npc.id}`)}
                              className="px-2.5 py-1 rounded-lg border border-[#38BDF8]/45 bg-[#38BDF8]/15 text-[#7DD3FC] text-[11px] font-medium cursor-pointer"
                            >
                              Открыть
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onDismissCompanion(npc.id)}
                              className="px-2.5 py-1 rounded-lg border border-red-400/30 text-red-300 hover:bg-red-500/12 text-[10px] cursor-pointer disabled:opacity-50"
                            >
                              Отпустить
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy || partyFull}
                            onClick={() => onRecruitCompanion(npc.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-45 text-[#0B0B0E] text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>{partyFull ? 'Отряд полон' : 'В отряд'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : effectiveTab === 'hero' ? (
          /* HERO FULL-WIDTH HORIZONTAL INFO -> EQUIPMENT -> FULL-WIDTH INVENTORY */
          <div className="space-y-4">
            {/* 1. Horizontal Hero Info Strip (sequential side-by-side blocks) */}
            <section className="rounded-xl border border-white/[0.08] bg-[#141419]/45 p-4 space-y-3">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                {/* Block 1: Portrait, Class, Backstory & Quick Meta */}
                <div className="lg:col-span-4 flex flex-col justify-between gap-2.5 lg:pr-4 lg:border-r lg:border-white/[0.07]">
                  <div className="flex items-start gap-3">
                    <div className="w-16 h-16 rounded-xl bg-[#0B0B0E]/50 border border-[#D4A853]/35 flex items-center justify-center shrink-0">
                      <PixelHeroSprite
                        classId={hero.class_id}
                        gender={hero.gender}
                        className="w-14 h-14"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-display text-lg font-semibold text-[#F5F3EE] truncate">
                          {heroDisplayName}
                        </h4>
                        <span className="font-mono text-xs text-[#E5BC6B] shrink-0">
                          Ур. {hero.level}
                        </span>
                      </div>
                      <div
                        className="text-xs font-semibold"
                        style={{ color: hero.class_info.accentHex }}
                      >
                        {hero.class_info.name} · {RPG_GENDER_LABELS[hero.gender]}
                      </div>
                      <p className="text-[11px] text-[#9A968E] mt-0.5 leading-snug">
                        {hero.class_info.bonusSummary}
                      </p>
                      <p className="text-[10px] text-[#7E7B74] mt-0.5 leading-snug">
                        Предыстория:{' '}
                        <span className="text-[#D8D3C8]">{hero.backstory_info.name}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-[11px] text-[#9A968E]">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1 font-mono text-[#FBBF24]">
                        <Coins className="w-3.5 h-3.5" /> {hero.gold} з.
                      </span>
                      {heldTalismans.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setHeroGearSubTab('seals')}
                          className="inline-flex items-center gap-1 text-[#FDE68A] hover:underline cursor-pointer"
                        >
                          <Flame className="w-3.5 h-3.5 text-[#FBBF24]" />
                          Печатей: {heldTalismans.length}
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowClassGuide((v) => !v)}
                      className="text-[#D4A853] hover:underline cursor-pointer"
                    >
                      {showClassGuide ? 'Скрыть классы' : 'Все классы'}
                    </button>
                  </div>
                </div>

                {/* Block 2: Hero Vitals (HP, Accumulated Fatigue, XP) */}
                <div className="lg:col-span-4 flex flex-col justify-center gap-2.5 lg:pr-4 lg:border-r lg:border-white/[0.07] text-[11px]">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="inline-flex items-center gap-1 text-[#9A968E]">
                        <Heart className="w-3.5 h-3.5 text-[#EF4444]" /> Здоровье
                      </span>
                      <span className="font-mono text-[#F5F3EE] tabular-nums">
                        {hero.hp} / {hero.max_hp}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full bg-[#EF4444] transition-all" style={{ width: `${hpPct}%` }} />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between gap-2 mb-1">
                      <span className="inline-flex items-center gap-1 text-[#9A968E]">
                        <Zap className="w-3.5 h-3.5 text-[#38BDF8]" /> Усталость
                        <span className="text-[10px] text-[#7E7B74]">· {fatigueStatusText}</span>
                      </span>
                      <span
                        className={`font-mono tabular-nums ${
                          hero.is_exhausted ? 'text-[#FCA5A5] font-semibold' : 'text-[#F5F3EE]'
                        }`}
                      >
                        {hero.fatigue} / {hero.max_fatigue}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className={`h-full transition-all ${fatigueBarColor}`}
                        style={{ width: `${fatiguePct}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="inline-flex items-center gap-1 text-[#9A968E]">
                        <Sparkles className="w-3.5 h-3.5 text-[#D4A853]" /> Опыт до ур.{' '}
                        {hero.level + 1}
                      </span>
                      <span className="font-mono text-[#F5F3EE] tabular-nums">
                        {hero.xp} / {hero.xp_to_next}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full bg-[#D4A853] transition-all" style={{ width: `${xpPct}%` }} />
                    </div>
                  </div>
                </div>

                {/* Block 3: 9 Attributes Grid */}
                <div className="lg:col-span-4 grid grid-cols-3 gap-1.5 content-center">
                  {(
                    [
                      ['damage', hero.stats.damage, 'text-[#FB923C]'],
                      ['defense', hero.stats.defense, 'text-[#60A5FA]'],
                      ['critChance', `${hero.stats.critChance}%`, 'text-[#FBBF24]'],
                      ['maxHp', hero.stats.maxHp, 'text-[#F87171]'],
                      ['maxFatigue', hero.max_fatigue, 'text-[#38BDF8]'],
                      ['strength', hero.stats.strength, 'text-[#F5F3EE]'],
                      ['agility', hero.stats.agility, 'text-[#4ADE80]'],
                      ['intellect', hero.stats.intellect, 'text-[#C084FC]'],
                      ['charisma', hero.stats.charisma, 'text-[#E5BC6B]'],
                    ] as const
                  ).map(([key, val, cls]) => (
                    <div
                      key={key}
                      className="rounded-lg border border-white/[0.07] bg-[#0B0B0E]/50 px-2 py-1.5"
                    >
                      <div className="text-[10px] text-[#8E8A82] truncate">
                        {RPG_STAT_LABELS[key]}
                      </div>
                      <div className={`font-mono text-xs font-semibold tabular-nums ${cls}`}>
                        {val}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {showClassGuide && (
                <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0E]/50 p-3 grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                  {RPG_CLASS_LIST.map((cls) => (
                    <div
                      key={cls.id}
                      className="flex flex-col gap-0.5 rounded-md border border-white/[0.05] bg-[#121218] px-2.5 py-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold" style={{ color: cls.accentHex }}>
                          {cls.name} {cls.id === hero.class_id ? '(активен)' : ''}
                        </span>
                        <span className="text-[10px] text-[#B8B4AA] truncate">
                          {cls.requirementHint}
                        </span>
                      </div>
                      <span className="text-[10px] text-[#8E8A82]">{cls.bonusSummary}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 1b. Active Buffs Strip (Timed Fatigue Buffs & Active Zodiac Seal Buffs) */}
            {(hero.active_fatigue_buffs.length > 0 || heldTalismans.length > 0) && (
              <section
                aria-label="Активные баффы героя"
                className="rounded-xl border border-white/[0.08] bg-[#141419]/45 overflow-hidden"
              >
                {hero.active_fatigue_buffs.length > 0 && (
                  <div className="px-4 py-2.5 bg-[#0F1722] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#7DD3FC]">
                      <Zap className="w-3.5 h-3.5 text-[#38BDF8]" />
                      <span>Активные баффы усталости:</span>
                    </span>
                    {hero.active_fatigue_buffs.map((buff) => {
                      const remMs = Math.max(0, buff.expires_at_ms - currentMs);
                      return (
                        <span
                          key={buff.id}
                          className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[#E0F2FE]"
                        >
                          <span>{buff.name}</span>
                          <span className="text-[#38BDF8]">
                            +{buff.max_fatigue_bonus} макс. уст.
                          </span>
                          <span className="text-[#94A3B8]">
                            ({formatDurationMinutesShort(Math.ceil(remMs / 60_000))})
                          </span>
                        </span>
                      );
                    })}
                  </div>
                )}

                {heldTalismans.length > 0 && (
                  <div
                    className={`px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                      hero.active_fatigue_buffs.length > 0 ? 'border-t border-white/[0.08]' : ''
                    } ${
                      allTwelveTalismansHeld
                        ? 'bg-gradient-to-r from-[#2A180D] via-[#261E0E] to-[#2A1214]'
                        : 'bg-[#191610]'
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
                            <Flame
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: tal.accentHex }}
                            />
                            <span className="font-semibold" style={{ color: tal.accentHex }}>
                              {tal.name}
                            </span>
                            <span className="text-[#9A968E]">({tal.powerName})</span>
                            <span className="font-mono text-[#F5E0A8]">{tal.buffSummary}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {onOpenChronicle ? (
                      <button
                        type="button"
                        onClick={onOpenChronicle}
                        className="text-[11px] text-[#E5BC6B] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {allTwelveTalismansHeld
                          ? 'Финальная битва с Шэнем →'
                          : 'Бафф активен до сдачи в Хранилище'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setHeroGearSubTab('seals')}
                        className="text-[11px] text-[#E5BC6B] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Бафф активен до сдачи в Хранилище
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* 2. Full-Width Hero Equipment (5 slots horizontally) & Zodiac Seals Tab */}
            <section className="rounded-xl border border-white/[0.08] bg-[#141419]/45 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#F5F3EE]">
                  {heroGearSubTab === 'seals' ? (
                    <Flame className="w-4 h-4 text-[#D4A853]" />
                  ) : (
                    <Shield className="w-4 h-4 text-[#D4A853]" />
                  )}
                  <span>
                    {heroGearSubTab === 'seals'
                      ? 'Печати Зверей'
                      : 'Экипировка героя (5 слотов)'}
                  </span>
                </div>

                <div
                  role="tablist"
                  aria-label="Экипировка или Печати"
                  className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-white/[0.1] bg-[#0B0B0E]/50"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={heroGearSubTab === 'equipment'}
                    onClick={() => setHeroGearSubTab('equipment')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      heroGearSubTab === 'equipment'
                        ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                        : 'text-[#B5B0A6] hover:text-[#F5F3EE]'
                    }`}
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>Экипировка</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={heroGearSubTab === 'seals'}
                    onClick={() => setHeroGearSubTab('seals')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      heroGearSubTab === 'seals'
                        ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                        : heldTalismans.length > 0
                          ? 'text-[#FDE68A] hover:text-[#F5F3EE]'
                          : 'text-[#B5B0A6] hover:text-[#F5F3EE]'
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5" />
                    <span>Печати ({heldTalismans.length})</span>
                  </button>
                </div>
              </div>

              {heroGearSubTab === 'seals' ? (
                heldTalismans.length === 0 ? (
                  <div className="py-5 px-4 text-center border border-dashed border-white/10 rounded-xl space-y-2">
                    <p className="text-xs text-[#9A968E] leading-relaxed">
                      Сейчас на герое нет надетых Печатей Зверей. Проходите главы «Хроники
                      Двенадцати Печатей», чтобы находить печати и получать мощные усиления.
                    </p>
                    {hero.vaulted_talisman_ids.length > 0 && (
                      <p className="text-[11px] font-mono text-[#86EFAC]">
                        Сдано в Хранилище: {hero.vaulted_talisman_ids.length} /{' '}
                        {RPG_TALISMAN_LIST.length}
                      </p>
                    )}
                    {onOpenChronicle && (
                      <button
                        type="button"
                        onClick={onOpenChronicle}
                        className="px-3 py-1.5 rounded-lg border border-[#D4A853]/45 bg-[#1B1810] hover:bg-[#262115] text-xs font-medium text-[#E5BC6B] cursor-pointer"
                      >
                        Открыть Хронику Печатей
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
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
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {heldTalismans.map((tal) => (
                        <div
                          key={tal.id}
                          className="rounded-xl border border-[#D4A853]/40 bg-[#191610] p-3 space-y-1.5"
                        >
                          <div className="flex items-center gap-2">
                            <Flame className="w-4 h-4 shrink-0" style={{ color: tal.accentHex }} />
                            <span
                              className="text-xs font-semibold truncate"
                              style={{ color: tal.accentHex }}
                            >
                              {tal.name}
                            </span>
                            <span className="ml-auto text-[10px] font-mono text-[#8E8A82]">
                              #{tal.order}/12
                            </span>
                          </div>
                          <div className="text-[10px] text-[#B8B4AA]">{tal.powerName}</div>
                          <div className="text-[10px] font-mono text-[#4ADE80]">
                            {formatStatBadges(tal.stats).join(' · ')}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
                  {EQUIPMENT_SLOT_ORDER.map((slot) => {
                    const eq = heroEquippedBySlot[slot];
                    const tpl = eq?.template ?? null;
                    const meta = tpl ? RPG_RARITY_META[tpl.rarity] : null;
                    return (
                      <div
                        key={slot}
                        className={`relative rounded-xl border p-2.5 flex flex-col justify-between gap-2 ${
                          meta
                            ? `${meta.borderClass} bg-[#0F1016]`
                            : 'border-dashed border-white/[0.1] bg-[#0B0B0E]/45'
                        }`}
                      >
                        {tpl && <EquipmentClassCornerBadges template={tpl} size="sm" />}
                        <div className="flex items-start gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-[#0B0B0E]/50 border border-white/[0.08] flex items-center justify-center shrink-0">
                            {tpl ? (
                              <PixelEquipIcon iconKey={tpl.iconKey} className="w-6 h-6" />
                            ) : (
                              <Shield className="w-3.5 h-3.5 text-white/25" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] text-[#8E8A82]">
                              {EQUIPMENT_SLOT_LABELS[slot]}
                            </div>
                            {tpl ? (
                              <div className={`text-xs font-semibold truncate ${meta?.textClass}`}>
                                {tpl.name}
                              </div>
                            ) : (
                              <div className="text-[11px] text-[#6B6861]">Пустой слот</div>
                            )}
                          </div>
                        </div>

                        {tpl && (
                          <div className="text-[10px] font-mono text-[#B8B4AA] leading-snug line-clamp-2">
                            {formatStatBadges(tpl.stats).join(' · ')}
                          </div>
                        )}

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSelectSlotFromInventory(slot)}
                            className={`flex-1 px-2 py-1 rounded-md border text-[10px] transition-colors cursor-pointer ${
                              bagFilter === slot
                                ? 'border-[#D4A853] bg-[#D4A853]/20 text-[#FDE68A] font-semibold'
                                : 'border-[#D4A853]/35 text-[#E5BC6B] hover:bg-[#D4A853]/12'
                            }`}
                          >
                            Выбрать из инвентаря
                          </button>
                          {tpl && (
                            <button
                              type="button"
                              disabled={isBusy || actionsBlockedByFatigue}
                              onClick={() => onUnequipHero(slot)}
                              className="px-2 py-1 rounded-md border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] text-[10px] text-[#D8D3C8] cursor-pointer disabled:opacity-45 shrink-0"
                            >
                              Снять
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 3. Full-Width Shared Party Inventory Directly Below Equipment */}
            {renderBagSection({ kind: 'hero' })}
          </div>
        ) : activeCompanion ? (
          /* COMPANION FULL-WIDTH HORIZONTAL INFO -> EQUIPMENT -> FULL-WIDTH INVENTORY */
          <div className="space-y-4">
            {/* 1. Horizontal Companion Info Strip */}
            <section className="rounded-xl border border-[#38BDF8]/25 bg-[#121218] p-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                {/* Block 1: Companion Portrait & Identity */}
                <div className="lg:col-span-4 flex flex-col justify-between gap-2.5 lg:pr-4 lg:border-r lg:border-white/[0.07]">
                  <div className="flex items-start gap-3">
                    <div className="w-16 h-16 rounded-xl bg-[#0B0B0E]/50 border border-[#38BDF8]/40 flex items-center justify-center shrink-0 overflow-hidden">
                      <PixelNpcSprite
                        spriteKey={activeCompanion.sprite_key}
                        name={activeCompanion.name}
                        fallbackClassId={activeCompanion.class_id}
                        fallbackGender={activeCompanion.gender}
                        className={`w-14 h-14 ${activeCompanion.is_knocked_out ? 'opacity-50 grayscale' : ''}`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-display text-lg font-semibold text-[#F5F3EE] truncate">
                          {activeCompanion.name}
                        </h4>
                        <span className="font-mono text-xs text-[#7DD3FC] shrink-0">
                          Ур. {activeCompanion.level}
                        </span>
                      </div>
                      <div
                        className="text-xs font-semibold"
                        style={{ color: activeCompanion.class_info.accentHex }}
                      >
                        {activeCompanion.class_info.name} · Спутник #
                        {activeCompanion.slot_index + 1}
                      </div>
                      <p className="text-[11px] text-[#9A968E] mt-0.5">
                        {activeCompanion.role_title}
                      </p>
                      <p className="text-[10px] text-[#7E7B74] mt-0.5">
                        {activeCompanion.class_info.bonusSummary}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#7DD3FC]">
                      <Swords className="w-3.5 h-3.5" /> В боевом строю
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onDismissCompanion(activeCompanion.npc_id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-400/35 bg-red-500/10 hover:bg-red-500/20 text-[11px] text-red-300 cursor-pointer disabled:opacity-50"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                      <span>Отпустить</span>
                    </button>
                  </div>
                </div>

                {/* Block 2: Companion HP & Combat Role */}
                <div className="lg:col-span-4 flex flex-col justify-center gap-2 lg:pr-4 lg:border-r lg:border-white/[0.07] text-[11px]">
                  <div className="flex justify-between">
                    <span className="inline-flex items-center gap-1 text-[#9A968E]">
                      <Heart className="w-3.5 h-3.5 text-[#22C55E]" /> Здоровье спутника
                    </span>
                    <span className="font-mono text-[#F5F3EE] tabular-nums">
                      {activeCompanion.hp} / {activeCompanion.max_hp}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={
                        activeCompanion.is_knocked_out ? 'h-full bg-[#64748B]' : 'h-full bg-[#22C55E]'
                      }
                      style={{
                        width: `${Math.max(
                          0,
                          Math.min(
                            100,
                            Math.round(
                              (activeCompanion.hp / Math.max(1, activeCompanion.max_hp)) * 100
                            )
                          )
                        )}%`,
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-[#8E8A82] leading-relaxed">
                    {activeCompanion.is_knocked_out
                      ? 'Выбит из строя — восстановится после боя, отдыха в городе или припасом.'
                      : activeCompanion.class_id === 'paladin' ||
                          activeCompanion.class_id === 'mage'
                        ? 'Сражается в отряде и может исцелять героя в бою.'
                        : 'Путешествует рядом с героем, наносит удары в бою и прикрывает от атак.'}
                  </p>
                </div>

                {/* Block 3: Companion 8 Stats */}
                <div className="lg:col-span-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 gap-1.5 content-center">
                  {(
                    [
                      ['damage', activeCompanion.stats.damage, 'text-[#FB923C]'],
                      ['defense', activeCompanion.stats.defense, 'text-[#60A5FA]'],
                      ['critChance', `${activeCompanion.stats.critChance}%`, 'text-[#FBBF24]'],
                      ['maxHp', activeCompanion.max_hp, 'text-[#4ADE80]'],
                      ['strength', activeCompanion.stats.strength, 'text-[#F5F3EE]'],
                      ['agility', activeCompanion.stats.agility, 'text-[#4ADE80]'],
                      ['intellect', activeCompanion.stats.intellect, 'text-[#C084FC]'],
                      ['charisma', activeCompanion.stats.charisma, 'text-[#E5BC6B]'],
                    ] as const
                  ).map(([key, val, cls]) => (
                    <div
                      key={key}
                      className="rounded-lg border border-white/[0.07] bg-[#0B0B0E]/50 px-2 py-1.5"
                    >
                      <div className="text-[10px] text-[#8E8A82] truncate">
                        {RPG_STAT_LABELS[key]}
                      </div>
                      <div className={`font-mono text-xs font-semibold tabular-nums ${cls}`}>
                        {val}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* 2. Full-Width Companion Equipment (5 slots horizontally) */}
            <section className="rounded-xl border border-white/[0.08] bg-[#141419]/45 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#F5F3EE]">
                  <Package className="w-4 h-4 text-[#38BDF8]" />
                  <span>Экипировка спутника (5 слотов)</span>
                </div>
                <span className="text-[11px] text-[#8E8A82]">
                  Выданная вещь заменяет базовую экипировку NPC и меняет его класс
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {EQUIPMENT_SLOT_ORDER.map((slot) => {
                  const slotInfo = activeCompanion.equipped[slot];
                  const tpl = slotInfo?.template ?? null;
                  const meta = tpl ? RPG_RARITY_META[tpl.rarity] : null;
                  return (
                    <div
                      key={slot}
                      className={`relative rounded-xl border p-2.5 flex flex-col justify-between gap-2 ${
                        meta
                          ? `${meta.borderClass} bg-[#0F1016]`
                          : 'border-dashed border-white/[0.1] bg-[#0B0B0E]/45'
                      }`}
                    >
                      {tpl && <EquipmentClassCornerBadges template={tpl} size="sm" />}
                      <div className="flex items-start gap-2 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[#0B0B0E]/50 border border-white/[0.08] flex items-center justify-center shrink-0">
                          {tpl ? (
                            <PixelEquipIcon iconKey={tpl.iconKey} className="w-6 h-6" />
                          ) : (
                            <Shield className="w-3.5 h-3.5 text-white/25" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 text-[10px] text-[#8E8A82]">
                            <span className="truncate">{EQUIPMENT_SLOT_LABELS[slot]}</span>
                            {tpl && (
                              <span
                                className={
                                  slotInfo.is_default
                                    ? 'text-[#7E7B74] shrink-0'
                                    : 'text-[#7DD3FC] font-medium shrink-0'
                                }
                              >
                                · {slotInfo.is_default ? 'личн.' : 'выдано'}
                              </span>
                            )}
                          </div>
                          {tpl ? (
                            <div className={`text-xs font-semibold truncate ${meta?.textClass}`}>
                              {tpl.name}
                            </div>
                          ) : (
                            <div className="text-[11px] text-[#6B6861]">Пустой слот</div>
                          )}
                        </div>
                      </div>

                      {tpl && (
                        <div className="text-[10px] font-mono text-[#B8B4AA] leading-snug line-clamp-2">
                          {formatStatBadges(tpl.stats).join(' · ')}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSelectSlotFromInventory(slot)}
                          className={`flex-1 px-2 py-1 rounded-md border text-[10px] transition-colors cursor-pointer ${
                            bagFilter === slot
                              ? 'border-[#38BDF8] bg-[#38BDF8]/20 text-[#E0F2FE] font-semibold'
                              : 'border-[#38BDF8]/35 text-[#7DD3FC] hover:bg-[#38BDF8]/12'
                          }`}
                        >
                          Выбрать из инвентаря
                        </button>
                        {slotInfo && !slotInfo.is_default && (
                          <button
                            type="button"
                            disabled={isBusy || actionsBlockedByFatigue}
                            onClick={() => onUnequipCompanion(activeCompanion.npc_id, slot)}
                            className="px-2 py-1 rounded-md border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] text-[10px] text-[#D8D3C8] cursor-pointer disabled:opacity-45 shrink-0"
                          >
                            Снять
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 3. Full-Width Shared Party Inventory Directly Below Equipment */}
            {renderBagSection({ kind: 'companion', companion: activeCompanion })}
          </div>
        ) : null}
      </div>
    </div>
  );
}
