import type {
  EquipmentClassTag,
  EquipmentTemplate,
  RpgBackstoryId,
  RpgClassDefinition,
  RpgClassId,
  RpgStatsBlock,
  RpgTalismanId,
} from '../types/idleRpg.ts';
import { getBackstoryById } from './characterCreation.ts';
import { sumTalismanBonuses } from './talismans.ts';

/**
 * Extensible registry of RPG classes.
 * Characters (both players and world NPCs) dynamically adopt the class that best matches
 * the tags of their equipped weapon, offhand, armor, helm, and accessory.
 */
export const RPG_CLASS_REGISTRY: Readonly<Record<RpgClassId, RpgClassDefinition>> = {
  wanderer: {
    id: 'wanderer',
    name: 'Странник',
    title: 'Вольный искатель',
    description: 'Гибкий путешественник без узкой специализации. Снаряжение определит его путь.',
    accentHex: '#94A3B8',
    tagWeights: {},
    minScore: 0,
    bonuses: {
      damagePct: 5,
      defensePct: 5,
      charismaPct: 5,
    },
    bonusSummary: '+5% Урон · +5% Защита · +5% Харизма',
    requirementHint: 'Базовый класс или смешанный комплект',
  },
  warrior: {
    id: 'warrior',
    name: 'Воин',
    title: 'Страж клинка и щита',
    description: 'Надёжный боец передовой, сочетающий стальной меч, щит и крепкие доспехи.',
    accentHex: '#60A5FA',
    tagWeights: { sword: 4, shield: 4, heavy: 3 },
    minScore: 4,
    bonuses: {
      defensePct: 18,
      maxHpPct: 12,
      strengthPct: 12,
    },
    bonusSummary: '+18% Защита · +12% Здоровье · +12% Сила',
    requirementHint: 'Меч + щит или тяжёлые латы',
  },
  barbarian: {
    id: 'barbarian',
    name: 'Варвар',
    title: 'Ярость севера',
    description: 'Сокрушительный воитель с тяжёлым топором, обменивающий латы на чистую мощь.',
    accentHex: '#F97316',
    tagWeights: { axe: 5, furry: 3, leather: 1 },
    minScore: 5,
    bonuses: {
      damagePct: 24,
      critChanceFlat: 8,
      strengthPct: 18,
    },
    bonusSummary: '+24% Урон · +8% Крит · +18% Сила',
    requirementHint: 'Боевой топор и меховая/лёгкая броня',
  },
  mage: {
    id: 'mage',
    name: 'Маг',
    title: 'Ткач арканы',
    description: 'Повелитель стихий и древних рун, черпающий силу из посоха и зачарованной мантии.',
    accentHex: '#A78BFA',
    tagWeights: { staff: 4, robe: 4 },
    minScore: 4,
    bonuses: {
      damagePct: 18,
      intellectPct: 26,
      critChanceFlat: 6,
    },
    bonusSummary: '+18% Урон · +26% Интеллект · +6% Крит',
    requirementHint: 'Магический посох и мантия',
  },
  ranger: {
    id: 'ranger',
    name: 'Следопыт',
    title: 'Охотник троп',
    description: 'Меткий стрелок и знаток диких земель, бьющий без промаха с дистанции.',
    accentHex: '#34D399',
    tagWeights: { bow: 5, leather: 3 },
    minScore: 5,
    bonuses: {
      damagePct: 14,
      critChanceFlat: 12,
      agilityPct: 22,
    },
    bonusSummary: '+14% Урон · +12% Крит · +22% Ловкость',
    requirementHint: 'Лук и кожаная броня',
  },
  paladin: {
    id: 'paladin',
    name: 'Паладин',
    title: 'Рыцарь рассвета',
    description: 'Благородный защитник, соединяющий освящённые реликвии с тяжёлыми латами.',
    accentHex: '#FBBF24',
    tagWeights: { holy: 5, shield: 3, heavy: 3, sword: 2 },
    minScore: 7,
    bonuses: {
      defensePct: 20,
      charismaPct: 22,
      regenPerTick: 6,
    },
    bonusSummary: '+20% Защита · +22% Харизма · Реген HP',
    requirementHint: 'Святой предмет + щит или латы',
  },
  rogue: {
    id: 'rogue',
    name: 'Разбойник',
    title: 'Клинок в тени',
    description: 'Мастер скрытности, ловушек и смертельных критических ударов кинжалами.',
    accentHex: '#F43F5E',
    tagWeights: { dagger: 5, leather: 3 },
    minScore: 5,
    bonuses: {
      critChanceFlat: 16,
      agilityPct: 24,
      charismaPct: 10,
    },
    bonusSummary: '+16% Крит · +24% Ловкость · +10% Харизма',
    requirementHint: 'Кинжалы и лёгкая кожаная броня',
  },
  necromancer: {
    id: 'necromancer',
    name: 'Некромант',
    title: 'Хранитель пепла',
    description: 'Заклинатель запретных фолиантов, вытягивающий жизненную силу врагов в бою.',
    accentHex: '#2DD4BF',
    tagWeights: { dark: 5, staff: 3, robe: 3 },
    minScore: 7,
    bonuses: {
      intellectPct: 24,
      damagePct: 16,
      lifestealPct: 18,
    },
    bonusSummary: '+24% Интеллект · +16% Урон · 18% Вампиризм',
    requirementHint: 'Тёмный фолиант/посох + мантия',
  },
};

