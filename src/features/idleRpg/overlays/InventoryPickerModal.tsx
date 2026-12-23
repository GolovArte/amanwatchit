import React, { useState } from 'react';
import { Backpack, Coins, Search, Shield, Sparkles, X } from 'lucide-react';
import { getEquipmentClasses, RPG_CLASS_REGISTRY } from '../../../idleRpg/classes';
import {
  EQUIPMENT_SLOT_LABELS,
  EQUIPMENT_SLOT_ORDER,
  RPG_RARITY_META,
  type EquipmentSlot,
  type EquipmentTemplate,
  type IdleRpgStateDTO,
  type NpcDefinition,
  type RpgInventoryItemDTO,
  type RpgRarity,
} from '../../../types';
import type { EldoriaWorldView } from '../useEldoriaWorld';
import { formatDurationMinutesShort, formatStatBadges } from '../idleRpgUiUtils';
import {
  ClassIcon,
  EquipmentClassCornerBadges,
  groupInventoryByClass,
  INVENTORY_CLASS_ORDER,
  matchesInventoryClassFilter,
  type InventoryClassFilter,
} from '../ClassIcon';
import { PixelEquipIcon } from '../PixelSprites';
import { EquipmentStatComparison } from '../EquipmentStatComparison';

export type InventoryModalMode = { kind: 'all' } | { kind: 'slot'; slot: EquipmentSlot };

export interface InventoryPickerModalProps {
  mode: InventoryModalMode;
  setMode: (mode: InventoryModalMode | null) => void;
  state: IdleRpgStateDTO;
  world: EldoriaWorldView;
  locationNpcs: NpcDefinition[];
  bagItems: RpgInventoryItemDTO[];
  equippedBySlot: Partial<Record<EquipmentSlot, RpgInventoryItemDTO | null>>;
  isBusy: boolean;
  actionsBlockedByFatigue: boolean;
  previewClassIfEquipped: (tpl: EquipmentTemplate) => string | null;
  onSellItem: (instanceId: string) => void;
  onUseConsumable: (instanceId: string) => void;
  onEquipItem: (instanceId: string, closeOnSuccess: boolean) => void;
  onUnequipSlot: (slot: EquipmentSlot) => void;
  onUnequipCompanionSlot: (npcId: string, slot: EquipmentSlot) => void;
  onOpenMerchantShop: (merchantId: string) => void;
}

const RARITY_RANK: Record<RpgRarity, number> = {
  common: 1,
  uncommon: 2,
  rare: 3,
  epic: 4,
  legendary: 5,
};

