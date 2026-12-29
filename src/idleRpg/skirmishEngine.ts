import type {
  EnemyDefinition,
  EquipmentClassTag,
  IdleRpgHeroDTO,
  RpgClassId,
  RpgCompanionDTO,
  RpgConsumableTemplate,
  RpgHeroGender,
  RpgInventoryItemDTO,
} from '../types/idleRpg.ts';
import { getConsumableById } from './equipment.ts';
import type { CombatSfxKind } from './soundEffects.ts';
import {
  escalateTypingTier,
  resolveEnemySkirmishSkills,
  SKIRMISH_BUFF_CATALOG,
  SKIRMISH_BUFF_IDS,
  SKIRMISH_DEBUFF_CATALOG,
  SKIRMISH_DEBUFF_IDS,
  SKIRMISH_EXHAUSTED_DAMAGE_TAKEN_MULT,
  SKIRMISH_EXHAUSTED_DEBUFF_BONUS_PCT,
  SKIRMISH_FAILED_EFFECTIVENESS,
  SKIRMISH_SKIP_DEFENSE_SKILL_ID,
  SKIRMISH_SKIP_TURN_FATIGUE_THRESHOLD,
  SKIRMISH_SKIP_TURN_RELIEF_PCT,
  type SkirmishBuffId,
  type SkirmishDebuffId,
  type SkirmishSkillDefinition,
  type SkirmishTypingTier,
} from './skirmishSkills.ts';

export const SKIRMISH_MAX_ROUNDS = 3;
export const SKIRMISH_MAX_ENEMIES_PER_ROUND = 4;
export const SKIRMISH_BETWEEN_ROUNDS_RELIEF_PCT = 0.5;
export const SKIRMISH_BETWEEN_ROUNDS_HEAL_PCT = 0.5;
export const SKIRMISH_CRIT_DAMAGE_MULT = 1.65;

export type SkirmishMode = 'sandbox' | 'world';
export type SkirmishArenaTheme = 'white_sandbox' | 'location';

export type SkirmishPhase =
  | 'TUTORIAL'
  | 'ROUND_INIT'
  | 'PLAYER_SELECT'
  | 'ENEMY_INTENT'
  | 'DEFENSE_SELECT'
  | 'TYPING_CHALLENGE'
  | 'CRIT_CUTSCENE'
  | 'RESOLVE_ACTION'
  | 'ROUND_TRANSITION'
  | 'SUMMARY';

export type SkirmishTypingOutcome = 'pending' | 'success' | 'typo' | 'timeout';

export interface SkirmishUnit {
  uid: string;
  side: 'player' | 'enemy';
  role: 'hero' | 'companion' | 'enemy';
  name: string;
  subtitle: string;
  level: number;
  spriteKind: 'hero' | 'npc' | 'enemy';
  spriteKey: string;
  classId: RpgClassId;
  gender: RpgHeroGender;
  accentHex: string;
  hp: number;
  maxHp: number;
  /** Accumulated fatigue (0..maxFatigue). Tied to the hero's real fatigue bar on skirmish start. */
  fatigue: number;
  maxFatigue: number;
  /** Remaining cooldown turns per skill ID (0 or absent = ready). */
  cooldowns: Record<string, number>;
  /** Active negative status effects and remaining turn counts. */
  debuffs: Partial<Record<SkirmishDebuffId, number>>;
  /** Active positive combat buffs and remaining turn counts. */
  buffs: Partial<Record<SkirmishBuffId, number>>;
  attack: number;
  defense: number;
  agility: number;
  strength: number;
  intellect: number;
  critChance: number;
  equippedItemIds: string[];
  equippedItemTags: EquipmentClassTag[];
  initiativeRoll: number;
  initiativeBonus: number;
  initiativeTotal: number;
  isBoss?: boolean;
  enemyTierLabel?: string;
  enemySkillCount?: number;
}

export interface SkirmishWaveConfig {
  roundNumber: number;
  enemies: EnemyDefinition[];
}

export interface SkirmishConfig {
  mode: SkirmishMode;
  title: string;
  arenaTheme: SkirmishArenaTheme;
  arenaId?: string;
  backdropUrl?: string;
  maxRounds: number;
  waves: SkirmishWaveConfig[];
  /** When true, replaying preserves the exact configured waves instead of generating random enemies. */
  fixedWaves?: boolean;
  /** When true, displays the interactive multi-step skirmish rules tutorial before Round 1 starts. */
  showTutorial?: boolean;
  /** Optional quest ID linked to this skirmish (e.g. 'aman_skirmish_tutorial'). */
  tutorialQuestId?: string;
  /** Optional display title of the quest linked to this skirmish. */
  questTitle?: string;
  /** Optional display name of the location/arena where this skirmish takes place. */
  locationName?: string;
  /** Optional victory summary text shown in the completion modal for this skirmish. */
  victoryNotice?: string;
  /** When true, resets the player's starting skirmish fatigue to 0 for Round 1 (without altering real Eldoria fatigue). */
  resetFatigueToZero?: boolean;
  /** Optional dedicated battle soundtrack played exclusively for this skirmish encounter. */
  customBgmTrack?: {
    id: string;
    title: string;
    vibe: string;
    url: string;
  };
}

export interface SkirmishFloatingPopup {
  id: string;
  targetUid: string;
  text: string;
  tone:
    | 'damage'
    | 'crit'
    | 'weak_damage'
    | 'block'
    | 'dodge'
    | 'heal'
    | 'counter'
    | 'fail'
    | 'fatigue'
    | 'rest'
    | 'debuff'
    | 'buff'
    | 'cleanse';
}

export interface SkirmishCriticalHitEvent {
  attackerUid: string;
  defenderUid: string;
  skillName: string;
  damage: number;
  targetHpBefore: number;
  targetHpAfter: number;
  targetMaxHp: number;
  isFatal: boolean;
  side: 'player' | 'enemy';
}

export interface SkirmishConsumableBagEntry {
  templateId: string;
  template: RpgConsumableTemplate;
  quantity: number;
  instanceIds: string[];
  /** True when seeded as a trial pouch in sandbox mode because the player's inventory had no consumables. */
  isSandboxSample: boolean;
}

export interface SkirmishActionSummary {
  logText: string;
  sfxKind: CombatSfxKind;
  popups: SkirmishFloatingPopup[];
  actingUid: string;
  affectedUids: string[];
  effectiveness: number;
  fatigueGained: number;
  criticalHit?: SkirmishCriticalHitEvent | null;
}

export interface SkirmishStatsTracker {
  roundsCleared: number;
  enemiesDefeated: number;
  damageDealt: number;
  damageTaken: number;
  damageMitigated: number;
  fatigueSpent: number;
  itemsUsed: number;
  typingSuccesses: number;
  typingFailures: number;
}

let popupCounter = 0;
function nextPopupId(): string {
  popupCounter += 1;
  return `skp_${Date.now()}_${popupCounter}`;
}

function rollD20(): number {
  return 1 + Math.floor(Math.random() * 20);
}

export function hasSkirmishDebuff(unit: SkirmishUnit, debuffId: SkirmishDebuffId): boolean {
  return (unit.debuffs[debuffId] ?? 0) > 0;
}

export function getActiveDebuffList(
  unit: SkirmishUnit
): { id: SkirmishDebuffId; turns: number }[] {
  const result: { id: SkirmishDebuffId; turns: number }[] = [];
  for (const id of SKIRMISH_DEBUFF_IDS) {
    const turns = unit.debuffs[id] ?? 0;
    if (turns > 0) {
      result.push({ id, turns });
    }
  }
  return result;
}

function tickUnitDebuffs(
  debuffs: Readonly<Partial<Record<SkirmishDebuffId, number>>>
): Partial<Record<SkirmishDebuffId, number>> {
  const next: Partial<Record<SkirmishDebuffId, number>> = {};
  for (const id of SKIRMISH_DEBUFF_IDS) {
    const rem = debuffs[id] ?? 0;
    if (rem > 1) {
      next[id] = rem - 1;
    }
  }
  return next;
}

function applyDebuffToMap(
  debuffs: Readonly<Partial<Record<SkirmishDebuffId, number>>>,
  debuffId: SkirmishDebuffId
): Partial<Record<SkirmishDebuffId, number>> {
  return {
    ...debuffs,
    [debuffId]: SKIRMISH_DEBUFF_CATALOG[debuffId].defaultDuration,
  };
}

export function hasSkirmishBuff(unit: SkirmishUnit, buffId: SkirmishBuffId): boolean {
  return (unit.buffs[buffId] ?? 0) > 0;
}

export function getActiveBuffList(
  unit: SkirmishUnit
): { id: SkirmishBuffId; turns: number }[] {
  const result: { id: SkirmishBuffId; turns: number }[] = [];
  for (const id of SKIRMISH_BUFF_IDS) {
    const turns = unit.buffs[id] ?? 0;
    if (turns > 0) {
      result.push({ id, turns });
    }
  }
  return result;
}

function tickUnitBuffs(
  buffs: Readonly<Partial<Record<SkirmishBuffId, number>>>
): Partial<Record<SkirmishBuffId, number>> {
  const next: Partial<Record<SkirmishBuffId, number>> = {};
  for (const id of SKIRMISH_BUFF_IDS) {
    const rem = buffs[id] ?? 0;
    if (rem > 1) {
      next[id] = rem - 1;
    }
  }
  return next;
}

function applyBuffToMap(
  buffs: Readonly<Partial<Record<SkirmishBuffId, number>>>,
  buffId: SkirmishBuffId,
  turns?: number
): Partial<Record<SkirmishBuffId, number>> {
  const duration = Math.max(1, Math.round(turns ?? SKIRMISH_BUFF_CATALOG[buffId].defaultDuration));
  return {
    ...buffs,
    [buffId]: Math.max(buffs[buffId] ?? 0, duration),
  };
}

function rollRandomDebuffForTarget(
  target: SkirmishUnit,
  baseChancePct: number,
  isTargetExhaustedVulnerable: boolean
): SkirmishDebuffId | null {
  const effectiveChance = Math.min(
    95,
    Math.max(0, baseChancePct) + (isTargetExhaustedVulnerable ? SKIRMISH_EXHAUSTED_DEBUFF_BONUS_PCT : 0)
  );
  if (Math.random() * 100 >= effectiveChance) return null;

  // «Ясный ум» grants immunity to Disorientation
  const allowedIds = hasSkirmishBuff(target, 'focused')
    ? SKIRMISH_DEBUFF_IDS.filter((id) => id !== 'disoriented')
    : SKIRMISH_DEBUFF_IDS;
  if (allowedIds.length === 0) return null;

  const missing = allowedIds.filter((id) => !hasSkirmishDebuff(target, id));
  const pool = missing.length > 0 ? missing : allowedIds;
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}

