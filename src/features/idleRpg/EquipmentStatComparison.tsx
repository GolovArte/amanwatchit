import React from 'react';
import type { EquipmentTemplate, RpgStatsBlock } from '../../types/idleRpg';

export const COMPARE_STAT_DEFS: readonly {
  key: keyof RpgStatsBlock;
  shortLabel: string;
  suffix: string;
}[] = [
  { key: 'damage', shortLabel: 'Урон', suffix: '' },
  { key: 'defense', shortLabel: 'Защ', suffix: '' },
  { key: 'maxHp', shortLabel: 'HP', suffix: '' },
  { key: 'maxFatigue', shortLabel: 'Уст', suffix: '' },
  { key: 'critChance', shortLabel: 'Крит', suffix: '%' },
  { key: 'strength', shortLabel: 'Сил', suffix: '' },
  { key: 'agility', shortLabel: 'Лов', suffix: '' },
  { key: 'intellect', shortLabel: 'Инт', suffix: '' },
  { key: 'charisma', shortLabel: 'Хар', suffix: '' },
];

export interface StatComparisonItem {
  key: keyof RpgStatsBlock;
  shortLabel: string;
  suffix: string;
  itemValue: number;
  equippedValue: number;
  diff: number;
}

export function compareEquipmentStats(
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

interface EquipmentStatComparisonProps {
  itemStats: Partial<RpgStatsBlock>;
  equippedItem: EquipmentTemplate | null;
  className?: string;
  showComparedName?: boolean;
  /** Optional fallback text if the item has no stats (e.g. description). */
  emptyFallback?: string;
}

/**
 * Renders equipment stat badges color-coded against the currently equipped item in the same slot:
 * - Green (#4ADE80) when higher than equipped (or slot is empty and stat > 0)
 * - Red (#F87171) when lower than equipped (including stats missing on the candidate item)
 * - Neutral (#D8D3C8) when equal to equipped
 */
export function EquipmentStatComparison({
  itemStats,
  equippedItem,
  className = 'text-[11px]',
  showComparedName = true,
  emptyFallback,
}: EquipmentStatComparisonProps) {
  const entries = compareEquipmentStats(itemStats, equippedItem?.stats ?? null);

  if (entries.length === 0) {
    return emptyFallback ? (
      <div className={`${className} text-[#9A968E] leading-snug`}>{emptyFallback}</div>
    ) : null;
  }

  return (
    <div className="space-y-0.5">
      <div
        className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums leading-snug ${className}`}
        title={
          equippedItem
            ? `Сравнение с надетым: ${equippedItem.name}`
            : 'Слот сейчас пуст'
        }
      >
        {entries.map((entry) => {
          const colorClass =
            entry.diff > 0
              ? 'text-[#4ADE80]'
              : entry.diff < 0
                ? 'text-[#F87171]'
                : 'text-[#D8D3C8]';
          const deltaLabel =
            equippedItem && entry.diff !== 0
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
      {showComparedName && equippedItem && (
        <div className="text-[10px] text-[#7E7B74] truncate">
          Сравнение с: {equippedItem.name}
        </div>
      )}
    </div>
  );
}
