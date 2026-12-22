import type { EquipmentClassTag, RpgClassId } from '../types/idleRpg.ts';
import type { CombatSfxKind } from './soundEffects.ts';

/**
 * Combat taxonomy in Eldoria:
 * - 'raid': existing automated battle mode on hostile locations
 * - 'skirmish': new turn-based tactical combat mode (up to 3 rounds, up to 4 enemies per round)
 */
export type RpgBattleType = 'raid' | 'skirmish';

export type SkirmishSkillCategory = 'attack' | 'defense';

/**
 * Origin of a skirmish skill:
 * - 'universal': available to all classes regardless of hero level or equipped gear
 * - 'class': unlocked by a specific RpgClassId (for future expansion)
 * - 'item': granted by an equipped item template or tag (for future expansion)
 * - 'level': unlocked upon reaching a hero level threshold (for future expansion)
 */
export type SkirmishSkillSource = 'universal' | 'class' | 'item' | 'level';

/**
 * Power calculation mode:
 * - 'flat': independent of hero level and equipment stats (all universal base skills)
 * - 'scaled': scales with hero/unit stats and gear (ready for future class & item skills)
 */
export type SkirmishSkillScalingMode = 'flat' | 'scaled';

export type SkirmishSkillTargeting = 'single_enemy' | 'all_enemies' | 'self';

export type SkirmishTypingTier = 'short' | 'medium' | 'phrase' | 'long_phrase';

export type SkirmishDebuffId = 'weakened' | 'disoriented' | 'fatigued';

export interface SkirmishDebuffMeta {
  id: SkirmishDebuffId;
  name: string;
  shortLabel: string;
  description: string;
  defaultDuration: number;
}

export const SKIRMISH_DEBUFF_CATALOG: Readonly<Record<SkirmishDebuffId, SkirmishDebuffMeta>> = {
  weakened: {
    id: 'weakened',
    name: 'Ослабление',
    shortLabel: 'Осл.',
    description: 'Эффективность всех умений атаки и защиты снижена на 25%.',
    defaultDuration: 2,
  },
  disoriented: {
    id: 'disoriented',
    name: 'Дезориентация',
    shortLabel: 'Дезор.',
    description: 'Слова для ввода длиннее на ступень, время -25% (у врагов выше шанс провала).',
    defaultDuration: 2,
  },
  fatigued: {
    id: 'fatigued',
    name: 'Изнурение',
    shortLabel: 'Изнур.',
    description: 'Расход усталости на все боевые умения увеличен на 40%.',
    defaultDuration: 2,
  },
};

export const SKIRMISH_DEBUFF_IDS: readonly SkirmishDebuffId[] = [
  'weakened',
  'disoriented',
  'fatigued',
];

export type SkirmishBuffId = 'empowered' | 'focused' | 'enduring';

export interface SkirmishBuffMeta {
  id: SkirmishBuffId;
  name: string;
  shortLabel: string;
  description: string;
  defaultDuration: number;
}

export const SKIRMISH_BUFF_CATALOG: Readonly<Record<SkirmishBuffId, SkirmishBuffMeta>> = {
  empowered: {
    id: 'empowered',
    name: 'Усиление',
    shortLabel: 'Усил.',
    description: 'Эффективность всех умений атаки и защиты повышена на 25%.',
    defaultDuration: 3,
  },
  focused: {
    id: 'focused',
    name: 'Ясный ум',
    shortLabel: 'Фокус',
    description: 'Время на ввод слов +25% и иммунитет к Дезориентации.',
    defaultDuration: 3,
  },
  enduring: {
    id: 'enduring',
    name: 'Второе дыхание',
    shortLabel: 'Вынос.',
    description: 'Расход усталости на все боевые умения снижен на 30%.',
    defaultDuration: 3,
  },
};

export const SKIRMISH_BUFF_IDS: readonly SkirmishBuffId[] = [
  'empowered',
  'focused',
  'enduring',
];

/**
 * Penalty applied when the player makes a typo (strict mode) or runs out of time.
 * Effectiveness drops by 70%, executing at 30% power.
 */
export const SKIRMISH_TYPING_FAIL_PENALTY = 0.7;
export const SKIRMISH_FAILED_EFFECTIVENESS = 0.3;

/**
 * When a unit's fatigue reaches this ratio of maxFatigue (70%) or no active skill is affordable,
 * the conditional «Пропустить ход» breather skill appears in both attack and defense menus.
 */
export const SKIRMISH_SKIP_TURN_FATIGUE_THRESHOLD = 0.7;
export const SKIRMISH_SKIP_TURN_RELIEF_PCT = 0.3;

/**
 * Penalty applied when a character is too exhausted to perform any active skill (can only skip turn):
 * takes +35% damage and +30% higher chance to receive a negative status effect.
 */
export const SKIRMISH_EXHAUSTED_DAMAGE_TAKEN_MULT = 1.35;
export const SKIRMISH_EXHAUSTED_DEBUFF_BONUS_PCT = 30;

export const SKIRMISH_SKIP_TURN_SKILL_ID = 'base_skip_turn';
export const SKIRMISH_SKIP_DEFENSE_SKILL_ID = 'base_skip_defense';

export const SKIRMISH_SKIP_TURN_SKILL: SkirmishSkillDefinition = {
  id: SKIRMISH_SKIP_TURN_SKILL_ID,
  name: 'Пропустить ход',
  shortDescription: 'Короткая передышка вместо атаки: сбрасывает 30% усталости и ускоряет восстановление навыков.',
  category: 'attack',
  source: 'universal',
  scalingMode: 'flat',
  targeting: 'self',
  typingTier: 'short',
  timerMs: 0,
  fatigueCost: 0,
  cooldownTurns: 0,
  statTag: '-30% уст.',
  sfxKind: 'parry_shield',
  vfxHint: 'stance',
  effect: {},
};

export const SKIRMISH_SKIP_DEFENSE_SKILL: SkirmishSkillDefinition = {
  id: SKIRMISH_SKIP_DEFENSE_SKILL_ID,
  name: 'Пропустить ход',
  shortDescription:
    'Отказаться от защиты ради передышки: вы примете удар без блока, но сбросите 30% усталости и ускорите КД.',
  category: 'defense',
  source: 'universal',
  scalingMode: 'flat',
  targeting: 'self',
  typingTier: 'short',
  timerMs: 0,
  fatigueCost: 0,
  cooldownTurns: 0,
  statTag: '-30% уст. · без блока',
  sfxKind: 'parry_shield',
  vfxHint: 'stance',
  effect: {},
};

export interface SkirmishSkillUnlockCriteria {
  classIds?: readonly RpgClassId[];
  minLevel?: number;
  requiredItemIds?: readonly string[];
  requiredItemTags?: readonly EquipmentClassTag[];
}

export interface SkirmishSkillStatScaling {
  damageRatio?: number;
  defenseRatio?: number;
  strengthRatio?: number;
  agilityRatio?: number;
  intellectRatio?: number;
}