/**
 * Computes effective fatigue cost of a skill taking both «Изнурение» (+40%) and «Второе дыхание» (-30%) into account.
 */
export function getEffectiveSkillFatigueCost(
  unit: SkirmishUnit,
  skill: SkirmishSkillDefinition
): number {
  const base = Math.max(0, Math.round(skill.fatigueCost));
  if (base === 0) return 0;
  let cost = base;
  if (hasSkirmishDebuff(unit, 'fatigued')) {
    cost = Math.ceil(cost * 1.4);
  }
  if (hasSkirmishBuff(unit, 'enduring')) {
    cost = Math.max(1, Math.round(cost * 0.7));
  }
  return cost;
}

/**
 * Computes effective typing prompt tier and timer duration taking «Дезориентация» (-25%, harder tier)
 * and «Ясный ум» (+25% timer, immune to Disorientation) into account.
 */
export function getEffectiveTypingConfig(
  unit: SkirmishUnit,
  skill: SkirmishSkillDefinition
): { tier: SkirmishTypingTier; timerMs: number; isDisoriented: boolean; isFocused: boolean } {
  const isFocused = hasSkirmishBuff(unit, 'focused');
  if (isFocused) {
    return {
      tier: skill.typingTier,
      timerMs: Math.round(skill.timerMs * 1.25),
      isDisoriented: false,
      isFocused: true,
    };
  }
  const isDisoriented = hasSkirmishDebuff(unit, 'disoriented');
  if (!isDisoriented) {
    return {
      tier: skill.typingTier,
      timerMs: skill.timerMs,
      isDisoriented: false,
      isFocused: false,
    };
  }
  return {
    tier: escalateTypingTier(skill.typingTier),
    timerMs: Math.max(2400, Math.round(skill.timerMs * 0.75)),
    isDisoriented: true,
    isFocused: false,
  };
}

/**
 * Checks whether a regular skill can be selected right now given cooldowns and remaining fatigue.
 * Every active skill requires enough remaining fatigue room; if none are affordable, «Пропустить ход» is offered.
 */
export function getSkillAvailability(
  unit: SkirmishUnit,
  skill: SkirmishSkillDefinition
): {
  available: boolean;
  cooldownRemaining: number;
  fatigueBlocked: boolean;
  willExhaust: boolean;
  effectiveFatigueCost: number;
} {
  const cooldownRemaining = Math.max(0, unit.cooldowns[skill.id] ?? 0);
  const effectiveFatigueCost = getEffectiveSkillFatigueCost(unit, skill);
  const remainingFatigue = Math.max(0, unit.maxFatigue - unit.fatigue);
  const fatigueBlocked = effectiveFatigueCost > 0 && remainingFatigue < effectiveFatigueCost;
  const willExhaust = unit.fatigue + effectiveFatigueCost >= unit.maxFatigue;

  return {
    available: cooldownRemaining === 0 && !fatigueBlocked,
    cooldownRemaining,
    fatigueBlocked,
    willExhaust,
    effectiveFatigueCost,
  };
}

export function canUnitPerformAnySkill(
  unit: SkirmishUnit,
  skills: readonly SkirmishSkillDefinition[]
): boolean {
  return skills.some((skill) => getSkillAvailability(unit, skill).available);
}

/**
 * Returns true when a unit is too fatigued to execute ANY active skill in the given list
 * (can only skip turn) — making them vulnerable to +35% damage and +30% debuff chance.
 */
export function isUnitExhaustedVulnerable(
  unit: SkirmishUnit,
  categorySkills: readonly SkirmishSkillDefinition[]
): boolean {
  if (unit.hp <= 0 || categorySkills.length === 0) return false;
  return !canUnitPerformAnySkill(unit, categorySkills);
}

/**
 * Returns true when the conditional «Пропустить ход» breather skill should appear
 * (fatigue >= 70% OR no regular skill in this category is currently usable).
 */
export function shouldOfferSkipTurnSkill(
  unit: SkirmishUnit,
  categorySkills?: readonly SkirmishSkillDefinition[]
): boolean {
  if (unit.hp <= 0 || unit.maxFatigue <= 0) return false;
  if (unit.fatigue / unit.maxFatigue >= SKIRMISH_SKIP_TURN_FATIGUE_THRESHOLD) {
    return true;
  }
  if (categorySkills && categorySkills.length > 0 && !canUnitPerformAnySkill(unit, categorySkills)) {
    return true;
  }
  return false;
}

/**
 * Builds the player squad (hero + active companions) for a Skirmish.
 */
export function buildPlayerSquadForSkirmish(
  hero: IdleRpgHeroDTO,
  companions: readonly RpgCompanionDTO[],
  inventory: readonly RpgInventoryItemDTO[],
  mode: SkirmishMode,
  options?: { resetFatigueToZero?: boolean }
): SkirmishUnit[] {
  const heroEquipped = inventory.filter(
    (item) => item.item_kind === 'equipment' && item.equipped_slot !== null && !item.companion_npc_id
  );
  const heroItemIds = heroEquipped.map((i) => i.template_id);
  const heroItemTags = Array.from(
    new Set(heroEquipped.flatMap((i) => i.template?.classTags ?? []))
  );

  const heroMaxHp =
    mode === 'sandbox' ? Math.max(125, Math.min(220, hero.max_hp)) : Math.max(1, hero.max_hp);
  const heroHp = mode === 'sandbox' ? heroMaxHp : Math.max(1, Math.min(heroMaxHp, hero.hp));

  const heroMaxFatigue = Math.max(40, Math.round(hero.max_fatigue || 100));
  const heroStartFatigue = options?.resetFatigueToZero
    ? 0
    : Math.max(0, Math.min(heroMaxFatigue, Math.round(hero.fatigue || 0)));

  const units: SkirmishUnit[] = [
    {
      uid: 'hero',
      side: 'player',
      role: 'hero',
      name: hero.character_name || 'Герой',
      subtitle: `${hero.class_info.name} · Ур. ${hero.level}`,
      level: hero.level,
      spriteKind: 'hero',
      spriteKey: hero.class_id,
      classId: hero.class_id,
      gender: hero.gender,
      accentHex: hero.class_info.accentHex,
      hp: heroHp,
      maxHp: heroMaxHp,
      fatigue: heroStartFatigue,
      maxFatigue: heroMaxFatigue,
      cooldowns: {},
      debuffs: {},
      buffs: {},
      attack: hero.stats.damage,
      defense: hero.stats.defense,
      agility: hero.stats.agility,
      strength: hero.stats.strength,
      intellect: hero.stats.intellect,
      critChance: Math.max(14, Math.min(85, Math.round(hero.stats.critChance || 16))),
      equippedItemIds: heroItemIds,
      equippedItemTags: heroItemTags,
      initiativeRoll: 0,
      initiativeBonus: 0,
      initiativeTotal: 0,
    },
  ];

  for (const comp of companions) {
    const compEquippedTemplates = Object.values(comp.equipped ?? {})
      .map((slot) => slot?.template)
      .filter((t): t is NonNullable<typeof t> => Boolean(t));
    const compItemIds = compEquippedTemplates.map((t) => t.id);
    const compItemTags = Array.from(
      new Set(compEquippedTemplates.flatMap((t) => t.classTags ?? []))
    );
    const compMaxHp =
      mode === 'sandbox' ? Math.max(105, Math.min(185, comp.max_hp)) : Math.max(1, comp.max_hp);
    const compHp =
      mode === 'sandbox'
        ? compMaxHp
        : comp.is_knocked_out
          ? 0
          : Math.max(0, Math.min(compMaxHp, comp.hp));

    if (mode !== 'sandbox' && compHp <= 0) continue;

    units.push({
      uid: `comp_${comp.npc_id}`,
      side: 'player',
      role: 'companion',
      name: comp.name,
      subtitle: `${comp.class_info.name} · Спутник`,
      level: comp.level,
      spriteKind: 'npc',
      spriteKey: comp.sprite_key,
      classId: comp.class_id,
      gender: comp.gender,
      accentHex: comp.class_info.accentHex,
      hp: compHp,
      maxHp: compMaxHp,
      fatigue: 0,
      maxFatigue: heroMaxFatigue,
      cooldowns: {},
      debuffs: {},
      buffs: {},
      attack: comp.stats.damage,
      defense: comp.stats.defense,
      agility: comp.stats.agility,
      strength: comp.stats.strength,
      intellect: comp.stats.intellect,
      critChance: Math.max(12, Math.min(75, Math.round(comp.stats.critChance || 14))),
      equippedItemIds: compItemIds,
      equippedItemTags: compItemTags,
      initiativeRoll: 0,
      initiativeBonus: 0,
      initiativeTotal: 0,
    });
  }

  return units;
}

/**
 * Generates up to 3 rounds of random enemy squads (default 3 enemies per round, max 4)
 * from the Eldoria bestiary.
 */
export function buildRandomSkirmishWaves(
  allEnemies: readonly EnemyDefinition[],
  rounds = SKIRMISH_MAX_ROUNDS,
  enemiesPerRound = 3
): SkirmishWaveConfig[] {
  const safeRounds = Math.max(1, Math.min(SKIRMISH_MAX_ROUNDS, Math.floor(rounds)));
  const safeCount = Math.max(1, Math.min(SKIRMISH_MAX_ENEMIES_PER_ROUND, Math.floor(enemiesPerRound)));

  const nonBoss = allEnemies.filter((e) => !e.isBoss);
  const pool = nonBoss.length >= 3 ? nonBoss : allEnemies;

  const waves: SkirmishWaveConfig[] = [];
  for (let r = 1; r <= safeRounds; r += 1) {
    const picked: EnemyDefinition[] = [];
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    for (let i = 0; i < safeCount; i += 1) {
      const candidate = shuffled[i % shuffled.length] ?? pool[Math.floor(Math.random() * pool.length)];
      if (candidate) {
        picked.push(candidate);
      }
    }
    waves.push({
      roundNumber: r,
      enemies: picked,
    });
  }
  return waves;
}

/**
 * Builds deterministic skirmish rounds from fixed enemy template IDs per round
 * (clamped to SKIRMISH_MAX_ROUNDS and SKIRMISH_MAX_ENEMIES_PER_ROUND).
 */