export const RPG_CLASS_LIST: readonly RpgClassDefinition[] = Object.values(RPG_CLASS_REGISTRY);

/**
 * Pure class derivation engine: inspects equipped gear tags and selects the strongest matching class.
 */
export function resolveCharacterClass(equipped: readonly EquipmentTemplate[]): RpgClassDefinition {
  if (equipped.length === 0) {
    return RPG_CLASS_REGISTRY.wanderer;
  }

  const tagCounts: Partial<Record<EquipmentClassTag, number>> = {};
  for (const item of equipped) {
    for (const tag of item.classTags) {
      tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
    }
  }

  let bestClass: RpgClassDefinition = RPG_CLASS_REGISTRY.wanderer;
  let bestScore = 0;

  // Check specialized classes in priority order (hybrid prestige classes first on tie)
  const priorityOrder: readonly RpgClassId[] = [
    'paladin',
    'necromancer',
    'barbarian',
    'ranger',
    'rogue',
    'mage',
    'warrior',
  ];

  for (const classId of priorityOrder) {
    const def = RPG_CLASS_REGISTRY[classId];
    let score = 0;
    for (const [tag, weight] of Object.entries(def.tagWeights)) {
      const count = tagCounts[tag as EquipmentClassTag] ?? 0;
      score += count * (weight ?? 0);
    }
    // Require signature dark/holy tags for prestige classes
    if (classId === 'paladin' && !(tagCounts.holy && tagCounts.holy > 0)) continue;
    if (classId === 'necromancer' && !(tagCounts.dark && tagCounts.dark > 0)) continue;

    if (score >= def.minScore && score > bestScore) {
      bestScore = score;
      bestClass = def;
    }
  }

  return bestClass;
}

/**
 * Returns the RPG classes that meaningfully benefit from this equipment item's tags,
 * ordered by strongest tag synergy first. An empty array means universal / any class.
 */
export function getEquipmentClasses(item: EquipmentTemplate): RpgClassDefinition[] {
  if (item.classTags.length === 0) {
    return [];
  }

  const priorityOrder: readonly RpgClassId[] = [
    'paladin',
    'necromancer',
    'barbarian',
    'ranger',
    'rogue',
    'mage',
    'warrior',
  ];

  const scored: { def: RpgClassDefinition; score: number; order: number }[] = [];

  priorityOrder.forEach((classId, order) => {
    const def = RPG_CLASS_REGISTRY[classId];
    let score = 0;
    for (const tag of item.classTags) {
      score += def.tagWeights[tag] ?? 0;
    }
    if (score >= 3) {
      scored.push({ def, score, order });
    }
  });

  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.map((entry) => entry.def);
}

export function getXpRequiredForNextLevel(level: number): number {
  const safe = Math.max(1, Math.floor(level));
  return Math.round(90 * Math.pow(safe, 1.38) + safe * 25);
}

