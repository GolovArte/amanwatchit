import type { QuestStatCheck, RpgClassId, RpgStatsBlock } from '../../types';

export interface NpcConversationEntry {
  id: string;
  speaker: string;
  speakerRole: 'npc' | 'hero' | 'villain' | 'narrator';
  text: string;
  questTitle?: string;
  timestamp: number;
}

export function computeCheckSuccessChance(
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

export function formatDurationMinutesShort(minutes: number): string {
  const safe = Math.max(1, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours > 0 && mins > 0) return `${hours} ч ${mins} мин`;
  if (hours > 0) return `${hours} ч`;
  return `${mins} мин`;
}

export function formatCountdownRu(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) return `${hours} ч ${pad(minutes)} мин ${pad(seconds)} сек`;
  if (minutes > 0) return `${minutes} мин ${pad(seconds)} сек`;
  return `${seconds} сек`;
}

export function formatStatBadges(stats: Partial<RpgStatsBlock>): string[] {
  const out: string[] = [];
  if (stats.damage) out.push(`+${stats.damage} Урон`);
  if (stats.defense) out.push(`+${stats.defense} Защ`);
  if (stats.maxHp) out.push(`+${stats.maxHp} HP`);
  if (stats.maxFatigue) out.push(`+${stats.maxFatigue} Уст`);
  if (stats.critChance) out.push(`+${stats.critChance}% Крит`);
  if (stats.strength) out.push(`+${stats.strength} Сил`);
  if (stats.agility) out.push(`+${stats.agility} Лов`);
  if (stats.intellect) out.push(`+${stats.intellect} Инт`);
  if (stats.charisma) out.push(`+${stats.charisma} Хар`);
  return out;
}