export function buildFixedSkirmishWaves(
  allEnemies: readonly EnemyDefinition[],
  waveEnemyIds: readonly (readonly string[])[]
): SkirmishWaveConfig[] {
  const byId = new Map<string, EnemyDefinition>(allEnemies.map((e) => [e.id, e]));
  const fallback = allEnemies[0];
  const waves: SkirmishWaveConfig[] = [];

  for (let i = 0; i < Math.min(SKIRMISH_MAX_ROUNDS, waveEnemyIds.length); i += 1) {
    const ids = waveEnemyIds[i] ?? [];
    const enemies: EnemyDefinition[] = [];
    for (const enemyId of ids.slice(0, SKIRMISH_MAX_ENEMIES_PER_ROUND)) {
      const def = byId.get(enemyId) ?? fallback;
      if (def) {
        enemies.push(def);
      }
    }
    if (enemies.length > 0) {
      waves.push({
        roundNumber: waves.length + 1,
        enemies,
      });
    }
  }

  return waves;
}

/**
 * Resets player squad units between skirmish rounds:
 * - Restores 50% of maxHp for all player squad units, including fallen ones (clamped at maxHp)
 * - Reduces accumulated fatigue by 50% of maxFatigue (clamped at 0)
 * - Clears all active skill cooldowns
 */
export function preparePlayersForNextRound(
  players: readonly SkirmishUnit[]
): SkirmishUnit[] {
  return players.map((unit) => {
    const relief = Math.max(1, Math.round(unit.maxFatigue * SKIRMISH_BETWEEN_ROUNDS_RELIEF_PCT));
    const healAmount = Math.max(1, Math.round(unit.maxHp * SKIRMISH_BETWEEN_ROUNDS_HEAL_PCT));
    return {
      ...unit,
      hp: Math.min(unit.maxHp, Math.max(0, unit.hp) + healAmount),
      fatigue: Math.max(0, unit.fatigue - relief),
      cooldowns: {},
    };
  });
}

/**
 * Converts an EnemyDefinition wave into combat-ready SkirmishUnits (clamped to max 4 enemies).
 * Enemies share the same fatigue, cooldown, debuff, and scaled skill rules as the player.
 */
export function buildEnemySquadForWave(
  wave: SkirmishWaveConfig,
  mode: SkirmishMode
): SkirmishUnit[] {
  const capped = wave.enemies.slice(0, SKIRMISH_MAX_ENEMIES_PER_ROUND);
  const nameCounts: Record<string, number> = {};

  return capped.map((enemy, idx) => {
    nameCounts[enemy.name] = (nameCounts[enemy.name] ?? 0) + 1;
    const totalSameName = capped.filter((e) => e.name === enemy.name).length;
    const displayName = totalSameName > 1 ? `${enemy.name} #${nameCounts[enemy.name]}` : enemy.name;

    const tierOffset = Math.min(24, Math.max(0, enemy.level * 2));
    const roundScale = (wave.roundNumber - 1) * 6;
    const sandboxHp = Math.round(64 + tierOffset * 1.2 + roundScale + (enemy.isBoss ? 22 : 0));
    const sandboxAtk = Math.round(21 + Math.min(9, enemy.level * 0.7) + (wave.roundNumber - 1) * 2.5);
    const sandboxDef = Math.round(4 + Math.min(8, enemy.defense * 0.35));

    const maxHp = mode === 'sandbox' ? sandboxHp : Math.max(25, enemy.maxHp);
    const attack = mode === 'sandbox' ? sandboxAtk : Math.max(8, enemy.damage);
    const defense = mode === 'sandbox' ? sandboxDef : Math.max(0, enemy.defense);
    const agility = 4 + Math.min(12, Math.floor(enemy.level * 0.9) + (idx % 3));
    const enemySkills = resolveEnemySkirmishSkills(
      enemy.level,
      enemy.isBoss,
      enemy.skirmishSkillCount
    );
    const enemyMaxFatigue = Math.round(72 + Math.min(10, enemy.level) * 5 + (enemy.isBoss ? 20 : 0));

    return {
      uid: `enemy_r${wave.roundNumber}_${idx}_${enemy.id}`,
      side: 'enemy',
      role: 'enemy',
      name: displayName,
      subtitle: `Ур. ${enemy.level} · ${enemySkills.tierLabel}`,
      level: enemy.level,
      spriteKind: 'enemy',
      spriteKey: enemy.spriteKey,
      classId: 'wanderer',
      gender: 'male',
      accentHex: '#DC2626',
      hp: maxHp,
      maxHp,
      fatigue: 0,
      maxFatigue: enemyMaxFatigue,
      cooldowns: {},
      debuffs: {},
      buffs: {},
      attack,
      defense,
      agility,
      strength: Math.max(4, Math.round(attack * 0.5)),
      intellect: 4,
      critChance: Math.min(35, Math.round(11 + enemy.level * 1.1 + (enemy.isBoss ? 7 : 0))),
      equippedItemIds: [],
      equippedItemTags: [],
      initiativeRoll: 0,
      initiativeBonus: 0,
      initiativeTotal: 0,
      isBoss: enemy.isBoss,
      enemyTierLabel: enemySkills.tierLabel,
      enemySkillCount: enemySkills.attackSkills.length,
    };
  });
}

/**
 * Rolls per-round initiative (d20 + agility modifier) for all living units across both squads
 * and returns a sorted turn-order array of UIDs alongside updated unit maps.
 */
export function rollRoundInitiative(units: readonly SkirmishUnit[]): {
  updatedUnits: SkirmishUnit[];
  turnOrderUids: string[];
} {
  const rolled = units.map((unit) => {
    if (unit.hp <= 0) {
      return {
        ...unit,
        initiativeRoll: 0,
        initiativeBonus: 0,
        initiativeTotal: -1,
      };
    }
    const bonus = Math.floor(unit.agility / 3);
    const roll = rollD20();
    return {
      ...unit,
      initiativeRoll: roll,
      initiativeBonus: bonus,
      initiativeTotal: roll + bonus,
    };
  });

  const turnOrderUids = rolled
    .filter((u) => u.hp > 0)
    .sort((a, b) => {
      if (b.initiativeTotal !== a.initiativeTotal) {
        return b.initiativeTotal - a.initiativeTotal;
      }
      if (b.agility !== a.agility) {
        return b.agility - a.agility;
      }
      if (a.side !== b.side) {
        return a.side === 'player' ? -1 : 1;
      }
      return a.uid.localeCompare(b.uid);
    })
    .map((u) => u.uid);

  return { updatedUnits: rolled, turnOrderUids };
}

function computeRawSkillDamage(attacker: SkirmishUnit, skill: SkirmishSkillDefinition): number {
  const base = skill.effect.flatDamage ?? 20;
  if (skill.scalingMode === 'flat' || !skill.effect.statScaling) {
    return base;
  }
  const s = skill.effect.statScaling;
  return (
    base +
    attacker.attack * (s.damageRatio ?? 0) +
    attacker.strength * (s.strengthRatio ?? 0) +
    attacker.agility * (s.agilityRatio ?? 0) +
    attacker.intellect * (s.intellectRatio ?? 0)
  );
}

function computeRawSplashDamage(attacker: SkirmishUnit, skill: SkirmishSkillDefinition): number {
  const baseSplash = skill.effect.splashFlatDamage ?? 0;
  if (baseSplash <= 0) return 0;
  if (skill.scalingMode === 'flat' || !skill.effect.statScaling) {
    return baseSplash;
  }
  const basePrimary = Math.max(1, skill.effect.flatDamage ?? baseSplash);
  const splashRatio = Math.max(0.35, Math.min(1, baseSplash / basePrimary));
  const s = skill.effect.statScaling;
  const statBonus =
    attacker.attack * (s.damageRatio ?? 0) +
    attacker.strength * (s.strengthRatio ?? 0) +
    attacker.agility * (s.agilityRatio ?? 0) +
    attacker.intellect * (s.intellectRatio ?? 0);
  return baseSplash + statBonus * splashRatio;
}

function computeScaledDefenseBonus(defender: SkirmishUnit, skill: SkirmishSkillDefinition): number {
  if (skill.scalingMode === 'flat' || !skill.effect.statScaling) {
    return 0;
  }
  const s = skill.effect.statScaling;
  return (
    defender.defense * (s.defenseRatio ?? 0) +
    defender.attack * (s.damageRatio ?? 0) +
    defender.strength * (s.strengthRatio ?? 0) +
    defender.agility * (s.agilityRatio ?? 0) +
    defender.intellect * (s.intellectRatio ?? 0)
  );
}

/**
 * Computes next cooldown map for a unit after executing a skill:
 * - All OTHER skills in the same category tick down by 1 turn (never below 0).
 * - The used skill is placed on cooldown for its full cooldownTurns duration.
 */
export function advanceSkillCooldowns(
  currentCooldowns: Readonly<Record<string, number>>,
  usedSkill: SkirmishSkillDefinition,
  sameCategorySkillIds: readonly string[]
): Record<string, number> {
  const next: Record<string, number> = { ...currentCooldowns };
  for (const id of sameCategorySkillIds) {
    if (id === usedSkill.id) continue;
    const rem = next[id] ?? 0;
    if (rem > 1) {
      next[id] = rem - 1;
    } else {
      delete next[id];
    }
  }
  if (usedSkill.cooldownTurns > 0) {
    next[usedSkill.id] = usedSkill.cooldownTurns;
  } else {
    delete next[usedSkill.id];
  }
  return next;
}

function tickCategoryCooldowns(
  currentCooldowns: Readonly<Record<string, number>>,
  categorySkillIds: readonly string[]
): Record<string, number> {
  const next: Record<string, number> = { ...currentCooldowns };
  for (const id of categorySkillIds) {
    const rem = next[id] ?? 0;
    if (rem > 1) {
      next[id] = rem - 1;
    } else {
      delete next[id];
    }
  }
  return next;
}

/**
 * Simulates an enemy's execution check (symmetric to the player's typing challenge).
 * Stronger skills have slightly higher fumble risk, and «Дезориентация» sharply raises fumble risk.
 */