export interface SkirmishSkillEffectProfile {
  /** Base flat damage (used by attack skills). */
  flatDamage?: number;
  /** Fraction of enemy defense ignored (0..1). */
  armorPenetrationPct?: number;
  /** Splash flat damage dealt to all OTHER living enemies (for sweeping attacks). */
  splashFlatDamage?: number;
  /** Fatigue inflicted on the primary target when this attack connects. */
  targetFatigueDamage?: number;
  /** Fatigue inflicted on splash targets (for sweeping attacks). */
  splashFatigueDamage?: number;
  /** Base chance (0..100) to inflict a random negative status effect on a successful hit. */
  debuffChancePct?: number;
  /** Percentage of incoming damage mitigated (0..100, used by defense skills). */
  damageReductionPct?: number;
  /** Chance to fully dodge an incoming attack (0..100, used by defense skills). */
  dodgeChancePct?: number;
  /** Fallback damage reduction if dodge fails (0..100). */
  dodgeFallbackReductionPct?: number;
  /** Flat counter-attack damage returned to the attacking enemy. */
  counterFlatDamage?: number;
  /** Flat HP restored to the defending unit after resolving the enemy hit. */
  selfHealFlat?: number;
  /** Optional stat scaling hooks for future class/item/level-dependent skills. */
  statScaling?: SkirmishSkillStatScaling;
}

export interface SkirmishSkillDefinition {
  id: string;
  name: string;
  shortDescription: string;
  category: SkirmishSkillCategory;
  source: SkirmishSkillSource;
  scalingMode: SkirmishSkillScalingMode;
  targeting: SkirmishSkillTargeting;
  typingTier: SkirmishTypingTier;
  /** Typing countdown duration in milliseconds. */
  timerMs: number;
  /** Fatigue accumulated by the player/companion when using this skill (higher for stronger skills). */
  fatigueCost: number;
  /** Number of subsequent turns of the same category this skill stays on cooldown (0 = always ready). */
  cooldownTurns: number;
  /** Compact tactical readout displayed on the skill button (no decorative pills). */
  statTag: string;
  /** SFX played when the skill resolves. */
  sfxKind: CombatSfxKind;
  /** Visual effect hint for arena animations. */
  vfxHint: 'slash' | 'heavy' | 'pierce' | 'sweep' | 'guard' | 'dodge' | 'parry' | 'stance';
  /** Unlock criteria checked by resolveUnitSkirmishSkills (omitted for universal base skills). */
  unlockCriteria?: SkirmishSkillUnlockCriteria;
  effect: SkirmishSkillEffectProfile;
}

/**
 * Context passed to the skill resolver for any player-controlled unit (hero or companion).
 * Passing class, level, and equipped gear makes future class/item skill unlocks drop-in.
 */
export interface SkirmishSkillUnitContext {
  classId: RpgClassId;
  level: number;
  equippedItemIds: readonly string[];
  equippedItemTags: readonly EquipmentClassTag[];
}

/**
 * Universal base Attack & Defense skills shared by ALL classes.
 * Strictly independent of hero level and equipped gear (scalingMode: 'flat').
 * Stronger skills accumulate more fatigue and impose longer turn cooldowns.
 */
export const SKIRMISH_UNIVERSAL_SKILLS: readonly SkirmishSkillDefinition[] = [
  // ---- ATTACK SKILLS ----
  {
    id: 'base_quick_strike',
    name: 'Быстрый выпад',
    shortDescription: 'Точный базовый удар. Низкий расход сил и умеренное давление усталостью.',
    category: 'attack',
    source: 'universal',
    scalingMode: 'flat',
    targeting: 'single_enemy',
    typingTier: 'short',
    timerMs: 5400,
    fatigueCost: 6,
    cooldownTurns: 0,
    statTag: '24 ур. · +10 уст. цели',
    sfxKind: 'sword_slash',
    vfxHint: 'slash',
    effect: {
      flatDamage: 24,
      armorPenetrationPct: 0.15,
      targetFatigueDamage: 10,
      debuffChancePct: 20,
    },
  },
  {
    id: 'base_piercing_thrust',
    name: 'Пробивающий выпад',
    shortDescription: 'Изнуряющий удар сквозь 65% брони: сильно утомляет цель и часто вешает эффект.',
    category: 'attack',
    source: 'universal',
    scalingMode: 'flat',
    targeting: 'single_enemy',
    typingTier: 'medium',
    timerMs: 6400,
    fatigueCost: 12,
    cooldownTurns: 1,
    statTag: '26 ур. · +24 уст. цели',
    sfxKind: 'dagger_flurry',
    vfxHint: 'pierce',
    effect: {
      flatDamage: 26,
      armorPenetrationPct: 0.65,
      targetFatigueDamage: 24,
      debuffChancePct: 34,
    },
  },
  {
    id: 'base_heavy_blow',
    name: 'Сокрушительный удар',
    shortDescription: 'Максимальный урон по одной цели. Идеален для добивания измотанных врагов.',
    category: 'attack',
    source: 'universal',
    scalingMode: 'flat',
    targeting: 'single_enemy',
    typingTier: 'phrase',
    timerMs: 7600,
    fatigueCost: 18,
    cooldownTurns: 2,
    statTag: '46 ур. · +12 уст. цели',
    sfxKind: 'axe_cleave',
    vfxHint: 'heavy',
    effect: {
      flatDamage: 46,
      armorPenetrationPct: 0.2,
      targetFatigueDamage: 12,
      debuffChancePct: 28,
    },
  },
  {
    id: 'base_sweeping_slash',
    name: 'Рассекающий взмах',
    shortDescription: 'Бьёт цель и задевает весь отряд, одновременно накапливая усталость у всех врагов.',
    category: 'attack',
    source: 'universal',
    scalingMode: 'flat',
    targeting: 'all_enemies',
    typingTier: 'phrase',
    timerMs: 7800,
    fatigueCost: 22,
    cooldownTurns: 3,
    statTag: '22+14 ур. · +18/+12 уст.',
    sfxKind: 'cross_slash',
    vfxHint: 'sweep',
    effect: {
      flatDamage: 22,
      splashFlatDamage: 14,
      targetFatigueDamage: 18,
      splashFatigueDamage: 12,
      armorPenetrationPct: 0.1,
      debuffChancePct: 26,
    },
  },

  // ---- DEFENSE SKILLS ----
  {
    id: 'base_iron_guard',
    name: 'Глухой блок',
    shortDescription: 'Надёжно гасит 65% входящего урона. Всегда доступен.',
    category: 'defense',
    source: 'universal',
    scalingMode: 'flat',
    targeting: 'self',
    typingTier: 'short',
    timerMs: 5400,
    fatigueCost: 5,
    cooldownTurns: 0,
    statTag: '-65% ур.',
    sfxKind: 'parry_shield',
    vfxHint: 'guard',
    effect: {
      damageReductionPct: 65,
    },
  },
  {
    id: 'base_sidestep',
    name: 'Уклонение',
    shortDescription: '85% шанс полностью уйти от удара (иначе -35% урона).',
    category: 'defense',
    source: 'universal',
    scalingMode: 'flat',
    targeting: 'self',
    typingTier: 'medium',
    timerMs: 6200,
    fatigueCost: 11,
    cooldownTurns: 1,
    statTag: '85% уклон.',
    sfxKind: 'dagger_flurry',
    vfxHint: 'dodge',
    effect: {
      dodgeChancePct: 85,
      dodgeFallbackReductionPct: 35,
    },
  },
  {
    id: 'base_steadfast_stance',
    name: 'Стойка выдержки',
    shortDescription: 'Снижает урон на 40% и восстанавливает 14 HP после удара.',
    category: 'defense',
    source: 'universal',
    scalingMode: 'flat',
    targeting: 'self',
    typingTier: 'medium',
    timerMs: 6500,
    fatigueCost: 14,
    cooldownTurns: 2,
    statTag: '-40% · +14 HP',
    sfxKind: 'parry_shield',
    vfxHint: 'stance',
    effect: {
      damageReductionPct: 40,
      selfHealFlat: 14,
    },
  },
  {
    id: 'base_parry_riposte',
    name: 'Парирование и ответ',
    shortDescription: 'Снижает урон на 45% и наносит врагу 20 ед. ответного урона.',
    category: 'defense',
    source: 'universal',
    scalingMode: 'flat',
    targeting: 'self',
    typingTier: 'phrase',
    timerMs: 7600,
    fatigueCost: 16,
    cooldownTurns: 3,
    statTag: '-45% · ответ 20',
    sfxKind: 'parry_shield',
    vfxHint: 'parry',
    effect: {
      damageReductionPct: 45,
      counterFlatDamage: 20,
    },
  },
];