export function InventoryPickerModal({
  mode,
  setMode,
  state,
  world,
  locationNpcs,
  bagItems,
  equippedBySlot,
  isBusy,
  actionsBlockedByFatigue,
  previewClassIfEquipped,
  onSellItem,
  onUseConsumable,
  onEquipItem,
  onUnequipSlot,
  onUnequipCompanionSlot,
  onOpenMerchantShop,
}: InventoryPickerModalProps) {
  const { hero } = state;

  const [invSearch, setInvSearch] = useState<string>('');
  const [invKindFilter, setInvKindFilter] = useState<'all' | 'equipment' | 'consumable'>('all');
  const [invSlotFilter, setInvSlotFilter] = useState<'all' | EquipmentSlot>('all');
  const [invClassFilter, setInvClassFilter] = useState<InventoryClassFilter>('all');
  const [invRarityFilter, setInvRarityFilter] = useState<'all' | RpgRarity>('all');
  const [invLocationFilter, setInvLocationFilter] = useState<'all' | 'bag' | 'equipped'>('all');
  const [invOnlyEquippable, setInvOnlyEquippable] = useState<boolean>(false);
  const [invSort, setInvSort] = useState<'default' | 'rarity' | 'level' | 'price'>('default');

  const resetFilters = () => {
    setInvSearch('');
    setInvKindFilter('all');
    setInvSlotFilter('all');
    setInvClassFilter('all');
    setInvRarityFilter('all');
    setInvLocationFilter('all');
    setInvOnlyEquippable(false);
    setInvSort('default');
  };

  const renderInventoryItemCard = (
    item: IdleRpgStateDTO['inventory'][number],
    closeOnEquip: boolean
  ) => {
    const isEquipped = item.equipped_slot !== null;

    if (item.item_kind === 'consumable' && item.consumable) {
      const cons = item.consumable;
      const rarity = RPG_RARITY_META[cons.rarity];
      const levelLocked = hero.level < cons.levelReq;

      return (
        <div
          key={item.instance_id}
          className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 ${rarity.borderClass} ${rarity.bgClass}`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-[#0B0B0E]/85 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
              <PixelEquipIcon iconKey={cons.iconKey} className="w-7 h-7" />
            </div>
            <div className="min-w-0 flex-1">
              <div className={`text-sm font-semibold leading-tight ${rarity.textClass}`}>
                {cons.name}
              </div>
              <div className="text-[11px] text-[#9A968E] mt-0.5">
                Припас · {rarity.label} · Ур. {cons.levelReq}+
              </div>
              <p className="text-[11px] text-[#C7C2B8] mt-1 leading-relaxed">{cons.description}</p>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums mt-1.5">
                {cons.restoreFatigue > 0 && (
                  <span className="text-[#38BDF8]">−{cons.restoreFatigue} уст.</span>
                )}
                {cons.restoreHp && cons.restoreHp > 0 && (
                  <span className="text-[#4ADE80]">+{cons.restoreHp} HP</span>
                )}
                {cons.buffName && cons.buffMaxFatigue && cons.buffDurationMinutes && (
                  <span className="text-[#FBBF24]">
                    Бафф +{cons.buffMaxFatigue} макс. уст. (
                    {formatDurationMinutesShort(cons.buffDurationMinutes)})
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1 border-t border-white/[0.06]">
            <button
              type="button"
              disabled={isBusy || actionsBlockedByFatigue}
              onClick={() => onSellItem(item.instance_id)}
              className="px-2.5 py-1.5 rounded-md border border-white/12 bg-black/25 hover:bg-black/45 disabled:opacity-40 text-xs text-[#C7C2B8] whitespace-nowrap cursor-pointer"
            >
              Продать (+{cons.sellGold} з.)
            </button>
            <button
              type="button"
              disabled={isBusy || hero.is_sleeping || levelLocked}
              onClick={() => onUseConsumable(item.instance_id)}
              className="px-3 py-1.5 rounded-md bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-40 disabled:cursor-not-allowed text-[#052E16] text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              {levelLocked ? `Нужен ур. ${cons.levelReq}` : 'Использовать'}
            </button>
          </div>
        </div>
      );
    }

    const tpl = item.template;
    if (!tpl) return null;
    const rarity = RPG_RARITY_META[tpl.rarity];
    const nextClassName = !isEquipped ? previewClassIfEquipped(tpl) : null;
    const levelLocked = hero.level < tpl.levelReq;
    const equippedInSlot = equippedBySlot[tpl.slot]?.template ?? null;
    const matchingClasses = getEquipmentClasses(tpl);

    return (
      <div
        key={item.instance_id}
        className={`relative rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 ${rarity.borderClass} ${rarity.bgClass}`}
      >
        <EquipmentClassCornerBadges template={tpl} size="md" className="-top-2 -left-2" />
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-[#0B0B0E]/85 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
            <PixelEquipIcon iconKey={tpl.iconKey} className="w-7 h-7" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`text-sm font-semibold leading-tight ${rarity.textClass}`}>
                {tpl.name}
              </span>
              {isEquipped && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#D4A853]/20 border border-[#D4A853]/45 text-[#F5E0A8]">
                  {item.companion_npc_id
                    ? `На спутнике: ${world.npcMap[item.companion_npc_id]?.name ?? item.companion_npc_id}`
                    : 'Надето'}
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#9A968E] mt-0.5">
              {EQUIPMENT_SLOT_LABELS[tpl.slot]} · {rarity.label} · Ур. {tpl.levelReq}+
            </div>
            <div className="text-[11px] text-[#9A968E] mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5">
              <span>Класс:</span>
              {matchingClasses.length > 0 ? (
                matchingClasses.map((cls, idx) => (
                  <React.Fragment key={cls.id}>
                    <span className="font-medium" style={{ color: cls.accentHex }}>
                      {cls.name}
                    </span>
                    {idx < matchingClasses.length - 1 && <span className="text-white/25">/</span>}
                  </React.Fragment>
                ))
              ) : (
                <span className="font-medium text-[#C7C2B8]">Любой класс</span>
              )}
            </div>

            {isEquipped ? (
              <div className="text-[11px] font-mono tabular-nums text-[#D8D3C8] mt-1.5">
                {formatStatBadges(tpl.stats).join(' · ')}
              </div>
            ) : (
              <>
                <div className="mt-1.5">
                  <EquipmentStatComparison
                    itemStats={tpl.stats}
                    equippedItem={equippedInSlot}
                    className="text-[11px]"
                  />
                </div>
                {nextClassName && (
                  <div className="text-[11px] text-[#E5BC6B] mt-1">
                    Сменит класс на: <strong>{nextClassName}</strong>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1 border-t border-white/[0.06]">
          {isEquipped ? (
            <button
              type="button"
              disabled={isBusy || actionsBlockedByFatigue}
              onClick={() => {
                if (item.companion_npc_id) {
                  onUnequipCompanionSlot(item.companion_npc_id, tpl.slot);
                } else {
                  onUnequipSlot(tpl.slot);
                }
              }}
              className="px-3 py-1.5 rounded-md border border-white/15 bg-black/35 hover:bg-black/60 disabled:opacity-40 text-xs text-[#E5E2DC] whitespace-nowrap cursor-pointer"
            >
              {item.companion_npc_id ? 'Снять со спутника' : 'Снять'}
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={isBusy || actionsBlockedByFatigue}
                onClick={() => onSellItem(item.instance_id)}
                className="px-2.5 py-1.5 rounded-md border border-white/12 bg-black/25 hover:bg-black/45 disabled:opacity-40 text-xs text-[#C7C2B8] whitespace-nowrap cursor-pointer"
              >
                Продать (+{tpl.sellGold} з.)
              </button>
              <button
                type="button"
                disabled={isBusy || levelLocked || actionsBlockedByFatigue}
                onClick={() => onEquipItem(item.instance_id, closeOnEquip)}
                className="px-3 py-1.5 rounded-md bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-40 disabled:cursor-not-allowed text-[#0B0B0E] text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                {levelLocked ? `Нужен ур. ${tpl.levelReq}` : 'Надеть'}
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  if (mode.kind === 'slot') {
    const targetSlot = mode.slot;
    const currentEquipped = equippedBySlot[targetSlot];
    const currentTpl = currentEquipped?.template ?? null;
    const currentRarity = currentTpl ? RPG_RARITY_META[currentTpl.rarity] : null;
    const slotCandidates = bagItems
      .filter((i) => i.item_kind === 'equipment' && i.template?.slot === targetSlot)
      .sort((a, b) => {
        const aLocked = hero.level < (a.template?.levelReq ?? 1) ? 1 : 0;
        const bLocked = hero.level < (b.template?.levelReq ?? 1) ? 1 : 0;
        if (aLocked !== bLocked) return aLocked - bLocked;
        const aRank = RARITY_RANK[a.template?.rarity ?? 'common'];
        const bRank = RARITY_RANK[b.template?.rarity ?? 'common'];
        if (aRank !== bRank) return bRank - aRank;
        return (b.template?.levelReq ?? 0) - (a.template?.levelReq ?? 0);
      });

    const merchant = locationNpcs.find(
      (n) =>
        (n.shopItemIds && n.shopItemIds.length > 0) ||
        (n.shopConsumableIds && n.shopConsumableIds.length > 0)
    );

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Экипировка: ${EQUIPMENT_SLOT_LABELS[targetSlot]}`}
        onClick={() => setMode(null)}
        className="fixed inset-0 z-[65] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-[#D4A853]/55 bg-[#141419]/60 backdrop-blur-xl shadow-[0_28px_80px_rgba(0,0,0,0.68)] overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-[#0B0C11]/45 border-b border-white/[0.08] shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Shield className="w-4 h-4 text-[#D4A853] shrink-0" />
              <h3 className="font-display text-base sm:text-lg font-semibold text-[#F5F3EE] truncate">
                {EQUIPMENT_SLOT_LABELS[targetSlot]} · Подходящие предметы
              </h3>
              <span className="font-mono text-xs text-[#9A968E] tabular-nums">
                ({slotCandidates.length})
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setMode({ kind: 'all' })}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] text-xs text-[#E5E2DC] whitespace-nowrap cursor-pointer"
              >
                <Backpack className="w-3.5 h-3.5 text-[#D4A853]" />
                <span>Весь инвентарь</span>
              </button>
              <button
                type="button"
                onClick={() => setMode(null)}
                className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.08] cursor-pointer"
                aria-label="Закрыть выбор экипировки"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
            {/* Currently Equipped Summary */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#8E8A82]">Сейчас надето</div>
              {currentTpl && currentRarity ? (
                <div
                  className={`rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3 ${currentRarity.borderClass} ${currentRarity.bgClass}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-[#0B0B0E]/85 border border-white/10 flex items-center justify-center shrink-0">
                      <PixelEquipIcon iconKey={currentTpl.iconKey} className="w-7 h-7" />
                    </div>
                    <div className="min-w-0">
                      <div className={`text-sm font-semibold truncate ${currentRarity.textClass}`}>
                        {currentTpl.name}
                      </div>
                      <div className="text-[11px] text-[#B8B4AA] truncate">
                        {formatStatBadges(currentTpl.stats).join(' · ')}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy || actionsBlockedByFatigue}
                    onClick={() => onUnequipSlot(targetSlot)}
                    className="px-3 py-1.5 rounded-lg border border-white/15 bg-black/35 hover:bg-black/60 disabled:opacity-40 text-xs text-[#E5E2DC] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Снять
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-white/10 bg-[#0D0E14] px-3.5 py-2.5 text-xs text-[#7D7971]">
                  В слоте «{EQUIPMENT_SLOT_LABELS[targetSlot]}» сейчас ничего не надето.
                </div>
              )}
            </div>

            {/* Matching Items from Bag */}
            <div className="space-y-2">
              <div className="text-[11px] font-medium text-[#8E8A82]">
                В рюкзаке для слота «{EQUIPMENT_SLOT_LABELS[targetSlot]}»
              </div>
              {slotCandidates.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/10 bg-[#0D0E14] p-6 text-center space-y-3">
                  <p className="text-xs text-[#9A968E]">
                    В рюкзаке пока нет предметов для слота «{EQUIPMENT_SLOT_LABELS[targetSlot]}».
                    Добывайте трофеи в боях или загляните к торговцам.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMode({ kind: 'all' })}
                      className="px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-xs text-[#F5F3EE] cursor-pointer"
                    >
                      Открыть весь инвентарь
                    </button>
                    {merchant && (
                      <button
                        type="button"
                        onClick={() => onOpenMerchantShop(merchant.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold cursor-pointer"
                      >
                        Перейти в лавку
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5">
                  {slotCandidates.map((item) => renderInventoryItemCard(item, true))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // FULL INVENTORY MODAL WITH ALL ITEMS & FILTERS
  const normalizedQuery = invSearch.trim().toLowerCase();
  const totalEquipCount = state.inventory.filter((i) => i.item_kind === 'equipment').length;
  const totalConsumableCount = state.inventory.filter((i) => i.item_kind === 'consumable').length;
  const hasActiveFilters =
    normalizedQuery.length > 0 ||
    invKindFilter !== 'all' ||
    invSlotFilter !== 'all' ||
    invClassFilter !== 'all' ||
    invRarityFilter !== 'all' ||
    invLocationFilter !== 'all' ||
    invOnlyEquippable ||
    invSort !== 'default';

  const filteredItems = state.inventory
    .filter((item) => {
      if (invKindFilter !== 'all' && item.item_kind !== invKindFilter) return false;
      if (invLocationFilter === 'bag' && item.equipped_slot !== null) return false;
      if (invLocationFilter === 'equipped' && item.equipped_slot === null) return false;

      const name =
        item.item_kind === 'consumable' ? item.consumable?.name ?? '' : item.template?.name ?? '';
      const rarity: RpgRarity =
        item.item_kind === 'consumable'
          ? item.consumable?.rarity ?? 'common'
          : item.template?.rarity ?? 'common';
      const levelReq =
        item.item_kind === 'consumable'
          ? item.consumable?.levelReq ?? 1
          : item.template?.levelReq ?? 1;

      if (invKindFilter !== 'consumable' && invSlotFilter !== 'all') {
        if (item.item_kind !== 'equipment' || item.template?.slot !== invSlotFilter) {
          return false;
        }
      }
      if (invKindFilter !== 'consumable' && invClassFilter !== 'all') {
        if (!matchesInventoryClassFilter(item, invClassFilter)) {
          return false;
        }
      }
      if (invRarityFilter !== 'all' && rarity !== invRarityFilter) return false;
      if (invOnlyEquippable && hero.level < levelReq) return false;
      if (normalizedQuery && !name.toLowerCase().includes(normalizedQuery)) return false;
      return true;
    })
    .sort((a, b) => {
      if (invSort === 'rarity') {
        const aR =
          RARITY_RANK[
            (a.item_kind === 'consumable' ? a.consumable?.rarity : a.template?.rarity) ?? 'common'
          ];
        const bR =
          RARITY_RANK[
            (b.item_kind === 'consumable' ? b.consumable?.rarity : b.template?.rarity) ?? 'common'
          ];
        if (aR !== bR) return bR - aR;
      } else if (invSort === 'level') {
        const aL =
          (a.item_kind === 'consumable' ? a.consumable?.levelReq : a.template?.levelReq) ?? 0;
        const bL =
          (b.item_kind === 'consumable' ? b.consumable?.levelReq : b.template?.levelReq) ?? 0;
        if (aL !== bL) return bL - aL;
      } else if (invSort === 'price') {
        const aP =
          (a.item_kind === 'consumable' ? a.consumable?.sellGold : a.template?.sellGold) ?? 0;
        const bP =
          (b.item_kind === 'consumable' ? b.consumable?.sellGold : b.template?.sellGold) ?? 0;
        if (aP !== bP) return bP - aP;
      }
      // Default: equipped first, then keep original order
      if ((a.equipped_slot !== null) !== (b.equipped_slot !== null)) {
        return a.equipped_slot !== null ? -1 : 1;
      }
      return 0;
    });

  const { equipmentGroups, consumables: visibleConsumables } = groupInventoryByClass(filteredItems);
  const classFilterCounts = state.inventory.reduce<Partial<Record<InventoryClassFilter, number>>>(
    (acc, item) => {
      if (item.item_kind !== 'equipment' || !item.template) return acc;
      const classes = getEquipmentClasses(item.template);
      if (classes.length === 0) {
        acc.universal = (acc.universal ?? 0) + 1;
      } else {
        for (const cls of classes) {
          acc[cls.id] = (acc[cls.id] ?? 0) + 1;
        }
      }
      return acc;
    },
    {}
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Игровой инвентарь"
      onClick={() => setMode(null)}
      className="fixed inset-0 z-[65] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl h-[min(86vh,740px)] flex flex-col rounded-2xl border border-[#D4A853]/55 bg-[#141419]/60 backdrop-blur-xl shadow-[0_28px_80px_rgba(0,0,0,0.68)] overflow-hidden"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-[#0B0C11]/45 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Backpack className="w-4 h-4 text-[#D4A853] shrink-0" />
            <h3 className="font-display text-base sm:text-lg font-semibold text-[#F5F3EE] truncate">
              Инвентарь героя
            </h3>
            <span className="font-mono text-xs tabular-nums text-[#9A968E]">
              {state.inventory.length}/48
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-[#FBBF24]">
              <Coins className="w-3.5 h-3.5" />
              {hero.gold} з.
            </span>
            <button
              type="button"
              onClick={() => setMode(null)}
              className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.08] cursor-pointer"
              aria-label="Закрыть инвентарь"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Toolbar */}
        <div className="px-4 sm:px-5 py-3 bg-[#0E0F15] border-b border-white/[0.07] space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {/* Search Input */}
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-[#7E7B74] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={invSearch}
                onChange={(e) => setInvSearch(e.target.value)}
                placeholder="Поиск предмета..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-white/12 bg-[#14151E] text-xs text-[#F5F3EE] placeholder:text-[#7E7B74] focus:outline-none focus:border-[#D4A853]/70"
              />
            </div>

            {/* Rarity Select */}
            <select
              value={invRarityFilter}
              onChange={(e) => setInvRarityFilter(e.target.value as 'all' | RpgRarity)}
              aria-label="Фильтр по редкости"
              className="px-2.5 py-1.5 rounded-lg border border-white/12 bg-[#14151E] text-xs text-[#E5E2DC] focus:outline-none focus:border-[#D4A853]/70 cursor-pointer"
            >
              <option value="all">Все редкости</option>
              {(['common', 'uncommon', 'rare', 'epic', 'legendary'] as const).map((r) => (
                <option key={r} value={r}>
                  {RPG_RARITY_META[r].label}
                </option>
              ))}
            </select>

            {/* Sort Select */}
            <select
              value={invSort}
              onChange={(e) =>
                setInvSort(e.target.value as 'default' | 'rarity' | 'level' | 'price')
              }
              aria-label="Сортировка"
              className="px-2.5 py-1.5 rounded-lg border border-white/12 bg-[#14151E] text-xs text-[#E5E2DC] focus:outline-none focus:border-[#D4A853]/70 cursor-pointer"
            >
              <option value="default">Сначала надетые</option>
              <option value="rarity">По редкости</option>
              <option value="level">По уровню</option>
              <option value="price">По цене продажи</option>
            </select>

            {/* Level Filter Toggle */}
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 bg-[#14151E] text-xs text-[#C7C2B8] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={invOnlyEquippable}
                onChange={(e) => setInvOnlyEquippable(e.target.checked)}
                className="accent-[#D4A853]"
              />
              <span>По уровню</span>
            </label>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-2.5 py-1.5 rounded-lg border border-white/12 bg-white/[0.04] hover:bg-white/[0.09] text-xs text-[#E5BC6B] cursor-pointer"
              >
                Сбросить
              </button>
            )}
          </div>

          {/* Category, Location & Slot Filter Chips */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  ['all', `Все (${state.inventory.length})`],
                  ['equipment', `Снаряжение (${totalEquipCount})`],
                  ['consumable', `Припасы (${totalConsumableCount})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setInvKindFilter(key);
                    if (key === 'consumable') {
                      setInvSlotFilter('all');
                      setInvClassFilter('all');
                    }
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    invKindFilter === key
                      ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                      : 'bg-white/[0.04] text-[#B5B0A6] hover:bg-white/[0.08] hover:text-[#F5F3EE]'
                  }`}
                >
                  {label}
                </button>
              ))}

              <span aria-hidden="true" className="mx-1 text-white/15">
                |
              </span>

              {(
                [
                  ['all', 'Все места'],
                  ['bag', 'В рюкзаке'],
                  ['equipped', 'Надето'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setInvLocationFilter(key)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    invLocationFilter === key
                      ? 'bg-white/15 text-[#F5F3EE] font-semibold'
                      : 'text-[#9A968E] hover:bg-white/[0.05] hover:text-[#E5E2DC]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {invKindFilter !== 'consumable' && (
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setInvSlotFilter('all')}
                  className={`px-2 py-0.5 rounded text-[11px] transition-colors cursor-pointer ${
                    invSlotFilter === 'all'
                      ? 'bg-[#D4A853]/22 text-[#F5E0A8] font-medium'
                      : 'text-[#8E8A82] hover:text-[#E5E2DC]'
                  }`}
                >
                  Все слоты
                </button>
                {EQUIPMENT_SLOT_ORDER.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setInvSlotFilter(slot)}
                    className={`px-2 py-0.5 rounded text-[11px] transition-colors cursor-pointer ${
                      invSlotFilter === slot
                        ? 'bg-[#D4A853]/22 text-[#F5E0A8] font-medium'
                        : 'text-[#8E8A82] hover:text-[#E5E2DC]'
                    }`}
                  >
                    {EQUIPMENT_SLOT_LABELS[slot]}
                  </button>
                ))}
              </div>
            )}
          </div>
          {invKindFilter !== 'consumable' && totalEquipCount > 0 && (
            <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-white/[0.05]">
              <span className="text-[10px] text-[#7E7B74] mr-1">Классы:</span>
              <button
                type="button"
                onClick={() => setInvClassFilter('all')}
                className={`px-2 py-0.5 rounded text-[11px] transition-colors cursor-pointer ${
                  invClassFilter === 'all'
                    ? 'bg-[#D4A853]/22 text-[#F5E0A8] font-medium'
                    : 'text-[#8E8A82] hover:text-[#E5E2DC]'
                }`}
              >
                Все классы
              </button>
              {INVENTORY_CLASS_ORDER.map((classId) => {
                const count = classFilterCounts[classId] ?? 0;
                if (count === 0 && invClassFilter !== classId) return null;
                const def = RPG_CLASS_REGISTRY[classId];
                const active = invClassFilter === classId;
                return (
                  <button
                    key={classId}
                    type="button"
                    onClick={() => setInvClassFilter(classId)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-white/[0.08] text-[#F5F3EE] font-medium'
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
                    <span className="font-mono text-[10px] opacity-75">{count}</span>
                  </button>
                );
              })}
              {((classFilterCounts.universal ?? 0) > 0 || invClassFilter === 'universal') && (
                <button
                  type="button"
                  onClick={() => setInvClassFilter('universal')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] transition-colors cursor-pointer ${
                    invClassFilter === 'universal'
                      ? 'border-[#94A3B8]/60 bg-white/[0.08] text-[#E2E8F0] font-medium'
                      : 'border-transparent text-[#9A968E] hover:bg-white/[0.04] hover:text-[#E5E2DC]'
                  }`}
                >
                  <span>Универсальные</span>
                  <span className="font-mono text-[10px] opacity-75">
                    {classFilterCounts.universal ?? 0}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Items Grid Grouped by Class */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {filteredItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-10 space-y-2">
              <p className="text-sm text-[#9A968E]">
                {state.inventory.length === 0
                  ? 'В инвентаре пока пусто. Сражайтесь во враждебных локациях или купите предметы в лавке.'
                  : 'По выбранным фильтрам ничего не найдено.'}
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-3 py-1.5 rounded-lg border border-[#D4A853]/45 bg-[#1B1810] text-xs text-[#E5BC6B] cursor-pointer"
                >
                  Сбросить фильтры
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {equipmentGroups.map((group) => (
                <div key={group.key} className="space-y-2.5">
                  <div className="flex items-center gap-2 pb-1 border-b border-white/[0.07]">
                    {group.classDef ? (
                      <span
                        className="w-5 h-5 rounded-md flex items-center justify-center bg-[#0B0C12]/90 border"
                        style={{ borderColor: `${group.accentHex}70` }}
                      >
                        <ClassIcon
                          classId={group.classDef.id}
                          className="w-3 h-3"
                          color={group.accentHex}
                        />
                      </span>
                    ) : (
                      <span className="w-5 h-5 rounded-md flex items-center justify-center bg-[#0B0C12]/90 border border-white/15">
                        <Shield className="w-3 h-3 text-[#94A3B8]" />
                      </span>
                    )}
                    <h4
                      className="text-xs font-semibold tracking-wide"
                      style={{ color: group.accentHex }}
                    >
                      {group.label}
                    </h4>
                    <span className="font-mono text-[11px] tabular-nums text-[#7E7B74]">
                      {group.items.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-0.5">
                    {group.items.map((item) => renderInventoryItemCard(item, false))}
                  </div>
                </div>
              ))}

              {visibleConsumables.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 pb-1 border-b border-white/[0.07]">
                    <span className="w-5 h-5 rounded-md flex items-center justify-center bg-[#0B0C12]/90 border border-[#38BDF8]/40">
                      <Sparkles className="w-3 h-3 text-[#38BDF8]" />
                    </span>
                    <h4 className="text-xs font-semibold tracking-wide text-[#7DD3FC]">
                      Припасы и расходники
                    </h4>
                    <span className="font-mono text-[11px] tabular-nums text-[#7E7B74]">
                      {visibleConsumables.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-0.5">
                    {visibleConsumables.map((item) => renderInventoryItemCard(item, false))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