function rollEnemyExecution(
  enemy: SkirmishUnit,
  skill: SkirmishSkillDefinition
): { succeeded: boolean; effectiveness: number } {
  let successChance =
    skill.typingTier === 'short'
      ? 0.84
      : skill.typingTier === 'medium'
        ? 0.77
        : skill.typingTier === 'phrase'
          ? 0.71
          : 0.65;
  if (hasSkirmishDebuff(enemy, 'disoriented')) {
    successChance = Math.max(0.28, successChance - 0.24);
  }
  const succeeded = Math.random() < successChance;
  return {
    succeeded,
    effectiveness: succeeded ? 1 : SKIRMISH_FAILED_EFFECTIVENESS,
  };
}

/**
 * Picks an enemy's action for its turn:
 * - If the enemy has no fatigue room for any of its attack skills, it skips its turn to recover 30% fatigue.
 * - Otherwise picks one of its unlocked attack skills (2 for common, 3 for elite, 4 for champion/boss).
 */
export function planEnemyTurnAction(enemy: SkirmishUnit):
  | { kind: 'skip_turn'; attackSkillIds: string[] }
  | { kind: 'attack'; skill: SkirmishSkillDefinition; attackSkillIds: string[] } {
  const { attackSkills } = resolveEnemySkirmishSkills(
    enemy.level,
    enemy.isBoss,
    enemy.enemySkillCount
  );
  const attackSkillIds = attackSkills.map((s) => s.id);
  const ready = attackSkills.filter((skill) => getSkillAvailability(enemy, skill).available);

  if (ready.length === 0) {
    return { kind: 'skip_turn', attackSkillIds };
  }

  // Weight slightly toward stronger skills while keeping variety
  const weights = ready.map((_, idx) => 1 + idx * 0.55);
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  let cursor = Math.random() * totalWeight;
  let picked = ready[0];
  for (let i = 0; i < ready.length; i += 1) {
    cursor -= weights[i];
    if (cursor <= 0) {
      picked = ready[i];
      break;
    }
  }

  return { kind: 'attack', skill: picked, attackSkillIds };
}

function chooseEnemyDefenseReaction(enemy: SkirmishUnit):
  | { kind: 'exhausted_skip'; defenseSkillIds: string[] }
  | {
      kind: 'defend';
      skill: SkirmishSkillDefinition;
      defenseSkillIds: string[];
      exec: { succeeded: boolean; effectiveness: number };
    } {
  const { defenseSkills } = resolveEnemySkirmishSkills(
    enemy.level,
    enemy.isBoss,
    enemy.enemySkillCount
  );
  const defenseSkillIds = defenseSkills.map((s) => s.id);
  const ready = defenseSkills.filter((skill) => getSkillAvailability(enemy, skill).available);

  if (ready.length === 0) {
    return { kind: 'exhausted_skip', defenseSkillIds };
  }

  const picked = ready[Math.floor(Math.random() * ready.length)] ?? ready[0];
  const exec = rollEnemyExecution(enemy, picked);
  return { kind: 'defend', skill: picked, defenseSkillIds, exec };
}

/**
 * Resolves the conditional «Пропустить ход» breather action for a player unit:
 * - Relieves 30% of maxFatigue immediately (no typing challenge).
 * - Ticks down all active attack skill cooldowns and debuffs by 1 turn.
 */
export function resolvePlayerSkipTurnAction(params: {
  unit: SkirmishUnit;
  units: readonly SkirmishUnit[];
  attackSkillIds: readonly string[];
}): {
  updatedUnits: SkirmishUnit[];
  summary: SkirmishActionSummary;
  fatigueRecovered: number;
} {
  const { unit, units, attackSkillIds } = params;
  const targetRelief = Math.max(1, Math.round(unit.maxFatigue * SKIRMISH_SKIP_TURN_RELIEF_PCT));
  const nextFatigue = Math.max(0, unit.fatigue - targetRelief);
  const fatigueRecovered = Math.max(0, unit.fatigue - nextFatigue);

  const nextCooldowns = tickCategoryCooldowns(unit.cooldowns, attackSkillIds);
  const nextDebuffs = tickUnitDebuffs(unit.debuffs);
  const nextBuffs = tickUnitBuffs(unit.buffs);

  const updatedUnits = units.map((u) =>
    u.uid === unit.uid
      ? {
          ...u,
          fatigue: nextFatigue,
          cooldowns: nextCooldowns,
          debuffs: nextDebuffs,
          buffs: nextBuffs,
        }
      : u
  );

  const popups: SkirmishFloatingPopup[] =
    fatigueRecovered > 0
      ? [
          {
            id: nextPopupId(),
            targetUid: unit.uid,
            text: `-${fatigueRecovered} уст.`,
            tone: 'rest',
          },
        ]
      : [];

  return {
    updatedUnits,
    summary: {
      logText: `${unit.name} пропускает ход и переводит дыхание: -${fatigueRecovered} усталости.`,
      sfxKind: 'parry_shield',
      popups,
      actingUid: unit.uid,
      affectedUids: [],
      effectiveness: 1,
      fatigueGained: 0,
    },
    fatigueRecovered,
  };
}

const SANDBOX_SAMPLE_CONSUMABLE_IDS: readonly string[] = [
  'travellers_bread',
  'purifying_herb_tea',
  'warriors_draught',
  'vigor_elixir',
  'sunleaf_tonic',
];

/**
 * Builds the player's skirmish consumable bag from their real Eldoria inventory.
 * - Uses fresh template definitions so combat cleanse/buff metadata is always available.
 * - In `sandbox` mode, snapshots the player's inventory (never mutates Eldoria inventory);
 *   if the player currently carries 0 consumables, seeds a labeled trial pouch so consumables can still be tested.
 */
export function buildSkirmishConsumableBag(
  inventory: readonly RpgInventoryItemDTO[],
  mode: SkirmishMode
): SkirmishConsumableBagEntry[] {
  const byTemplate = new Map<string, SkirmishConsumableBagEntry>();

  for (const item of inventory) {
    if (item.item_kind !== 'consumable') continue;
    const canonical = getConsumableById(item.template_id);
    const baseTemplate = item.consumable ?? canonical;
    if (!baseTemplate) continue;
    const mergedTemplate: RpgConsumableTemplate = canonical
      ? {
          ...canonical,
          ...baseTemplate,
          cleansesDebuffs: baseTemplate.cleansesDebuffs ?? canonical.cleansesDebuffs,
          skirmishBuffId: baseTemplate.skirmishBuffId ?? canonical.skirmishBuffId,
          skirmishBuffTurns: baseTemplate.skirmishBuffTurns ?? canonical.skirmishBuffTurns,
        }
      : baseTemplate;

    const existing = byTemplate.get(item.template_id);
    if (existing) {
      existing.quantity += 1;
      existing.instanceIds.push(item.instance_id);
    } else {
      byTemplate.set(item.template_id, {
        templateId: item.template_id,
        template: mergedTemplate,
        quantity: 1,
        instanceIds: [item.instance_id],
        isSandboxSample: false,
      });
    }
  }

  const realEntries = Array.from(byTemplate.values());
  if (realEntries.length > 0 || mode !== 'sandbox') {
    return realEntries;
  }

  // Sandbox convenience fallback when hero's backpack has no consumables yet
  const sampleEntries: SkirmishConsumableBagEntry[] = [];
  for (const id of SANDBOX_SAMPLE_CONSUMABLE_IDS) {
    const tpl = getConsumableById(id);
    if (!tpl) continue;
    sampleEntries.push({
      templateId: tpl.id,
      template: tpl,
      quantity: 1,
      instanceIds: [`sandbox_sample_${tpl.id}`],
      isSandboxSample: true,
    });
  }
  return sampleEntries;
}

/**
 * Resolves a player unit using an inventory consumable on themselves or a living ally:
 * - Restores HP (`restoreHp`), relieves fatigue (`restoreFatigue`), cleanses negative debuffs (`cleansesDebuffs`),
 *   and applies a positive combat buff (`skirmishBuffId`) for `skirmishBuffTurns`.
 * - Consumes the acting unit's turn without a typing challenge and ticks down actor's attack cooldowns, debuffs, and existing buffs.
 */
export const SKIRMISH_MAX_CONSUMABLES_PER_TURN = 1;
export const SKIRMISH_MAX_CONSUMABLES_PER_ROUND = 3;