/**
 * Unique class-specific Skirmish skills granted by Lv 16–100 Weapons (attack) and Chestplates (defense).
 * Each skill uses `scalingMode: 'scaled'` so its power grows naturally with the hero's class stats and gear.
 */
export const SKIRMISH_ITEM_SKILLS: readonly SkirmishSkillDefinition[] = [
  // =========================================================================
  // LEVEL 16–100 WEAPON ATTACK SKILLS (17 unique skills)
  // =========================================================================
  {
    id: 'item_atk_frostbite_cleave',
    name: 'Ледяной Раскол',
    shortDescription:
      'Топор Морозного Раскола (Ур. 16 · Варвар): рубящий удар с обморожением, пробивающий 45% брони и сильно утомляющий цель.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'single_enemy',
    typingTier: 'medium',
    timerMs: 6500,
    fatigueCost: 16,
    cooldownTurns: 2,
    statTag: '34+Сила · пробой 45%',
    sfxKind: 'axe_cleave',
    vfxHint: 'heavy',
    unlockCriteria: {
      requiredItemIds: ['frostbite_waraxe'],
      classIds: ['barbarian'],
    },
    effect: {
      flatDamage: 34,
      armorPenetrationPct: 0.45,
      targetFatigueDamage: 24,
      debuffChancePct: 45,
      statScaling: { damageRatio: 0.25, strengthRatio: 0.65 },
    },
  },
  {
    id: 'item_atk_gale_volley',
    name: 'Шквальный Залп',
    shortDescription:
      'Лук Шквального Ветра (Ур. 18 · Следопыт): веерная очередь стрел, пронзающая цель и накрывающая остальных врагов.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'all_enemies',
    typingTier: 'medium',
    timerMs: 6600,
    fatigueCost: 18,
    cooldownTurns: 2,
    statTag: '28+Лов · веер стрел',
    sfxKind: 'cross_slash',
    vfxHint: 'sweep',
    unlockCriteria: {
      requiredItemIds: ['gale_hunter_bow'],
      classIds: ['ranger'],
    },
    effect: {
      flatDamage: 28,
      splashFlatDamage: 18,
      armorPenetrationPct: 0.35,
      targetFatigueDamage: 16,
      splashFatigueDamage: 12,
      debuffChancePct: 36,
      statScaling: { damageRatio: 0.22, agilityRatio: 0.65 },
    },
  },
  {
    id: 'item_atk_soul_reap',
    name: 'Жатва Душ',
    shortDescription:
      'Скипетр Зова Глубин (Ур. 20 · Некромант): тёмный жнец пробивает 55% брони, выжигая силы и накладывая проклятие.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'single_enemy',
    typingTier: 'medium',
    timerMs: 6600,
    fatigueCost: 17,
    cooldownTurns: 2,
    statTag: '36+Инт · +28 уст. цели',
    sfxKind: 'dagger_flurry',
    vfxHint: 'pierce',
    unlockCriteria: {
      requiredItemIds: ['gravecaller_scepter'],
      classIds: ['necromancer'],
    },
    effect: {
      flatDamage: 36,
      armorPenetrationPct: 0.55,
      targetFatigueDamage: 28,
      debuffChancePct: 55,
      statScaling: { damageRatio: 0.24, intellectRatio: 0.7 },
    },
  },
  {
    id: 'item_atk_mirage_dance',
    name: 'Танец Миража',
    shortDescription:
      'Парные клинки Миража (Ур. 22 · Разбойник): серия фантомных уколов сквозь 75% брони с высоким шансом дезориентации.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'single_enemy',
    typingTier: 'medium',
    timerMs: 6400,
    fatigueCost: 15,
    cooldownTurns: 2,
    statTag: '35+Лов · пробой 75%',
    sfxKind: 'dagger_flurry',
    vfxHint: 'pierce',
    unlockCriteria: {
      requiredItemIds: ['mirage_stiletto_pair'],
      classIds: ['rogue'],
    },
    effect: {
      flatDamage: 35,
      armorPenetrationPct: 0.75,
      targetFatigueDamage: 22,
      debuffChancePct: 52,
      statScaling: { damageRatio: 0.25, agilityRatio: 0.75 },
    },
  },
  {
    id: 'item_atk_sunforge_cleave',
    name: 'Рассечение Горна',
    shortDescription:
      'Клеймор Солнечной Кузни (Ур. 25 · Воин): раскалённая дуга двуручника сокрушает главную цель и обжигает строй врагов.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'all_enemies',
    typingTier: 'phrase',
    timerMs: 7600,
    fatigueCost: 20,
    cooldownTurns: 2,
    statTag: '40+Сила · дуга урона',
    sfxKind: 'axe_cleave',
    vfxHint: 'sweep',
    unlockCriteria: {
      requiredItemIds: ['sunforge_claymore'],
      classIds: ['warrior'],
    },
    effect: {
      flatDamage: 40,
      splashFlatDamage: 22,
      armorPenetrationPct: 0.4,
      targetFatigueDamage: 22,
      splashFatigueDamage: 14,
      debuffChancePct: 40,
      statScaling: { damageRatio: 0.28, strengthRatio: 0.7 },
    },
  },
  {
    id: 'item_atk_astral_lance',
    name: 'Астральное Копьё',
    shortDescription:
      'Посох Астрального Копья (Ур. 28 · Маг): концентрированный луч чистой арканы, игнорирующий 80% вражеской брони.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'single_enemy',
    typingTier: 'phrase',
    timerMs: 7500,
    fatigueCost: 19,
    cooldownTurns: 2,
    statTag: '46+Инт · пробой 80%',
    sfxKind: 'sword_slash',
    vfxHint: 'pierce',
    unlockCriteria: {
      requiredItemIds: ['astral_lance_staff'],
      classIds: ['mage'],
    },
    effect: {
      flatDamage: 46,
      armorPenetrationPct: 0.8,
      targetFatigueDamage: 20,
      debuffChancePct: 45,
      statScaling: { damageRatio: 0.28, intellectRatio: 0.8 },
    },
  },
  {
    id: 'item_atk_wayfarer_strike',
    name: 'Удар Странника',
    shortDescription:
      'Алебарда Вольного Странника (Ур. 30 · Странник): универсальный выпад с перехватом, бьющий весь строй и сбивающий ритм врагов.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'all_enemies',
    typingTier: 'phrase',
    timerMs: 7400,
    fatigueCost: 18,
    cooldownTurns: 2,
    statTag: '38+статы · по строю',
    sfxKind: 'cross_slash',
    vfxHint: 'sweep',
    unlockCriteria: {
      requiredItemIds: ['pilgrim_wayfarer_halberd'],
      classIds: ['wanderer'],
    },
    effect: {
      flatDamage: 38,
      splashFlatDamage: 24,
      armorPenetrationPct: 0.45,
      targetFatigueDamage: 24,
      splashFatigueDamage: 16,
      debuffChancePct: 48,
      statScaling: { damageRatio: 0.26, strengthRatio: 0.45, agilityRatio: 0.45 },
    },
  },
  {
    id: 'item_atk_dawn_smite',
    name: 'Кара Рассвета',
    shortDescription:
      'Клинок Возмездия Рассвета (Ур. 33 · Паладин): нисходящий удар солнечного света, сокрушающий броню и подавляющий врага.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'single_enemy',
    typingTier: 'phrase',
    timerMs: 7600,
    fatigueCost: 20,
    cooldownTurns: 2,
    statTag: '50+Сила · +30 уст.',
    sfxKind: 'sword_slash',
    vfxHint: 'heavy',
    unlockCriteria: {
      requiredItemIds: ['sanctified_avenging_blade'],
      classIds: ['paladin'],
    },
    effect: {
      flatDamage: 50,
      armorPenetrationPct: 0.55,
      targetFatigueDamage: 30,
      debuffChancePct: 58,
      statScaling: { damageRatio: 0.3, strengthRatio: 0.75 },
    },
  },
  {
    id: 'item_atk_bloodmoon_bite',
    name: 'Укус Кровавой Луны',
    shortDescription:
      'Клыки Кровавой Луны (Ур. 36 · Разбойник): двойной выпад в уязвимую точку сквозь 85% брони с мощным ослаблением цели.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'single_enemy',
    typingTier: 'phrase',
    timerMs: 7400,
    fatigueCost: 18,
    cooldownTurns: 2,
    statTag: '54+Лов · пробой 85%',
    sfxKind: 'dagger_flurry',
    vfxHint: 'pierce',
    unlockCriteria: {
      requiredItemIds: ['bloodmoon_twin_fangs'],
      classIds: ['rogue'],
    },
    effect: {
      flatDamage: 54,
      armorPenetrationPct: 0.85,
      targetFatigueDamage: 26,
      debuffChancePct: 62,
      statScaling: { damageRatio: 0.3, agilityRatio: 0.85 },
    },
  },
  {
    id: 'item_atk_titan_sunder',
    name: 'Раскол Титана',
    shortDescription:
      'Секира Раскола Титанов (Ур. 40 · Варвар): чудовищный вертикальный удар, разламывающий щиты и ошеломляющий соседа.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'all_enemies',
    typingTier: 'phrase',
    timerMs: 7800,
    fatigueCost: 23,
    cooldownTurns: 3,
    statTag: '62+Сила · сокрушение',
    sfxKind: 'axe_cleave',
    vfxHint: 'heavy',
    unlockCriteria: {
      requiredItemIds: ['titanbreaker_battleaxe'],
      classIds: ['barbarian'],
    },
    effect: {
      flatDamage: 62,
      splashFlatDamage: 28,
      armorPenetrationPct: 0.5,
      targetFatigueDamage: 28,
      splashFatigueDamage: 16,
      debuffChancePct: 50,
      statScaling: { damageRatio: 0.34, strengthRatio: 0.85 },
    },
  },
  {
    id: 'item_atk_eclipse_arrow',
    name: 'Стрела Затмения',
    shortDescription:
      'Великий лук Затмения (Ур. 44 · Следопыт): прицельный выстрел сквозь 90% брони, срывающий вражескую концентрацию.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'single_enemy',
    typingTier: 'phrase',
    timerMs: 7400,
    fatigueCost: 19,
    cooldownTurns: 2,
    statTag: '60+Лов · пробой 90%',
    sfxKind: 'sword_slash',
    vfxHint: 'pierce',
    unlockCriteria: {
      requiredItemIds: ['eclipse_longbow'],
      classIds: ['ranger'],
    },
    effect: {
      flatDamage: 60,
      armorPenetrationPct: 0.9,
      targetFatigueDamage: 26,
      debuffChancePct: 58,
      statScaling: { damageRatio: 0.32, agilityRatio: 0.9 },
    },
  },
  {
    id: 'item_atk_oblivion_scythe',
    name: 'Коса Забвения',
    shortDescription:
      'Посох-Коса Забвения (Ур. 48 · Некромант): дуга загробного холода накрывает всех врагов и резко истощает их силы.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'all_enemies',
    typingTier: 'phrase',
    timerMs: 7800,
    fatigueCost: 22,
    cooldownTurns: 3,
    statTag: '54+Инт · массовое истощ.',
    sfxKind: 'cross_slash',
    vfxHint: 'sweep',
    unlockCriteria: {
      requiredItemIds: ['soulrender_scythe_staff'],
      classIds: ['necromancer'],
    },
    effect: {
      flatDamage: 54,
      splashFlatDamage: 34,
      armorPenetrationPct: 0.6,
      targetFatigueDamage: 30,
      splashFatigueDamage: 20,
      debuffChancePct: 62,
      statScaling: { damageRatio: 0.32, intellectRatio: 0.85 },
    },
  },
  {
    id: 'item_atk_dragonbane_thrust',
    name: 'Драконобойный Выпад',
    shortDescription:
      'Имперский Драконобой (Ур. 55 · Воин): пронзающий таранный выпад, пробивающий 75% любой чешуи и лат.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'single_enemy',
    typingTier: 'phrase',
    timerMs: 7600,
    fatigueCost: 21,
    cooldownTurns: 2,
    statTag: '72+Сила · пробой 75%',
    sfxKind: 'sword_slash',
    vfxHint: 'heavy',
    unlockCriteria: {
      requiredItemIds: ['imperial_dragonbane_sword'],
      classIds: ['warrior'],
    },
    effect: {
      flatDamage: 72,
      armorPenetrationPct: 0.75,
      targetFatigueDamage: 30,
      debuffChancePct: 55,
      statScaling: { damageRatio: 0.36, strengthRatio: 0.9 },
    },
  },
  {
    id: 'item_atk_solaris_flare',
    name: 'Вспышка Соляриса',
    shortDescription:
      'Архипосох Соляриса (Ур. 60 · Маг): ослепляющий взрыв солнечной арканы по всему вражескому отряду.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'all_enemies',
    typingTier: 'long_phrase',
    timerMs: 8400,
    fatigueCost: 24,
    cooldownTurns: 3,
    statTag: '68+Инт · вспышка по всем',
    sfxKind: 'cross_slash',
    vfxHint: 'sweep',
    unlockCriteria: {
      requiredItemIds: ['solaris_archstaff'],
      classIds: ['mage'],
    },
    effect: {
      flatDamage: 68,
      splashFlatDamage: 42,
      armorPenetrationPct: 0.65,
      targetFatigueDamage: 26,
      splashFatigueDamage: 18,
      debuffChancePct: 60,
      statScaling: { damageRatio: 0.36, intellectRatio: 0.95 },
    },
  },
  {
    id: 'item_atk_phantom_vortex',
    name: 'Вихрь Призрака',
    shortDescription:
      'Парные клинки Вихря Призрака (Ур. 65 · Разбойник): стремительный росчерк по всем врагам, игнорирующий 75% защиты.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'all_enemies',
    typingTier: 'phrase',
    timerMs: 7600,
    fatigueCost: 21,
    cooldownTurns: 3,
    statTag: '66+Лов · вихрь сквозь броню',
    sfxKind: 'dagger_flurry',
    vfxHint: 'sweep',
    unlockCriteria: {
      requiredItemIds: ['phantom_eclipse_daggers'],
      classIds: ['rogue'],
    },
    effect: {
      flatDamage: 66,
      splashFlatDamage: 40,
      armorPenetrationPct: 0.75,
      targetFatigueDamage: 26,
      splashFatigueDamage: 18,
      debuffChancePct: 64,
      statScaling: { damageRatio: 0.36, agilityRatio: 0.95 },
    },
  },
  {
    id: 'item_atk_earthshatter',
    name: 'Сотрясение Земли',
    shortDescription:
      'Великая секира Сотрясателя (Ур. 70 · Варвар): удар колосса раскалывает землю под всем вражеским строем.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'all_enemies',
    typingTier: 'long_phrase',
    timerMs: 8500,
    fatigueCost: 25,
    cooldownTurns: 3,
    statTag: '80+Сила · обвал строя',
    sfxKind: 'axe_cleave',
    vfxHint: 'heavy',
    unlockCriteria: {
      requiredItemIds: ['worldbreaker_greataxe'],
      classIds: ['barbarian'],
    },
    effect: {
      flatDamage: 80,
      splashFlatDamage: 46,
      armorPenetrationPct: 0.6,
      targetFatigueDamage: 34,
      splashFatigueDamage: 22,
      debuffChancePct: 60,
      statScaling: { damageRatio: 0.4, strengthRatio: 1.0 },
    },
  },
  {
    id: 'item_atk_starfall_barrage',
    name: 'Звездопад',
    shortDescription:
      'Звёздный лук Небопада (Ур. 75 · Следопыт): ливень световых стрел с небес, пронзающих 80% брони всех врагов.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'all_enemies',
    typingTier: 'long_phrase',
    timerMs: 8400,
    fatigueCost: 24,
    cooldownTurns: 3,
    statTag: '76+Лов · ливень стрел',
    sfxKind: 'cross_slash',
    vfxHint: 'sweep',
    unlockCriteria: {
      requiredItemIds: ['skyfall_starbow'],
      classIds: ['ranger'],
    },
    effect: {
      flatDamage: 76,
      splashFlatDamage: 48,
      armorPenetrationPct: 0.8,
      targetFatigueDamage: 28,
      splashFatigueDamage: 20,
      debuffChancePct: 62,
      statScaling: { damageRatio: 0.4, agilityRatio: 1.0 },
    },
  },
  {
    id: 'item_atk_judgement_of_light',
    name: 'Суд Света',
    shortDescription:
      'Двуручник Суда Света (Ур. 80 · Паладин): ослепительный приговор небес с сокрушительным уроном и истощением врага.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'single_enemy',
    typingTier: 'long_phrase',
    timerMs: 8400,
    fatigueCost: 24,
    cooldownTurns: 3,
    statTag: '92+Сила · +38 уст.',
    sfxKind: 'sword_slash',
    vfxHint: 'heavy',
    unlockCriteria: {
      requiredItemIds: ['judgement_of_dawn_greatsword'],
      classIds: ['paladin'],
    },
    effect: {
      flatDamage: 92,
      armorPenetrationPct: 0.75,
      targetFatigueDamage: 38,
      debuffChancePct: 70,
      statScaling: { damageRatio: 0.42, strengthRatio: 1.05 },
    },
  },
  {
    id: 'item_atk_primordial_cataclysm',
    name: 'Первородный Катаклизм',
    shortDescription:
      'Посох Первородного Истока (Ур. 90 · Маг / Некромант): высвобождает бурю первородной магии по всем целям.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'all_enemies',
    typingTier: 'long_phrase',
    timerMs: 8600,
    fatigueCost: 26,
    cooldownTurns: 3,
    statTag: '96+Инт · катаклизм',
    sfxKind: 'cross_slash',
    vfxHint: 'sweep',
    unlockCriteria: {
      requiredItemIds: ['eldoria_primordial_staff'],
      classIds: ['mage', 'necromancer'],
    },
    effect: {
      flatDamage: 96,
      splashFlatDamage: 62,
      armorPenetrationPct: 0.8,
      targetFatigueDamage: 34,
      splashFatigueDamage: 24,
      debuffChancePct: 72,
      statScaling: { damageRatio: 0.45, intellectRatio: 1.1 },
    },
  },
  {
    id: 'item_atk_dawn_of_eldoria',
    name: 'Рассвет Элдории',
    shortDescription:
      'Клинок Вечной Элдории (Ур. 100 · Все классы): легендарный завершающий удар, пробивающий 90% брони всего вражеского строя.',
    category: 'attack',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'all_enemies',
    typingTier: 'long_phrase',
    timerMs: 8600,
    fatigueCost: 25,
    cooldownTurns: 3,
    statTag: '115+все статы · 90% пробой',
    sfxKind: 'cross_slash',
    vfxHint: 'heavy',
    unlockCriteria: {
      requiredItemIds: ['blade_of_eternal_eldoria'],
    },
    effect: {
      flatDamage: 115,
      splashFlatDamage: 72,
      armorPenetrationPct: 0.9,
      targetFatigueDamage: 36,
      splashFatigueDamage: 24,
      debuffChancePct: 75,
      statScaling: {
        damageRatio: 0.48,
        strengthRatio: 0.45,
        agilityRatio: 0.45,
        intellectRatio: 0.45,
      },
    },
  },

  // =========================================================================
  // LEVEL 16–100 CHESTPLATE DEFENSE SKILLS (15 unique skills)
  // =========================================================================
  {
    id: 'item_def_twilight_wall',
    name: 'Стена Сумерек',
    shortDescription:
      'Латы Сумеречного Рубежа (Ур. 16 · Воин / Паладин): глухой латный заслон гасит 74% урона и возвращает врагу ответный удар.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'medium',
    timerMs: 6500,
    fatigueCost: 14,
    cooldownTurns: 2,
    statTag: '-74% · ответ от Защ',
    sfxKind: 'parry_shield',
    vfxHint: 'guard',
    unlockCriteria: {
      requiredItemIds: ['twilight_ward_plate'],
      classIds: ['warrior', 'paladin'],
    },
    effect: {
      damageReductionPct: 74,
      counterFlatDamage: 22,
      statScaling: { defenseRatio: 0.35, strengthRatio: 0.25 },
    },
  },
  {
    id: 'item_def_whisper_veil',
    name: 'Пелена Шёпота',
    shortDescription:
      'Пелена Лесного Шёпота (Ур. 18 · Разбойник / Следопыт): 90% шанс раствориться от удара и ужалить врага в ответ.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'medium',
    timerMs: 6400,
    fatigueCost: 14,
    cooldownTurns: 2,
    statTag: '90% укл. · ответ от Лов',
    sfxKind: 'dagger_flurry',
    vfxHint: 'dodge',
    unlockCriteria: {
      requiredItemIds: ['shroud_of_whispers'],
      classIds: ['rogue', 'ranger'],
    },
    effect: {
      dodgeChancePct: 90,
      dodgeFallbackReductionPct: 45,
      counterFlatDamage: 18,
      statScaling: { agilityRatio: 0.45 },
    },
  },
  {
    id: 'item_def_dawn_bastion',
    name: 'Оплот Рассвета',
    shortDescription:
      'Кираса Оплота Рассвета (Ур. 20 · Паладин): священная броня поглощает 65% урона и щедро исцеляет героя светом.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'medium',
    timerMs: 6600,
    fatigueCost: 15,
    cooldownTurns: 2,
    statTag: '-65% · +HP от Защ',
    sfxKind: 'parry_shield',
    vfxHint: 'stance',
    unlockCriteria: {
      requiredItemIds: ['dawnbreaker_cuirass'],
      classIds: ['paladin'],
    },
    effect: {
      damageReductionPct: 65,
      selfHealFlat: 26,
      statScaling: { defenseRatio: 0.4, strengthRatio: 0.2 },
    },
  },
  {
    id: 'item_def_frostmane_hide',
    name: 'Шкура Мороза',
    shortDescription:
      'Броня Морозной Гривы (Ур. 22 · Варвар): принимает удар грудью (-58% урона) и отвечает яростным ледяным отпором.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'medium',
    timerMs: 6500,
    fatigueCost: 15,
    cooldownTurns: 2,
    statTag: '-58% · ответ от Силы',
    sfxKind: 'axe_cleave',
    vfxHint: 'parry',
    unlockCriteria: {
      requiredItemIds: ['frostmane_pelt_armor'],
      classIds: ['barbarian'],
    },
    effect: {
      damageReductionPct: 58,
      counterFlatDamage: 30,
      statScaling: { strengthRatio: 0.55, damageRatio: 0.18 },
    },
  },
  {
    id: 'item_def_starlight_shroud',
    name: 'Звёздный Покров',
    shortDescription:
      'Одеяние Звёздного Покрова (Ур. 25 · Маг): арканический барьер гасит 70% урона и возвращает силы с магическим откликом.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'phrase',
    timerMs: 7500,
    fatigueCost: 16,
    cooldownTurns: 2,
    statTag: '-70% · +HP и ответ Инт',
    sfxKind: 'parry_shield',
    vfxHint: 'stance',
    unlockCriteria: {
      requiredItemIds: ['celestial_weaver_robe'],
      classIds: ['mage'],
    },
    effect: {
      damageReductionPct: 70,
      selfHealFlat: 22,
      counterFlatDamage: 22,
      statScaling: { intellectRatio: 0.5 },
    },
  },
  {
    id: 'item_def_necropolis_shroud',
    name: 'Саван Некрополя',
    shortDescription:
      'Саван Владыки Некрополя (Ур. 28 · Некромант): тень поглощает 62% удара, высасывая жизнь врага и исцеляя некроманта.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'phrase',
    timerMs: 7600,
    fatigueCost: 17,
    cooldownTurns: 2,
    statTag: '-62% · вытягивание HP',
    sfxKind: 'dagger_flurry',
    vfxHint: 'stance',
    unlockCriteria: {
      requiredItemIds: ['cryptlord_shroud'],
      classIds: ['necromancer'],
    },
    effect: {
      damageReductionPct: 62,
      selfHealFlat: 28,
      counterFlatDamage: 26,
      statScaling: { intellectRatio: 0.55 },
    },
  },
  {
    id: 'item_def_storm_evasion',
    name: 'Уход в Бурю',
    shortDescription:
      'Нагрудник Грозового Следопыта (Ур. 33 · Следопыт): 92% шанс мгновенного отскока с ответным выстрелом в упор.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'phrase',
    timerMs: 7400,
    fatigueCost: 16,
    cooldownTurns: 2,
    statTag: '92% укл. · выстрел в ответ',
    sfxKind: 'dagger_flurry',
    vfxHint: 'dodge',
    unlockCriteria: {
      requiredItemIds: ['stormhide_tracker_vest'],
      classIds: ['ranger'],
    },
    effect: {
      dodgeChancePct: 92,
      dodgeFallbackReductionPct: 52,
      counterFlatDamage: 28,
      statScaling: { agilityRatio: 0.6 },
    },
  },
  {
    id: 'item_def_iron_retaliation',
    name: 'Железный Отпор',
    shortDescription:
      'Панцирь Багрового Бастиона (Ур. 36 · Воин): несгибаемый блок на 78% и тяжёлый контрудар щитом и плечом.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'phrase',
    timerMs: 7600,
    fatigueCost: 18,
    cooldownTurns: 2,
    statTag: '-78% · мощный ответ',
    sfxKind: 'parry_shield',
    vfxHint: 'parry',
    unlockCriteria: {
      requiredItemIds: ['bloodiron_bastion_plate'],
      classIds: ['warrior'],
    },
    effect: {
      damageReductionPct: 78,
      counterFlatDamage: 38,
      statScaling: { defenseRatio: 0.45, strengthRatio: 0.45 },
    },
  },
  {
    id: 'item_def_aether_mirror',
    name: 'Зеркало Эфира',
    shortDescription:
      'Мантия Зеркального Эфира (Ур. 44 · Маг / Некромант): отражает 75% силы удара обратно в атакующего волной эфира.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'phrase',
    timerMs: 7700,
    fatigueCost: 18,
    cooldownTurns: 3,
    statTag: '-75% · зеркальный ответ',
    sfxKind: 'parry_shield',
    vfxHint: 'parry',
    unlockCriteria: {
      requiredItemIds: ['voidsilk_archmage_mantle'],
      classIds: ['mage', 'necromancer'],
    },
    effect: {
      damageReductionPct: 75,
      counterFlatDamage: 44,
      selfHealFlat: 24,
      statScaling: { intellectRatio: 0.65 },
    },
  },
  {
    id: 'item_def_shadow_roll',
    name: 'Теневой Перекат',
    shortDescription:
      'Доспех Ночной Вуали (Ур. 48 · Разбойник): 93% шанс чистого уклонения и резкий контратакующий полос клинком.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'phrase',
    timerMs: 7400,
    fatigueCost: 17,
    cooldownTurns: 2,
    statTag: '93% укл. · острый ответ',
    sfxKind: 'dagger_flurry',
    vfxHint: 'dodge',
    unlockCriteria: {
      requiredItemIds: ['nightveil_assassin_coat'],
      classIds: ['rogue'],
    },
    effect: {
      dodgeChancePct: 93,
      dodgeFallbackReductionPct: 55,
      counterFlatDamage: 42,
      statScaling: { agilityRatio: 0.7 },
    },
  },
  {
    id: 'item_def_molten_carapace',
    name: 'Панцирь Ярости',
    shortDescription:
      'Доспех Расплавленной Ярости (Ур. 55 · Варвар): раскалённые шипы гасят 66% урона, лечат от боевого пыла и обжигают врага.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'phrase',
    timerMs: 7800,
    fatigueCost: 19,
    cooldownTurns: 3,
    statTag: '-66% · ожог и +HP',
    sfxKind: 'axe_cleave',
    vfxHint: 'parry',
    unlockCriteria: {
      requiredItemIds: ['berserker_molten_harness'],
      classIds: ['barbarian'],
    },
    effect: {
      damageReductionPct: 66,
      counterFlatDamage: 54,
      selfHealFlat: 34,
      statScaling: { strengthRatio: 0.7, defenseRatio: 0.3 },
    },
  },
  {
    id: 'item_def_seraphim_wings',
    name: 'Крылья Серафима',
    shortDescription:
      'Латы Крыльев Серафима (Ур. 60 · Паладин): божественный заслон срезает 80% урона и мощно восстанавливает здоровье.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'long_phrase',
    timerMs: 8400,
    fatigueCost: 20,
    cooldownTurns: 3,
    statTag: '-80% · великое исцел.',
    sfxKind: 'parry_shield',
    vfxHint: 'stance',
    unlockCriteria: {
      requiredItemIds: ['aegis_seraphim_plate'],
      classIds: ['paladin'],
    },
    effect: {
      damageReductionPct: 80,
      selfHealFlat: 62,
      counterFlatDamage: 32,
      statScaling: { defenseRatio: 0.55, strengthRatio: 0.3 },
    },
  },
  {
    id: 'item_def_horizon_stance',
    name: 'Стойка Горизонта',
    shortDescription:
      'Плащ Хранителя Горизонта (Ур. 65 · Странник): сбалансированная стойка ветерана — 76% блок, исцеление и точный ответ.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'long_phrase',
    timerMs: 8300,
    fatigueCost: 19,
    cooldownTurns: 3,
    statTag: '-76% · +HP и ответ',
    sfxKind: 'parry_shield',
    vfxHint: 'stance',
    unlockCriteria: {
      requiredItemIds: ['horizon_nomad_coat'],
      classIds: ['wanderer'],
    },
    effect: {
      damageReductionPct: 76,
      selfHealFlat: 48,
      counterFlatDamage: 48,
      statScaling: { defenseRatio: 0.4, agilityRatio: 0.35, strengthRatio: 0.35 },
    },
  },
  {
    id: 'item_def_immortal_shroud',
    name: 'Покров Бессмертия',
    shortDescription:
      'Одеяние Вечного Покрова (Ур. 80 · Некромант): загробный барьер гасит 78% удара и возвращает здоровье за счёт врага.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'long_phrase',
    timerMs: 8500,
    fatigueCost: 21,
    cooldownTurns: 3,
    statTag: '-78% · жатва HP',
    sfxKind: 'dagger_flurry',
    vfxHint: 'stance',
    unlockCriteria: {
      requiredItemIds: ['lichking_eternal_vestments'],
      classIds: ['necromancer'],
    },
    effect: {
      damageReductionPct: 78,
      selfHealFlat: 68,
      counterFlatDamage: 62,
      statScaling: { intellectRatio: 0.75 },
    },
  },
  {
    id: 'item_def_thousand_shadows',
    name: 'Растворение в Тени',
    shortDescription:
      'Покров Тысячи Теней (Ур. 85 · Разбойник / Следопыт): 95% шанс полного уклонения и сокрушительная контратака из спины.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'long_phrase',
    timerMs: 8300,
    fatigueCost: 20,
    cooldownTurns: 3,
    statTag: '95% укл. · теневой удар',
    sfxKind: 'dagger_flurry',
    vfxHint: 'dodge',
    unlockCriteria: {
      requiredItemIds: ['veil_of_thousand_shadows'],
      classIds: ['rogue', 'ranger'],
    },
    effect: {
      dodgeChancePct: 95,
      dodgeFallbackReductionPct: 68,
      counterFlatDamage: 74,
      statScaling: { agilityRatio: 0.85 },
    },
  },
  {
    id: 'item_def_unbreakable_monolith',
    name: 'Несокрушимый Монолит',
    shortDescription:
      'Монолит Бессмертных Королей (Ур. 95 · Воин / Паладин): верховный щит легенд — 88% блок, мощный отпор и исцеление.',
    category: 'defense',
    source: 'item',
    scalingMode: 'scaled',
    targeting: 'self',
    typingTier: 'long_phrase',
    timerMs: 8600,
    fatigueCost: 22,
    cooldownTurns: 3,
    statTag: '-88% · монолит и ответ',
    sfxKind: 'parry_shield',
    vfxHint: 'guard',
    unlockCriteria: {
      requiredItemIds: ['bulwark_of_immortal_kings'],
      classIds: ['warrior', 'paladin'],
    },
    effect: {
      damageReductionPct: 88,
      selfHealFlat: 75,
      counterFlatDamage: 72,
      statScaling: { defenseRatio: 0.65, strengthRatio: 0.45 },
    },
  },
];

