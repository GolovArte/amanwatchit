import type { RpgStatsBlock, RpgTalismanDefinition, RpgTalismanId } from '../types/idleRpg.ts';

/**
 * Twelve Ancient Zodiac Seals ("Двенадцать Печатей Зверя") scattered across Eldoria.
 * Holding a talisman empowers the hero with substantial combat & skill-check stat bonuses
 * until it is safely vaulted at the end of its delivery quest — and all 12 unite for the finale.
 */
export const RPG_TALISMAN_LIST: readonly RpgTalismanDefinition[] = [
  {
    id: 'rooster',
    order: 1,
    name: 'Печать Петуха',
    animal: 'Петух',
    powerName: 'Сила Левитации',
    accentHex: '#FACC15',
    buffSummary: '+12 Урон · +10 Лов · +12% Крит',
    lore: 'Восьмиугольный камень, позволяющий парить в воздухе над капканами, грязью и чужим раздражением.',
    stats: { damage: 12, agility: 10, critChance: 12 },
  },
  {
    id: 'ox',
    order: 2,
    name: 'Печать Быка',
    animal: 'Бык',
    powerName: 'Сила Титана',
    accentHex: '#FB923C',
    buffSummary: '+18 Урон · +14 Сил · +45 HP · +25 Уст',
    lore: 'Наделяет владельца невероятной физической мощью. Побочный эффект: непреодолимое желание сгибать подковы на спор.',
    stats: { damage: 18, strength: 14, maxHp: 45, maxFatigue: 25 },
  },
  {
    id: 'snake',
    order: 3,
    name: 'Печать Змеи',
    animal: 'Змея',
    powerName: 'Покров Невидимости',
    accentHex: '#4ADE80',
    buffSummary: '+10 Защ · +12 Лов · +14% Крит',
    lore: 'Скрывает носителя от глаз врагов, стражи и кредиторов. Тень исчезает вместе с сапогами.',
    stats: { defense: 10, agility: 12, critChance: 14 },
  },
  {
    id: 'rabbit',
    order: 4,
    name: 'Печать Кролика',
    animal: 'Кролик',
    powerName: 'Вихревой Рывок',
    accentHex: '#38BDF8',
    buffSummary: '+16 Урон · +18 Лов · +12% Крит · +20 Уст',
    lore: 'Ускоряет движения до размытого силуэта — противник слышит свист ветра уже после того, как получил тумак.',
    stats: { damage: 16, agility: 18, critChance: 12, maxFatigue: 20 },
  },
  {
    id: 'sheep',
    order: 5,
    name: 'Печать Овцы',
    animal: 'Овца',
    powerName: 'Астральный Шаг',
    accentHex: '#C084FC',
    buffSummary: '+15 Инт · +14 Хар · +35 HP',
    lore: 'Отделяет дух от тела, открывая тайны снов и чужих планов. Главное — не забыть дорогу обратно в собственную броню.',
    stats: { intellect: 15, charisma: 14, maxHp: 35 },
  },
  {
    id: 'dragon',
    order: 6,
    name: 'Печать Дракона',
    animal: 'Дракон',
    powerName: 'Взрывное Пламя',
    accentHex: '#EF4444',
    buffSummary: '+26 Урон · +12 Инт · +10% Крит',
    lore: 'Выпускает сгустки древнего огня из ладони. Строго запрещено использовать для разогрева похлёбки в таверне.',
    stats: { damage: 26, intellect: 12, critChance: 10 },
  },
  {
    id: 'rat',
    order: 7,
    name: 'Печать Крысы',
    animal: 'Крыса',
    powerName: 'Дар Оживления',
    accentHex: '#A78BFA',
    buffSummary: '+14 Урон · +14 Инт · +12 Хар · +40 HP',
    lore: 'Вдыхает искру жизни в неодушевлённые вещи — от каменных истуканов до сапог, которые начинают жаловаться на мозоли.',
    stats: { damage: 14, intellect: 14, charisma: 12, maxHp: 40 },
  },
  {
    id: 'pig',
    order: 8,
    name: 'Печать Кабана',
    animal: 'Кабан',
    powerName: 'Тепловые Лучи',
    accentHex: '#F97316',
    buffSummary: '+22 Урон · +10 Сил · +14% Крит',
    lore: 'Прожигает препятствия огненными лучами из глаз. Удобно и в бою, и когда нужно срочно поджарить гренки.',
    stats: { damage: 22, strength: 10, critChance: 14 },
  },
  {
    id: 'horse',
    order: 9,
    name: 'Печать Лошади',
    animal: 'Лошадь',
    powerName: 'Великое Исцеление',
    accentHex: '#34D399',
    buffSummary: '+85 HP · +16 Защ · +10 Хар · +35 Уст',
    lore: 'Мгновенно заживляет раны, снимает порчу и возвращает бодрость даже после бессонной ночи в болотах.',
    stats: { maxHp: 85, defense: 16, charisma: 10, maxFatigue: 35 },
  },
  {
    id: 'monkey',
    order: 10,
    name: 'Печать Обезьяны',
    animal: 'Обезьяна',
    powerName: 'Дар Превращения',
    accentHex: '#FBBF24',
    buffSummary: '+14 Лов · +14 Хар · +12 Инт',
    lore: 'Меняет облик владельца или его врагов в мгновение ока. Разбойник в облике гуся сразу теряет боевой задор.',
    stats: { agility: 14, charisma: 14, intellect: 12 },
  },
  {
    id: 'dog',
    order: 11,
    name: 'Печать Собаки',
    animal: 'Собака',
    powerName: 'Несокрушимая Стойкость',
    accentHex: '#60A5FA',
    buffSummary: '+95 HP · +18 Защ · +10 Сил · +30 Уст',
    lore: 'Дарует бессмертную выносливость и убирает хруст в коленях. Удары врагов отскакивают как горох от котла.',
    stats: { maxHp: 95, defense: 18, strength: 10, maxFatigue: 30 },
  },
  {
    id: 'tiger',
    order: 12,
    name: 'Печать Тигра',
    animal: 'Тигр',
    powerName: 'Равновесие Инь и Ян',
    accentHex: '#F472B6',
    buffSummary: '+16 Урон · +14 Защ · +10 Сил/Инт/Хар',
    lore: 'Сливает светлую и тёмную стороны духа в безупречный баланс — ключ, объединяющий силу всех двенадцати печатей.',
    stats: { damage: 16, defense: 14, strength: 10, intellect: 10, charisma: 10 },
  },
];