export function resolvePlayerUseConsumableAction(params: {
  actor: SkirmishUnit;
  targetUid: string;
  units: readonly SkirmishUnit[];
  consumable: RpgConsumableTemplate;
  attackSkillIds?: readonly string[];
}): {
  updatedUnits: SkirmishUnit[];
  summary: SkirmishActionSummary;
  hpHealed: number;
  fatigueRecovered: number;
  cleansedCount: number;
  appliedBuffId: SkirmishBuffId | null;
} {
  const { actor, targetUid, units, consumable } = params;
  const target =
    units.find((u) => u.uid === targetUid && u.side === 'player' && u.hp > 0) ?? actor;

  const rawHp = Math.max(0, Math.round(consumable.restoreHp ?? 0));
  const rawFatigue = Math.max(0, Math.round(consumable.restoreFatigue ?? 0));
  const nextTargetHp = Math.min(target.maxHp, target.hp + rawHp);
  const hpHealed = Math.max(0, nextTargetHp - target.hp);
  const nextTargetFatigue = Math.max(0, target.fatigue - rawFatigue);
  const fatigueRecovered = Math.max(0, target.fatigue - nextTargetFatigue);

  const activeDebuffsOnTarget = getActiveDebuffList(target);
  const cleansesAll = Boolean(consumable.cleansesDebuffs);
  const buffId = consumable.skirmishBuffId ?? null;
  const buffTurns =
    buffId !== null
      ? Math.max(1, Math.round(consumable.skirmishBuffTurns ?? SKIRMISH_BUFF_CATALOG[buffId].defaultDuration))
      : 0;

  let cleansedCount = 0;
  if (cleansesAll) {
    cleansedCount = activeDebuffsOnTarget.length;
  } else if (buffId === 'focused' && hasSkirmishDebuff(target, 'disoriented')) {
    cleansedCount = 1;
  }

  const updatedUnits = units.map((u) => {
    const isTarget = u.uid === target.uid;
    if (!isTarget) return u;

    let nextHp = u.hp;
    let nextFatigue = u.fatigue;
    let nextDebuffs = u.debuffs;
    let nextBuffs = u.buffs;

    nextHp = nextTargetHp;
    nextFatigue = nextTargetFatigue;
    if (cleansesAll) {
      nextDebuffs = {};
    } else if (buffId === 'focused' && nextDebuffs.disoriented) {
      const { disoriented: _removed, ...rest } = nextDebuffs;
      nextDebuffs = rest;
    }
    if (buffId) {
      nextBuffs = applyBuffToMap(nextBuffs, buffId, buffTurns);
    }

    return {
      ...u,
      hp: nextHp,
      fatigue: nextFatigue,
      debuffs: nextDebuffs,
      buffs: nextBuffs,
    };
  });

  const popups: SkirmishFloatingPopup[] = [];
  if (hpHealed > 0) {
    popups.push({
      id: nextPopupId(),
      targetUid: target.uid,
      text: `+${hpHealed} HP`,
      tone: 'heal',
    });
  }
  if (fatigueRecovered > 0) {
    popups.push({
      id: nextPopupId(),
      targetUid: target.uid,
      text: `-${fatigueRecovered} уст.`,
      tone: 'rest',
    });
  }
  if (cleansedCount > 0) {
    popups.push({
      id: nextPopupId(),
      targetUid: target.uid,
      text: 'ОЧИЩЕНИЕ!',
      tone: 'cleanse',
    });
  }
  if (buffId) {
    const meta = SKIRMISH_BUFF_CATALOG[buffId];
    popups.push({
      id: nextPopupId(),
      targetUid: target.uid,
      text: `+${meta.name} (${buffTurns} х.)`,
      tone: 'buff',
    });
  }
  if (popups.length === 0) {
    popups.push({
      id: nextPopupId(),
      targetUid: target.uid,
      text: consumable.name,
      tone: 'rest',
    });
  }

  const effectNotes: string[] = [];
  if (hpHealed > 0) effectNotes.push(`+${hpHealed} HP`);
  if (fatigueRecovered > 0) effectNotes.push(`-${fatigueRecovered} уст.`);
  if (cleansedCount > 0) effectNotes.push(`снято эффектов: ${cleansedCount}`);
  if (buffId) {
    effectNotes.push(`бафф «${SKIRMISH_BUFF_CATALOG[buffId].name}» (${buffTurns} х.)`);
  }
  const targetPhrase = target.uid === actor.uid ? '' : ` на ${target.name}`;
  const details = effectNotes.length > 0 ? `: ${effectNotes.join(', ')}` : '';
  const logText = `${actor.name} использует «${consumable.name}»${targetPhrase}${details}.`;

  return {
    updatedUnits,
    summary: {
      logText,
      sfxKind: 'victory_burst',
      popups,
      actingUid: actor.uid,
      affectedUids: [target.uid],
      effectiveness: 1,
      fatigueGained: 0,
    },
    hpHealed,
    fatigueRecovered,
    cleansedCount,
    appliedBuffId: buffId,
  };
}

/**
 * Resolves an enemy skipping its turn when out of fatigue for any attack skill:
 * - Relieves 30% of maxFatigue and ticks down enemy attack cooldowns & debuffs by 1 turn.
 */
export function resolveEnemySkipTurnAction(params: {
  enemy: SkirmishUnit;
  units: readonly SkirmishUnit[];
  attackSkillIds: readonly string[];
}): {
  updatedUnits: SkirmishUnit[];
  summary: SkirmishActionSummary;
  fatigueRecovered: number;
} {
  const { enemy, units, attackSkillIds } = params;
  const targetRelief = Math.max(1, Math.round(enemy.maxFatigue * SKIRMISH_SKIP_TURN_RELIEF_PCT));
  const nextFatigue = Math.max(0, enemy.fatigue - targetRelief);
  const fatigueRecovered = Math.max(0, enemy.fatigue - nextFatigue);

  const nextCooldowns = tickCategoryCooldowns(enemy.cooldowns, attackSkillIds);
  const nextDebuffs = tickUnitDebuffs(enemy.debuffs);
  const nextBuffs = tickUnitBuffs(enemy.buffs);

  const updatedUnits = units.map((u) =>
    u.uid === enemy.uid
      ? {
          ...u,
          fatigue: nextFatigue,
          cooldowns: nextCooldowns,
          debuffs: nextDebuffs,
          buffs: nextBuffs,
        }
      : u
  );

  const popups: SkirmishFloatingPopup[] = [
    {
      id: nextPopupId(),
      targetUid: enemy.uid,
      text: fatigueRecovered > 0 ? `ПЕРЕДЫШКА -${fatigueRecovered}` : 'ПРОПУСК',
      tone: 'rest',
    },
  ];

  return {
    updatedUnits,
    summary: {
      logText: `${enemy.name} выдохся и пропускает ход, сбрасывая ${fatigueRecovered} усталости.`,
      sfxKind: 'parry_shield',
      popups,
      actingUid: enemy.uid,
      affectedUids: [],
      effectiveness: 1,
      fatigueGained: 0,
    },
    fatigueRecovered,
  };
}

/**
 * Resolves a player unit's attack skill against a chosen enemy target (plus optional splash).
 * Enemies symmetrically defend using their own defense skills (which cost enemy fatigue, can go on cooldown,
 * and can fumble for -70% defense). Attacks also inflict fatigue on enemies and can apply random debuffs.
 */