/**
 * Extensible registry for additional runtime-registered skills.
 * Adding new skills requires only appending declarative entries here or calling registerSkirmishSkills().
 */
const registeredExtendedSkills: SkirmishSkillDefinition[] = [];

export function registerSkirmishSkills(skills: readonly SkirmishSkillDefinition[]): void {
  for (const skill of skills) {
    const existingIdx = registeredExtendedSkills.findIndex((s) => s.id === skill.id);
    if (existingIdx >= 0) {
      registeredExtendedSkills[existingIdx] = skill;
    } else {
      registeredExtendedSkills.push(skill);
    }
  }
}

export function getAllSkirmishSkills(): readonly SkirmishSkillDefinition[] {
  return [...SKIRMISH_UNIVERSAL_SKILLS, ...SKIRMISH_ITEM_SKILLS, ...registeredExtendedSkills];
}

export function getSkirmishSkillsGrantedByItem(itemId: string): SkirmishSkillDefinition[] {
  return getAllSkirmishSkills().filter((skill) =>
    skill.unlockCriteria?.requiredItemIds?.includes(itemId)
  );
}

export function matchesSkillUnlockCriteria(
  skill: SkirmishSkillDefinition,
  ctx: SkirmishSkillUnitContext
): boolean {
  if (skill.source === 'universal' && !skill.unlockCriteria) {
    return true;
  }
  const criteria = skill.unlockCriteria;
  if (!criteria) return true;

  if (criteria.minLevel !== undefined && ctx.level < criteria.minLevel) {
    return false;
  }
  if (criteria.classIds && criteria.classIds.length > 0 && !criteria.classIds.includes(ctx.classId)) {
    return false;
  }
  if (
    criteria.requiredItemIds &&
    criteria.requiredItemIds.length > 0 &&
    !criteria.requiredItemIds.some((id) => ctx.equippedItemIds.includes(id))
  ) {
    return false;
  }
  if (
    criteria.requiredItemTags &&
    criteria.requiredItemTags.length > 0 &&
    !criteria.requiredItemTags.some((tag) => ctx.equippedItemTags.includes(tag))
  ) {
    return false;
  }
  return true;
}