export const RPG_TALISMAN_IDS: readonly RpgTalismanId[] = RPG_TALISMAN_LIST.map((t) => t.id);

export const RPG_TALISMAN_MAP: Readonly<Record<RpgTalismanId, RpgTalismanDefinition>> =
  Object.fromEntries(RPG_TALISMAN_LIST.map((t) => [t.id, t])) as Record<
    RpgTalismanId,
    RpgTalismanDefinition
  >;

export function isValidTalismanId(value: unknown): value is RpgTalismanId {
  return typeof value === 'string' && Object.hasOwn(RPG_TALISMAN_MAP, value);
}

export function getTalismanById(id: string): RpgTalismanDefinition | undefined {
  return isValidTalismanId(id) ? RPG_TALISMAN_MAP[id] : undefined;
}

export function sumTalismanBonuses(ids: readonly RpgTalismanId[]): RpgStatsBlock {
  const totals: RpgStatsBlock = {
    damage: 0,
    defense: 0,
    maxHp: 0,
    maxFatigue: 0,
    critChance: 0,
    strength: 0,
    agility: 0,
    intellect: 0,
    charisma: 0,
  };
  const seen = new Set<RpgTalismanId>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    const def = RPG_TALISMAN_MAP[id];
    if (!def) continue;
    seen.add(id);
    totals.damage += def.stats.damage ?? 0;
    totals.defense += def.stats.defense ?? 0;
    totals.maxHp += def.stats.maxHp ?? 0;
    totals.maxFatigue += def.stats.maxFatigue ?? 0;
    totals.critChance += def.stats.critChance ?? 0;
    totals.strength += def.stats.strength ?? 0;
    totals.agility += def.stats.agility ?? 0;
    totals.intellect += def.stats.intellect ?? 0;
    totals.charisma += def.stats.charisma ?? 0;
  }
  return totals;
}