export function resolvePlayerAttackAction(params: {
  attacker: SkirmishUnit;
  primaryTargetUid: string;
  units: readonly SkirmishUnit[];
  skill: SkirmishSkillDefinition;
  sameCategorySkillIds: readonly string[];
  effectiveness: number;
  typingOutcome: SkirmishTypingOutcome;
  bonusCritChancePct?: number;
}): {
  updatedUnits: SkirmishUnit[];
  summary: SkirmishActionSummary;
  totalDamageDealt: number;
  damageTaken: number;
  newlyDefeatedCount: number;
  fatigueGained: number;
  isCritical: boolean;
} {
  const {
    attacker,
    primaryTargetUid,
    units,
    skill,
    sameCategorySkillIds,
    effectiveness,
    typingOutcome,
    bonusCritChancePct = 0,
  } = params;
  const isWeakenedByTyping = effectiveness < 0.99;

  const livingEnemies = units.filter((u) => u.side === 'enemy' && u.hp > 0);
  const primaryTarget =
    livingEnemies.find((e) => e.uid === primaryTargetUid) ?? livingEnemies[0] ?? null;

  if (!primaryTarget) {
    return {
      updatedUnits: [...units],
      summary: {
        logText: `${attacker.name} не находит живой цели.`,
        sfxKind: skill.sfxKind,
        popups: [],
        actingUid: attacker.uid,
        affectedUids: [],
        effectiveness,
        fatigueGained: 0,
      },
      totalDamageDealt: 0,
      damageTaken: 0,
      newlyDefeatedCount: 0,
      fatigueGained: 0,
      isCritical: false,
    };
  }

  const attackerWeakenedDebuff = hasSkirmishDebuff(attacker, 'weakened');
  const attackerEmpoweredBuff = hasSkirmishBuff(attacker, 'empowered');
  const effectiveAttackPower =
    effectiveness * (attackerWeakenedDebuff ? 0.75 : 1) * (attackerEmpoweredBuff ? 1.25 : 1);

  const rawPrimary = computeRawSkillDamage(attacker, skill);
  const pen = Math.max(0, Math.min(1, skill.effect.armorPenetrationPct ?? 0));
  const effectiveDef = primaryTarget.defense * (1 - pen);
  const basePrimaryDamage = Math.max(6, Math.round((rawPrimary - effectiveDef * 0.45) * effectiveAttackPower));

  // Enemy symmetric defense reaction!
  const enemyDefense = chooseEnemyDefenseReaction(primaryTarget);
  const primaryTargetExhausted = enemyDefense.kind === 'exhausted_skip';

  let primaryFinalDmg = basePrimaryDamage;
  let enemyDodged = false;
  let enemyCounterDmg = 0;
  let enemyHealAmount = 0;
  let enemyDefenseLabel = '';
  let enemyDefenseFatigueCost = 0;
  let nextEnemyCooldowns = primaryTarget.cooldowns;

  if (enemyDefense.kind === 'exhausted_skip') {
    // Exhausted enemy cannot defend -> takes +35% amplified damage!
    primaryFinalDmg = Math.max(2, Math.round(basePrimaryDamage * SKIRMISH_EXHAUSTED_DAMAGE_TAKEN_MULT));
    enemyDefenseLabel = 'враг истощён (+35% ур.)';
    nextEnemyCooldowns = tickCategoryCooldowns(primaryTarget.cooldowns, enemyDefense.defenseSkillIds);
  } else {
    const defSkill = enemyDefense.skill;
    const defWeakened = hasSkirmishDebuff(primaryTarget, 'weakened');
    const defPower = enemyDefense.exec.effectiveness * (defWeakened ? 0.75 : 1);
    enemyDefenseFatigueCost = getEffectiveSkillFatigueCost(primaryTarget, defSkill);
    nextEnemyCooldowns = advanceSkillCooldowns(
      primaryTarget.cooldowns,
      defSkill,
      enemyDefense.defenseSkillIds
    );

    if (defSkill.effect.dodgeChancePct && defSkill.effect.dodgeChancePct > 0) {
      const dodgeRollChance = defSkill.effect.dodgeChancePct * defPower;
      if (Math.random() * 100 < dodgeRollChance) {
        enemyDodged = true;
        primaryFinalDmg = 0;
        enemyDefenseLabel = `враг уклонился («${defSkill.name}»)`;
      } else {
        const fbPct = (defSkill.effect.dodgeFallbackReductionPct ?? 25) * defPower;
        primaryFinalDmg = Math.max(2, Math.round(basePrimaryDamage * (1 - fbPct / 100)));
        enemyDefenseLabel = enemyDefense.exec.succeeded
          ? `защита врага «${defSkill.name}»`
          : `провал защиты врага «${defSkill.name}»`;
      }
    } else {
      // Enemy defense mitigation (capped at 55% so player attacks still feel punchy)
      const redPct = Math.min(55, (defSkill.effect.damageReductionPct ?? 35) * defPower * 0.72);
      primaryFinalDmg = Math.max(2, Math.round(basePrimaryDamage * (1 - redPct / 100)));
      enemyDefenseLabel = enemyDefense.exec.succeeded
        ? `защита врага «${defSkill.name}»`
        : `провал защиты врага «${defSkill.name}»`;
    }

    if (
      enemyDefense.exec.succeeded &&
      defSkill.effect.counterFlatDamage &&
      defSkill.effect.counterFlatDamage > 0
    ) {
      enemyCounterDmg = Math.max(2, Math.round(defSkill.effect.counterFlatDamage * defPower));
    }
    if (defSkill.effect.selfHealFlat && defSkill.effect.selfHealFlat > 0) {
      enemyHealAmount = Math.max(2, Math.round(defSkill.effect.selfHealFlat * defPower));
    }
  }

  // Critical strike check (only on clean typing execution and non-dodged hits)
  const effectivePlayerCritChance = Math.min(
    90,
    Math.max(
      0,
      attacker.critChance +
        bonusCritChancePct +
        (attackerEmpoweredBuff ? 12 : 0) +
        (primaryTargetExhausted ? 15 : 0)
    )
  );
  const isCritical =
    typingOutcome === 'success' &&
    !enemyDodged &&
    primaryFinalDmg > 0 &&
    Math.random() * 100 < effectivePlayerCritChance;
  if (isCritical) {
    primaryFinalDmg = Math.max(
      primaryFinalDmg + 2,
      Math.round(primaryFinalDmg * SKIRMISH_CRIT_DAMAGE_MULT)
    );
  }
  const primaryTargetSurvived = Math.max(0, primaryTarget.hp - primaryFinalDmg) > 0;
  if (!primaryTargetSurvived) {
    enemyCounterDmg = 0;
  }

  // Fatigue inflicted onto primary enemy by player's attack skill
  const rawTargetFatigue = skill.effect.targetFatigueDamage ?? 10;
  const primaryInflictedFatigue = enemyDodged
    ? 0
    : Math.max(2, Math.round(rawTargetFatigue * effectiveAttackPower));

  const attackerFatigueGained = getEffectiveSkillFatigueCost(attacker, skill);
  const nextAttackerFatigue = Math.min(attacker.maxFatigue, attacker.fatigue + attackerFatigueGained);
  const nextAttackerCooldowns = advanceSkillCooldowns(
    attacker.cooldowns,
    skill,
    sameCategorySkillIds
  );
  const nextAttackerDebuffs = tickUnitDebuffs(attacker.debuffs);
  const nextAttackerBuffs = tickUnitBuffs(attacker.buffs);

  const popups: SkirmishFloatingPopup[] = [];
  const affectedUids: string[] = [primaryTarget.uid];
  let totalDamageDealt = 0;
  let damageTaken = 0;
  let newlyDefeatedCount = 0;
  let splashHits = 0;
  const appliedDebuffLogs: string[] = [];

  if (attackerFatigueGained > 0) {
    popups.push({
      id: nextPopupId(),
      targetUid: attacker.uid,
      text: `+${attackerFatigueGained} уст.`,
      tone: 'fatigue',
    });
  }

  // Primary enemy debuff roll (only on successful player typing & non-dodged hit)
  let primaryAppliedDebuff: SkirmishDebuffId | null = null;
  if (typingOutcome === 'success' && !enemyDodged) {
    primaryAppliedDebuff = rollRandomDebuffForTarget(
      primaryTarget,
      skill.effect.debuffChancePct ?? 24,
      primaryTargetExhausted
    );
  }

  const updatedUnits = units.map((unit) => {
    if (unit.uid === attacker.uid) {
      const nextHp = enemyCounterDmg > 0 ? Math.max(0, unit.hp - enemyCounterDmg) : unit.hp;
      if (enemyCounterDmg > 0) {
        damageTaken += enemyCounterDmg;
        affectedUids.push(unit.uid);
        popups.push({
          id: nextPopupId(),
          targetUid: unit.uid,
          text: `ОТВЕТ -${enemyCounterDmg}`,
          tone: 'counter',
        });
      }
      return {
        ...unit,
        hp: nextHp,
        fatigue: nextAttackerFatigue,
        cooldowns: nextAttackerCooldowns,
        debuffs: nextAttackerDebuffs,
        buffs: nextAttackerBuffs,
      };
    }

    if (unit.side !== 'enemy' || unit.hp <= 0) return unit;

    if (unit.uid === primaryTarget.uid) {
      const afterHitHp = Math.max(0, unit.hp - primaryFinalDmg);
      const survived = afterHitHp > 0;
      const finalEnemyHp = survived ? Math.min(unit.maxHp, afterHitHp + enemyHealAmount) : 0;
      totalDamageDealt += primaryFinalDmg;
      if (!survived) newlyDefeatedCount += 1;

      const nextEnemyFatigue = Math.min(
        unit.maxFatigue,
        unit.fatigue + enemyDefenseFatigueCost + primaryInflictedFatigue
      );
      let nextEnemyDebuffs = unit.debuffs;

      if (enemyDodged) {
        popups.push({
          id: nextPopupId(),
          targetUid: unit.uid,
          text: 'УКЛОНЕНИЕ',
          tone: 'dodge',
        });
      } else if (isCritical) {
        popups.push({
          id: nextPopupId(),
          targetUid: unit.uid,
          text: `КРИТ! -${primaryFinalDmg}`,
          tone: 'crit',
        });
      } else {
        popups.push({
          id: nextPopupId(),
          targetUid: unit.uid,
          text: primaryTargetExhausted
            ? `-${primaryFinalDmg} (+35%)`
            : isWeakenedByTyping
              ? `-${primaryFinalDmg} (30%)`
              : `-${primaryFinalDmg}`,
          tone: isWeakenedByTyping ? 'weak_damage' : 'damage',
        });
      }

      if (primaryInflictedFatigue > 0 && survived) {
        popups.push({
          id: nextPopupId(),
          targetUid: unit.uid,
          text: `+${primaryInflictedFatigue} уст.`,
          tone: 'fatigue',
        });
      }

      if (enemyHealAmount > 0 && survived) {
        popups.push({
          id: nextPopupId(),
          targetUid: unit.uid,
          text: `+${enemyHealAmount} HP`,
          tone: 'heal',
        });
      }

      if (primaryAppliedDebuff && survived) {
        nextEnemyDebuffs = applyDebuffToMap(nextEnemyDebuffs, primaryAppliedDebuff);
        const debuffMeta = SKIRMISH_DEBUFF_CATALOG[primaryAppliedDebuff];
        appliedDebuffLogs.push(`${unit.name}: «${debuffMeta.name}»`);
        popups.push({
          id: nextPopupId(),
          targetUid: unit.uid,
          text: `${debuffMeta.name}!`,
          tone: 'debuff',
        });
      }

      return {
        ...unit,
        hp: finalEnemyHp,
        fatigue: nextEnemyFatigue,
        cooldowns: nextEnemyCooldowns,
        debuffs: nextEnemyDebuffs,
      };
    }

    if (skill.effect.splashFlatDamage && skill.effect.splashFlatDamage > 0) {
      const splashDefSkills = resolveEnemySkirmishSkills(
        unit.level,
        unit.isBoss,
        unit.enemySkillCount
      ).defenseSkills;
      const splashExhausted = isUnitExhaustedVulnerable(unit, splashDefSkills);
      const rawSplash = computeRawSplashDamage(attacker, skill);
      const splashBase = Math.max(5, rawSplash - unit.defense * 0.3);
      const splashDmg = Math.max(
        1,
        Math.round(
          splashBase *
            effectiveAttackPower *
            (splashExhausted ? SKIRMISH_EXHAUSTED_DAMAGE_TAKEN_MULT : 1)
        )
      );
      const nextHp = Math.max(0, unit.hp - splashDmg);
      const survived = nextHp > 0;
      totalDamageDealt += splashDmg;
      splashHits += 1;
      affectedUids.push(unit.uid);
      if (!survived) newlyDefeatedCount += 1;

      const splashFat = Math.max(
        1,
        Math.round((skill.effect.splashFatigueDamage ?? 8) * effectiveAttackPower)
      );
      const nextSplashFatigue = Math.min(unit.maxFatigue, unit.fatigue + splashFat);

      popups.push({
        id: nextPopupId(),
        targetUid: unit.uid,
        text: isWeakenedByTyping ? `-${splashDmg} (30%)` : `-${splashDmg}`,
        tone: isWeakenedByTyping ? 'weak_damage' : 'damage',
      });
      if (survived) {
        popups.push({
          id: nextPopupId(),
          targetUid: unit.uid,
          text: `+${splashFat} уст.`,
          tone: 'fatigue',
        });
      }

      let nextSplashDebuffs = unit.debuffs;
      if (typingOutcome === 'success' && survived) {
        const splashDebuff = rollRandomDebuffForTarget(
          unit,
          Math.round((skill.effect.debuffChancePct ?? 20) * 0.65),
          splashExhausted
        );
        if (splashDebuff) {
          nextSplashDebuffs = applyDebuffToMap(nextSplashDebuffs, splashDebuff);
          const meta = SKIRMISH_DEBUFF_CATALOG[splashDebuff];
          appliedDebuffLogs.push(`${unit.name}: «${meta.name}»`);
          popups.push({
            id: nextPopupId(),
            targetUid: unit.uid,
            text: `${meta.name}!`,
            tone: 'debuff',
          });
        }
      }

      return {
        ...unit,
        hp: nextHp,
        fatigue: nextSplashFatigue,
        debuffs: nextSplashDebuffs,
      };
    }

    return unit;
  });

  const notes: string[] = [];
  if (isCritical) notes.push('КРИТИЧЕСКИЙ УДАР ×1.65');
  if (typingOutcome === 'typo') notes.push('Опечатка · сила -70%');
  if (typingOutcome === 'timeout') notes.push('Время вышло · сила -70%');
  if (attackerWeakenedDebuff) notes.push('Ослабление · -25%');
  if (attackerEmpoweredBuff) notes.push('Усиление · +25%');
  if (enemyDefenseLabel) notes.push(enemyDefenseLabel);
  if (appliedDebuffLogs.length > 0) notes.push(`Эффект: ${appliedDebuffLogs.join(', ')}`);
  const notesSuffix = notes.length > 0 ? ` [${notes.join(' · ')}]` : '';

  const splashNote = splashHits > 0 ? ` и задевает ещё ${splashHits} враг.` : '';
  const hitSummary = enemyDodged
    ? `${primaryTarget.name} уходит от удара`
    : `${isCritical ? 'КРИТ ' : ''}${primaryFinalDmg} ур. (+${primaryInflictedFatigue} уст. цели)${splashNote}`;
  const logText = `${attacker.name} → «${skill.name}»: ${hitSummary}.${notesSuffix}`;

  const updatedPrimary = updatedUnits.find((u) => u.uid === primaryTarget.uid);
  const criticalHit: SkirmishCriticalHitEvent | null = isCritical
    ? {
        attackerUid: attacker.uid,
        defenderUid: primaryTarget.uid,
        skillName: skill.name,
        damage: primaryFinalDmg,
        targetHpBefore: primaryTarget.hp,
        targetHpAfter: updatedPrimary?.hp ?? Math.max(0, primaryTarget.hp - primaryFinalDmg),
        targetMaxHp: primaryTarget.maxHp,
        isFatal: (updatedPrimary?.hp ?? Math.max(0, primaryTarget.hp - primaryFinalDmg)) <= 0,
        side: 'player',
      }
    : null;

  return {
    updatedUnits,
    summary: {
      logText,
      sfxKind: enemyDodged ? 'dagger_flurry' : skill.sfxKind,
      popups,
      actingUid: attacker.uid,
      affectedUids,
      effectiveness: effectiveAttackPower,
      fatigueGained: attackerFatigueGained,
      criticalHit,
    },
    totalDamageDealt,
    damageTaken,
    newlyDefeatedCount,
    fatigueGained: attackerFatigueGained,
    isCritical,
  };
}