const SOURCE_SORT_ORDER: Record<SkirmishSkillSource, number> = {
  universal: 0,
  class: 1,
  level: 2,
  item: 3,
};

/**
 * Resolves all attack and defense skills available to a specific unit in Skirmish combat.
 */
export function resolveUnitSkirmishSkills(ctx: SkirmishSkillUnitContext): {
  attackSkills: SkirmishSkillDefinition[];
  defenseSkills: SkirmishSkillDefinition[];
} {
  const unlocked = getAllSkirmishSkills()
    .filter((skill) => matchesSkillUnlockCriteria(skill, ctx))
    .sort((a, b) => SOURCE_SORT_ORDER[a.source] - SOURCE_SORT_ORDER[b.source]);

  return {
    attackSkills: unlocked.filter((s) => s.category === 'attack'),
    defenseSkills: unlocked.filter((s) => s.category === 'defense'),
  };
}

export type EnemySkillTier = 'common' | 'elite' | 'champion';

/**
 * Determines how many base attack/defense skills an enemy has unlocked based on eliteness & level:
 * - common (Lv 1–3 regular, e.g. Сумрачный волк): first 2 skills
 * - elite (Lv 4–6 regular, e.g. Болотная ведунья, or Lv 1–3 boss): first 3 skills
 * - champion (Lv 7+ regular, e.g. Рыцарь Пепла, or Lv 4+ boss): all 4 skills
 */
