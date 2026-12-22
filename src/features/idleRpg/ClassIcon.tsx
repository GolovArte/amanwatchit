import React from 'react';
import {
  Axe,
  Compass,
  Crosshair,
  Shield,
  Skull,
  Sun,
  Wand2,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { getEquipmentClasses, RPG_CLASS_REGISTRY } from '../../idleRpg/classes';
import type {
  EquipmentTemplate,
  RpgClassDefinition,
  RpgClassId,
  RpgInventoryItemDTO,
} from '../../types/idleRpg';

export const CLASS_ICON_MAP: Readonly<Record<RpgClassId, LucideIcon>> = {
  wanderer: Compass,
  warrior: Shield,
  barbarian: Axe,
  mage: Wand2,
  ranger: Crosshair,
  paladin: Sun,
  rogue: Zap,
  necromancer: Skull,
};

/** Display order for specialized class sections in inventory. */
export const INVENTORY_CLASS_ORDER: readonly RpgClassId[] = [
  'warrior',
  'barbarian',
  'paladin',
  'ranger',
  'rogue',
  'mage',
  'necromancer',
];

export type InventoryClassFilter = 'all' | RpgClassId | 'universal';

export interface InventoryClassGroup {
  key: RpgClassId | 'universal';
  label: string;
  accentHex: string;
  classDef: RpgClassDefinition | null;
  items: RpgInventoryItemDTO[];
}

export function getPrimaryEquipmentClass(template: EquipmentTemplate): RpgClassDefinition | null {
  const classes = getEquipmentClasses(template);
  return classes[0] ?? null;
}

export function getEquipmentClassGroupKey(
  template: EquipmentTemplate
): RpgClassId | 'universal' {
  const primary = getPrimaryEquipmentClass(template);
  return primary ? primary.id : 'universal';
}

export function matchesInventoryClassFilter(
  item: RpgInventoryItemDTO,
  filter: InventoryClassFilter
): boolean {
  if (filter === 'all') return true;
  if (item.item_kind !== 'equipment' || !item.template) return false;
  const classes = getEquipmentClasses(item.template);
  if (filter === 'universal') return classes.length === 0;
  return classes.some((cls) => cls.id === filter);
}

/**
 * Splits visible inventory items into ordered equipment class groups plus a separate consumables list.
 * Equipment with multiple class synergies is placed under its primary (strongest) class section.
 */
export function groupInventoryByClass(items: readonly RpgInventoryItemDTO[]): {
  equipmentGroups: InventoryClassGroup[];
  consumables: RpgInventoryItemDTO[];
} {
  const buckets = new Map<RpgClassId | 'universal', RpgInventoryItemDTO[]>();
  const consumables: RpgInventoryItemDTO[] = [];

  for (const item of items) {
    if (item.item_kind === 'consumable') {
      consumables.push(item);
      continue;
    }
    if (!item.template) continue;
    const key = getEquipmentClassGroupKey(item.template);
    const list = buckets.get(key);
    if (list) {
      list.push(item);
    } else {
      buckets.set(key, [item]);
    }
  }

  const equipmentGroups: InventoryClassGroup[] = [];
  for (const classId of INVENTORY_CLASS_ORDER) {
    const groupItems = buckets.get(classId);
    if (!groupItems || groupItems.length === 0) continue;
    const def = RPG_CLASS_REGISTRY[classId];
    equipmentGroups.push({
      key: classId,
      label: def.name,
      accentHex: def.accentHex,
      classDef: def,
      items: groupItems,
    });
  }

  const universalItems = buckets.get('universal');
  if (universalItems && universalItems.length > 0) {
    equipmentGroups.push({
      key: 'universal',
      label: 'Универсальное снаряжение',
      accentHex: '#94A3B8',
      classDef: null,
      items: universalItems,
    });
  }

  return { equipmentGroups, consumables };
}

interface ClassIconProps {
  classId: RpgClassId;
  className?: string;
  color?: string;
  strokeWidth?: number;
}

export function ClassIcon({
  classId,
  className = 'w-3.5 h-3.5',
  color,
  strokeWidth = 2.1,
}: ClassIconProps) {
  const Icon = CLASS_ICON_MAP[classId];
  return (
    <Icon
      className={className}
      strokeWidth={strokeWidth}
      style={color ? { color } : undefined}
      aria-hidden="true"
    />
  );
}

interface EquipmentClassCornerBadgesProps {
  template: EquipmentTemplate;
  size?: 'sm' | 'md';
  /** Extra classes for positioning on the card (defaults to top-left corner). */
  className?: string;
}

/**
 * Renders compact class crest icon(s) in the corner of an equipment card when the item belongs
 * to one or more specialized classes. Returns null for universal items.
 */
export function EquipmentClassCornerBadges({
  template,
  size = 'sm',
  className = '-top-1.5 -left-1.5',
}: EquipmentClassCornerBadgesProps) {
  const classes = getEquipmentClasses(template);
  if (classes.length === 0) return null;

  const badgeSize = size === 'md' ? 'w-5 h-5' : 'w-4.5 h-4.5';
  const iconSize = size === 'md' ? 'w-3 h-3' : 'w-2.5 h-2.5';
  const tooltip =
    classes.length === 1
      ? `Класс: ${classes[0].name}`
      : `Классы: ${classes.map((c) => c.name).join(', ')}`;

  return (
    <div
      className={`pointer-events-auto absolute z-10 flex items-center -space-x-1 ${className}`}
      title={tooltip}
      aria-label={tooltip}
    >
      {classes.slice(0, 3).map((cls) => (
        <span
          key={cls.id}
          className={`${badgeSize} rounded-full flex items-center justify-center bg-[#0B0C12]/95 shadow-[0_2px_6px_rgba(0,0,0,0.7)] ring-1 ring-[#0B0C12]`}
          style={{
            border: `1px solid ${cls.accentHex}99`,
          }}
        >
          <ClassIcon classId={cls.id} className={iconSize} color={cls.accentHex} strokeWidth={2.25} />
        </span>
      ))}
    </div>
  );
}