/**
 * Picks a living player squad target for an acting enemy unit.
 * Uses fair anti-streak distribution when multiple squad members are alive so enemies
 * spread pressure across both the hero and active companions instead of focusing only one unit.
 */
export function pickEnemyTargetUid(
  units: readonly SkirmishUnit[],
  recentTargetUids?: readonly string[]
): string | null {
  const livingPlayers = units.filter((u) => u.side === 'player' && u.hp > 0);
  if (livingPlayers.length === 0) return null;
  if (livingPlayers.length === 1) return livingPlayers[0].uid;

  if (recentTargetUids && recentTargetUids.length > 0) {
    const hitCounts = new Map<string, number>();
    for (const p of livingPlayers) hitCounts.set(p.uid, 0);
    for (const uid of recentTargetUids) {
      if (hitCounts.has(uid)) {
        hitCounts.set(uid, (hitCounts.get(uid) ?? 0) + 1);
      }
    }
    const minHits = Math.min(...Array.from(hitCounts.values()));
    const leastTargeted = livingPlayers.filter((p) => (hitCounts.get(p.uid) ?? 0) === minHits);
    const lastUid = recentTargetUids[recentTargetUids.length - 1];
    const nonRepeating = leastTargeted.filter((p) => p.uid !== lastUid);
    const pool = nonRepeating.length > 0 ? nonRepeating : leastTargeted;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return pick?.uid ?? livingPlayers[0].uid;
  }

  const pick = livingPlayers[Math.floor(Math.random() * livingPlayers.length)];
  return pick?.uid ?? null;
}

/**
 * Resolves an enemy unit's attack skill against a player unit who chose a Defense Skill
 * (or «Пропустить ход» during defense to recover 30% fatigue).
 * Enemies obey the exact same rules: pay fatigue, go on cooldown, can fumble (-70% attack),
 * inflict fatigue on hit, splash all players on AoE, and can apply random debuffs.
 */