export function getEnemySkillTierInfo(
  level: number,
  isBoss?: boolean,
  skillCountOverride?: number
): {
  tier: EnemySkillTier;
  tierLabel: string;
  skillCount: number;
} {
  if (typeof skillCountOverride === 'number' && Number.isFinite(skillCountOverride)) {
    const clamped = Math.max(2, Math.min(4, Math.round(skillCountOverride)));
    if (clamped >= 4) {
      return { tier: 'champion', tierLabel: isBoss ? 'Босс' : 'Ветеран', skillCount: 4 };
    }
    if (clamped === 3) {
      return { tier: 'elite', tierLabel: isBoss ? 'Босс' : 'Элита', skillCount: 3 };
    }
    return { tier: 'common', tierLabel: isBoss ? 'Босс' : 'Обычный', skillCount: 2 };
  }
  const effectiveLevel = level + (isBoss ? 3 : 0);
  if (effectiveLevel >= 7) {
    return { tier: 'champion', tierLabel: isBoss ? 'Босс' : 'Ветеран', skillCount: 4 };
  }
  if (effectiveLevel >= 4) {
    return { tier: 'elite', tierLabel: isBoss ? 'Босс' : 'Элита', skillCount: 3 };
  }
  return { tier: 'common', tierLabel: 'Обычный', skillCount: 2 };
}