/**
 * Computes total effective RPG stats from hero level, equipped gear, and dynamically derived class.
 */
export function computeHeroStats(
  level: number,
  equipped: readonly EquipmentTemplate[],
  backstoryId?: RpgBackstoryId | null,
  heldTalismanIds?: readonly RpgTalismanId[],
  baseFatigue = 100,
  extraFatigueBonus = 0
): { classInfo: RpgClassDefinition; stats: RpgStatsBlock } {
  const safeLevel = Math.max(1, Math.floor(level));
  const classInfo = resolveCharacterClass(equipped);

  const raw: RpgStatsBlock = {
    damage: 7 + safeLevel * 2,
    defense: 3 + Math.floor(safeLevel * 1.4),
    maxHp: 75 + safeLevel * 16,
    maxFatigue: Math.max(1, Math.floor(baseFatigue)) + Math.max(0, Math.floor(extraFatigueBonus)),
    critChance: 6,
    strength: 4 + Math.floor(safeLevel * 0.8),
    agility: 4 + Math.floor(safeLevel * 0.8),
    intellect: 4 + Math.floor(safeLevel * 0.8),
    charisma: 4 + Math.floor(safeLevel * 0.7),
  };

  if (backstoryId) {
    const bs = getBackstoryById(backstoryId).bonusStats;
    raw.damage += bs.damage ?? 0;
    raw.defense += bs.defense ?? 0;
    raw.maxHp += bs.maxHp ?? 0;
    raw.maxFatigue += bs.maxFatigue ?? 0;
    raw.critChance += bs.critChance ?? 0;
    raw.strength += bs.strength ?? 0;
    raw.agility += bs.agility ?? 0;
    raw.intellect += bs.intellect ?? 0;
    raw.charisma += bs.charisma ?? 0;
  }

  for (const item of equipped) {
    raw.damage += item.stats.damage ?? 0;
    raw.defense += item.stats.defense ?? 0;
    raw.maxHp += item.stats.maxHp ?? 0;
    raw.maxFatigue += item.stats.maxFatigue ?? 0;
    raw.critChance += item.stats.critChance ?? 0;
    raw.strength += item.stats.strength ?? 0;
    raw.agility += item.stats.agility ?? 0;
    raw.intellect += item.stats.intellect ?? 0;
    raw.charisma += item.stats.charisma ?? 0;
  }

  const b = classInfo.bonuses;
  const talismanBonus =
    heldTalismanIds && heldTalismanIds.length > 0 ? sumTalismanBonuses(heldTalismanIds) : null;
  const critCap = heldTalismanIds && heldTalismanIds.length > 0 ? 85 : 75;

  const stats: RpgStatsBlock = {
    damage: Math.round(raw.damage * (1 + (b.damagePct ?? 0) / 100)) + (talismanBonus?.damage ?? 0),
    defense:
      Math.round(raw.defense * (1 + (b.defensePct ?? 0) / 100)) + (talismanBonus?.defense ?? 0),
    maxHp: Math.round(raw.maxHp * (1 + (b.maxHpPct ?? 0) / 100)) + (talismanBonus?.maxHp ?? 0),
    maxFatigue: Math.max(1, Math.round(raw.maxFatigue + (talismanBonus?.maxFatigue ?? 0))),
    critChance: Math.min(
      critCap,
      Math.round(raw.critChance + (b.critChanceFlat ?? 0) + (talismanBonus?.critChance ?? 0))
    ),
    strength:
      Math.round(raw.strength * (1 + (b.strengthPct ?? 0) / 100)) + (talismanBonus?.strength ?? 0),
    agility:
      Math.round(raw.agility * (1 + (b.agilityPct ?? 0) / 100)) + (talismanBonus?.agility ?? 0),
    intellect:
      Math.round(raw.intellect * (1 + (b.intellectPct ?? 0) / 100)) +
      (talismanBonus?.intellect ?? 0),
    charisma:
      Math.round(raw.charisma * (1 + (b.charismaPct ?? 0) / 100)) + (talismanBonus?.charisma ?? 0),
  };

  return { classInfo, stats };
}