export function resolveEnemyAttackAction(params: {
  attacker: SkirmishUnit;
  enemySkill: SkirmishSkillDefinition;
  enemyAttackSkillIds: readonly string[];
  defenderUid: string;
  units: readonly SkirmishUnit[];
  defenseSkill: SkirmishSkillDefinition;
  sameCategorySkillIds: readonly string[];
  regularDefenseSkills: readonly SkirmishSkillDefinition[];
  effectiveness: number;
  typingOutcome: SkirmishTypingOutcome;
}): {
  updatedUnits: SkirmishUnit[];
  summary: SkirmishActionSummary;
  damageTaken: number;
  damageMitigated: number;
  counterDamageDealt: number;
  newlyDefeatedEnemies: number;
  fatigueGained: number;
  isCritical: boolean;
} {
  const {
    attacker,
    enemySkill,
    enemyAttackSkillIds,
    defenderUid,
    units,
    defenseSkill,
    sameCategorySkillIds,
    regularDefenseSkills,
    effectiveness,
    typingOutcome,
  } = params;
  const isPlayerTypingWeakened = effectiveness < 0.99;

  const defender = units.find((u) => u.uid === defenderUid && u.hp > 0) ?? null;
  if (!defender) {
    return {
      updatedUnits: [...units],
      summary: {
        logText: `${attacker.name} не находит цели.`,
        sfxKind: 'claw_swipe',
        popups: [],
        actingUid: attacker.uid,
        affectedUids: [],
        effectiveness,
        fatigueGained: 0,
      },
      damageTaken: 0,
      damageMitigated: 0,
      counterDamageDealt: 0,
      newlyDefeatedEnemies: 0,
      fatigueGained: 0,
      isCritical: false,
    };
  }

  // Enemy symmetric execution roll (can fumble just like player!)
  const enemyExec = rollEnemyExecution(attacker, enemySkill);
  const enemyWeakenedDebuff = hasSkirmishDebuff(attacker, 'weakened');
  const enemyPowerMult = enemyExec.effectiveness * (enemyWeakenedDebuff ? 0.75 : 1);

  // Enemy pays fatigue, sets cooldown, and ticks its debuffs
  const enemyFatigueCost = getEffectiveSkillFatigueCost(attacker, enemySkill);
  const nextEnemyFatigue = Math.min(attacker.maxFatigue, attacker.fatigue + enemyFatigueCost);
  const nextEnemyCooldowns = advanceSkillCooldowns(
    attacker.cooldowns,
    enemySkill,
    enemyAttackSkillIds
  );
  const nextEnemyDebuffs = tickUnitDebuffs(attacker.debuffs);
  const nextEnemyBuffs = tickUnitBuffs(attacker.buffs);

  // Raw enemy incoming damage derived from enemy's chosen scaled skill
  const variance = 0.94 + Math.random() * 0.12;
  const baseSkillDmg = enemySkill.effect.flatDamage ?? attacker.attack;
  const incomingRaw = Math.max(4, Math.round(baseSkillDmg * variance * enemyPowerMult));

  const isSkippingDefense = defenseSkill.id === SKIRMISH_SKIP_DEFENSE_SKILL_ID;
  const wasDefenderExhausted = isUnitExhaustedVulnerable(defender, regularDefenseSkills);
  const defenderWeakenedDebuff = hasSkirmishDebuff(defender, 'weakened');
  const defenderEmpoweredBuff = hasSkirmishBuff(defender, 'empowered');
  const effectiveDefensePower =
    effectiveness * (defenderWeakenedDebuff ? 0.75 : 1) * (defenderEmpoweredBuff ? 1.25 : 1);

  const popups: SkirmishFloatingPopup[] = [];
  const affectedUids: string[] = [defender.uid];

  let finalDamage = incomingRaw;
  let dodged = false;
  let counterDmg = 0;
  let healAmount = 0;
  let damageMitigated = 0;
  let fatigueGained = 0;
  let defenderFatigueRecovered = 0;
  let incomingTargetFatigue = 0;
  let nextDefenderFatigue = defender.fatigue;
  let nextDefenderCooldowns = defender.cooldowns;

  if (isSkippingDefense) {
    // Player skips defense to breathe: takes unguarded hit (+35% if completely exhausted)
    // and recovers 30% maxFatigue + ticks defense cooldowns!
    finalDamage = wasDefenderExhausted
      ? Math.max(2, Math.round(incomingRaw * SKIRMISH_EXHAUSTED_DAMAGE_TAKEN_MULT))
      : incomingRaw;
    damageMitigated = 0;
    const relief = Math.max(1, Math.round(defender.maxFatigue * SKIRMISH_SKIP_TURN_RELIEF_PCT));
    nextDefenderFatigue = Math.max(0, defender.fatigue - relief);
    defenderFatigueRecovered = Math.max(0, defender.fatigue - nextDefenderFatigue);
    nextDefenderCooldowns = tickCategoryCooldowns(defender.cooldowns, sameCategorySkillIds);
  } else {
    if (defenseSkill.effect.dodgeChancePct && defenseSkill.effect.dodgeChancePct > 0) {
      const effectiveDodgeChance = defenseSkill.effect.dodgeChancePct * effectiveDefensePower;
      if (Math.random() * 100 < effectiveDodgeChance) {
        dodged = true;
        finalDamage = 0;
      } else {
        const fallbackPct =
          (defenseSkill.effect.dodgeFallbackReductionPct ?? 30) * effectiveDefensePower;
        finalDamage = Math.max(2, Math.round(incomingRaw * (1 - fallbackPct / 100)));
      }
    } else {
      const maxBlockCap = defenseSkill.source === 'item' ? 90 : 85;
      const effectiveReductionPct = Math.min(
        maxBlockCap,
        (defenseSkill.effect.damageReductionPct ?? 40) * effectiveDefensePower
      );
      finalDamage = Math.max(2, Math.round(incomingRaw * (1 - effectiveReductionPct / 100)));
    }

    damageMitigated = Math.max(0, incomingRaw - finalDamage);

    const scaledDefenseBonus = computeScaledDefenseBonus(defender, defenseSkill);
    const hasCounter = Boolean(
      defenseSkill.effect.counterFlatDamage && defenseSkill.effect.counterFlatDamage > 0
    );
    const hasHeal = Boolean(
      defenseSkill.effect.selfHealFlat && defenseSkill.effect.selfHealFlat > 0
    );
    const bonusSplit = hasCounter && hasHeal ? 0.6 : 1;

    if (typingOutcome === 'success' && hasCounter && defenseSkill.effect.counterFlatDamage) {
      const rawCounter =
        defenseSkill.effect.counterFlatDamage + scaledDefenseBonus * bonusSplit;
      counterDmg = Math.max(2, Math.round(rawCounter * effectiveDefensePower));
    }

    if (hasHeal && defenseSkill.effect.selfHealFlat) {
      const rawHeal = defenseSkill.effect.selfHealFlat + scaledDefenseBonus * bonusSplit;
      healAmount = Math.max(2, Math.round(rawHeal * effectiveDefensePower));
    }

    const skillFatCost = getEffectiveSkillFatigueCost(defender, defenseSkill);
    // Enemy hit also pressures defender fatigue if not dodged
    const rawHitFatigue = enemySkill.effect.targetFatigueDamage ?? 8;
    incomingTargetFatigue = dodged
      ? 0
      : Math.max(1, Math.round(rawHitFatigue * enemyPowerMult * (damageMitigated > 0 ? 0.55 : 1)));
    fatigueGained = skillFatCost + incomingTargetFatigue;
    nextDefenderFatigue = Math.min(defender.maxFatigue, defender.fatigue + fatigueGained);
    nextDefenderCooldowns = advanceSkillCooldowns(
      defender.cooldowns,
      defenseSkill,
      sameCategorySkillIds
    );
  }

  // Enemy critical strike check (when enemy executes cleanly and defender did not dodge)
  const effectiveEnemyCritChance = Math.min(
    45,
    Math.max(
      0,
      attacker.critChance +
        (wasDefenderExhausted ? 12 : 0) +
        (isPlayerTypingWeakened && !isSkippingDefense ? 10 : 0)
    )
  );
  const isCritical =
    enemyExec.succeeded &&
    !dodged &&
    finalDamage > 0 &&
    Math.random() * 100 < effectiveEnemyCritChance;
  if (isCritical) {
    finalDamage = Math.max(
      finalDamage + 2,
      Math.round(finalDamage * SKIRMISH_CRIT_DAMAGE_MULT)
    );
  }

  // Enemy debuff infliction roll (only if enemy did NOT fumble and defender did not dodge)
  let appliedDebuffToDefender: SkirmishDebuffId | null = null;
  if (enemyExec.succeeded && !dodged) {
    appliedDebuffToDefender = rollRandomDebuffForTarget(
      defender,
      enemySkill.effect.debuffChancePct ?? 24,
      wasDefenderExhausted
    );
  }

  let newlyDefeatedEnemies = 0;
  const defenderSurvived = Math.max(0, defender.hp - finalDamage) > 0;
  if (!defenderSurvived) {
    counterDmg = 0;
  }
  if (counterDmg > 0) {
    affectedUids.push(attacker.uid);
  }
  let totalDamageTaken = finalDamage;

  if (enemyFatigueCost > 0) {
    popups.push({
      id: nextPopupId(),
      targetUid: attacker.uid,
      text: enemyExec.succeeded ? `+${enemyFatigueCost} уст.` : `СБОЙ! +${enemyFatigueCost} уст.`,
      tone: enemyExec.succeeded ? 'fatigue' : 'fail',
    });
  }

  const updatedUnits = units.map((unit) => {
    if (unit.uid === defender.uid) {
      const afterHit = Math.max(0, unit.hp - finalDamage);
      const afterHeal = defenderSurvived ? Math.min(unit.maxHp, afterHit + healAmount) : 0;
      const nextDebuffs =
        appliedDebuffToDefender && defenderSurvived
          ? applyDebuffToMap(unit.debuffs, appliedDebuffToDefender)
          : unit.debuffs;
      return {
        ...unit,
        hp: afterHeal,
        fatigue: nextDefenderFatigue,
        cooldowns: nextDefenderCooldowns,
        debuffs: nextDebuffs,
      };
    }

    if (unit.uid === attacker.uid) {
      const nextEnemyHp = counterDmg > 0 ? Math.max(0, unit.hp - counterDmg) : unit.hp;
      if (unit.hp > 0 && nextEnemyHp === 0) {
        newlyDefeatedEnemies += 1;
      }
      return {
        ...unit,
        hp: nextEnemyHp,
        fatigue: nextEnemyFatigue,
        cooldowns: nextEnemyCooldowns,
        debuffs: nextEnemyDebuffs,
        buffs: nextEnemyBuffs,
      };
    }

    // Enemy AoE splash against other living player units (e.g. Sweeping Slash)
    if (
      unit.side === 'player' &&
      unit.hp > 0 &&
      enemySkill.effect.splashFlatDamage &&
      enemySkill.effect.splashFlatDamage > 0
    ) {
      const companionExhausted = unit.fatigue / Math.max(1, unit.maxFatigue) >= 0.95;
      const splashDmg = Math.max(
        2,
        Math.round(
          enemySkill.effect.splashFlatDamage *
            enemyPowerMult *
            (companionExhausted ? SKIRMISH_EXHAUSTED_DAMAGE_TAKEN_MULT : 1)
        )
      );
      const nextCompHp = Math.max(0, unit.hp - splashDmg);
      const compSplashFat = Math.max(
        1,
        Math.round((enemySkill.effect.splashFatigueDamage ?? 6) * enemyPowerMult)
      );
      const nextCompFat = Math.min(unit.maxFatigue, unit.fatigue + compSplashFat);
      totalDamageTaken += splashDmg;
      affectedUids.push(unit.uid);
      popups.push({
        id: nextPopupId(),
        targetUid: unit.uid,
        text: `-${splashDmg}`,
        tone: 'damage',
      });
      if (nextCompHp > 0) {
        popups.push({
          id: nextPopupId(),
          targetUid: unit.uid,
          text: `+${compSplashFat} уст.`,
          tone: 'fatigue',
        });
      }
      return {
        ...unit,
        hp: nextCompHp,
        fatigue: nextCompFat,
      };
    }

    return unit;
  });

  if (dodged) {
    popups.push({
      id: nextPopupId(),
      targetUid: defender.uid,
      text: 'УКЛОНЕНИЕ',
      tone: 'dodge',
    });
  } else if (isCritical) {
    popups.push({
      id: nextPopupId(),
      targetUid: defender.uid,
      text: `КРИТ! -${finalDamage}`,
      tone: 'crit',
    });
  } else {
    popups.push({
      id: nextPopupId(),
      targetUid: defender.uid,
      text:
        isSkippingDefense && wasDefenderExhausted
          ? `-${finalDamage} (+35%)`
          : isPlayerTypingWeakened && !isSkippingDefense
            ? `-${finalDamage} (СБОЙ)`
            : `-${finalDamage}`,
      tone: isPlayerTypingWeakened && !isSkippingDefense ? 'fail' : isSkippingDefense ? 'damage' : 'block',
    });
  }

  if (healAmount > 0 && defenderSurvived) {
    popups.push({
      id: nextPopupId(),
      targetUid: defender.uid,
      text: `+${healAmount} HP`,
      tone: 'heal',
    });
  }

  if (isSkippingDefense && defenderFatigueRecovered > 0 && defenderSurvived) {
    popups.push({
      id: nextPopupId(),
      targetUid: defender.uid,
      text: `-${defenderFatigueRecovered} уст.`,
      tone: 'rest',
    });
  } else if (fatigueGained > 0 && defenderSurvived) {
    popups.push({
      id: nextPopupId(),
      targetUid: defender.uid,
      text: `+${fatigueGained} уст.`,
      tone: 'fatigue',
    });
  }

  if (appliedDebuffToDefender && defenderSurvived) {
    const meta = SKIRMISH_DEBUFF_CATALOG[appliedDebuffToDefender];
    popups.push({
      id: nextPopupId(),
      targetUid: defender.uid,
      text: `${meta.name}!`,
      tone: 'debuff',
    });
  }

  if (counterDmg > 0) {
    popups.push({
      id: nextPopupId(),
      targetUid: attacker.uid,
      text: `ОТВЕТ -${counterDmg}`,
      tone: 'counter',
    });
  }

  const notes: string[] = [];
  if (isCritical) notes.push('КРИТИЧЕСКИЙ УДАР ×1.65');
  if (!enemyExec.succeeded) notes.push('Враг сбился с удара · -70%');
  if (enemyWeakenedDebuff) notes.push('Враг ослаблен · -25%');
  if (!isSkippingDefense && typingOutcome === 'typo') notes.push('Опечатка · защита -70%');
  if (!isSkippingDefense && typingOutcome === 'timeout') notes.push('Время вышло · защита -70%');
  if (!isSkippingDefense && defenderWeakenedDebuff) notes.push('Ослабление · защита -25%');
  if (!isSkippingDefense && defenderEmpoweredBuff) notes.push('Усиление · защита +25%');
  if (isSkippingDefense && wasDefenderExhausted) notes.push('Истощение · урон +35%');
  if (appliedDebuffToDefender && defenderSurvived) {
    notes.push(`Наложен эффект «${SKIRMISH_DEBUFF_CATALOG[appliedDebuffToDefender].name}»`);
  }
  const notesSuffix = notes.length > 0 ? ` [${notes.join(' · ')}]` : '';

  const outcomePart = isSkippingDefense
    ? `${defender.name} пропускает защиту: ${isCritical ? 'КРИТ ' : ''}-${finalDamage} HP, но сбрасывает ${defenderFatigueRecovered} уст.`
    : dodged
      ? `${defender.name} полностью уклоняется («${defenseSkill.name}»)!`
      : `${defender.name} получает ${isCritical ? 'КРИТ ' : ''}${finalDamage} ур. (блок ${damageMitigated}, «${defenseSkill.name}»)`;

  const extraParts: string[] = [];
  if (!isSkippingDefense && fatigueGained > 0) extraParts.push(`+${fatigueGained} уст.`);
  if (counterDmg > 0) extraParts.push(`ответ ${counterDmg} ур.`);
  if (healAmount > 0 && defenderSurvived) extraParts.push(`+${healAmount} HP`);
  const extraSuffix = extraParts.length > 0 ? ` · ${extraParts.join(', ')}` : '';

  const logText = `${attacker.name} → «${enemySkill.name}»: ${outcomePart}${extraSuffix}.${notesSuffix}`;

  const updatedDefender = updatedUnits.find((u) => u.uid === defender.uid);
  const criticalHit: SkirmishCriticalHitEvent | null = isCritical
    ? {
        attackerUid: attacker.uid,
        defenderUid: defender.uid,
        skillName: enemySkill.name,
        damage: finalDamage,
        targetHpBefore: defender.hp,
        targetHpAfter: updatedDefender?.hp ?? Math.max(0, defender.hp - finalDamage),
        targetMaxHp: defender.maxHp,
        isFatal: (updatedDefender?.hp ?? Math.max(0, defender.hp - finalDamage)) <= 0,
        side: 'enemy',
      }
    : null;

  return {
    updatedUnits,
    summary: {
      logText,
      sfxKind: dodged
        ? 'dagger_flurry'
        : isSkippingDefense || isPlayerTypingWeakened
          ? 'claw_swipe'
          : defenseSkill.sfxKind,
      popups,
      actingUid: attacker.uid,
      affectedUids,
      effectiveness: effectiveDefensePower,
      fatigueGained,
      criticalHit,
    },
    damageTaken: totalDamageTaken,
    damageMitigated,
    counterDamageDealt: counterDmg,
    newlyDefeatedEnemies,
    fatigueGained,
    isCritical,
  };
}

export function getEffectivenessFromTypingOutcome(outcome: SkirmishTypingOutcome): number {
  return outcome === 'success' ? 1 : SKIRMISH_FAILED_EFFECTIVENESS;
}