/**
 * Resolves enemy attack & defense skills by cloning the universal base skills,
 * slicing count by enemy eliteness (2 / 3 / 4), and scaling their stats by enemy level.
 */
export function resolveEnemySkirmishSkills(
  level: number,
  isBoss?: boolean,
  skillCountOverride?: number
): {
  tier: EnemySkillTier;
  tierLabel: string;
  attackSkills: SkirmishSkillDefinition[];
  defenseSkills: SkirmishSkillDefinition[];
} {
  const { tier, tierLabel, skillCount } = getEnemySkillTierInfo(level, isBoss, skillCountOverride);
  const clampedLv = Math.max(1, Math.min(12, Math.round(level)));
  const dmgScale = 0.68 + clampedLv * 0.085 + (isBoss ? 0.1 : 0);
  const fatScale = 0.72 + clampedLv * 0.055;

  const baseAttacks = SKIRMISH_UNIVERSAL_SKILLS.filter((s) => s.category === 'attack').slice(
    0,
    skillCount
  );
  const baseDefenses = SKIRMISH_UNIVERSAL_SKILLS.filter((s) => s.category === 'defense').slice(
    0,
    skillCount
  );

  const attackSkills = baseAttacks.map((skill): SkirmishSkillDefinition => {
    const scaledDamage = skill.effect.flatDamage
      ? Math.max(8, Math.round(skill.effect.flatDamage * dmgScale))
      : undefined;
    const scaledSplash = skill.effect.splashFlatDamage
      ? Math.max(5, Math.round(skill.effect.splashFlatDamage * dmgScale))
      : undefined;
    const scaledTargetFatigue = skill.effect.targetFatigueDamage
      ? Math.max(4, Math.round(skill.effect.targetFatigueDamage * fatScale * 0.7))
      : undefined;
    const scaledSplashFatigue = skill.effect.splashFatigueDamage
      ? Math.max(3, Math.round(skill.effect.splashFatigueDamage * fatScale * 0.7))
      : undefined;

    return {
      ...skill,
      effect: {
        ...skill.effect,
        flatDamage: scaledDamage,
        splashFlatDamage: scaledSplash,
        targetFatigueDamage: scaledTargetFatigue,
        splashFatigueDamage: scaledSplashFatigue,
      },
    };
  });

  const defenseSkills = baseDefenses.map((skill): SkirmishSkillDefinition => {
    const scaledCounter = skill.effect.counterFlatDamage
      ? Math.max(5, Math.round(skill.effect.counterFlatDamage * dmgScale * 0.75))
      : undefined;
    const scaledHeal = skill.effect.selfHealFlat
      ? Math.max(4, Math.round(skill.effect.selfHealFlat * dmgScale * 0.85))
      : undefined;
    // Cap enemy full-dodge slightly lower than player so combat remains responsive
    const scaledDodge = skill.effect.dodgeChancePct
      ? Math.min(52, Math.round(skill.effect.dodgeChancePct * 0.55))
      : undefined;

    return {
      ...skill,
      effect: {
        ...skill.effect,
        counterFlatDamage: scaledCounter,
        selfHealFlat: scaledHeal,
        dodgeChancePct: scaledDodge,
      },
    };
  });

  return { tier, tierLabel, attackSkills, defenseSkills };
}

export function escalateTypingTier(tier: SkirmishTypingTier): SkirmishTypingTier {
  if (tier === 'short') return 'medium';
  if (tier === 'medium') return 'phrase';
  return 'long_phrase';
}

/**
 * Curated English words and short tactical phrases for Skirmish typing checks.
 * All lowercase clean ASCII letters & single spaces for unambiguous strict keyboard matching.
 */
export const SKIRMISH_ENGLISH_PROMPTS: Readonly<Record<SkirmishTypingTier, readonly string[]>> = {
  short: [
    'blade',
    'spark',
    'guard',
    'steel',
    'swift',
    'valor',
    'feint',
    'flash',
    'parry',
    'dodge',
    'focus',
    'ember',
    'lance',
    'aegis',
    'crest',
    'frost',
    'storm',
    'surge',
    'slash',
    'brace',
    'evade',
    'sweep',
    'honor',
    'vigor',
    'flare',
    'smite',
    'clash',
    'poise',
    'strike',
    'shield',
    'thrust',
    'spire',
    'ward',
    'rush',
    'leap',
    'grip',
    'edge',
    'bolt',
  ],
  medium: [
    'vanguard',
    'bastion',
    'fortress',
    'tempest',
    'sentinel',
    'deflect',
    'counter',
    'phantom',
    'thunder',
    'eclipse',
    'stalwart',
    'bulwark',
    'crimson',
    'breaker',
    'shatter',
    'piercing',
    'rebound',
    'guardian',
    'reflexes',
    'resolute',
    'steadfast',
    'momentum',
    'dominion',
    'radiance',
    'ironclad',
    'velocity',
    'precision',
    'endurance',
    'riposte',
    'cleaver',
    'barricade',
    'skirmish',
  ],
  phrase: [
    'iron guard',
    'swift strike',
    'hold line',
    'break shield',
    'steel wind',
    'shadow step',
    'keen edge',
    'cold steel',
    'stand firm',
    'pierce armor',
    'flame burst',
    'sharp thrust',
    'final blow',
    'storm blade',
    'clear mind',
    'true aim',
    'quick parry',
    'rising slash',
    'frost edge',
    'shield wall',
    'strike true',
    'ready blade',
    'flash step',
    'stone stance',
    'deep focus',
    'counter edge',
    'twin slash',
    'steady hand',
    'turn the tide',
    'hold your ground',
    'brace for impact',
    'cut the dark',
  ],
  long_phrase: [
    'hold the iron line',
    'strike through dark steel',
    'break their heavy guard',
    'stand firm under fire',
    'deflect the fierce blow',
    'cut through shadow mist',
    'steady blade true aim',
    'brace against the storm',
    'pierce the ancient plate',
    'turn the battle tide',
    'keep focus strike true',
    'parry swift counter hard',
    'steel wind rising fast',
    'shield wall stands unbroken',
  ],
};

export const SKIRMISH_TYPING_TIER_LABELS: Record<SkirmishTypingTier, string> = {
  short: 'Слово',
  medium: 'Сложное слово',
  phrase: 'Фраза',
  long_phrase: 'Длинная фраза',
};

export function pickSkirmishPrompt(tier: SkirmishTypingTier, avoidText?: string | null): string {
  const pool = SKIRMISH_ENGLISH_PROMPTS[tier];
  if (pool.length === 0) return 'strike';
  const filtered = avoidText ? pool.filter((item) => item !== avoidText) : pool;
  const source = filtered.length > 0 ? filtered : pool;
  return source[Math.floor(Math.random() * source.length)];
}
